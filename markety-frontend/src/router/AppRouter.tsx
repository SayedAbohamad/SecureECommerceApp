import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { CustomerLayout } from '../layouts/CustomerLayout';
import { ProtectedRoute } from '../components/common/ProtectedRoute';
import { LoadingOverlay } from '../components/common/LoadingOverlay';

const HomePage = lazy(() => import('../modules/customer/pages/HomePage').then((m) => ({ default: m.HomePage })));
const ShopPage = lazy(() => import('../modules/customer/pages/ShopPage').then((m) => ({ default: m.ShopPage })));
const ProductDetailsPage = lazy(() =>
  import('../modules/customer/pages/ProductDetailsPage').then((m) => ({ default: m.ProductDetailsPage })),
);
const CartPage = lazy(() => import('../modules/customer/pages/CartPage').then((m) => ({ default: m.CartPage })));
const CheckoutPage = lazy(() =>
  import('../modules/customer/pages/CheckoutPage').then((m) => ({ default: m.CheckoutPage })),
);
const ContactPage = lazy(() => import('../modules/customer/pages/ContactPage').then((m) => ({ default: m.ContactPage })));
const CustomerOrdersPage = lazy(() =>
  import('../modules/customer/pages/OrdersPage').then((m) => ({ default: m.OrdersPage })),
);
const OrderDetailsPage = lazy(() =>
  import('../modules/customer/pages/OrderDetailsPage').then((m) => ({ default: m.OrderDetailsPage })),
);
const WishlistPage = lazy(() => import('../modules/customer/pages/WishlistPage').then((m) => ({ default: m.WishlistPage })));
const ProfilePage = lazy(() => import('../modules/customer/pages/ProfilePage').then((m) => ({ default: m.ProfilePage })));
const SettingsPage = lazy(() => import('../modules/customer/pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const NotificationsPage = lazy(() =>
  import('../modules/customer/pages/NotificationsPage').then((m) => ({ default: m.NotificationsPage })),
);
const SupportTicketsPage = lazy(() =>
  import('../modules/customer/pages/SupportTicketsPage').then((m) => ({ default: m.SupportTicketsPage })),
);
const SupportTicketDetailPage = lazy(() =>
  import('../modules/customer/pages/SupportTicketDetailPage').then((m) => ({ default: m.SupportTicketDetailPage })),
);

const LoginPage = lazy(() => import('../modules/auth/LoginPage').then((m) => ({ default: m.LoginPage })));
const RegisterPage = lazy(() => import('../modules/auth/RegisterPage').then((m) => ({ default: m.RegisterPage })));
const ForgotPasswordPage = lazy(() =>
  import('../modules/auth/ForgotPasswordPage').then((m) => ({ default: m.ForgotPasswordPage })),
);
const ResetPasswordPage = lazy(() =>
  import('../modules/auth/ResetPasswordPage').then((m) => ({ default: m.ResetPasswordPage })),
);

const NotFoundPage = lazy(() =>
  import('../modules/customer/pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage })),
);

const AdminLayout = lazy(() => import('../layouts/AdminLayout').then((m) => ({ default: m.AdminLayout })));
const DashboardPage = lazy(() => import('../modules/admin/pages/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const CategoriesPage = lazy(() =>
  import('../modules/admin/pages/CategoriesPage').then((m) => ({ default: m.CategoriesPage })),
);
const ProductsPage = lazy(() => import('../modules/admin/pages/ProductsPage').then((m) => ({ default: m.ProductsPage })));
const AdminOrdersPage = lazy(() => import('../modules/admin/pages/OrdersPage').then((m) => ({ default: m.OrdersPage })));
const UsersPage = lazy(() => import('../modules/admin/pages/UsersPage').then((m) => ({ default: m.UsersPage })));
const PromoCodesPage = lazy(() =>
  import('../modules/admin/pages/PromoCodesPage').then((m) => ({ default: m.PromoCodesPage })),
);
const SupportInboxPage = lazy(() =>
  import('../modules/admin/pages/SupportInboxPage').then((m) => ({ default: m.SupportInboxPage })),
);
const HoneypotAnalyticsPage = lazy(() =>
  import('../modules/admin/pages/HoneypotAnalyticsPage').then((m) => ({ default: m.HoneypotAnalyticsPage })),
);
const SecurityHealthPage = lazy(() =>
  import('../modules/admin/pages/SecurityHealthPage').then((m) => ({ default: m.SecurityHealthPage })),
);

export const AppRouter = () => {
  return (
    <Suspense fallback={<LoadingOverlay />}>
      <Routes>
        <Route path="/" element={<CustomerLayout />}>
          <Route index element={<HomePage />} />
          <Route path="shop" element={<ShopPage />} />
          <Route path="product/:id" element={<ProductDetailsPage />} />
          <Route path="cart" element={<CartPage />} />
          <Route path="wishlist" element={<WishlistPage />} />
          <Route path="checkout" element={<CheckoutPage />} />
          <Route path="contact" element={<ContactPage />} />
          <Route path="orders" element={<CustomerOrdersPage />} />
          <Route path="orders/:id" element={<OrderDetailsPage />} />
          <Route path="profile" element={<ProfilePage />} />
          <Route path="profile/notifications" element={<NotificationsPage />} />
          <Route path="support" element={<SupportTicketsPage />} />
          <Route path="support/:id" element={<SupportTicketDetailPage />} />
          <Route path="settings" element={<SettingsPage />} />
        </Route>

        <Route
          path="/admin"
          element={
            <ProtectedRoute roles={['Admin', 'Manager']}>
              <AdminLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<DashboardPage />} />
          <Route path="categories" element={
            <ProtectedRoute roles={['Admin']}>
              <CategoriesPage />
            </ProtectedRoute>
          } />
          <Route path="products" element={
            <ProtectedRoute roles={['Admin']}>
              <ProductsPage />
            </ProtectedRoute>
          } />
          <Route path="orders" element={<AdminOrdersPage />} />
          <Route path="users" element={<UsersPage />} />
          <Route path="support" element={<SupportInboxPage />} />
          <Route path="promo-codes" element={
            <ProtectedRoute roles={['Admin']}>
              <PromoCodesPage />
            </ProtectedRoute>
          } />
          <Route path="honeypot" element={
            <ProtectedRoute roles={['Admin']}>
              <HoneypotAnalyticsPage />
            </ProtectedRoute>
          } />
          <Route path="security-health" element={
            <ProtectedRoute roles={['Admin']}>
              <SecurityHealthPage />
            </ProtectedRoute>
          } />
        </Route>

        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  );
};
