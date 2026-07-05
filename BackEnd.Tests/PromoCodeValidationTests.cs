using System.Security.Claims;
using AutoMapper;
using BackEnd.Controllers;
using BackEnd.Helper;
using BackEnd.Models;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;

namespace BackEnd.Tests;

/// <summary>
/// Covers where promo-code validation actually lives: PromoCodeController.Validate (the
/// "/api/PromoCode/validate" action used by checkout to preview a discount). OrderController.CheckOut
/// duplicates the same discount-calculation switch inline (verified by reading both controllers), but
/// Validate is the dedicated, publicly documented validation entry point, so it is exercised directly
/// here against an InMemory ApplicationDbContext (HoneypotServiceTests pattern) rather than through a
/// full WebApplicationFactory, since the action only depends on the DbContext, IMapper, ILogger, and
/// the current ClaimsPrincipal.
/// </summary>
public sealed class PromoCodeValidationTests
{
    private static readonly DateTime FixedNow = DateTime.Now;

    private static ApplicationDbContext CreateContext() =>
        new(new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options);

    private static IMapper CreateMapper() =>
        new MapperConfiguration(cfg => cfg.AddProfile<MappingProfile>()).CreateMapper();

    private static PromoCodeController CreateController(ApplicationDbContext context, string? userId = null)
    {
        var controller = new PromoCodeController(context, CreateMapper(), NullLogger<PromoCodeController>.Instance);

        var claims = new List<Claim>();
        if (!string.IsNullOrEmpty(userId))
            claims.Add(new Claim(ClaimTypes.NameIdentifier, userId));

        controller.ControllerContext = new ControllerContext
        {
            HttpContext = new DefaultHttpContext
            {
                User = new ClaimsPrincipal(new ClaimsIdentity(claims, "Test"))
            }
        };

        return controller;
    }

    private static PromoCode BuildPromoCode(
        string code,
        DiscountType discountType,
        decimal discountValue,
        decimal? minimumOrderAmount = null,
        decimal? maxDiscountAmount = null,
        int? maxUsageCount = null,
        int currentUsageCount = 0,
        int? maxUsagePerUser = null,
        DateTime? startDate = null,
        DateTime? expirationDate = null,
        Guid? applicableCategoryId = null,
        Guid? applicableProductId = null,
        bool isActive = true) =>
        new()
        {
            Code = code.ToUpperInvariant(),
            Description = $"Promo {code}",
            DiscountType = discountType,
            DiscountValue = discountValue,
            MinimumOrderAmount = minimumOrderAmount,
            MaxDiscountAmount = maxDiscountAmount,
            MaxUsageCount = maxUsageCount,
            CurrentUsageCount = currentUsageCount,
            MaxUsagePerUser = maxUsagePerUser,
            StartDate = startDate,
            ExpirationDate = expirationDate,
            ApplicableCategoryId = applicableCategoryId,
            ApplicableProductId = applicableProductId,
            IsActive = isActive
        };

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

    private static async Task AddOrderUsingPromoAsync(ApplicationDbContext context, string userId, string promoCode)
    {
        await EnsureUserExistsAsync(context, userId);
        context.orders.Add(new Order
        {
            UserId = userId,
            OrderDate = DateTime.UtcNow,
            Status = OrderStatus.Delivered,
            PaymentMethod = "CashOnDelivery",
            TotalAmount = 100m,
            PromoCode = promoCode,
            Items = new List<OrderItem>()
        });
        await context.SaveChangesAsync();
    }

    private static object GetOkValue(ActionResult result)
    {
        var ok = Assert.IsType<OkObjectResult>(result);
        Assert.NotNull(ok.Value);
        return ok.Value!;
    }

    private static T GetProp<T>(object value, string propertyName)
    {
        var property = value.GetType().GetProperty(propertyName);
        Assert.NotNull(property);
        return (T)property!.GetValue(value)!;
    }

    // ── Percentage discount + MaxDiscountAmount cap ──────────────────────────

    [Fact]
    public async Task Validate_Percentage_CapsDiscountAtMaxDiscountAmount()
    {
        using var context = CreateContext();
        context.PromoCodes.Add(BuildPromoCode("SAVE50", DiscountType.Percentage, discountValue: 50m, maxDiscountAmount: 20m));
        await context.SaveChangesAsync();

        var controller = CreateController(context, "user-1");
        var result = await controller.Validate(new ValidatePromoCodeRequest { Code = "save50", OrderTotal = 100m });

        var value = GetOkValue(result);
        Assert.Equal(20m, GetProp<decimal>(value, "calculatedDiscount")); // 50% of 100 = 50, capped to 20
    }

