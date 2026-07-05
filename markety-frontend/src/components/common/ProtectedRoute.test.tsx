import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from './ProtectedRoute';
import { AuthContext } from '../../contexts/AuthContext';
import { AuthUser } from '../../types';

const buildAuthValue = (overrides: {
  user?: AuthUser | null;
  loading?: boolean;
}) => {
  const user = overrides.user ?? null;
  return {
    user,
    token: user ? 'fake-token' : null,
    loading: overrides.loading ?? false,
    login: jest.fn(),
    googleLogin: jest.fn(),
    verify2FA: jest.fn(),
    register: jest.fn(),
    logout: jest.fn(),
    refreshCurrentUser: jest.fn(),
    requestPasswordChange: jest.fn(),
    confirmPasswordChange: jest.fn(),
    requestEmailChange: jest.fn(),
    verifyOldEmail: jest.fn(),
    sendNewOtp: jest.fn(),
    confirmEmailChange: jest.fn(),
    updateProfile: jest.fn(),
    toggleTwoFactor: jest.fn(),
    resend2FA: jest.fn(),
    hasRole: (role: string) => Boolean(user?.roles.map((r) => r.toLowerCase()).includes(role.toLowerCase())),
    requestAccountDeletion: jest.fn(),
    confirmAccountDeletion: jest.fn(),
  };
};

const renderProtected = (
  authValue: ReturnType<typeof buildAuthValue>,
  roles?: string[],
) =>
  render(
    <AuthContext.Provider value={authValue}>
      <MemoryRouter initialEntries={['/admin']}>
        <Routes>
          <Route
            path="/admin"
            element={
              <ProtectedRoute roles={roles}>
                <div>Admin content</div>
              </ProtectedRoute>
            }
          />
          <Route path="/login" element={<div>Login page</div>} />
          <Route path="/" element={<div>Home page</div>} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );

describe('ProtectedRoute', () => {
  it('shows a loading state while auth is resolving', () => {
    renderProtected(buildAuthValue({ loading: true }));

    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.queryByText('Admin content')).not.toBeInTheDocument();
  });

  it('redirects unauthenticated users to the login page', () => {
    renderProtected(buildAuthValue({ user: null }));

    expect(screen.getByText('Login page')).toBeInTheDocument();
    expect(screen.queryByText('Admin content')).not.toBeInTheDocument();
  });

  it('redirects authenticated users without the required role to home', () => {
    const user: AuthUser = { id: '1', fullName: 'Jane', email: 'jane@test.com', roles: ['Customer'] };

    renderProtected(buildAuthValue({ user }), ['Admin']);

    expect(screen.getByText('Home page')).toBeInTheDocument();
    expect(screen.queryByText('Admin content')).not.toBeInTheDocument();
  });

  it('renders the protected content for a user with the required role', () => {
    const user: AuthUser = { id: '1', fullName: 'Admin User', email: 'admin@test.com', roles: ['Admin'] };

    renderProtected(buildAuthValue({ user }), ['Admin']);

    expect(screen.getByText('Admin content')).toBeInTheDocument();
  });

  it('renders the protected content when no roles are required', () => {
    const user: AuthUser = { id: '1', fullName: 'Jane', email: 'jane@test.com', roles: ['Customer'] };

    renderProtected(buildAuthValue({ user }));

    expect(screen.getByText('Admin content')).toBeInTheDocument();
  });
});
