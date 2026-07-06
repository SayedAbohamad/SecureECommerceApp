# Tasks — Markety E-Commerce Production Upgrade

## Task Dependency Graph

```
Phase 1: Data Model & Migrations (no external dependencies)
  Task 1  → Tasks 7, 13, 15
  Task 2  → Tasks 8, 25
  Task 3  → Tasks 10, 17
  Task 4  → Tasks 15
  Task 5  → Task 26
  Task 6  → Tasks 7, 8, 9, 16, 17, 18, 19

Phase 2: Backend Core APIs (depends on Phase 1)
  Task 7  (depends on Tasks 1, 6)
  Task 8  (depends on Tasks 2, 6)
  Task 9  (depends on Task 6)
  Task 10 (depends on Tasks 3, 6)
  Task 11 (no backend dep — AuthController config fix)
  Task 12 (depends on Task 1)
  Task 13 (depends on Task 1)
  Task 14 (depends on Task 6)
  Task 15 (depends on Tasks 1, 4, 6)
  Task 16 (depends on Tasks 7, 9)
  Task 17 (depends on Task 10)
  Task 18 (depends on Task 6)
  Task 19 (depends on Task 6)
  Task 20 (depends on Tasks 7, 6)

Phase 3: Frontend Foundation (parallel — no backend dependency needed)
  Task 21 (no deps — shared component scaffolding)
  Task 22 (depends on Task 21)
  Task 23 (depends on Task 21)
  Task 24 (depends on Task 21)

Phase 4: Frontend Feature Pages (depends on Phase 2 + Phase 3)
  Task 25 (depends on Tasks 7, 21, 22, 23)
  Task 26 (depends on Tasks 12, 13, 21, 22, 23, 24)
  Task 27 (depends on Tasks 15, 21, 23, 24)
  Task 28 (depends on Tasks 8, 21, 23, 24)
  Task 29 (depends on Tasks 17, 21, 23, 24)
  Task 30 (depends on Tasks 14, 21, 23)
  Task 31 (depends on Tasks 16, 17, 18, 19, 21, 23, 24)
  Task 32 (depends on Tasks 20, 21, 23, 24)
  Task 33 (depends on Tasks 20, 21, 23, 24)
  Task 34 (depends on Tasks 21, 23, 24)
  Task 35 (depends on Tasks 21, 23, 24)
  Task 36 (depends on Tasks 21, 23, 24)

Phase 5: Property-Based & Unit Tests (depends on all implementation tasks)
  Task 37 (depends on Task 12 — JWT refresh)
  Task 38 (depends on Tasks 7, 16 — pagination/filter/sort)
  Task 39 (depends on Task 8 — sale price invariant)
  Task 40 (depends on Task 10 — shipping address round-trip)
  Task 41 (depends on Task 15 — wishlist sequence)
  Task 42 (depends on Tasks 9, 14 — phone validation consistency)
  Task 43 (depends on Task 18 — low-stock)
  Task 44 (depends on Task 19 — bestseller ordering)
  Task 45 (depends on Task 20 — sales report aggregation)
  Task 46 (depends on Task 34 — CSV export round-trip)
  Task 47 (depends on Task 35 — description editor serialization)
  Task 48 (depends on Task 33 — bulk delete completeness)
  Task 49 (depends on Task 29 — recently-viewed ordering)
  Task 50 (depends on Tasks 25, 31 — frontend component unit tests)
```

---

## Implementation Tasks

### Phase 1 — Data Model & EF Core Migrations

- [ ] 1. Create RefreshToken entity and migration
  - Add `BackEnd/Models/RefreshToken.cs` with properties: `Id` (Guid, PK), `UserId` (string FK), `User` (nav property), `TokenHash` (string — SHA-256 hex of raw token), `IssuedAt` (DateTime), `ExpiresAt` (DateTime), `IsRevoked` (bool, default false), `RevokedAt` (DateTime?), `ReplacedByTokenId` (Guid?)
  - Register `DbSet<RefreshToken> RefreshTokens` in `ApplicationDbContext`
  - Add `[Index(nameof(TokenHash))]` and `[Index(nameof(UserId), nameof(IsRevoked))]` on the entity
  - Add `ICollection<RefreshToken> RefreshTokens` navigation to `ApplicationUser`
  - Run `dotnet ef migrations add AddRefreshTokens` and verify generated SQL
  - _Validates: Requirement 1.1, 1.2, 1.3_

- [ ] 2. Add OriginalPrice and SalePrice to Product model and migration
  - Add `OriginalPrice` (decimal?, `[Column(TypeName="decimal(18,2)")]`) and `SalePrice` (decimal?, same) to `BackEnd/Models/Product.cs`
  - Run `dotnet ef migrations add AddProductSalePrice` and verify the two nullable decimal columns are added
  - _Validates: Requirement 3.1_

- [ ] 3. Add shipping address fields to Order model and migration
  - Add to `BackEnd/Models/Order.cs`: `ShippingStreet` (`[Required][MaxLength(200)]`), `ShippingCity` (`[Required][MaxLength(100)]`), `ShippingState` (`[MaxLength(100)]`), `ShippingCountry` (`[Required][MaxLength(100)]`), `ShippingZipCode` (`[MaxLength(20)]`), `ShippingPhone` (`[Required][MaxLength(30)]`)
  - Run `dotnet ef migrations add AddOrderShippingAddress`; ensure new required columns allow NULL in the migration for backward compatibility with existing rows, setting an empty-string default
  - _Validates: Requirement 4.1_

