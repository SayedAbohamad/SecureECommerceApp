# Requirements Document

## Introduction

Markety is a fully functional e-commerce application built on .NET 8 ASP.NET Core (backend) and React 19 + TypeScript (frontend). While the application covers a broad feature set — product catalog, cart, orders, reviews, promos, admin dashboard, AI features, and security tooling — a Phase 1 analysis identified a series of critical bugs, UX deficiencies, and missing production-readiness features.

This document specifies all requirements for the **Production-Quality Upgrade** of Markety, organized into three priority tiers: Must Have (critical for production correctness and UX), Should Have (significant quality improvements), and Nice to Have (polish and extra capabilities). The upgrade covers backend API improvements, data model corrections, frontend UX enhancements, admin tooling improvements, and a set of technical debt resolutions.

The existing tech stack (ASP.NET Core 8, EF Core 8 + SQL Server, ASP.NET Identity + JWT, React 19 + TypeScript, TanStack Query 5, React-Bootstrap 5, i18next) remains unchanged. No new external libraries or frameworks will be introduced unless strictly necessary for a specific requirement.

---

## Glossary

- **API**: The ASP.NET Core Web API backend serving all data.
- **AuthController**: The backend controller responsible for authentication, registration, JWT issuance, 2FA, and password reset flows.
- **ProductController**: The backend controller responsible for product CRUD and public product listing.
- **OrderController**: The backend controller responsible for order creation and management.
- **WishlistController**: A new backend controller to be introduced for server-side wishlist management.
- **JWT**: JSON Web Token used for authenticating API requests.
- **AccessToken**: The short-lived JWT issued after successful login or 2FA verification.
- **RefreshToken**: A long-lived opaque token stored server-side and in an HttpOnly cookie, used to obtain a new AccessToken without re-authentication.
- **Product**: A catalog item with name, description, price, stock, category, images, and optionally a sale price.
- **SalePrice**: The discounted selling price of a Product. Must be strictly less than OriginalPrice when active.
- **OriginalPrice**: The standard retail price of a Product before any discount.
- **Order**: A confirmed purchase record belonging to a user, containing items, totals, status, and shipping address.
- **ShippingAddress**: The delivery address captured at checkout and stored permanently with an Order.
- **OrderStatus**: An enum representing the lifecycle of an Order: Pending, Processing, Shipped, Delivered, Cancelled.
- **Wishlist**: A server-side collection of Products saved by a logged-in user for later purchase.
- **ProductQueryParams**: A set of URL parameters controlling server-side product listing: page, pageSize, search, categoryId, minPrice, maxPrice, sortBy, sortDir.
- **PaginatedResult**: A generic response wrapper containing items, totalCount, page, pageSize, and totalPages.
- **SkeletonLoader**: A placeholder UI component that mimics the shape of loading content, replacing full-page spinners.
- **EmptyState**: A branded UI component shown when a list (cart, wishlist, orders, search results) contains no items.
- **OrderTimeline**: A visual component showing the ordered sequence of OrderStatus values with the current status highlighted.
- **BestsellerWidget**: An admin dashboard widget ranking products by total units sold across all Delivered orders.
- **LowStockAlert**: An admin dashboard widget listing products whose Stock is at or below a configured threshold.
- **SalesReport**: A time-bounded aggregation of order revenue, order count, and top products, exportable to CSV.
- **ProductDescriptionEditor**: A structured key-value form that serializes to the existing JSON description format.
- **AdminSidebar**: The navigation sidebar in the admin layout.
- **i18n**: Internationalization system (i18next) with English and Arabic locale files.
- **RTL**: Right-to-left text direction used for the Arabic locale.
- **GetProductDto**: The DTO returned by public product endpoints, which must exclude all internal/soft-delete fields.
- **UserBehaviorEvent**: A database record tracking user interactions (product_view, add_to_cart, purchase) used by the recommendation engine and recently-viewed feature.
- **RecentlyViewedSection**: A UI component showing the last N distinct products the user has viewed, derived from UserBehaviorEvent records.
- **ProductComparisonPage**: A page allowing a user to compare up to 3 products side by side in a table.
- **UnifiedProductCard**: A single React component replacing the four existing product card variants.
- **BreadcrumbNav**: A hierarchical navigation aid showing the current page location.
- **SEOHead**: A React component that sets per-page document title and meta description using React's document head API.
- **robots.txt**: The file at the web root controlling search engine crawling behavior.
- **Admin**: A user with the "Admin" or "Manager" role, who has access to admin dashboard and management pages.
- **Customer**: A user with the "Customer" role, who uses the storefront.
- **Slug**: A URL-friendly identifier for a Product.
- **RowVersion**: EF Core optimistic concurrency token on Product — must never be exposed in public API responses.

---

## Requirements

---

### MUST HAVE — Critical for Production

---

### Requirement 1: JWT Refresh Token Mechanism

**User Story:** As a Customer or Admin, I want my session to remain active without being forcibly logged out every 15 minutes, so that I can shop, manage orders, and use the admin panel without constant interruption.

#### Acceptance Criteria

