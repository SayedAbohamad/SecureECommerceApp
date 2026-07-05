using System.Net;
using System.Text.Json;
using BackEnd.DTO.Cart;
using BackEnd.Models;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace BackEnd.Tests;

/// <summary>
/// Covers CartController: server-side total/price computation, stock validation,
/// IDOR protection (a user can only ever see/modify their own cart), and
/// authentication enforcement on [Authorize] endpoints.
///
/// xUnit creates a new instance of this test class per test method, so each test
/// gets its own fresh CartTestApplicationFactory (and therefore its own isolated
/// InMemory database) via the constructor below — no cross-test data pollution.
/// </summary>
public sealed class CartControllerTests : IDisposable
{
    private const string OtherUserId = "other-user";

    private readonly CartTestApplicationFactory _factory = new();
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    public void Dispose() => _factory.Dispose();

    private HttpClient CreateAuthenticatedClient(string role = "Customer")
    {
        var client = _factory.CreateClient();
        client.DefaultRequestHeaders.Add(TestAuthHandler.RoleHeader, role);
        return client;
    }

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

    /// <summary>Seeds a cart with a single item for the given user, bypassing the API.</summary>
    private async Task<Guid> SeedCartItemAsync(string userId, Guid productId, int quantity, string? size = null)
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

