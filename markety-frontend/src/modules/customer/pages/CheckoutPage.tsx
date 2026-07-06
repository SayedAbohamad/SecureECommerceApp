import { FormEvent, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { orderApi, cartApi, addressApi, promoCodeApi, UserAddress } from '../../../api';
import { useAuth } from '../../../hooks/useAuth';
import { executeRecaptcha } from '../../../utils/recaptcha';
import { PageHeader } from '../../../components/common/PageHeader';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Swal from 'sweetalert2';
import { showToast } from '../../../utils/toast';
import { formatCurrencyEGP } from '../../../utils/currency';
import { CartItem } from '../../../types';

const paymentOptions = [
  { value: 'CashOnDelivery', labelKey: 'checkout.paymentCashOnDelivery' },
  { value: 'CreditCard', labelKey: 'checkout.paymentCreditCard' },
];

const checkoutHeroImage = `${process.env.PUBLIC_URL}/template/img/tech-page-header.svg`;

export const CheckoutPage = () => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [paymentMethod, setPaymentMethod] = useState(paymentOptions[0].value);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [addresses, setAddresses] = useState<UserAddress[]>([]);
  const [, setLoadingAddresses] = useState(true);

  // Promo Code States
  const [promoCodeInput, setPromoCodeInput] = useState('');
  const [appliedPromo, setAppliedPromo] = useState<{
    code: string;
    discountType: string;
    discountValue: number;
    calculatedDiscount: number;
    description: string;
  } | null>(null);
  const [validatingPromo, setValidatingPromo] = useState(false);
  const [promoError, setPromoError] = useState('');

  const handleApplyPromo = async () => {
    if (!promoCodeInput.trim()) return;
    setValidatingPromo(true);
    setPromoError('');
    try {
      const result = await promoCodeApi.validate(promoCodeInput.trim().toUpperCase(), total);
      if (result.valid) {
        setAppliedPromo(result);
        showToast.success(t('checkout.promoCodeApplied', { code: result.code }));
      } else {
        setPromoError(t('checkout.invalidPromoCode'));
      }
    } catch (err: any) {
      const errMsg = err?.response?.data?.message || err?.response?.data?.title || t('checkout.invalidOrExpiredPromoCode');
      setPromoError(errMsg);
      showToast.error(errMsg);
    } finally {
      setValidatingPromo(false);
    }
  };

  const handleRemovePromo = () => {
    setAppliedPromo(null);
    setPromoCodeInput('');
    setPromoError('');
    showToast.success(t('checkout.promoCodeRemoved'));
  };

  // Form State
  const [formData, setFormData] = useState({
    city: '',
    street: '',
    zipCode: '',
    phoneNumber: ''
  });

  useEffect(() => {
    const stripeSuccess = searchParams.get('stripeSuccess');
    const stripeCanceled = searchParams.get('stripeCanceled');
    const sessionId = searchParams.get('session_id');

    if (stripeCanceled) {
      showToast.error(t('checkout.stripePaymentCanceled'));
      setSearchParams({}, { replace: true });
      return;
    }

    if (stripeSuccess && sessionId) {
      const handledKey = `stripe_session_handled_${sessionId}`;
      const processingKey = `stripe_session_processing_${sessionId}`;
      if (sessionStorage.getItem(handledKey)) {
        setSearchParams({}, { replace: true });
        return;
      }
      if (sessionStorage.getItem(processingKey)) {
        return;
      }
      sessionStorage.setItem(processingKey, 'true');

      const finalizeStripeOrder = async () => {
        try {
          const verify = await orderApi.verifyStripeSession(sessionId);
          if (!verify.isPaid) {
            showToast.error(t('checkout.paymentNotCompleted'));
            return;
          }

          const savedPromo = sessionStorage.getItem('applied_promo_code') || undefined;
          const recaptchaToken = await executeRecaptcha('checkout');
          const savedShipping = JSON.parse(sessionStorage.getItem('checkout_shipping') || '{}');
          await orderApi.checkout({
            paymentMethod: 'CreditCard',
            promoCode: savedPromo,
            recaptchaToken,
            shippingStreet: savedShipping.street || '',
            shippingCity: savedShipping.city || '',
            shippingState: savedShipping.state,
            shippingCountry: savedShipping.country || 'Egypt',
            shippingZipCode: savedShipping.zipCode,
            shippingPhone: savedShipping.phone || '',
          });
          sessionStorage.removeItem('applied_promo_code');
          sessionStorage.removeItem('checkout_shipping');
          queryClient.setQueryData(['cart'], []);
          await queryClient.invalidateQueries({ queryKey: ['cart'] });
          sessionStorage.setItem(handledKey, 'true');

          await Swal.fire({
            title: t('checkout.paymentSuccessfulTitle'),
            text: t('checkout.stripePaymentCompleteText'),
            icon: 'success',
            confirmButtonText: t('checkout.viewMyOrders'),
            confirmButtonColor: '#5B3DC8',
          });
          navigate('/orders', { replace: true });
        } catch (error) {
          console.error(error);
          showToast.error(t('checkout.unableToFinalizeStripeOrder'));
        } finally {
          sessionStorage.removeItem(processingKey);
          setSearchParams({}, { replace: true });
        }
      };

      finalizeStripeOrder();
    }
  }, [navigate, queryClient, searchParams, setSearchParams, t]);

  useEffect(() => {
    const fetchAddresses = async () => {
      if (!user) return;
      try {
        const data = await addressApi.getAll();
        setAddresses(data);
        const defaultAddr = data.find(a => a.isDefault);
        if (defaultAddr) {
          setFormData({
            city: defaultAddr.city,
            street: defaultAddr.street,
            zipCode: defaultAddr.zipCode || '',
            phoneNumber: user.phoneNumber || ''
          });
        } else {
          setFormData({
            city: '',
            street: user.address || '',
            zipCode: '',
            phoneNumber: user.phoneNumber || ''
          });
        }
      } catch (error) {
        console.error('Failed to fetch addresses', error);
      } finally {
        setLoadingAddresses(false);
      }
    };
    fetchAddresses();
  }, [user]);

  const { data: cartItems } = useQuery({
    queryKey: ['cart'],
    queryFn: cartApi.get,
    enabled: Boolean(user),
  });

  const total = cartItems?.reduce((acc: number, item: CartItem) => acc + item.myTotal, 0) ?? 0;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setIsSubmitting(true);
    try {
      if (paymentMethod === 'CreditCard') {
        if (appliedPromo?.code) {
          sessionStorage.setItem('applied_promo_code', appliedPromo.code);
        } else {
          sessionStorage.removeItem('applied_promo_code');
        }
        // Save shipping info for after Stripe redirect
        sessionStorage.setItem('checkout_shipping', JSON.stringify({
          street: formData.street,
          city: formData.city,
          state: '',
          country: 'Egypt',
          zipCode: formData.zipCode,
          phone: formData.phoneNumber,
        }));
        const recaptchaToken = await executeRecaptcha('stripe_checkout');
        const session = await orderApi.createStripeCheckoutSession(appliedPromo?.code, recaptchaToken);
        if (!session.url) {
          throw new Error(t('checkout.unableToStartStripeCheckout'));
        }
        window.location.href = session.url;
        return;
      }

      const recaptchaToken = await executeRecaptcha('checkout');
      await orderApi.checkout({
        paymentMethod,
        promoCode: appliedPromo?.code,
        recaptchaToken,
        shippingStreet: formData.street,
        shippingCity: formData.city,
        shippingState: '',
        shippingCountry: 'Egypt',
        shippingZipCode: formData.zipCode,
        shippingPhone: formData.phoneNumber,
      });
      queryClient.setQueryData(['cart'], []);
      await queryClient.invalidateQueries({ queryKey: ['cart'] });

      await Swal.fire({
        title: t('checkout.thankYouForOrder'),
        text: t('checkout.orderPlacedSuccessfully'),
        icon: 'success',
        confirmButtonText: t('checkout.viewMyOrders'),
        confirmButtonColor: '#5B3DC8',
        showCloseButton: true,
        backdrop: true,
      });
      navigate('/orders');
    } catch (error) {
      console.error(error);
      showToast.error(t('checkout.unableToPlaceOrder'));
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!user) {
    return (
      <>
        <PageHeader title={t('checkout.pageTitle')} subtitle={t('checkout.signInSubtitle')} image={checkoutHeroImage} eyebrow={t('checkout.eyebrow')} />
        <div className="container py-5 text-center">
        <h2 className="text-primary mb-3">{t('checkout.signInToCompleteOrder')}</h2>
        <button className="btn btn-primary" onClick={() => navigate('/login', { state: { from: '/checkout' } })}>
          {t('checkout.loginToContinue')}
        </button>
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={t('checkout.pageTitle')}
        subtitle={t('checkout.pageSubtitle')}
        image={checkoutHeroImage}
        eyebrow={t('checkout.eyebrow')}
      />
      <div className="container py-5">
      <h1 className="fw-bold mb-4">{t('checkout.secureCheckoutHeading')}</h1>
      <form className="row g-4" onSubmit={handleSubmit}>
        <div className="col-lg-8">
          <div className="card border-0 shadow-sm">
            <div className="card-body">
              <div className="d-flex justify-content-between align-items-center mb-4">
                <h5 className="fw-semibold mb-0">{t('checkout.billingInformation')}</h5>
                {addresses.length > 0 && (
                  <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => navigate('/settings')}>
                    {t('checkout.manageSavedAddresses')}
                  </button>
                )}
              </div>
              <div className="row g-3">
                <div className="col-md-6">
                  <label className="form-label">{t('checkout.fullName')}</label>
                  <input type="text" className="form-control" value={user.fullName} disabled />
                </div>
                <div className="col-md-6">
                  <label className="form-label">{t('checkout.email')}</label>
                  <input type="email" className="form-control" value={user.email} disabled />
                </div>
                <div className="col-md-6">
                  <label className="form-label">{t('checkout.phone')}</label>
                  <input
                    type="tel"
                    className="form-control"
                    value={formData.phoneNumber}
                    onChange={(e) => setFormData({...formData, phoneNumber: e.target.value})}
                    required
                  />
                </div>
                <div className="col-md-6">
                  <label className="form-label">{t('checkout.city')}</label>
                  <input
                    type="text"
                    className="form-control"
                    value={formData.city}
                    onChange={(e) => setFormData({...formData, city: e.target.value})}
                    required
                  />
                </div>
                <div className="col-12">
                  <label className="form-label">{t('checkout.address')}</label>
                  <input
                    type="text"
                    className="form-control"
                    value={formData.street}
                    onChange={(e) => setFormData({...formData, street: e.target.value})}
                    required
                  />
                </div>
                <div className="col-md-6">
                  <label className="form-label">{t('checkout.postalCode')}</label>
                  <input
                    type="text"
                    className="form-control"
                    value={formData.zipCode}
                    onChange={(e) => setFormData({...formData, zipCode: e.target.value})}
                    required
                  />
                </div>
              </div>

              {addresses.length > 0 && (
                <div className="mt-4 p-3 bg-light rounded-3">
                  <p className="small text-muted mb-2"><i className="fas fa-info-circle me-1" /> {t('checkout.useSavedAddress')}</p>
                  <div className="d-flex flex-wrap gap-2">
                    {addresses.map(addr => (
                      <button
                        key={addr.id}
                        type="button"
                        className={`btn btn-sm ${formData.street === addr.street ? 'btn-primary' : 'btn-outline-secondary'}`}
                        onClick={() => setFormData({
                          city: addr.city,
                          street: addr.street,
                          zipCode: addr.zipCode || '',
                          phoneNumber: user.phoneNumber || ''
                        })}
                      >
                        {addr.street}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
        <div className="col-lg-4">
          <div className="card border-0 shadow-sm mb-4">
            <div className="card-body">
              <h5 className="fw-semibold mb-3">{t('checkout.orderSummary')}</h5>
              <div className="cart-items-mini mb-3">
                {cartItems?.map((item: CartItem) => (
                  <div key={`${item.productId}-${item.size}`} className="d-flex justify-content-between align-items-center mb-2 small">
                    <span className="text-muted">{t('checkout.quantityTimesName', { quantity: item.quantity, name: item.productName })}</span>
                    <span className="fw-semibold">{formatCurrencyEGP(item.myTotal)}</span>
                  </div>
                ))}
              </div>
              <div className="d-flex justify-content-between mb-2">
                <span>{t('checkout.subtotal')}</span>
                <span className="fw-semibold">{formatCurrencyEGP(total)}</span>
              </div>
              <div className="d-flex justify-content-between mb-2">
                <span>{t('checkout.shipping')}</span>
                <span className="fw-semibold text-success">{t('checkout.free')}</span>
              </div>

              {/* Promo Code Application Widget */}
              <div className="border-top pt-3 mt-3 mb-3">
                <label className="form-label small fw-semibold text-muted">{t('checkout.havePromoCode')}</label>
                <div className="input-group">
                  <input
                    type="text"
                    className="form-control form-control-sm"
                    placeholder={t('checkout.enterCode')}
                    value={promoCodeInput}
                    onChange={(e) => setPromoCodeInput(e.target.value)}
                    disabled={!!appliedPromo || validatingPromo}
                    style={{ textTransform: 'uppercase' }}
                  />
                  {appliedPromo ? (
                    <button className="btn btn-outline-danger btn-sm" type="button" onClick={handleRemovePromo}>
                      {t('checkout.removePromo')}
                    </button>
                  ) : (
                    <button
                      className="btn btn-primary btn-sm"
                      type="button"
                      onClick={handleApplyPromo}
                      disabled={validatingPromo || !promoCodeInput.trim()}
                    >
                      {validatingPromo ? t('checkout.applying') : t('checkout.apply')}
                    </button>
                  )}
                </div>
                {promoError && <div className="text-danger small mt-1"><i className="fas fa-exclamation-circle me-1" />{promoError}</div>}
                {appliedPromo && (
                  <div className="text-success small mt-1">
                    <i className="fas fa-check-circle me-1" />
                    {t('checkout.promoAppliedWithDescription', { code: appliedPromo.code, description: appliedPromo.description })}
                  </div>
                )}
              </div>

              {appliedPromo && (
                <div className="d-flex justify-content-between mb-2 text-success fw-semibold">
                  <span>{t('checkout.discount')}</span>
                  <span>-{formatCurrencyEGP(appliedPromo.calculatedDiscount)}</span>
                </div>
              )}

              <div className="d-flex justify-content-between border-top pt-3 mt-3">
                <span className="fw-bold">{t('checkout.total')}</span>
                <span className="fw-bold text-primary fs-5">
                  {formatCurrencyEGP(appliedPromo ? Math.max(0, total - appliedPromo.calculatedDiscount) : total)}
                </span>
              </div>
            </div>
          </div>

          <div className="card border-0 shadow-sm mb-4">
            <div className="card-body">
              <h5 className="fw-semibold mb-3">{t('checkout.paymentMethod')}</h5>
              {paymentOptions.map((option) => (
                <div className="form-check mb-2" key={option.value}>
                  <input
                    className="form-check-input"
                    type="radio"
                    name="payment"
                    id={option.value}
                    value={option.value}
                    checked={paymentMethod === option.value}
                    onChange={(event) => setPaymentMethod(event.target.value)}
                  />
                  <label className="form-check-label" htmlFor={option.value}>
                    {t(option.labelKey)}
                  </label>
                </div>
              ))}
            </div>
          </div>
          {paymentMethod === 'CreditCard' && (
            <div className="alert alert-info small">
              <i className="fas fa-lock me-2" />
              {t('checkout.redirectingToStripe')}
            </div>
          )}
          <button className="btn btn-primary btn-lg w-100 shadow-sm" type="submit" disabled={isSubmitting || total === 0}>
            {isSubmitting ? t('checkout.processing') : paymentMethod === 'CreditCard' ? t('checkout.payWithStripe') : t('checkout.placeOrder')}
          </button>
        </div>
      </form>
      </div>
    </>
  );
};
