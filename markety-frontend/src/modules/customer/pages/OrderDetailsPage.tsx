import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { orderApi } from '../../../api';
import { LoadingOverlay } from '../../../components/common/LoadingOverlay';
import { PageHeader } from '../../../components/common/PageHeader';
import { formatCurrencyEGP } from '../../../utils/currency';
import { formatDateTime } from '../../../utils/date';
import { showToast } from '../../../utils/toast';

const orderDetailsHero = `${process.env.PUBLIC_URL}/template/img/tech-page-header.svg`;
export const OrderDetailsPage = () => {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const {
    data: order,
    isLoading,
    isError,
  } = useQuery({
    queryKey: ['orders', id],
    queryFn: () => orderApi.getById(id!),
    enabled: Boolean(id),
  });

  const queryClient = useQueryClient();
  const cancelMutation = useMutation({
    mutationFn: () => orderApi.cancel(id!),
    onSuccess: () => {
      showToast.success(t('orderDetails.cancelSuccess'));
      queryClient.invalidateQueries({ queryKey: ['orders'] });
    },
    onError: (err: any) => {
      const message = err.response?.data?.message || err.response?.data || t('orderDetails.cancelError');
      showToast.error(typeof message === 'string' ? message : t('orderDetails.cancelError'));
    },
  });

  const handleCancel = () => {
    if (window.confirm(t('orderDetails.cancelConfirm'))) {
      cancelMutation.mutate();
    }
  };

  if (isLoading) {
    return (
      <>
        <PageHeader
          title={t('orderDetails.heroTitle')}
          subtitle={t('orderDetails.heroSubtitleLoading')}
          image={orderDetailsHero}
          eyebrow={t('orderDetails.heroEyebrow')}
        />
        <LoadingOverlay />
      </>
    );
  }

  if (isError || !order) {
    return (
      <>
        <PageHeader
          title={t('orderDetails.heroTitle')}
          subtitle={t('orderDetails.heroSubtitleError')}
          image={orderDetailsHero}
          eyebrow={t('orderDetails.heroEyebrow')}
        />
        <div className="container py-5 text-center">
        <h2 className="text-danger">{t('orderDetails.orderNotFound')}</h2>
        <button className="btn btn-primary mt-3" onClick={() => navigate('/orders')}>
          {t('orderDetails.backToOrders')}
        </button>
        </div>
      </>
    );
  }

  return (
      <>
        <PageHeader
          title={t('orderDetails.heroTitle')}
          subtitle={t('orderDetails.heroSubtitle')}
          image={orderDetailsHero}
          eyebrow={t('orderDetails.heroEyebrow')}
        />
      <div className="container py-5">
      <div className="d-flex flex-column flex-md-row justify-content-between align-items-start align-items-md-center gap-2 mb-4">
        <div>
          <h1 className="fw-bold">{t('orderDetails.orderNumber', { id: order.id.slice(0, 8) })}</h1>
          <p className="text-muted mb-0">{t('orderDetails.placedOn', { date: formatDateTime(order.orderDate) })}</p>
        </div>
        <span className="badge bg-primary fs-6 px-3 py-2">{order.status}</span>
      </div>
      <div className="row g-4">
        <div className="col-lg-8">
          <div className="card border-0 shadow-sm">
            <div className="card-body">
              <h5 className="fw-semibold mb-4">{t('orderDetails.items')}</h5>
              <div className="table-responsive">
                <table className="table align-middle">
                  <thead>
                    <tr>
                      <th>{t('orderDetails.columnProduct')}</th>
                      <th>{t('orderDetails.columnPrice')}</th>
                      <th>{t('orderDetails.columnQuantity')}</th>
                      <th className="text-end">{t('orderDetails.columnSubtotal')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {order.items.map((item) => (
                      <tr key={item.productId}>
                        <td>{item.productName}</td>
                        <td>{formatCurrencyEGP(item.pricePerUnit)}</td>
                        <td>{item.quantity}</td>
                        <td className="text-end">{formatCurrencyEGP(item.subTotal)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
        <div className="col-lg-4">
          <div className="card border-0 shadow-sm">
            <div className="card-body">
              <h5 className="fw-semibold mb-3">{t('orderDetails.orderSummary')}</h5>
              <div className="d-flex justify-content-between mb-2">
                <span>{t('orderDetails.itemsCount')}</span>
                <span>{order.itemsCount}</span>
              </div>
              <div className="d-flex justify-content-between mb-2">
                <span>{t('orderDetails.subtotal')}</span>
                <span>{formatCurrencyEGP(order.items.reduce((sum, item) => sum + item.subTotal, 0))}</span>
              </div>
              {order.promoCode && (
                <div className="d-flex justify-content-between mb-2 text-success fw-medium">
                  <span>{t('orderDetails.discountWithCode', { code: order.promoCode })}</span>
                  <span>-{formatCurrencyEGP(order.discountAmount ?? 0)}</span>
                </div>
              )}
              <div className="d-flex justify-content-between border-top pt-3 mt-3">
                <span className="fw-bold">{t('orderDetails.total')}</span>
                <span className="fw-bold text-primary fs-5">{formatCurrencyEGP(order.totalAmount)}</span>
              </div>
              {order.status !== 'Delivered' && order.status !== 'Cancelled' && (
                <button
                  className="btn btn-danger w-100 mt-4"
                  onClick={handleCancel}
                  disabled={cancelMutation.isPending}
                >
                  {cancelMutation.isPending ? t('orderDetails.cancelling') : t('orderDetails.cancelOrder')}
                </button>
              )}
              <button className="btn btn-outline-primary w-100 mt-3" onClick={() => navigate('/orders')}>
                {t('orderDetails.backToOrders')}
              </button>
            </div>
          </div>
        </div>
      </div>
      </div>
    </>
  );
};