- [ ] 4. Create WishlistItem entity and migration
  - Add `BackEnd/Models/WishlistItem.cs` with: `Id` (Guid, PK), `UserId` (string, required), `User` (nav), `ProductId` (Guid), `Product` (nav), `AddedAt` (DateTime UTC)
  - Register `DbSet<WishlistItem> WishlistItems` in `ApplicationDbContext`
  - Add `[Index(nameof(UserId), nameof(ProductId), IsUnique = true)]`
  - Run `dotnet ef migrations add AddWishlistItems`
  - _Validates: Requirement 16.3_

- [ ] 5. Fix OrderStatus enum typo and create data migration
  - Open `BackEnd/Models/OrderStatus.cs` and ensure the enum value is spelled `Delivered` (not `Deliverd`)
  - Run `dotnet ef migrations add FixOrderStatusTypo` with a `Sql("UPDATE ...")` call that corrects any misspelled status values in existing rows
  - Confirm zero compilation errors after any enum rename
  - _Validates: Requirement 8.1, 8.2, 8.3_

- [ ] 6. Update DTOs: GetProductDto, add PaginatedResult<T>, ProductQueryParams, admin insight DTOs
  - Update `BackEnd/DTOs/GetProductDto.cs`: add `OriginalPrice` (decimal?), `SalePrice` (decimal?); remove `OldPrice`; ensure no internal fields (`RowVersion`, `IsDeleted`, `DeletedAt`, `DeletedBy`, `UpdatedBy`, `CreatedBy`, `UpdatedAt`) are present
  - Add `BackEnd/DTOs/PaginatedResult.cs` — generic wrapper with `Items`, `TotalCount`, `Page`, `PageSize`, computed `TotalPages`
  - Add `BackEnd/DTOs/ProductQueryParams.cs` — `Page` (min 1, default 1), `PageSize` (min 1, max 100, default 20), `Search`, `CategoryId`, `MinPrice`, `MaxPrice`, `SortBy` (regex `name|price|rating|newest|popular`), `SortDir` (default "asc")
  - Add `BackEnd/DTOs/CheckOutDto.cs` shipping fields: `ShippingStreet`, `ShippingCity`, `ShippingState`, `ShippingCountry`, `ShippingZipCode` (regex postal validation), `ShippingPhone` (regex phone validation)
  - Add `BackEnd/DTOs/OrderDetailsDto.cs` / `OrderSummaryDto.cs` shipping fields: all six `Shipping*` fields
  - Add admin insight DTOs: `LowStockProductDto`, `BestsellerProductDto`, `SalesReportDto`, `DailyRevenueDto`, `TopProductDto`
  - Update `MappingProfile`: map `OriginalPrice` and `SalePrice` directly; remove any `OldPrice = src.Price * 1.1` expression
  - _Validates: Requirements 3.3, 3.4, 3.5, 4.4, 6.1, 6.2, 6.3_


### Phase 2 — Backend Core API Implementation

- [ ] 7. Rewrite GET /api/product with server-side pagination, filter, and sort
  - Update `ProductController.cs`: change `GET /api/product` to accept `[FromQuery] ProductQueryParams params`
  - Build cumulative LINQ query: filter `IsDeleted == false`, apply `search` (case-insensitive contains on Name/Description), `categoryId`, `minPrice`, `maxPrice`; order by `sortBy` + `sortDir`
  - Execute count query for `TotalCount`, then apply `.Skip().Take()` for the page
  - Return `PaginatedResult<GetProductDto>` (use AutoMapper `ProjectTo` or manual Select)
  - Return HTTP 400 if `page < 1`, `pageSize < 1`, `pageSize > 100`, or `minPrice > maxPrice`
  - Remove `GetProduct2` duplicate endpoint
  - _Validates: Requirements 2.1–2.18, 6.4, 6.5, 9.2, 11.3–11.6_

- [ ] 8. Add OriginalPrice/SalePrice validation to ProductController
  - In the product create (`POST /api/product`) and update (`PUT /api/product/{id}`) actions, add guard: if `SalePrice` is not null, validate `SalePrice > 0 && OriginalPrice > 0 && SalePrice < OriginalPrice`; return HTTP 400 with descriptive message on violation
  - Add server-side model validation attributes for `SalePrice` and `OriginalPrice` in `CheckOutDto` / product create/update DTOs
  - _Validates: Requirements 3.2, 3.9_

- [ ] 9. Remove dead code: ReviewSummary.cs and GetProduct2 endpoint
  - Delete `BackEnd/Models/ReviewSummary.cs`
  - Search entire project for references to `ReviewSummary`; remove or replace each reference
  - Ensure `GET /api/product/GetProduct2` is removed from `ProductController.cs` (if not already done in Task 7)
  - Run `dotnet build` to confirm zero compilation errors
  - _Validates: Requirements 9.1, 9.2, 9.3, 9.4_

- [ ] 10. Add shipping address to order creation (OrderController)
  - Update `POST /api/order` (checkout) action to read shipping fields from `CheckOutDto` and write them to the new `Order.Shipping*` properties
  - Return HTTP 400 via model validation if any required shipping field is missing
  - Add server-side regex validation for `ShippingPhone` (`^[+]?[0-9\s\-()]{7,20}$`) and `ShippingZipCode` (`^[A-Z0-9\s\-]{3,10}$`, case-insensitive); return field-specific HTTP 400 errors
  - Update `GET /api/order/{id}` and `GET /api/order/admin` to project shipping fields into `OrderDetailsDto` / `OrderSummaryDto`
  - _Validates: Requirements 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 23.5, 23.6, 23.7_

