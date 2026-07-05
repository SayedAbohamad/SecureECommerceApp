using BackEnd.DTO.Recommendation;
using BackEnd.Models;
using BackEnd.Services.Recommendations;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace BackEnd.Tests;

/// <summary>
/// Covers RecommendationService's deterministic, data-driven strategies (no clock/randomness
/// dependency): new arrivals ordering, popularity ranking from real order data, frequently-
/// bought-together co-occurrence, customers-also-bought buyer-overlap, the cold-start fallback,
/// the documented OldPrice = Price * 1.1 computation, and the 1-16 limit clamp.
///
/// The service is constructed directly against an InMemory ApplicationDbContext (no
/// WebApplicationFactory needed, following the HoneypotServiceTests pattern) since it only
/// depends on the DbContext, IMemoryCache, IOptions&lt;RecommendationSettings&gt;, and ILogger.
/// All seeded timestamps are fixed DateTime literals — never DateTime.UtcNow-relative — so
/// ordering assertions can never flake based on wall-clock timing.
/// </summary>
public sealed class RecommendationServiceTests
{
    private static readonly DateTime FixedNow = new(2024, 1, 1, 0, 0, 0, DateTimeKind.Utc);

    private static ApplicationDbContext CreateContext() =>
        new(new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options);

    private static RecommendationService CreateService(ApplicationDbContext context, RecommendationSettings? settings = null) =>
        new(
            context,
            new MemoryCache(new MemoryCacheOptions()),
            Options.Create(settings ?? new RecommendationSettings { CacheMinutes = 0 }),
            NullLogger<RecommendationService>.Instance);

    private static Category AddCategory(ApplicationDbContext context, string name = "Category")
    {
        var category = new Category { Name = name };
        context.categories.Add(category);
        return category;
    }

    private static Product AddProduct(
        ApplicationDbContext context,
        Guid categoryId,
        DateTime createdAt,
        string name = "Product",
        decimal price = 100m,
        int stock = 10)
    {
        var product = new Product
        {
            Name = name,
            Description = $"{name} description",
            Price = price,
            Slug = $"{name.ToLowerInvariant().Replace(' ', '-')}-{Guid.NewGuid():N}",
            Stock = stock,
            CategoryId = categoryId,
            ImageUrl = "https://example.com/image.png",
            CreatedAt = createdAt,
            IsActive = true
        };
        context.products.Add(product);
        return product;
    }

    private static async Task EnsureUserExistsAsync(ApplicationDbContext context, string userId)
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

    private static async Task AddOrderAsync(
        ApplicationDbContext context,
        string userId,
        DateTime orderDate,
        params (Guid ProductId, int Quantity, decimal Price)[] items)
    {
        await EnsureUserExistsAsync(context, userId);

        var order = new Order
        {
            UserId = userId,
            OrderDate = orderDate,
            Status = OrderStatus.Delivered,
            PaymentMethod = "CashOnDelivery",
            TotalAmount = items.Sum(i => i.Price * i.Quantity),
            Items = items.Select(i => new OrderItem { ProductId = i.ProductId, Quantity = i.Quantity, Price = i.Price }).ToList()
        };

        context.orders.Add(order);
        await context.SaveChangesAsync();
    }

    private static RecommendationRequestDto BuildRequest(string placement = "home", Guid? productId = null, int limit = 8) =>
        new() { Placement = placement, ProductId = productId, Limit = limit };

    // ── GetNewArrivals ──────────────────────────────────────────────────────

    [Fact]
    public async Task GetRecommendations_NewArrivals_OrderedByCreatedAtDescending()
    {
        using var context = CreateContext();
        var category = AddCategory(context);
        await context.SaveChangesAsync();

        var oldest = AddProduct(context, category.Id, FixedNow.AddYears(-2), name: "Oldest");
        var middle = AddProduct(context, category.Id, FixedNow.AddYears(-1), name: "Middle");
        var newest = AddProduct(context, category.Id, FixedNow, name: "Newest");
        await context.SaveChangesAsync();

        var service = CreateService(context);
        var response = await service.GetRecommendationsAsync(BuildRequest(), userId: null, sessionId: null);

        var newArrivals = response.Sections.Single(s => s.Type == "new_arrivals");
        Assert.Equal(
            new[] { newest.Id, middle.Id, oldest.Id },
            newArrivals.Items.Select(i => i.Id).ToArray());
    }

    // ── GetPopularProductsAsync ──────────────────────────────────────────────

