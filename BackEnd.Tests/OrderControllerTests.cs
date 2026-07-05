using System.Net;
using System.Net.Http;
using System.Security.Claims;
using System.Text.Json;
using AutoMapper;
using BackEnd.Controllers;
using BackEnd.DTO;
using BackEnd.DTO.Order;
using BackEnd.DTO.Recommendation;
using BackEnd.Helper;
using BackEnd.Models;
using BackEnd.Services;
using BackEnd.Services.Recommendations;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging.Abstractions;

namespace BackEnd.Tests;

/// <summary>
/// Covers OrderController: checkout (server-side total, atomic stock decrement, cart
/// clearing), the optimistic-concurrency -> 409 mapping, cancel-restores-stock behavior,
/// and IDOR protection on order retrieval.
///
/// xUnit creates a new instance of this test class per test method, so each test gets a
/// fresh factory/InMemory database via the constructor below.
/// </summary>
public sealed class OrderControllerTests : IDisposable
{
    private const string OtherUserId = "other-user";
    private const string TestUserId = "test-user"; // matches TestAuthHandler's fixed NameIdentifier claim

    private readonly OrderTestApplicationFactory _factory = new();
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    public void Dispose() => _factory.Dispose();

    private HttpClient CreateAuthenticatedClient(string role = "Customer")
    {
        var client = _factory.CreateClient();
        client.DefaultRequestHeaders.Add(TestAuthHandler.RoleHeader, role);
        return client;
    }

    private ApplicationDbContext CreateContext(string dbName) =>
        new(new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseInMemoryDatabase(dbName)
            // CheckOut wraps its work in Database.BeginTransactionAsync(); the InMemory
            // provider doesn't support real transactions and throws on that by default.
            .ConfigureWarnings(w => w.Ignore(InMemoryEventId.TransactionIgnoredWarning))
            .Options);

    private async Task<Guid> SeedProductAsync(decimal price, int stock, string name = "Test Product")
    {
        using var scope = _factory.Services.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();

        var category = new Category { Name = "Test Category" };
        var product = new Product
        {
            Name = name,
            Description = "A product used for testing.",
            Price = price,
            Slug = $"{name.ToLowerInvariant().Replace(' ', '-')}-{Guid.NewGuid():N}",
            Stock = stock,
            CategoryId = category.Id,
            ImageUrl = "https://example.com/image.png"
        };

        context.categories.Add(category);
        context.products.Add(product);
        await context.SaveChangesAsync();
        return product.Id;
    }

    private async Task SeedCartItemAsync(string userId, Guid productId, int quantity)
    {
        using var scope = _factory.Services.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();

        var cart = await context.Carts.FirstOrDefaultAsync(c => c.UserId == userId);
        if (cart == null)
        {
            cart = new Cart { UserId = userId, Items = new List<CartItem>() };
            context.Carts.Add(cart);
            await context.SaveChangesAsync();
        }

        context.CartItems.Add(new CartItem { CartId = cart.Id, ProductId = productId, Quantity = quantity });
        await context.SaveChangesAsync();
    }

    private async Task EnsureUserExistsAsync(ApplicationDbContext context, string userId)
    {
        if (await context.Users.AnyAsync(u => u.Id == userId))
            return;

        context.Users.Add(new ApplicationUser
        {
            Id = userId,
            UserName = userId,
            NormalizedUserName = userId.ToUpperInvariant(),
            Email = $"{userId}@test.local",
            NormalizedEmail = $"{userId}@test.local".ToUpperInvariant(),
            FullName = userId
        });
        await context.SaveChangesAsync();
    }

    private async Task<Guid> SeedOrderAsync(string userId, Guid productId, int quantity, decimal price, OrderStatus status)
    {
        using var scope = _factory.Services.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        await EnsureUserExistsAsync(context, userId);

        var order = new Order
        {
            UserId = userId,
            OrderDate = DateTime.UtcNow,
            Status = status,
            PaymentMethod = "CashOnDelivery",
            TotalAmount = price * quantity,
            Items = new List<OrderItem>
            {
                new() { ProductId = productId, Quantity = quantity, Price = price }
            }
        };

        context.orders.Add(order);
        await context.SaveChangesAsync();
        return order.Id;
    }