1. WHEN a user successfully authenticates (login, 2FA verification, or Google OAuth), THE AuthController SHALL issue both an AccessToken with a 15-minute expiry and a RefreshToken with a 7-day expiry.
2. THE AuthController SHALL store the RefreshToken as a cryptographically random 256-bit value in the database, associated with the user ID, issued-at timestamp, expiry timestamp, and a revoked flag.
3. THE AuthController SHALL deliver the RefreshToken to the client via an HttpOnly, Secure, SameSite=Strict cookie named `markety_refresh`.
4. WHEN the client calls `POST /api/auth/refresh` with a valid, non-expired, non-revoked RefreshToken cookie, THE AuthController SHALL issue a new AccessToken and rotate the RefreshToken (invalidate the old token and issue a new one with a fresh 7-day expiry).
5. IF the RefreshToken is expired, revoked, or not found, THEN THE AuthController SHALL return HTTP 401 and clear the `markety_refresh` cookie.
6. WHEN a user calls `POST /api/auth/logout`, THE AuthController SHALL revoke all active RefreshTokens for that user and clear the `markety_refresh` cookie.
7. THE frontend axios interceptor SHALL silently call `POST /api/auth/refresh` when an API response returns HTTP 401, then retry the original request once with the new AccessToken before propagating the error.
8. IF the silent refresh also returns HTTP 401, THEN THE frontend SHALL dispatch the existing `markety:auth-unauthorized` event to trigger logout.
9. WHERE a user has the "Admin" role and has successfully authenticated, THE AuthController SHALL issue RefreshTokens with the same 7-day lifetime as Customer tokens. RefreshTokens SHALL only be issued to authenticated users regardless of role.
10. FOR ALL valid AccessToken + RefreshToken pairs, a silent refresh cycle (AccessToken expires → call /api/auth/refresh → receive new AccessToken) SHALL produce a new AccessToken that contains the same user claims as the original.

---

### Requirement 2: Server-Side Product Pagination, Search, Filter, and Sort

**User Story:** As a Customer, I want the shop page to load quickly and allow me to filter, search, and sort products without loading the entire catalog, so that I can find items efficiently even when the catalog grows to thousands of products.

#### Acceptance Criteria

1. WHEN a client calls `GET /api/product` with query parameters, THE ProductController SHALL accept the following optional parameters: `page` (default 1), `pageSize` (default 20, max 100), `search` (string), `categoryId` (Guid), `minPrice` (decimal), `maxPrice` (decimal), `sortBy` (name|price|rating|newest|popular), `sortDir` (asc|desc, default asc).
2. THE ProductController SHALL return a PaginatedResult containing: items (array of GetProductDto), totalCount, page, pageSize, totalPages.
3. WHEN `search` is provided, THE ProductController SHALL filter products whose Name or Description contains the search term (case-insensitive).
4. WHEN `categoryId` is provided, THE ProductController SHALL return only products belonging to that category.
5. WHEN `minPrice` or `maxPrice` is provided, THE ProductController SHALL return only products whose Price falls within the specified range (inclusive).
6. WHEN `sortBy=price` and `sortDir=asc`, THE ProductController SHALL return products ordered by Price ascending.
7. WHEN `sortBy=price` and `sortDir=desc`, THE ProductController SHALL return products ordered by Price descending.
8. WHEN `sortBy=name`, THE ProductController SHALL return products ordered alphabetically by Name.
9. WHEN `sortBy=rating`, THE ProductController SHALL return products ordered by average review rating descending.
10. WHEN `sortBy=newest`, THE ProductController SHALL return products ordered by CreatedAt descending.
11. WHEN `sortBy=popular`, THE ProductController SHALL return products ordered by total sales volume (sum of OrderItem quantities for Delivered orders) descending.
12. THE ProductController SHALL apply all provided filters cumulatively (search AND category AND price range).
13. THE ProductController SHALL exclude soft-deleted products (IsDeleted=true) from all results.
14. IF `page` is less than 1 or `pageSize` is less than 1 or greater than 100, THEN THE ProductController SHALL return HTTP 400 with a descriptive error message.
15. THE frontend ShopPage SHALL replace client-side filtering with server-side API calls using the ProductQueryParams, updating the URL query string on every filter/sort/page change.
16. FOR ALL valid combinations of (page, pageSize, search, categoryId, minPrice, maxPrice, sortBy, sortDir), no product SHALL appear in more than one page of results for the same query.
17. FOR ALL valid filter parameters, every product returned SHALL satisfy all applied filter conditions simultaneously.
18. FOR ALL sort configurations, any two adjacent products in the result SHALL satisfy the sort comparison relation.

---

### Requirement 3: Real Sale Price and Original Price on Product

**User Story:** As an Admin, I want to set an actual discounted sale price on a product, so that the storefront shows a genuine discount instead of a fake hardcoded 10% markup.

#### Acceptance Criteria

1. THE Product model SHALL include two new optional decimal fields: `OriginalPrice` and `SalePrice`, stored with precision decimal(18,2).
2. WHEN `SalePrice` is set on a product, THE API SHALL enforce that `SalePrice` is strictly less than `OriginalPrice` and that both values are greater than zero; IF this constraint is violated, THEN THE ProductController SHALL return HTTP 400.
3. THE GetProductDto SHALL include `originalPrice` (nullable decimal) and `salePrice` (nullable decimal) fields.
4. THE MappingProfile SHALL be updated to map `OriginalPrice` and `SalePrice` directly from the Product model, and SHALL remove the hardcoded `oldPrice = price * 1.1` calculation.
5. THE GetProductDto SHALL NOT include an `oldPrice` field.
6. THE frontend product card and product details components SHALL display the sale price as the primary price and the original price as a crossed-out comparison price WHEN `salePrice` is not null.
7. THE admin product create and edit forms SHALL include optional `originalPrice` and `salePrice` input fields.
8. IF `salePrice` is null, THEN THE frontend SHALL display the `originalPrice` field without comparison styling (no crossed-out price or discount indicator); the `price` field SHALL be displayed as the regular selling price.
9. FOR ALL products with a non-null salePrice, the stored salePrice SHALL be strictly less than originalPrice.

