using System.Net;
using System.Text;
using BackEnd.Models;
using BackEnd.Services;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;

namespace BackEnd.Tests;

/// <summary>
/// Unit coverage for <see cref="HoneypotService"/> against an InMemory <see cref="ApplicationDbContext"/>
/// and a hand-built <see cref="DefaultHttpContext"/> (no WebApplicationFactory needed — the service only
/// depends on the DbContext and an HttpContext).
/// </summary>
public sealed class HoneypotServiceTests
{
    private static ApplicationDbContext CreateContext()
    {
        var options = new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;
        return new ApplicationDbContext(options);
    }

    private static HoneypotService CreateService(ApplicationDbContext context) =>
        new(context, NullLogger<HoneypotService>.Instance);

    private static DefaultHttpContext BuildHttpContext(
        string method = "GET",
        string path = "/wp-admin",
        string ip = "203.0.113.5",
        string userAgent = "AttackerAgent/2.0")
    {
        var httpContext = new DefaultHttpContext();
        httpContext.Connection.RemoteIpAddress = IPAddress.Parse(ip);
        httpContext.Request.Method = method;
        httpContext.Request.Path = path;
        httpContext.Request.Headers.UserAgent = userAgent;
        return httpContext;
    }

    [Fact]
    public async Task RecordHitAsync_PersistsEvent_WithTrapTypePathMethodIpAndUserAgent()
    {
        using var context = CreateContext();
        var service = CreateService(context);
        var httpContext = BuildHttpContext(method: "GET", path: "/phpmyadmin", ip: "198.51.100.7", userAgent: "ScannerBot/1.0");

        await service.RecordHitAsync(httpContext, "fake-phpmyadmin", CancellationToken.None);

        var evt = Assert.Single(context.HoneypotEvents);
        Assert.Equal("fake-phpmyadmin", evt.TrapType);
        Assert.Equal("/phpmyadmin", evt.Path);
        Assert.Equal("GET", evt.Method);
        Assert.Equal("198.51.100.7", evt.IpAddress);
        Assert.Equal("ScannerBot/1.0", evt.UserAgent);
    }

    [Fact]
    public async Task RecordHitAsync_StripsSensitiveHeaders_FromCapturedHeadersJson()
    {
        using var context = CreateContext();
        var service = CreateService(context);
        var httpContext = BuildHttpContext();

        httpContext.Request.Headers["Authorization"] = "Bearer super-secret-token-999";
        httpContext.Request.Headers["Cookie"] = "session=top-secret-session-value";
        httpContext.Request.Headers["Proxy-Authorization"] = "Basic proxy-secret-value";
        httpContext.Request.Headers["X-Api-Key"] = "my-secret-api-key";
        httpContext.Request.Headers["X-Custom-Header"] = "this-is-not-sensitive";

        await service.RecordHitAsync(httpContext, "fake-login", CancellationToken.None);

        var evt = Assert.Single(context.HoneypotEvents);
        Assert.NotNull(evt.HeadersJson);

        Assert.DoesNotContain("super-secret-token-999", evt.HeadersJson);
        Assert.DoesNotContain("top-secret-session-value", evt.HeadersJson);
        Assert.DoesNotContain("proxy-secret-value", evt.HeadersJson);
        Assert.DoesNotContain("my-secret-api-key", evt.HeadersJson);

        // Sanity check: header capture itself isn't broken — a non-sensitive header still shows up.
        Assert.Contains("this-is-not-sensitive", evt.HeadersJson);
    }

    [Fact]
    public async Task RecordHitAsync_CapturesRequestBody_ForPostWithinSizeCap()
    {
        using var context = CreateContext();
        var service = CreateService(context);
        var httpContext = BuildHttpContext(method: "POST", path: "/wp-login.php");

        const string payload = "username=admin&password=letmein123";
        var bytes = Encoding.UTF8.GetBytes(payload);
        httpContext.Request.ContentLength = bytes.Length;
        httpContext.Request.Body = new MemoryStream(bytes);

        await service.RecordHitAsync(httpContext, "fake-login", CancellationToken.None);

        var evt = Assert.Single(context.HoneypotEvents);
        Assert.Equal(payload, evt.Body);
    }

    [Theory]
    [InlineData("PUT")]
    [InlineData("PATCH")]
    public async Task RecordHitAsync_CapturesRequestBody_ForPutAndPatch(string method)
    {
        using var context = CreateContext();
        var service = CreateService(context);
        var httpContext = BuildHttpContext(method: method, path: "/config.json");

        const string payload = "{\"malicious\":true}";
        var bytes = Encoding.UTF8.GetBytes(payload);
        httpContext.Request.ContentLength = bytes.Length;
        httpContext.Request.Body = new MemoryStream(bytes);

        await service.RecordHitAsync(httpContext, "fake-config", CancellationToken.None);

        var evt = Assert.Single(context.HoneypotEvents);
        Assert.Equal(payload, evt.Body);
    }

