using System.ComponentModel.DataAnnotations;

namespace BackEnd.DTO
{
    public class CheckOutDto
    {
        [Required(ErrorMessage = "PaymentMethod is required.")]
        [StringLength(50)]
        [RegularExpression(@"^(CashOnDelivery|Stripe|Card|CreditCard)$",
            ErrorMessage = "Invalid payment method. Allowed values: CashOnDelivery, Stripe, Card, CreditCard.")]
        public string PaymentMethod { get; set; } = string.Empty;

        [StringLength(50)]
        public string? PromoCode { get; set; }

        public string? RecaptchaToken { get; set; }

        // Shipping address fields
        [Required(ErrorMessage = "Shipping street is required.")]
        [StringLength(200)]
        public string ShippingStreet { get; set; } = string.Empty;

        [Required(ErrorMessage = "Shipping city is required.")]
        [StringLength(100)]
        public string ShippingCity { get; set; } = string.Empty;

        [StringLength(100)]
        public string? ShippingState { get; set; }

        [Required(ErrorMessage = "Shipping country is required.")]
        [StringLength(100)]
        public string ShippingCountry { get; set; } = "Egypt";

        [StringLength(20)]
        public string? ShippingZipCode { get; set; }

        [Required(ErrorMessage = "Shipping phone is required.")]
        [StringLength(30)]
        [RegularExpression(@"^[+]?[0-9\s\-\(\)]{7,20}$",
            ErrorMessage = "Invalid phone number format.",
            MatchTimeoutInMilliseconds = 250)]
        public string ShippingPhone { get; set; } = string.Empty;
    }
}