    [Fact]
    public async Task Validate_Percentage_ComputesUncappedDiscount_WhenUnderCapOrNoCapSet()
    {
        using var context = CreateContext();
        context.PromoCodes.Add(BuildPromoCode("SAVE10", DiscountType.Percentage, discountValue: 10m));
        await context.SaveChangesAsync();

        var controller = CreateController(context, "user-1");
        var result = await controller.Validate(new ValidatePromoCodeRequest { Code = "SAVE10", OrderTotal = 200m });

        var value = GetOkValue(result);
        Assert.Equal(20m, GetProp<decimal>(value, "calculatedDiscount")); // 10% of 200 = 20, no cap
    }

    // ── FixedAmount discount, never exceeds order total ──────────────────────

    [Fact]
    public async Task Validate_FixedAmount_DoesNotExceedOrderTotal()
    {
        using var context = CreateContext();
        context.PromoCodes.Add(BuildPromoCode("FIXED500", DiscountType.FixedAmount, discountValue: 500m));
        await context.SaveChangesAsync();

        var controller = CreateController(context, "user-1");
        var result = await controller.Validate(new ValidatePromoCodeRequest { Code = "FIXED500", OrderTotal = 100m });

        var value = GetOkValue(result);
        // Discount is capped at the applicable subtotal (100), so total-after-discount can never go negative.
        Assert.Equal(100m, GetProp<decimal>(value, "calculatedDiscount"));
    }

    [Fact]
    public async Task Validate_FixedAmount_ComputesExactAmount_WhenBelowOrderTotal()
    {
        using var context = CreateContext();
        context.PromoCodes.Add(BuildPromoCode("FIXED15", DiscountType.FixedAmount, discountValue: 15m));
        await context.SaveChangesAsync();

        var controller = CreateController(context, "user-1");
        var result = await controller.Validate(new ValidatePromoCodeRequest { Code = "FIXED15", OrderTotal = 100m });

        var value = GetOkValue(result);
        Assert.Equal(15m, GetProp<decimal>(value, "calculatedDiscount"));
    }

    // ── FreeShipping ──────────────────────────────────────────────────────────

    [Fact]
    public async Task Validate_FreeShipping_IsValid_WithZeroLineItemDiscount()
    {
        // Per the source (PromoCodeController.Validate's switch), FreeShipping deliberately
        // contributes 0 to calculatedDiscount — the shipping-fee waiver itself is applied
        // elsewhere at checkout, not here. This documents that actual (not assumed) behavior.
        using var context = CreateContext();
        context.PromoCodes.Add(BuildPromoCode("FREESHIP", DiscountType.FreeShipping, discountValue: 0m));
        await context.SaveChangesAsync();

        var controller = CreateController(context, "user-1");
        var result = await controller.Validate(new ValidatePromoCodeRequest { Code = "FREESHIP", OrderTotal = 100m });

        var value = GetOkValue(result);
        Assert.True(GetProp<bool>(value, "valid"));
        Assert.Equal(0m, GetProp<decimal>(value, "calculatedDiscount"));
        Assert.Equal("FreeShipping", GetProp<string>(value, "discountType"));
    }

    // ── MinimumOrderAmount gate ───────────────────────────────────────────────

    [Fact]
    public async Task Validate_RejectsOrder_BelowMinimumOrderAmount()
    {
        using var context = CreateContext();
        context.PromoCodes.Add(BuildPromoCode("MIN50", DiscountType.Percentage, discountValue: 10m, minimumOrderAmount: 50m));
        await context.SaveChangesAsync();

        var controller = CreateController(context, "user-1");
        var result = await controller.Validate(new ValidatePromoCodeRequest { Code = "MIN50", OrderTotal = 30m });

        Assert.IsType<BadRequestObjectResult>(result);
    }

    [Fact]
    public async Task Validate_AllowsOrder_AtOrAboveMinimumOrderAmount()
    {
        using var context = CreateContext();
        context.PromoCodes.Add(BuildPromoCode("MIN50", DiscountType.Percentage, discountValue: 10m, minimumOrderAmount: 50m));
        await context.SaveChangesAsync();

        var controller = CreateController(context, "user-1");
        var result = await controller.Validate(new ValidatePromoCodeRequest { Code = "MIN50", OrderTotal = 50m });

        GetOkValue(result); // does not throw / is Ok
    }

