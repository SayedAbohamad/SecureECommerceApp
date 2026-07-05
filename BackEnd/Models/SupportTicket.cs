using System.ComponentModel.DataAnnotations;

namespace BackEnd.Models
{
    public class SupportTicket : BaseEntity
    {
        [Required]
        [MaxLength(100)]
        public string Name { get; set; } = string.Empty;

        [Required]
        [EmailAddress]
        [MaxLength(200)]
        public string Email { get; set; } = string.Empty;

        [MaxLength(20)]
        public string? Phone { get; set; }

        [Required]
        [MaxLength(200)]
        public string Subject { get; set; } = string.Empty;

        [Required]
        [MaxLength(4000)]
        public string Message { get; set; } = string.Empty;

        public TicketStatus Status { get; set; } = TicketStatus.Open;

        // Admin reply
        [MaxLength(4000)]
        public string? AdminReply { get; set; }

        public DateTime? RepliedAt { get; set; }

        public string? RepliedBy { get; set; }

        // Optional: link to logged-in user (guests may submit tickets anonymously)
        public string? UserId { get; set; }
        public ApplicationUser? User { get; set; }
    }

    public enum TicketStatus
    {
        Open,
        Replied,
        Closed
    }
}