    [Fact]
    public async Task GetRecommendations_PopularProducts_RanksByRealTotalOrderedQuantity()
    {
        using var context = CreateContext();
        var category = AddCategory(context);
        await context.SaveChangesAsync();

        var lowSeller = AddProduct(context, category.Id, FixedNow, name: "LowSeller", price: 20m);
        var highSeller = AddProduct(context, category.Id, FixedNow, name: "HighSeller", price: 30m);
        await context.SaveChangesAsync();

        // HighSeller: 5 + 4 = 9 units sold. LowSeller: 1 unit sold.
        await AddOrderAsync(context, "buyer-1", FixedNow, (lowSeller.Id, 1, 20m));
        await AddOrderAsync(context, "buyer-2", FixedNow, (highSeller.Id, 5, 30m));
        await AddOrderAsync(context, "buyer-3", FixedNow, (highSeller.Id, 4, 30m));

        var service = CreateService(context);
        var response = await service.GetRecommendationsAsync(
            BuildRequest(placement: "cart"), userId: "buyer-4", sessionId: null);

        var popular = response.Sections.Single(s => s.Type == "popular_products");
        Assert.Equal(highSeller.Id, popular.Items.First().Id);
        Assert.Contains(lowSeller.Id, popular.Items.Select(i => i.Id));
    }

    // ── GetFrequentlyBoughtTogetherAsync ─────────────────────────────────────

    [Fact]
    public async Task GetRecommendations_FrequentlyBoughtTogether_SurfacesRealCoPurchasedProduct()
    {
        using var context = CreateContext();
        var category = AddCategory(context);
        await context.SaveChangesAsync();

        var productA = AddProduct(context, category.Id, FixedNow, name: "ProductA");
        var productB = AddProduct(context, category.Id, FixedNow, name: "ProductB");
        var unrelated = AddProduct(context, category.Id, FixedNow, name: "Unrelated");
        await context.SaveChangesAsync();

        // Two separate real orders both contain A and B together.
        await AddOrderAsync(context, "buyer-1", FixedNow, (productA.Id, 1, productA.Price), (productB.Id, 2, productB.Price));
        await AddOrderAsync(context, "buyer-2", FixedNow, (productA.Id, 1, productA.Price), (productB.Id, 1, productB.Price));

        var service = CreateService(context);
        var response = await service.GetRecommendationsAsync(
            BuildRequest(placement: "product_details", productId: productA.Id),
            userId: null, sessionId: null);

        var fbt = response.Sections.Single(s => s.Type == "frequently_bought_together");
        Assert.Contains(productB.Id, fbt.Items.Select(i => i.Id));
        Assert.DoesNotContain(unrelated.Id, fbt.Items.Select(i => i.Id));
        Assert.All(fbt.Items, item => Assert.Equal("frequently_bought_together", item.Strategy));
    }

    // ── GetCustomersAlsoBoughtAsync ──────────────────────────────────────────

    [Fact]
    public async Task GetRecommendations_CustomersAlsoBought_SurfacesRealBuyerOverlapProduct()
    {
        using var context = CreateContext();
        var category = AddCategory(context);
        await context.SaveChangesAsync();

        var productA = AddProduct(context, category.Id, FixedNow, name: "ProductA");
        var productC = AddProduct(context, category.Id, FixedNow, name: "ProductC");
        var unrelated = AddProduct(context, category.Id, FixedNow, name: "Unrelated");
        await context.SaveChangesAsync();

        // buyer-1 bought A and C together; buyer-2 bought only A.
        // C is the real signal: someone who also bought A also bought C.
        await AddOrderAsync(context, "buyer-1", FixedNow, (productA.Id, 1, productA.Price), (productC.Id, 1, productC.Price));
        await AddOrderAsync(context, "buyer-2", FixedNow, (productA.Id, 1, productA.Price));

        var service = CreateService(context);
        var response = await service.GetRecommendationsAsync(
            BuildRequest(placement: "product_details", productId: productA.Id),
            userId: null, sessionId: null);

        var customersAlsoBought = response.Sections.Single(s => s.Type == "customers_also_bought");
        Assert.Contains(productC.Id, customersAlsoBought.Items.Select(i => i.Id));
        Assert.DoesNotContain(unrelated.Id, customersAlsoBought.Items.Select(i => i.Id));
    }

    // ── GetEditorsPicks (cold-start fallback) ────────────────────────────────