---

### Requirement 4: Shipping Address Stored with Order

**User Story:** As a Customer, I want my delivery address to be permanently recorded with my order, so that order history correctly shows where each order was shipped.

#### Acceptance Criteria

1. THE Order model SHALL include the following shipping address fields: `ShippingStreet` (string, required), `ShippingCity` (string, required), `ShippingState` (string, nullable), `ShippingCountry` (string, required), `ShippingZipCode` (string, nullable), `ShippingPhone` (string, required).
2. WHEN a new order is created via `POST /api/order`, THE OrderController SHALL read the shipping address fields from the checkout request body and persist them on the Order record.
3. THE checkout flow SHALL allow the Customer to either enter a new address or select one of their saved UserAddress records; in either case the address SHALL be copied into the order's shipping fields at the time of creation.
4. THE GetOrderDto and the admin order detail response SHALL include all six shipping address fields.
5. IF any required shipping address field (street, city, country, phone) is absent from the checkout request, THEN THE OrderController SHALL return HTTP 400.
6. WHEN an order is retrieved by its owner or an Admin, THE API SHALL return the shipping address fields as they were at the time of order creation, regardless of any subsequent changes to the user's saved addresses.
7. FOR ALL orders created after this change is deployed, the ShippingStreet, ShippingCity, ShippingCountry, and ShippingPhone fields SHALL be non-null and non-empty.

---

### Requirement 5: Fix Hardcoded localhost:3000 in Password Reset

**User Story:** As a Customer who forgot their password, I want the reset email to contain a link that works in the deployed production environment, so that I can actually reset my password without the link being broken.

#### Acceptance Criteria

1. THE AuthController ForgotPassword endpoint SHALL construct the password reset URL using a configurable `AppSettings:FrontendBaseUrl` value from application configuration instead of a hardcoded `localhost:3000` string.
2. THE `appsettings.json` file SHALL include an `AppSettings:FrontendBaseUrl` key with an appropriate default value.
3. THE `.env.docker.example` file SHALL document the `FRONTEND_BASE_URL` environment variable that overrides this setting in Docker deployments.
4. WHEN the form is submitted, THE OrderController SHALL validate the user's identity and request before checking for `AppSettings:FrontendBaseUrl`; THE AuthController SHALL log a warning and return HTTP 500 only if the reset would otherwise proceed but the URL cannot be constructed due to missing configuration.

---

### Requirement 6: Fix GET /api/Product to Return DTOs Only

**User Story:** As a Security Engineer, I want the public product listing endpoint to return only safe DTO fields, so that internal data model fields (RowVersion, IsDeleted, DeletedBy, UpdatedBy, CreatedBy) are never exposed to anonymous callers.

#### Acceptance Criteria

1. THE `GET /api/product` endpoint SHALL be updated to return `IEnumerable<GetProductDto>` instead of raw `Product` entities.
2. THE GetProductDto SHALL NOT include any of the following fields: `RowVersion`, `IsDeleted`, `DeletedAt`, `DeletedBy`, `UpdatedBy`, `CreatedBy`, `UpdatedAt`.
3. THE GetProductDto SHALL include: `id`, `name`, `description`, `price`, `originalPrice`, `salePrice`, `slug`, `stock`, `categoryId`, `categoryName`, `imageUrl`, `sizes`, `additionalImages`, `averageRating`, `reviewCount`.
4. THE legacy `GET /api/product/GetProduct2` endpoint SHALL be removed as dead code.
5. WHEN an anonymous client calls `GET /api/product`, THE API SHALL return HTTP 200 with an array of GetProductDto objects.

---

### Requirement 7: Unified Cart Query Key

**User Story:** As a Developer, I want the cart data to be fetched only once per page load, so that there are no duplicate API calls degrading performance.

#### Acceptance Criteria

1. THE CustomerLayout component and the CartPage component SHALL both use the TanStack Query key `['cart']` for the cart query.
2. WHEN the CustomerLayout and CartPage are both mounted, TanStack Query SHALL reuse the same cached result for the cart without issuing duplicate HTTP requests.
3. THE CartPage SHALL not define its own separate `['cart', 'layout']` query key.

---

### Requirement 8: Fix OrderStatus Enum Typo with Database Migration

**User Story:** As a Developer, I want the OrderStatus enum and all persisted data to use the correctly spelled "Delivered" status, so that the codebase is consistent and professional.

#### Acceptance Criteria

1. THE `OrderStatus` enum in `OrderStatus.cs` SHALL contain exactly the values: `Pending`, `Processing`, `Shipped`, `Delivered`, `Cancelled` — with no misspellings.
2. A new EF Core migration SHALL be created that updates any existing database rows where Status equals the old misspelled value to `Delivered`.
3. THE migration SHALL be non-destructive: it SHALL update the integer or string enum value in-place without deleting any order records.
4. THE frontend order status labels, filters, and the OrderTimeline component SHALL reference `Delivered` (correctly spelled) in all code and i18n translation keys.

---

### Requirement 9: Dead Code Removal

**User Story:** As a Developer, I want the codebase to be free of dead code stubs and duplicate endpoints, so that the project is easier to maintain and new developers are not confused by unused artifacts.

#### Acceptance Criteria

1. THE `ReviewSummary.cs` model file SHALL be deleted from the Models directory.
2. THE `GET /api/product/GetProduct2` duplicate endpoint SHALL be removed from ProductController.
3. WHEN any code previously referenced `ReviewSummary.cs`, those references SHALL be removed or replaced with the correct in-memory or cached review summary mechanism. This check SHALL be performed regardless of whether any references currently exist, to ensure consistency.
4. THE project SHALL compile without errors after these removals.