- [ ] 11. Fix hardcoded localhost:3000 in ForgotPassword endpoint
  - In `AuthController.ForgotPassword`, replace hardcoded `"http://localhost:3000"` with `_configuration["AppSettings:FrontendBaseUrl"]`
  - Add `"AppSettings": { "FrontendBaseUrl": "http://localhost:3000" }` to `appsettings.json` as default
  - Add `FRONTEND_BASE_URL` environment variable documentation to `.env.docker.example`
  - Add null/empty guard: if `FrontendBaseUrl` is missing, log a warning and return HTTP 500 with generic message (no config details exposed)
  - _Validates: Requirements 5.1, 5.2, 5.3, 5.4_

- [ ] 12. Implement JWT Refresh Token flow in AuthController
  - Extract helper method `IssueRefreshTokenAsync(ApplicationUser user)`: generate 256-bit random token, hash with SHA-256, persist `RefreshToken` record, set HttpOnly+Secure+SameSite=Strict cookie `markety_refresh` with 7-day expiry
  - Update `POST /api/auth/login`, `POST /api/auth/verify2fa`, `POST /api/auth/google` to also call `IssueRefreshTokenAsync` and return `{ accessToken, expires }`
  - Add `POST /api/auth/refresh`: read `markety_refresh` cookie, hash it, look up non-expired non-revoked record, rotate (revoke old + issue new token), return new `{ accessToken }`; on failure return HTTP 401 + clear cookie
  - Add `POST /api/auth/logout`: revoke all active `RefreshToken` records for current user; clear `markety_refresh` cookie
  - Detect replay: if a revoked token is presented, revoke the entire token family and log security warning
  - _Validates: Requirements 1.1–1.9_

- [ ] 13. Add server-side pagination to GET /api/order/admin and GET /api/user
  - Update `GET /api/order/admin` to accept `page`, `pageSize`, `status` (filter), `search` (filter on customer name or order ID); return `PaginatedResult<OrderSummaryDto>`
  - Update `GET /api/user` to accept `page`, `pageSize`, `search` (filter on name or email); return `PaginatedResult<UserSummaryDto>`
  - Apply default `pageSize=20`; validate params (400 on invalid values)
  - _Validates: Requirements 20.1, 20.2, 20.5_

- [ ] 14. Add WishlistController
  - Create `BackEnd/Controllers/WishlistController.cs` with `[Authorize]` on the class
  - `GET /api/wishlist`: query `WishlistItems` for current user, join Products, project to `IEnumerable<GetProductDto>`
  - `POST /api/wishlist/{productId}`: insert `WishlistItem` if not exists (idempotent); return HTTP 200
  - `DELETE /api/wishlist/{productId}`: delete `WishlistItem` if found; return HTTP 204; return HTTP 404 if not found
  - _Validates: Requirements 16.1, 16.2, 16.3, 16.4, 16.5, 16.6_

- [ ] 15. Add AdminInsightsController endpoints (low-stock, bestsellers, sales report)
  - Add/extend `AdminInsightsController` (or equivalent):
    - `GET /api/admin/insights/low-stock?threshold={n}` (default 5): query products where `Stock <= threshold` and `IsDeleted == false`; return `IEnumerable<LowStockProductDto>`
    - `GET /api/admin/insights/bestsellers?top={n}` (default 5, max 20): join `OrderItems` → `Orders` where `Status == Delivered`, group by `ProductId`, sum `Quantity`, order descending, take top N; return `IEnumerable<BestsellerProductDto>`
    - `GET /api/admin/insights/sales-report?from={date}&to={date}`: filter delivered orders within range, compute `TotalRevenue`, `TotalOrders`, `TotalUnitsSold`, `AverageOrderValue`, `TopProducts`, `DailyBreakdown`; return HTTP 400 if `from > to`
  - Apply `[Authorize(Roles = "Admin,Manager")]` on all endpoints
  - _Validates: Requirements 18.1, 18.6, 19.1, 19.2, 19.4, 19.5, 26.1, 26.2, 26.6, 26.7_


- [ ] 16. Add bulk product delete and bulk order status update to controllers
  - Add `DELETE /api/product/bulk` endpoint accepting `{ productIds: Guid[] }`: soft-delete all in a single transaction; on transaction failure retry once, then fall back to per-item processing; return HTTP 200 (all success), HTTP 207 (partial), HTTP 400 (all fail)
  - Add `PATCH /api/order/bulk-status` endpoint accepting `{ orderIds: Guid[], status: OrderStatus }`: update all in a single transaction; same multi-status response pattern
  - Apply `[Authorize(Roles = "Admin,Manager")]` on both
  - _Validates: Requirements 28.2, 28.4, 28.5, 28.6, 28.7_

- [ ] 17. Implement recently-viewed recommendation endpoint
  - Verify/create `GET /api/recommendation/recently-viewed` in `RecommendationController`
  - Query `UserBehaviorEvent` records of type `product_view` for the authenticated user; deduplicate by `ProductId` (keep most recent event per product); order by most-recent event time descending; take top 10; project to `GetProductDto`
  - _Validates: Requirements 17.1, 17.2, 17.5, 17.7_

