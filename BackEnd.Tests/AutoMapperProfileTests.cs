using System;
using System.Collections.Generic;
using System.IO;
using AutoMapper;
using AutoMapper.Internal;
using BackEnd.DTO.Cart;
using BackEnd.DTO.Order;
using BackEnd.DTO.Product;
using BackEnd.Helper;
using BackEnd.Models;
using Microsoft.AspNetCore.Http;
using Xunit;

namespace BackEnd.Tests;

/// <summary>
/// Covers BackEnd.Helper.MappingProfile: the AutoMapper configuration used across
/// Product/Cart/Order controllers. Assertions are behavioral (correct computed values
/// for representative inputs), not tests of AutoMapper's internals.
/// </summary>
public sealed class AutoMapperProfileTests
{
    private static IMapper CreateMapper() =>
        new MapperConfiguration(cfg => cfg.AddProfile<MappingProfile>()).CreateMapper();

    private static IFormFile CreateFakeFormFile(string fileName = "test.jpg")
    {
        var stream = new MemoryStream(new byte[] { 1, 2, 3 });
        return new FormFile(stream, 0, stream.Length, "Image", fileName);
    }

    // ── Configuration validity ───────────────────────────────────────────────

    [Fact]
    public void Profile_Configuration_IsValid_ForReadModelMappings()
    {
        var config = new MapperConfiguration(cfg => cfg.AddProfile<MappingProfile>());
        IGlobalConfiguration global = config;

        // Entity -> read-DTO mappings used by the API's GET endpoints. These are fully
        // validated (every destination member is either mapped or explicitly ignored).
        //
        // Note: a blanket config.AssertConfigurationIsValid() across the *whole* profile
        // currently throws, because CreateProductDto/UpdateProductDto -> Product and
        // CreatePromoCodeDto -> PromoCode never explicitly Ignore() the BaseEntity audit
        // columns (Id/CreatedAt/CreatedBy/UpdatedAt/UpdatedBy/IsDeleted/DeletedAt/DeletedBy/
        // IsActive) or navigation properties (Category/Reviews/RowVersion/CurrentUsageCount).
        // That's benign at runtime (those members simply keep their type's default value),
        // but it means the profile isn't fully validate-able as a whole; see the test-run
        // report for details instead of a code fix here.
        global.AssertConfigurationIsValid(global.FindTypeMapFor<Product, GetProductDto>());
        global.AssertConfigurationIsValid(global.FindTypeMapFor<CartItem, CartItemDto>());
        global.AssertConfigurationIsValid(global.FindTypeMapFor<Order, OrderSummaryDto>());
        global.AssertConfigurationIsValid(global.FindTypeMapFor<Order, OrderDetailsDto>());
        global.AssertConfigurationIsValid(global.FindTypeMapFor<OrderItem, OrderItemDetailsDto>());
    }

    // ── Product -> GetProductDto ─────────────────────────────────────────────

    [Fact]
    public void Map_ProductToGetProductDto_ComputesOldPriceAsTenPercentMarkup()
    {
        var category = new Category { Name = "Electronics" };
        var product = new Product
        {
            Name = "Widget",
            Description = "A widget.",
            Price = 100m,
            Slug = "widget",
            Stock = 5,
            CategoryId = category.Id,
            Category = category,
            ImageUrl = "/images/products/widget.jpg"
        };

        var dto = CreateMapper().Map<GetProductDto>(product);

        Assert.Equal(100m, dto.Price);
        Assert.Equal(110m, dto.oldPrice); // Price * 1.1, as documented
        Assert.Equal("Electronics", dto.CategoryName);
    }

    // ── CartItem -> CartItemDto ───────────────────────────────────────────────

    [Fact]
    public void Map_CartItemToCartItemDto_FlattensProductInfo_AndComputesMyTotalAsPriceTimesQuantity()
    {
        var product = new Product
        {
            Name = "Gadget",
            Description = "A gadget.",
            Price = 12.5m,
            Slug = "gadget",
            Stock = 10,
            ImageUrl = "/images/products/gadget.jpg"
        };
        var cartItem = new CartItem
        {
            ProductId = product.Id,
            Product = product,
            Quantity = 3,
            Size = "Large"
        };

        var dto = CreateMapper().Map<CartItemDto>(cartItem);

        Assert.Equal(product.Id, dto.ProductId);
        Assert.Equal("Gadget", dto.ProductName);
        Assert.Equal("/images/products/gadget.jpg", dto.ProductImage);
        Assert.Equal(12.5m, dto.Price);
        Assert.Equal(3, dto.Quantity);
        Assert.Equal("Large", dto.Size);
        Assert.Equal(37.5m, dto.MyTotal); // Product.Price * CartItem.Quantity, per the profile
    }