    [Fact]
    public async Task RecordHitAsync_TruncatesStoredBody_BeyondTwoThousandCharacters()
    {
        using var context = CreateContext();
        var service = CreateService(context);
        var httpContext = BuildHttpContext(method: "POST", path: "/wp-login.php");

        // 5000 chars: comfortably under the 20KB read cap, but over the 2000-char storage cap
        // applied via HoneypotService.Truncate before persisting.
        var payload = new string('A', 5000);
        var bytes = Encoding.UTF8.GetBytes(payload);
        httpContext.Request.ContentLength = bytes.Length;
        httpContext.Request.Body = new MemoryStream(bytes);

        await service.RecordHitAsync(httpContext, "fake-login", CancellationToken.None);

        var evt = Assert.Single(context.HoneypotEvents);
        Assert.NotNull(evt.Body);
        Assert.Equal(2000, evt.Body!.Length);
        Assert.Equal(new string('A', 2000), evt.Body);
    }

    [Fact]
    public async Task RecordHitAsync_DoesNotThrow_WhenBodyIsAtOrAboveTheTwentyKilobyteReadCap()
    {
        // HoneypotService only attempts to read the body when ContentLength is strictly less
        // than 20_000 bytes; at/above that, it skips the read entirely (Body ends up empty) but
        // must never throw. This documents that boundary behavior precisely rather than asserting
        // "truncated" (which would be a false description of what the code does at this size).
        using var context = CreateContext();
        var service = CreateService(context);
        var httpContext = BuildHttpContext(method: "POST", path: "/upload");

        var payload = new string('B', 20_000);
        var bytes = Encoding.UTF8.GetBytes(payload);
        httpContext.Request.ContentLength = bytes.Length;
        httpContext.Request.Body = new MemoryStream(bytes);

        var exception = await Record.ExceptionAsync(() =>
            service.RecordHitAsync(httpContext, "fake-login", CancellationToken.None));

        Assert.Null(exception);
        var evt = Assert.Single(context.HoneypotEvents);
        Assert.True(string.IsNullOrEmpty(evt.Body));
    }

    [Fact]
    public async Task RecordHitAsync_DoesNotCaptureBody_ForGetRequests()
    {
        using var context = CreateContext();
        var service = CreateService(context);
        var httpContext = BuildHttpContext(method: "GET", path: "/admin");

        await service.RecordHitAsync(httpContext, "fake-login", CancellationToken.None);

        var evt = Assert.Single(context.HoneypotEvents);
        Assert.True(string.IsNullOrEmpty(evt.Body));
    }

    [Fact]
    public async Task GetSummaryAsync_ReturnsCorrectTotals_HitsToday_AndUniqueIpCounts()
    {
        using var context = CreateContext();
        var service = CreateService(context);

        // Anchored to "today" (UTC date) rather than a literal DateTime.UtcNow snapshot, so the
        // "today" vs "not today" split is deterministic regardless of when within today the test runs.
        var today = DateTime.UtcNow.Date;

        context.HoneypotEvents.AddRange(
            new HoneypotEvent { IpAddress = "1.1.1.1", Path = "/wp-admin", Method = "GET", TrapType = "fake-login", CreatedAt = today.AddHours(1) },
            new HoneypotEvent { IpAddress = "2.2.2.2", Path = "/wp-admin", Method = "GET", TrapType = "fake-login", CreatedAt = today.AddHours(2) },
            new HoneypotEvent { IpAddress = "1.1.1.1", Path = "/phpmyadmin", Method = "GET", TrapType = "fake-phpmyadmin", CreatedAt = today.AddHours(3) },
            new HoneypotEvent { IpAddress = "3.3.3.3", Path = "/config", Method = "GET", TrapType = "fake-config", CreatedAt = today.AddDays(-5) },
            new HoneypotEvent { IpAddress = "1.1.1.1", Path = "/wp-admin", Method = "GET", TrapType = "fake-login", CreatedAt = today.AddDays(-1) });
        await context.SaveChangesAsync();

        var summary = await service.GetSummaryAsync(CancellationToken.None);

        Assert.Equal(5, summary.TotalHits);
        Assert.Equal(3, summary.HitsToday);
        Assert.Equal(3, summary.UniqueIps); // distinct across all events: 1.1.1.1, 2.2.2.2, 3.3.3.3
        Assert.Equal("/wp-admin", summary.MostTargetedPath); // 3 hits vs 1 each for the others
    }
}
