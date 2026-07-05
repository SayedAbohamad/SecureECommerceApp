using System.Net;
using System.Text.Json;
using BackEnd.Models;
using BackEnd.Services;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace BackEnd.Tests;

/// <summary>
/// Covers AuthController's registration-OTP and login-2FA flows: PendingRegistration is a
/// staging row (not a real user) until the emailed TOTP code is verified, self-registration can
/// never smuggle a role other than "Customer", failed OTP attempts are capped, and 2FA-enabled
/// accounts never get a JWT from /Login directly — only after a valid /Verify2FA call.
///
/// xUnit creates a new instance of this class per test method, so each test gets its own fresh
/// AuthTestApplicationFactory (own InMemory database, own FakeEmailService) — no cross-test
/// pollution and no risk of tripping the controller's shared "auth"/"otp" rate limiters, which
/// live for the lifetime of a single host instance.
/// </summary>
public sealed class AuthTwoFactorTests : IDisposable
{
    private const string StrongPassword = "P@ssw0rd123";

    private readonly AuthTestApplicationFactory _factory = new();

    public void Dispose() => _factory.Dispose();

    private static FormUrlEncodedContent BuildForm(IEnumerable<KeyValuePair<string, string?>> fields)
    {
        var filtered = fields
            .Where(kv => kv.Value != null)
            .Select(kv => new KeyValuePair<string, string>(kv.Key, kv.Value!));
        return new FormUrlEncodedContent(filtered);
    }

    private async Task<HttpResponseMessage> RegisterAsync(HttpClient client, string email, string fullName = "Amina Test", string? role = null)
    {
        var form = BuildForm(new Dictionary<string, string?>
        {
            ["FullName"] = fullName,
            ["Email"] = email,
            ["Password"] = StrongPassword,
            ["Role"] = role
        });
        return await client.PostAsync("/api/Auth/Register", form);
    }

    private async Task<PendingRegistration?> GetPendingRegistrationAsync(string email)
    {
        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        return await db.PendingRegistrations.FirstOrDefaultAsync(p => p.Email == email);
    }

    private async Task<ApplicationUser?> FindUserAsync(string email)
    {
        using var scope = _factory.Services.CreateScope();
        var userManager = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
        return await userManager.FindByEmailAsync(email);
    }

    /// <summary>Creates a real, already-verified user directly via UserManager (bypassing the HTTP OTP flow).</summary>
    private async Task<ApplicationUser> SeedUserAsync(string email, bool twoFactorEnabled, string? totpSecret = null)
    {
        using var scope = _factory.Services.CreateScope();
        var userManager = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
        var user = new ApplicationUser
        {
            Email = email,
            UserName = email,
            FullName = "Seeded User",
            EmailConfirmed = true,
            CreatedAt = DateTime.UtcNow,
            TwoFactorEnabled = twoFactorEnabled,
            TotpSecret = totpSecret
        };
        var result = await userManager.CreateAsync(user, StrongPassword);
        Assert.True(result.Succeeded, string.Join(';', result.Errors.Select(e => e.Description)));
        return user;
    }

    private async Task SetTwoFactorRequestedAtAsync(string email, DateTime value)
    {
        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        var user = await db.Users.FirstAsync(u => u.Email == email);
        user.TwoFactorRequestedAt = value;
        await db.SaveChangesAsync();
    }

    private static string DifferentCode(string code)
    {
        var asNumber = long.Parse(code);
        var alternate = (asNumber + 1) % 1_000_000;
        return alternate.ToString("D6");
    }

    // ── Register ─────────────────────────────────────────────────────────────

    [Fact]
    public async Task Register_CreatesPendingRegistration_AndEmailsOtp_WithoutCreatingRealUser()
    {
        var client = _factory.CreateClient();
        const string email = "newcustomer@example.com";

        var response = await RegisterAsync(client, email);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);

        var pending = await GetPendingRegistrationAsync(email);
        Assert.NotNull(pending);
        Assert.Equal("Amina Test", pending!.FullName);

        Assert.Null(await FindUserAsync(email));