        var item = new CartItem { CartId = cart.Id, ProductId = productId, Quantity = quantity, Size = size };
        context.CartItems.Add(item);
        await context.SaveChangesAsync();
        return item.Id;
    }

    private static FormUrlEncodedContent BuildForm(IEnumerable<KeyValuePair<string, string?>> fields)
    {
        var filtered = fields
            .Where(kv => kv.Value != null)
            .Select(kv => new KeyValuePair<string, string>(kv.Key, kv.Value!));
        return new FormUrlEncodedContent(filtered);
    }

    // ── Authentication enforcement ──────────────────────────────────────────

    [Fact]
    public async Task GetCart_ReturnsUnauthorized_WhenAnonymous()
    {
        var client = _factory.CreateClient();

        var response = await client.GetAsync("/api/Cart/GetCart");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task AddToCart_ReturnsUnauthorized_WhenAnonymous()
    {
        var client = _factory.CreateClient();
        var form = BuildForm(new Dictionary<string, string?> { ["ProductId"] = Guid.NewGuid().ToString(), ["Quantity"] = "1" });

        var response = await client.PostAsync("/api/Cart", form);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task RemoveFromCart_ReturnsUnauthorized_WhenAnonymous()
    {
        var client = _factory.CreateClient();

        var response = await client.DeleteAsync($"/api/Cart/{Guid.NewGuid()}");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task UpdateCart_ReturnsUnauthorized_WhenAnonymous()
    {
        var client = _factory.CreateClient();
        var form = BuildForm(new Dictionary<string, string?> { ["ProductId"] = Guid.NewGuid().ToString(), ["Quantity"] = "1" });

        var request = new HttpRequestMessage(HttpMethod.Put, "/api/Cart") { Content = form };
        var response = await client.SendAsync(request);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    // ── Add to cart: happy path + server-computed total ─────────────────────

    [Fact]
    public async Task AddToCart_Succeeds_AndTotalIsComputedFromServerPrice_NotClientInput()
    {
        var productId = await SeedProductAsync(price: 25.50m, stock: 10);
        var client = CreateAuthenticatedClient();

        // AddCartItemDto has no Price/Total field, but even if a client stuffs an
        // extra "Price" field into the form, the server must ignore it entirely.
        var form = BuildForm(new Dictionary<string, string?>
        {
            ["ProductId"] = productId.ToString(),
            ["Quantity"] = "2",
            ["Price"] = "0.01"
        });

        var addResponse = await client.PostAsync("/api/Cart", form);
        Assert.Equal(HttpStatusCode.OK, addResponse.StatusCode);

        var getResponse = await client.GetAsync("/api/Cart/GetCart");
        Assert.Equal(HttpStatusCode.OK, getResponse.StatusCode);

        var items = JsonSerializer.Deserialize<List<CartItemDto>>(
            await getResponse.Content.ReadAsStringAsync(), JsonOptions);

        Assert.NotNull(items);
        var item = Assert.Single(items!);
        Assert.Equal(productId, item.ProductId);
        Assert.Equal(2, item.Quantity);
        Assert.Equal(25.50m, item.Price);
        Assert.Equal(51.00m, item.MyTotal);
    }

    // ── Stock validation ─────────────────────────────────────────────────────

    [Fact]
    public async Task AddToCart_RejectsQuantityGreaterThanAvailableStock()
    {
        var productId = await SeedProductAsync(price: 10m, stock: 3);
        var client = CreateAuthenticatedClient();

        var form = BuildForm(new Dictionary<string, string?>
        {
            ["ProductId"] = productId.ToString(),
            ["Quantity"] = "5"
        });

        var response = await client.PostAsync("/api/Cart", form);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);

        var getResponse = await client.GetAsync("/api/Cart/GetCart");
        var items = JsonSerializer.Deserialize<List<CartItemDto>>(
            await getResponse.Content.ReadAsStringAsync(), JsonOptions);
        Assert.Empty(items!);
    }

    [Fact]
    public async Task AddToCart_RejectsCumulativeQuantityGreaterThanAvailableStock()
    {
        var productId = await SeedProductAsync(price: 10m, stock: 3);
        var client = CreateAuthenticatedClient();

        var firstForm = BuildForm(new Dictionary<string, string?> { ["ProductId"] = productId.ToString(), ["Quantity"] = "2" });
        var firstResponse = await client.PostAsync("/api/Cart", firstForm);
        Assert.Equal(HttpStatusCode.OK, firstResponse.StatusCode);

        // 2 already in cart + 2 more = 4, which exceeds the stock of 3.
        var secondForm = BuildForm(new Dictionary<string, string?> { ["ProductId"] = productId.ToString(), ["Quantity"] = "2" });
        var secondResponse = await client.PostAsync("/api/Cart", secondForm);
        Assert.Equal(HttpStatusCode.BadRequest, secondResponse.StatusCode);

        var getResponse = await client.GetAsync("/api/Cart/GetCart");
        var items = JsonSerializer.Deserialize<List<CartItemDto>>(
            await getResponse.Content.ReadAsStringAsync(), JsonOptions);
        Assert.Equal(2, Assert.Single(items!).Quantity);
    }

    [Fact]
    public async Task AddToCart_ReturnsNotFound_WhenProductDoesNotExist()
    {
        var client = CreateAuthenticatedClient();
        var form = BuildForm(new Dictionary<string, string?> { ["ProductId"] = Guid.NewGuid().ToString(), ["Quantity"] = "1" });

        var response = await client.PostAsync("/api/Cart", form);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    // ── IDOR: cart isolation between users ───────────────────────────────────

    [Fact]
    public async Task GetCart_OnlyReturnsAuthenticatedUsersOwnItems()
    {
        var productId = await SeedProductAsync(price: 15m, stock: 20);
        await SeedCartItemAsync(OtherUserId, productId, quantity: 5);

        var client = CreateAuthenticatedClient();
        var response = await client.GetAsync("/api/Cart/GetCart");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var items = JsonSerializer.Deserialize<List<CartItemDto>>(
            await response.Content.ReadAsStringAsync(), JsonOptions);
        Assert.Empty(items!);
    }

    [Fact]
    public async Task RemoveFromCart_CannotRemoveAnotherUsersItem()
    {
        var productId = await SeedProductAsync(price: 15m, stock: 20);
        var otherUsersItemId = await SeedCartItemAsync(OtherUserId, productId, quantity: 5);

        var client = CreateAuthenticatedClient();
        var response = await client.DeleteAsync($"/api/Cart/{productId}");

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);

        using var scope = _factory.Services.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        var stillExists = await context.CartItems.AnyAsync(i => i.Id == otherUsersItemId);
        Assert.True(stillExists);
    }

    [Fact]
    public async Task UpdateCart_CannotUpdateAnotherUsersItem()
    {
        var productId = await SeedProductAsync(price: 15m, stock: 20);
        var otherUsersItemId = await SeedCartItemAsync(OtherUserId, productId, quantity: 5);

        var client = CreateAuthenticatedClient();
        var form = BuildForm(new Dictionary<string, string?> { ["ProductId"] = productId.ToString(), ["Quantity"] = "1" });
        var request = new HttpRequestMessage(HttpMethod.Put, "/api/Cart") { Content = form };

        var response = await client.SendAsync(request);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);

        using var scope = _factory.Services.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        var otherItem = await context.CartItems.FirstAsync(i => i.Id == otherUsersItemId);
        Assert.Equal(5, otherItem.Quantity);
    }
}

/// <summary>
/// Same shape as TestApplicationFactory (AiEndpointAuthorizationTests.cs), but the InMemory
/// database name is generated once here and captured by the options delegate, rather than
/// evaluated inline inside it. AddDbContext registers DbContextOptions&lt;ApplicationDbContext&gt;
/// with Scoped lifetime, so an inline `Guid.NewGuid()` runs again for every new scope (every
/// HTTP request, every manually-created scope) — each one would silently get its own private
/// InMemory store and never see data seeded/written by another scope. Cart tests seed data in
/// one scope and then exercise it through HTTP requests (a different scope), so this factory
/// needs a single, stable database name for its whole lifetime.
/// </summary>
public sealed class CartTestApplicationFactory : WebApplicationFactory<Program>
{
    private readonly string _dbName = $"MarketyCartTests-{Guid.NewGuid()}";

    public CartTestApplicationFactory()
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
                options.UseInMemoryDatabase(_dbName));

            services.AddAuthentication(options =>
            {
                options.DefaultAuthenticateScheme = TestAuthHandler.SchemeName;
                options.DefaultChallengeScheme = TestAuthHandler.SchemeName;
                options.DefaultForbidScheme = TestAuthHandler.SchemeName;
            }).AddScheme<Microsoft.AspNetCore.Authentication.AuthenticationSchemeOptions, TestAuthHandler>(TestAuthHandler.SchemeName, _ => { });
        });
    }
}
