import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

export const NotFoundPage = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();

  return (
    <div
      className="d-flex flex-column align-items-center justify-content-center text-center"
      style={{ minHeight: '70vh', padding: '2rem' }}
    >
      <h1 style={{ fontSize: '6rem', fontWeight: 800, color: '#5B3DC8', lineHeight: 1 }}>404</h1>
      <h2 className="mt-2 mb-3">{t('notFound.title', 'Page Not Found')}</h2>
      <p className="text-muted mb-4" style={{ maxWidth: '420px' }}>
        {t('notFound.message', "The page you're looking for doesn't exist or has been moved.")}
      </p>
      <div className="d-flex gap-3">
        <button
          className="btn btn-primary"
          onClick={() => navigate('/')}
        >
          {t('notFound.goHome', 'Go to Home')}
        </button>
        <button
          className="btn btn-outline-secondary"
          onClick={() => navigate(-1)}
        >
          {t('notFound.goBack', 'Go Back')}
        </button>
      </div>
    </div>
  );
};
