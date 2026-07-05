using System;
using BackEnd.Helper;
using Microsoft.AspNetCore.Http;

namespace BackEnd.Services;

public sealed class SessionIdService : ISessionIdService
{
    private const string HeaderName = "X-Markety-Session-Id";
    private readonly string _signingKey;

    public SessionIdService(string signingKey)
    {
        _signingKey = signingKey;
    }

    public string ResolveSessionId(HttpContext context)
    {
        var header = context.Request.Headers.TryGetValue(HeaderName, out var value) ? value.ToString() : null;
        if (SessionIdSigner.TryValidate(_signingKey, header, out var rawId))
        {
            return rawId;
        }

        var newRawId = Guid.NewGuid().ToString("N");
        context.Response.Headers[HeaderName] = SessionIdSigner.Sign(_signingKey, newRawId);
        return newRawId;
    }
}
