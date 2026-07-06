# Design Document — Markety E-Commerce Production Upgrade

## Overview

This document describes the technical design for upgrading the Markety e-commerce application from a functional prototype to a production-ready platform. The upgrade addresses 33 requirements across three priority tiers: must-have bug-fixes and critical missing features, quality improvements, and nice-to-have polish.

The existing technology stack is preserved:

- **Backend**: .NET 8 ASP.NET Core, EF Core 8, SQL Server, ASP.NET Identity + JWT
- **Frontend**: React 19 + TypeScript 5.x, TanStack Query 5, React-Bootstrap 5, i18next
- **Testing (backend)**: xUnit + FsCheck (F# property-based testing library for .NET) or CsCheck
- **Testing (frontend)**: Jest + fast-check (JavaScript PBT library)

The changes fall into three categories:
1. **Backend data model and API changes** — new tables, updated DTOs, new/fixed endpoints
2. **Frontend architecture changes** — new shared components, corrected query keys, updated routing
3. **Cross-cutting concerns** — i18n coverage, SEO, mobile layout, TypeScript upgrade

---

## Architecture

### System Architecture Overview

```mermaid
graph TD
    subgraph Browser
        FE["React 19 SPA"]
        TQ["TanStack Query 5 Cache"]
        i18n["i18next"]
        FE --> TQ
        FE --> i18n
    end

    subgraph API["ASP.NET Core 8 API"]
        Auth["AuthController\n(JWT + RefreshToken)"]
        Prod["ProductController\n(paginated, DTO-only)"]
        Ord["OrderController\n(shipping address)"]
        Wish["WishlistController (NEW)"]
        Rec["RecommendationController"]
        Admin["AdminInsightsController\n(low-stock, bestsellers, sales)"]
        UserCtrl["UserController\n(paginated)"]
    end

    subgraph DB["SQL Server"]
        Products["products"]
        Orders["orders"]
        WL["WishlistItems (NEW)"]
        RT["RefreshTokens (NEW)"]
        UBE["UserBehaviorEvents"]
    end

    FE -- "HTTP/REST\nBearer JWT" --> API
    FE -- "POST /api/auth/refresh\nHttpOnly Cookie" --> Auth
    API --> DB
```

### JWT Authentication Flow (Post-Upgrade)

```mermaid
sequenceDiagram
    participant C as Client
    participant API as AuthController
    participant DB as RefreshTokens table

    C->>API: POST /api/auth/login
    API-->>C: { accessToken: "...", expires } + Set-Cookie: markety_refresh (HttpOnly)
    API->>DB: Store hashed RefreshToken

    Note over C: 15 min later — AccessToken expires

    C->>API: POST /api/auth/refresh (cookie auto-sent)
    API->>DB: Validate RefreshToken
    API->>DB: Revoke old token, store new token
    API-->>C: { accessToken: "..." } + Set-Cookie: markety_refresh (new)

    Note over C: Axios interceptor retries original request with new token
```

### Server-Side Pagination Flow

```mermaid
sequenceDiagram
    participant S as ShopPage (React)
    participant Q as TanStack Query
    participant API as ProductController

    S->>Q: useQuery(['products', params])
    Q->>API: GET /api/product?page=1&pageSize=20&search=ring&sortBy=price&sortDir=asc
    API-->>Q: PaginatedResult<GetProductDto>
    Q-->>S: { items, totalCount, page, pageSize, totalPages }
    S->>S: Update URL query string
```

---

## Components and Interfaces

### Backend Components

#### 1. RefreshToken Entity and AuthController Extensions

New entity `RefreshToken` stored in the `RefreshTokens` table.

New endpoints on `AuthController`:
- `POST /api/auth/refresh` — validates cookie, rotates token, returns new access token
- `POST /api/auth/logout` — revokes all tokens for the user, clears cookie

Modified endpoints:
- `POST /api/auth/login` — also issues a RefreshToken and sets HttpOnly cookie
- `POST /api/auth/verify2fa` — also issues a RefreshToken
- `POST /api/auth/google` — also issues a RefreshToken

Helper method extracted: `IssueRefreshTokenAsync(ApplicationUser user)` — generates, persists, and sets the HttpOnly cookie.

#### 2. ProductController (Rewritten GET endpoint)

`GET /api/product` changes:
- Accepts `ProductQueryParams` (page, pageSize, search, categoryId, minPrice, maxPrice, sortBy, sortDir)
- Returns `PaginatedResult<GetProductDto>` instead of raw entities
- All soft-deleted products excluded
- `GetProduct2` endpoint removed

Query pipeline (all applied cumulatively):
```
base query
  → where IsDeleted == false
  → where Name/Description contains search (if provided)
  → where CategoryId == categoryId (if provided)
  → where Price >= minPrice (if provided)
  → where Price <= maxPrice (if provided)
  → order by (sortBy + sortDir)
  → count for totalCount
  → skip/take for pagination
```

#### 3. WishlistController (NEW)

Routes under `/api/wishlist`:
- `GET /api/wishlist` → `IEnumerable<GetProductDto>`
- `POST /api/wishlist/{productId}` → 200 (idempotent add)
- `DELETE /api/wishlist/{productId}` → 204 or 404

All endpoints require `[Authorize]`.

#### 4. AdminInsightsController Extensions

New endpoints:
- `GET /api/admin/insights/low-stock?threshold={n}` — returns products with Stock ≤ threshold
- `GET /api/admin/insights/bestsellers?top={n}` — returns top N products by delivered order quantity
- `GET /api/admin/insights/sales-report?from={date}&to={date}` — returns aggregated sales data

#### 5. Order and User Pagination

`GET /api/order/admin` — extended with `page`, `pageSize`, `status`, `search` query params, returns `PaginatedResult<OrderSummaryDto>`.

`GET /api/user` — extended with `page`, `pageSize`, `search` query params, returns `PaginatedResult<UserSummaryDto>`.

### Frontend Components

#### New Shared Components

| Component | Location | Description |
|---|---|---|
| `SkeletonLoader` | `components/common/SkeletonLoader.tsx` | Parameterized by `count` and `variant: 'card' \| 'row' \| 'table-row'` |
| `EmptyState` | `components/common/EmptyState.tsx` | Icon + heading + message + optional CTA button |
| `OrderTimeline` | `components/common/OrderTimeline.tsx` | Visual status progression, LTR/RTL aware |
| `SEOHead` | `components/common/SEOHead.tsx` | Sets `document.title` + meta description |
| `BreadcrumbNav` | `components/common/BreadcrumbNav.tsx` | Schema.org BreadcrumbList, i18n labels |
| `UnifiedProductCard` | `components/common/UnifiedProductCard.tsx` | Replaces 4 legacy card components |
| `RecentlyViewedSection` | `components/common/RecentlyViewedSection.tsx` | Calls `/api/recommendation/recently-viewed` |
| `ProductDescriptionEditor` | `components/admin/ProductDescriptionEditor.tsx` | Key-value pairs serialized to JSON |
| `NotFoundPage` | `modules/customer/pages/NotFoundPage.tsx` | 404 page replacing Navigate redirect |

#### Modified Pages

| Page | Changes |
|---|---|
| `ShopPage` | Replace client-side filtering with server-side `ProductQueryParams`, add price range filter UI, sort dropdown, BreadcrumbNav, sync URL query string |
| `CustomerLayout` | Add axios refresh interceptor, use `['cart']` query key |
| `CartPage` | Change query key to `['cart']`, add RecentlyViewedSection, add EmptyState |
| `WishlistPage` | Call WishlistController API, add EmptyState |
| `OrderDetailsPage` | Add OrderTimeline, display shipping address, lazy-load images |
| `CheckoutPage` | Add shipping address fields, phone/postal validation, address selector |
| `AdminLayout` | Add hamburger menu, collapsible sidebar |
| `AppRouter` | Replace `<Navigate to="/" />` with `<NotFoundPage />` |

#### Axios Interceptor Update (Req 1)

The response interceptor in `axiosClient.ts` is updated to silently refresh on 401 before dispatching the unauthorized event:

```typescript
// Pseudocode — actual implementation in axiosClient.ts
let isRefreshing = false;
let failedQueue: Array<{resolve: (token: string) => void, reject: (err: any) => void}> = [];

axiosClient.interceptors.response.use(
  response => response,
  async error => {
    const originalRequest = error.config;
    if (error.response?.status === 401 && !originalRequest._retry) {
      if (isRefreshing) {
        // Queue concurrent requests
        return new Promise((resolve, reject) => { failedQueue.push({resolve, reject}); });
      }
      originalRequest._retry = true;
      isRefreshing = true;
      try {
        const { data } = await axios.post('/api/auth/refresh', {}, { withCredentials: true });
        const newToken = data.accessToken;
        localStorage.setItem(AUTH_TOKEN_KEY, newToken);
        processQueue(null, newToken);
        originalRequest.headers.Authorization = `Bearer ${newToken}`;
        return axiosClient(originalRequest);
      } catch (refreshError) {
        processQueue(refreshError, null);
        window.dispatchEvent(new Event(AUTH_UNAUTHORIZED_EVENT));
        return Promise.reject(refreshError);
      } finally {
        isRefreshing = false;
      }
    }
    return Promise.reject(error);
  }
);
```

#### WishlistContext Update (Req 16)

```typescript
// When authenticated: call API endpoints
// When guest: use existing localStorage logic
// On login: merge localStorage wishlist into server wishlist
const mergeLocalWishlistOnLogin = async (userId: string) => {
  const localIds = getLocalWishlist(); // existing util
  for (const productId of localIds) {
    await addToWishlistApi(productId); // idempotent POST
  }
  clearLocalWishlist();
};
```

---

## Data Models

### New Table: `RefreshTokens`

```csharp
public class RefreshToken
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string UserId { get; set; }
    public ApplicationUser User { get; set; }

    /// <summary>Cryptographically random 256-bit token stored as hex or base64.</summary>
    public string TokenHash { get; set; }  // SHA-256 hash of the raw token

    public DateTime IssuedAt { get; set; }
    public DateTime ExpiresAt { get; set; }
    public bool IsRevoked { get; set; } = false;
    public DateTime? RevokedAt { get; set; }

    // For token family tracking (detect replay attacks)
    public Guid? ReplacedByTokenId { get; set; }
}
```

Index: `[Index(nameof(TokenHash))]` for fast lookup.
Index: `[Index(nameof(UserId), nameof(IsRevoked))]` for bulk-revoke on logout.

### Updated Model: `Product`

Added fields:

```csharp
public decimal? OriginalPrice { get; set; }  // decimal(18,2)
public decimal? SalePrice { get; set; }       // decimal(18,2)
```

Validation enforced at the service/controller level: when `SalePrice` is set, `SalePrice < OriginalPrice` and both > 0.

Note: The existing `Price` field is retained as the primary selling price (used in cart calculations, order totals). `OriginalPrice` is the "was" price for display. `SalePrice` is an optional override that replaces `Price` in display when set.

### Updated Model: `Order`

Added shipping address fields:

```csharp
[Required]
[MaxLength(200)]
public string ShippingStreet { get; set; }

[Required]
[MaxLength(100)]
public string ShippingCity { get; set; }

[MaxLength(100)]
public string? ShippingState { get; set; }

[Required]
[MaxLength(100)]
public string ShippingCountry { get; set; }

[MaxLength(20)]
public string? ShippingZipCode { get; set; }

[Required]
[MaxLength(30)]
public string ShippingPhone { get; set; }
```

### New Table: `WishlistItems`

```csharp
public class WishlistItem
{
    public Guid Id { get; set; } = Guid.NewGuid();

    [Required]
    public string UserId { get; set; }
    public ApplicationUser User { get; set; }

    public Guid ProductId { get; set; }
    public Product Product { get; set; }

    public DateTime AddedAt { get; set; } = DateTime.UtcNow;
}
```

Composite unique index: `[Index(nameof(UserId), nameof(ProductId), IsUnique = true)]`

### Updated DTO: `GetProductDto`

```csharp
public class GetProductDto
{
    public Guid Id { get; set; }
    public string Name { get; set; }
    public string Description { get; set; }
    public decimal Price { get; set; }
    public decimal? OriginalPrice { get; set; }
    public decimal? SalePrice { get; set; }
    public string Slug { get; set; }
    public int Stock { get; set; }
    public Guid CategoryId { get; set; }
    public string CategoryName { get; set; }
    public string ImageUrl { get; set; }
    public string? AdditionalImages { get; set; }
    public string? Sizes { get; set; }
    public double AverageRating { get; set; }
    public int ReviewCount { get; set; }
    // oldPrice is REMOVED
    // RowVersion, IsDeleted, DeletedAt, DeletedBy, UpdatedBy, CreatedBy, UpdatedAt are NEVER present
}
```

### New DTO: `ProductQueryParams`

```csharp
public class ProductQueryParams
{
    [Range(1, int.MaxValue)] public int Page { get; set; } = 1;
    [Range(1, 100)] public int PageSize { get; set; } = 20;
    public string? Search { get; set; }
    public Guid? CategoryId { get; set; }
    public decimal? MinPrice { get; set; }
    public decimal? MaxPrice { get; set; }
    [RegularExpression("name|price|rating|newest|popular")]
    public string? SortBy { get; set; }
    [RegularExpression("asc|desc")]
    public string SortDir { get; set; } = "asc";
}
```

### New DTO: `PaginatedResult<T>`

```csharp
public class PaginatedResult<T>
{
    public IEnumerable<T> Items { get; set; }
    public int TotalCount { get; set; }
    public int Page { get; set; }
    public int PageSize { get; set; }
    public int TotalPages => (int)Math.Ceiling((double)TotalCount / PageSize);
}
```

### Updated DTO: `CheckOutDto`

Extended with shipping address fields and validation:

```csharp
[Required] [MaxLength(200)] public string ShippingStreet { get; set; }
[Required] [MaxLength(100)] public string ShippingCity { get; set; }
[MaxLength(100)] public string? ShippingState { get; set; }
[Required] [MaxLength(100)] public string ShippingCountry { get; set; }
[MaxLength(20)]
[RegularExpression(@"^[A-Z0-9\s\-]{3,10}$", ErrorMessage = "Invalid postal code format.",
    MatchTimeoutInMilliseconds = 250)]
public string? ShippingZipCode { get; set; }
[Required]
[RegularExpression(@"^[+]?[0-9\s\-()]{7,20}$", ErrorMessage = "Invalid phone number format.",
    MatchTimeoutInMilliseconds = 250)]
[MaxLength(30)] public string ShippingPhone { get; set; }
```

### Updated DTO: `OrderDetailsDto` / `OrderSummaryDto`

Both extended with the six `Shipping*` fields to expose them through the order API.

### New DTOs: Admin Insights

```csharp
public class LowStockProductDto
{
    public Guid ProductId { get; set; }
    public string Name { get; set; }
    public int Stock { get; set; }
    public string EditUrl { get; set; }  // computed in frontend
}

public class BestsellerProductDto
{
    public Guid ProductId { get; set; }
    public string ProductName { get; set; }
    public string? ImageUrl { get; set; }
    public int TotalUnitsSold { get; set; }
    public decimal TotalRevenue { get; set; }
}

public class SalesReportDto
{
    public decimal TotalRevenue { get; set; }
    public int TotalOrders { get; set; }
    public int TotalUnitsSold { get; set; }
    public decimal AverageOrderValue { get; set; }
    public IEnumerable<TopProductDto> TopProducts { get; set; }
    public IEnumerable<DailyBrevenueDto> DailyBreakdown { get; set; }
}

public record DailyRevenueDto(DateOnly Date, decimal Revenue, int OrderCount);
public record TopProductDto(string ProductName, int UnitsSold, decimal Revenue);
```

### EF Core Migrations Required

1. **`AddRefreshTokens`** — creates `RefreshTokens` table with indexes
2. **`AddProductSalePrice`** — adds `OriginalPrice` and `SalePrice` decimal columns to `products`
3. **`AddOrderShippingAddress`** — adds six `Shipping*` columns to `orders`
4. **`AddWishlistItems`** — creates `WishlistItems` table with composite unique index
5. **`FixOrderStatusTypo`** — data migration only: `UPDATE orders SET Status = 4 WHERE Status = <old_Deliverd_value>` (if the enum was previously stored as string, updates `'Deliverd'` → `'Delivered'`)

> Note: The `OrderStatus` enum already shows `Delivered` (correct) in the current codebase snapshot, so this migration may be a no-op on the model side. The migration still runs the UPDATE statement defensively on any legacy data.

---

## Correctness Properties


*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: JWT Refresh Claim Preservation

*For any* valid user with any combination of roles and claims, a completed silent refresh cycle (AccessToken expires → POST /api/auth/refresh → receive new AccessToken) SHALL produce a new AccessToken that contains exactly the same user identity claims (email, userId, name, roles) as the original AccessToken that was exchanged.

**Validates: Requirements 1.10**

---

### Property 2: Pagination Non-Duplication Invariant

*For any* valid set of ProductQueryParams (or admin list query params) applied to any product/order/user catalog, fetching all pages exhaustively and concatenating the results SHALL yield a list containing no duplicate records (by ID) — and the total count of returned records SHALL equal the `totalCount` field in any page's response.

**Validates: Requirements 2.16, 20.6**

---

### Property 3: Filter Correctness Invariant

*For any* combination of active filter parameters (search, categoryId, minPrice, maxPrice) applied to any product catalog, every product in the response SHALL simultaneously satisfy all provided filter conditions — and no product in the catalog that satisfies all filter conditions SHALL be absent from the combined results.

**Validates: Requirements 2.17, 11.7**

---

### Property 4: Sort Correctness Invariant

*For any* sort configuration (sortBy ∈ {name, price, rating, newest, popular} × sortDir ∈ {asc, desc}) applied to any product result set, every pair of adjacent products (items[i], items[i+1]) in the response SHALL satisfy the sort comparison relation for the configured field and direction.

**Validates: Requirements 2.18, 12.4**

---

### Property 5: Sale Price Domain Invariant

*For any* product creation or update operation where a salePrice value is provided, the system SHALL enforce that salePrice < originalPrice and both values are > 0. Any violation SHALL be rejected with HTTP 400, and no persisted product record SHALL have a salePrice ≥ originalPrice.

**Validates: Requirements 3.9**

---

### Property 6: Order Shipping Address Round-Trip

*For any* valid checkout request containing a shipping address (with arbitrary street, city, country, phone values within format constraints), creating an order and subsequently retrieving that order SHALL return shipping address fields that are character-for-character equal to the values submitted at checkout time.

**Validates: Requirements 4.7**

---

### Property 7: Wishlist Sequence Correctness

*For any* sequence of wishlist operations (add productA, add productB, remove productA, add productC, …) applied in order, the final state of GET /api/wishlist SHALL equal the set that would result from simulating those same operations on an in-memory set (add = union, remove = difference, duplicate add = no-op, remove-missing = no state change).

**Validates: Requirements 16.9, 16.10**

---

### Property 8: Recently-Viewed Ordering and Deduplication

*For any* sequence of product_view events (potentially visiting the same product multiple times), the GET /api/recommendation/recently-viewed response SHALL contain: (1) no duplicate product IDs; (2) products ordered by most-recent view time descending (most recently viewed first); (3) at most 10 products.

**Validates: Requirements 17.7**

---

### Property 9: Low-Stock Completeness and Soundness

*For any* product catalog with arbitrary stock levels and any threshold value n ≥ 0, the GET /api/admin/insights/low-stock?threshold=n response SHALL include every product whose Stock ≤ n (completeness) and SHALL NOT include any product whose Stock > n (soundness).

**Validates: Requirements 18.6**

---

### Property 10: Bestseller Ordering Invariant

*For any* set of delivered orders with arbitrary product quantities, the bestsellers ranking returned by GET /api/admin/insights/bestsellers SHALL be ordered so that for every adjacent pair (items[i], items[i+1]), items[i].totalUnitsSold ≥ items[i+1].totalUnitsSold (descending order by units sold).

**Validates: Requirements 19.5**

---

### Property 11: Phone Validation Consistency

*For any* phone number string, the client-side regex validation result SHALL agree with the server-side validation result: strings matching `^[+]?[0-9\s\-()]{7,20}$` SHALL be accepted by both; strings not matching that pattern SHALL be rejected by both.

**Validates: Requirements 23.6, 23.7**

---

### Property 12: Sales Report Aggregation Invariant

*For any* date range query, the sum of all `dailyBreakdown[*].revenue` values in the sales report response SHALL equal the `totalRevenue` field in the same response (within floating-point epsilon for decimal arithmetic).

**Validates: Requirements 26.7**

---

### Property 13: CSV Export Round-Trip

*For any* array of `DailyRevenueDto` records (arbitrary dates, revenue values, order counts), serializing that array to CSV using the frontend export function and then parsing the resulting CSV string SHALL produce a row array equivalent to the original input (same dates, same numeric values, same ordering).

**Validates: Requirements 26.8**

---

### Property 14: Description Editor Serialization Round-Trip

*For any* array of non-empty key-value pairs entered into the ProductDescriptionEditor, calling `serialize(pairs)` to produce a JSON string and then calling `deserialize(json)` on that string SHALL produce a key-value array equivalent to the original input (same keys, same values, same ordering).

**Validates: Requirements 27.7**

---

### Property 15: Bulk Delete Completeness Invariant

*For any* set of N products selected for bulk deletion, after a successful bulk delete operation, none of the N product IDs SHALL appear in any page of results returned by the public GET /api/product endpoint (treating the full paginated result as a single logical set).

**Validates: Requirements 28.7**

---

## Error Handling

### Backend Error Handling

**Authentication / Refresh Token Errors**
- Expired RefreshToken → HTTP 401 + clear `markety_refresh` cookie + body `{ error: "token_expired" }`
- Revoked RefreshToken (possible replay attack) → HTTP 401 + revoke entire token family for that user + log security warning
- Missing cookie → HTTP 401 + body `{ error: "no_refresh_token" }`

**Product API Errors**
- `page < 1` or `pageSize < 1` or `pageSize > 100` → HTTP 400 + descriptive message
- `minPrice > maxPrice` → HTTP 400 + `"minPrice must be less than or equal to maxPrice"`
- `salePrice >= originalPrice` → HTTP 400 + `"salePrice must be strictly less than originalPrice"`
- Product not found → HTTP 404

**Order / Checkout Errors**
- Missing required shipping field → HTTP 400 with ModelState errors (field-specific)
- Invalid phone format → HTTP 400 with `{ field: "shippingPhone", message: "Invalid phone number format." }`
- Invalid postal code format → HTTP 400 with `{ field: "shippingZipCode", message: "Invalid postal code format." }`

**Wishlist Errors**
- Remove product not in wishlist → HTTP 404
- Unauthenticated access → HTTP 401

**Bulk Operations Errors**
- One or more items fail → HTTP 207 Multi-Status with per-item result array
- All items succeed → HTTP 200
- All items fail → HTTP 400

**Configuration Errors**
- `AppSettings:FrontendBaseUrl` missing when building password reset link → log warning + HTTP 500 with generic message (never expose config details)

### Frontend Error Handling

- TanStack Query `onError` callbacks show toast notifications (via existing `toast.ts` utility)
- 401 on refresh → dispatch `markety:auth-unauthorized` event → AuthContext clears state → redirect to login
- Network error during checkout → inline error message, form not cleared
- Validation errors (phone/postal) → inline field-level messages in current locale

---

## Testing Strategy

### Dual Testing Approach

Both unit/example-based tests and property-based tests are used. Unit tests target concrete behaviors; property tests validate universal invariants.

### PBT Library Selection

- **Backend**: [CsCheck](https://github.com/AnthonyLloyd/CsCheck) — a C# property-based testing library compatible with xUnit. Runs minimum 100 iterations per property by default.
- **Frontend**: [fast-check](https://fast-check.dev/) — TypeScript-native PBT library, integrates with Jest.

### Backend Test Organization

Test project: `BackEnd.Tests/`

```
BackEnd.Tests/
  Unit/
    ProductQueryTests.cs       — Properties 2, 3, 4 (pagination, filter, sort)
    WishlistTests.cs           — Property 7 (wishlist sequence correctness)
    LowStockTests.cs           — Property 9 (low-stock completeness/soundness)
    BestsellerTests.cs         — Property 10 (bestseller ordering)
    SalesPriceTests.cs         — Property 5 (sale price domain invariant)
    PhoneValidationTests.cs    — Property 11 (phone validation consistency)
    SalesReportTests.cs        — Property 12 (aggregation invariant)
    RefreshTokenTests.cs       — Property 1 (JWT claim preservation)
  Integration/
    OrderShippingAddressTests.cs  — Property 6 (shipping address round-trip)
    BulkDeleteTests.cs            — Property 15 (bulk delete completeness)
    RecentlyViewedTests.cs        — Property 8 (ordering + deduplication)
```

### Frontend Test Organization

```
markety-frontend/src/
  utils/
    csvExport.test.ts          — Property 13 (CSV round-trip) [fast-check]
    descriptionEditor.test.ts  — Property 14 (serialization round-trip) [fast-check]
    phoneValidation.test.ts    — Property 11 frontend side [fast-check]
  components/
    SkeletonLoader.test.tsx    — example-based
    EmptyState.test.tsx        — example-based
    OrderTimeline.test.tsx     — example-based
    UnifiedProductCard.test.tsx — example-based
```

### Property Test Configuration

Each property test is tagged with a comment linking it to the design property:

```csharp
// Feature: markety-ecommerce-production-upgrade, Property 3: Filter Correctness Invariant
[Property(Iter = 200)]
public void FilterCorrectness_AllReturnedProductsSatisfyAllFilters(...)
```

```typescript
// Feature: markety-ecommerce-production-upgrade, Property 13: CSV Export Round-Trip
it("CSV export round-trip", () => {
  fc.assert(fc.property(/* generators */, (data) => { /* assertions */ }), { numRuns: 200 });
});
```

Minimum iterations: **200 per property** (higher than the 100 minimum given the complexity of the domain).

### Unit Test Focus Areas (Example-Based)

Beyond property tests, example-based unit tests cover:
- Specific HTTP response codes for each error condition
- SkeletonLoader renders correct number of skeletons for each variant
- EmptyState renders icon, heading, message, and CTA button
- OrderTimeline renders correct step states (completed/active/future/cancelled)
- BreadcrumbNav renders correct segments with and without category filter
- SEOHead sets correct document.title and meta description per page
- NotFoundPage renders without redirecting

### Integration Test Focus

Integration tests (using an in-memory SQL Server or test database) cover:
- Complete checkout flow including shipping address persistence and retrieval (Property 6)
- Bulk delete full transaction (Property 15)
- Recently-viewed event chain and retrieval (Property 8)
- RefreshToken issuance, rotation, and revocation (Property 1 end-to-end)

### Accessibility

All new components (`SkeletonLoader`, `EmptyState`, `OrderTimeline`, `BreadcrumbNav`, `UnifiedProductCard`) are implemented with proper ARIA roles and labels. The `SkeletonLoader` uses `role="status"` with `aria-label="Loading..."`. RTL support is achieved via CSS logical properties (`margin-inline-start`, `padding-inline-end`) in all new components.

