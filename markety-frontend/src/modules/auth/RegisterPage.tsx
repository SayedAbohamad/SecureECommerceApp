import { FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { AxiosError } from 'axios';
import Swal from 'sweetalert2';
import { useAuth } from '../../hooks/useAuth';
import { authApi } from '../../api';
import { RegisterPayload } from '../../types';
import { GoogleAuthButton } from '../../components/common/GoogleAuthButton';
import './LoginPage.css';
import './RegisterPage.css';

const defaultForm: RegisterPayload = {
  fullName: '',
  email: '',
  password: '',
  confirmPassword: '',
  role: 'Customer',
};

export const RegisterPage = () => {
  const { t } = useTranslation();
  const { register, googleLogin } = useAuth();
  const navigate = useNavigate();
  const [formState, setFormState] = useState<RegisterPayload>({ ...defaultForm });
  const [stage, setStage] = useState<'register' | 'verify'>('register');
  const [otpCode, setOtpCode] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [isGoogleSubmitting, setIsGoogleSubmitting] = useState(false);

  const registerFeatures = [
    {
      icon: 'fas fa-tag',
      title: t('auth.registerFeature1Title'),
      description: t('auth.registerFeature1Desc'),
    },
    {
      icon: 'fas fa-laptop',
      title: t('auth.registerFeature2Title'),
      description: t('auth.registerFeature2Desc'),
    },
    {
      icon: 'fas fa-shield-alt',
      title: t('auth.registerFeature3Title'),
      description: t('auth.registerFeature3Desc'),
    },
    {
      icon: 'fas fa-headset',
      title: t('auth.registerFeature4Title'),
      description: t('auth.registerFeature4Desc'),
    },
  ];

  const getPasswordPolicyStatus = (password: string) => {
    return [
      {
        label: t('auth.passwordPolicy8Chars'),
        passed: password.length >= 8,
      },
      {
        label: t('auth.passwordPolicyUppercase'),
        passed: /[A-Z]/.test(password),
      },
      {
        label: t('auth.passwordPolicyLowercase'),
        passed: /[a-z]/.test(password),
      },
      {
        label: t('auth.passwordPolicyNumber'),
        passed: /[0-9]/.test(password),
      },
      {
        label: t('auth.passwordPolicySpecial'),
        passed: /[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(password),
      },
    ];
  };

  const passwordPolicy = getPasswordPolicyStatus(formState.password);

  const validatePasswordStrength = (password: string): { isValid: boolean; message: string } => {
    if (password.length < 8) {
      return {
        isValid: false,
        message: t('auth.passwordMinLength'),
      };
    }

    if (!/[A-Z]/.test(password)) {
      return {
        isValid: false,
        message: t('auth.passwordNeedsUppercase'),
      };
    }

    if (!/[a-z]/.test(password)) {
      return {
        isValid: false,
        message: t('auth.passwordNeedsLowercase'),
      };
    }

    if (!/[0-9]/.test(password)) {
      return {
        isValid: false,
        message: t('auth.passwordNeedsNumber'),
      };
    }

    if (!/[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(password)) {
      return {
        isValid: false,
        message: t('auth.passwordNeedsSpecial'),
      };
    }

    return { isValid: true, message: '' };
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();

    if (formState.password !== formState.confirmPassword) {
      await Swal.fire({
        title: t('auth.passwordMismatchTitle'),
        text: t('auth.passwordMismatchText'),
        icon: 'error',
        confirmButtonText: t('auth.ok'),
        confirmButtonColor: '#5B3DC8',
      });
      return;
    }

    const passwordValidation = validatePasswordStrength(formState.password);
    if (!passwordValidation.isValid) {
      await Swal.fire({
        title: t('auth.weakPasswordTitle'),
        html: `<p>${passwordValidation.message}</p><p class="mt-2"><strong>${t('auth.weakPasswordRequirements')}</strong></p><ul class="text-start mt-2"><li>${t('auth.passwordPolicy8Chars')}</li><li>${t('auth.passwordPolicyUppercase')}</li><li>${t('auth.passwordPolicyLowercase')}</li><li>${t('auth.passwordPolicyNumber')}</li><li>${t('auth.passwordPolicySpecial')}</li></ul>`,
        icon: 'warning',
        confirmButtonText: t('auth.ok'),
        confirmButtonColor: '#5B3DC8',
      });
      return;
    }

    setIsSubmitting(true);
    try {
      await register({ ...formState, role: 'Customer' });
      setStage('verify');
      await Swal.fire({
        title: t('auth.verifyEmailTitle'),
        text: t('auth.verifyEmailText'),
        icon: 'success',
        confirmButtonText: t('auth.ok'),
        confirmButtonColor: '#5B3DC8',
      });
    } catch (err) {
      console.error(err);
      let errorMessage = t('auth.unableToCreateAccount');

      if (err instanceof AxiosError) {
        if (!err.response) {
          errorMessage = t('auth.connectionError');
        } else if (err.response?.data) {
          const responseData = err.response.data;
          if (typeof responseData === 'string') {
            errorMessage = responseData;
          } else if (responseData.message) {
            errorMessage = responseData.message;
          } else if (responseData.errors) {
            const errorMessages = Object.values(responseData.errors).flat().join(', ');
            errorMessage = errorMessages || errorMessage;
          } else if (responseData.title) {
            errorMessage = responseData.title;
          } else if (err.message) {
            errorMessage = err.message;
          }
        } else if (err.message) {
          errorMessage = err.message;
        }
      } else if (err instanceof Error) {
        errorMessage = err.message;
      }

      await Swal.fire({
        title: t('auth.registrationFailedTitle'),
        text: errorMessage,
        icon: 'error',
        confirmButtonText: t('auth.ok'),
        confirmButtonColor: '#5B3DC8',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleVerify = async (event: FormEvent) => {
    event.preventDefault();
    if (!otpCode.trim()) {
      await Swal.fire({
        title: t('auth.codeRequiredTitle'),
        text: t('auth.codeRequiredText'),
        icon: 'warning',
        confirmButtonText: t('auth.ok'),
        confirmButtonColor: '#5B3DC8',
      });
      return;
    }

    setIsVerifying(true);
    try {
      await authApi.confirmRegistration({ email: formState.email, code: otpCode.trim() });
      await Swal.fire({
        title: t('auth.registrationCompleteTitle'),
        text: t('auth.registrationCompleteText'),
        icon: 'success',
        confirmButtonText: t('auth.ok'),
        confirmButtonColor: '#5B3DC8',
      });
      navigate('/login');
    } catch (err) {
      console.error(err);
      let errorMessage = t('auth.unableToVerify');
      if (err instanceof AxiosError) {
        if (!err.response) {
          errorMessage = t('auth.connectionError');
        } else if (err.response?.data) {
          const responseData = err.response.data;
          if (typeof responseData === 'string') {
            errorMessage = responseData;
          } else if (responseData.message) {
            errorMessage = responseData.message;
          } else if (responseData.errors) {
            const errorMessages = Object.values(responseData.errors).flat().join(', ');
            errorMessage = errorMessages || errorMessage;
          }
        } else if (err.message) {
          errorMessage = err.message;
        }
      } else if (err instanceof Error) {
        errorMessage = err.message;
      }

      await Swal.fire({
        title: t('auth.verificationFailedTitle'),
        text: errorMessage,
        icon: 'error',
        confirmButtonText: t('auth.ok'),
        confirmButtonColor: '#5B3DC8',
      });
    } finally {
      setIsVerifying(false);
    }
  };

  const handleResendOtp = async () => {
    setIsResending(true);
    try {
      await authApi.resendRegistrationOtp(formState.email);
      await Swal.fire({
        title: t('auth.codeResentTitle'),
        text: t('auth.codeResentText'),
        icon: 'success',
        confirmButtonText: t('auth.ok'),
        confirmButtonColor: '#5B3DC8',
      });
    } catch (err) {
      console.error(err);
      let errorMessage = t('auth.unableToResend');
      if (err instanceof AxiosError) {
        if (!err.response) {
          errorMessage = t('auth.connectionError');
        } else if (err.response?.data) {
          const responseData = err.response.data;
          if (typeof responseData === 'string') {
            errorMessage = responseData;
          } else if (responseData.message) {
            errorMessage = responseData.message;
          }
        } else if (err.message) {
          errorMessage = err.message;
        }
      } else if (err instanceof Error) {
        errorMessage = err.message;
      }

      await Swal.fire({
        title: t('auth.resendFailedTitle'),
        text: errorMessage,
        icon: 'error',
        confirmButtonText: t('auth.ok'),
        confirmButtonColor: '#5B3DC8',
      });
    } finally {
      setIsResending(false);
    }
  };

  const handleGoogleCredential = async (credential: string) => {
    setIsGoogleSubmitting(true);
    try {
      await googleLogin(credential, true);
      await Swal.fire({
        title: t('auth.welcomeToMarketyTitle'),
        text: t('auth.googleReadyText'),
        icon: 'success',
        confirmButtonText: t('auth.startShopping'),
        confirmButtonColor: '#5B3DC8',
      });
      navigate('/', { replace: true });
    } catch (err) {
      console.error(err);
      let errorMessage = t('auth.googleSignUpFailed');
      if (err instanceof AxiosError) {
        errorMessage = err.response?.data?.message || err.message || errorMessage;
      } else if (err instanceof Error) {
        errorMessage = err.message;
      }
      await Swal.fire({
        title: t('auth.googleSignUpFailedTitle'),
        text: errorMessage,
        icon: 'error',
        confirmButtonText: t('auth.ok'),
        confirmButtonColor: '#5B3DC8',
      });
    } finally {
      setIsGoogleSubmitting(false);
    }
  };

  return (
    <main className="mk-login-shell mk-register-shell">
      <div className="mk-login-grid" aria-hidden="true" />
      <div className="mk-login-orb mk-login-orb--violet" aria-hidden="true" />
      <div className="mk-login-orb mk-login-orb--blue" aria-hidden="true" />

      <section className="mk-login-hero mk-register-hero" aria-label={t('auth.whyJoinMarkety')}>
        <header className="mk-login-brand">
          <span className="mk-login-brand__mark" aria-hidden="true">
            <img className="mk-login-logo-image" src="/Marketylogo.jpeg" alt="" />
          </span>
          <span className="mk-login-brand__copy">
            <strong>MARKETY</strong>
            <small>shop smart, live better</small>
          </span>
        </header>

        <div className="mk-login-hero__intro mk-register-intro">
          <span className="mk-login-eyebrow">
            <i className="fas fa-bolt" aria-hidden="true" />
            {t('auth.techJourney')}
          </span>
          <h1>
            {t('auth.createYourAccountPrefix')} <span>{t('auth.marketyAccount')}</span>
          </h1>
          <p>{t('auth.registerHeroCopy')}</p>
        </div>

        <div className="mk-register-hero__body">
          <div className="mk-register-tech" aria-hidden="true">
            <div className="mk-register-tech__halo" />
            <div className="mk-register-tech__orbit mk-register-tech__orbit--one" />
            <div className="mk-register-tech__orbit mk-register-tech__orbit--two" />

            <div className="mk-register-laptop">
              <div className="mk-register-laptop__screen">
                <div className="mk-register-laptop__topbar">
                  <span />
                  <span />
                  <span />
                  <b>MARKETY / TECH</b>
                </div>
                <div className="mk-register-laptop__content">
                  <div className="mk-register-product-copy">
                    <small>NEW GENERATION</small>
                    <strong>Built for more.</strong>
                    <span>Powerful tech. Exceptional deals.</span>
                  </div>
                  <div className="mk-register-product">
                    <div className="mk-register-product__glow" />
                    <i className="fas fa-laptop" />
                  </div>
                  <div className="mk-register-tech-tags">
                    <span><i className="fas fa-microchip" /> {t('auth.ultraPerformance')}</span>
                    <span><i className="fas fa-bolt" /> {t('auth.fastDelivery')}</span>
                  </div>
                </div>
              </div>
              <div className="mk-register-laptop__base"><i /></div>
            </div>

            <div className="mk-register-float mk-register-float--deal">
              <span><i className="fas fa-tag" /></span>
              <div><small>{t('auth.memberDeal')}</small><strong>{t('auth.save30')}</strong></div>
            </div>
            <div className="mk-register-float mk-register-float--secure">
              <i className="fas fa-shield-alt" />
              {t('auth.secureCheckout')}
            </div>
            <div className="mk-register-float mk-register-float--delivery">
              <i className="fas fa-truck" />
              <span><strong>{t('auth.freeDelivery')}</strong><small>{t('auth.onSelectedTech')}</small></span>
            </div>
          </div>

          <div className="mk-login-features mk-register-features">
            {registerFeatures.map((feature) => (
              <article className="mk-login-feature" key={feature.title}>
                <span className="mk-login-feature__icon">
                  <i className={feature.icon} aria-hidden="true" />
                </span>
                <div>
                  <h2>{feature.title}</h2>
                  <p>{feature.description}</p>
                </div>
              </article>
            ))}
          </div>
        </div>

        <div className="mk-login-stats">
          <div><strong>10K+</strong><span>{t('auth.statProducts')}</span></div>
          <div><strong>25K+</strong><span>{t('auth.statCustomers')}</span></div>
          <div><strong>99.9%</strong><span>{t('auth.statUptime')}</span></div>
        </div>
      </section>

      <section className="mk-login-panel mk-register-panel">
        <motion.div
          className="mk-login-card mk-register-card"
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: 'easeOut' }}
        >
          <div className="mk-login-card__shine" aria-hidden="true" />

          <header className="mk-login-card__header mk-register-card__header">
            <motion.div
              className="mk-login-card__logo"
              initial={{ scale: 0.9, rotate: 6 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={{ duration: 0.4, ease: 'easeOut' }}
            >
              <i className={stage === 'verify' ? 'fas fa-envelope-open-text' : 'fas fa-user-plus'} />
            </motion.div>
            <h2>{stage === 'verify' ? t('auth.verifyYourEmail') : t('auth.createAccount')}</h2>
            <p>
              {stage === 'verify'
                ? t('auth.verifyEmailCopy')
                : t('auth.startShoppingJourney')}
            </p>
          </header>

          <form className="mk-login-form mk-register-form" onSubmit={stage === 'register' ? handleSubmit : handleVerify}>
            {stage === 'register' ? (
              <>
                <div className="mk-login-field">
                  <label htmlFor="register-name">{t('auth.fullName')}</label>
                  <div className="mk-login-input">
                    <i className="far fa-user" aria-hidden="true" />
                    <input
                      id="register-name"
                      type="text"
                      autoComplete="name"
                      placeholder={t('auth.enterFullName')}
                      value={formState.fullName}
                      onChange={(event) => setFormState((prev) => ({ ...prev, fullName: event.target.value }))}
                      required
                    />
                  </div>
                </div>

                <div className="mk-login-field">
                  <label htmlFor="register-email">{t('auth.email')}</label>
                  <div className="mk-login-input">
                    <i className="far fa-envelope" aria-hidden="true" />
                    <input
                      id="register-email"
                      type="email"
                      autoComplete="email"
                      placeholder={t('auth.enterEmail')}
                      value={formState.email}
                      onChange={(event) => setFormState((prev) => ({ ...prev, email: event.target.value }))}
                      required
                    />
                  </div>
                </div>

                <div className="mk-login-field">
                  <label htmlFor="register-password">{t('auth.password')}</label>
                  <div className="mk-login-input">
                    <i className="fas fa-lock" aria-hidden="true" />
                    <input
                      id="register-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      placeholder={t('auth.createPassword')}
                      value={formState.password}
                      onChange={(event) => setFormState((prev) => ({ ...prev, password: event.target.value }))}
                      required
                    />
                    <button
                      type="button"
                      className="mk-login-password-toggle"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                      aria-pressed={showPassword}
                    >
                      <i className={showPassword ? 'far fa-eye-slash' : 'far fa-eye'} />
                    </button>
                  </div>

                  {formState.password && (
                    <div className="mk-register-policy" aria-label={t('auth.passwordRequirementsAria')}>
                      {passwordPolicy.map((rule) => (
                        <span className={rule.passed ? 'is-valid' : ''} key={rule.label}>
                          <i className={rule.passed ? 'fas fa-check-circle' : 'far fa-circle'} />
                          {rule.label}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="mk-login-field">
                  <label htmlFor="register-confirm-password">{t('auth.confirmPassword')}</label>
                  <div
                    className={`mk-login-input ${
                      formState.confirmPassword && formState.password !== formState.confirmPassword
                        ? 'mk-register-input--invalid'
                        : ''
                    }`}
                  >
                    <i className="fas fa-lock" aria-hidden="true" />
                    <input
                      id="register-confirm-password"
                      type={showConfirmPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      placeholder={t('auth.confirmYourPassword')}
                      value={formState.confirmPassword}
                      onChange={(event) =>
                        setFormState((prev) => ({ ...prev, confirmPassword: event.target.value }))
                      }
                      required
                    />
                    <button
                      type="button"
                      className="mk-login-password-toggle"
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      aria-label={showConfirmPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                      aria-pressed={showConfirmPassword}
                    >
                      <i className={showConfirmPassword ? 'far fa-eye-slash' : 'far fa-eye'} />
                    </button>
                  </div>
                  {formState.confirmPassword && formState.password !== formState.confirmPassword && (
                    <span className="mk-register-field-error">
                      <i className="fas fa-exclamation-circle" />
                      {t('auth.passwordsDoNotMatch')}
                    </span>
                  )}
                </div>

                <label className="mk-login-checkbox mk-register-terms" htmlFor="register-terms">
                  <input
                    id="register-terms"
                    type="checkbox"
                    checked={acceptedTerms}
                    onChange={(event) => setAcceptedTerms(event.target.checked)}
                    required
                  />
                  <span aria-hidden="true"><i className="fas fa-check" /></span>
                  <span className="mk-register-terms__copy">
                    {t('auth.agreeToTerms', { terms: t('auth.termsOfService'), privacy: t('auth.privacyPolicy') })}
                  </span>
                </label>

                <button className="mk-login-submit" type="submit" disabled={isSubmitting}>
                  {isSubmitting ? (
                    <>
                      <span className="mk-login-spinner" aria-hidden="true" />
                      {t('auth.creatingAccount')}
                    </>
                  ) : (
                    <>
                      <span>{t('auth.signUp')}</span>
                      <i className="fas fa-arrow-right" aria-hidden="true" />
                    </>
                  )}
                </button>
              </>
            ) : (
              <>
                <div className="mk-register-verification-note">
                  <i className="fas fa-paper-plane" aria-hidden="true" />
                  <div>
                    <strong>{t('auth.codeSentSuccessfully')}</strong>
                    <span>{t('auth.codeSentToEmail', { email: formState.email })}</span>
                  </div>
                </div>

                <div className="mk-register-account-summary">
                  <span><i className="far fa-user" /></span>
                  <div>
                    <strong>{formState.fullName}</strong>
                    <small>{formState.email}</small>
                  </div>
                </div>

                <div className="mk-login-field">
                  <label htmlFor="register-code">{t('auth.verificationCodeLabel')}</label>
                  <div className="mk-login-input mk-login-input--otp">
                    <i className="fas fa-key" aria-hidden="true" />
                    <input
                      id="register-code"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      placeholder="000000"
                      value={otpCode}
                      onChange={(event) => setOtpCode(event.target.value)}
                      required
                      autoFocus
                    />
                  </div>
                </div>

                <button className="mk-login-submit" type="submit" disabled={isVerifying}>
                  {isVerifying ? (
                    <>
                      <span className="mk-login-spinner" aria-hidden="true" />
                      {t('auth.verifying')}
                    </>
                  ) : (
                    <>
                      <span>{t('auth.verifyEmail')}</span>
                      <i className="fas fa-check" aria-hidden="true" />
                    </>
                  )}
                </button>

                <button
                  type="button"
                  className="mk-login-secondary-action"
                  onClick={handleResendOtp}
                  disabled={isResending}
                >
                  {isResending ? (
                    <>
                      <span className="mk-login-spinner" aria-hidden="true" />
                      {t('auth.resendingCode')}
                    </>
                  ) : (
                    <>
                      <i className="fas fa-redo-alt" />
                      {t('common.resendCode')}
                    </>
                  )}
                </button>
              </>
            )}
          </form>

          {stage === 'register' && (
            <>
              <div className="mk-login-divider"><span>{t('auth.orSignUpWith')}</span></div>
              <div className="mk-login-socials mk-register-socials" aria-label={t('auth.socialSignUpOptions')}>
                <GoogleAuthButton
                  mode="signup"
                  onCredential={handleGoogleCredential}
                  busy={isGoogleSubmitting}
                />
              </div>
            </>
          )}

          <p className="mk-login-register">
            {t('auth.alreadyHaveAccountPrefix')} <Link to="/login">{t('auth.signIn')}</Link>
          </p>

          <div className="mk-login-trust">
            <span><i className="fas fa-lock" /> {t('auth.sslSecured')}</span>
            <span><i className="fas fa-shield-alt" /> {t('auth.privacyProtected')}</span>
          </div>
        </motion.div>
      </section>
    </main>
  );
};
