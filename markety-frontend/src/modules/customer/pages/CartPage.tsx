import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { cartApi } from '../../../api';
import { LoadingOverlay } from '../../../components/common/LoadingOverlay';
import { useAuth } from '../../../hooks/useAuth';
import { useNavigate } from 'react-router-dom';
import { resolveImageUrl } from '../../../utils/media';
import { PageHeader } from '../../../components/common/PageHeader';
import { formatCurrencyEGP } from '../../../utils/currency';
import { RecommendationSection } from '../../../components/common/RecommendationSection';

const cartHeroImage = `${process.env.PUBLIC_URL}/template/img/tech-page-header.svg`;

export const CartPage = () => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const {
    data: cartItems,
    isLoading,
    isError,
  } = useQuery({
    queryKey: ['cart'],
    queryFn: cartApi.get,
    enabled: Boolean(user),
  });

  const handleQuantityChange = async (productId: string, quantity: number, size?: string) => {
    if (quantity <= 0) {
      await handleRemove(productId, size);
      return;
    }
    await cartApi.update({ productId, quantity, size });
    queryClient.invalidateQueries({ queryKey: ['cart'] });
  };

  const handleRemove = async (productId: string, size?: string) => {
    await cartApi.remove(productId, size);
    queryClient.invalidateQueries({ queryKey: ['cart'] });
  };

  if (!user) {
    return (
      <>
        <PageHeader
          title={t('cart.pageTitle')}
          subtitle={t('cart.signInSubtitle')}
          image={cartHeroImage}
          eyebrow={t('cart.eyebrow')}
        />
        <div className="container py-5 text-center">
        <h2 className="text-primary mb-3">{t('cart.cartWaiting')}</h2>
        <p className="text-muted mb-4">{t('cart.signInToAccess')}</p>
        <button className="btn btn-primary btn-lg" onClick={() => navigate('/login', { state: { from: '/cart' } })}>
          {t('cart.loginToContinue')}
        </button>
        </div>
        <RecommendationSection placement="cart" />
      </>
    );
  }

  if (isLoading) {
    return (
      <>
        <PageHeader
          title={t('cart.pageTitle')}
          subtitle={t('cart.reviewSubtitle')}
          image={cartHeroImage}
          eyebrow={t('cart.eyebrow')}
        />
        <LoadingOverlay />
      </>
    );
  }

  if (isError) {
    return (
      <>
        <PageHeader
          title={t('cart.pageTitle')}
          subtitle={t('cart.errorSubtitle')}
          image={cartHeroImage}
          eyebrow={t('cart.eyebrow')}
        />
        <div className="container py-5 text-center">
        <h2 className="text-danger">{t('cart.unableToLoadCart')}</h2>
        <p className="text-muted">{t('cart.refreshOrTryLater')}</p>
        </div>
        <RecommendationSection placement="cart" />
      </>
    );
  }

  const total = cartItems?.reduce((acc, item) => acc + item.myTotal, 0) ?? 0;

  return (
      <>
        <PageHeader
          title={t('cart.pageTitle')}
          subtitle={t('cart.reviewSubtitle')}
          image={cartHeroImage}
          eyebrow={t('cart.eyebrow')}
        />
      <div className="container py-5">
      <h1 className="fw-bold mb-4">{t('cart.shoppingCartHeading')}</h1>
      {!cartItems || cartItems.length === 0 ? (
        <div className="text-center py-5">
          <h3 className="text-muted mb-3">{t('cart.cartEmpty')}</h3>
          <button className="btn btn-primary" onClick={() => navigate('/shop')}>
            {t('cart.continueShopping')}
          </button>
        </div>
      ) : (
        <div className="row g-4">
          <div className="col-lg-8">
            <div className="card border-0 shadow-sm">
              <div className="card-body">
                {cartItems.map((item) => (
                  <div key={`${item.productId}-${item.size || 'no-size'}`} className="d-flex flex-column flex-md-row gap-4 border-bottom py-4">
                    <img src={resolveImageUrl(item.productImage)} alt={item.productName} style={{ width: 120, height: 120, objectFit: 'contain', background: '#050816' }} className="rounded" />
                    <div className="flex-grow-1">
                      <h5 className="fw-semibold">{item.productName}</h5>
                      {item.size && (
                        <p className="text-muted mb-1">
                          <span className="badge bg-secondary me-2">{t('cart.option', { size: item.size })}</span>
                        </p>
                      )}
                      <p className="text-muted mb-2">{t('cart.perUnit', { price: formatCurrencyEGP(item.price) })}</p>
                      <div className="d-flex align-items-center gap-3">
                        <div className="input-group" style={{ width: 140 }}>
                          <button
                            className="btn btn-outline-secondary"
                            onClick={() => handleQuantityChange(item.productId, item.quantity - 1, item.size)}
                          >
                            -
                          </button>
                          <input
                            type="number"
                            min={1}
                            value={item.quantity}
                            onChange={(event) => handleQuantityChange(item.productId, Number(event.target.value), item.size)}
                            className="form-control text-center"
                          />
                          <button
                            className="btn btn-outline-secondary"
                            onClick={() => handleQuantityChange(item.productId, item.quantity + 1, item.size)}
                          >
                            +
                          </button>
                        </div>
                        <button className="btn btn-link text-danger" onClick={() => handleRemove(item.productId, item.size)}>
                          {t('cart.remove')}
                        </button>
                      </div>
                    </div>
                    <div className="text-end">
                      <p className="mb-0 fw-semibold">{formatCurrencyEGP(item.myTotal)}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div className="col-lg-4">
            <div className="card border-0 shadow-sm">
              <div className="card-body">
                <h5 className="fw-semibold mb-3">{t('cart.orderSummary')}</h5>
                <div className="d-flex justify-content-between mb-2">
                  <span>{t('cart.subtotal')}</span>
                  <span className="fw-semibold">{formatCurrencyEGP(total)}</span>
                </div>
                <div className="d-flex justify-content-between mb-2">
                  <span>{t('cart.shipping')}</span>
                  <span className="fw-semibold text-success">{t('cart.free')}</span>
                </div>
                <div className="d-flex justify-content-between border-top pt-3 mt-3">
                  <span className="fw-bold">{t('cart.total')}</span>
                  <span className="fw-bold text-primary fs-5">{formatCurrencyEGP(total)}</span>
                </div>
                <button className="btn btn-primary w-100 mt-4" onClick={() => navigate('/checkout')}>
                  {t('cart.proceedToCheckout')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      </div>
      <RecommendationSection placement="cart" />
    </>
  );
};