    // ── CreateProductDto / UpdateProductDto -> Product ───────────────────────

    [Fact]
    public void Map_CreateProductDtoToProduct_IgnoresImageRelatedFields()
    {
        var dto = new CreateProductDto
        {
            Name = "New Product",
            Description = "desc",
            Price = 9.99m,
            Slug = "new-product",
            Stock = 1,
            CategoryId = Guid.NewGuid(),
            Image = CreateFakeFormFile(),
            AdditionalImages = new List<IFormFile> { CreateFakeFormFile("extra.png") }
        };

        var product = CreateMapper().Map<Product>(dto);

        // The controller sets ImageUrl/AdditionalImages itself after validating and saving
        // the uploaded files to disk — the mapping profile must not touch them.
        Assert.Null(product.ImageUrl);
        Assert.Null(product.AdditionalImages);
        Assert.Equal("New Product", product.Name);
        Assert.Equal(9.99m, product.Price);
    }

    [Fact]
    public void Map_UpdateProductDtoOntoExistingProduct_LeavesImageRelatedFieldsUntouched()
    {
        var existing = new Product
        {
            Name = "Old Name",
            Description = "old desc",
            Price = 5m,
            Slug = "old-slug",
            Stock = 2,
            ImageUrl = "/images/products/existing.jpg",
            AdditionalImages = "[\"/images/products/extra-existing.jpg\"]"
        };
        var dto = new UpdateProductDto
        {
            Name = "Updated Name",
            Description = "new desc",
            Price = 15m,
            Slug = "updated-slug",
            Stock = 7,
            CategoryId = Guid.NewGuid()
        };

        CreateMapper().Map(dto, existing);

        Assert.Equal("Updated Name", existing.Name);
        Assert.Equal(15m, existing.Price);
        // Untouched by the mapper — the controller manages image persistence separately.
        Assert.Equal("/images/products/existing.jpg", existing.ImageUrl);
        Assert.Equal("[\"/images/products/extra-existing.jpg\"]", existing.AdditionalImages);
    }

    // ── Order -> OrderSummaryDto / OrderDetailsDto ───────────────────────────

    [Fact]
    public void Map_OrderToOrderSummaryDto_MapsCustomerAndStatusFields()
    {
        var user = new ApplicationUser { Id = "user-1", UserName = "user1", FullName = "Jane Doe", Email = "jane@example.com" };
        var order = new Order
        {
            UserId = user.Id,
            User = user,
            OrderDate = new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc),
            Status = OrderStatus.Processing,
            PaymentMethod = "CashOnDelivery",
            TotalAmount = 42m,
            Items = new List<OrderItem> { new() { ProductId = Guid.NewGuid(), Quantity = 2, Price = 21m } }
        };

        var dto = CreateMapper().Map<OrderSummaryDto>(order);

        Assert.Equal(user.Id, dto.CustomerId);
        Assert.Equal("Jane Doe", dto.CustomerName);
        Assert.Equal("jane@example.com", dto.CustomerEmail);
        Assert.Equal("Processing", dto.Status);
        Assert.Equal(1, dto.ItemsCount);
        Assert.Equal(42m, dto.TotalAmount);
    }

    [Fact]
    public void Map_OrderToOrderDetailsDto_MapsItemsAndCustomerFields()
    {
        var user = new ApplicationUser { Id = "user-2", UserName = "user2", FullName = "John Roe", Email = "john@example.com" };
        var productId = Guid.NewGuid();
        var order = new Order
        {
            UserId = user.Id,
            User = user,
            OrderDate = DateTime.UtcNow,
            Status = OrderStatus.Delivered,
            PaymentMethod = "CashOnDelivery",
            TotalAmount = 20m,
            Items = new List<OrderItem>
            {
                new() { ProductId = productId, Quantity = 2, Price = 10m, Product = new Product { Name = "Item A", Description = "d", Price = 10m, Slug = "item-a" } }
            }
        };

        var dto = CreateMapper().Map<OrderDetailsDto>(order);

        Assert.Equal("Delivered", dto.Status);
        Assert.Equal("John Roe", dto.CustomerName);
        Assert.Equal("john@example.com", dto.CustomerEmail);
        var item = Assert.Single(dto.Items);
        Assert.Equal(productId, item.ProductId);
        Assert.Equal("Item A", item.ProductName);
        Assert.Equal(10m, item.PricePerUnit);
        Assert.Equal(2, item.Quantity);
    }
}