        var sent = Assert.Single(_factory.EmailService.SentOtps, s => s.Email == email);
        Assert.Matches("^\\d{6}$", sent.Otp);
    }

    [Fact]
    public async Task Register_RejectsSmuggledRole_AndCreatesNoPendingRegistration()
    {
        var client = _factory.CreateClient();
        const string email = "wannabeadmin@example.com";

        var response = await RegisterAsync(client, email, role: "Admin");

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Null(await GetPendingRegistrationAsync(email));
        Assert.DoesNotContain(_factory.EmailService.SentOtps, s => s.Email == email);
    }

    // ── VerifyRegistration ───────────────────────────────────────────────────

    [Fact]
    public async Task VerifyRegistration_WithCorrectOtp_CreatesUser_WithOnlyCustomerRole()
    {
        var client = _factory.CreateClient();
        const string email = "verified@example.com";

        await RegisterAsync(client, email);
        var otp = _factory.EmailService.SentOtps.Last(s => s.Email == email).Otp;

        var response = await client.PostAsync("/api/Auth/VerifyRegistration",
            BuildForm(new Dictionary<string, string?> { ["email"] = email, ["code"] = otp }));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Null(await GetPendingRegistrationAsync(email));

        var user = await FindUserAsync(email);
        Assert.NotNull(user);
        Assert.True(user!.EmailConfirmed);

        using var scope = _factory.Services.CreateScope();
        var userManager = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
        var roles = await userManager.GetRolesAsync(user);
        var role = Assert.Single(roles);
        Assert.Equal("Customer", role);
    }

    [Fact]
    public async Task VerifyRegistration_WithWrongOtp_IsRejected_AndUserIsNotCreated()
    {
        var client = _factory.CreateClient();
        const string email = "wrongcode@example.com";

        await RegisterAsync(client, email);
        var correctOtp = _factory.EmailService.SentOtps.Last(s => s.Email == email).Otp;
        var wrongOtp = DifferentCode(correctOtp);

        var response = await client.PostAsync("/api/Auth/VerifyRegistration",
            BuildForm(new Dictionary<string, string?> { ["email"] = email, ["code"] = wrongOtp }));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Null(await FindUserAsync(email));

        var pending = await GetPendingRegistrationAsync(email);
        Assert.NotNull(pending);
        Assert.Equal(1, pending!.FailedAttempts);
    }

    [Fact]
    public async Task VerifyRegistration_LocksOutAfterMaxFailedAttempts_EvenForTheCorrectCode()
    {
        var client = _factory.CreateClient();
        const string email = "lockout@example.com";
        const int maxAttempts = 5;

        await RegisterAsync(client, email);
        var correctOtp = _factory.EmailService.SentOtps.Last(s => s.Email == email).Otp;
        var wrongOtp = DifferentCode(correctOtp);

        HttpResponseMessage lastResponse = null!;
        for (var attempt = 0; attempt < maxAttempts; attempt++)
        {
            lastResponse = await client.PostAsync("/api/Auth/VerifyRegistration",
                BuildForm(new Dictionary<string, string?> { ["email"] = email, ["code"] = wrongOtp }));
            Assert.Equal(HttpStatusCode.BadRequest, lastResponse.StatusCode);
        }

        var lastBody = await lastResponse.Content.ReadAsStringAsync();
        Assert.Contains("Too many", lastBody, StringComparison.OrdinalIgnoreCase);

        // Even the correct code is now rejected — the account is locked out, not just the guess.
        var afterLockout = await client.PostAsync("/api/Auth/VerifyRegistration",
            BuildForm(new Dictionary<string, string?> { ["email"] = email, ["code"] = correctOtp }));

        Assert.Equal(HttpStatusCode.BadRequest, afterLockout.StatusCode);
        var afterLockoutBody = await afterLockout.Content.ReadAsStringAsync();
        Assert.Contains("Too many", afterLockoutBody, StringComparison.OrdinalIgnoreCase);
        Assert.Null(await FindUserAsync(email));
    }

    // ── Login + Verify2FA ────────────────────────────────────────────────────

    [Fact]
    public async Task Login_WithTwoFactorDisabled_ReturnsJwtDirectly()
    {
        const string email = "no2fa@example.com";
        await SeedUserAsync(email, twoFactorEnabled: false);
        var client = _factory.CreateClient();

        var response = await client.PostAsync("/api/Auth/Login",
            BuildForm(new Dictionary<string, string?> { ["Email"] = email, ["Password"] = StrongPassword }));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var doc = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        Assert.False(string.IsNullOrWhiteSpace(doc.RootElement.GetProperty("token").GetString()));
        Assert.False(doc.RootElement.TryGetProperty("requires2FA", out _));
    }

    [Fact]
    public async Task Login_WithTwoFactorEnabled_ReturnsRequires2FA_WithoutJwt_ThenVerify2FAIssuesJwt()
    {
        const string email = "has2fa@example.com";
        await SeedUserAsync(email, twoFactorEnabled: true);
        var client = _factory.CreateClient();

        var loginResponse = await client.PostAsync("/api/Auth/Login",
            BuildForm(new Dictionary<string, string?> { ["Email"] = email, ["Password"] = StrongPassword }));

        Assert.Equal(HttpStatusCode.OK, loginResponse.StatusCode);
        using (var doc = JsonDocument.Parse(await loginResponse.Content.ReadAsStringAsync()))
        {
            Assert.True(doc.RootElement.GetProperty("requires2FA").GetBoolean());
            Assert.False(doc.RootElement.TryGetProperty("token", out _));
        }

        var otp = _factory.EmailService.SentOtps.Last(s => s.Email == email).Otp;

        var verifyResponse = await client.PostAsync("/api/Auth/Verify2FA",
            BuildForm(new Dictionary<string, string?> { ["email"] = email, ["code"] = otp }));

        Assert.Equal(HttpStatusCode.OK, verifyResponse.StatusCode);
        using var verifyDoc = JsonDocument.Parse(await verifyResponse.Content.ReadAsStringAsync());
        Assert.False(string.IsNullOrWhiteSpace(verifyDoc.RootElement.GetProperty("token").GetString()));
    }

    [Fact]
    public async Task Verify2FA_WithWrongCode_IsRejected()
    {
        const string email = "badcode2fa@example.com";
        await SeedUserAsync(email, twoFactorEnabled: true);
        var client = _factory.CreateClient();

        await client.PostAsync("/api/Auth/Login",
            BuildForm(new Dictionary<string, string?> { ["Email"] = email, ["Password"] = StrongPassword }));
        var correctOtp = _factory.EmailService.SentOtps.Last(s => s.Email == email).Otp;
        var wrongOtp = DifferentCode(correctOtp);

        var response = await client.PostAsync("/api/Auth/Verify2FA",
            BuildForm(new Dictionary<string, string?> { ["email"] = email, ["code"] = wrongOtp }));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Verify2FA_WithExpiredCode_IsRejected()
    {
        const string email = "expired2fa@example.com";
        await SeedUserAsync(email, twoFactorEnabled: true);
        var client = _factory.CreateClient();

        await client.PostAsync("/api/Auth/Login",
            BuildForm(new Dictionary<string, string?> { ["Email"] = email, ["Password"] = StrongPassword }));
        var correctOtp = _factory.EmailService.SentOtps.Last(s => s.Email == email).Otp;

        // The 2FA code lifetime is 10 minutes; back-date the request timestamp past that.
        await SetTwoFactorRequestedAtAsync(email, DateTime.UtcNow.AddMinutes(-11));

        var response = await client.PostAsync("/api/Auth/Verify2FA",
            BuildForm(new Dictionary<string, string?> { ["email"] = email, ["code"] = correctOtp }));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var body = await response.Content.ReadAsStringAsync();
        Assert.Contains("expired", body, StringComparison.OrdinalIgnoreCase);
    }
}