- [ ] 18. Add ProductController bulk-delete and validate admin product pagination reuses Task 7 endpoint
  - Confirm admin product listing routes to the same `GET /api/product` paginated endpoint from Task 7
  - Verify `[Authorize(Roles = "Admin,Manager")]` is not accidentally required on the public GET endpoint
  - _Validates: Requirement 20.3_

- [ ] 19. Update CheckOutDto and OrderController with shipping address validation (consolidation task)
  - Cross-check that `CheckOutDto` has all six `Shipping*` fields with data annotations (Task 6), and `OrderController` reads + validates them (Task 10)
  - Add phone and postal code model-level `[RegularExpression]` attributes with `MatchTimeoutInMilliseconds = 250`
  - Run `dotnet build BackEnd` to confirm zero errors
  - _Validates: Requirements 23.5, 23.6, 23.7_

### Phase 3 — Frontend Foundation (Shared Components)

- [ ] 20. Update axios interceptor for silent JWT refresh
  - In `markety-frontend/src/utils/axiosClient.ts` (or equivalent), update the response interceptor:
    - On HTTP 401: check `!originalRequest._retry`; if so, set `_retry = true`, call `POST /api/auth/refresh` with `withCredentials: true`
    - Queue concurrent failed requests while refresh is in progress using a `failedQueue` array
    - On successful refresh: store new `accessToken` in localStorage, process queue, retry original request
    - On failed refresh: process queue with error, dispatch `markety:auth-unauthorized` event
  - _Validates: Requirements 1.7, 1.8_

- [ ] 21. Create shared UI components: SkeletonLoader, EmptyState, OrderTimeline, SEOHead, BreadcrumbNav
  - `markety-frontend/src/components/common/SkeletonLoader.tsx`: accepts `count` (number) and `variant: 'card' | 'row' | 'table-row'`; renders animated skeleton placeholders matching each variant's dimensions; use `role="status"` with `aria-label="Loading..."`
  - `markety-frontend/src/components/common/EmptyState.tsx`: accepts `icon`, `heading`, `message`, `ctaLabel`, `onCtaClick`; supports dark/light mode; text via i18n keys
  - `markety-frontend/src/components/common/OrderTimeline.tsx`: accepts `currentStatus: OrderStatus`; renders Pending → Processing → Shipped → Delivered steps with completed/active/future/cancelled visual states; LTR/RTL aware via CSS logical properties; labels via i18n
  - `markety-frontend/src/components/common/SEOHead.tsx`: sets `document.title` and `<meta name="description">` dynamically on mount/update
  - `markety-frontend/src/components/common/BreadcrumbNav.tsx`: accepts `items: {label: string, href: string}[]`; renders clickable breadcrumb links; outputs `schema.org/BreadcrumbList` JSON-LD; i18n labels; ARIA `aria-label="breadcrumb"`
  - _Validates: Requirements 13.4, 14.1–14.6, 15.1–15.5, 30.5, 31.1_

- [ ] 22. Create UnifiedProductCard component and migrate legacy cards
  - Add `markety-frontend/src/components/common/UnifiedProductCard.tsx` accepting `variant: 'default' | 'simple' | 'bestseller'`, product data prop, onAddToCart, onWishlistToggle, onCompare
  - Include: lazy-loaded product image (`loading="lazy"`), product name, price (with sale price display logic: salePrice as primary, originalPrice crossed-out), rating stars, add-to-cart button, wishlist toggle, compare checkbox
  - Support dark/light mode
  - Update all pages importing `ProductCard`, `SimpleProductCard`, `TemplateProductCard`, `BestsellerProductCard` to use `UnifiedProductCard`
  - Delete the four legacy card component files
  - _Validates: Requirements 3.6, 3.8, 10.1, 29.1–29.6_

- [ ] 23. Add i18n translation keys for all new components
  - Add to `markety-frontend/src/i18n/en.json`: `nav.profile`, `nav.settings`, `cart.viewFullCart`, `cart.quickCheckout`, all admin nav keys, `emptyState.*`, `orderTimeline.*`, `breadcrumb.*`, `seo.*`, `notFound.*`, `comparison.*`, `checkout.*` validation messages
  - Add matching Arabic translations to `markety-frontend/src/i18n/ar.json`
  - Update `CustomerLayout` navbar dropdown to use `t('nav.profile')` and `t('nav.settings')` instead of hardcoded strings
  - Update cart dropdown widget to use `t('cart.viewFullCart')` and `t('cart.quickCheckout')`
  - Update admin layout navigation items to use i18n keys
  - _Validates: Requirements 21.1–21.7_

- [ ] 24. Create NotFoundPage and update AppRouter
  - Add `markety-frontend/src/modules/customer/pages/NotFoundPage.tsx`: display 404 indicator, "Page not found" message (i18n), "Go to Home" button, "Go Back" button; support dark/light mode
  - In `AppRouter.tsx` (or equivalent), replace `<Navigate to="/" replace />` wildcard catch-all with `<Route path="*" element={<NotFoundPage />} />`
  - _Validates: Requirements 22.1–22.5_

### Phase 4 — Frontend Feature Implementation

