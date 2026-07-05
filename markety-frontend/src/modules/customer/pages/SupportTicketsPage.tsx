import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { supportApi } from '../../../api';
import { useAuth } from '../../../hooks/useAuth';
import { PageHeader } from '../../../components/common/PageHeader';
import { LoadingOverlay } from '../../../components/common/LoadingOverlay';
import { formatDateTime } from '../../../utils/date';

const supportHeroImage = `${process.env.PUBLIC_URL}/template/img/tech-page-header.svg`;

const statusBadgeClass = (status: string) => {
  if (status === 'Replied') return 'bg-success-subtle text-success';
  if (status === 'Closed') return 'bg-secondary-subtle text-secondary';
  return 'bg-primary-subtle text-primary';
};

export const SupportTicketsPage = () => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();

  const {
    data: tickets,
    isLoading,
    isError,
  } = useQuery({
    queryKey: ['support', 'mine'],
    queryFn: () => supportApi.getMine(),
    enabled: Boolean(user),
  });

  if (!user) {
    return (
      <>
        <PageHeader
          title={t('supportTickets.heroTitle')}
          subtitle={t('supportTickets.heroSubtitleGuest')}
          image={supportHeroImage}
          eyebrow={t('supportTickets.heroEyebrow')}
        />
        <div className="container py-5 text-center">
          <h2 className="text-primary mb-3">{t('supportTickets.accessHeading')}</h2>
          <button className="btn btn-primary" onClick={() => navigate('/login', { state: { from: '/support' } })}>
            {t('supportTickets.loginToContinue')}
          </button>
        </div>
      </>
    );
  }

  if (isLoading) {
    return (
      <>
        <PageHeader
          title={t('supportTickets.heroTitle')}
          subtitle={t('supportTickets.heroSubtitle')}
          image={supportHeroImage}
          eyebrow={t('supportTickets.heroEyebrow')}
        />
        <LoadingOverlay />
      </>
    );
  }

  if (isError || !tickets) {
    return (
      <>
        <PageHeader
          title={t('supportTickets.heroTitle')}
          subtitle={t('supportTickets.heroSubtitleError')}
          image={supportHeroImage}
          eyebrow={t('supportTickets.heroEyebrow')}
        />
        <div className="container py-5 text-center">
          <h2 className="text-danger">{t('supportTickets.unableToLoad')}</h2>
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={t('supportTickets.heroTitle')}
        subtitle={t('supportTickets.heroSubtitle')}
        image={supportHeroImage}
        eyebrow={t('supportTickets.heroEyebrow')}
      />
      <div className="container py-5">
        <div className="d-flex justify-content-between align-items-center mb-4">
          <h1 className="fw-bold mb-0">{t('supportTickets.pageHeading')}</h1>
          <button className="btn btn-outline-primary" onClick={() => navigate('/contact')}>
            <i className="fas fa-plus me-2" />
            {t('supportTickets.newTicket')}
          </button>
        </div>

        {tickets.length === 0 ? (
          <div className="text-center py-5">
            <div className="d-inline-flex align-items-center justify-content-center rounded-circle mb-3"
              style={{ width: 72, height: 72, background: '#f1f5f9' }}>
              <i className="fas fa-headset" style={{ fontSize: '1.8rem', color: '#cbd5e1' }} />
            </div>
            <h3 className="text-muted mb-3">{t('supportTickets.noTicketsYet')}</h3>
            <button className="btn btn-primary" onClick={() => navigate('/contact')}>
              {t('supportTickets.contactSupport')}
            </button>
          </div>
        ) : (
          <div className="row g-4">
            {tickets.map((ticket) => (
              <div className="col-12 col-md-6" key={ticket.id}>
                <div
                  className="card border-0 shadow-sm h-100"
                  style={{ cursor: 'pointer' }}
                  onClick={() => navigate(`/support/${ticket.id}`)}
                >
                  <div className="card-body d-flex flex-column">
                    <div className="d-flex justify-content-between align-items-start mb-2 gap-2">
                      <h5 className="fw-semibold mb-0" dir="auto">{ticket.subject}</h5>
                      <span className={`badge rounded-pill ${statusBadgeClass(ticket.status)}`}>
                        {ticket.status === 'Replied' && t('supportTickets.statusReplied')}
                        {ticket.status === 'Closed' && t('supportTickets.statusClosed')}
                        {ticket.status === 'Open' && t('supportTickets.statusOpen')}
                      </span>
                    </div>
                    <p className="text-muted mb-2" dir="auto" style={{
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      display: '-webkit-box',
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: 'vertical',
                    }}>
                      {ticket.message}
                    </p>
                    <p className="text-muted small mb-0">{t('supportTickets.submittedOn', { date: formatDateTime(ticket.createdAt) })}</p>
                    <div className="mt-auto pt-3">
                      {ticket.adminReply ? (
                        <div className="d-flex align-items-center gap-2 text-success small fw-semibold">
                          <i className="fas fa-check-circle" />
                          {t('supportTickets.hasReply')}
                        </div>
                      ) : (
                        <div className="d-flex align-items-center gap-2 text-muted small">
                          <i className="fas fa-clock" />
                          {t('supportTickets.awaitingReply')}
                        </div>
                      )}
                      <button className="btn btn-outline-primary w-100 mt-2">
                        {t('supportTickets.viewTicket')}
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