    // ── Expired / not-yet-started ─────────────────────────────────────────────

    [Fact]
    public async Task Validate_RejectsExpiredCode()
    {
        using var context = CreateContext();
        context.PromoCodes.Add(BuildPromoCode(
            "EXPIRED", DiscountType.Percentage, discountValue: 10m,
            expirationDate: FixedNow.AddYears(-1)));
        await context.SaveChangesAsync();

        var controller = CreateController(context, "user-1");
        var result = await controller.Validate(new ValidatePromoCodeRequest { Code = "EXPIRED", OrderTotal = 100m });

        Assert.IsType<BadRequestObjectResult>(result);
    }

    [Fact]
    public async Task Validate_RejectsCode_NotYetStarted()
    {
        using var context = CreateContext();
        context.PromoCodes.Add(BuildPromoCode(
            "FUTURE", DiscountType.Percentage, discountValue: 10m,
            startDate: FixedNow.AddYears(1)));
        await context.SaveChangesAsync();

        var controller = CreateController(context, "user-1");
        var result = await controller.Validate(new ValidatePromoCodeRequest { Code = "FUTURE", OrderTotal = 100m });

        Assert.IsType<BadRequestObjectResult>(result);
    }

    [Fact]
    public async Task Validate_AllowsCode_WithinItsActiveDateWindow()
    {
        using var context = CreateContext();
        context.PromoCodes.Add(BuildPromoCode(
            "WITHIN", DiscountType.Percentage, discountValue: 10m,
            startDate: FixedNow.AddYears(-1), expirationDate: FixedNow.AddYears(1)));
        await context.SaveChangesAsync();

        var controller = CreateController(context, "user-1");
        var result = await controller.Validate(new ValidatePromoCodeRequest { Code = "WITHIN", OrderTotal = 100m });

        GetOkValue(result);
    }

    // ── MaxUsageCount / CurrentUsageCount exhausted ──────────────────────────

    [Fact]
    public async Task Validate_RejectsCode_WhenMaxUsageCountExhausted()
    {
        using var context = CreateContext();
        context.PromoCodes.Add(BuildPromoCode(
            "USED5", DiscountType.Percentage, discountValue: 10m,
            maxUsageCount: 5, currentUsageCount: 5));
        await context.SaveChangesAsync();

        var controller = CreateController(context, "user-1");
        var result = await controller.Validate(new ValidatePromoCodeRequest { Code = "USED5", OrderTotal = 100m });

        Assert.IsType<BadRequestObjectResult>(result);
    }

    [Fact]
    public async Task Validate_AllowsCode_WhenMaxUsageCountNotYetReached()
    {
        using var context = CreateContext();
        context.PromoCodes.Add(BuildPromoCode(
            "USED4OF5", DiscountType.Percentage, discountValue: 10m,
            maxUsageCount: 5, currentUsageCount: 4));
        await context.SaveChangesAsync();

        var controller = CreateController(context, "user-1");
        var result = await controller.Validate(new ValidatePromoCodeRequest { Code = "USED4OF5", OrderTotal = 100m });

        GetOkValue(result);
    }

    // ── MaxUsagePerUser gate (tracked via Order.PromoCode + Order.UserId) ────

    [Fact]
    public async Task Validate_RejectsUser_WhoAlreadyUsedCodeMaxTimesAllowed()
    {
        using var context = CreateContext();
        context.PromoCodes.Add(BuildPromoCode("ONEPERUSER", DiscountType.Percentage, discountValue: 10m, maxUsagePerUser: 1));
        await context.SaveChangesAsync();

        // This user already redeemed the code once, tracked via a past Order row referencing it.
        await AddOrderUsingPromoAsync(context, "repeat-user", "ONEPERUSER");

        var controller = CreateController(context, "repeat-user");
        var result = await controller.Validate(new ValidatePromoCodeRequest { Code = "ONEPERUSER", OrderTotal = 100m });

        Assert.IsType<BadRequestObjectResult>(result);
    }

    [Fact]
    public async Task Validate_AllowsUser_WhoHasNotYetReachedMaxUsagePerUser()
    {
        using var context = CreateContext();
        context.PromoCodes.Add(BuildPromoCode("ONEPERUSER", DiscountType.Percentage, discountValue: 10m, maxUsagePerUser: 1));
        await context.SaveChangesAsync();

        // A different user has never used this code before.
        var controller = CreateController(context, "fresh-user");
        var result = await controller.Validate(new ValidatePromoCodeRequest { Code = "ONEPERUSER", OrderTotal = 100m });

        GetOkValue(result);
    }