---

### Requirement 10: Lazy Loading on All Product Images

**User Story:** As a Customer on a slow connection, I want product images to load only when they are about to enter the viewport, so that the initial page load is faster and data usage is reduced.

#### Acceptance Criteria

1. THE ProductCard, ProductDetailsPage, CartPage, WishlistPage, OrderDetailsPage, and RecommendationSection components SHALL render all `<img>` elements that display product images with the `loading="lazy"` attribute.
2. THE primary hero image on the ProductDetailsPage SHALL use `loading="eager"` since it is above the fold.
3. WHEN a browser that supports native lazy loading renders a product grid of 20 items, only the images in or near the viewport SHALL be requested from the server.

---

---

### SHOULD HAVE — Significant Quality Improvements

---

### Requirement 11: Price Range Filter on Shop Page

**User Story:** As a Customer, I want to filter products by a minimum and maximum price, so that I can narrow results to my budget without manually scanning all products.

#### Acceptance Criteria

1. THE ShopPage SHALL display a price range filter UI with two numeric inputs: minimum price and maximum price.
2. WHEN the Customer sets a minimum and/or maximum price and triggers a search, THE ShopPage SHALL pass `minPrice` and `maxPrice` as query parameters to the server-side product API.
3. THE ProductController SHALL return only products whose Price is greater than or equal to `minPrice` AND less than or equal to `maxPrice` when both are provided.
4. WHEN only `minPrice` is provided, THE ProductController SHALL apply only the lower bound filter.
5. WHEN only `maxPrice` is provided, THE ProductController SHALL apply only the upper bound filter.
6. IF `minPrice` is greater than `maxPrice`, THEN THE ProductController SHALL return HTTP 400.
7. FOR ALL valid price range inputs, every product in the response SHALL have a Price between minPrice and maxPrice (inclusive).

---

### Requirement 12: Sort Options on Shop Page

**User Story:** As a Customer, I want to sort products by price, name, rating, or newest arrival, so that I can find the most relevant or best-value products quickly.

#### Acceptance Criteria

1. THE ShopPage SHALL display a sort dropdown with the following options: Price: Low to High, Price: High to Low, Name: A–Z, Name: Z–A, Highest Rated, Newest, Most Popular.
2. WHEN the Customer selects a sort option, THE ShopPage SHALL ensure that the `sortBy` and `sortDir` parameters passed to the server-side product API correctly match the selected option; IF the parameters do not match the selection, THE ShopPage SHALL prevent the API call from being made.
3. THE selected sort option SHALL be reflected in the page URL query string so that the sort is preserved on page refresh.
4. FOR ALL sort configurations, any two adjacent products in the response SHALL satisfy the sort comparison relation for the selected field and direction.

---

### Requirement 13: Skeleton Loading Screens

**User Story:** As a Customer, I want to see skeleton placeholder cards while products and orders are loading, so that the page feels responsive and I can anticipate the layout before data arrives.

#### Acceptance Criteria

1. THE ShopPage SHALL display a grid of skeleton product cards (matching the dimensions of real product cards) WHILE the product API call is in-flight.
2. THE OrdersPage (customer) SHALL display skeleton order list rows WHILE the orders API call is in-flight.
3. THE AdminOrdersPage, AdminUsersPage, and AdminProductsPage SHALL display skeleton table rows WHILE their respective API calls are in-flight.
4. THE SkeletonLoader component SHALL be implemented as a reusable component parameterized by count and variant (card|row|table-row).
5. THE existing full-page LoadingOverlay spinner SHALL be retained only for full-page transitions (e.g., initial auth check) and SHALL NOT be used for data table or product grid loading states.
6. WHEN data loads successfully, THE skeleton placeholders SHALL be replaced by real content without a visible flash of unstyled content.

---

### Requirement 14: Professional Empty State Designs

**User Story:** As a Customer, I want to see a helpful, branded message when my cart, wishlist, or order history is empty, so that I understand the state and am guided towards taking an action.

#### Acceptance Criteria

1. WHEN the cart is empty, THE CartPage SHALL display an EmptyState component containing an illustrative icon, a heading, a short message, and a "Start Shopping" button that navigates to the shop page.
2. WHEN the wishlist is empty, THE WishlistPage SHALL display an EmptyState component with an icon, heading, message, and a "Browse Products" button.
3. WHEN the customer has no orders, THE OrdersPage SHALL display an EmptyState component with an icon, heading, message, and a "Shop Now" button.
4. WHEN a search query returns zero products, THE ShopPage SHALL display an EmptyState component with a message indicating no results were found for the search term and a "Clear Filters" action.
5. THE EmptyState component SHALL support both dark mode and light mode.
6. THE EmptyState component text SHALL be translated via i18n for both English and Arabic locales.

---

### Requirement 15: Order Tracking Timeline

**User Story:** As a Customer, I want to see a visual timeline showing the progression of my order's status, so that I know exactly where my order is in the fulfillment process.

#### Acceptance Criteria

1. THE OrderDetailsPage SHALL include an OrderTimeline component that displays the following statuses in order: Pending → Processing → Shipped → Delivered (with Cancelled as a terminal branch if applicable).
2. THE OrderTimeline SHALL visually distinguish completed statuses (highlighted/filled), the current status (active/pulsing), and future statuses (dimmed).
3. WHEN an order's status is Cancelled, THE OrderTimeline SHALL display the statuses up to the point of cancellation with a "Cancelled" indicator at the end.
4. THE OrderTimeline SHALL display each status step with a label translated via i18n.
5. THE OrderTimeline component SHALL render correctly in both LTR (English) and RTL (Arabic) layouts.