- [ ] 25. Update ShopPage with server-side pagination, search, filter, and sort UI
  - Replace client-side filter logic with TanStack Query call using `ProductQueryParams` state
  - Add price range filter UI: two numeric inputs for minPrice / maxPrice, triggered on change/blur
  - Add sort dropdown: "Price: Low to High", "Price: High to Low", "Name: A–Z", "Name: Z–A", "Highest Rated", "Newest", "Most Popular" — map each to correct `sortBy`+`sortDir` pair
  - Sync all filter/sort/page values to URL query string on each change; restore from URL on mount
  - Show `SkeletonLoader variant="card"` while query is in-flight
  - Show `EmptyState` when search/filter returns zero results with "Clear Filters" action
  - Render `BreadcrumbNav` (Home > Shop > {Category} when category filter active)
  - Render `SEOHead` with appropriate title/description
  - _Validates: Requirements 2.15, 11.1, 11.2, 12.1, 12.2, 12.3, 13.1, 14.4, 30.1–30.6, 31.2_

- [ ] 26. Update CartPage — fix query key, add EmptyState, lazy images, RecentlyViewedSection, SEOHead
  - Change TanStack Query key from `['cart', 'layout']` (or any variant) to `['cart']` in both `CustomerLayout` and `CartPage`
  - Ensure TanStack Query deduplicates the cart fetch (single HTTP request when both are mounted)
  - Add `EmptyState` when cart is empty (icon + heading + message + "Start Shopping" button)
  - Add `loading="lazy"` to all product `<img>` elements; keep hero image as `loading="eager"` on ProductDetailsPage
  - Add `RecentlyViewedSection` component (calls `GET /api/recommendation/recently-viewed`; shows SkeletonLoader while loading; shows empty-state if no items; only renders for authenticated users)
  - Add `SEOHead` with title "Your Cart — Markety"
  - _Validates: Requirements 7.1–7.3, 10.1, 14.1, 17.3, 17.4, 17.6, 31.2_

- [ ] 27. Update WishlistPage — server-side wishlist API, EmptyState, lazy images
  - Update `WishlistContext`: for authenticated users, call `GET /api/wishlist`, `POST /api/wishlist/{productId}`, `DELETE /api/wishlist/{productId}` instead of localStorage
  - For guest users, continue using localStorage; on login, merge localStorage wishlist into server (iterate localStorage items, POST each idempotently, then clear localStorage)
  - Add `EmptyState` when wishlist is empty (icon + heading + "Browse Products" button)
  - Add `loading="lazy"` to wishlist product images
  - _Validates: Requirements 16.7, 16.8, 14.2, 10.1_

- [ ] 28. Update OrderDetailsPage — OrderTimeline, shipping address display, lazy images
  - Add `OrderTimeline` component showing order status progression
  - Display all six `Shipping*` fields in the order detail view
  - Add `loading="lazy"` to order item product images
  - _Validates: Requirements 15.1–15.5, 4.4, 10.1_

- [ ] 29. Update CheckoutPage — shipping address form, phone/postal validation
  - Add shipping address form fields: Street, City, State (optional), Country, ZipCode (optional), Phone (required)
  - Add inline phone validation against `^[+]?[0-9\s\-()]{7,20}$`; show i18n error message on mismatch
  - Add inline postal code validation against `^[A-Z0-9\s\-]{3,10}$` (case-insensitive); show i18n error message
  - Support selecting a saved `UserAddress` record to pre-fill fields
  - Prevent form submission while any validation error is present
  - On network error during checkout, show inline error; do not clear the form
  - _Validates: Requirements 4.2, 4.3, 23.1–23.4_

- [ ] 30. Add ProductComparisonPage and compare functionality (nice-to-have)
  - Add "Compare" checkbox to `UnifiedProductCard`
  - Maintain comparison list (max 3) in React state; show sticky comparison bar at bottom when ≥ 2 products selected with product thumbnails and "Compare Now" button
  - Toast notification when user tries to add a 4th product
  - Add `ProductComparisonPage` (or route) with a table: one column per product, rows: image, name, price, salePrice, category, rating, stock, sizes
  - Allow removing products from comparison bar and comparison table
  - i18n for all comparison text
  - _Validates: Requirements 25.1–25.8_

- [ ] 31. Implement ProductDescriptionEditor component (nice-to-have)
  - Add `markety-frontend/src/components/admin/ProductDescriptionEditor.tsx`
  - Render dynamic list of key-value rows; "Add Row" and "Remove" buttons
  - `serialize(pairs)`: returns JSON string; on error falls back to plain text
  - `deserialize(json)`: parses JSON into key-value rows; if non-JSON string, place in single "Description" row; only runs on product load (not on every render)
  - Replace raw JSON textarea in admin product create/edit forms with `ProductDescriptionEditor`
  - _Validates: Requirements 27.1–27.7_

- [ ] 32. Implement admin orders bulk update status UI (nice-to-have)
  - Add checkbox column to `AdminOrdersPage`; show "Bulk Update Status" dropdown when ≥ 2 orders selected
  - On confirm, call `PATCH /api/order/bulk-status`; display per-item HTTP 207 results; refresh list
  - _Validates: Requirements 28.3, 28.4, 28.5_

- [ ] 33. Implement admin products bulk delete UI (nice-to-have)
  - Add checkbox column to `AdminProductsPage`; show "Bulk Delete" button when ≥ 2 products selected
  - On confirm (confirmation dialog), call `DELETE /api/product/bulk`; display per-item HTTP 207 results; refresh list
  - _Validates: Requirements 28.1, 28.2, 28.5_

