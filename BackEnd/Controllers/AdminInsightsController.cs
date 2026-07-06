using BackEnd.DTO.Admin;
using BackEnd.Models;
using BackEnd.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;

namespace BackEnd.Controllers;

[Route("api/admin/insights")]
[ApiController]
[Authorize(Roles = "Admin,Manager")]
[EnableRateLimiting("ai")]
public sealed class AdminInsightsController : ControllerBase
{
    private readonly IAdminInsightsService _insightsService;
    private readonly ApplicationDbContext _context;

    public AdminInsightsController(IAdminInsightsService insightsService, ApplicationDbContext context)
    {
        _insightsService = insightsService;
        _context = context;
    }

    [HttpGet]
    public async Task<ActionResult<AdminInsightsDto>> Get(CancellationToken cancellationToken)
    {
        return Ok(await _insightsService.GenerateAsync(cancellationToken));
    }

    /// <summary>Top N products by units sold across delivered orders (last 90 days).</summary>
    [HttpGet("bestsellers")]
    public async Task<ActionResult> GetBestsellers([FromQuery] int top = 5)
    {
        top = Math.Clamp(top, 1, 20);
        var since = DateTime.UtcNow.AddDays(-90);
        var bestsellers = await _context.OrderItems
            .AsNoTracking()
            .Where(i => !i.Order.IsDeleted && i.Order.Status == OrderStatus.Delivered && i.Order.OrderDate >= since)
            .GroupBy(i => new { i.ProductId, i.Product.Name })
            .Select(g => new
            {
                productId = g.Key.ProductId,
                productName = g.Key.Name,
                totalUnitsSold = g.Sum(i => i.Quantity),
                totalRevenue = g.Sum(i => i.Price * i.Quantity)
            })
            .OrderByDescending(x => x.totalUnitsSold)
            .Take(top)
            .ToListAsync();

        return Ok(bestsellers);
    }
}