---

### Requirement 16: Server-Side Wishlist

**User Story:** As a Customer, I want my wishlist to be saved to my account so that it persists across devices and browser sessions, and is not lost when I clear local storage.

#### Acceptance Criteria

1. THE API SHALL expose the following endpoints under `/api/wishlist`: `GET /api/wishlist` (get current user's wishlist), `POST /api/wishlist/{productId}` (add a product), `DELETE /api/wishlist/{productId}` (remove a product).
2. THE WishlistController SHALL require authentication (`[Authorize]`) on all endpoints.
3. WHEN an authenticated user adds a product to their wishlist, THE WishlistController SHALL store the association in a new `WishlistItems` database table linking UserId and ProductId.
4. WHEN an authenticated user calls `GET /api/wishlist`, THE WishlistController SHALL return the list of products in their wishlist as an array of GetProductDto.
5. IF a user adds a product that is already in their wishlist, THE WishlistController SHALL return HTTP 200 without creating a duplicate entry.
6. IF a user removes a product not in their wishlist, THE WishlistController SHALL return HTTP 404.
7. THE frontend WishlistContext SHALL be updated to call the new API endpoints instead of reading from localStorage for authenticated users.
8. WHEN a guest user (unauthenticated) uses the wishlist, THE frontend SHALL continue to use localStorage as a fallback; WHEN the user subsequently logs in, THE frontend SHALL merge the localStorage wishlist into the server-side wishlist.
9. FOR ALL sequences of add and remove operations on a wishlist, the final server-side wishlist state SHALL match the state that would result from applying those operations in order.
10. FOR ALL add operations, calling GET /api/wishlist after the add SHALL include the added product.

---

### Requirement 17: Recently Viewed Products Section

**User Story:** As a Customer, I want to see the products I recently viewed displayed on relevant pages, so that I can quickly return to items I was considering.

#### Acceptance Criteria

1. THE API SHALL expose `GET /api/recommendation/recently-viewed` returning the last 10 distinct products the authenticated user has viewed, in reverse chronological order, as an array of GetProductDto.
2. THE RecommendationController SHALL derive recently-viewed data from `UserBehaviorEvent` records of type `product_view` for the authenticated user.
3. WHEN a user views a product (navigates to ProductDetailsPage), THE frontend SHALL fire a `product_view` UserBehaviorEvent to the existing behavior tracking endpoint.
4. THE HomePage and CartPage SHALL include a RecentlyViewedSection component that displays the recently viewed products WHEN the user is authenticated and has at least one viewed product. WHEN the user is authenticated but has not viewed any products, THE RecentlyViewedSection SHALL display an empty state message (e.g., "No recently viewed products yet").
5. WHEN the user has fewer than 10 recently viewed products, THE API SHALL return only the available records.
6. THE RecentlyViewedSection SHALL show a SkeletonLoader WHILE the API call is in-flight.
7. FOR ANY sequence of product view events, the recently-viewed list SHALL contain the most recently viewed unique products in reverse chronological order, with no duplicate products.

---

### Requirement 18: Low-Stock Inventory Alerts on Admin Dashboard

**User Story:** As an Admin, I want to see which products are running low on stock directly on my dashboard, so that I can restock them before they go out of stock and customers cannot order them.

#### Acceptance Criteria

1. THE AdminInsightsController SHALL expose `GET /api/admin/insights/low-stock?threshold={n}` returning products whose `Stock` is less than or equal to `n` (default threshold: 5).
2. THE Admin DashboardPage SHALL include a LowStockAlert widget displaying the count of low-stock products and a table listing their names, current stock levels, and direct edit links.
3. WHEN no products are below the threshold, THE LowStockAlert widget SHALL display a "All products sufficiently stocked" message.
4. THE threshold value SHALL be configurable by the Admin via a numeric input on the dashboard, with the selected value persisted in the browser's localStorage so it survives page refreshes.
5. THE LowStockAlert widget SHALL refresh automatically when the Admin navigates to the dashboard.
6. FOR ALL products where Stock <= threshold, those products SHALL appear in the low-stock response.

---

### Requirement 19: Actual Bestsellers Widget on Admin Dashboard

**User Story:** As an Admin, I want the "Top Products" widget on my dashboard to show products ranked by actual sales volume, so that I have accurate insight into what is selling best.

#### Acceptance Criteria

1. THE AdminInsightsController SHALL calculate bestsellers by summing `OrderItem.Quantity` for all OrderItems belonging to orders with status `Delivered`, grouped by ProductId.
2. THE BestsellerWidget response SHALL include: productId, productName, totalUnitsSold, totalRevenue, and imageUrl for the top N products (default N=5, configurable 1–20).
3. THE Admin DashboardPage SHALL replace the current price-sorted "Top Products" table with the BestsellerWidget data.
4. IF no delivered orders exist or all delivered orders contain zero-quantity items or only zero total sales, THE BestsellerWidget SHALL return an empty array and the dashboard SHALL display "No sales data yet."
5. FOR ANY two products A and B in the bestseller ranking, if totalUnitsSold(A) > totalUnitsSold(B) then rank(A) < rank(B).

---

### Requirement 20: Server-Side Pagination on Admin Pages

**User Story:** As an Admin, I want all admin list pages (orders, users, products) to use server-side pagination instead of loading all records at once, so that these pages remain fast and usable as the dataset grows.

#### Acceptance Criteria

1. THE `GET /api/order/admin` endpoint SHALL accept `page`, `pageSize`, `status` (filter), and `search` (filter on customer name or order ID) query parameters and return a PaginatedResult.
2. THE `GET /api/user` endpoint SHALL accept `page`, `pageSize`, and `search` (filter on name or email) query parameters and return a PaginatedResult.
3. THE `GET /api/product` paginated endpoint (implemented in Requirement 2) SHALL be used by the admin products page as well.
4. THE AdminOrdersPage, AdminUsersPage, and AdminProductsPage SHALL each display a pagination control (previous/next buttons with current page and total pages indicator).
5. THE default pageSize for admin list pages SHALL be 20.
6. FOR ALL admin list pages, the combination of all pages SHALL contain every record matching the active filters without duplication.

---

### Requirement 21: Fix i18n Gaps — Hardcoded English Strings

**User Story:** As an Arabic-speaking user, I want all UI text to appear in Arabic when the Arabic locale is selected, so that I have a fully localized experience with no English strings breaking through.

#### Acceptance Criteria

1. THE navbar user dropdown items "Profile" and "Settings" SHALL use i18n translation keys `nav.profile` and `nav.settings` instead of hardcoded English strings.
2. THE cart dropdown widget strings "View Full Cart" and "Quick Checkout" SHALL use translation keys `cart.viewFullCart` and `cart.quickCheckout`.
3. THE admin layout navigation items SHALL use i18n translation keys.
4. THE EmptyState component (from Requirement 14) texts SHALL use i18n translation keys.
5. THE OrderTimeline step labels (from Requirement 15) SHALL use i18n translation keys.
6. ALL new translation keys SHALL be present in both the English (`en`) and Arabic (`ar`) locale JSON files.
7. WHEN the user selects the Arabic locale, no UI text in the customer-facing navigation, cart widget, or status labels SHALL display in English.

---

### Requirement 22: Professional 404 Page

**User Story:** As a Customer who navigates to a non-existent URL, I want to see a friendly and branded error page instead of being silently redirected to the home page, so that I understand something went wrong and can navigate back.

#### Acceptance Criteria

1. THE React router configuration SHALL replace the current catch-all `<Navigate to="/" replace />` with a dedicated `NotFoundPage` component rendered at the wildcard route `*`.
2. THE NotFoundPage SHALL display: a 404 status indicator, a short message explaining the page was not found, a "Go to Home" button, and a "Go Back" button.
3. THE NotFoundPage SHALL be translated via i18n for both English and Arabic.
4. THE NotFoundPage SHALL support both dark mode and light mode.
5. WHEN a user navigates to any unknown route, THE browser URL SHALL remain unchanged (no redirect) and the NotFoundPage SHALL be displayed.

---

### Requirement 23: Phone Number and Postal Code Validation on Checkout

**User Story:** As a Developer, I want checkout form inputs to be validated for correct format before submission, so that invalid phone numbers and postal codes do not reach the backend and orders are not created with malformed contact data.

#### Acceptance Criteria

1. THE CheckoutPage form SHALL validate the phone number field against the pattern `^[+]?[0-9\s\-()]{7,20}$` before submission.
2. THE CheckoutPage form SHALL validate the ZIP/postal code field against the pattern `^[A-Z0-9\s\-]{3,10}$` (case-insensitive) before submission.
3. IF the phone number does not match the pattern, THE CheckoutPage SHALL display an inline validation error message in the user's current locale without submitting the form.
4. IF the postal code does not match the pattern, THE CheckoutPage SHALL display an inline validation error message without submitting the form.
5. THE backend OrderController SHALL also validate phone number and zip code formats on the server side and return HTTP 400 with field-specific error messages if invalid. WHEN validation failures occur and orders are accidentally created with invalid data, THE system SHALL implement monitoring to detect these cases and log them for manual review and potential reversal.
6. FOR ALL phone number strings that match the client-side pattern, the server-side validation SHALL also accept them.
7. FOR ALL phone number strings that do not match the client-side pattern, the server-side validation SHALL reject them.

---

### Requirement 24: Mobile-Friendly Admin Sidebar

**User Story:** As an Admin accessing the admin panel from a tablet or phone, I want a collapsible sidebar that I can open and close with a toggle button, so that the admin panel is usable on smaller screens.

#### Acceptance Criteria

1. THE AdminSidebar SHALL collapse to a hidden state on screens narrower than 768px by default.
2. THE AdminLayout SHALL render a hamburger menu button in the top navigation bar on screens narrower than 768px, which toggles the sidebar open and closed.
3. WHEN the sidebar is open on a mobile screen, it SHALL overlay the page content rather than pushing it, with a backdrop overlay that closes the sidebar when clicked.
4. WHEN a nav item in the sidebar is clicked, THE sidebar SHALL automatically close on all screen sizes.
5. THE sidebar toggle state SHALL NOT persist across page navigations.

---

---

### NICE TO HAVE — Polish and Extra Features

---

### Requirement 25: Product Comparison

**User Story:** As a Customer, I want to select up to 3 products and view them side by side in a comparison table, so that I can make a more informed purchase decision.

#### Acceptance Criteria

1. THE product listing pages (ShopPage, search results) SHALL display a "Compare" checkbox or button on each ProductCard.
2. THE frontend SHALL maintain a comparison list of up to 3 selected products in React state (no server-side storage required).
3. WHEN 2 or more products are selected for comparison, THE frontend SHALL display a sticky comparison bar at the bottom of the screen showing the selected product thumbnails and a "Compare Now" button.
4. WHEN the Customer clicks "Compare Now" and the comparison list contains 2 or more products, THE frontend SHALL navigate to a ProductComparisonPage. IF the comparison list is empty, THE "Compare Now" button SHALL be disabled and navigation to ProductComparisonPage SHALL be prevented.
5. THE ProductComparisonPage SHALL display a table with one column per selected product (2–3 columns) and one row per attribute: image, name, price, salePrice, category, rating, stock availability, sizes.
6. IF a Customer attempts to add a 4th product to the comparison list, THE frontend SHALL display a toast notification informing them that the maximum of 3 products can be compared at once.
7. THE Customer SHALL be able to remove a product from the comparison from the comparison bar or the comparison table.
8. THE ProductComparisonPage SHALL be translated via i18n for both English and Arabic.

---

### Requirement 26: Sales Reports with Date Range Filter and CSV Export

**User Story:** As an Admin, I want to generate sales reports filtered by date range and export them as CSV, so that I can analyze revenue trends and share data with stakeholders.

#### Acceptance Criteria

1. THE AdminInsightsController SHALL expose `GET /api/admin/insights/sales-report?from={date}&to={date}` returning: totalRevenue, totalOrders, totalUnitsSold, averageOrderValue, topProducts (array of {productName, unitsSold, revenue}), and dailyBreakdown (array of {date, revenue, orderCount}).
2. THE report SHALL include only orders with status `Delivered` within the specified date range (inclusive).
3. THE Admin DashboardPage or a dedicated SalesReportPage SHALL include a date range picker (from/to) and a "Generate Report" button.
4. WHEN the Admin clicks "Export CSV", THE frontend SHALL download a CSV file with columns: Date, OrderCount, Revenue, AverageOrderValue.
5. THE CSV export SHALL be generated client-side from the report data (no additional API call required).
6. IF the `from` date is after the `to` date, THEN THE API SHALL return HTTP 400.
7. FOR ALL date ranges, the sum of dailyBreakdown revenue values SHALL equal the totalRevenue in the same response.
8. THE CSV round-trip property SHALL hold: for any report data, parsing the exported CSV SHALL produce the same rows as the dailyBreakdown array.

---

### Requirement 27: Product Description Structured Editor

**User Story:** As an Admin, I want a structured key-value form for entering product descriptions instead of a raw JSON textarea, so that I can create rich product descriptions without needing to know JSON syntax.

#### Acceptance Criteria

1. THE admin product create and edit forms SHALL replace the raw JSON textarea for the description field with a ProductDescriptionEditor component.
2. THE ProductDescriptionEditor SHALL present a list of key-value rows, each with a text input for the key (e.g., "Material") and a text input for the value (e.g., "Gold-plated silver").
3. THE Admin SHALL be able to add new rows and remove existing rows in the ProductDescriptionEditor.
4. WHEN the form is submitted, THE ProductDescriptionEditor SHALL serialize the key-value pairs to a valid JSON object string matching the existing product description format. IF serialization fails due to invalid characters or malformed input, THE editor SHALL fall back to submitting the content as a plain text string rather than blocking form submission.
5. WHEN an existing product with a JSON description is loaded into the edit form, THE ProductDescriptionEditor SHALL parse the JSON and pre-populate the key-value rows. Parsing SHALL only occur when a product is loaded; the editor SHALL NOT attempt to parse or populate rows when no product is loaded.
6. IF the existing description is a plain text string (non-JSON), THE ProductDescriptionEditor SHALL display it in a single "Description" row.
7. FOR ALL valid key-value inputs, the round-trip property SHALL hold: serialize(pairs) → deserialize → pairs (producing the same set of key-value entries).

---

### Requirement 28: Bulk Operations on Admin Pages

**User Story:** As an Admin, I want to select multiple products or orders and perform a bulk action on them, so that repetitive management tasks can be done efficiently without acting on each item one at a time.

#### Acceptance Criteria

1. THE AdminProductsPage SHALL include a checkbox column; WHEN the Admin selects 2 or more products, a "Bulk Delete" button SHALL appear.
2. WHEN the Admin clicks "Bulk Delete" and confirms the action, THE ProductController SHALL soft-delete all selected products in a single database transaction. IF the transaction fails, THE system SHALL automatically retry once; if the retry also fails, THE system SHALL fall back to processing items individually and report partial success/failure results.
3. THE AdminOrdersPage SHALL include a checkbox column; WHEN the Admin selects 2 or more orders, a "Bulk Update Status" dropdown SHALL appear.
4. WHEN the Admin selects a target status and confirms, THE OrderController SHALL update the status of all selected orders in a single database transaction.
5. IF any product or order in a bulk operation fails validation, THE API SHALL return HTTP 207 Multi-Status with a per-item result indicating which succeeded and which failed. IF all items succeed, THE API SHALL return HTTP 200.
6. THE bulk delete and bulk update actions SHALL require Admin role authorization.
7. FOR ALL bulk delete operations of N products, exactly N products SHALL no longer be retrievable from the public product API after the operation.

---

### Requirement 29: Unified Product Card Component

**User Story:** As a Developer, I want a single, configurable ProductCard component that replaces the four existing card variants (ProductCard, SimpleProductCard, TemplateProductCard, BestsellerProductCard), so that product card UI changes only need to be made in one place.

#### Acceptance Criteria

1. THE codebase SHALL contain a single `UnifiedProductCard` component that accepts a `variant` prop with values: `default`, `simple`, `bestseller`.
2. THE UnifiedProductCard SHALL render all features present in the existing card variants: product image with lazy loading, product name, price (with sale price if applicable), rating stars, add-to-cart button, wishlist toggle, and compare checkbox.
3. ALL pages that currently import `ProductCard`, `SimpleProductCard`, `TemplateProductCard`, or `BestsellerProductCard` SHALL be updated to import `UnifiedProductCard`.
4. THE four legacy card component files SHALL be deleted after the migration.
5. THE UnifiedProductCard SHALL support both dark mode and light mode.
6. THE UnifiedProductCard SHALL display the compare checkbox introduced in Requirement 25.

---

### Requirement 30: Breadcrumb Navigation on Shop Page

**User Story:** As a Customer, I want to see a breadcrumb showing "Home > Shop > {Category}" when browsing a filtered category, so that I can easily navigate back to broader levels.

#### Acceptance Criteria

1. THE ShopPage SHALL render a BreadcrumbNav component below the page header.
2. WHEN no category filter is active, THE BreadcrumbNav SHALL display: Home > Shop.
3. WHEN a category filter is active, THE BreadcrumbNav SHALL display: Home > Shop > {CategoryName}.
4. Each segment of THE BreadcrumbNav SHALL be a clickable link navigating to the corresponding page.
5. THE BreadcrumbNav SHALL use structured data (`schema.org/BreadcrumbList`) to assist search engine indexing.
6. THE BreadcrumbNav labels SHALL be translated via i18n.

---

### Requirement 31: Per-Page SEO Title and Meta Description

**User Story:** As a Product Owner, I want each page of the storefront to have a descriptive HTML title and meta description, so that search engines can accurately index and present each page in search results.

#### Acceptance Criteria

1. THE frontend SHALL use a `SEOHead` component (using `document.title` and a meta description tag) to set per-page title and description.
2. THE following pages SHALL set specific titles and descriptions:
   - HomePage: title "Markety — Luxury Jewellery & Fashion", description summarizing the store.
   - ShopPage: title "Shop — Markety", or "Shop {CategoryName} — Markety" when a category is selected.
   - ProductDetailsPage: title "{ProductName} — Markety".
   - CartPage: title "Your Cart — Markety".
   - OrdersPage: title "My Orders — Markety".
   - ProfilePage: title "My Profile — Markety".
   - Auth pages: title "Sign In — Markety", "Create Account — Markety", etc.
3. THE robots.txt file SHALL be updated to disallow crawling of `/admin/` and `/api/` paths.
4. THE SEOHead component SHALL update the document title dynamically when the user navigates between pages without a full page reload.

---

### Requirement 32: Remove Unused Dependencies

**User Story:** As a Developer, I want the package.json to contain only used dependencies, so that install times are shorter and there is no confusion about what libraries the project actually depends on.

#### Acceptance Criteria

1. THE `underscore` package SHALL be removed from `markety-frontend/package.json` dependencies.
2. WHEN `npm install` is run after this change, the `underscore` package SHALL NOT be present in `node_modules`.
3. THE frontend application SHALL compile and run without errors after the removal.

---

### Requirement 33: TypeScript Upgrade to 5.x

**User Story:** As a Developer, I want the frontend to use TypeScript 5.x for full compatibility with React 19 types and access to modern TypeScript features, so that type checking is accurate and the development experience is improved.

#### Acceptance Criteria

1. THE `markety-frontend/package.json` SHALL declare `typescript` version `^5.4.0` or higher in devDependencies.
2. THE `markety-frontend/tsconfig.json` SHALL be updated as necessary to use TypeScript 5 compiler options.
3. AFTER the upgrade, `npm run build` SHALL complete without TypeScript type errors.
4. ALL existing TypeScript code in the frontend SHALL remain valid under the new TypeScript version with no suppressions added.

---

## Correctness Properties Summary

The following table summarizes the requirements that have testable correctness properties suitable for property-based testing:

| Requirement | Property Type | Description |
|---|---|---|
| Req 1: JWT Refresh | Round-trip | login → access token → refresh → new access token contains same claims |
| Req 2: Pagination | Invariant | No product appears in more than one page for the same query |
| Req 2: Filter | Invariant | Every returned product satisfies all applied filter conditions |
| Req 2: Sort | Invariant | Adjacent products satisfy the sort comparison relation |
| Req 3: Sale Price | Invariant | salePrice < originalPrice whenever salePrice is non-null |
| Req 4: Shipping Address | Round-trip | Create order with address → retrieve order → address fields match |
| Req 11: Price Filter | Invariant | All returned products have price within [minPrice, maxPrice] |
| Req 12: Sort Options | Invariant | Adjacent products satisfy sort relation for all sort configurations |
| Req 16: Wishlist | Round-trip | add → GET → product present; remove → GET → product absent |
| Req 17: Recently Viewed | Ordering invariant | List contains most recently viewed unique products in reverse order |
| Req 18: Low-Stock | Invariant | All products with stock <= threshold appear in the alert list |
| Req 19: Bestsellers | Ordering invariant | rank(A) < rank(B) whenever totalUnitsSold(A) > totalUnitsSold(B) |
| Req 20: Admin Pagination | Invariant | All pages combined contain all matching records without duplication |
| Req 23: Phone Validation | Error conditions | All pattern-matching inputs accepted; all non-matching inputs rejected |
| Req 26: Sales Report | Invariant | Sum of daily revenue equals total revenue |
| Req 26: CSV Export | Round-trip | Parse exported CSV produces same data as source report |
| Req 27: Description Editor | Round-trip | serialize(pairs) → deserialize → same key-value pairs |
| Req 28: Bulk Delete | Invariant | Exactly N products deleted are no longer retrievable |
