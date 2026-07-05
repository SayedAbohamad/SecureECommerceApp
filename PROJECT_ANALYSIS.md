# PROJECT_ANALYSIS.md — SecureEcommerce ("Markety")

> A complete architectural, security, database, and implementation analysis of the SecureEcommerce project.
> **No existing code was modified in producing this document.** This file is analysis-only.
>
> Generated: 2026-07-05 · Target: `.NET 8` (backend) + `React 19` / TypeScript (frontend)

---

## Table of Contents

1. [Executive Summary](#1-executive-summary)
2. [Repository Layout](#2-repository-layout)
3. [Technology Stack](#3-technology-stack)
4. [High-Level Architecture](#4-high-level-architecture)
5. [Backend – Configuration & Startup](#5-backend--configuration--startup)
6. [Backend – Data Model & Database](#6-backend--data-model--database)
7. [Backend – Controllers (API Surface)](#7-backend--controllers-api-surface)
8. [Backend – Services Layer](#8-backend--services-layer)
9. [Backend – Security Architecture](#9-backend--security-architecture)
10. [Backend – AI & Recommendation Subsystems](#10-backend--ai--recommendation-subsystems)
11. [Frontend Architecture](#11-frontend-architecture)
12. [DevOps, Deployment & Configuration](#12-devops-deployment--configuration)
13. [Testing](#13-testing)
14. [Cross-Cutting Concerns & Patterns](#14-cross-cutting-concerns--patterns)
15. [Strengths](#15-strengths)
16. [Weaknesses, Risks & Technical Debt](#16-weaknesses-risks--technical-debt)
17. [File-by-File Reference Index](#17-file-by-file-reference-index)

---

## 1. Executive Summary

**SecureEcommerce** (branded **"Markety"**) is a full-stack, AI-enhanced, security-hardened electronics e‑commerce platform. It was clearly developed as an academic/graduation project — its changelog (`PROJECT_SUMMARY.md`) and the embedded comment tags referencing fix IDs (`#4`, `#9`, `#10`, `#11`, `#12`, `#13`, `#8`) indicate a deliberate sequence of security-and-UX hardening passes layered on top of an earlier (originally jewellery-focused) commerce scaffold.

The project consists of:

- A **.NET 8 ASP.NET Core Web API** (`BackEnd/`) using Entity Framework Core against **Microsoft SQL Server**, with **ASP.NET Core Identity** + **JWT** for authentication, **Stripe** for card payments, **MailKit** for transactional email, and **Google reCAPTCHA v3** for bot defense.
- A **React 19 + TypeScript SPA** (`markety-frontend/`) using React Router 7, TanStack Query, React-Bootstrap, framer-motion, three.js, recharts, and i18next (EN/AR with RTL).
- A **multi-container Docker Compose** stack (Nginx + backend + SQL Server 2022) with an opt-in EF migration runner.
- A suite of **AI features** (shopping assistant, product-content generation, review summaries, support-ticket triage, admin insights, security insights) backed by a centralized `GenerativeAiClient` that supports **Gemini**, **OpenAI**, and **Ollama** (local), with strict deterministic fallbacks.
- A **rule-based real-time recommendation engine** (no AI) that ingests behavior events and computes category preferences and similarity/co-purchase sections.
- A **defense-in-depth security layer**: honeypot trap endpoints, failed-login tracking, IP blocklist, a security-health scorecard, OWASP security headers, multi-tier rate limiting, and an `AiSafetyService` that enforces OWASP-LLM-Top-10 controls across every AI call.

The codebase is mature (25 EF migrations spanning Aug 2025 → Jul 2026) and demonstrates clear attention to the OWASP Top 10, OWASP LLM Top 10, race conditions, IDOR, mass-assignment, privilege escalation, and SSRF/LFI in file uploads.

---

## 2. Repository Layout

```
SecureEcommerce/
├── BackEnd/                      # .NET 8 ASP.NET Core Web API
│   ├── Controllers/              # 20 API controllers
│   ├── DTO/                      # Request/response DTOs (grouped by feature)
│   ├── Models/                   # EF Core entities + ApplicationDbContext
│   ├── Services/                 # Business logic (AI, security, recommendations, email…)
│   │   └── Recommendations/      # Recommendation engine subsystem
│   ├── Helper/                   # AutoMapper profile + Security headers
│   ├── Migrations/               # 25 EF Core migrations
│   ├── Properties/               # launchSettings + publish profile
│   ├── Diagrams/                 # UML/ERD PNGs
│   ├── Dockerfile                # Multi-stage backend image
│   ├── Program.cs                # App entry / DI / middleware pipeline
│   └── appsettings*.json
│
├── BackEnd.Tests/                # xUnit test project (AI-feature focused)
│   └── *Tests.cs                 # 6 test files
│
├── markety-frontend/             # React 19 + TypeScript SPA (CRA)
│   ├── src/
│   │   ├── api/                  # 17 Axios modules
│   │   ├── contexts/             # Auth / Theme / Language / Wishlist
│   │   ├── hooks/                # Thin context wrappers
│   │   ├── components/           # Chatbot, common, visuals (three.js)
│   │   ├── layouts/              # Customer + Admin shells
│   │   ├── modules/
│   │   │   ├── auth/             # Login/Register/Forgot/Reset
│   │   │   ├── customer/         # 12 storefront pages + card variants
│   │   │   └── admin/            # 9 admin pages
│   │   ├── router/               # AppRouter + ProtectedRoute
│   │   ├── i18n/                 # en.json / ar.json
│   │   ├── types/                # TS interfaces
│   │   └── utils/                # constants, currency, recaptcha, wishlist…
│   ├── Dockerfile                # Node build → Nginx static host
│   ├── nginx.conf                # SPA + reverse-proxy to backend
│   └── package.json
│
├── docker-compose.yml            # sqlserver + backend + frontend + db-migrate
├── .env / .env.docker.example    # Compose env (gitignored / template)
├── .gitignore / .dockerignore
├── AI_FEATURES.md                # AI architecture + test checklist
├── DOCKER.md                     # Ops runbook
├── SECRETS_SETUP.md              # Secrets strategy + rotation warning
├── PROJECT_SUMMARY.md            # Security overhaul changelog
├── PROJECT_DOCUMENTATION_AR.md   # Arabic documentation
└── *.txt / *.log                 # Build/migration capture artifacts (transient)
```

---

## 3. Technology Stack

### Backend
| Concern | Library / Tech |
|---|---|
| Runtime | .NET 8 (`net8.0`) |
| Web framework | ASP.NET Core 8.0 |
| ORM | Entity Framework Core 8.0 (SQL Server provider) |
| Auth | ASP.NET Core Identity + JWT Bearer (`Microsoft.AspNetCore.Authentication.JwtBearer` 8.0) |
| 2FA / OTP | `Otp.NET` 1.4.1 (TOTP) |
| Payments | `Stripe.net` 48.4.0 |
| Email | `MailKit` 4.16.0 (SMTP/StartTLS) |
| Object mapping | `AutoMapper` 12.0.1 |
| Logging | `Serilog.AspNetCore` 8.0.3 + Console & File sinks |
| API docs | `Swashbuckle.AspNetCore` 6.6.2 |
| Rate limiting | Built-in `Microsoft.AspNetCore.RateLimiting` |
| AI providers | Google Gemini, OpenAI, Ollama (direct HTTP, no SDK) |

### Frontend
| Concern | Library / Tech |
|---|---|
| UI runtime | React 19.2 |
| Language | TypeScript 4.9 (strict) |
| Build | Create React App (`react-scripts` 5.0.1) |
| Routing | React Router 7 |
| Server state | TanStack Query 5 |
| HTTP | Axios 1.13 |
| UI kit | React-Bootstrap 2.10 + Bootstrap 5.3 |
| Animation | framer-motion 12 |
| 3D | three.js 0.181 + @react-three/fiber + drei |
| Charts | recharts 3 |
| Carousel | swiper 12 |
| Forms | react-hook-form 7 + yup + @hookform/resolvers (installed; partly unused in auth pages) |
| Notifications | react-toastify 11, sweetalert2 11 |
| i18n | i18next + react-i18next (EN / AR) |
| Captcha | Google reCAPTCHA v3 (client helper) |
| OAuth | Google Identity Services (`accounts.google.com/gsi/client`) |

### Infrastructure
| Concern | Tech |
|---|---|
| Containerization | Docker (multi-stage builds) |
| Orchestration | Docker Compose v2 |
| Web server | Nginx 1.27 (frontend host + reverse proxy) |
| Database | Microsoft SQL Server 2022 (`mssql/server:2022-latest`) |
| Logging | Serilog → file (`logs/app-*.log`) + console |
| CI/CD | **None** (manual builds documented in `DOCKER.md`) |
| IaC | **None** (Docker-only) |

---

## 4. High-Level Architecture

```
                      ┌──────────────────────────────────────────┐
                      │              Browser (SPA)               │
                      │   React 19 + TS + TanStack Query         │
                      └───────────────┬──────────────────────────┘
                                      │ HTTPS (JWT in Authorization,
                                      │   X-Markety-Session-Id header)
                                      ▼
                      ┌──────────────────────────────────────────┐
                      │              Nginx :80                   │
                      │  - serves /usr/share/nginx/html (SPA)    │
                      │  - /api/      → http://backend:8080      │
                      │  - /swagger/  → http://backend:8080      │
                      │  - /images/   → http://backend:8080      │
                      └───────────────┬──────────────────────────┘
                                      ▼
   ┌──────────────────────────────────────────────────────────────────┐
   │                  ASP.NET Core Backend :8080                       │
   │                                                                  │
   │  Middleware:  SecurityHeaders → StaticFiles → SerilogLogging →   │
   │               HttpsRedirection → CORS → RateLimiter →            │
   │               Authentication → Authorization → Controllers       │
   │                                                                  │
   │  ┌────────────┐ ┌─────────────┐ ┌──────────────┐ ┌────────────┐ │
   │  │ 20 APIs    │ │  AI Svcs    │ │  Security    │ │ Recommend. │ │
   │  │ Controllers│ │ (Gemini/    │ │  Honeypot/   │ │  Engine    │ │
   │  │            │ │  OpenAI/    │ │  FailedLogin/│ │ (rules)    │ │
   │  │            │ │  Ollama/    │ │  IP-Block/   │ │            │ │
   │  │            │ │  Local FB)  │ │  Health      │ │            │ │
   │  └─────┬──────┘ └──────┬──────┘ └──────┬───────┘ └─────┬──────┘ │
   │        └───────────────┴───────────────┴───────────────┘        │
   │                            │ EF Core 8                          │
   └────────────────────────────┼────────────────────────────────────┘
                                ▼
                ┌───────────────────────────────┐
                │     SQL Server 2022 :1433     │
                │   JewelleryEcommerce DB       │
                │   20+ tables (Domain+Identity)│
                └───────────────────────────────┘

   External integrations:
     - Stripe Checkout API        (card payments)
     - Google reCAPTCHA siteverify(bot defense)
     - Google Identity / OIDC     (Sign in with Google)
     - SMTP (gmail)               (OTP / reset / support emails)
     - Generative AI providers    (Gemini / OpenAI / local Ollama)
```

**Key data flows:**

1. **Authentication** — Email/password (or Google) → ASP.NET Identity credential check → optional TOTP-based 2FA via email OTP → JWT (HMAC-SHA256, 15-min TTL) returned → SPA stores in `localStorage` (remember me) or `sessionStorage` → Axios attaches `Bearer` on every request → 401 interceptor fires `markety:auth-unauthorized` window event → `AuthContext` clears state.

2. **Checkout** — reCAPTCHA-gated → server-side total recalculation → explicit DB transaction → stock decrement with optimistic concurrency (`Product.RowVersion`) → promo-code discount applied → cart cleared → in-app notification created → behavior `purchase` events tracked. Stripe path: `CreateStripeCheckoutSession` → Stripe-hosted payment → `VerifyStripeSession` confirms `PaymentStatus=paid` + user-metadata match.

3. **AI calls** — Every AI surface routes through `IAiSafetyService` (sanitize input → assess injection/privileged-action → optional block) → provider call (via `IGenerativeAiClient` or the assistant's own client) → output sanitization → strict JSON-schema validation → **deterministic local fallback** if anything fails.

---

## 5. Backend – Configuration & Startup

### `BackEnd/Program.cs` (the entire composition root)

**Bootstrap logger (lines 17-22):** Serilog is initialized *before* the generic host so startup failures are captured to `logs/app-.log` (daily rolling, 30-day retention).

**Environment defaulting (24-28):** If `ASPNETCORE_ENVIRONMENT` is unset, defaults to `Development` (so Swagger is available out-of-the-box locally).

**JWT key validation (39-44):** Throws at startup if `Jwt:Key` is missing or shorter than 32 chars — prevents running with a weak signing key.

**Service registration (47-70):**

| Service | Lifetime | Notes |
|---|---|---|
| `EmailService` | Scoped | SMTP via MailKit |
| `RecaptchaService` | HttpClient-typed | reCAPTCHA siteverify |
| `AiShoppingAssistantService` | HttpClient-typed | Has its own provider-call code |
| `GenerativeAiClient` | HttpClient-typed | Shared by 5 admin/feature services |
| `ReviewSummaryService`, `ProductContentAiService`, `SupportTicketAiService` | Scoped | AI feature services |
| `AiSafetyService` | **Singleton** (stateless) | OWASP-LLM guard layer |
| `AdminInsightsService`, `SecurityInsightsService` | Scoped | AI-assisted admin analytics |
| `HoneypotService`, `FailedLoginTrackingService`, `SecurityHealthService` | Scoped | Security telemetry |
| `RecommendationService`, `UserBehaviorTrackingService` | Scoped | Rule-based recommendation engine |
| `IMemoryCache` | Singleton | In-process cache (review summaries, recommendation version stamps) |

**Identity options (80-94):** Strict password policy (8+ chars, upper/lower/digit/special, unique chars); lockout 15 min after 5 fails; unique emails; 15-min DataProtection token lifespan.

**Swagger (102-128):** Configured with a `Bearer` JWT security scheme.

**EF Core (134-135):** `UseSqlServer(DefaultConnection)`.

**CORS (137-146):** `FrontendPolicy` allows configured `AllowedOrigins` with any header/method + credentials.

**JWT Bearer (148-165):** Full validation (issuer, audience, lifetime, issuer-signing-key), 1-minute clock skew.

**Rate limiter (167-222) — three named policies + global limiter:**

| Policy | Limit | Window | Key |
|---|---|---|---|
| `auth` | 20 | 1 min | (per IP, fixed) |
| `otp` | 3 | 10 min | `IP:email` (custom partition) |
| `ai` | 15 | 1 min | (per IP, fixed) |
| **Global** | 300 | 1 min | per remote IP |

Returns 429 with `{message: "Too many requests..."}`.

**HSTS (224-232):** Preload + subdomains + 1-year max-age, only registered when not in Development.

**Stripe (234-238):** `StripeConfiguration.ApiKey` set from config if present.

**Startup seeders (242-253):**
- `CatalogSeed:Enabled` (default `true`) → `CatalogSeeder.SynchronizeAsync` synchronizes a hard-coded tech catalog (10 categories, ~45 products).
- `AdminSeed:Enabled` (default `false`) → `IdentitySeeder.SeedAsync` creates `Admin`/`Manager`/`Customer` roles and the configured admin user.

**Middleware pipeline (255-283):**
```
HSTS (non-Dev) → Swagger (Dev) → SecurityHeaders → DefaultFiles → StaticFiles
  → SerilogRequestLogging → HttpsRedirection (configurable) → CORS → RateLimiter
  → Authentication → Authorization → MapControllers → Run
```

### `BackEnd/appsettings.json`

Sections: `Logging`, `AllowedHosts`, `AllowedOrigins` (localhost + production domains incl. `mujawharat.somee.com`, `markety.com`), `ConnectionStrings:DefaultConnection` (local SQLEXPRESS / `JewelleryEcommerce`), `EmailSettings`, `Jwt` (Issuer=`Ecommercev1`, Audience=`EcommerceUsers`, Key empty), `Stripe`, `Recaptcha`, `AiAssistant` (`gemini-2.5-flash-lite`, 30s timeout). **All secret fields are blank by design** — supplied via User Secrets (dev) or `__`-separated env vars (Docker).

### `BackEnd/BackEnd.csproj`

`Microsoft.NET.Sdk.Web`, `net8.0`, nullable + implicit usings enabled, `UserSecretsId` set. `DefaultItemExcludes` and `Compile`/`Content`/`None` removals filter out `bin/`, `obj/`, and `.codex-build/` so that codex build artifacts never pollute the build.

### Helper classes

**`Helper/SecurityHeaderPolicy.cs`** — Static constants for an OWASP-aligned policy:
- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()` (Payment API disabled since Stripe handles cards)
- Strict **CSP**: `default-src 'self'`, `frame-ancestors 'none'`, `object-src 'none'`, restricted `img-src`/`font-src`/`style-src`, `script-src` allowing self + inline/eval (Swagger) + `google.com`/`gstatic.com`, `connect-src` limited to self + `localhost:5000` + `api.stripe.com` + Google, `frame-src` for Google + `js.stripe.com`.

**`Helper/SecurityHeadersMiddlewareExtensions.cs`** — `UseSecurityHeaders()` inline middleware sets all of the above, blanks `X-Powered-By`, removes `Server`. (HSTS handled separately by `UseHsts`.)

**`Helper/MappingProfile.cs`** (AutoMapper):
- `CreateProductDto`/`UpdateProductDto → Product` (ignores image fields)
- `Product → GetProductDto` (computes `OldPrice = Price * 1.1` — synthetic 10% "was" price for display)
- `CartItem → CartItemDto` (flattens product info, computes `MyTotal`)
- `Order → OrderSummaryDto` / `OrderDetailsDto`
- `CreatePromoCodeDto → PromoCode` / `PromoCode → GetPromoCodeDto`

---

## 6. Backend – Data Model & Database

**Provider:** Microsoft SQL Server via EF Core 8 (`IdentityDbContext<ApplicationUser>`).

### `ApplicationDbContext.cs` — DbSets (20)

```
categories, products, orders, OrderItems, Carts, CartItems, productReviews,
Payments, PendingRegistrations, UserAddresses, Notifications, PromoCodes,
SupportTickets, PendingEmailChanges, UserBehaviorEvents, UserPreferences,
HoneypotEvents, FailedLoginAttempts, BlockedIpAddresses
```
(Plus implicit ASP.NET Identity tables: `AspNetUsers`, `AspNetRoles`, `AspNetUserRoles`, etc.)

> Note: DbSet naming is inconsistent — some lowercase (`categories`/`products`/`orders`/`productReviews`), most PascalCase. Cosmetic only.

### `OnModelCreating` configuration

- **Relationships:** Product→Reviews, User→Reviews (cascade), Order→User, OrderItem→Order, UserBehaviorEvent→User/Product/Category (`NoAction` deletes), UserPreference→User/Category (`NoAction`).
- **Decimal precision:** `Product.Price`, `Order.TotalAmount`, `OrderItem.Price`, `Payment.Amount` → `decimal(18,2)`; `UserPreference.Score` → `decimal(18,4)`.
- **Constraints:** `Review.Comment` max 2000; `ApplicationUser.ReceiveSupportEmails` defaults to `true`.
- **Indexes (heavy on telemetry tables):**
  - `UserBehaviorEvent`: `{UserId,OccurredAt}`, `{SessionId,OccurredAt}`, `{EventType,OccurredAt}`, `ProductId`, `CategoryId`
  - `UserPreference`: unique `{UserId,CategoryId}`
  - `HoneypotEvent`: `CreatedAt`, `IpAddress`, `Path`
  - `FailedLoginAttempt`: `AttemptedAt`, `IpAddress`
  - `BlockedIpAddress`: unique `IpAddress`
- No `HasData` seed calls in fluent API (catalog/admin seeding is done imperatively in `Program.cs`).

### Entity overview

**`BaseEntity` (abstract)** — Provides `Guid Id`, `CreatedAt`, `CreatedBy`, `UpdatedAt`, `UpdatedBy`, `IsDeleted`, `DeletedAt`, `DeletedBy`, `IsActive`. Inherited by most domain entities (audit + soft-delete pattern).

**`ApplicationUser : IdentityUser`** — Adds `FullName`, `Address`, `TotpSecret` (TOTP 2FA secret), `TwoFactorRequestedAt`, `TwoFactorFailedAttempts`, `DateOfBirth`, `CreatedAt`, `LastLogin`, `NotificationEmail`, `ReceiveOfferEmails`, `ReceiveSupportEmails`. Navigation: `Orders`, `Addresses`, `Cart?`, `Reviews`, `Notifications`.

| Entity | Key fields / relationships | Notes |
|---|---|---|
| **Category** : BaseEntity | `Name`, `Products` | 1-to-many with Product |
| **Product** : BaseEntity | `Name`, `Description`, `Price`, `Slug` (indexed, nvarchar 450), `Stock`, `CategoryId`, `ImageUrl`, `Sizes` (JSON), `AdditionalImages` (JSON), `Reviews`, **`[Timestamp] RowVersion`** | RowVersion enables optimistic concurrency for stock race-condition fix |
| **Cart** : BaseEntity | `UserId` (unique index → 1:1 with user), `Items` | One cart per user |
| **CartItem** : BaseEntity | `CartId`, `ProductId`, `Quantity`, `Size` | Size added in `AddProductSizes` |
| **Order** : BaseEntity | `OrderDate`, `UserId`, `Items`, `Payment?`, `TotalAmount`, `Status` (enum), `PaymentMethod` (string), `PromoCode`, `DiscountAmount` | Note: has *two* user FKs (`UserId` configured + `ApplicationUserId` from a migration) |
| **OrderItem** : BaseEntity | `OrderId`, `ProductId`, `Quantity`, `Price` (snapshot at order time) | |
| **OrderStatus** (enum) | `Pending`, `Processing`, `Shipped`, `Deliverd` *(sic)*, `Cancelled` | Typo baked into enum & persisted data |
| **Payment** : BaseEntity | `OrderId` (unique), `Method` (enum), `Amount`, `Status`, `PaymentDate` | 1:1 with Order |
| **PaymentMethod** (enum) | `CashOnDelivery`, `CreditCard` | |
| **Review** : BaseEntity (`[Table("product_reviews")]`) | `ProductId`, `UserId`, `[Range(1,5)] Rating`, `[MaxLength(2000)] Comment`, `IsVerifiedPurchase` | |
| **PromoCode** : BaseEntity | `Code`, `Description`, `DiscountType` (Percentage/FixedAmount/FreeShipping/BuyXGetY), `DiscountValue`, `MinimumOrderAmount`, `MaxDiscountAmount`, `MaxUsageCount`, `CurrentUsageCount`, `MaxUsagePerUser`, `StartDate`, `ExpirationDate`, `ApplicableCategoryId`, `ApplicableProductId`, `BuyQuantity`, `GetQuantity` | Scope columns have no enforced FK |
| **SupportTicket** *(standalone)* | `Name`, `Email`, `Phone`, `Subject`, `Message`, `Status` (Open/Replied/Closed), `AdminReply`, `RepliedAt`, `RepliedBy`, `UserId` | Not BaseEntity; `UserId` has no FK |
| **Notification** : BaseEntity | `UserId`, `Title`, `Message`, `Type` ("Support"/"Offer"/"Order"/"System"), `IsRead`, `Link` | |
| **UserAddress** *(standalone)* | `UserId`, `Street`, `City`, `State`, `Country` (default "Egypt"), `ZipCode`, `IsDefault` | |
| **UserBehaviorEvent** : BaseEntity | `UserId`, `SessionId`, `ProductId`, `CategoryId`, `EventType`, `SearchQuery`, `Quantity`, `Source`, `MetadataJson`, `OccurredAt` | Heavy indexes — recommendation engine |
| **UserPreference** : BaseEntity | `UserId`, `CategoryId`, `Score` (decimal 18,4), `LastInteractionAt` | Unique `{UserId,CategoryId}` |
| **PendingRegistration** *(standalone)* | `Email`, `FullName`, `PasswordHash`, `OtpSecret`, `FailedAttempts`, `CreatedAt`, `ExpiresAt` (15 min) | TOTP-OTP registration flow |
| **PendingEmailChange** *(standalone)* | `UserId`, `NewEmail`, `Otp`, `Type` (VERIFY_OLD_EMAIL/VERIFY_NEW_EMAIL/PASSWORD_CHANGE/DELETE_ACCOUNT), `Token`, `FailedAttempts`, `CreatedAt`, `ExpiresAt` | Multi-step OTP workflow |
| **HoneypotEvent** *(standalone)* | `IpAddress`, `UserAgent`, `Path`, `Method`, `QueryString`, `Body`, `HeadersJson`, `Referrer`, `Country`, `TrapType`, `CreatedAt` | Append-only security log |
| **FailedLoginAttempt** *(standalone)* | `Email`, `IpAddress`, `UserAgent`, `Reason`, `AttemptedAt` | Audit log |
| **BlockedIpAddress** *(standalone)* | `IpAddress` (unique), `Reason`, `BlockedBy`, `BlockedAt`, `ExpiresAt`, `IsActive` | IP blocklist |
| **ReviewSummary.cs** | — | **Dead stub** (comment says delete); summaries live in `IMemoryCache`, not a table |
| **AiAssistantSettings / EmailSettings / RecaptchaSettings** | config POCOs | Bound from appsettings, not persisted |

### Entity-relationship summary

```
ApplicationUser (IdentityUser)
  ├─1:1── Cart ──1:N ── CartItem ──N:1── Product
  ├─1:N── Order ──1:N── OrderItem ──N:1── Product
  │         └─1:1── Payment
  ├─1:N── Review ──N:1── Product
  ├─1:N── UserAddress
  ├─1:N── Notification
  ├─1:N── UserBehaviorEvent ──N:1── Product / Category
  └─1:N── UserPreference ──N:1── Category

Category ──1:N── Product
Product ──1:N── Review / UserBehaviorEvent

Standalone: SupportTicket, PromoCode, PendingRegistration,
            PendingEmailChange, HoneypotEvent, BlockedIpAddress,
            FailedLoginAttempt
```

### Migrations (25, Aug 2025 → Jul 2026)

| Phase | Migrations | Theme |
|---|---|---|
| Core commerce | `intial`, `third30082025`, `auth`, `newschema`, `newschema2`, `paymentmethodprop`, `ii` | categories, products, identity, orders, payments |
| Audit & soft-delete | `newschema`, `newschema2` | BaseEntity columns |
| Refinements | `AddProductSizes`, `AddProductRowVersion`, `AddIndexesAndNavs`, `AddTotpSecret`, `AddUserAddress`, `AddPendingRegistration`, `AddUserCreatedAtLastLogin`, `UpdateProfileWithDobAndAddresses` | Sizes, concurrency, indexing, TOTP, addresses |
| Engagement | `AddProductReviews`, `AddProductAdditionalImages`, `AddPromoCodes`, `AddPromoCodeAndDiscountAmountToOrder`, `AddSupportTickets`, `AddNotificationsAndPreferences`, `AddPendingEmailChange` | Reviews, promos, support, notifications |
| Personalization | `AddRecommendationEngine` | Behavior events + preferences |
| Security hardening | `AddOtpAttemptTracking`, `AddHoneypotAndSecurityHealth` | OTP rate-limit columns, honeypot/failed-login/IP-block tables |

---

## 7. Backend – Controllers (API Surface)

20 controllers. Authorization tiers: **Anonymous**, **`[Authorize]`** (any auth user), **`[Authorize(Roles="Admin,Manager")]`**, **`[Authorize(Roles="Admin")]`** (strictest).

### Auth & Profile

**`AuthController`** (`api/auth`, ~991 lines, class-level `[EnableRateLimiting("auth")]`) — The authentication hub. Injects `UserManager`, `SignInManager`, `RoleManager`, `IConfiguration`, `IEmailService`, `ApplicationDbContext`, `IRecaptchaService`, `IFailedLoginTrackingService`.

| Endpoint | Auth | Purpose |
|---|---|---|
| `POST /Register` | Anon | Creates `PendingRegistration` with hashed password + TOTP secret, emails OTP. Blocks privilege escalation (Customer-only role). |
| `POST /VerifyRegistration` | Anon | Verifies OTP (`VerificationWindow(20,1)` ≈ 10 min), caps attempts, creates user with Customer role. |
| `POST /ResendRegistrationOtp` | `[otp]` | Rotates secret, resends. |
| `POST /Login` | Anon | Validates credentials, tracks failures, returns JWT (15-min) or triggers 2FA OTP. *Special-cases `admin@gmail.com` to skip 2FA — flagged.* |
| `GET /GoogleConfig` | Anon | Returns `{enabled, clientId}` for the frontend. |
| `POST /Google` | Anon | Validates Google ID token (issuer/audience/lifetime, 1-min skew), creates/links user, returns JWT. |
| `POST /Verify2FA` | Anon | Verifies login OTP, returns JWT. |
| `GET /CurrentUser` | `[Authorize]` | Profile + roles. |
| `POST /ToggleTwoFactor` | `[Authorize]` | Toggles 2FA, generates TotpSecret. |
| `POST /UpdateProfile` | `[Authorize]` | FullName/Phone/Address/DOB. |
| `POST /Resend2FA`, `POST /SendOTP`, `POST /RequestPasswordChange` | `[otp]` (+`[Authorize]` for pwd change) | OTP senders. Anti-enumeration on `SendOTP`/`ForgotPassword`. |
| `POST /ConfirmPasswordChange` | `[Authorize]` | Verifies OTP, resets password via Identity. |
| `POST /ForgotPassword` | Anon | **reCAPTCHA (0.4)**, generates reset token with embedded expiration, emails link. *Hardcodes `localhost:3000` reset URL — flagged.* |
| `POST /ResetPassword` | Anon | Parses custom `expiration|token`, resets. |

**`ProfileController`** (`api/profile/email` + `~/api/profile/delete-*`, class-level `[Authorize]`) — Multi-step email-change and account-deletion flows using `PendingEmailChange` with a `Type` discriminator (`VERIFY_OLD_EMAIL`, `VERIFY_NEW_EMAIL`, `DELETE_ACCOUNT`, `PASSWORD_CHANGE`).
- `PATCH /request` → `POST /verify-old` (issues `changeEmailToken`) → `POST /send-new-otp` → `POST /confirm` (finalizes via `ChangeEmailAsync`, updates username).
- `POST ~/api/profile/delete-request` (verifies password) → `POST ~/api/profile/delete-confirm` (re-verifies password + OTP, deletes user).

### Catalog

**`ProductController`** (`api/product`) — `GET` endpoints `[AllowAnonymous]`; mutations `[Authorize(Roles="Admin,Manager")]`.
- `GET /`, `GET /GetProduct2`, `GET /{id}` — list/detail.
- `POST /`, `PUT /{id}`, `DELETE /{id}` — full CRUD with **hardened file upload** (allow-listed extensions/MIME, max 5 MB, magic-byte validation for JPEG/PNG/GIF/WEBP, GUID filenames, `Path.GetFullPath` traversal guards). Comment references fix **#12 (SSRF/LFI)**.
- `POST /ai/generate-content` (`[EnableRateLimiting("ai")]`) — AI-generated product copy, preview-only (never auto-saves).

**`CategoryController`** (`api/category`) — `GET` anon; mutations `[Authorize(Roles="Admin,Manager")]`. Update explicitly maps only `Name` (mass-assignment prevention, comment "VibeSec").

**`ReviewController`** (`api/products/{productId}/reviews`) — Nested under product.
- `GET /summary` (`[AllowAnonymous]`, `[ai]`) — cached AI-generated summary.
- `POST /summary/refresh` (`[Authorize(Roles="Admin,Manager")]`, `[ai]`) — force-regenerates.
- `GET /` — paginated reviews with rating distribution, average, `HasReviewed`.
- `POST /` (`[Authorize]`, **reCAPTCHA 0.4**) — submit, prevents duplicates, computes verified-purchase.

### Cart & Checkout

**`CartController`** (`api/cart`, per-endpoint `[Authorize]`) — `GET /GetCart`, `POST /`, `PUT /`, `DELETE /{productId}?size=`. Stock validation (incl. cumulative); client price never trusted (#10); IDOR-scoped update/delete (#4); tracks `add_to_cart` behavior events.

**`OrderController`** + **`OrderController.Stats.cs`** (partial) (`api/order`) —
- `POST /CheckOut` (`[Authorize]`, **reCAPTCHA 0.5**) — **explicit DB transaction**, server-side total recalc, promo-code discount logic (Percentage/FixedAmount/FreeShipping; product/category restrictions; per-user usage; min order), stock decrement with concurrency handling (`DbUpdateConcurrencyException` → 409 Conflict, fix #11), order-item price snapshots, cart cleared, in-app notification, `purchase` events tracked.
- `GET /{id}`, `GET /mine` — customer views (IDOR-scoped).
- `GET /`, `PUT /{id}/status`, `DELETE /{id}` — admin/manager.
- `PUT /{id}/cancel` — restores stock.
- `POST /CreateStripeCheckoutSession` (`[Authorize]`, **reCAPTCHA 0.5**) — builds Stripe `SessionCreateOptions`, applies promo as discount ratio, returns `url` + `sessionId`.
- `GET /VerifyStripeSession/{sessionId}` — validates sessionId format (regex, ≤200 chars), fetches Stripe session, verifies `userId` metadata match + `PaymentStatus=paid`.
- `GET /favorite-category` — aggregates user's most-purchased category.

### Admin & User Management

**`UserController`** (`api/user`, class-level `[Authorize(Roles="Admin,Manager")]`) — `AllowedRoles = {Customer, Manager, Admin}`.
- `GET /` (search, role/status filters, pagination) — **Managers cannot see Admins**.
- `GET /{id}` — managers forbidden from viewing admins (403).
- `PUT /{id}/roles` — reconcile roles; managers can't touch admins or assign Admin role; allow-list prevents arbitrary role injection (privilege-escalation fix #9).
- `PUT /{id}/status` — lock (100-year lockout) / unlock.
- `DELETE /{id}` — managers can't delete admins.

**`AdminInsightsController`** (`api/admin/insights`, `[Authorize(Roles="Admin")]`, `[ai]`) — `GET /` returns AI-generated business insights from 90-day metrics.

**`PromoCodeController`** (`api/promocode`) — admin CRUD (`[Authorize(Roles="Admin,Manager")]`) + `GET /active` (anon) + `POST /validate` (`[Authorize]`). Discount types: Percentage, FixedAmount, FreeShipping, BuyXGetY. Creating a promo **broadcasts in-app offer notifications** to opted-in users.

**`SupportController`** (`api/support`) — `POST /` (anon, **reCAPTCHA 0.4**); `GET /`, `GET /{id}`, `PUT /{id}/close` (Admin/Manager); `DELETE /{id}` (Admin); `GET /mine` (`[Authorize]`).
- `POST /{id}/ai/summarize`, `POST /{id}/ai/suggest-reply`, `POST /{id}/ai/classify` — three AI features (`[ai]`).
- `POST /{id}/reply` — admin reply; stores reply, creates notification, sends email honoring `ReceiveSupportEmails`/`NotificationEmail` preferences; email failure doesn't fail the reply.

**`NotificationController`** (`api/notification`, `[Authorize]`) — `GET /`, `PUT /{id}/read`, `PUT /read-all`, `GET /settings`, `PUT /settings`. All queries scoped by `UserId` (IDOR-safe).

**`AddressController`** (`api/address`, `[Authorize]`) — `GET /`, `POST /`, `PUT /{id}`, `DELETE /{id}`, `POST /{id}/set-default`. Ownership-scoped; default address syncs to `User.Address`.

**`RecommendationController`** (`api/recommendations`) — *no `[Authorize]`* (works for anon via session).
- `GET /` — `RecommendationPageResponseDto` for placement `home`/`product_details`/`cart`/`profile`/`dashboard`.
- `POST /track` — behavior event; returns 202.

**`AiAssistantController`** (`api/assistant`) — *no `[Authorize]`*, `[ai]`. `POST /chat` — bilingual chatbot. Resolves `userId` from claims if present. *Flagged: anonymous AI access.*

### Security surfaces

**`HoneypotController`** (class-level `[AllowAnonymous]`) — The trap itself. Routes accept all HTTP verbs and respond with fake HTML:
- `admin-old`, `admin-old/{**rest}` → fake WordPress login page.
- `wp-admin`, `wp-login.php`, `wp-config.php` → fake WP login.
- `phpmyadmin`, `pma` → fake phpMyAdmin.
- `config`, `.env`, `config.php` → 404.

Every hit logged via `IHoneypotService.RecordHitAsync`. Real admin lives at SPA `/admin`.

**`HoneypotAdminController`** (`api/admin/honeypot`, `[Authorize(Roles="Admin")]`, `[ai]`) — `GET /events` (paged + filters), `GET /summary` (totals, top paths/IPs, 14-day chart).

**`SecurityHealthController`** (`api/admin/security-health`, `[Authorize(Roles="Admin")]`, `[ai]`) — `GET /` (health score), `GET/POST /blocked-ips`, `DELETE /blocked-ips/{id}`.

**`SecurityInsightsController`** (`api/admin/security-insights`, `[Authorize(Roles="Admin")]`, `[ai]`) — `GET /` returns AI-explained security risk signals.

### Authorization summary

| Tier | Controllers / endpoints |
|---|---|
| Anonymous | `HoneypotController` (decoy), `AiAssistantController` (flagged), `RecommendationController` (session-based), public `GET` on Product/Category/PromoCode/Review-summary |
| `[Authorize]` (any auth) | Address, Notification, Profile, plus customer actions in Cart/Order/Auth/Review/Support/PromoCode-validate |
| `[Authorize(Roles="Admin,Manager")]` | Category/Product/Promo/Order/Review/Support mutations; UserController (class) |
| `[Authorize(Roles="Admin")]` | AdminInsights, HoneypotAdmin, SecurityHealth, SecurityInsights, Support-DELETE |

### Rate-limiting & reCAPTCHA map

| Mechanism | Where |
|---|---|
| `"auth"` limiter | AuthController (class) |
| `"otp"` limiter | AuthController OTP endpoints (3/10min keyed by IP+email) |
| `"ai"` limiter | AdminInsights, AiAssistant, HoneypotAdmin, SecurityHealth, SecurityInsights (class); Product-AI, Review-summary, Support-AI (per-endpoint) |
| reCAPTCHA | ForgotPassword (0.4), CheckOut (0.5), CreateStripeCheckoutSession (0.5), SubmitReview (0.4), Support-Submit (0.4) |

---

## 8. Backend – Services Layer

### AI services

**`AiSafetyService` / `IAiSafetyService`** (stateless singleton) — OWASP LLM Top 10 enforcement layer that *every* AI service routes through:
- `GetSystemSafetyAddendum()` — hard-coded policy appended to all system instructions.
- `SanitizeInput(maxLength)` — normalizes + redacts emails, phones, credit-card-like numbers, OTP patterns (`otp/2fa/code/رمز/كود`), and secret-like substrings (`password/api_key/token/cookie=value`).
- `SanitizeOutput(maxLength)` — redacts sensitive data; replaces the whole output with a canned refusal if privileged-action terms appear.
- `Assess(value)` → `AiSafetyAssessment` (`HasPromptInjection`, `RequestsPrivilegedAccountAction`, `ContainsSensitiveData`, `ShouldBlockProviderCall`).
- Static term lists: `PromptInjectionTerms` (12 phrases), `PrivilegedActionTerms` (14 phrases including "reset password for", "bypass 2fa", "make me admin", "impersonate user"). Explicitly references the "Meta AI support-bot ATO incident" as the failure pattern to avoid.

**`GenerativeAiClient` / `IGenerativeAiClient`** (HttpClient-typed, 437 lines) — Centralized provider abstraction used by 5 admin/feature services.
- `IsAvailable` — true when `Enabled` AND (Ollama OR API key present).
- `GenerateJsonAsync(system, user, token, temperature=0.3)` — returns `{RawJson, Provider}` or null on any failure.
- Provider methods: `CallGeminiAsync` (`x-goog-api-key`, `responseMimeType: application/json`), `CallOpenAiAsync` (Bearer, `text.format.type=json_object`, up to 3 retries on 429/5xx; **`insufficient_quota` is non-retryable**), `CallOllamaAsync` (local `qwen2.5:3b`, `num_gpu=0`, 2048 context).
- `GetApiKey()` reads from `AiAssistantSettings.ApiKey`, then env vars `GEMINI_API_KEY`/`GOOGLE_API_KEY`/`OPENAI_API_KEY` — never caller-supplied.
- Timeouts clamped to 5-60s (Gemini/OpenAI) or 5-300s (Ollama).
- Never throws to callers — always returns null on failure so services fall back deterministically.

**`AiShoppingAssistantService` / `IAiShoppingAssistantService`** (1143 lines — largest backend file) — Bilingual (EN/AR) customer chatbot. **Does NOT use `GenerativeAiClient`** — has its own provider-call code with a **strict JSON schema** response and full server-side validation.
- `RespondAsync` builds an `AiPlan`, then `BuildValidatedResponse` re-validates every product ID, order, and action server-side (rejects unknown products, enforces size selection, clamps quantity 1-10 ≤ stock, requires login for cart/wishlist/orders).
- Provider paths: `CreateGeminiPlanAsync` / `CreateOpenAiPlanAsync` (strict `markety_assistant_plan` schema) / `CreateLocalPlan` (deterministic keyword routing: greetings, shipping, returns, security, track-order, compare, search).
- Provider-pinning (`CanUseGemini`/`CanUseOpenAi`) requires HTTPS + the expected API host (SSRF-style endpoint-redirect protection).
- Privileged-action requests short-circuit with a canned refusal before any provider call (`local-safety`).
- Bilingual: detects Arabic via `\u0600-\u06FF`; normalizes Arabic letters (أ/إ/آ→ا, ة→ه, ى→ي).
- Catalog capped at 150 products (12 for Ollama) sent to the provider.

**`ProductContentAiService`** / **`ReviewSummaryService`** / **`SupportTicketAiService`** — All share a common pattern: `[ActivatorUtilitiesConstructor]` with `IAiSafetyService` injected + parameterless fallback that news up `AiSafetyService`. Each wraps provider calls in try/catch and has a deterministic `BuildLocalFallback`. Strict output validation (length caps, count caps, enum allow-lists).
- **ProductContent** — admin preview-only generator (description/SEO/highlights/tags/specs). System instructions forbid inventing specs/certifications.
- **ReviewSummary** — cached (12h, `IMemoryCache`); requires ≥3 reviews; sends max 60 recent reviews (500 chars each); regenerates when review count changes.
- **SupportTicket** — summarize / suggest-reply / classify; rejects password resets/2FA-bypass/account-unlocks with templated refusals.

**`AdminInsightsService`** / **`SecurityInsightsService`** — AI-assisted interpretation of *aggregated* data (never raw customer rows):
- **AdminInsights** — revenue/orders/AOV/status mix/top-worst sellers (90d)/category perf/stock-risk/promo perf. Temperature 0.25. Forbids inferring private details.
- **SecurityInsights** — deterministic rules flag signals first (30-day window): repeated payment failures (≥3/user), unusual order value (max ≥ 3× avg AND ≥ 5000 EGP), promo abuse (≥4 uses OR ≥ 1000 EGP discount), security-related support tickets. AI explains them at temperature 0.2. User IDs masked (`MaskId`: first 4 + ... + last 4). Decision-support only — never recommends auto-bans.

### Security & anti-abuse services

**`FailedLoginTrackingService`** — `RecordFailedLoginAsync(context, email, reason)` → appends `FailedLoginAttempt` (IP/UA/email/reason/timestamp). All wrapped in try/catch so audit failure never breaks the auth flow.

**`HoneypotService`** (224 lines) — `RecordHitAsync(context, trapType)` buffers request body (POST/PUT/PATCH, <20KB), captures non-sensitive headers (strips `Authorization`/`Cookie`/`Proxy-Authorization`/`X-Api-Key`), IP, UA, path, query, referrer; truncates all fields. `GetEventsAsync` (paged admin query) + `GetSummaryAsync` (totals, hits-today, unique IPs, top-10 paths/IPs, 14-day chart).

**`SecurityHealthService`** (274 lines) — Computes a 0-100 score from: password policy strength, active sessions estimate (15-min window), failed logins 24h (<10 Good / <50 Warning / else Critical), last attack time, blocked-IP count, security headers present, SSL/TLS status. Score ≥85 Good, ≥60 Warning, else Critical. Manages the IP blocklist (add is idempotent — reactivates existing; remove is soft-delete via `IsActive=false`).

**`RecaptchaService`** — `ValidateTokenAsync(token, expectedAction, minimumScore=0.5)` POSTs to Google `siteverify`. Validates success, action match, score ≥ minimum. Maintains a `DevTestSecretKeys` list (Google's public test key) and skips action/score enforcement when using it. Returns false (never throws) on any error.

### Recommendation subsystem (`Services/Recommendations/`)

**`RecommendationService`** (697 lines) — Real-time, **rule-based** (no AI) recommendation engine. Builds a `RecommendationContext` (active products, recent behavior events ≤ `MaxEventsPerUserContext`, preferences, purchased/cart IDs), then dispatches on placement: `home`, `product_details`, `cart`, `profile`/`dashboard`.

Strategies implemented:
- `GetRecommendedForYou`, `GetSimilarProducts` (token overlap + category match), `GetBecauseYouViewedThis`, `GetComplementaryProducts`, `GetFrequentlyBoughtTogetherAsync` (real order co-occurrence), `GetCustomersAlsoBoughtAsync` (buyer similarity), `GetTrendingProductsAsync` (14-day: views + carts×3 + purchases×5), `GetPopularProductsAsync`, `GetNewArrivals`, `GetRecentlyViewed`, `GetWishlistRecommendations`, `GetContinueShopping`, `GetEditorsPicks` (cold-start fallback).

Cache key includes a per-audience version stamp bumped by `UserBehaviorTrackingService` after each event, so recommendations regenerate after a behavior change. `OldPrice` always computed as `Price * 1.1` (synthetic display discount). Limit clamped 1-16.

**`UserBehaviorTrackingService`** (178 lines) — `TrackAsync(request, userId, sessionId)` validates against 9 allowed event types, resolves category from product, sanitizes session ID (max 120 chars), persists `UserBehaviorEvent`, updates `UserPreference` scores, bumps cache version.

Preference weights: `purchase` 6.0×qty, `add_to_cart` 3.0×qty, `wishlist_add` 2.5, `product_click` 1.25, `product_view`/`recently_viewed` 1.0, `category_view` 0.75, `search_query` 0.5, `wishlist_remove` -1.5. Search queries map to categories via product name/description/category-name matching (boost 0.8). Only updates preferences for logged-in users.

**`RecommendationSettings`** — `Enabled=true`, `DefaultLimit=8`, `CacheMinutes=5`, `TrendingDays=14`, `RecentBehaviorDays=45`, `MaxEventsPerUserContext=300`.

### Email & seeding

**`EmailService`** (MailKit/SMTP, StartTLS) — `SendEmailAsync`, `SendOtpEmailAsync` (purple gradient, 10-min claim), `SendPasswordResetEmailAsync` (15-min claim), `SendDeleteAccountOtpEmailAsync` (red gradient). All inline-styled HTML.

**`CatalogSeeder`** (static, 206 lines) — Idempotent seeder for a hard-coded tech catalog (10 categories, ~45 products: laptops, GPUs, components, keyboards, mice, monitors, storage). Marks everything `IsActive=true`, `IsDeleted=false`. Image paths `/images/catalog/{slug}.svg`. Prices in EGP.

**`IdentitySeeder`** (static, 86 lines) — Seeds roles `Admin`/`Manager`/`Customer` and the configured admin user (only when `AdminSeed:Email` and `AdminSeed:Password` are set). Idempotent.

---

## 9. Backend – Security Architecture

The project demonstrates deliberate, layered OWASP-Top-10 + OWASP-LLM-Top-10 hardening. The changelog (`PROJECT_SUMMARY.md`) and in-code fix tags (`#4`, `#8`, `#9`, `#10`, `#11`, `#12`, `#13`) map to specific vulnerability classes:

| Fix tag | Vulnerability | Where addressed |
|---|---|---|
| **#4** | IDOR (Insecure Direct Object Reference) | Cart/Order/Address/Notification queries all scoped by `UserId`; ownership-checked before mutate |
| **#8** | Insufficient logging | Serilog bootstrap + per-request logging + security telemetry tables |
| **#9** | Privilege escalation | UserController role allow-list; AuthController Customer-only self-registration; Manager < Admin hierarchy enforced throughout |
| **#10** | Business logic (price manipulation) | Server-side total recalculation in checkout; client price never trusted |
| **#11** | Race condition (oversold stock) | Explicit DB transaction + `Product.RowVersion` optimistic concurrency → 409 on conflict |
| **#12** | SSRF / LFI / file upload | Allow-listed extensions/MIME, max 5 MB, **magic-byte validation**, GUID filenames, `Path.GetFullPath` traversal guards |
| **#13** | DoS / brute force | Multi-tier rate limiting (global 300/min, auth 20/min, otp 3/10min, ai 15/min) + Identity lockout (5 fails → 15 min) |

**Defense-in-depth layers:**

1. **Network edge** — Nginx reverse proxy (`client_max_body_size 25m`), CORS allow-list, HSTS (preload+subdomains+1yr, non-Dev).
2. **Headers** — `UseSecurityHeaders()` middleware sets CSP, X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy (disables Payment/Camera/Mic/Geo APIs); blanks `Server`/`X-Powered-By`.
3. **Authentication** — JWT (HMAC-SHA256, 15-min TTL, 1-min skew), strict password policy, 15-min lockout after 5 fails, unique emails, optional TOTP 2FA.
4. **OTP flows** — OtpNet TOTP for registration + 2FA (`VerificationWindow(20,1)`); failed-attempt caps; `FailedAttempts` columns added to `PendingRegistration`/`PendingEmailChange`/`ApplicationUser`. (Note: profile/password-change OTPs use `Random.Shared.Next` — non-cryptographic — whereas registration/login use TOTP; minor inconsistency.)
5. **Bot defense** — Google reCAPTCHA v3 on ForgotPassword (0.4), Checkout (0.5), Stripe session (0.5), Review submit (0.4), Support submit (0.4).
6. **Anti-enumeration** — `ForgotPassword`/`SendOTP` return identical responses whether or not the email exists.
7. **Telemetry** — `FailedLoginAttempt`, `HoneypotEvent`, `BlockedIpAddress` tables feed `SecurityHealthService` (scorecard) and `SecurityInsightsService` (AI risk interpretation). `HoneypotController` serves realistic-looking fake admin/WP/phpMyAdmin pages to lure scanners.
8. **IP blocklist** — Admin-managed via `SecurityHealthController`; soft-delete semantics.
9. **AI safety** — `AiSafetyService` enforces OWASP LLM Top 10 across every AI call (PII redaction, prompt-injection detection, privileged-action refusal, output sanitization, length caps). Provider-pinning prevents endpoint redirection. Secrets never caller-supplied.
10. **Secrets** — `appsettings.json` holds structure only; real values via User Secrets (dev) or `__` env vars (Docker). `.gitignore` excludes `.env*`, `appsettings.*.secrets.json`, `secrets.json`. *Acknowledged incident:* real secrets previously existed in git history (`SECRETS_SETUP.md` mandates rotation).

---

## 10. Backend – AI & Recommendation Subsystems

### AI architecture

Two integration paths, both enforcing the same safety contract:

**Path A — Centralized `IGenerativeAiClient`** (used by 5 services):
```
Service → IAiSafetyService.SanitizeInput → Assess
   → if ShouldBlockProviderCall: local-safety response
   → else IGenerativeAiClient.GenerateJsonAsync (Gemini/OpenAI/Ollama)
   → IAiSafetyService.SanitizeOutput
   → strict JSON-schema validation
   → on ANY failure: BuildLocalFallback (deterministic)
```
Used by: `ProductContentAiService`, `ReviewSummaryService`, `SupportTicketAiService`, `AdminInsightsService`, `SecurityInsightsService`.

**Path B — Self-contained `AiShoppingAssistantService`** (customer-facing chatbot):
Makes its own direct HTTP calls with a strict `markety_assistant_plan` JSON schema (OpenAI) and full server-side action validation. Same fallback discipline (`CreateLocalPlan`) + same `IAiSafetyService` integration.

**Provider support:**
| Provider | Auth | Schema enforcement | Use case |
|---|---|---|---|
| Gemini | `x-goog-api-key` header | `responseMimeType: application/json` | Default (`gemini-2.5-flash-lite`) |
| OpenAI | Bearer token | `text.format.type = json_object` + strict `json_schema` | Optional |
| Ollama | none (local) | `format: json` | Air-gapped / cost-free; `qwen2.5:3b`; catalog capped to 12 products |

**Key safety property (verified by tests):** the system **never breaks** if the AI provider is down, returns malformed JSON, or throws — every service has a deterministic local fallback.

### Recommendation engine

**Rule-based (no AI).** Ingests behavior events (9 types) → maintains `UserPreference` category scores (weighted) → generates placement-aware sections. Real co-purchase (`FrequentlyBoughtTogether`) and buyer-similarity (`CustomersAlsoBought`) computed from actual order history. Cold-start handled by `EditorsPicks`. Explainable: each `RecommendationProduct` carries `strategy`, `score`, `explanation`.

---

## 11. Frontend Architecture

### Stack

React 19.2 + TypeScript 4.9 (strict), CRA (`react-scripts` 5.0.1), React Router 7, TanStack Query 5, Axios 1.x, React-Bootstrap 2.10 + Bootstrap 5.3, framer-motion 12, three.js 0.181 (`@react-three/fiber`/`drei`), recharts 3, swiper 12, react-hook-form 7 + yup + `@hookform/resolvers` (installed but partly unused in auth pages), react-toastify 11, sweetalert2 11, classnames, underscore. Currency hardcoded **EGP** (`en-EG`). Brand violet `#5B3DC8`, accent orange `#FF6B35`. Product domain: **electronics/tech**.

> The `README.md` still contains "Mujawharat"/jewellery text — the project was rebranded to "Markety"/electronics.

### Entry & providers

`src/index.tsx` mounts `<App/>` in `React.StrictMode`. Provider nesting (outer → inner): `QueryClientProvider` → `BrowserRouter` → `ThemeProvider` → `LanguageProvider` → `AuthProvider` → `WishlistProvider` → `App`. (WishlistProvider uses `useAuth` so must sit inside AuthProvider — it does.) A default `QueryClient` (no custom `staleTime` — lists refetch on mount). Theme applied **before first paint** (reads `localStorage['markety-theme']` synchronously). Side-effect import of `./i18n` initializes i18next.

`src/App.tsx` is trivial: `<AppRouter/>` + global `<ToastContainer/>`.

### Routing (`src/router/AppRouter.tsx`)

**Public storefront** (wrapped in `CustomerLayout`, **not** auth-guarded — anonymous browsing allowed):

| Path | Component |
|---|---|
| `/` | `HomePage` |
| `/shop` | `ShopPage` |
| `/product/:id` | `ProductDetailsPage` |
| `/cart` | `CartPage` |
| `/wishlist` | `WishlistPage` |
| `/checkout` | `CheckoutPage` |
| `/contact` | `ContactPage` |
| `/orders`, `/orders/:id` | customer order pages |
| `/profile`, `/profile/notifications` | Profile / Notifications |
| `/settings` | SettingsPage |

**Admin** (`<ProtectedRoute roles={['Admin','Manager']}>`, with sub-routes further locked to `['Admin']`): `/admin` (Dashboard), `/admin/categories`, `/admin/products`, `/admin/promo-codes`, `/admin/honeypot`, `/admin/security-health` (Admin-only); `/admin/orders`, `/admin/users`, `/admin/support` (Admin/Manager).

**Standalone auth** (no layout): `/login`, `/register`, `/forgot-password`, `/reset-password`.

Catch-all `*` → `<Navigate to="/"/>`.

`ProtectedRoute` reads `{user, loading, hasRole}` from `useAuth()`, shows `<LoadingOverlay/>` while loading, redirects to `/login` (preserving `location.state.from` for post-login return) if unauthenticated, redirects to `/` if missing required roles.

### State management (Contexts + TanStack Query)

No Redux/Zustand. Four contexts, each with a thin hook wrapper that throws if used outside its provider:

**`AuthContext`** (295 lines — largest context) — Full auth lifecycle.
- Token + serialized user under `markety.auth.token` / `markety.auth.user` (`utils/constants.ts`). "Remember me" picks `localStorage` vs `sessionStorage` (mutually exclusive).
- Client-side JWT-expiry handling: base64-decodes payload, reads `exp`, discards already-expired tokens on mount, schedules `setTimeout` auto-logout (capped at 32-bit max).
- Listens for window event `markety:auth-unauthorized` (dispatched by axios 401 interceptor) to force-logout.
- Bootstraps user via `authApi.getCurrentUser()` if a token exists but no in-memory user.
- Action surface: `login`, `googleLogin`, `verify2FA`, `register`, `logout`, `refreshCurrentUser`, `requestPasswordChange`/`confirmPasswordChange`, full email-change flow (`requestEmailChange`→`verifyOldEmail` returns `changeEmailToken`→`sendNewOtp`→`confirmEmailChange`), `updateProfile`, `toggleTwoFactor`, `resend2FA`, account-deletion, `hasRole(role)` (case-insensitive).
- `login()` does **not** persist a token if `requires2FA` — LoginPage renders the OTP step instead.

**`ThemeContext`** — `'light' | 'dark'`, key `markety-theme`, falls back to `prefers-color-scheme`. `applyTheme` sets `document.documentElement.dataset.theme` (CSS uses `[data-theme="dark"]`).

**`LanguageContext`** — `'en' | 'ar'`, backed by i18next, key `markety-language`. Sets `document.documentElement.dir`/`lang`/`document.body.dir` (RTL for AR). Subscribes to i18next `languageChanged`. Exposes `isRtl`, `setLanguage`, `toggleLanguage`.

**`WishlistContext`** — **localStorage-only** (no wishlist backend), per-user namespace `markety_wishlist`. Cross-tab sync via the `storage` event; same-tab sync via custom `'wishlist-updated'` event. Add/remove fires `recommendationApi.trackQuietly({eventType: 'wishlist_add'|'wishlist_remove'})` (fire-and-forget, never blocks UI).

### API layer (`src/api/`)

**`axiosClient.ts`** — Single Axios instance. `baseURL = process.env.REACT_APP_API_BASE_URL ?? '/api'`. `withCredentials: true`.
- **Request interceptor** attaches `Authorization: Bearer <token>` (localStorage → sessionStorage fallback) and always attaches `X-Markety-Session-Id` (recommendation session from `sessionStorage`).
- **Response interceptor** on 401 *with a token present* dispatches the `markety:auth-unauthorized` window event.

**`api/index.ts`** — barrel re-export of all 17 modules: `auth`, `cart`, `products`, `categories`, `orders`, `addresses`, `users`, `reviews`, `promoCodes`, `support`, `notifications`, `assistant`, `recommendations`, `adminInsights`, `honeypot`, `securityHealth`.

**Conventions:** PascalCase FormData keys for legacy `Auth`/`Cart`/`Category`/`Address` endpoints; camelCase JSON for newer endpoints (`profile/*`, `recommendations`, `admin/*`, `assistant`, `Notification/settings`).

| Module | Resource | Notable |
|---|---|---|
| `auth.ts` | `Auth/*`, `profile/*` | login/register/verify2FA via **FormData** PascalCase; `googleAuth` posts JSON `{credential}`; `forgotPassword`/`resetPassword` accept `recaptchaToken`; full email/password/deletion flows; `getGoogleConfig()` |
| `cart.ts` | `Cart` | `GetCart`, FormData add/update, delete by `productId` + optional `?size=` |
| `products.ts` | `Product` | `getAll`, `getCatalog` (`/Product/GetProduct2`, parses `sizes` JSON), CRUD FormData with `AdditionalImages[]`, AI `Product/ai/generate-content` |
| `orders.ts` | `Order` | `CheckOut` (FormData), `mine`, `all`, by-id, status, cancel, **Stripe** (`CreateStripeCheckoutSession`, `VerifyStripeSession/{id}`), `favorite-category` |
| `addresses.ts` | `Address` | CRUD + `set-default`; types declared inline |
| `users.ts` | `User` | paginated list, getById, `updateRoles`, `updateStatus` (lockout), delete |
| `reviews.ts` | `products/{id}/reviews` | paginated list, create, AI `summary` + `summary/refresh` |
| `promoCodes.ts` | `PromoCode` | CRUD, `toggle` (PATCH), `stats`, `validate`, `active` |
| `support.ts` | `Support` | submit (recaptcha), getAll/getMine/getById, reply, close, AI `summarize`/`suggest-reply`/`classify` |
| `notifications.ts` | `Notification` | list, `markAsRead`, `read-all`, get/update settings |
| `assistant.ts` | `assistant/chat` | single `chat({message, conversation})` |
| `recommendations.ts` | `recommendations` | `get` (placement), `track`, `trackQuietly` (fire-and-forget), dispatches `RECOMMENDATIONS_UPDATED_EVENT` |
| `adminInsights.ts` | `admin/insights`, `admin/security-insights` | LLM admin summaries + security signals |
| `honeypot.ts` | `admin/honeypot/*` | summary + paged events (trap types `fake-login`/`fake-phpmyadmin`/`fake-config`) |
| `securityHealth.ts` | `admin/security-health` (+ `/blocked-ips`) | security score + per-check status + BlockedIp CRUD |

### Layouts & modules

**`CustomerLayout`** (~660 lines) — Storefront shell: sticky header, full-width footer, `<Outlet/>`.
- Header search with live autocomplete (TanStack `useQuery` preloads full catalog, filters client-side, top 6, tracks `search_query`/`product_click`).
- Cart dropdown (gated on user), wishlist badge, notifications dropdown (unread count).
- Right controls: language toggle, theme toggle, account dropdown (Profile/Settings/Logout) or Login.
- Renders `<ChatbotWidget/>` and `<BackToBack>` globally. Footer: quick links, contact info ("10th of Ramadan, Cairo, Egypt"), non-functional newsletter form.

**`AdminLayout`** (~257 lines) — Collapsible animated sidebar (framer-motion width 96↔280), mobile drawer with backdrop, top bar with `location.pathname`, language/theme toggles, Support shortcut. Sidebar items gated on `user?.roles.includes('Admin')` (Dashboard/Orders/Users/Support always; Categories/Products/Promo Codes/Honeypot/Security-Health Admin-only). Active link uses framer-motion `layoutId="active-pill"`.

**`modules/auth/*`** —
- **LoginPage** (457 lines): dual-pane marketing + form; show/hide password; "Remember me"; handles `requires2FA` by switching to OTP form (60s resend cooldown, attempts counter surfacing a security hint). Google Sign-In via `<GoogleAuthButton>`. Hardcodes that `admin@gmail.com` redirects to `/admin`; everyone else → `location.state.from ?? '/'`.
- **RegisterPage** (694 lines): two-stage (`register`→`verify`) with local `useState`; inline password-policy checklist; SweetAlert2 confirmations/errors.
- **ForgotPasswordPage** / **ResetPasswordPage**: reCAPTCHA-gated; reads `email`+`token` from URL; renders `<AuthScene/>` three.js visual.

**`modules/customer/pages/*`** (12 pages, ~4,803 lines total) — Largest: SettingsPage (1025), HomePage (833), ProductDetailsPage (674), CheckoutPage (440), NotificationsPage (366), ProfilePage (325), ContactPage (294), ShopPage (200), CartPage (194), WishlistPage (168), OrderDetailsPage (165), OrdersPage (119).
- HomePage: tabs, categories, product cards, `<RecommendationSection placement="home"/>`. Declares global `Window.WOW/$/jQuery` for legacy template libs.
- ShopPage: URL-synced filters (`?search=`, `?category=`) via `useSearchParams`; debounced search tracking.
- CheckoutPage: payment method (CashOnDelivery/CreditCard), address selection, promo validation flow, recaptcha-gated submit, Stripe session creation/verification.
- All pages follow `useQuery`/`useMutation` + `queryClient.invalidateQueries` + `showToast`/`showConfirm` recipe.

**`modules/admin/pages/*`** (9 pages, ~3,723 lines) — Largest: ProductsPage (992), PromoCodesPage (494), CategoriesPage (453), DashboardPage (430), HoneypotAnalyticsPage (368), SupportInboxPage (289), SecurityHealthPage (262), UsersPage (233), OrdersPage (202).
- DashboardPage: recharts AreaChart/BarChart for revenue/category distribution.
- HoneypotAnalyticsPage: recharts trap-hit viz with `keepPreviousData`.
- SecurityHealthPage: `useMutation` for blocked-IP add/remove; `SecurityCheck` status badges.
- SupportInboxPage: ticket list + detail + AI summarize/classify/suggest-reply.
- PromoCodesPage: full CRUD with discount-type cards.
- **OrdersPage** (admin): comment notes the backend's `'Deliverd'` typo — filter matches it exactly.

**`components/`:**
- **`chat/ChatbotWidget.tsx`** (559 lines) — Floating toggle + slide-in panel; maintains conversation array (last 10 messages); renders rich payloads (product cards, `ComparisonTable`, order chips, confirmable `action` buttons). `executeAction()` handles `login`/`open_orders` (navigate) and `add_to_cart`/`add_to_wishlist` (sweetalert2 confirm). Invalidates `['cart']` queries after mutations. Bilingual errors. Prominent "Never share passwords/OTPs/card numbers in chat" warning.
- **`visuals/AuthScene.tsx`** — three.js scene (`@react-three/fiber`): distorted icosahedron "jewel", `MeshDistortMaterial`, `Float`, auto-rotating `OrbitControls`, HDRI environment (`/potsdamer_platz_1k.hdr`).
- **`common/GoogleAuthButton.tsx`** — Lazily loads Google Identity Services script; fetches `{enabled, clientId}` to render real button or disabled fallback. Module-level singletons ensure GIS client initialized once per clientId.
- **`common/RecommendationSection.tsx`** — react-query (3-min staleTime); listens for `RECOMMENDATIONS_UPDATED_EVENT` (250ms debounced refetch).
- **`common/ReviewSummaryCard.tsx`** — AI summary with sentiment badge; Admin/Manager can force-refresh.
- **`common/BackToTop`, `LoadingOverlay`, `PageHeader`, `ProtectedRoute`** — utility components.

### i18n (`src/i18n/`)

`index.ts`: i18next + `LanguageDetector` (localStorage → navigator, key `markety-language`) + `initReactI18next`. `supportedLngs: ['en','ar']`, `fallbackLng: 'en'`, `escapeValue: false`. `en.json`/`ar.json` mirror each other, 5 namespaces (`common`, `navbar`, `admin`, `auth`, `dashboard`).
> **Coverage gap:** only navigation/admin/auth chrome is translated. Most page copy (Login hero, Register feature lists, Product/Checkout/Profile UI, ChatbotWidget, footer) is hardcoded English (some hardcoded Arabic in chatbot welcome/prompts). AR mode is partial RTL.

### Types (`src/types/`)

Barrel `index.ts` re-exports: `auth`, `category`, `product`, `order`, `user`, `cart`, `assistant`, `recommendation`. Standalone (not in barrel): `review.ts`, `promoCode.ts`, `productAi.ts`, plus ambient `google-identity.d.ts` / `recaptcha.d.ts`. Key shapes: `Role = 'Admin'|'Manager'|'Customer'`; `Product.sizes: string[]`; `OrderStatus` union incl. `'Delivered'`/`'Completed'` (frontend uses correct spelling, backend enum has `'Deliverd'` typo); `RecommendationProduct` carries `strategy`/`score`/`explanation` (explainable AI); `AssistantChatResponse` with rich `intent`/`provider`/`products`/`comparison`/`orders`/`action`.

### Build & deploy

**`Dockerfile`** (multi-stage): Stage 1 `node:20-alpine` runs `npm ci --legacy-peer-deps` (React 19 peer-dep clash with react-scripts) + `npm run build`; ARGs `REACT_APP_API_BASE_URL` (default `/api`) and `REACT_APP_RECAPTCHA_SITE_KEY`. Stage 2 `nginx:1.27-alpine` serves `/app/build`. (CRA bakes env vars at build time.)

**`nginx.conf`**: `try_files $uri $uri/ /index.html` (SPA fallback). `client_max_body_size 25m`. Reverse-proxies `/api/`, `/swagger/`, `/images/` to `http://backend:8080/...`. This is why `axiosClient` can default `baseURL` to `/api` in production — same-origin via nginx.

**`tsconfig.json`**: `strict: true`, `target: es5`, `jsx: react-jsx`, `resolveJsonModule` (for i18n JSON imports), excludes `public/template` (vendored Electro Bootstrap template assets).

**Env files:** `.env.example` (template), `.env` (committed — `REACT_APP_API_BASE_URL` + a **real reCAPTCHA site key** — site keys are public, but committing one in `.env` is unusual), `.env.production` (points at `localhost:5064` — looks like a leftover, not a real prod host), `.env.development` (empty).

---

## 12. DevOps, Deployment & Configuration

### Docker Compose (`docker-compose.yml`)

Four services on the auto-created default bridge network:

| Service | Image / Build | Ports | Notes |
|---|---|---|---|
| `sqlserver` | `mcr.microsoft.com/mssql/server:2022-latest` | `${SQLSERVER_HOST_PORT:-14333}:1433` | `ACCEPT_EULA=Y`, `MSSQL_PID=Developer`, SA pw from env (fallback `Markety_Docker_Dev_123!`). Volume `sqlserver-data`. Healthcheck tries `sqlcmd18` then legacy `sqlcmd` with `-C` (15s interval, 30 retries, 90s start_period). |
| `backend` | `./BackEnd/Dockerfile` (target `runtime`) | `${BACKEND_HOST_PORT:-5000}:8080` | `depends_on: sqlserver (service_healthy)`. ~25 env vars (all with `:-defaults`) override config sections via `__` notation. `HttpsRedirection__Enabled: "false"`. Volumes: `backend-product-images`, `backend-logs`, `backend-data-protection` (persists DataProtection keys so reset/email tokens survive recreation). |
| `db-migrate` | `./BackEnd/Dockerfile` (target `migrate`) | — | `profiles: [migrate]` — **does not run on normal `up`**. Installs `dotnet-ef`, runs `ef database update`. Depends on healthy SQL Server. |
| `frontend` | `./markety-frontend/Dockerfile` | `${FRONTEND_HOST_PORT:-8080}:80` | `depends_on: backend` (soft). Passes the two build ARGs. |

**Named volumes**: `sqlserver-data`, `backend-product-images`, `backend-logs`, `backend-data-protection`.

### Backend Dockerfile (multi-stage, 5 targets)

1. `restore` (`sdk:8.0`) — copies `*.csproj` first for layer caching, `dotnet restore`.
2. `source` — copies full source.
3. `publish` — `dotnet publish -c Release -o /app/publish --no-restore /p:UseAppHost=false` (framework-dependent, smaller image).
4. `migrate` — separate target for the `db-migrate` profile: installs `dotnet-ef` globally, `ENTRYPOINT ["dotnet", "ef", "database", "update", "--project", "BackEnd/BackEnd.csproj"]`.
5. `runtime` (`aspnet:8.0`) — `ASPNETCORE_URLS=http://+:8080`, `EXPOSE 8080`, creates `/app/wwwroot/images/products` and `/app/logs`, copies publish output, `dotnet BackEnd.dll`.

### Frontend Dockerfile

Stage 1 `node:20-alpine` (`npm ci --legacy-peer-deps` + `npm run build`); Stage 2 `nginx:1.27-alpine` (copies `nginx.conf` + built static files). Pure static host — no Node runtime shipped.

### Nginx config

Listens `:80`, `client_max_body_size 25m`. Reverse-proxy rules (all set `Host`/`X-Real-IP`/`X-Forwarded-For`/`X-Forwarded-Proto`/HTTP/1.1): `/api/` → `/api/`; `/swagger` (exact) → 302 to `/swagger/index.html`; `/swagger/` → `/swagger/`; `/images/` → `/images/`. SPA fallback `location /` → `try_files $uri $uri/ /index.html`.

### Configuration sources

- **`appsettings.json`** — structure only, all secrets blank.
- **`appsettings.Development.json`** — Logging, AllowedOrigins (localhost only), Stripe, Recaptcha (all blank).
- **`Properties/launchSettings.json`** — `http` profile: `applicationUrl: http://localhost:5064`, Dev env. `https` profile: `https://localhost:7179;http://localhost:5064`. IIS Express profile. *(Note: local `dotnet run` uses port 5064, Docker backend uses 5000 host → 8080 container.)*
- **`BackEnd/BackEnd.http`** — leftover default `GET /weatherforecast/` placeholder.
- **`.env.docker.example`** — template documenting every Compose key with placeholders.
- **Root `.env`** — gitignored, holds all Compose env values (keys listed in DevOps analysis; values not reproduced here).
- **Root `package.json`** — *identical* to `markety-frontend/package.json` (not a workspace/monorepo root — appears to be a duplicate).

### Secrets management strategy (layered)

1. `appsettings.json` → structure only (committed).
2. Local dev → **.NET User Secrets** (`UserSecretsId` in csproj).
3. Docker/prod → **environment variables** with `__` notation, sourced from `.env` (gitignored).
4. `.gitignore` + `.dockerignore` exclude `.env*`, `appsettings.*.secrets.json`, `secrets.json`, `publish/`.
5. **Acknowledged incident** (`SECRETS_SETUP.md`): `appsettings.json` previously contained real secrets in git history → **must be rotated**.

### Documentation files

| File | Purpose |
|---|---|
| `AI_FEATURES.md` | AI architecture: provider abstraction, endpoints+auth+rate-limits, prompt-injection defenses, privacy boundaries, deterministic-fallback guarantee, demo script, test checklist. |
| `DOCKER.md` | Ops runbook: copy `.env.docker.example`→`.env`, set secrets, `docker compose up --build`; migration profile; env-driven admin seed; npm `--legacy-peer-deps` rationale; "Load Balancing Later" checklist. |
| `SECRETS_SETUP.md` | Secrets strategy + **rotation warning** (history exposure). |
| `PROJECT_SUMMARY.md` | Changelog of the security+UX overhaul: nav refactor, dark mode, Google OAuth, honeypot endpoints, security dashboard, failed-login tracking, AI safety hardening. Flags the `localhost:3000` reset-link bug. |
| `PROJECT_DOCUMENTATION_AR.md` | Arabic project documentation (32 KB). |
| `request.json` | 7-line sample reCAPTCHA Enterprise assessment body (manual testing). |

### Build artifacts (transient, ideally gitignored)

UTF-16 console captures committed to repo root — **not source**:
- `build_output.txt` (~27 KB) — interrupted `dotnet build` (file-lock warnings).
- `dbupdate_output.txt` (~140 B) — failed `dotnet ef database update`.
- `dbupdate_diag.txt` (~31 KB) — verbose EF design-time build diagnostic.
- `backend-hotfix.out.log` (~29 KB) — live Serilog/ASP.NET runtime log.
- `backend-hotfix.err.log` (0 B) — empty stderr capture.

These represent the verification session described in `PROJECT_SUMMARY.md`. They leak local filesystem paths and should be added to `.gitignore`.

---

## 13. Testing

**Project**: `BackEnd.Tests/` — xUnit 2.9.2 + `xunit.runner.visualstudio` 2.8.2 + `Microsoft.NET.Test.Sdk` 17.12.0. Tooling: `coverlet.collector` 6.0.2 (coverage), `Microsoft.AspNetCore.Mvc.Testing` 8.0 (integration `WebApplicationFactory<Program>`), `Microsoft.EntityFrameworkCore.InMemory` 8.0 (fake DB). Targets `net8.0`, references `../BackEnd/BackEnd.csproj`.

### Test files (6 — AI-feature focused)

| File | What it tests |
|---|---|
| `AiEndpointAuthorizationTests.cs` | Integration tests with custom `TestApplicationFactory` (in-memory DB + `TestAuthHandler` authenticating via `X-Test-Role` header). Verifies AI endpoints return 401 anon, 403 for Customer, allow Admin/Manager (Support) and Admin-only (AdminInsights). |
| `AiServiceTests.cs` | Unit tests for SupportTicketAiService/AdminInsightsService/SecurityInsightsService using `FakeAiClient` (canned JSON) + `ThrowingAiClient`. Confirms valid-JSON path + **deterministic local fallback** on malformed JSON or provider throws (provider=`local`). |
| `AiShoppingAssistantServiceTests.cs` | Customer chatbot. **Enforces that Ollama provider never makes a network call** (`ThrowingHandler` fails the test if any HTTP attempted — slow local model). Verifies Gemini-without-key falls back locally, greetings → `general` intent, anonymous order-tracking → `login` action, empty catalog never invents products. |
| `GenerativeAiClientTests.cs` | Low-level provider client. Verifies Ollama payload (`num_gpu=0`, `format=json`, `stream=false`), endpoint-path normalization, `IsAvailable` logic (Ollama available without key), OpenAI no-retry on `insufficient_quota`, retries transient 503 up to `MaxOpenAiAttempts=3`, timeout clamping per provider (Ollama ceiling 300s, Gemini/OpenAI 60s, 5s floor). |
| `ProductContentAiServiceTests.cs` | Admin product-content gen. Verifies valid AI JSON → description/SEO/highlights/specs/tags with normalization (lowercase, `#` stripped); malformed → local fallback (uses only admin-supplied specs); empty description triggers fallback. |
| `ReviewSummaryServiceTests.cs` | Public review summary. Verifies "unavailable" when <3 reviews; AI path when ≥3; local fallback on malformed JSON (rating-based stats only — never fabricates review text); null-result fallback; **MemoryCache caching** (no re-call on same review count); `RefreshSummaryAsync` bypasses cache. |

### Coverage summary

**Strong on:** AI features, the deterministic-fallback contract, provider-specific client behavior, role-based access control for AI endpoints, caching.

**Missing:** Non-AI controllers (Cart, Order, Product, Auth, Payment), security headers middleware, honeypot/failed-login services, AutoMapper mappings, recommendation engine, promo-code validation logic, Stripe webhook handling. There is **no automated frontend testing** beyond the CRA default `App.test.tsx` placeholder.

---

## 14. Cross-Cutting Concerns & Patterns

### Consistent patterns

- **BaseEntity audit/soft-delete** — Most domain entities share `Guid Id`, `CreatedAt`/`By`, `UpdatedAt`/`By`, `IsDeleted`/`DeletedAt`/`By`, `IsActive`.
- **Decimal precision** — Financial fields uniformly `decimal(18,2)`; preference scores `decimal(18,4)`.
- **AutoMapper profile** — Centralized in `Helper/MappingProfile.cs`.
- **DTOs grouped by feature** — `DTO/Cart/`, `DTO/Order/`, `DTO/Product/`, etc. Some DTOs declared inline in controllers (e.g., `AddressDto`, `UpdateNotificationSettingsDto`, `ValidatePromoCodeRequest`).
- **AI safety template** — Every AI service: `[ActivatorUtilitiesConstructor]` with `IAiSafetyService` + parameterless fallback that news up `AiSafetyService`; try/catch around provider calls; deterministic `BuildLocalFallback`; strict JSON-schema validation with length/count caps.
- **Anti-enumeration** — `ForgotPassword`/`SendOTP` return identical responses regardless of email existence.
- **Ownership-scoped queries** — Cart/Order/Address/Notification mutations filter by `UserId`/cart ownership before acting (IDOR fix #4).
- **reCAPTCHA on public writes** — ForgotPassword, Checkout, Stripe session, Review submit, Support submit.
- **Audit logging via Serilog** — Bootstrap logger + per-request logging + security telemetry tables.
- **Frontend server-state** — TanStack Query throughout (`useQuery`/`useMutation` + `queryClient.invalidateQueries` after writes).
- **Frontend JWT handling** — Client-side `exp` decode → auto-logout; 401 interceptor → window event → context wipe.

### Notable inconsistencies

- DbSet naming (lowercase vs PascalCase).
- `OrderStatus.Deliverd` typo (baked into enum + persisted data; admin frontend matches the typo).
- `Order.PaymentMethod` is a `string`, not the `PaymentMethod` enum.
- `Order` has two user FKs (`UserId` + `ApplicationUserId` from a migration).
- `ReviewSummary.cs` is a dead stub.
- `PromoCode.ApplicableCategoryId`/`ApplicableProductId` have no enforced FK.
- `SupportTicket`/`UserAddress` don't extend `BaseEntity`; `SupportTicket.UserId` has no FK/navigation.
- Registration/login use TOTP (OtpNet); profile/password-change OTPs use `Random.Shared` (non-cryptographic).
- Frontend `react-hook-form` + `yup` installed but auth pages use manual `useState`.

---

## 15. Strengths

1. **Mature security posture** — Layered defense addressing OWASP Top 10 (IDOR, race conditions, mass-assignment, privilege escalation, SSRF/LFI, brute force) *and* OWASP LLM Top 10 (prompt injection, sensitive-info disclosure, privileged-account-action refusal). In-code fix tags show deliberate, traceable hardening.
2. **Robust AI safety contract** — `AiSafetyService` enforces PII redaction + injection detection + privileged-action refusal across every AI surface; strict JSON schemas; provider-pinning; **deterministic fallback guarantee** (the system never breaks if the provider is down — verified by tests).
3. **Provider flexibility** — Gemini/OpenAI/Ollama support with centralized key resolution (settings → env vars), timeout clamping, retry semantics. Allows air-gapped/local operation via Ollama.
4. **Real recommendation engine** — Not AI-guessed; uses actual order co-occurrence, buyer similarity, and weighted behavior scoring. Explainable (`strategy`/`score`/`explanation` per product).
5. **Operational Docker setup** — Multi-stage builds, healthcheck-gated startup, opt-in migration profile, persisted volumes (especially `backend-data-protection` so reset/email tokens survive container recreation).
6. **Bilingual + RTL** — EN/AR with proper RTL switching (though coverage is partial).
7. **Strong test coverage for the AI surface** — Including the rare "Ollama must never make a network call" enforcement test.
8. **Defense-in-depth telemetry** — Honeypot + failed-login + IP-blocklist feed both a scorecard and AI-explained risk signals; admin can manage blocks.
9. **Sensible secrets strategy** — User Secrets for dev, env vars for prod, `.gitignore`/`.dockerignore` properly exclude secret files (with an honest rotation warning for past exposure).
10. **Idempotent seeders** — `CatalogSeeder` and `IdentitySeeder` are safe to re-run.

---

## 16. Weaknesses, Risks & Technical Debt

### Security risks

1. **`AuthController.Login` hard-codes a 2FA bypass for `admin@gmail.com`** — A privileged-account vulnerability. An attacker who knows the password for that account gets in without the second factor. Should be removed; if a recovery path is needed, use a properly audited break-glass procedure.
2. **`AuthController.ForgotPassword` hardcodes `http://localhost:3000/reset-password`** — Reset links will be broken (and misleading) in any non-local deployment. Should read from `Stripe:FrontendBaseUrl` or a dedicated config key.
3. **`AiAssistantController` has no `[Authorize]`** — Anonymous users can hit the AI chat (rate-limited only). This both widens the attack surface and exposes the AI cost to anonymous abuse. Consider `[Authorize]` plus the existing `"ai"` limiter.
4. **Profile/password-change OTPs use `Random.Shared.Next`** — Non-cryptographic RNG for security codes. (Registration/login correctly use OtpNet TOTP.) Replace with `RandomNumberGenerator`.
5. **`RecommendationController` has no `[Authorize]` and trusts a client-supplied `X-Markety-Session-Id`** — A malicious client can poison another user's behavior stream if session IDs can be guessed/forged (mitigated by tracking only affecting logged-in users' preferences, but event tables are still writable).
6. **Past secret exposure in git history** — `SECRETS_SETUP.md` flags that `appsettings.json` previously contained real Gmail/Stripe/JWT/reCAPTCHA secrets. Rotation status should be verified.
7. **Committed reCAPTCHA site key in frontend `.env`** — Site keys are public, but committing them in `.env` (vs `.env.example`) is unusual and suggests possible process confusion around what counts as secret.

### Correctness / data-model issues

8. **`OrderStatus.Deliverd` typo** — Baked into the enum and any persisted data; frontend admin filter matches the typo. Renaming requires a migration + data fix.
9. **`Order` has two user FKs** (`UserId` configured + `ApplicationUserId` from migration) — Redundant and confusing; should be reconciled.
10. **`ReviewSummary.cs` is a dead stub** — Explicitly marked for deletion but still present.
11. **`PromoCode.ApplicableCategoryId`/`ApplicableProductId` have no enforced FK** — Orphan references possible if category/product is deleted.
12. **`SupportTicket` doesn't extend `BaseEntity`** and its `UserId` has no FK/navigation — inconsistent with the rest of the model and prevents cascade/identity behaviors.

### Frontend issues

13. **Partial i18n coverage** — Only navbar/admin/auth/dashboard strings translated; most page copy is English-only (with some hardcoded Arabic in the chatbot). AR mode is incomplete.
14. **Single-bundle CRA build** — No `React.lazy`/`Suspense` code-splitting; the entire app loads in one bundle (incl. three.js, recharts, swiper). Bundle size will be large.
15. **`README.md` still describes "Mujawharat"/jewellery on port 5001** — Stale; actual app is "Markety"/electronics on 5064.
16. **`.env.production` points at `localhost:5064`** — Looks like a leftover; production builds should use a relative `/api` or the real host.
17. **Vendored legacy template** — `public/template/` (jQuery/wow/owl-carousel/animate.css) is loaded alongside the modern React-Bootstrap/framer-motion stack — large asset footprint, partially redundant.

### Testing gaps

18. **No tests for core commerce paths** — Cart, Order (incl. the transactional checkout and stock concurrency fix #11), Product (incl. file-upload hardening #12), Auth (incl. 2FA/OTP), Payment/Stripe, security headers middleware, honeypot/failed-login services, AutoMapper mappings, recommendation engine, promo-code validation.
19. **No frontend automated tests** — Only the CRA default `App.test.tsx` placeholder.

### DevOps gaps

20. **No CI/CD** — No GitHub Actions / Azure Pipelines / GitLab CI. All builds and deploys are manual.
21. **No IaC** — Docker-only; no Terraform/ARM/Bicep.
22. **Committed build artifacts** — `build_output.txt`, `dbupdate_*.txt`, `backend-hotfix.*.log` leak local filesystem paths; should be gitignored.
23. **Root `package.json` duplicates the frontend manifest** — Not a workspace root; confusing.

### Minor

24. DbSet naming inconsistency (lowercase vs PascalCase).
25. `Order.PaymentMethod` is a `string`, not the `PaymentMethod` enum (loose typing).
26. `react-hook-form` + `yup` installed but auth pages use manual `useState`.
27. Default `QueryClient` has no `staleTime` → most lists refetch on mount.

---

## 17. File-by-File Reference Index

### Backend

| Path | Purpose |
|---|---|
| `BackEnd/Program.cs` | Composition root: Serilog bootstrap, JWT validation, DI registration, Identity options, rate limiting, HSTS, Stripe, middleware pipeline, seeders |
| `BackEnd/BackEnd.csproj` | `net8.0`, package refs, UserSecretsId |
| `BackEnd/appsettings.json` / `.Development.json` | Configuration sections (structure only) |
| `BackEnd/Properties/launchSettings.json` | Dev profiles (http :5064, https :7179, IIS Express) |
| `BackEnd/Dockerfile` | 5-target multi-stage build (restore/source/publish/migrate/runtime) |
| `BackEnd/Helper/SecurityHeaderPolicy.cs` | OWASP header constants + strict CSP |
| `BackEnd/Helper/SecurityHeadersMiddlewareExtensions.cs` | `UseSecurityHeaders()` middleware |
| `BackEnd/Helper/MappingProfile.cs` | AutoMapper profile |
| `BackEnd/Models/ApplicationDbContext.cs` | 20 DbSets + OnModelCreating |
| `BackEnd/Models/ApplicationUser.cs` | IdentityUser + custom props + nav |
| `BackEnd/Models/BaseEntity.cs` | Audit/soft-delete base |
| `BackEnd/Models/{Category,Product,Cart,CartItem,Order,OrderItem,OrderStatus,Payment,PaymentMethod,Review,ReviewSummary,PromoCode,SupportTicket,Notification,UserAddress,UserBehaviorEvent,UserPreference,PendingRegistration,PendingEmailChange,HoneypotEvent,BlockedIpAddress,FailedLoginAttempt}.cs` | Entities |
| `BackEnd/Models/{AiAssistantSettings,EmailSettings,RecaptchaSettings}.cs` | Config POCOs |
| `BackEnd/Migrations/*` | 25 migrations + ModelSnapshot |
| `BackEnd/Controllers/*.cs` | 20 controllers (see §7) |
| `BackEnd/DTO/**/*.cs` | ~30 DTO files grouped by feature |
| `BackEnd/Services/*.cs` | AI, security, email, recommendation services (see §8) |
| `BackEnd/Services/Recommendations/*.cs` | Recommendation engine |
| `BackEnd/Diagrams/*.png` | UML/ERD/Use-Case/Sequence diagrams |
| `BackEnd/BackEnd.http` | Leftover sample HTTP request |
| `BackEnd/README_AI_ASSISTANT.md` | AI assistant docs |

### Tests

| Path | Purpose |
|---|---|
| `BackEnd.Tests/BackEnd.Tests.csproj` | xUnit + Mvc.Testing + EF InMemory |
| `BackEnd.Tests/AiEndpointAuthorizationTests.cs` | AI endpoint RBAC integration tests |
| `BackEnd.Tests/AiServiceTests.cs` | AI service fallback contract |
| `BackEnd.Tests/AiShoppingAssistantServiceTests.cs` | Chatbot (incl. Ollama no-network enforcement) |
| `BackEnd.Tests/GenerativeAiClientTests.cs` | Provider client (retries, payloads, timeouts) |
| `BackEnd.Tests/ProductContentAiServiceTests.cs` | Product-content gen + fallback |
| `BackEnd.Tests/ReviewSummaryServiceTests.cs` | Review summary + caching + fallback |

### Frontend

| Path | Purpose |
|---|---|
| `markety-frontend/src/index.tsx` | Entry + provider nesting |
| `markety-frontend/src/App.tsx` | `<AppRouter/>` + ToastContainer |
| `markety-frontend/src/router/AppRouter.tsx` | Full route table |
| `markety-frontend/src/components/common/ProtectedRoute.tsx` | Auth/role guard |
| `markety-frontend/src/components/common/{BackToTop,LoadingOverlay,PageHeader,RecommendationSection,ReviewSummaryCard,GoogleAuthButton}.tsx` | Shared components |
| `markety-frontend/src/components/chat/ChatbotWidget.tsx` | Markety AI chatbot UI |
| `markety-frontend/src/components/visuals/AuthScene.tsx` | three.js hero visual |
| `markety-frontend/src/contexts/{Auth,Theme,Language,Wishlist}Context.tsx` | Global client state |
| `markety-frontend/src/hooks/{useAuth,useTheme,useLanguage,useWishlist}.ts` | Context wrappers |
| `markety-frontend/src/api/*.ts` | 17 Axios modules + `axiosClient.ts` + `index.ts` |
| `markety-frontend/src/layouts/{Customer,Admin}Layout.tsx` | App shells |
| `markety-frontend/src/modules/auth/*` | Login/Register/Forgot/Reset |
| `markety-frontend/src/modules/customer/pages/*` | 12 storefront pages |
| `markety-frontend/src/modules/customer/components/*` | 6 product-card variants + HomeHero + Highlights |
| `markety-frontend/src/modules/admin/pages/*` | 9 admin pages |
| `markety-frontend/src/i18n/{index.ts,en.json,ar.json}` | i18n setup + translations |
| `markety-frontend/src/types/*.ts` | TS interfaces + ambient decls |
| `markety-frontend/src/utils/*.ts` | constants, currency, date, media, recaptcha, recommendationSession, toast, wishlist |
| `markety-frontend/Dockerfile` / `nginx.conf` / `.env*` / `tsconfig.json` | Build/deploy config |

### Root

| Path | Purpose |
|---|---|
| `docker-compose.yml` | 4-service stack |
| `.dockerignore` / `.gitignore` | Ignore rules |
| `.env` / `.env.docker.example` | Compose env (active / template) |
| `AI_FEATURES.md`, `DOCKER.md`, `SECRETS_SETUP.md`, `PROJECT_SUMMARY.md`, `PROJECT_DOCUMENTATION_AR.md` | Documentation |
| `package.json` | Duplicate of frontend manifest |
| `request.json` | Sample reCAPTCHA assessment body |
| `*.txt` / `*.log` | Transient build/migration/run captures |
| `Marketylogo.jpeg` | Brand logo |

---

*End of analysis. This document is descriptive; no source files were modified.*
