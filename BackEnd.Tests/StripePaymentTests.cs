using System.Net;
using BackEnd.Models;
using BackEnd.Services;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace BackEnd.Tests;

/// <summary>
/// Covers what is meaningfully testable about OrderController's Stripe integration without a
/// live Stripe API key or a production-code refactor: Stripe.net's SessionService makes real
/// outbound HTTP calls and there's no IStripeClient abstraction injected here, so anything past
/// "did we even get to the point of asking Stripe" would require a live call (out of scope — see
/// the task report for details). What IS fully testable in-process:
///   - VerifyStripeSession's sessionId format guard, which short-circuits with 400 before any
///     Stripe.net call would be made.
///   - CreateStripeCheckoutSession's [Authorize] gate (401 when anonymous) and its reCAPTCHA gate
///     (400 when the token fails validation), isolated via a swappable IRecaptchaService fake —
///     the same technique OrderControllerTests already uses for CheckOut/reCAPTCHA.
///
/// xUnit creates a new instance of this class per test method, so each test gets its own fresh
/// factory/InMemory database (and its own recaptcha-outcome choice) via the constructor below.
/// </summary>
public sealed class StripePaymentTests : IDisposable
{
    private StripeTestApplicationFactory? _factory;

    public void Dispose() => _factory?.Dispose();

    private HttpClient CreateClient(bool recaptchaPasses = true)
    {
        _factory = new StripeTestApplicationFactory(recaptchaPasses);
        return _factory.CreateClient();
    }

    private HttpClient CreateAuthenticatedClient(bool recaptchaPasses = true, string role = "Customer")
    {
        var client = CreateClient(recaptchaPasses);
        client.DefaultRequestHeaders.Add(TestAuthHandler.RoleHeader, role);
        return client;
    }

    private static FormUrlEncodedContent BuildForm(IEnumerable<KeyValuePair<string, string?>> fields)
    {
        var filtered = fields
            .Where(kv => kv.Value != null)
            .Select(kv => new KeyValuePair<string, string>(kv.Key, kv.Value!));
        return new FormUrlEncodedContent(filtered);
    }

    // ── VerifyStripeSession: input validation short-circuits before any Stripe call ─────────────

    [Fact]
    public async Task VerifyStripeSession_ReturnsUnauthorized_WhenAnonymous()
    {
        var client = CreateClient();

        var response = await client.GetAsync("/api/Order/VerifyStripeSession/cs_test_abc123");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Theory]
    [InlineData("has spaces")]
    [InlineData("cs_test_$injection")]
    [InlineData("../../etc/passwd")]
    [InlineData("cs_test_<script>alert(1)</script>")]
    public async Task VerifyStripeSession_RejectsMalformedSessionId_BeforeAnyStripeCall(string malformedId)
    {
        var client = CreateAuthenticatedClient();

        var response = await client.GetAsync($"/api/Order/VerifyStripeSession/{Uri.EscapeDataString(malformedId)}");

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var body = await response.Content.ReadAsStringAsync();
        Assert.Contains("Invalid session ID format", body);
    }

    [Fact]
    public async Task VerifyStripeSession_RejectsSessionIdOverMaxLength_BeforeAnyStripeCall()
    {
        var client = CreateAuthenticatedClient();
        var tooLong = new string('a', 201);

        var response = await client.GetAsync($"/api/Order/VerifyStripeSession/{tooLong}");

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var body = await response.Content.ReadAsStringAsync();
        Assert.Contains("Invalid session ID format", body);
    }

    // ── CreateStripeCheckoutSession: authorization + reCAPTCHA gating ───────────────────────────

    [Fact]
    public async Task CreateStripeCheckoutSession_ReturnsUnauthorized_WhenAnonymous()
    {
        var client = CreateClient();

        var response = await client.PostAsync("/api/Order/CreateStripeCheckoutSession",
            BuildForm(new Dictionary<string, string?> { ["recaptchaToken"] = "whatever" }));

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task CreateStripeCheckoutSession_RejectsFailedRecaptcha_BeforeTouchingCartOrStripe()
    {
        var client = CreateAuthenticatedClient(recaptchaPasses: false);

        var response = await client.PostAsync("/api/Order/CreateStripeCheckoutSession",
            BuildForm(new Dictionary<string, string?> { ["recaptchaToken"] = "invalid-token" }));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var body = await response.Content.ReadAsStringAsync();
        Assert.Contains("reCAPTCHA", body);
    }

    [Fact]
    public async Task CreateStripeCheckoutSession_PassesRecaptchaGate_AndReachesCartCheck_WithoutCallingStripe()
    {
        // No cart is seeded for TestUserId, so once the request clears auth + reCAPTCHA, the
        // very next check the controller makes ("Cart is empty.") proves the gate was passed —
        // and it fails *before* the code path that would construct a real Stripe session.
        var client = CreateAuthenticatedClient(recaptchaPasses: true);

        var response = await client.PostAsync("/api/Order/CreateStripeCheckoutSession",
            BuildForm(new Dictionary<string, string?> { ["recaptchaToken"] = "valid-token" }));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var body = await response.Content.ReadAsStringAsync();
        Assert.DoesNotContain("reCAPTCHA", body);
        Assert.Contains("Cart is empty", body);
    }
}

/// <summary>
/// Same shape as OrderTestApplicationFactory, plus a Stripe:SecretKey config value (needed so
/// VerifyStripeSession's "is Stripe configured" check passes and the code actually reaches the
/// sessionId format validation) and a constructor switch for whether the fake IRecaptchaService
/// approves or rejects every token, so both sides of the reCAPTCHA gate are reachable in tests.
/// </summary>
public sealed class StripeTestApplicationFactory : WebApplicationFactory<Program>
{
    private readonly string _dbName = $"MarketyStripeTests-{Guid.NewGuid()}";
    private readonly bool _recaptchaPasses;

    public StripeTestApplicationFactory(bool recaptchaPasses = true)
    {
        _recaptchaPasses = recaptchaPasses;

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
                ["AllowedOrigins:0"] = "http://localhost:3000",
                // Non-functional placeholder key: just enough for the controller's
                // "is Stripe configured" check to pass. No test here ever reaches a real
                // Stripe.net network call (either it fails validation first, or it fails the
                // "cart is empty" check first).
                ["Stripe:SecretKey"] = "sk_test_0000000000000000000000000000dummy"
            });
        });

        builder.ConfigureServices(services =>
        {
            services.RemoveAll<DbContextOptions<ApplicationDbContext>>();
            services.AddDbContext<ApplicationDbContext>(options =>
                options.UseInMemoryDatabase(_dbName));

            services.RemoveAll<IRecaptchaService>();
            services.AddScoped<IRecaptchaService>(_ => new FixedOutcomeRecaptchaService(_recaptchaPasses));

            services.AddAuthentication(options =>
            {
                options.DefaultAuthenticateScheme = TestAuthHandler.SchemeName;
                options.DefaultChallengeScheme = TestAuthHandler.SchemeName;
                options.DefaultForbidScheme = TestAuthHandler.SchemeName;
            }).AddScheme<Microsoft.AspNetCore.Authentication.AuthenticationSchemeOptions, TestAuthHandler>(TestAuthHandler.SchemeName, _ => { });
        });
    }

    private sealed class FixedOutcomeRecaptchaService : IRecaptchaService
    {
        private readonly bool _passes;
        public FixedOutcomeRecaptchaService(bool passes) => _passes = passes;

        public Task<bool> ValidateTokenAsync(string? token, string expectedAction, decimal minimumScore = 0.5m, CancellationToken cancellationToken = default)
            => Task.FromResult(_passes);
    }
}
