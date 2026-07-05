using System;
using System.Security.Cryptography;
using System.Text;

namespace BackEnd.Helper;

/// <summary>
/// HMAC-signs the recommendation/behavior-tracking session id so a client cannot forge
/// or guess another session's id (anti behavior-data-poisoning, see #5 in PROJECT_ANALYSIS.md).
/// </summary>
public static class SessionIdSigner
{
    private const string Prefix = "s1.";

    public static string Sign(string signingKey, string rawId)
    {
        var signature = Compute(signingKey, rawId);
        return $"{Prefix}{rawId}.{signature}";
    }

    public static bool TryValidate(string signingKey, string? token, out string rawId)
    {
        rawId = string.Empty;

        if (string.IsNullOrWhiteSpace(token) || !token.StartsWith(Prefix, StringComparison.Ordinal))
            return false;

        var payload = token[Prefix.Length..];
        var separatorIndex = payload.LastIndexOf('.');
        if (separatorIndex <= 0 || separatorIndex == payload.Length - 1)
            return false;

        var candidateId = payload[..separatorIndex];
        var candidateSignature = payload[(separatorIndex + 1)..];
        if (candidateId.Length == 0 || candidateId.Length > 64)
            return false;

        var expectedSignature = Compute(signingKey, candidateId);
        var expectedBytes = Encoding.UTF8.GetBytes(expectedSignature);
        var candidateBytes = Encoding.UTF8.GetBytes(candidateSignature);
        if (expectedBytes.Length != candidateBytes.Length ||
            !CryptographicOperations.FixedTimeEquals(expectedBytes, candidateBytes))
        {
            return false;
        }

        rawId = candidateId;
        return true;
    }

    private static string Compute(string signingKey, string rawId)
    {
        using var hmac = new HMACSHA256(Encoding.UTF8.GetBytes(signingKey));
        var hash = hmac.ComputeHash(Encoding.UTF8.GetBytes(rawId));
        return Convert.ToHexString(hash)[..24];
    }
}