- [ ] 34. Implement Sales Report page with CSV export (nice-to-have)
  - Add date range picker (from/to) and "Generate Report" button to Admin DashboardPage or dedicated SalesReportPage
  - Call `GET /api/admin/insights/sales-report?from=&to=`; display totalRevenue, totalOrders, totalUnitsSold, averageOrderValue, top products table, daily breakdown table
  - "Export CSV" button: generate CSV client-side (columns: Date, OrderCount, Revenue, AverageOrderValue) from `dailyBreakdown`; trigger browser download with `Blob` + `URL.createObjectURL`
  - Show validation error if `from > to` before making API call
  - _Validates: Requirements 26.3, 26.4, 26.5_

- [ ] 35. Update Admin DashboardPage — LowStockAlert and BestsellerWidget
  - Add `LowStockAlert` widget: display count of low-stock products and table (name, stock, edit link); "All products sufficiently stocked" message when empty; configurable threshold via numeric input, persisted to localStorage; auto-refresh on navigate
  - Replace current price-sorted top-products table with `BestsellerWidget`: shows top N products by `TotalUnitsSold` with name, units sold, revenue, image; "No sales data yet" message when empty; N configurable (default 5, range 1–20)
  - _Validates: Requirements 18.2, 18.3, 18.4, 18.5, 19.3, 19.4_

- [ ] 36. Make AdminSidebar mobile-responsive
  - On screens < 768px: default sidebar to hidden (collapsed)
  - Add hamburger toggle button in admin top navbar (visible only on mobile)
  - Sidebar on mobile overlays content with a semi-transparent backdrop; clicking backdrop closes sidebar
  - Clicking any sidebar nav item closes the sidebar on all screen sizes
  - Sidebar toggle state resets on navigation (not persisted across page changes)
  - _Validates: Requirements 24.1–24.5_

- [ ] 37. Add SEO titles/descriptions to all storefront pages and update robots.txt
  - Add `SEOHead` to: HomePage, ShopPage, ProductDetailsPage, CartPage, OrdersPage, ProfilePage, SignIn, Register (and any other auth pages)
  - Use correct titles as specified: "Markety — Luxury Jewellery & Fashion", "Shop — Markety", "{ProductName} — Markety", etc.
  - Update `public/robots.txt` to disallow `/admin/` and `/api/`
  - _Validates: Requirements 31.2, 31.3, 31.4_

- [ ] 38. Add product lazy loading to all remaining image sites
  - Add `loading="lazy"` to `<img>` in: `ProductCard` → replaced by `UnifiedProductCard` (done in Task 22), `ProductDetailsPage` non-hero images, `WishlistPage`, `OrderDetailsPage`, `RecommendationSection`
  - Confirm hero image on `ProductDetailsPage` uses `loading="eager"`
  - _Validates: Requirements 10.1, 10.2, 10.3_

- [ ] 39. Remove underscore dependency and upgrade TypeScript
  - Remove `underscore` from `markety-frontend/package.json` dependencies; run `npm uninstall underscore`
  - Upgrade `typescript` to `^5.4.0` or higher in devDependencies
  - Update `tsconfig.json` as needed for TypeScript 5 compatibility
  - Run `npm run build`; fix any TypeScript 5 type errors without adding suppressions
  - _Validates: Requirements 32.1–32.3, 33.1–33.4_

- [ ] 40. Add admin pagination controls to AdminOrdersPage, AdminUsersPage, AdminProductsPage
  - Each page gets a pagination control: Previous / Next buttons, current page indicator, total pages display
  - Wire to server-side paginated endpoints (Tasks 7, 13); default pageSize = 20
  - Show skeleton rows while loading
  - _Validates: Requirements 20.4, 20.5, 20.6, 13.2, 13.3_


### Phase 5 — Property-Based Tests

- [ ] 41. Write property test: JWT claim preservation (Property 1) [PBT]
  - File: `BackEnd.Tests/Unit/RefreshTokenTests.cs`
  - Use CsCheck; generate arbitrary `ApplicationUser` instances with random roles and claims
  - Simulate full refresh cycle: issue AccessToken + RefreshToken → call refresh endpoint → verify new AccessToken contains identical userId, email, name, roles claims
  - Minimum 200 iterations
  - Tag with `// Feature: markety-ecommerce-production-upgrade, Property 1: JWT Refresh Claim Preservation`
  - **Validates: Requirement 1.10**

- [ ] 42. Write property tests: Pagination non-duplication + Filter correctness + Sort correctness (Properties 2, 3, 4) [PBT]
  - File: `BackEnd.Tests/Unit/ProductQueryTests.cs`
  - Use CsCheck; generate arbitrary product catalogs and arbitrary `ProductQueryParams`
  - Property 2: fetch all pages; concatenate results; assert no duplicate IDs; assert total count equals `totalCount` field
  - Property 3: for any filter params, every returned product satisfies all filter conditions; every matching product appears in results
  - Property 4: for any sort config, every adjacent pair satisfies sort comparison relation
  - Minimum 200 iterations each
  - **Validates: Requirements 2.16, 2.17, 2.18, 20.6**

- [ ] 43. Write property test: Sale price domain invariant (Property 5) [PBT]
  - File: `BackEnd.Tests/Unit/SalesPriceTests.cs`
  - Generate arbitrary `(salePrice, originalPrice)` pairs
  - Assert valid pairs (0 < salePrice < originalPrice) are accepted; invalid pairs return HTTP 400; no persisted record has salePrice >= originalPrice
  - Minimum 200 iterations
  - **Validates: Requirement 3.9**

