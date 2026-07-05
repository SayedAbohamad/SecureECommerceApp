import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import App from './App';
import { AuthProvider } from './contexts/AuthContext';
import { WishlistProvider } from './contexts/WishlistContext';
import { LanguageProvider } from './contexts/LanguageContext';
import { ThemeProvider } from './contexts/ThemeContext';

// GoogleAuthButton (rendered by both LoginPage and RegisterPage) calls
// authApi.getGoogleConfig() on mount. Stub it so this smoke test never makes
// a real network request.
jest.mock('./api/auth', () => {
  const actual = jest.requireActual('./api/auth');
  return {
    ...actual,
    authApi: {
      ...actual.authApi,
      getGoogleConfig: jest.fn().mockResolvedValue({ enabled: false, clientId: '' }),
    },
  };
});

// CustomerLayout is statically (non-lazily) imported by AppRouter, so its
// module graph loads eagerly regardless of which route is active. That graph
// pulls in the ChatbotWidget -> sweetalert2 chain, which is slow to parse and
// logs harmless "Could not parse CSS stylesheet" jsdom warnings. Since these
// tests never exercise the "/" storefront route, stub it out to keep the
// smoke test fast and quiet.
jest.mock('./layouts/CustomerLayout', () => ({
  CustomerLayout: () => null,
}));

// This mirrors the provider tree that src/index.tsx wraps <App/> with (minus
// BrowserRouter, which we swap for MemoryRouter so the test controls the route).
// The customer storefront routes ("/") render CustomerLayout -> HomePage,
// which pull in the jQuery/WOW.js powered legacy template scripts and fetch
// live product/category data on mount, making them too heavy/brittle for a
// smoke test. The standalone /login and /register routes render outside
// CustomerLayout and don't fetch anything besides the (mocked) Google config,
// so they give a real, deterministic signal that the router + full provider
// tree renders without crashing.
const renderApp = (initialEntries: string[]) => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={initialEntries}>
        <ThemeProvider>
          <LanguageProvider>
            <AuthProvider>
              <WishlistProvider>
                <App />
              </WishlistProvider>
            </AuthProvider>
          </LanguageProvider>
        </ThemeProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

describe('App', () => {
  it('renders the login page without crashing for an unauthenticated visitor', async () => {
    renderApp(['/login']);

    expect(await screen.findByText('Sign in to continue', {}, { timeout: 10000 })).toBeInTheDocument();
    expect(screen.getByText('Welcome to')).toBeInTheDocument();
  });

  it('renders the register page for a different route, proving the router works', async () => {
    renderApp(['/register']);

    expect(await screen.findByText('Create your account', {}, { timeout: 10000 })).toBeInTheDocument();
  });
});
