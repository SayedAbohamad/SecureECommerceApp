using System.Net;
using BackEnd.Models;
using BackEnd.Services;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;

namespace BackEnd.Tests;

/// <summary>
/// Unit coverage for <see cref="FailedLoginTrackingService"/> against an InMemory
/// <see cref="ApplicationDbContext"/> and a hand-built <see cref="DefaultHttpContext"/>.
/// </summary>
public sealed class FailedLoginTrackingServiceTests
{
    private static ApplicationDbContext CreateContext()
    {
        var options = new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;
        return new ApplicationDbContext(options);
    }

    private static DefaultHttpContext BuildHttpContext(string ip = "203.0.113.9", string userAgent = "curl/8.0")
    {
        var httpContext = new DefaultHttpContext();
        httpContext.Connection.RemoteIpAddress = IPAddress.Parse(ip);
        httpContext.Request.Headers.UserAgent = userAgent;
        return httpContext;
    }

    [Fact]
    public async Task RecordFailedLoginAsync_PersistsAttempt_WithEmailIpUserAgentReasonAndTimestamp()
    {
        using var context = CreateContext();
        var service = new FailedLoginTrackingService(context, NullLogger<FailedLoginTrackingService>.Instance);
        var httpContext = BuildHttpContext(ip: "198.51.100.42", userAgent: "SuspiciousClient/1.0");

        var before = DateTime.UtcNow;
        await service.RecordFailedLoginAsync(httpContext, "victim@example.com", "InvalidPassword", CancellationToken.None);
        var after = DateTime.UtcNow;

        var attempt = Assert.Single(context.FailedLoginAttempts);
        Assert.Equal("victim@example.com", attempt.Email);
        Assert.Equal("198.51.100.42", attempt.IpAddress);
        Assert.Equal("SuspiciousClient/1.0", attempt.UserAgent);
        Assert.Equal("InvalidPassword", attempt.Reason);
        Assert.InRange(attempt.AttemptedAt, before.AddSeconds(-1), after.AddSeconds(1));
    }

    [Fact]
    public async Task RecordFailedLoginAsync_TrimsEmail_AndTreatsBlankEmailAsNull()
    {
        using var context = CreateContext();
        var service = new FailedLoginTrackingService(context, NullLogger<FailedLoginTrackingService>.Instance);
        var httpContext = BuildHttpContext();

        await service.RecordFailedLoginAsync(httpContext, "  spaced@example.com  ", "UnknownUser", CancellationToken.None);
        await service.RecordFailedLoginAsync(httpContext, "   ", "UnknownUser", CancellationToken.None);

        var attempts = context.FailedLoginAttempts.OrderBy(a => a.AttemptedAt).ToList();
        Assert.Equal(2, attempts.Count);
        Assert.Equal("spaced@example.com", attempts[0].Email);
        Assert.Null(attempts[1].Email);
    }

    [Fact]
    public async Task RecordFailedLoginAsync_NeverThrows_WhenSaveChangesFails()
    {
        // Simulate a persistence failure: dispose the context before invoking the service so
        // both DbSet.Add and SaveChangesAsync fail internally with ObjectDisposedException.
        // Per the documented contract ("audit failure must never break the auth flow"), the
        // service must swallow this and return normally rather than letting it escape.
        var context = CreateContext();
        context.Dispose();

        var service = new FailedLoginTrackingService(context, NullLogger<FailedLoginTrackingService>.Instance);
        var httpContext = BuildHttpContext();

        var exception = await Record.ExceptionAsync(() =>
            service.RecordFailedLoginAsync(httpContext, "someone@example.com", "InvalidPassword", CancellationToken.None));

        Assert.Null(exception);
    }
}