    private static FormUrlEncodedContent BuildForm(IEnumerable<KeyValuePair<string, string?>> fields)
    {
        var filtered = fields
            .Where(kv => kv.Value != null)
            .Select(kv => new KeyValuePair<string, string>(kv.Key, kv.Value!));
        return new FormUrlEncodedContent(filtered);
    }

    // ── Authentication enforcement ──────────────────────────────────────────

    [Theory]
    [InlineData("/api/Order/CheckOut", "POST")]
    [InlineData("/api/Order/mine", "GET")]
    [InlineData("/api/Order", "GET")] // admin-only, still 401 when anonymous
    public async Task Endpoints_ReturnUnauthorized_WhenAnonymous(string url, string method)
    {
        var client = _factory.CreateClient();

        var response = method == "GET"
            ? await client.GetAsync(url)
            : await client.PostAsync(url, new FormUrlEncodedContent(new Dictionary<string, string>()));

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task GetOrder_ReturnsUnauthorized_WhenAnonymous()
    {
        var client = _factory.CreateClient();

        var response = await client.GetAsync($"/api/Order/{Guid.NewGuid()}");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task GetAllOrders_ReturnsForbidden_ForCustomerRole()
    {
        var client = CreateAuthenticatedClient("Customer");

        var response = await client.GetAsync("/api/Order");

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    // ── Checkout happy path ──────────────────────────────────────────────────

    [Fact]
    public async Task CheckOut_CreatesOrder_DecrementsStock_ClearsCart_ComputesTotalServerSide()
    {
        var productId = await SeedProductAsync(price: 10m, stock: 5);
        await SeedCartItemAsync(TestUserId, productId, quantity: 2);

        var client = CreateAuthenticatedClient();
        var form = BuildForm(new Dictionary<string, string?>
        {
            ["PaymentMethod"] = "CashOnDelivery",
            ["RecaptchaToken"] = "any-token",
            // CheckOutDto has no total/price field, but confirm any smuggled field is ignored.
            ["TotalAmount"] = "0.01"
        });

        var response = await client.PostAsync("/api/Order/CheckOut", form);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);

        using var scope = _factory.Services.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();

        var product = await context.products.FirstAsync(p => p.Id == productId);
        Assert.Equal(3, product.Stock); // 5 - 2

        var cart = await context.Carts.Include(c => c.Items).FirstAsync(c => c.UserId == TestUserId);
        Assert.Empty(cart.Items);

        var order = await context.orders.Include(o => o.Items).FirstAsync(o => o.UserId == TestUserId);
        Assert.Equal(20m, order.TotalAmount); // 10 * 2, never the smuggled 0.01
        var item = Assert.Single(order.Items);
        Assert.Equal(10m, item.Price);
        Assert.Equal(2, item.Quantity);
    }

    [Fact]
    public async Task CheckOut_ReturnsBadRequest_WhenCartIsEmpty()
    {
        var client = CreateAuthenticatedClient();
        var form = BuildForm(new Dictionary<string, string?>
        {
            ["PaymentMethod"] = "CashOnDelivery",
            ["RecaptchaToken"] = "any-token"
        });

        var response = await client.PostAsync("/api/Order/CheckOut", form);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task CheckOut_ReturnsBadRequest_WhenStockInsufficient_AndDoesNotMutateState()
    {
        // Seed a cart quantity greater than stock directly (bypassing AddToCart's own guard)
        // to exercise the checkout-time re-validation.
        var productId = await SeedProductAsync(price: 10m, stock: 1);
        await SeedCartItemAsync(TestUserId, productId, quantity: 2);

        var client = CreateAuthenticatedClient();
        var form = BuildForm(new Dictionary<string, string?>
        {
            ["PaymentMethod"] = "CashOnDelivery",
            ["RecaptchaToken"] = "any-token"
        });

        var response = await client.PostAsync("/api/Order/CheckOut", form);
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);

        using var scope = _factory.Services.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();

        var product = await context.products.FirstAsync(p => p.Id == productId);
        Assert.Equal(1, product.Stock); // unchanged

        var cart = await context.Carts.Include(c => c.Items).FirstAsync(c => c.UserId == TestUserId);
        Assert.Single(cart.Items); // still there, checkout rolled back

        Assert.False(await context.orders.AnyAsync());
    }

    // ── Optimistic concurrency -> 409 Conflict ───────────────────────────────

    [Fact]
    public async Task CheckOut_ReturnsConflict_WhenProductWasConcurrentlyModified()
    {
        var dbName = $"OrderConcurrency-{Guid.NewGuid()}";

        Guid productId;
        // Seed via context1: this context will keep tracking the Product it creates,
        // simulating the controller having already read it earlier in the request.
        await using var context1 = CreateContext(dbName);
        var category = new Category { Name = "Concurrency Category" };
        var product = new Product
        {
            Name = "Concurrency Product",
            Description = "desc",
            Price = 10m,
            Slug = $"concurrency-{Guid.NewGuid():N}",
            Stock = 5,
            CategoryId = category.Id,
            ImageUrl = "https://example.com/image.png",
            // The InMemory provider does not auto-generate [Timestamp] values the way SQL
            // Server's rowversion does, so an explicit starting value is set here and bumped
            // by the "concurrent" write below to make EF's concurrency-token comparison
            // actually detect a mismatch.
            RowVersion = new byte[] { 1 }
        };
        context1.categories.Add(category);
        context1.products.Add(product);

        var cart = new Cart { UserId = TestUserId, Items = new List<CartItem>() };
        context1.Carts.Add(cart);
        await context1.SaveChangesAsync();

        context1.CartItems.Add(new CartItem { CartId = cart.Id, ProductId = product.Id, Quantity = 2 });
        await context1.SaveChangesAsync();
        productId = product.Id;

        // A concurrent request, using a totally separate DbContext instance against the
        // same InMemory database, buys the last unit of stock and commits first. This bumps
        // the [Timestamp] RowVersion in the underlying store.
        await using (var context2 = CreateContext(dbName))
        {
            var concurrentProduct = await context2.products.FirstAsync(p => p.Id == productId);
            concurrentProduct.Stock -= 1;
            concurrentProduct.RowVersion = new byte[] { 2 };
            await context2.SaveChangesAsync();
        }

        // context1 still has the Product tracked with its original (now stale) RowVersion,
        // exactly like the OrderController's freshProduct re-query would if the identity map
        // already held the entity. Driving CheckOut through context1 must now hit the
        // concurrency conflict when it tries to save its own stock decrement.
        var controller = CreateOrderController(context1, TestUserId);

        var result = await controller.CheckOut(new CheckOutDto
        {
            PaymentMethod = "CashOnDelivery",
            RecaptchaToken = "any-token"
        });

        var objectResult = Assert.IsAssignableFrom<ObjectResult>(result);
        Assert.Equal(StatusCodes.Status409Conflict, objectResult.StatusCode);
    }

    // ── Cancel restores stock ────────────────────────────────────────────────

    [Fact]
    public async Task CancelOrder_RestoresStock_ForPendingOrder()
    {
        var productId = await SeedProductAsync(price: 10m, stock: 3); // stock already decremented by a prior checkout
        var orderId = await SeedOrderAsync(TestUserId, productId, quantity: 2, price: 10m, OrderStatus.Pending);

        var client = CreateAuthenticatedClient();
        var response = await client.PutAsync($"/api/Order/{orderId}/cancel", null);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);

        using var scope = _factory.Services.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        var product = await context.products.FirstAsync(p => p.Id == productId);
        Assert.Equal(5, product.Stock); // 3 + 2 restored

        var order = await context.orders.FirstAsync(o => o.Id == orderId);
        Assert.Equal(OrderStatus.Cancelled, order.Status);
    }

    [Fact]
    public async Task CancelOrder_RestoresStock_ForProcessingOrder()
    {
        var productId = await SeedProductAsync(price: 10m, stock: 3);
        var orderId = await SeedOrderAsync(TestUserId, productId, quantity: 4, price: 10m, OrderStatus.Processing);

        var client = CreateAuthenticatedClient();
        var response = await client.PutAsync($"/api/Order/{orderId}/cancel", null);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);

        using var scope = _factory.Services.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        var product = await context.products.FirstAsync(p => p.Id == productId);
        Assert.Equal(7, product.Stock); // 3 + 4 restored
    }

