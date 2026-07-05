using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Text.Json;
using System.Threading.Tasks;
using BackEnd.Models;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Xunit;

namespace BackEnd.Tests;

/// <summary>
/// Covers ProductController's image-upload hardening (comment-tagged "fix #12 SSRF/LFI" in
/// the controller): allow-listed extensions, allow-listed MIME types, a 5 MB size cap,
/// magic-byte validation for JPEG/PNG/GIF/WEBP (so a spoofed extension/content-type can't
/// smuggle in a non-image payload), GUID-based filenames (so a path-traversal filename can
/// never escape the uploads folder), and role enforcement on the mutating endpoints.
///
/// Uploaded files are written to a per-test-run temp directory (via UseWebRoot), never into
/// the real BackEnd/wwwroot, and that directory is deleted in Dispose().
/// </summary>
public sealed class ProductFileUploadTests : IDisposable
{
    private readonly ProductTestApplicationFactory _factory = new();
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    public void Dispose() => _factory.Dispose();

    private HttpClient CreateAuthenticatedClient(string role = "Admin")
    {
        var client = _factory.CreateClient();
        client.DefaultRequestHeaders.Add(TestAuthHandler.RoleHeader, role);
        return client;
    }

    private async Task<Guid> SeedCategoryAsync()
    {
        using var scope = _factory.Services.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        var category = new Category { Name = "Test Category" };
        context.categories.Add(category);
        await context.SaveChangesAsync();
        return category.Id;
    }

    private static MultipartFormDataContent BuildProductForm(
        Guid categoryId,
        byte[] imageBytes,
        string imageFileName,
        string? imageContentType = "image/jpeg",
        string name = "Test Product",
        string slug = "test-product")
    {
        var form = new MultipartFormDataContent
        {
            { new StringContent(name), "Name" },
            { new StringContent("A product used for testing."), "Description" },
            { new StringContent("19.99"), "Price" },
            { new StringContent(slug), "Slug" },
            { new StringContent("10"), "Stock" },
            { new StringContent(categoryId.ToString()), "CategoryId" }
        };

        var fileContent = new ByteArrayContent(imageBytes);
        if (imageContentType != null)
            fileContent.Headers.ContentType = MediaTypeHeaderValue.Parse(imageContentType);
        form.Add(fileContent, "Image", imageFileName);

        return form;
    }

