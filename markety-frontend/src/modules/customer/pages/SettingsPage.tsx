import { useState, useEffect } from 'react';
import axios from 'axios';
import { useAuth } from '../../../hooks/useAuth';
import { motion, AnimatePresence } from 'framer-motion';
import { Modal } from 'react-bootstrap';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { addressApi, UserAddress } from '../../../api/addresses';
import { notificationApi, NotificationSettings } from '../../../api/notifications';

export const SettingsPage = () => {
  const { t } = useTranslation();
  const {
    user, 
    updateProfile, 
    requestPasswordChange, 
    confirmPasswordChange, 
    requestEmailChange, 
    verifyOldEmail,
    sendNewOtp,
    confirmEmailChange,
    toggleTwoFactor,
    resend2FA,
    logout,
    refreshCurrentUser,
    requestAccountDeletion,
    confirmAccountDeletion
  } = useAuth();
  
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<'profile' | 'security' | 'addresses' | 'notifications'>('profile');
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(false);
  
  // Profile State
  const [profileData, setProfileData] = useState({
    fullName: '',
    phoneNumber: '',
    address: '',
    dob: ''
  });
  
  // Addresses State
  const [addresses, setAddresses] = useState<UserAddress[]>([]);
  const [showAddressModal, setShowAddressModal] = useState(false);
  const [editingAddress, setEditingAddress] = useState<UserAddress | null>(null);
  const [addressFormData, setAddressFormData] = useState({
    street: '',
    city: '',
    state: '',
    country: 'Egypt',
    zipCode: '',
    isDefault: false
  });

  // Security State
  const [securityData, setSecurityData] = useState({
    newEmail: '',
    newPassword: '',
    confirmPassword: '',
    deletePassword: ''
  });

  // Notifications State
  const [notificationSettings, setNotificationSettings] = useState<NotificationSettings>({
    receiveSupportEmails: true,
    receiveOfferEmails: true,
    notificationEmail: ''
  });

  // OTP Modal State
  const [showOtpModal, setShowOtpModal] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [resendTimer, setResendTimer] = useState(0);
  const [pendingAction, setPendingAction] = useState<'password' | 'email' | 'delete' | null>(null);
  const [emailChangeStep, setEmailChangeStep] = useState<1 | 2>(1); // 1: Old email verification, 2: New email verification
  const [changeEmailToken, setChangeEmailToken] = useState<string | null>(null);
  
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [status, setStatus] = useState<{ type: 'success' | 'error', msg: string } | null>(null);
  const [otpStatus, setOtpStatus] = useState<{ type: 'success' | 'error', msg: string } | null>(null);

  const phoneRegex = /^(?:\+20|0)?1[0125]\d{8}$/;

  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (resendTimer > 0) {
      interval = setInterval(() => {
        setResendTimer((prev) => prev - 1);
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [resendTimer]);

  useEffect(() => {
    if (user) {
      setProfileData({
        fullName: user.fullName || '',
        phoneNumber: user.phoneNumber || '',
        address: user.address || '',
        dob: user.dateOfBirth ? new Date(user.dateOfBirth).toISOString().split('T')[0] : ''
      });
      setTwoFactorEnabled(Boolean(user.twoFactorEnabled));
    }
  }, [user]);

  useEffect(() => {
    if (activeTab === 'addresses') {
      fetchAddresses();
    } else if (activeTab === 'notifications') {
      fetchNotificationSettings();
    }
  }, [activeTab]);

  const fetchNotificationSettings = async () => {
    try {
      const data = await notificationApi.getSettings();
      setNotificationSettings({
        receiveSupportEmails: data.receiveSupportEmails,
        receiveOfferEmails: data.receiveOfferEmails,
        notificationEmail: data.notificationEmail || ''
      });
    } catch (err) {
      console.error('Failed to fetch notification settings', err);
    }
  };

  const fetchAddresses = async () => {
    try {
      const data = await addressApi.getAll();
      setAddresses(data);
    } catch (err) {
      console.error('Failed to fetch addresses', err);
    }
  };

  const handleResendOTP = async () => {
    if (resendTimer > 0 || !user) return;
    try {
      await resend2FA(user.email);
      setResendTimer(60);
    } catch (err) {
      setStatus({ type: 'error', msg: t('settings.failedResendCode') });
    }
  };

  const handleProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (profileData.phoneNumber && !phoneRegex.test(profileData.phoneNumber)) {
      setStatus({ type: 'error', msg: t('settings.phoneInvalidError') });
      return;
    }

    setIsSubmitting(true);
    setStatus(null);
    try {
      await updateProfile({
        fullName: profileData.fullName,
        phoneNumber: profileData.phoneNumber,
        address: profileData.address,
        dateOfBirth: profileData.dob ? new Date(profileData.dob).toISOString() : undefined
      } as any);
      setStatus({ type: 'success', msg: t('settings.profileUpdated') });
      await refreshCurrentUser();
    } catch (err) {
      setStatus({ type: 'error', msg: t('settings.failedUpdateProfile') });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  const handleToggleTwoFactor = async () => {
    if (!user) return;
    setIsSubmitting(true);
    setStatus(null);
    try {
      await toggleTwoFactor(!twoFactorEnabled);
      setTwoFactorEnabled((prev) => !prev);
      setStatus({ type: 'success', msg: t('settings.twoFactorToggled', { state: twoFactorEnabled ? t('settings.twoFactorStateDisabled') : t('settings.twoFactorStateEnabled') }) });
    } catch (err) {
      setStatus({ type: 'error', msg: t('settings.failedUpdateTwoFactor') });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSecurityRequest = async (type: 'password' | 'email' | 'delete') => {
    if (type === 'password' && securityData.newPassword !== securityData.confirmPassword) {
      setStatus({ type: 'error', msg: t('settings.passwordsDoNotMatch') });
      return;
    }
    if (type === 'email' && !securityData.newEmail) {
      setStatus({ type: 'error', msg: t('settings.validEmailRequired') });
      return;
    }
    if (type === 'delete' && !securityData.deletePassword) {
      setStatus({ type: 'error', msg: t('settings.passwordRequiredForDeletion') });
      return;
    }

    setIsSubmitting(true);
    setStatus(null);
    setOtpStatus(null);
    try {
      if (type === 'password') {
        await requestPasswordChange();
      } else if (type === 'email') {
        await requestEmailChange(securityData.newEmail);
        setEmailChangeStep(1);
        setChangeEmailToken(null);
        setOtpStatus({ type: 'success', msg: t('settings.verificationCodeSentCurrentEmail') });
      } else if (type === 'delete') {
        await requestAccountDeletion(securityData.deletePassword);
        setOtpStatus({ type: 'success', msg: t('settings.verificationCodeSentEmail') });
      }
      setPendingAction(type);
      setShowOtpModal(true);
    } catch (err) {
      const message = axios.isAxiosError(err)
        ? (err.response?.data?.message ?? (typeof err.response?.data === 'string' ? err.response?.data : undefined))
        : undefined;
      setStatus({ type: 'error', msg: message || t('settings.failedSendVerificationCode') });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setOtpStatus(null);
    try {
      if (pendingAction === 'password') {
        await confirmPasswordChange(otpCode, securityData.newPassword);
        setSecurityData({ ...securityData, newPassword: '', confirmPassword: '' });
        setStatus({ type: 'success', msg: t('settings.passwordUpdated') });
        setShowOtpModal(false);
        setPendingAction(null);
      } else if (pendingAction === 'email') {
        if (emailChangeStep === 1) {
          // Step 1: Verify old email
          const response = await verifyOldEmail(otpCode);
          const token = response.changeEmailToken;
          setChangeEmailToken(token);

          // Move to Step 2: Send OTP to new email
          await sendNewOtp(securityData.newEmail, token);
          setEmailChangeStep(2);
          setOtpCode('');
          setOtpStatus({ type: 'success', msg: t('settings.verificationCodeSentNewEmail') });
          setIsSubmitting(false);
          return; // Stay in modal for step 2
        } else {
          // Step 2: Confirm new email
          if (!changeEmailToken) throw new Error(t('settings.sessionTokenMissing'));
          await confirmEmailChange(otpCode, changeEmailToken);
          setSecurityData({ ...securityData, newEmail: '' });
          setStatus({ type: 'success', msg: t('settings.emailUpdated') });
          setShowOtpModal(false);
          setPendingAction(null);
        }
      } else if (pendingAction === 'delete') {
        await confirmAccountDeletion(securityData.deletePassword, otpCode);
        setSecurityData({ ...securityData, deletePassword: '' });
        setStatus({ type: 'success', msg: t('settings.accountDeleted') });
        setShowOtpModal(false);
        setPendingAction(null);
        navigate('/');
      }
      setOtpCode('');
    } catch (err) {
      const message = axios.isAxiosError(err)
        ? (err.response?.data?.message ?? (typeof err.response?.data === 'string' ? err.response?.data : undefined))
        : undefined;
      setOtpStatus({ type: 'error', msg: message || t('settings.invalidVerificationCode') });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAddressSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      if (editingAddress) {
        await addressApi.update(editingAddress.id, addressFormData);
      } else {
        await addressApi.add(addressFormData);
      }
      setShowAddressModal(false);
      fetchAddresses();
      // If default was set, update user's main address too
      if (addressFormData.isDefault) {
        await updateProfile({
          fullName: profileData.fullName,
          address: `${addressFormData.street}, ${addressFormData.city}`
        });
      }
    } catch (err) {
      console.error('Failed to save address', err);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteAddress = async (id: string) => {
    if (!window.confirm(t('settings.deleteAddressConfirm'))) return;
    try {
      await addressApi.delete(id);
      fetchAddresses();
    } catch (err) {
      console.error('Failed to delete address', err);
    }
  };

  const handleSetDefaultAddress = async (id: string) => {
    try {
      await addressApi.setDefault(id);
      fetchAddresses();
      await refreshCurrentUser();
    } catch (err) {
      console.error('Failed to set default address', err);
    }
  };

  const handleNotificationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setStatus(null);
    try {
      await notificationApi.updateSettings({
        receiveSupportEmails: notificationSettings.receiveSupportEmails,
        receiveOfferEmails: notificationSettings.receiveOfferEmails,
        notificationEmail: notificationSettings.notificationEmail || undefined
      });
      setStatus({ type: 'success', msg: t('settings.notificationSettingsUpdated') });
    } catch (err) {
      setStatus({ type: 'error', msg: t('settings.failedUpdateNotificationSettings') });
    } finally {
      setIsSubmitting(false);
    }
  };

  const menuItems = [
    { id: 'profile', label: t('settings.menuProfile'), icon: 'fa-user' },
    { id: 'security', label: t('settings.menuSecurity'), icon: 'fa-shield-alt' },
    { id: 'addresses', label: t('settings.menuAddresses'), icon: 'fa-map-marker-alt' },
    { id: 'notifications', label: t('settings.menuNotifications'), icon: 'fa-bell' },
  ];

  if (!user) return null;

  return (
    <div className="settings-page bg-light min-vh-100 pb-5">
      {/* Premium Gradient Header */}
      <div className="settings-banner position-relative overflow-hidden" style={{ 
        background: 'linear-gradient(135deg, #4c1d95 0%, #7c3aed 100%)',
        padding: '80px 0 120px 0',
        marginBottom: '-60px'
      }}>
        <div className="container position-relative z-1">
          <div className="row align-items-center">
            <div className="col-lg-6 text-white">
              <nav aria-label="breadcrumb">
                <ol className="breadcrumb text-white-50 mb-2 small">
                  <li className="breadcrumb-item"><a href="/" className="text-white-50 text-decoration-none">{t('settings.breadcrumbHome')}</a></li>
                  <li className="breadcrumb-item active text-white" aria-current="page">{t('settings.breadcrumbAccount')}</li>
                </ol>
              </nav>
              <h1 className="display-4 fw-bold mb-2">{t('settings.pageTitle')}</h1>
              <p className="lead opacity-75">{t('settings.pageSubtitle')}</p>
            </div>
            <div className="col-lg-6 d-none d-lg-flex justify-content-end">
                <div className="header-icon-container">
                    <i className="fas fa-shield-alt text-white opacity-25" style={{ fontSize: '180px' }} />
                    <div className="security-badge-overlay shadow-lg">
                        <i className="fas fa-lock text-primary fs-2" />
                    </div>
                </div>
            </div>
          </div>
        </div>
        <div className="position-absolute top-0 end-0 p-5 opacity-10">
          <i className="fas fa-ellipsis-h fs-1 text-white" />
        </div>
      </div>

      <div className="container position-relative z-2">
        <div className="row g-4">
          <div className="col-xl-3 col-lg-4">
            <div className="card border-0 shadow-sm rounded-4 overflow-hidden">
              <div className="card-body p-4">
                <h6 className="text-muted small fw-bold text-uppercase mb-4">{t('settings.myAccount')}</h6>
                <div className="nav flex-column gap-2">
                  {menuItems.map(item => (
                    <button
                      key={item.id}
                      onClick={() => setActiveTab(item.id as any)}
                      className={`nav-link border-0 text-start d-flex align-items-center gap-3 px-3 py-3 rounded-3 transition-all ${
                        activeTab === item.id 
                        ? 'bg-primary-subtle text-primary fw-bold' 
                        : 'bg-transparent text-muted'
                      }`}
                    >
                      <i className={`fas ${item.icon} ${activeTab === item.id ? 'text-primary' : 'text-muted-light'}`} style={{ width: '20px' }} />
                      {item.label}
                    </button>
                  ))}
                </div>

                <div className="mt-5 p-4 rounded-4 bg-primary-subtle bg-opacity-10 border border-primary border-opacity-10">
                    <div className="d-flex align-items-center gap-2 mb-2">
                        <i className="fas fa-headphones-alt text-primary fs-4" />
                        <span className="fw-bold text-primary">{t('settings.needHelp')}</span>
                    </div>
                    <p className="small text-muted mb-3">{t('settings.needHelpCopy')}</p>
                    <button
                      className="btn btn-link p-0 text-primary fw-bold text-decoration-none small"
                      onClick={() => navigate('/contact')}
                    >
                        {t('settings.contactSupport')} <i className="fas fa-chevron-right ms-1 small" />
                    </button>
                </div>
              </div>
            </div>
          </div>

          <div className="col-xl-6 col-lg-8">
            <div className="card border-0 shadow-sm rounded-4">
              <div className="card-body p-4 p-md-5">
                <AnimatePresence mode="wait">
                  {activeTab === 'profile' && (
                    <motion.div
                      key="profile"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -10 }}
                    >
                      <div className="d-flex align-items-center justify-content-between mb-4">
                        <div>
                          <h4 className="fw-bold mb-1">{t('settings.profileInformation')}</h4>
                          <p className="text-muted small mb-0">{t('settings.profileInformationCopy')}</p>
                        </div>
                        <div className="rounded-circle bg-primary-subtle text-primary d-flex align-items-center justify-content-center" style={{ width: 50, height: 50 }}>
                          <i className="fas fa-user-circle fs-3" />
                        </div>
                      </div>

                      {status && (
                        <div className={`alert alert-${status.type === 'success' ? 'success' : 'danger'} border-0 shadow-sm mb-4`}>
                          {status.msg}
                        </div>
                      )}

                      <form onSubmit={handleProfileSubmit}>
                        <div className="row g-4">
                          <div className="col-md-6">
                            <label className="form-label small fw-bold text-muted">{t('settings.fullName')}</label>
                            <input
                              type="text"
                              className="form-control form-control-lg bg-light border-0"
                              value={profileData.fullName}
                              onChange={(e) => setProfileData({...profileData, fullName: e.target.value})}
                              required
                            />
                          </div>
                          <div className="col-md-6">
                            <label className="form-label small fw-bold text-muted">{t('settings.emailAddress')}</label>
                            <input
                              type="email"
                              className="form-control form-control-lg bg-light border-0"
                              value={user.email}
                              disabled
                            />
                          </div>
                          <div className="col-md-6">
                            <label className="form-label small fw-bold text-muted">{t('settings.phoneNumber')}</label>
                            <input
                              type="tel"
                              className={`form-control form-control-lg bg-light border-0 ${profileData.phoneNumber && !phoneRegex.test(profileData.phoneNumber) ? 'is-invalid' : ''}`}
                              value={profileData.phoneNumber}
                              onChange={(e) => setProfileData({...profileData, phoneNumber: e.target.value})}
                              placeholder={t('settings.phoneNumberPlaceholder')}
                            />
                            <div className="invalid-feedback">{t('settings.phoneNumberInvalid')}</div>
                          </div>
                          <div className="col-md-6">
                            <label className="form-label small fw-bold text-muted">{t('settings.dateOfBirth')}</label>
                            <input
                              type="date"
                              className="form-control form-control-lg bg-light border-0"
                              value={profileData.dob}
                              onChange={(e) => setProfileData({...profileData, dob: e.target.value})}
                            />
                          </div>
                          <div className="col-12 mt-5">
                            <div className="p-4 rounded-4 bg-light border border-dashed text-center mb-4">
                               <i className="fas fa-map-marker-alt text-primary mb-2 d-block fs-4" />
                               <p className="small text-muted mb-0">{t('settings.manageAddressesHintPrefix')} <strong>{t('settings.manageAddressesHintTab')}</strong> {t('settings.manageAddressesHintSuffix')}</p>
                            </div>
                            <button type="submit" className="btn btn-primary btn-lg px-4 d-flex align-items-center gap-2" disabled={isSubmitting}>
                              <i className="fas fa-edit" />
                              {isSubmitting ? t('settings.saving') : t('settings.updatePersonalInfo')}
                            </button>
                          </div>
                        </div>
                      </form>
                    </motion.div>
                  )}

                  {activeTab === 'security' && (
                    <motion.div
                      key="security"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -10 }}
                    >
                      <div className="d-flex align-items-center justify-content-between mb-4">
                        <div>
                          <h4 className="fw-bold mb-1">{t('settings.securityLogin')}</h4>
                          <p className="text-muted small mb-0">{t('settings.securityLoginCopy')}</p>
                        </div>
                        <div className="rounded-circle bg-danger-subtle text-danger d-flex align-items-center justify-content-center" style={{ width: 50, height: 50 }}>
                          <i className="fas fa-shield-alt fs-3" />
                        </div>
                      </div>

                      {status && (
                        <div className={`alert alert-${status.type === 'success' ? 'success' : 'danger'} border-0 shadow-sm mb-4`}>
                          {status.msg}
                        </div>
                      )}

                      <div className="security-section mb-5 p-4 rounded-4 bg-light">
                        <h6 className="fw-bold mb-3">{t('settings.changeEmailAddress')}</h6>
                        <div className="row g-3">
                          <div className="col-md-8">
                            <input
                              type="email"
                              className="form-control form-control-lg border-0 shadow-sm"
                              placeholder={t('settings.newEmailAddress')}
                              value={securityData.newEmail}
                              onChange={(e) => setSecurityData({...securityData, newEmail: e.target.value})}
                            />
                          </div>
                          <div className="col-md-4">
                            <button
                              className="btn btn-primary btn-lg w-100 shadow-sm"
                              onClick={() => handleSecurityRequest('email')}
                              disabled={isSubmitting}
                            >
                              {t('settings.updateEmail')}
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="security-section mb-5 p-4 rounded-4 bg-light">
                        <div className="d-flex align-items-center justify-content-between mb-3">
                            <h6 className="fw-bold mb-0">{t('settings.twoFactorAuthentication')}</h6>
                            <span className={`badge ${twoFactorEnabled ? 'bg-success' : 'bg-secondary'}`}>
                                {twoFactorEnabled ? t('settings.active') : t('settings.inactive')}
                            </span>
                        </div>
                        <p className="small text-muted mb-4">{t('settings.twoFactorCopy')}</p>
                        <button
                          className={`btn btn-${twoFactorEnabled ? 'outline-danger' : 'primary'} btn-lg px-4`}
                          onClick={handleToggleTwoFactor}
                          disabled={isSubmitting}
                        >
                          {twoFactorEnabled ? t('settings.disable2FA') : t('settings.enable2FA')}
                        </button>
                      </div>

                      <div className="security-section p-4 rounded-4 bg-light">
                        <h6 className="fw-bold mb-3">{t('settings.updatePassword')}</h6>
                        <div className="row g-4">
                          <div className="col-md-6">
                            <label className="form-label small text-muted">{t('settings.newPassword')}</label>
                            <input
                              type="password"
                              className="form-control form-control-lg border-0 shadow-sm"
                              value={securityData.newPassword}
                              onChange={(e) => setSecurityData({...securityData, newPassword: e.target.value})}
                            />
                          </div>
                          <div className="col-md-6">
                            <label className="form-label small text-muted">{t('settings.confirmPassword')}</label>
                            <input
                              type="password"
                              className="form-control form-control-lg border-0 shadow-sm"
                              value={securityData.confirmPassword}
                              onChange={(e) => setSecurityData({...securityData, confirmPassword: e.target.value})}
                            />
                          </div>
                          <div className="col-12 mt-4">
                            <button
                              className="btn btn-primary btn-lg px-5 shadow-sm"
                              onClick={() => handleSecurityRequest('password')}
                              disabled={isSubmitting}
                            >
                              {t('settings.saveNewPassword')}
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="security-section p-4 rounded-4 bg-light mt-4 border border-danger border-opacity-25">
                        <div className="d-flex align-items-center justify-content-between mb-3">
                            <h6 className="fw-bold text-danger mb-0">{t('settings.deleteAccount')}</h6>
                            <i className="fas fa-exclamation-triangle text-danger opacity-75" />
                        </div>
                        <p className="small text-muted mb-4">{t('settings.deleteAccountCopy')}</p>
                        <div className="row g-4">
                          <div className="col-md-8">
                            <input
                              type="password"
                              className="form-control form-control-lg border-danger shadow-sm"
                              placeholder={t('settings.deleteAccountPlaceholder')}
                              value={securityData.deletePassword}
                              onChange={(e) => setSecurityData({...securityData, deletePassword: e.target.value})}
                            />
                          </div>
                          <div className="col-md-4">
                            <button
                              className="btn btn-outline-danger btn-lg w-100 shadow-sm"
                              onClick={() => handleSecurityRequest('delete')}
                              disabled={isSubmitting}
                            >
                              {t('settings.deleteAccount')}
                            </button>
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  )}

                  {activeTab === 'addresses' && (
                    <motion.div
                      key="addresses"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -10 }}
                    >
                      <div className="d-flex align-items-center justify-content-between mb-4">
                        <div>
                          <h4 className="fw-bold mb-1">{t('settings.myAddresses')}</h4>
                          <p className="text-muted small mb-0">{t('settings.myAddressesCopy')}</p>
                        </div>
                        <button
                          className="btn btn-primary btn-sm rounded-3 px-3"
                          onClick={() => {
                            setEditingAddress(null);
                            setAddressFormData({ street: '', city: '', state: '', country: 'Egypt', zipCode: '', isDefault: false });
                            setShowAddressModal(true);
                          }}
                        >
                          <i className="fas fa-plus me-2" />{t('settings.addNew')}
                        </button>
                      </div>

                      <div className="row g-3">
                        {addresses.length === 0 ? (
                          <div className="col-12 text-center py-5 text-muted">
                            <i className="fas fa-map-marker-alt fs-1 opacity-25 mb-3" />
                            <p>{t('settings.noAddressesFound')}</p>
                          </div>
                        ) : (
                          addresses.map(addr => (
                            <div className="col-12" key={addr.id}>
                              <div className={`card border-${addr.isDefault ? 'primary' : '0'} shadow-sm rounded-4 ${addr.isDefault ? 'bg-primary-subtle bg-opacity-10' : 'bg-light'}`}>
                                <div className="card-body p-3">
                                  <div className="d-flex justify-content-between align-items-start">
                                    <div>
                                      <div className="d-flex align-items-center gap-2 mb-1">
                                        <h6 className="fw-bold mb-0">{addr.street}</h6>
                                        {addr.isDefault && <span className="badge bg-primary small">{t('settings.shippingAddressBadge')}</span>}
                                      </div>
                                      <p className="text-muted small mb-0">{addr.city}, {addr.state} {addr.zipCode}</p>
                                      <p className="text-muted small mb-0">{addr.country}</p>
                                    </div>
                                    <div className="d-flex gap-2">
                                      {!addr.isDefault && (
                                        <button className="btn btn-sm btn-outline-primary" onClick={() => handleSetDefaultAddress(addr.id)}>
                                          {t('settings.shipToThisAddress')}
                                        </button>
                                      )}
                                      <button className="btn btn-sm btn-light" onClick={() => {
                                        setEditingAddress(addr);
                                        setAddressFormData({ ...addr, state: addr.state || '', zipCode: addr.zipCode || '', country: addr.country || 'Egypt' });
                                        setShowAddressModal(true);
                                      }}>
                                        <i className="fas fa-pen small" />
                                      </button>
                                      <button className="btn btn-sm btn-light text-danger" onClick={() => handleDeleteAddress(addr.id)}>
                                        <i className="fas fa-trash small" />
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </motion.div>
                  )}

                  {['notifications'].includes(activeTab) && (
                    <motion.div
                      key="coming-soon"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      className="text-center py-5"
                    >
                      <i className="fas fa-tools fs-1 text-muted opacity-25 mb-3" />
                      <h4 className="text-muted">{t('settings.comingSoonHeading', { tab: activeTab })}</h4>
                      <p className="text-muted-light small">{t('settings.comingSoonCopy')}</p>
                      <button className="btn btn-sm btn-outline-primary mt-3" onClick={() => setActiveTab('profile')}>{t('settings.backToProfile')}</button>
                    </motion.div>
                  )}

                  {activeTab === 'notifications' && (
                    <motion.div
                      key="notifications"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -10 }}
                    >
                      <div className="d-flex align-items-center justify-content-between mb-4">
                        <div>
                          <h4 className="fw-bold mb-1">{t('settings.notificationPreferences')}</h4>
                          <p className="text-muted small mb-0">{t('settings.notificationPreferencesCopy')}</p>
                        </div>
                        <div className="rounded-circle bg-warning-subtle text-warning d-flex align-items-center justify-content-center" style={{ width: 50, height: 50 }}>
                          <i className="fas fa-envelope-open-text fs-3" />
                        </div>
                      </div>

                      {status && (
                        <div className={`alert alert-${status.type === 'success' ? 'success' : 'danger'} border-0 shadow-sm mb-4`}>
                          {status.msg}
                        </div>
                      )}

                      <form onSubmit={handleNotificationSubmit}>
                        <div className="card border-0 bg-light rounded-4 mb-4">
                          <div className="card-body p-4">
                            <h6 className="fw-bold mb-4">{t('settings.emailPreferences')}</h6>

                            <div className="d-flex justify-content-between align-items-center mb-4">
                              <div>
                                <h6 className="mb-1 fw-semibold text-dark">{t('settings.supportResponses')}</h6>
                                <p className="small text-muted mb-0">{t('settings.supportResponsesCopy')}</p>
                              </div>
                              <div className="form-check form-switch">
                                <input
                                  className="form-check-input"
                                  type="checkbox"
                                  role="switch"
                                  style={{ width: '40px', height: '20px', cursor: 'pointer' }}
                                  checked={notificationSettings.receiveSupportEmails}
                                  onChange={(e) => setNotificationSettings({...notificationSettings, receiveSupportEmails: e.target.checked})}
                                />
                              </div>
                            </div>

                            <hr className="my-4 text-muted opacity-25" />

                            <div className="d-flex justify-content-between align-items-center">
                              <div>
                                <h6 className="mb-1 fw-semibold text-dark">{t('settings.offersAndPromotions')}</h6>
                                <p className="small text-muted mb-0">{t('settings.offersAndPromotionsCopy')}</p>
                              </div>
                              <div className="form-check form-switch">
                                <input
                                  className="form-check-input"
                                  type="checkbox"
                                  role="switch"
                                  style={{ width: '40px', height: '20px', cursor: 'pointer' }}
                                  checked={notificationSettings.receiveOfferEmails}
                                  onChange={(e) => setNotificationSettings({...notificationSettings, receiveOfferEmails: e.target.checked})}
                                />
                              </div>
                            </div>
                          </div>
                        </div>

                        <div className="card border-0 bg-light rounded-4 mb-4">
                          <div className="card-body p-4">
                            <h6 className="fw-bold mb-3">{t('settings.notificationEmail')}</h6>
                            <p className="small text-muted mb-4">{t('settings.notificationEmailCopy')}</p>

                            <div>
                              <input
                                type="email"
                                className="form-control form-control-lg border-0 shadow-sm"
                                placeholder={t('settings.notificationEmailPlaceholder')}
                                value={notificationSettings.notificationEmail}
                                onChange={(e) => setNotificationSettings({...notificationSettings, notificationEmail: e.target.value})}
                              />
                            </div>
                          </div>
                        </div>

                        <button type="submit" className="btn btn-primary btn-lg px-5 shadow-sm d-flex align-items-center gap-2" disabled={isSubmitting}>
                          <i className="fas fa-save" />
                          {isSubmitting ? t('settings.savingPreferences') : t('settings.savePreferences')}
                        </button>
                      </form>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </div>

          <div className="col-xl-3">
            <div className="card border-0 shadow-sm rounded-4 mb-4">
              <div className="card-body p-4">
                <div className="d-flex align-items-center justify-content-between mb-4">
                    <h6 className="fw-bold mb-0">{t('settings.quickShortcuts')}</h6>
                    <i className="fas fa-th text-muted-light small" />
                </div>
                <div className="d-flex flex-column gap-3">
                    <button className="btn btn-light border-0 p-3 text-start d-flex align-items-center justify-content-between rounded-3" onClick={() => navigate('/orders')}>
                        <div className="d-flex align-items-center gap-3">
                            <i className="fas fa-shopping-bag text-primary" />
                            <span className="fw-semibold small">{t('settings.myOrders')}</span>
                        </div>
                        <i className="fas fa-chevron-right small text-muted-light" />
                    </button>
                    <button className="btn btn-light border-0 p-3 text-start d-flex align-items-center justify-content-between rounded-3" onClick={() => navigate('/profile')}>
                        <div className="d-flex align-items-center gap-3">
                            <i className="fas fa-heart text-primary" />
                            <span className="fw-semibold small">{t('settings.wishlist')}</span>
                        </div>
                        <i className="fas fa-chevron-right small text-muted-light" />
                    </button>
                </div>
              </div>
            </div>

            <div className="card border-0 shadow-sm rounded-4 bg-white">
              <div className="card-body p-4">
                <div className="d-flex align-items-center justify-content-between mb-3">
                    <h6 className="fw-bold mb-0">{t('settings.accountSecurity')}</h6>
                    <i className="fas fa-shield-alt text-danger opacity-50 small" />
                </div>
                <p className="small text-muted mb-4">{t('settings.accountSecurityCopy')}</p>
                <button className="btn btn-danger btn-lg w-100 d-flex align-items-center justify-content-center gap-2 rounded-3 py-3" onClick={handleLogout}>
                    <i className="fas fa-sign-out-alt" />
                    <span className="fw-bold">{t('settings.logoutAccount')}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <style>{`
        .header-icon-container { position: relative; padding: 20px; }
        .security-badge-overlay {
            position: absolute; bottom: 20px; right: 20px; background: white;
            width: 80px; height: 80px; border-radius: 20px;
            display: flex; align-items: center; justify-content: center; transform: rotate(-10deg);
        }
        .text-muted-light { color: #adb5bd; }
        .bg-primary-subtle { background-color: #e0e7ff; }
        .btn-primary { background-color: #7c3aed; border-color: #7c3aed; }
        .btn-primary:hover { background-color: #6d28d9; border-color: #6d28d9; }
        .nav-link:hover { background-color: #f8fafc; }
        .transition-all { transition: all 0.2s ease-in-out; }
        .letter-spacing-lg { letter-spacing: 0.5rem; }
        .otp-modal .modal-content, .address-modal .modal-content { border-radius: 24px; border: none; }
      `}</style>

      {/* OTP Verification Modal */}
      <Modal show={showOtpModal} onHide={() => setShowOtpModal(false)} centered className="otp-modal">
        <Modal.Body className="p-5 text-center">
          <div className="mb-4">
            <span className="rounded-circle bg-primary-subtle text-primary d-inline-flex align-items-center justify-content-center mb-3" style={{ width: 80, height: 80 }}>
              <i className="fas fa-shield-alt fs-1" />
            </span>
            <h3 className="fw-bold">
              {pendingAction === 'email'
                ? (emailChangeStep === 1 ? t('settings.verifyCurrentEmail') : t('settings.verifyNewEmail'))
                : pendingAction === 'delete'
                ? t('settings.confirmAccountDeletion')
                : t('settings.securityVerification')}
            </h3>
            <p className="text-muted">
              {pendingAction === 'email'
                ? (emailChangeStep === 1
                    ? t('settings.verifyCurrentEmailCopy')
                    : t('settings.verifyNewEmailCopy', { email: securityData.newEmail }))
                : pendingAction === 'delete'
                ? t('settings.confirmAccountDeletionCopy')
                : t('settings.securityVerificationCopy')}
            </p>
          </div>
          <form onSubmit={handleVerifyOtp}>
            {otpStatus && (
              <div className={`alert alert-${otpStatus.type === 'success' ? 'success' : 'danger'} border-0 shadow-sm mb-4`}>
                {otpStatus.msg}
              </div>
            )}
            <div className="mb-4">
              <input
                type="text"
                className="form-control form-control-lg text-center fw-bold fs-2 letter-spacing-lg"
                placeholder={t('settings.otpPlaceholder')}
                maxLength={6}
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value)}
                required
                autoFocus
              />
            </div>
            <div className="d-grid gap-2">
              <button className="btn btn-primary btn-lg" type="submit" disabled={isSubmitting}>
                {isSubmitting ? t('settings.verifying') : t('settings.confirmAction')}
              </button>
              <div className="text-center py-2">
                <button type="button" className="btn btn-link btn-sm text-decoration-none" onClick={handleResendOTP} disabled={resendTimer > 0}>
                  {resendTimer > 0 ? t('settings.resendCodeIn', { seconds: resendTimer }) : t('settings.resendVerificationCode')}
                </button>
              </div>
              <button type="button" className="btn btn-link text-muted text-decoration-none" onClick={() => {
                setShowOtpModal(false);
                setOtpCode('');
                setOtpStatus(null);
                setPendingAction(null);
              }}>{t('settings.cancelRequest')}</button>
            </div>
          </form>
        </Modal.Body>
      </Modal>

      {/* Address Modal */}
      <Modal show={showAddressModal} onHide={() => setShowAddressModal(false)} centered className="address-modal">
        <Modal.Header closeButton className="border-0 p-4 pb-0">
          <Modal.Title className="fw-bold">{editingAddress ? t('settings.editAddress') : t('settings.addNewAddress')}</Modal.Title>
        </Modal.Header>
        <Modal.Body className="p-4">
          <form onSubmit={handleAddressSubmit}>
            <div className="row g-3">
              <div className="col-12">
                <label className="form-label small fw-bold">{t('settings.streetAddress')}</label>
                <input
                  type="text"
                  className="form-control"
                  value={addressFormData.street}
                  onChange={(e) => setAddressFormData({...addressFormData, street: e.target.value})}
                  required
                />
              </div>
              <div className="col-md-6">
                <label className="form-label small fw-bold">{t('settings.city')}</label>
                <input
                  type="text"
                  className="form-control"
                  value={addressFormData.city}
                  onChange={(e) => setAddressFormData({...addressFormData, city: e.target.value})}
                  required
                />
              </div>
              <div className="col-md-6">
                <label className="form-label small fw-bold">{t('settings.stateProvince')}</label>
                <input
                  type="text"
                  className="form-control"
                  value={addressFormData.state}
                  onChange={(e) => setAddressFormData({...addressFormData, state: e.target.value})}
                />
              </div>
              <div className="col-md-6">
                <label className="form-label small fw-bold">{t('settings.zipPostalCode')}</label>
                <input
                  type="text"
                  className="form-control"
                  value={addressFormData.zipCode}
                  onChange={(e) => setAddressFormData({...addressFormData, zipCode: e.target.value})}
                />
              </div>
              <div className="col-md-6">
                <label className="form-label small fw-bold">{t('settings.country')}</label>
                <select
                  className="form-select"
                  value={addressFormData.country}
                  onChange={(e) => setAddressFormData({...addressFormData, country: e.target.value})}
                >
                  <option value="Egypt">{t('settings.countryEgypt')}</option>
                  <option value="Saudi Arabia">{t('settings.countrySaudiArabia')}</option>
                  <option value="UAE">{t('settings.countryUAE')}</option>
                </select>
              </div>
              <div className="col-12">
                <div className="form-check">
                  <input
                    className="form-check-input"
                    type="checkbox"
                    id="isDefault"
                    checked={addressFormData.isDefault}
                    onChange={(e) => setAddressFormData({...addressFormData, isDefault: e.target.checked})}
                  />
                  <label className="form-check-label" htmlFor="isDefault">{t('settings.setAsPrimaryAddress')}</label>
                </div>
              </div>
              <div className="col-12 mt-4">
                <button type="submit" className="btn btn-primary w-100 btn-lg" disabled={isSubmitting}>
                  {isSubmitting ? t('settings.savingAddress') : t('settings.saveAddress')}
                </button>
              </div>
            </div>
          </form>
        </Modal.Body>
      </Modal>
    </div>
  );
};

