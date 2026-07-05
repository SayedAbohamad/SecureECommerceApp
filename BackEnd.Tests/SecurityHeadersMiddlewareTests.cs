using System.Linq;
using System.Net;
using BackEnd.Helper;

namespace BackEnd.Tests;

/// <summary>
/// Integration coverage for <see cref="SecurityHeadersMiddlewareExtensions.UseSecurityHeaders"/>.
/// The middleware is registered unconditionally (before routing) in Program.cs, so it applies to
/// every response regardless of which controller (or no controller at all) handles the request.
/// Assertions compare against the live <see cref="SecurityHeaderPolicy"/> constants rather than
/// hardcoded copies, so this test doesn't rot if the policy values change.
///
/// Reuses the shared <see cref="TestApplicationFactory"/>/<see cref="TestAuthHandler"/> defined in
/// AiEndpointAuthorizationTests.cs. Note: the factory runs with UseEnvironment("Development"), so
/// HSTS (Development-excluded in Program.cs) is intentionally not asserted here.
/// </summary>
public sealed class SecurityHeadersMiddlewareTests : IClassFixture<TestApplicationFactory>
{
    private readonly TestApplicationFactory _factory;

    public SecurityHeadersMiddlewareTests(TestApplicationFactory factory)
    {
        _factory = factory;
    }

    [Fact]
    public async Task AnonymousCatalogEndpoint_ReturnsAllExpectedSecurityHeaders()
    {
        var client = _factory.CreateClient();

        var response = await client.GetAsync("/api/Product");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        AssertSecurityHeaders(response);
    }

    [Fact]
    public async Task NonExistentRoute_StillReturnsSecurityHeaders()
    {
        // The middleware runs before endpoint routing resolves anything, so even a 404 must carry
        // the full header set.
        var client = _factory.CreateClient();

        var response = await client.GetAsync("/this-route-does-not-exist");

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        AssertSecurityHeaders(response);
    }

    private static void AssertSecurityHeaders(HttpResponseMessage response)
    {
        var headers = response.Headers;

        Assert.True(headers.TryGetValues("X-Content-Type-Options", out var contentTypeOptions));
        Assert.Equal(SecurityHeaderPolicy.ContentTypeOptions, contentTypeOptions!.Single());

        Assert.True(headers.TryGetValues("X-Frame-Options", out var frameOptions));
        Assert.Equal(SecurityHeaderPolicy.FrameOptions, frameOptions!.Single());

        Assert.True(headers.TryGetValues("Referrer-Policy", out var referrerPolicy));
        Assert.Equal(SecurityHeaderPolicy.ReferrerPolicy, referrerPolicy!.Single());

        Assert.True(headers.TryGetValues("Permissions-Policy", out var permissionsPolicy));
        Assert.Equal(SecurityHeaderPolicy.PermissionsPolicy, permissionsPolicy!.Single());

        Assert.True(headers.TryGetValues("Content-Security-Policy", out var csp));
        Assert.Equal(SecurityHeaderPolicy.ContentSecurityPolicy, csp!.Single());

        // Server banner must never be disclosed.
        Assert.False(headers.TryGetValues("Server", out _));

        // X-Powered-By is explicitly blanked by the middleware; either it's absent entirely, or
        // present with an empty value — never a real value disclosing server info.
        if (headers.TryGetValues("X-Powered-By", out var poweredBy))
        {
            Assert.All(poweredBy, value => Assert.True(string.IsNullOrEmpty(value)));
        }
    }
}
