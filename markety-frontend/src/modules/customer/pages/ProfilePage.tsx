import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../../hooks/useAuth';
import { useWishlist } from '../../../hooks/useWishlist';
import { orderApi, addressApi, UserAddress } from '../../../api';
import { OrderSummary } from '../../../types/order';
import { formatCurrencyEGP } from '../../../utils/currency';
import { formatDate, formatDateTime } from '../../../utils/date';
import { RecommendationSection } from '../../../components/common/RecommendationSection';

export const ProfilePage = () => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { wishlist } = useWishlist();
  const navigate = useNavigate();
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [addresses, setAddresses] = useState<UserAddress[]>([]);
  const [loading, setLoading] = useState(true);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [favoriteCategory, setFavoriteCategory] = useState<string>(t('profile.loadingEllipsis'));

  useEffect(() => {
    let isMounted = true;
    const loadData = async () => {
      setLoading(true);
      try {
        const [ordersData, favCat, addrData] = await Promise.all([
          orderApi.getMine(),
          orderApi.getFavoriteCategory(),
          addressApi.getAll()
        ]);
        if (isMounted) {
          setOrders(ordersData);
          setFavoriteCategory(favCat);
          setAddresses(addrData);
        }
      } catch (error) {
        if (isMounted) {
          setOrdersError(t('profile.unableToLoad'));
          setFavoriteCategory(t('profile.notAvailable'));
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    loadData();
    return () => {
      isMounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const defaultAddress = useMemo(() => addresses.find(a => a.isDefault), [addresses]);

  const totalOrders = orders.length;
  const totalSpent = useMemo(
    () => orders.reduce((sum, order) => sum + (order.totalAmount || 0), 0),
    [orders],
  );
  const wishlistCount = wishlist.length;

  if (!user) {
    return (
      <div className="container py-5 text-center">
        <h2 className="text-primary mb-3">{t('profile.accessHeading')}</h2>
        <p className="text-muted mb-4">{t('profile.accessCopy')}</p>
        <button className="btn btn-primary btn-lg" onClick={() => navigate('/login', { state: { from: '/profile' } })}>
          {t('profile.loginToContinue')}
        </button>
      </div>
    );
  }

  const memberSince = formatDate(user.createdAt);
  const lastLogin = formatDateTime(user.lastLogin);
  const accountType = user.roles?.[0] ?? t('profile.customer');

  return (
    <div className="container py-5">
        <div className="card border-0 shadow-sm mb-4 overflow-hidden">
          <div className="card-body p-4 bg-white">
            <div className="row align-items-center gy-3">
              <div className="col-lg-7 d-flex align-items-center gap-3">
                <div className="rounded-circle d-flex align-items-center justify-content-center bg-primary text-white" style={{ width: 90, height: 90 }}>
                  <span className="fs-2 fw-bold">{user.fullName?.charAt(0) ?? 'U'}</span>
                </div>
                <div>
                  <h2 className="mb-1 fw-bold">{user.fullName}</h2>
                  <p className="mb-1 text-muted">{user.email}</p>
                  <p className="mb-0 small text-muted">{t('profile.memberSince', { date: memberSince })}</p>
                </div>
              </div>
              <div className="col-lg-5">
                <div className="row g-3 text-center">
                  <div className="col-4">
                    <div className="p-3 rounded-3 border bg-light">
                      <div className="fs-5 fw-bold">{loading ? '--' : totalOrders}</div>
                      <div className="small text-muted">{t('profile.totalOrders')}</div>
                    </div>
                  </div>
                  <div className="col-4">
                    <div className="p-3 rounded-3 border bg-light">
                      <div className="fs-5 fw-bold">{wishlistCount}</div>
                      <div className="small text-muted">{t('profile.wishlistItems')}</div>
                    </div>
                  </div>
                  <div className="col-4">
                    <div className="p-3 rounded-3 border bg-light">
                      <div className="fs-5 fw-bold">{loading ? '--' : formatCurrencyEGP(totalSpent)}</div>
                      <div className="small text-muted">{t('profile.totalSpent')}</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="row g-4">
          <div className="col-xl-8">
            <div className="card border-0 shadow-sm">
              <div className="card-body p-4">
                <div className="d-flex align-items-start justify-content-between flex-wrap gap-3 mb-4">
                  <div>
                    <h4 className="fw-bold mb-1">{t('profile.profileInformation')}</h4>
                    <p className="text-muted mb-0">{t('profile.profileInformationCopy')}</p>
                  </div>
                  <button className="btn btn-outline-primary" onClick={() => navigate('/settings')}>
                    {t('profile.editProfile')}
                  </button>
                </div>

                <div className="row g-3">
                  <div className="col-sm-6">
                    <div className="p-3 rounded-3 bg-light">
                      <div className="text-muted small text-uppercase fw-semibold mb-2">{t('profile.fullName')}</div>
                      <div className="fw-semibold">{user.fullName}</div>
                    </div>
                  </div>
                  <div className="col-sm-6">
                    <div className="p-3 rounded-3 bg-light">
                      <div className="text-muted small text-uppercase fw-semibold mb-2">{t('profile.emailAddress')}</div>
                      <div className="fw-semibold">{user.email}</div>
                    </div>
                  </div>
                  <div className="col-sm-6">
                    <div className="p-3 rounded-3 bg-light">
                      <div className="text-muted small text-uppercase fw-semibold mb-2">{t('profile.phoneNumber')}</div>
                      <div className="fw-semibold">{user.phoneNumber || t('profile.notProvided')}</div>
                    </div>
                  </div>
                  <div className="col-sm-6">
                    <div className="p-3 rounded-3 bg-light">
                      <div className="text-muted small text-uppercase fw-semibold mb-2">{t('profile.dateOfBirth')}</div>
                      <div className="fw-semibold">{user.dateOfBirth ? formatDate(user.dateOfBirth) : t('profile.notProvided')}</div>
                    </div>
                  </div>
                  <div className="col-12">
                    <div className="p-3 rounded-3 bg-primary-subtle bg-opacity-10 border border-primary border-opacity-10">
                      <div className="text-primary small text-uppercase fw-bold mb-2">
                        <i className="fas fa-truck me-2" />{t('profile.primaryShippingAddress')}
                      </div>
                      <div className="fw-bold fs-5">{defaultAddress ? `${defaultAddress.street}, ${defaultAddress.city}` : (user.address || t('profile.noAddressSaved'))}</div>
                      {defaultAddress && <div className="text-muted small mt-1">{defaultAddress.state} {defaultAddress.zipCode}, {defaultAddress.country}</div>}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="card border-0 shadow-sm mt-4">
              <div className="card-body p-4 d-flex align-items-center justify-content-between cursor-pointer" style={{ cursor: 'pointer' }} onClick={() => navigate('/profile/notifications')}>
                <div>
                  <h5 className="fw-semibold mb-1">{t('profile.myNotifications')}</h5>
                  <p className="small text-muted mb-0">{t('profile.myNotificationsCopy')}</p>
                </div>
                <div className="rounded-circle bg-primary text-white d-flex align-items-center justify-content-center" style={{ width: 40, height: 40 }}>
                  <i className="fas fa-bell" />
                </div>
              </div>
            </div>

            <div className="card border-0 shadow-sm mt-4">
              <div className="card-body p-4 d-flex align-items-center justify-content-between cursor-pointer" style={{ cursor: 'pointer' }} onClick={() => navigate('/support')}>
                <div>
                  <h5 className="fw-semibold mb-1">{t('profile.mySupportTickets')}</h5>
                  <p className="small text-muted mb-0">{t('profile.mySupportTicketsCopy')}</p>
                </div>
                <div className="rounded-circle bg-warning text-white d-flex align-items-center justify-content-center" style={{ width: 40, height: 40 }}>
                  <i className="fas fa-headset" />
                </div>
              </div>
            </div>

            <div className="card border-0 shadow-sm mt-4">
              <div className="card-body p-4">
                <h5 className="fw-semibold mb-3">{t('profile.securityInformation')}</h5>
                <div className="row g-3">
                  <div className="col-sm-6">
                    <div className="p-3 rounded-3 bg-light">
                      <div className="text-muted small text-uppercase fw-semibold mb-2">{t('profile.twoFactorAuthentication')}</div>
                      <div className="fw-semibold">{user.twoFactorEnabled ? t('profile.enabled') : t('profile.disabled')}</div>
                    </div>
                  </div>
                  <div className="col-sm-12">
                    <div className="p-3 rounded-3 bg-light">
                      <div className="text-muted small text-uppercase fw-semibold mb-2">{t('profile.lastLogin')}</div>
                      <div className="fw-semibold">{lastLogin}</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="col-xl-4">
            <div className="card border-0 shadow-sm mb-4">
              <div className="card-body p-4">
                <h5 className="fw-semibold mb-4">{t('profile.accountOverview')}</h5>
                <div className="d-flex justify-content-between mb-3">
                  <span className="text-muted small">{t('profile.accountType')}</span>
                  <span className="fw-semibold">{accountType}</span>
                </div>
                <div className="d-flex justify-content-between mb-3">
                  <span className="text-muted small">{t('profile.memberSinceLabel')}</span>
                  <span className="fw-semibold">{memberSince}</span>
                </div>
                <div className="d-flex justify-content-between mb-3">
                  <span className="text-muted small">{t('profile.totalOrders')}</span>
                  <span className="fw-semibold">{loading ? '--' : totalOrders}</span>
                </div>
                <div className="d-flex justify-content-between mb-3">
                  <span className="text-muted small">{t('profile.totalSpent')}</span>
                  <span className="fw-semibold">{formatCurrencyEGP(totalSpent)}</span>
                </div>
                <div className="d-flex justify-content-between">
                  <span className="text-muted small">{t('profile.favoriteCategory')}</span>
                  <span className="fw-semibold">{favoriteCategory}</span>
                </div>
              </div>
            </div>

            <div className="card border-0 shadow-sm">
              <div className="card-body p-4">
                <div className="d-flex align-items-start justify-content-between mb-3">
                  <div>
                    <h5 className="fw-semibold mb-1">{t('profile.myAddresses')}</h5>
                    <p className="small text-muted mb-0">{t('profile.myAddressesCopy')}</p>
                  </div>
                  <button className="btn btn-sm btn-outline-primary" onClick={() => navigate('/settings')}>
                    {t('profile.manage')}
                  </button>
                </div>
                <div className="d-flex flex-column gap-2 mt-2">
                  {addresses.length === 0 ? (
                    <div className="p-3 rounded-3 bg-light text-center text-muted small">
                      {t('profile.noAddressesSaved')}
                    </div>
                  ) : (
                    addresses.map(addr => (
                      <div key={addr.id} className={`p-3 rounded-3 ${addr.isDefault ? 'bg-primary-subtle bg-opacity-10 border border-primary border-opacity-20' : 'bg-light border-0'}`}>
                        <div className="d-flex justify-content-between align-items-start">
                          <div className="fw-semibold small">{addr.street}</div>
                          {addr.isDefault && <span className="badge bg-primary x-small" style={{ fontSize: '10px' }}>{t('profile.primaryBadge')}</span>}
                        </div>
                        <div className="text-muted x-small mt-1" style={{ fontSize: '12px' }}>{addr.city}, {addr.state}</div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="card border-0 shadow-sm mt-4">
          <div className="card-body p-4">
            <div className="d-flex justify-content-between align-items-center mb-4">
              <h5 className="fw-semibold mb-0">{t('profile.recentOrders')}</h5>
              <button className="btn btn-sm btn-link text-decoration-none" onClick={() => navigate('/orders')}>
                {t('profile.viewAll')} <i className="fas fa-chevron-right ms-1 small"></i>
              </button>
            </div>

            {loading ? (
              <div className="text-center py-4">
                <div className="spinner-border spinner-border-sm text-primary" role="status">
                  <span className="visually-hidden">{t('profile.loading')}</span>
                </div>
              </div>
            ) : orders.length === 0 ? (
              <div className="text-center py-4 bg-light rounded-3">
                <p className="text-muted mb-0">{t('profile.noOrdersYet')}</p>
              </div>
            ) : (
              <div className="table-responsive">
                <table className="table table-hover align-middle mb-0">
                  <thead className="bg-light">
                    <tr>
                      <th className="border-0 text-muted small text-uppercase fw-semibold">{t('profile.columnOrderId')}</th>
                      <th className="border-0 text-muted small text-uppercase fw-semibold">{t('profile.columnDate')}</th>
                      <th className="border-0 text-muted small text-uppercase fw-semibold">{t('profile.columnStatus')}</th>
                      <th className="border-0 text-muted small text-uppercase fw-semibold text-end">{t('profile.columnTotal')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {orders.slice(0, 5).map((order) => (
                      <tr key={order.id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/orders/${order.id}`)}>
                        <td className="fw-semibold text-primary">#{order.id.slice(0, 8)}</td>
                        <td className="text-muted small">{formatDate(order.orderDate)}</td>
                        <td>
                          <span className={`badge rounded-pill px-3 py-2 ${
                            order.status === 'Delivered' ? 'bg-success-subtle text-success' :
                            order.status === 'Cancelled' ? 'bg-danger-subtle text-danger' :
                            'bg-primary-subtle text-primary'
                          }`}>
                            {order.status}
                          </span>
                        </td>
                        <td className="text-end fw-bold">{formatCurrencyEGP(order.totalAmount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {ordersError && (
          <div className="alert alert-warning mt-4">{ordersError}</div>
        )}
        <RecommendationSection placement="profile" className="mt-4" />
      </div>
  );
};