/// <summary>
/// Same shape as the other per-suite factories in this project (own InMemory database keyed by a
/// GUID generated once in the constructor), but additionally swaps IEmailService for a
/// FakeEmailService registered as a singleton so every DI scope during a test shares the same
/// captured-OTP list.
/// </summary>
public sealed class AuthTestApplicationFactory : WebApplicationFactory<Program>
{
    private readonly string _dbName = $"MarketyAuthTwoFactorTests-{Guid.NewGuid()}";

    public FakeEmailService EmailService { get; } = new();

    public AuthTestApplicationFactory()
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

            services.RemoveAll<IEmailService>();
            services.AddSingleton<IEmailService>(EmailService);
        });
    }
}

/// <summary>Hand-rolled fake (no mocking framework in this project) that records every OTP "sent".</summary>
public sealed class FakeEmailService : IEmailService
{
    private readonly List<(string Email, string Otp)> _sentOtps = new();
    public IReadOnlyList<(string Email, string Otp)> SentOtps => _sentOtps;

    public Task SendEmailAsync(string toEmail, string subject, string message) => Task.CompletedTask;

    public Task SendOtpEmailAsync(string toEmail, string otp)
    {
        _sentOtps.Add((toEmail, otp));
        return Task.CompletedTask;
    }

    public Task SendPasswordResetEmailAsync(string toEmail, string resetLink) => Task.CompletedTask;

    public Task SendDeleteAccountOtpEmailAsync(string toEmail, string otp) => Task.CompletedTask;
}