    // ── Category/product restriction requires a matching cart item ──────────

    [Fact]
    public async Task Validate_RejectsCategoryRestrictedCode_WhenCartHasNoMatchingCategoryItem()
    {
        using var context = CreateContext();

        var matchingCategory = new Category { Name = "Matching Category" };
        var otherCategory = new Category { Name = "Other Category" };
        context.categories.AddRange(matchingCategory, otherCategory);
        await context.SaveChangesAsync();

        var otherProduct = new Product
        {
            Name = "OtherProduct", Description = "d", Price = 50m, Slug = $"other-{Guid.NewGuid():N}",
            Stock = 10, CategoryId = otherCategory.Id, ImageUrl = "https://example.com/x.png"
        };
        context.products.Add(otherProduct);
        await context.SaveChangesAsync();

        context.PromoCodes.Add(BuildPromoCode(
            "CATONLY", DiscountType.Percentage, discountValue: 10m,
            applicableCategoryId: matchingCategory.Id));
        await context.SaveChangesAsync();

        const string userId = "cart-user-1";
        await EnsureUserExistsAsync(context, userId);
        var cart = new Cart { UserId = userId, Items = new List<CartItem>() };
        context.Carts.Add(cart);
        await context.SaveChangesAsync();
        context.CartItems.Add(new CartItem { CartId = cart.Id, ProductId = otherProduct.Id, Quantity = 1 });
        await context.SaveChangesAsync();

        var controller = CreateController(context, userId);
        var result = await controller.Validate(new ValidatePromoCodeRequest { Code = "CATONLY", OrderTotal = 50m });

        Assert.IsType<BadRequestObjectResult>(result);
    }

    [Fact]
    public async Task Validate_CategoryRestrictedCode_AppliesDiscountOnlyToMatchingCategoryItems()
    {
        using var context = CreateContext();

        var matchingCategory = new Category { Name = "Matching Category" };
        var otherCategory = new Category { Name = "Other Category" };
        context.categories.AddRange(matchingCategory, otherCategory);
        await context.SaveChangesAsync();

        var matchingProduct = new Product
        {
            Name = "MatchingProduct", Description = "d", Price = 100m, Slug = $"match-{Guid.NewGuid():N}",
            Stock = 10, CategoryId = matchingCategory.Id, ImageUrl = "https://example.com/x.png"
        };
        var otherProduct = new Product
        {
            Name = "OtherProduct", Description = "d", Price = 50m, Slug = $"other-{Guid.NewGuid():N}",
            Stock = 10, CategoryId = otherCategory.Id, ImageUrl = "https://example.com/x.png"
        };
        context.products.AddRange(matchingProduct, otherProduct);
        await context.SaveChangesAsync();

        context.PromoCodes.Add(BuildPromoCode(
            "CATONLY10", DiscountType.Percentage, discountValue: 10m,
            applicableCategoryId: matchingCategory.Id));
        await context.SaveChangesAsync();

        const string userId = "cart-user-2";
        await EnsureUserExistsAsync(context, userId);
        var cart = new Cart { UserId = userId, Items = new List<CartItem>() };
        context.Carts.Add(cart);
        await context.SaveChangesAsync();
        context.CartItems.AddRange(
            new CartItem { CartId = cart.Id, ProductId = matchingProduct.Id, Quantity = 1 },
            new CartItem { CartId = cart.Id, ProductId = otherProduct.Id, Quantity = 1 });
        await context.SaveChangesAsync();

        var controller = CreateController(context, userId);
        // Cart subtotal is 150 (100 + 50), but only the matching-category item (100) is discountable.
        var result = await controller.Validate(new ValidatePromoCodeRequest { Code = "CATONLY10", OrderTotal = 150m });

        var value = GetOkValue(result);
        Assert.Equal(10m, GetProp<decimal>(value, "calculatedDiscount")); // 10% of 100, not 10% of 150
    }