    [Fact]
    public async Task CancelOrder_Rejects_WhenAlreadyDelivered()
    {
        var productId = await SeedProductAsync(price: 10m, stock: 3);
        var orderId = await SeedOrderAsync(TestUserId, productId, quantity: 2, price: 10m, OrderStatus.Delivered);

        var client = CreateAuthenticatedClient();
        var response = await client.PutAsync($"/api/Order/{orderId}/cancel", null);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);

        using var scope = _factory.Services.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        var product = await context.products.FirstAsync(p => p.Id == productId);
        Assert.Equal(3, product.Stock); // unchanged
    }

    [Fact]
    public async Task CancelOrder_Rejects_WhenAlreadyCancelled()
    {
        var productId = await SeedProductAsync(price: 10m, stock: 3);
        var orderId = await SeedOrderAsync(TestUserId, productId, quantity: 2, price: 10m, OrderStatus.Cancelled);

        var client = CreateAuthenticatedClient();
        var response = await client.PutAsync($"/api/Order/{orderId}/cancel", null);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);

        using var scope = _factory.Services.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        var product = await context.products.FirstAsync(p => p.Id == productId);
        Assert.Equal(3, product.Stock); // unchanged, not double-restored
    }

    // ── IDOR: order retrieval isolation ──────────────────────────────────────

    [Fact]
    public async Task GetOrder_ReturnsNotFound_ForAnotherUsersOrder()
    {
        var productId = await SeedProductAsync(price: 10m, stock: 5);
        var otherUsersOrderId = await SeedOrderAsync(OtherUserId, productId, quantity: 1, price: 10m, OrderStatus.Processing);

        var client = CreateAuthenticatedClient();
        var response = await client.GetAsync($"/api/Order/{otherUsersOrderId}");

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task CancelOrder_ReturnsNotFound_ForAnotherUsersOrder()
    {
        var productId = await SeedProductAsync(price: 10m, stock: 5);
        var otherUsersOrderId = await SeedOrderAsync(OtherUserId, productId, quantity: 1, price: 10m, OrderStatus.Processing);

        var client = CreateAuthenticatedClient();
        var response = await client.PutAsync($"/api/Order/{otherUsersOrderId}/cancel", null);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);

        using var scope = _factory.Services.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        var product = await context.products.FirstAsync(p => p.Id == productId);
        Assert.Equal(5, product.Stock); // an IDOR cancel must never restore someone else's stock
    }

    [Fact]
    public async Task GetMyOrders_OnlyReturnsAuthenticatedUsersOwnOrders()
    {
        var productId = await SeedProductAsync(price: 10m, stock: 5);
        var myOrderId = await SeedOrderAsync(TestUserId, productId, quantity: 1, price: 10m, OrderStatus.Processing);
        await SeedOrderAsync(OtherUserId, productId, quantity: 1, price: 10m, OrderStatus.Processing);

        var client = CreateAuthenticatedClient();
        var response = await client.GetAsync("/api/Order/mine");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var orders = JsonSerializer.Deserialize<List<OrderSummaryDto>>(
            await response.Content.ReadAsStringAsync(), JsonOptions);

        Assert.NotNull(orders);
        var order = Assert.Single(orders!);
        Assert.Equal(myOrderId, order.Id);
    }

    // ── Manual controller construction, used only for the concurrency test above
    // where precise control over which DbContext instance backs the controller
    // (and what it has already tracked) is required. ─────────────────────────

    private static OrderController CreateOrderController(ApplicationDbContext context, string userId)
    {
        var mapper = new MapperConfiguration(cfg => cfg.AddProfile<MappingProfile>()).CreateMapper();
        var configuration = new ConfigurationBuilder().Build();

        var controller = new OrderController(
            context,
            mapper,
            configuration,
            NullLogger<OrderController>.Instance,
            new AlwaysPassRecaptchaService(),
            new NoOpUserBehaviorTrackingService(),
            new FixedSessionIdService());

        var httpContext = new DefaultHttpContext
        {
            User = new ClaimsPrincipal(new ClaimsIdentity(
                new[] { new Claim(ClaimTypes.NameIdentifier, userId) }, "TestScheme"))
        };
        controller.ControllerContext = new ControllerContext { HttpContext = httpContext };
        return controller;
    }

    private sealed class AlwaysPassRecaptchaService : IRecaptchaService
    {
        public Task<bool> ValidateTokenAsync(string? token, string expectedAction, decimal minimumScore = 0.5m, CancellationToken cancellationToken = default)
            => Task.FromResult(true);
    }

    private sealed class NoOpUserBehaviorTrackingService : IUserBehaviorTrackingService
    {
        public Task TrackAsync(BehaviorEventRequestDto request, string? userId, string? sessionId, CancellationToken cancellationToken = default)
            => Task.CompletedTask;
    }

    private sealed class FixedSessionIdService : ISessionIdService
    {
        public string ResolveSessionId(HttpContext context) => "test-session";
    }
}

