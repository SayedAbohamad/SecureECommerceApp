import { ChangeEvent, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { orderApi } from '../../../api';
import { LoadingOverlay } from '../../../components/common/LoadingOverlay';
import { showToast } from '../../../utils/toast';
import { formatCurrencyEGP } from '../../../utils/currency';

// Match backend OrderStatus enum exactly
const statusOptions: string[] = ['Pending', 'Processing', 'Shipped', 'Delivered', 'Cancelled'];

export const OrdersPage = () => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');

  const {
    data: orders,
    isLoading,
    isError,
  } = useQuery({
    queryKey: ['orders', 'all'],
    queryFn: () => orderApi.getAll(),
  });

  const handleStatusChange = async (orderId: string, event: ChangeEvent<HTMLSelectElement>) => {
    const nextStatus = event.target.value;
    try {
      await orderApi.updateStatus(orderId, { status: nextStatus });
      queryClient.invalidateQueries({ queryKey: ['orders', 'all'] });
      showToast.success(t('admin.ordersPage.statusUpdated'));
    } catch (error) {
      console.error(error);
      showToast.error(t('admin.ordersPage.statusUpdateFailed'));
    }
  };

  const handleDelete = async (orderId: string) => {
    if (!window.confirm(t('admin.ordersPage.confirmDelete'))) return;
    try {
      await orderApi.remove(orderId);
      queryClient.invalidateQueries({ queryKey: ['orders', 'all'] });
      showToast.success(t('admin.ordersPage.deleted'));
    } catch (error) {
      console.error(error);
      showToast.error(t('admin.ordersPage.deleteFailed'));
    }
  };

  const statusToColor: Record<string, string> = {
    Pending: '#6c757d',
    Processing: '#5B3DC8',
    Shipped: '#6610f2',
    Delivered: '#198754',
    Cancelled: '#dc3545',
  };

  const filteredOrders = useMemo(() => {
    if (!orders) return [];
    const fromTs = dateFrom ? new Date(dateFrom).getTime() : undefined;
    const toTs = dateTo ? new Date(dateTo).getTime() + 24 * 60 * 60 * 1000 - 1 : undefined;
    return orders.filter((o) => {
      const passStatus = statusFilter === 'all' || o.status === statusFilter;
      const term = searchTerm.trim().toLowerCase();
      const passSearch =
        term.length === 0 ||
        o.id.toLowerCase().includes(term) ||
        (o.customerEmail ?? '').toLowerCase().includes(term) ||
        (o.customerName ?? '').toLowerCase().includes(term);
      const orderTs = new Date(o.orderDate).getTime();
      const passFrom = fromTs === undefined || orderTs >= fromTs;
      const passTo = toTs === undefined || orderTs <= toTs;
      return passStatus && passSearch && passFrom && passTo;
    });
  }, [orders, statusFilter, searchTerm, dateFrom, dateTo]);

  if (isLoading) {
    return <LoadingOverlay />;
  }

  if (isError) {
    return <div className="alert alert-danger">{t('admin.ordersPage.loadError')}</div>;
  }

  return (
    <div className="container-fluid admin-page">
      <div className="card border-0 shadow-sm">
        <div className="card-body">
          <div className="d-flex flex-column flex-lg-row align-items-lg-center justify-content-between gap-3 mb-3">
            <h5 className="fw-semibold mb-0">{t('admin.ordersPage.title')}</h5>
            <div className="d-flex flex-column flex-lg-row gap-2">
              <div className="input-group">
                <span className="input-group-text"><i className="fa fa-search" /></span>
                <input
                  type="search"
                  className="form-control"
                  placeholder={t('admin.ordersPage.searchPlaceholder')}
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </div>
              <select
                className="form-select"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="all">{t('admin.ordersPage.allStatuses')}</option>
                {statusOptions.map((s) => (
                  <option key={s} value={s}>{t(`admin.ordersPage.status${s}`)}</option>
                ))}
              </select>
              <input type="date" className="form-control" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
              <input type="date" className="form-control" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
            </div>
          </div>

          {/* Status legend */}
          <div className="d-flex align-items-center gap-3 mb-3 flex-wrap">
            {Object.entries(statusToColor).map(([label, color]) => (
              <div key={label} className="d-flex align-items-center gap-2">
                <span
                  style={{
                    display: 'inline-block',
                    width: 10,
                    height: 10,
                    borderRadius: '50%',
                    backgroundColor: color,
                  }}
                />
                <small>{t(`admin.ordersPage.status${label}`)}</small>
              </div>
            ))}
          </div>

          <div className="table-responsive">
            <table className="table align-middle">
              <thead>
                <tr>
                  <th>{t('admin.ordersPage.order')}</th>
                  <th>{t('admin.ordersPage.customer')}</th>
                  <th>{t('admin.ordersPage.date')}</th>
                  <th>{t('admin.ordersPage.total')}</th>
                  <th>{t('admin.ordersPage.status')}</th>
                  <th>{t('admin.ordersPage.items')}</th>
                  <th className="text-end">{t('admin.ordersPage.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {filteredOrders.map((order) => (
                  <tr key={order.id}>
                    <td className="fw-semibold">{order.id.slice(0, 8)}</td>
                    <td>
                      <div>{order.customerName ?? t('admin.ordersPage.unknownCustomer')}</div>
                      <small className="text-muted">{order.customerEmail}</small>
                    </td>
                    <td>{new Date(order.orderDate).toLocaleString()}</td>
                    <td>{formatCurrencyEGP(Number(order.totalAmount))}</td>
                    <td>
                      <div className="d-flex align-items-center gap-2">
                        <span
                          title={order.status}
                          style={{
                            display: 'inline-block',
                            width: 10,
                            height: 10,
                            borderRadius: '50%',
                            backgroundColor: statusToColor[order.status] ?? '#6c757d',
                          }}
                        />
                        <select
                          className="form-select form-select-sm"
                          value={order.status}
                          onChange={(event) => handleStatusChange(order.id, event)}
                          style={{ minWidth: 130 }}
                        >
                          {statusOptions.map((status) => (
                            <option key={status} value={status}>
                              {t(`admin.ordersPage.status${status}`)}
                            </option>
                          ))}
                        </select>
                      </div>
                    </td>
                    <td>{order.itemsCount}</td>
                    <td className="text-end">
                      <button className="btn btn-sm btn-outline-danger w-100 w-sm-auto" onClick={() => handleDelete(order.id)}>
                        <i className="fas fa-trash-alt me-1" />
                        {t('admin.ordersPage.delete')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};