    // Real magic-byte headers, padded to at least 12 bytes (ValidateImage reads a 12-byte header).
    private static byte[] RealJpegBytes() => new byte[] { 0xFF, 0xD8, 0xFF, 0xE0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 3, 4 };
    private static byte[] RealPngBytes() => new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0, 1, 2, 3, 4 };
    private static byte[] NotAnImageBytes() => System.Text.Encoding.ASCII.GetBytes("This is definitely not an image file, just plain text padding.");

    // ── Happy path: real magic bytes accepted ────────────────────────────────

    [Fact]
    public async Task CreateProduct_ValidJpegWithRealMagicBytes_IsAccepted()
    {
        var categoryId = await SeedCategoryAsync();
        var client = CreateAuthenticatedClient();
        var form = BuildProductForm(categoryId, RealJpegBytes(), "photo.jpg", "image/jpeg");

        var response = await client.PostAsync("/api/Product", form);

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var created = JsonSerializer.Deserialize<Product>(await response.Content.ReadAsStringAsync(), JsonOptions);
        Assert.NotNull(created);
        Assert.Matches(@"^/images/products/[0-9a-fA-F-]{36}\.jpg$", created!.ImageUrl);
    }

    [Fact]
    public async Task CreateProduct_ValidPngWithRealMagicBytes_IsAccepted()
    {
        var categoryId = await SeedCategoryAsync();
        var client = CreateAuthenticatedClient();
        var form = BuildProductForm(categoryId, RealPngBytes(), "photo.png", "image/png", slug: "test-product-png");

        var response = await client.PostAsync("/api/Product", form);

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var created = JsonSerializer.Deserialize<Product>(await response.Content.ReadAsStringAsync(), JsonOptions);
        Assert.NotNull(created);
        Assert.Matches(@"^/images/products/[0-9a-fA-F-]{36}\.png$", created!.ImageUrl);
    }

    // ── Disallowed extensions ─────────────────────────────────────────────────

    [Theory]
    [InlineData("malware.exe")]
    [InlineData("shell.php")]
    [InlineData("logo.svg")]
    public async Task CreateProduct_DisallowedExtension_IsRejected(string fileName)
    {
        var categoryId = await SeedCategoryAsync();
        var client = CreateAuthenticatedClient();
        // Even with a real JPEG payload, the extension allow-list check must reject these.
        var form = BuildProductForm(categoryId, RealJpegBytes(), fileName, "image/jpeg");

        var response = await client.PostAsync("/api/Product", form);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    // ── Content-type / extension spoofing: extension says .jpg, bytes don't match ───

    [Fact]
    public async Task CreateProduct_JpgExtensionWithNonImageBytes_IsRejected_ContentSpoofing()
    {
        var categoryId = await SeedCategoryAsync();
        var client = CreateAuthenticatedClient();
        var form = BuildProductForm(categoryId, NotAnImageBytes(), "totally-a-photo.jpg", "image/jpeg");

        var response = await client.PostAsync("/api/Product", form);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var body = await response.Content.ReadAsStringAsync();
        Assert.Contains("magic bytes", body, StringComparison.OrdinalIgnoreCase);
    }

    // ── Max file size ─────────────────────────────────────────────────────────

    [Fact]
    public async Task CreateProduct_ExceedsMaxFileSize_IsRejected()
    {
        var categoryId = await SeedCategoryAsync();
        var client = CreateAuthenticatedClient();

        var oversized = new byte[5 * 1024 * 1024 + 1024];
        Array.Copy(RealJpegBytes(), oversized, RealJpegBytes().Length);
        var form = BuildProductForm(categoryId, oversized, "big.jpg", "image/jpeg");

        var response = await client.PostAsync("/api/Product", form);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var body = await response.Content.ReadAsStringAsync();
        Assert.Contains("size", body, StringComparison.OrdinalIgnoreCase);
    }

    // ── Path traversal in the client-supplied filename never escapes the upload folder ───

    [Theory]
    [InlineData("../../../../etc/passwd.jpg")]
    [InlineData("..\\..\\windows\\win.jpg")]
    public async Task CreateProduct_PathTraversalFilename_SavesSafelyUnderUploadsFolder_NeverUsingTheSuppliedName(string traversalFileName)
    {
        var categoryId = await SeedCategoryAsync();
        var client = CreateAuthenticatedClient();
        var form = BuildProductForm(categoryId, RealJpegBytes(), traversalFileName, "image/jpeg", slug: $"traversal-{Guid.NewGuid():N}");

        var response = await client.PostAsync("/api/Product", form);

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var created = JsonSerializer.Deserialize<Product>(await response.Content.ReadAsStringAsync(), JsonOptions);
        Assert.NotNull(created);

        // The stored URL must be a fresh GUID filename directly under /images/products — the
        // traversal sequence from the client-supplied filename must not appear anywhere in it.
        Assert.Matches(@"^/images/products/[0-9a-fA-F-]{36}\.jpg$", created!.ImageUrl);
        Assert.DoesNotContain("..", created.ImageUrl);

        // And the file must physically land inside the configured uploads folder, not outside it.
        var uploadsFolder = Path.Combine(_factory.WebRootPath, "images", "products");
        var expectedFileName = Path.GetFileName(created.ImageUrl);
        var expectedFullPath = Path.GetFullPath(Path.Combine(uploadsFolder, expectedFileName));
        Assert.True(File.Exists(expectedFullPath), $"Expected saved file at {expectedFullPath}");
        Assert.StartsWith(Path.GetFullPath(uploadsFolder), expectedFullPath, StringComparison.OrdinalIgnoreCase);
    }

    // ── Role enforcement on mutating endpoints; GET stays open ───────────────

    [Fact]
    public async Task CreateProduct_ReturnsUnauthorized_WhenAnonymous()
    {
        var categoryId = await SeedCategoryAsync();
        var client = _factory.CreateClient();
        var form = BuildProductForm(categoryId, RealJpegBytes(), "photo.jpg");

        var response = await client.PostAsync("/api/Product", form);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task CreateProduct_ReturnsForbidden_ForCustomerRole()
    {
        var categoryId = await SeedCategoryAsync();
        var client = CreateAuthenticatedClient("Customer");
        var form = BuildProductForm(categoryId, RealJpegBytes(), "photo.jpg");

        var response = await client.PostAsync("/api/Product", form);

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task DeleteProduct_ReturnsUnauthorized_WhenAnonymous()
    {
        var client = _factory.CreateClient();

        var response = await client.DeleteAsync($"/api/Product/{Guid.NewGuid()}");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task DeleteProduct_ReturnsForbidden_ForCustomerRole()
    {
        var client = CreateAuthenticatedClient("Customer");

        var response = await client.DeleteAsync($"/api/Product/{Guid.NewGuid()}");

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task GetProducts_AllowsAnonymousAccess()
    {
        var client = _factory.CreateClient();

        var response = await client.GetAsync("/api/Product");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }
}

/// <summary>
/// Same shape as CartTestApplicationFactory/OrderTestApplicationFactory, but additionally
/// pins the host's web root to a fresh temp directory (via UseWebRoot) so ProductController's
/// SaveImageAsync writes test files there instead of into the real BackEnd/wwwroot. The temp
/// directory is created eagerly (SaveImageAsync only creates the "images/products"
/// subdirectory on demand) and removed in Dispose().
/// </summary>
public sealed class ProductTestApplicationFactory : WebApplicationFactory<Program>
{
    private readonly string _dbName = $"MarketyProductUploadTests-{Guid.NewGuid()}";
    public string WebRootPath { get; }

    public ProductTestApplicationFactory()
    {
        WebRootPath = Path.Combine(Path.GetTempPath(), $"MarketyProductUploadTests-{Guid.NewGuid():N}");
        Directory.CreateDirectory(WebRootPath);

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
        builder.UseWebRoot(WebRootPath);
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

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        try
        {
            if (Directory.Exists(WebRootPath))
                Directory.Delete(WebRootPath, recursive: true);
        }
        catch
        {
            // Best-effort cleanup; not worth failing a test run over a stray temp directory.
        }
    }
}