/// <summary>
/// Same setup as TestApplicationFactory, but additionally replaces IRecaptchaService with
/// a fake that always succeeds, since OrderController.CheckOut/CreateStripeCheckoutSession
/// call out to Google's real reCAPTCHA API otherwise (which is unreachable/unwanted in tests).
/// </summary>
public sealed class OrderTestApplicationFactory : WebApplicationFactory<Program>
{
    // Generated once and captured by the options delegate below, not evaluated inline inside
    // it — AddDbContext registers DbContextOptions<ApplicationDbContext> with Scoped lifetime,
    // so an inline Guid.NewGuid() would run again for every new scope (every HTTP request,
    // every manually-created scope), each silently getting its own private InMemory store.
    private readonly string _dbName = $"MarketyOrderTests-{Guid.NewGuid()}";

    public OrderTestApplicationFactory()
    {
        Environment.SetEnvironmentVariable("Jwt__Key", "TestJwtSigningKey_AtLeast32Characters_Long");
        Environment.SetEnvironmentVariable("Jwt__Issuer", "TestIssuer");
        Environment.SetEnvironmentVariable("Jwt__Audience", "TestAudience");
        Environment.SetEnvironmentVariable("CatalogSeed__Enabled", "false");
        Environment.SetEnvironmentVariable("AllowedOrigins__0", "http://localhost:3000");
        Environment.SetEnvironmentVariable("ConnectionStrings__DefaultConnection", "Server=(localdb)\\mssqllocaldb;Database=MarketyTests;Trusted_Connection=True;");
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Development");
        builder.ConfigureAppConfiguration((_, config) =>
        {
            config.AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Jwt:Key"] = "TestJwtSigningKey_AtLeast32Characters_Long",
                ["Jwt:Issuer"] = "TestIssuer",
                ["Jwt:Audience"] = "TestAudience",
                ["CatalogSeed:Enabled"] = "false",
                ["ConnectionStrings:DefaultConnection"] = "Server=(localdb)\\mssqllocaldb;Database=MarketyTests;Trusted_Connection=True;",
                ["AllowedOrigins:0"] = "http://localhost:3000"
            });
        });

        builder.ConfigureServices(services =>
        {
            services.RemoveAll<DbContextOptions<ApplicationDbContext>>();
            services.AddDbContext<ApplicationDbContext>(options =>
                options.UseInMemoryDatabase(_dbName)
                    // CheckOut wraps its work in Database.BeginTransactionAsync(); the InMemory
                    // provider doesn't support real transactions and throws on that by default.
                    .ConfigureWarnings(w => w.Ignore(InMemoryEventId.TransactionIgnoredWarning)));

            services.RemoveAll<IRecaptchaService>();
            services.AddScoped<IRecaptchaService, FakeRecaptchaService>();

            services.AddAuthentication(options =>
            {
                options.DefaultAuthenticateScheme = TestAuthHandler.SchemeName;
                options.DefaultChallengeScheme = TestAuthHandler.SchemeName;
                options.DefaultForbidScheme = TestAuthHandler.SchemeName;
            }).AddScheme<Microsoft.AspNetCore.Authentication.AuthenticationSchemeOptions, TestAuthHandler>(TestAuthHandler.SchemeName, _ => { });
        });
    }

    private sealed class FakeRecaptchaService : IRecaptchaService
    {
        public Task<bool> ValidateTokenAsync(string? token, string expectedAction, decimal minimumScore = 0.5m, CancellationToken cancellationToken = default)
            => Task.FromResult(true);
    }
}