    [Fact]
    public async Task Validate_RejectsProductRestrictedCode_WhenCartDoesNotContainThatProduct()
    {
        using var context = CreateContext();

        var category = new Category { Name = "Category" };
        context.categories.Add(category);
        await context.SaveChangesAsync();

        var targetProduct = new Product
        {
            Name = "TargetProduct", Description = "d", Price = 80m, Slug = $"target-{Guid.NewGuid():N}",
            Stock = 10, CategoryId = category.Id, ImageUrl = "https://example.com/x.png"
        };
        var otherProduct = new Product
        {
            Name = "OtherProduct", Description = "d", Price = 40m, Slug = $"other-{Guid.NewGuid():N}",
            Stock = 10, CategoryId = category.Id, ImageUrl = "https://example.com/x.png"
        };
        context.products.AddRange(targetProduct, otherProduct);
        await context.SaveChangesAsync();

        context.PromoCodes.Add(BuildPromoCode(
            "PRODONLY", DiscountType.Percentage, discountValue: 10m,
            applicableProductId: targetProduct.Id));
        await context.SaveChangesAsync();

        const string userId = "cart-user-3";
        await EnsureUserExistsAsync(context, userId);
        var cart = new Cart { UserId = userId, Items = new List<CartItem>() };
        context.Carts.Add(cart);
        await context.SaveChangesAsync();
        context.CartItems.Add(new CartItem { CartId = cart.Id, ProductId = otherProduct.Id, Quantity = 1 });
        await context.SaveChangesAsync();

        var controller = CreateController(context, userId);
        var result = await controller.Validate(new ValidatePromoCodeRequest { Code = "PRODONLY", OrderTotal = 40m });

        Assert.IsType<BadRequestObjectResult>(result);
    }

    [Fact]
    public async Task Validate_ProductRestrictedCode_AppliesDiscountOnlyToMatchingProduct()
    {
        using var context = CreateContext();

        var category = new Category { Name = "Category" };
        context.categories.Add(category);
        await context.SaveChangesAsync();

        var targetProduct = new Product
        {
            Name = "TargetProduct", Description = "d", Price = 80m, Slug = $"target-{Guid.NewGuid():N}",
            Stock = 10, CategoryId = category.Id, ImageUrl = "https://example.com/x.png"
        };
        var otherProduct = new Product
        {
            Name = "OtherProduct", Description = "d", Price = 40m, Slug = $"other-{Guid.NewGuid():N}",
            Stock = 10, CategoryId = category.Id, ImageUrl = "https://example.com/x.png"
        };
        context.products.AddRange(targetProduct, otherProduct);
        await context.SaveChangesAsync();

        context.PromoCodes.Add(BuildPromoCode(
            "PRODONLY10", DiscountType.Percentage, discountValue: 10m,
            applicableProductId: targetProduct.Id));
        await context.SaveChangesAsync();

        const string userId = "cart-user-4";
        await EnsureUserExistsAsync(context, userId);
        var cart = new Cart { UserId = userId, Items = new List<CartItem>() };
        context.Carts.Add(cart);
        await context.SaveChangesAsync();
        context.CartItems.AddRange(
            new CartItem { CartId = cart.Id, ProductId = targetProduct.Id, Quantity = 1 },
            new CartItem { CartId = cart.Id, ProductId = otherProduct.Id, Quantity = 1 });
        await context.SaveChangesAsync();

        var controller = CreateController(context, userId);
        // Cart subtotal is 120 (80 + 40), but only the targeted product (80) is discountable.
        var result = await controller.Validate(new ValidatePromoCodeRequest { Code = "PRODONLY10", OrderTotal = 120m });

        var value = GetOkValue(result);
        Assert.Equal(8m, GetProp<decimal>(value, "calculatedDiscount")); // 10% of 80, not 10% of 120
    }

    // ── Not found / inactive ──────────────────────────────────────────────────

    [Fact]
    public async Task Validate_ReturnsNotFound_WhenCodeDoesNotExist()
    {
        using var context = CreateContext();
        var controller = CreateController(context, "user-1");

        var result = await controller.Validate(new ValidatePromoCodeRequest { Code = "NOPE", OrderTotal = 100m });

        Assert.IsType<NotFoundObjectResult>(result);
    }

    [Fact]
    public async Task Validate_RejectsInactiveCode()
    {
        using var context = CreateContext();
        context.PromoCodes.Add(BuildPromoCode("INACTIVE", DiscountType.Percentage, discountValue: 10m, isActive: false));
        await context.SaveChangesAsync();

        var controller = CreateController(context, "user-1");
        var result = await controller.Validate(new ValidatePromoCodeRequest { Code = "INACTIVE", OrderTotal = 100m });

        Assert.IsType<BadRequestObjectResult>(result);
    }
}
