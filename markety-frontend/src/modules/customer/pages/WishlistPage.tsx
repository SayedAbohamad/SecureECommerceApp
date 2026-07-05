import { useNavigate, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../../hooks/useAuth';
import { useWishlist } from '../../../hooks/useWishlist';
import { useQueryClient } from '@tanstack/react-query';
import { cartApi } from '../../../api';
import { PageHeader } from '../../../components/common/PageHeader';
import { resolveImageUrl } from '../../../utils/media';
import { showToast } from '../../../utils/toast';
import { formatCurrencyEGP } from '../../../utils/currency';

const wishlistHeroImage = `${process.env.PUBLIC_URL}/template/img/tech-page-header.svg`;

export const WishlistPage = () => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { wishlist, removeFromWishlist } = useWishlist();
  const queryClient = useQueryClient();

  if (!user) {
    return (
      <>
        <PageHeader
          title={t('wishlist.heroTitle')}
          subtitle={t('wishlist.heroSubtitleGuest')}
          image={wishlistHeroImage}
          eyebrow={t('wishlist.heroEyebrow')}
        />
        <div className="container py-5 text-center">
          <h2 className="text-primary mb-3">{t('wishlist.saveFavouritesHeading')}</h2>
          <p className="text-muted mb-4">{t('wishlist.saveFavouritesCopy')}</p>
          <button className="btn btn-primary btn-lg" onClick={() => navigate('/login', { state: { from: '/wishlist' } })}>
            {t('wishlist.loginToContinue')}
          </button>
        </div>
      </>
    );
  }

  const handleAddToCart = async (product: any) => {
    if (!user) {
      navigate('/login', { state: { from: `/product/${product.id}` } });
      return;
    }

    try {
      await cartApi.add({ productId: product.id, quantity: 1 });
      queryClient.invalidateQueries({ queryKey: ['cart'] });
      showToast.success(t('wishlist.itemAddedToCart'));
    } catch (error) {
      console.error(error);
      showToast.error(t('wishlist.unableToAddToCart'));
    }
  };

  const handleRemoveFromWishlist = (productId: string) => {
    removeFromWishlist(productId);
    showToast.success(t('wishlist.itemRemoved'));
  };

  return (
    <>
      <PageHeader
        title={t('wishlist.heroTitle')}
        subtitle={t('wishlist.heroSubtitle')}
        image={wishlistHeroImage}
        eyebrow={t('wishlist.heroEyebrow')}
      />
      <div className="container py-5">
        {wishlist.length === 0 ? (
          <div className="text-center text-muted">
            <i className="fas fa-heart fa-3x text-primary mb-3"></i>
            <h4 className="mb-2">{t('wishlist.emptyHeading')}</h4>
            <p>{t('wishlist.emptyCopy')}</p>
            <button className="btn btn-outline-primary" onClick={() => navigate('/shop')}>
              {t('wishlist.exploreProducts')}
            </button>
          </div>
        ) : (
          <>
            <div className="d-flex flex-column flex-md-row justify-content-between align-items-start align-items-md-center gap-2 mb-4">
              <h3 className="mb-0">{t('wishlist.savedItems', { count: wishlist.length })}</h3>
              <button className="btn btn-outline-secondary" onClick={() => navigate('/shop')}>
                {t('wishlist.continueShopping')}
              </button>
            </div>
            <div className="card border-0 shadow-sm">
              <div className="card-body p-0">
                <div className="table-responsive">
                  <table className="table align-middle mb-0">
                    <thead className="table-light">
                      <tr>
                        <th style={{ width: '100px' }}>{t('wishlist.columnImage')}</th>
                        <th>{t('wishlist.columnProduct')}</th>
                        <th>{t('wishlist.columnCategory')}</th>
                        <th>{t('wishlist.columnPrice')}</th>
                        <th className="text-center">{t('wishlist.columnActions')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {wishlist.map((product) => (
                        <tr key={product.id}>
                          <td>
                            <Link to={`/product/${product.id}`}>
                              <img
                                src={resolveImageUrl(product.imageUrl)}
                                alt={product.name}
                                style={{ width: 80, height: 80, objectFit: 'contain', background: '#050816' }}
                                className="rounded"
                              />
                            </Link>
                          </td>
                          <td>
                            <Link to={`/product/${product.id}`} className="text-decoration-none">
                              <h6 className="mb-1 fw-semibold">{product.name}</h6>
                            </Link>
                            <p className="text-muted small mb-0" style={{ fontSize: '0.875rem' }}>
                              {product.description?.substring(0, 100)}
                              {product.description && product.description.length > 100 ? '...' : ''}
                            </p>
                          </td>
                          <td>
                            <span className="badge bg-secondary">{product.categoryName || t('wishlist.notAvailable')}</span>
                          </td>
                          <td>
                            <div className="d-flex flex-column">
                              <span className="fw-bold text-primary">{formatCurrencyEGP(product.price)}</span>
                              {product.oldPrice && product.oldPrice > product.price && (
                                <span className="text-muted text-decoration-line-through small">
                                  {formatCurrencyEGP(product.oldPrice)}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="text-center">
                            <div className="d-flex gap-2 justify-content-center">
                              <button
                                className="btn btn-sm btn-primary"
                                onClick={() => handleAddToCart(product)}
                                title={t('wishlist.addToCartTitle')}
                              >
                                <i className="fas fa-shopping-cart me-1" />
                                {t('wishlist.addToCart')}
                              </button>
                              <button
                                className="btn btn-sm btn-outline-danger"
                                onClick={() => handleRemoveFromWishlist(product.id)}
                                title={t('wishlist.removeFromWishlistTitle')}
                              >
                                <i className="fas fa-trash" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </>
  );
};



