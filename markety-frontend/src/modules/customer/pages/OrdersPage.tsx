import { useQuery } from '@tanstack/react-query';
import { orderApi } from '../../../api';
import { LoadingOverlay } from '../../../components/common/LoadingOverlay';
import { useAuth } from '../../../hooks/useAuth';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '../../../components/common/PageHeader';
import { formatCurrencyEGP } from '../../../utils/currency';

const ordersHeroImage = `${process.env.PUBLIC_URL}/template/img/tech-page-header.svg`;
export const OrdersPage = () => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();

  const {
    data: orders,
    isLoading,
    isError,
  } = useQuery({
    queryKey: ['orders', 'mine'],
    queryFn: () => orderApi.getMine(),
    enabled: Boolean(user),
  });

  if (!user) {
    return (
      <>
        <PageHeader
          title={t('orders.heroTitle')}
          subtitle={t('orders.heroSubtitleGuest')}
          image={ordersHeroImage}
          eyebrow={t('orders.heroEyebrow')}
        />
        <div className="container py-5 text-center">
        <h2 className="text-primary mb-3">{t('orders.trackOrdersHeading')}</h2>
        <button className="btn btn-primary" onClick={() => navigate('/login', { state: { from: '/orders' } })}>
          {t('orders.loginToContinue')}
        </button>
        </div>
      </>
    );
  }

  if (isLoading) {
    return (
      <>
        <PageHeader
          title={t('orders.heroTitle')}
          subtitle={t('orders.heroSubtitle')}
          image={ordersHeroImage}
          eyebrow={t('orders.heroEyebrow')}
        />
        <LoadingOverlay />
      </>
    );
  }

  if (isError || !orders) {
    return (
      <>
        <PageHeader
          title={t('orders.heroTitle')}
          subtitle={t('orders.heroSubtitleError')}
          image={ordersHeroImage}
          eyebrow={t('orders.heroEyebrow')}
        />
        <div className="container py-5 text-center">
        <h2 className="text-danger">{t('orders.unableToLoad')}</h2>
        <p className="text-muted">{t('orders.unableToLoadCopy')}</p>
        </div>
      </>
    );
  }

  return (
      <>
        <PageHeader
          title={t('orders.heroTitle')}
          subtitle={t('orders.heroSubtitle')}
          image={ordersHeroImage}
          eyebrow={t('orders.heroEyebrow')}
        />
      <div className="container py-5">
      <h1 className="fw-bold mb-4">{t('orders.pageHeading')}</h1>
      {orders.length === 0 ? (
        <div className="text-center py-5">
          <h3 className="text-muted mb-3">{t('orders.noOrdersYet')}</h3>
          <button className="btn btn-primary" onClick={() => navigate('/shop')}>
            {t('orders.startShopping')}
          </button>
        </div>
      ) : (
        <div className="row g-4">
          {orders.map((order) => (
            <div className="col-12 col-md-6" key={order.id}>
              <div className="card border-0 shadow-sm h-100">
                <div className="card-body d-flex flex-column">
                  <div className="d-flex justify-content-between align-items-center mb-2">
                    <h5 className="fw-semibold">{t('orders.orderNumber', { id: order.id.slice(0, 8) })}</h5>
                    <span className="badge bg-primary">{order.status}</span>
                  </div>
                  <p className="text-muted mb-1">{t('orders.placedOn', { date: new Date(order.orderDate).toLocaleDateString() })}</p>
                  <p className="text-muted">{t('orders.itemsLabel', { count: order.itemsCount })}</p>
                  <div className="mt-auto">
                    <p className="fw-bold fs-5 text-primary mb-3">{formatCurrencyEGP(order.totalAmount)}</p>
                    <button className="btn btn-outline-primary w-100" onClick={() => navigate(`/orders/${order.id}`)}>
                      {t('orders.viewDetails')}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      </div>
    </>
  );
};

