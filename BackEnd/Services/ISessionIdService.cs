using Microsoft.AspNetCore.Http;

namespace BackEnd.Services;

/// <summary>
/// Resolves the anonymous/behavior-tracking session id for a request, validating the
/// client-supplied X-Markety-Session-Id header against a server signature so it cannot
/// be forged to poison another session's recommendation/behavior data (#5).
/// </summary>
public interface ISessionIdService
{
    string ResolveSessionId(HttpContext context);
}