- [ ] 44. Write property test: Shipping address round-trip (Property 6) [PBT]
  - File: `BackEnd.Tests/Integration/OrderShippingAddressTests.cs`
  - Generate arbitrary valid shipping address values (within format constraints)
  - Create order via POST /api/order; retrieve via GET /api/order/{id}; assert all six Shipping* fields are character-for-character equal to submitted values
  - Use in-memory or test SQL Server database
  - Minimum 200 iterations
  - **Validates: Requirement 4.7**

- [ ] 45. Write property test: Wishlist sequence correctness (Property 7) [PBT]
  - File: `BackEnd.Tests/Unit/WishlistTests.cs`
  - Generate arbitrary sequences of add/remove operations on a set of product IDs
  - Simulate operations against the WishlistController (or service); compare final GET /api/wishlist result with in-memory set simulation
  - Assert: add = union, remove = difference, duplicate add = no-op, remove-missing = no state change
  - Minimum 200 iterations
  - **Validates: Requirements 16.9, 16.10**

- [ ] 46. Write property test: Phone validation consistency (Property 11) [PBT]
  - File: `BackEnd.Tests/Unit/PhoneValidationTests.cs`
  - Generate arbitrary phone number strings
  - Assert: strings matching `^[+]?[0-9\s\-()]{7,20}$` are accepted by server validation; strings not matching are rejected (HTTP 400)
  - Minimum 200 iterations
  - File: `markety-frontend/src/utils/phoneValidation.test.ts`
  - Use fast-check; same generator strategy; assert client regex matches server regex on all inputs
  - **Validates: Requirements 23.6, 23.7**

- [ ] 47. Write property test: Low-stock completeness and soundness (Property 9) [PBT]
  - File: `BackEnd.Tests/Unit/LowStockTests.cs`
  - Generate arbitrary product catalogs with random stock levels and arbitrary threshold values (n >= 0)
  - Assert completeness: every product with Stock <= n appears in response
  - Assert soundness: no product with Stock > n appears in response
  - Minimum 200 iterations
  - **Validates: Requirement 18.6**

- [ ] 48. Write property test: Bestseller ordering invariant (Property 10) [PBT]
  - File: `BackEnd.Tests/Unit/BestsellerTests.cs`
  - Generate arbitrary sets of delivered orders with random product quantities
  - Assert: for every adjacent pair (items[i], items[i+1]), items[i].totalUnitsSold >= items[i+1].totalUnitsSold
  - Minimum 200 iterations
  - **Validates: Requirement 19.5**

- [ ] 49. Write property test: Sales report aggregation invariant (Property 12) [PBT]
  - File: `BackEnd.Tests/Unit/SalesReportTests.cs`
  - Generate arbitrary sets of delivered orders within a date range
  - Assert: sum of dailyBreakdown[*].revenue == totalRevenue (within decimal epsilon)
  - Minimum 200 iterations
  - **Validates: Requirement 26.7**

- [ ] 50. Write property test: CSV export round-trip (Property 13) [PBT]
  - File: `markety-frontend/src/utils/csvExport.test.ts`
  - Use fast-check; generate arbitrary arrays of `DailyRevenueDto` records (date, revenue, orderCount)
  - Assert: serialize to CSV → parse CSV → resulting rows equal original input (same dates, same values, same order)
  - Minimum 200 iterations
  - **Validates: Requirement 26.8**

- [ ] 51. Write property test: Description editor serialization round-trip (Property 14) [PBT]
  - File: `markety-frontend/src/utils/descriptionEditor.test.ts`
  - Use fast-check; generate arbitrary arrays of non-empty key-value pairs
  - Assert: serialize(pairs) → deserialize(json) → key-value array equals original
  - Minimum 200 iterations
  - **Validates: Requirement 27.7**

- [ ] 52. Write property test: Bulk delete completeness (Property 15) [PBT]
  - File: `BackEnd.Tests/Integration/BulkDeleteTests.cs`
  - Generate arbitrary sets of N products; call bulk delete; fetch all pages of GET /api/product; assert none of the N deleted IDs appear
  - Use test database; minimum 200 iterations
  - **Validates: Requirement 28.7**

- [ ] 53. Write property test: Recently-viewed ordering and deduplication (Property 8) [PBT]
  - File: `BackEnd.Tests/Integration/RecentlyViewedTests.cs`
  - Generate arbitrary sequences of product_view events (including repeated views of the same product)
  - Assert: response has no duplicate product IDs; ordered by most-recent view descending; at most 10 products
  - Minimum 200 iterations
  - **Validates: Requirement 17.7**


### Phase 6 — Unit Tests (Example-Based)

- [ ] 54. Write unit tests for new shared frontend components
  - `SkeletonLoader.test.tsx`: renders correct count of skeletons for each variant; has correct ARIA role/label
  - `EmptyState.test.tsx`: renders icon, heading, message, CTA button; CTA triggers callback
  - `OrderTimeline.test.tsx`: completed/active/future/cancelled states render correctly; RTL class applied when locale is Arabic
  - `BreadcrumbNav.test.tsx`: renders correct segments with and without category filter; each segment is a link; JSON-LD present in DOM
  - `SEOHead.test.tsx`: sets document.title and meta description on mount; updates on prop change
  - `NotFoundPage.test.tsx`: renders 404 indicator, two navigation buttons; no redirect occurs
  - `UnifiedProductCard.test.tsx`: renders sale price as primary and crossed-out original price when salePrice present; lazy loading attr on image
  - _Validates: Requirements 13.4, 13.6, 14.1–14.6, 15.1–15.5, 22.1–22.5, 29.2_