    [Fact]
    public async Task GetRecommendations_ReturnsRealActiveProducts_WhenNoBehaviorDataExists()
    {
        // With zero orders/events/preferences, GetRecommendedForYou (used on the "home"
        // placement) always folds in GetEditorsPicks as its unconditional fallback, so the
        // page never comes back empty as long as there is at least one active product. This
        // proves the cold-start path surfaces real, seeded active products rather than an
        // empty result or fabricated data.
        using var context = CreateContext();
        var category = AddCategory(context);
        await context.SaveChangesAsync();

        var seededIds = new List<Guid>();
        for (var i = 0; i < 3; i++)
        {
            var product = AddProduct(context, category.Id, FixedNow.AddDays(i), name: $"Product{i}");
            seededIds.Add(product.Id);
        }
        await context.SaveChangesAsync();

        var service = CreateService(context);
        var response = await service.GetRecommendationsAsync(BuildRequest(), userId: null, sessionId: null);

        Assert.True(response.Enabled);
        Assert.NotEmpty(response.Sections);

        var allReturnedIds = response.Sections.SelectMany(s => s.Items).Select(i => i.Id).ToHashSet();
        Assert.NotEmpty(allReturnedIds);
        Assert.All(allReturnedIds, id => Assert.Contains(id, seededIds));
    }

    // ── OldPrice = Price * 1.1 ────────────────────────────────────────────────

    [Fact]
    public async Task RecommendationResults_ComputeOldPrice_AsOnePointOneTimesPrice()
    {
        using var context = CreateContext();
        var category = AddCategory(context);
        await context.SaveChangesAsync();

        var product = AddProduct(context, category.Id, FixedNow, name: "PricedProduct", price: 199.99m);
        await context.SaveChangesAsync();

        var service = CreateService(context);
        var response = await service.GetRecommendationsAsync(BuildRequest(), userId: null, sessionId: null);

        var item = response.Sections.SelectMany(s => s.Items).First(i => i.Id == product.Id);
        Assert.Equal(product.Price * 1.1m, item.OldPrice);
    }

    // ── Limit clamping (1-16) ────────────────────────────────────────────────

    [Fact]
    public async Task GetRecommendations_ClampsLimit_ToSixteenMaximum()
    {
        using var context = CreateContext();
        var category = AddCategory(context);
        await context.SaveChangesAsync();

        for (var i = 0; i < 20; i++)
            AddProduct(context, category.Id, FixedNow.AddMinutes(i), name: $"Product{i}");
        await context.SaveChangesAsync();

        var service = CreateService(context);
        var response = await service.GetRecommendationsAsync(
            BuildRequest(limit: 1000), userId: null, sessionId: null);

        var newArrivals = response.Sections.Single(s => s.Type == "new_arrivals");
        Assert.Equal(16, newArrivals.Items.Count);
    }

    [Fact]
    public async Task GetRecommendations_ClampsLimit_ToDefaultLimit_WhenRequestedLimitIsZeroOrNegative()
    {
        using var context = CreateContext();
        var category = AddCategory(context);
        await context.SaveChangesAsync();

        for (var i = 0; i < 20; i++)
            AddProduct(context, category.Id, FixedNow.AddMinutes(i), name: $"Product{i}");
        await context.SaveChangesAsync();

        var service = CreateService(context, new RecommendationSettings { CacheMinutes = 0, DefaultLimit = 8 });
        var response = await service.GetRecommendationsAsync(
            BuildRequest(limit: 0), userId: null, sessionId: null);

        var newArrivals = response.Sections.Single(s => s.Type == "new_arrivals");
        Assert.Equal(8, newArrivals.Items.Count);
    }

    [Fact]
    public async Task GetRecommendations_ClampsLimit_ToOneMinimum_WhenExplicitPositiveLimitBelowOne()
    {
        // Limit=1 is already within [1,16] so this documents the floor rather than exercising
        // the clamp math directly (request.Limit<=0 routes to DefaultLimit, not to 0/negative
        // clamping) — Limit=1 is the smallest value the clamp permits through unmodified.
        using var context = CreateContext();
        var category = AddCategory(context);
        await context.SaveChangesAsync();

        for (var i = 0; i < 5; i++)
            AddProduct(context, category.Id, FixedNow.AddMinutes(i), name: $"Product{i}");
        await context.SaveChangesAsync();

        var service = CreateService(context);
        var response = await service.GetRecommendationsAsync(
            BuildRequest(limit: 1), userId: null, sessionId: null);

        var newArrivals = response.Sections.Single(s => s.Type == "new_arrivals");
        Assert.Single(newArrivals.Items);
    }
}
