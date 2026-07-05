using System.Security.Claims;
using BackEnd.DTO.Recommendation;
using BackEnd.Services;
using BackEnd.Services.Recommendations;
using Microsoft.AspNetCore.Mvc;

namespace BackEnd.Controllers;

[ApiController]
[Route("api/recommendations")]
public sealed class RecommendationController : ControllerBase
{
    private readonly IRecommendationService _recommendationService;
    private readonly IUserBehaviorTrackingService _trackingService;
    private readonly ISessionIdService _sessionIdService;

    public RecommendationController(
        IRecommendationService recommendationService,
        IUserBehaviorTrackingService trackingService,
        ISessionIdService sessionIdService)
    {
        _recommendationService = recommendationService;
        _trackingService = trackingService;
        _sessionIdService = sessionIdService;
    }

    [HttpGet]
    public async Task<ActionResult<RecommendationPageResponseDto>> GetRecommendations(
        [FromQuery] RecommendationRequestDto request,
        CancellationToken cancellationToken)
    {
        var response = await _recommendationService.GetRecommendationsAsync(
            request,
            GetUserId(),
            GetSessionId(),
            isArabic: IsArabicRequest(),
            cancellationToken: cancellationToken);

        return Ok(response);
    }

    [HttpPost("track")]
    public async Task<IActionResult> TrackBehavior(
        [FromBody] BehaviorEventRequestDto request,
        CancellationToken cancellationToken)
    {
        if (!ModelState.IsValid)
            return ValidationProblem(ModelState);

        await _trackingService.TrackAsync(request, GetUserId(), GetSessionId(), cancellationToken);
        return Accepted(new { message = "Behavior event accepted." });
    }

    private string? GetUserId() => User.FindFirstValue(ClaimTypes.NameIdentifier);

    private string GetSessionId() => _sessionIdService.ResolveSessionId(HttpContext);

    private bool IsArabicRequest() =>
        Request.Headers.AcceptLanguage.Any(value => value != null && value.StartsWith("ar", StringComparison.OrdinalIgnoreCase));
}