- [ ] 55. Write backend unit tests for error conditions
  - Verify HTTP 400 on pagination out-of-range params (`page=0`, `pageSize=101`)
  - Verify HTTP 400 when `minPrice > maxPrice`
  - Verify HTTP 400 when `salePrice >= originalPrice`
  - Verify HTTP 404 on wishlist remove for product not in wishlist
  - Verify HTTP 401 on expired/revoked/missing refresh token
  - Verify HTTP 400 on missing required shipping fields
  - Verify HTTP 400 when sales report `from > to`
  - _Validates: Requirements 2.14, 3.2, 11.6, 16.6, 1.5, 4.5, 26.6_


---

## Dependency Summary Table

| Task | Title | Depends On |
|------|-------|------------|
| 1 | RefreshToken entity + migration | — |
| 2 | OriginalPrice/SalePrice migration | — |
| 3 | Shipping address migration | — |
| 4 | WishlistItem entity + migration | — |
| 5 | OrderStatus typo fix + migration | — |
| 6 | DTOs: GetProductDto, PaginatedResult, QueryParams, insights | 2, 3 |
| 7 | GET /api/product server-side pagination/filter/sort | 1, 6 |
| 8 | SalePrice validation in ProductController | 2, 6 |
| 9 | Remove dead code (ReviewSummary, GetProduct2) | 6 |
| 10 | Shipping address in OrderController + validation | 3, 6 |
| 11 | Fix hardcoded localhost in ForgotPassword | — |
| 12 | JWT Refresh Token flow in AuthController | 1 |
| 13 | Admin order + user server-side pagination | 1, 6 |
| 14 | WishlistController | 4, 6 |
| 15 | AdminInsightsController (low-stock, bestsellers, sales) | 6 |
| 16 | Bulk delete + bulk status update endpoints | 7, 13 |
| 17 | Recently-viewed recommendation endpoint | 3, 6 |
| 18 | Admin product pagination validation | 7 |
| 19 | Shipping address validation consolidation | 10 |
| 20 | Axios interceptor for silent JWT refresh | 12 |
| 21 | Shared components: SkeletonLoader, EmptyState, OrderTimeline, SEOHead, BreadcrumbNav | — |
| 22 | UnifiedProductCard + legacy card migration | 21 |
| 23 | i18n translation keys | 21 |
| 24 | NotFoundPage + AppRouter catch-all fix | 21 |
| 25 | ShopPage server-side pagination/filter/sort UI | 7, 21, 22, 23 |
| 26 | CartPage — query key, EmptyState, lazy images, recently viewed | 12, 20, 21, 22, 23, 24 |
| 27 | WishlistPage — server-side wishlist, EmptyState | 14, 21, 23, 24 |
| 28 | OrderDetailsPage — OrderTimeline, shipping address | 10, 21 |
| 29 | CheckoutPage — shipping address form, phone/postal validation | 10, 21, 23 |
| 30 | ProductComparisonPage (nice-to-have) | 21, 22, 23 |
| 31 | ProductDescriptionEditor (nice-to-have) | 21, 23 |
| 32 | Admin bulk order status update UI (nice-to-have) | 16, 21, 23 |
| 33 | Admin bulk product delete UI (nice-to-have) | 16, 21, 23 |
| 34 | Sales Report page + CSV export UI (nice-to-have) | 15, 21, 23 |
| 35 | LowStockAlert + BestsellerWidget on Admin Dashboard | 15, 21 |
| 36 | Mobile-responsive AdminSidebar | 21 |
| 37 | SEO titles + robots.txt update | 21, 25 |
| 38 | Lazy loading audit — all product images | 22 |
| 39 | Remove underscore + upgrade TypeScript | — |
| 40 | Admin pagination controls UI | 7, 13, 21 |
| 41 | PBT: JWT claim preservation (Property 1) | 12 |
| 42 | PBT: Pagination / Filter / Sort invariants (Properties 2, 3, 4) | 7 |
| 43 | PBT: Sale price domain invariant (Property 5) | 8 |
| 44 | PBT: Shipping address round-trip (Property 6) | 10 |
| 45 | PBT: Wishlist sequence correctness (Property 7) | 14 |
| 46 | PBT: Phone validation consistency (Property 11) | 10, 29 |
| 47 | PBT: Low-stock completeness/soundness (Property 9) | 15 |
| 48 | PBT: Bestseller ordering invariant (Property 10) | 15 |
| 49 | PBT: Sales report aggregation invariant (Property 12) | 15 |
| 50 | PBT: CSV export round-trip (Property 13) | 34 |
| 51 | PBT: Description editor serialization round-trip (Property 14) | 31 |
| 52 | PBT: Bulk delete completeness (Property 15) | 16, 33 |
| 53 | PBT: Recently-viewed ordering + deduplication (Property 8) | 17 |
| 54 | Unit tests: shared frontend components | 21, 22, 24 |
| 55 | Unit tests: backend error conditions | 7, 8, 10, 12, 14, 15 |
