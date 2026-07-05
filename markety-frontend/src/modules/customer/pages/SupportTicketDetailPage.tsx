import { useQuery } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { supportApi } from '../../../api';
import { PageHeader } from '../../../components/common/PageHeader';
import { LoadingOverlay } from '../../../components/common/LoadingOverlay';
import { formatDateTime } from '../../../utils/date';

const supportHeroImage = `${process.env.PUBLIC_URL}/template/img/tech-page-header.svg`;

export const SupportTicketDetailPage = () => {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const {
    data: ticket,
    isLoading,
    isError,
  } = useQuery({
    queryKey: ['support', id],
    queryFn: () => supportApi.getById(id!),
    enabled: Boolean(id),
  });

  if (isLoading) {
    return (
      <>
        <PageHeader
          title={t('supportTickets.detailHeroTitle')}
          subtitle={t('supportTickets.heroSubtitleLoading')}
          image={supportHeroImage}
          eyebrow={t('supportTickets.heroEyebrow')}
        />
        <LoadingOverlay />
      </>
    );
  }

  if (isError || !ticket) {
    return (
      <>
        <PageHeader
          title={t('supportTickets.detailHeroTitle')}
          subtitle={t('supportTickets.heroSubtitleError')}
          image={supportHeroImage}
          eyebrow={t('supportTickets.heroEyebrow')}
        />
        <div className="container py-5 text-center">
          <h2 className="text-danger">{t('supportTickets.ticketNotFound')}</h2>
          <button className="btn btn-primary mt-3" onClick={() => navigate('/support')}>
            {t('supportTickets.backToTickets')}
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={t('supportTickets.detailHeroTitle')}
        subtitle={ticket.subject}
        image={supportHeroImage}
        eyebrow={t('supportTickets.heroEyebrow')}
      />
      <div className="container py-5">
        <div className="d-flex flex-column flex-md-row justify-content-between align-items-start align-items-md-center gap-2 mb-4">
          <div>
            <h1 className="fw-bold mb-1" dir="auto">{ticket.subject}</h1>
            <p className="text-muted mb-0">{t('supportTickets.submittedOn', { date: formatDateTime(ticket.createdAt) })}</p>
          </div>
          <span className={`badge rounded-pill fs-6 px-3 py-2 ${
            ticket.status === 'Replied' ? 'bg-success-subtle text-success' :
            ticket.status === 'Closed' ? 'bg-secondary-subtle text-secondary' :
            'bg-primary-subtle text-primary'
          }`}>
            {ticket.status === 'Replied' && t('supportTickets.statusReplied')}
            {ticket.status === 'Closed' && t('supportTickets.statusClosed')}
            {ticket.status === 'Open' && t('supportTickets.statusOpen')}
          </span>
        </div>

        <div className="row g-4">
          <div className="col-lg-8">
            {/* Original message */}
            <div className="card border-0 shadow-sm mb-4">
              <div className="card-body p-4">
                <div className="d-flex align-items-center gap-3 mb-3">
                  <div className="rounded-circle bg-primary text-white d-flex align-items-center justify-content-center flex-shrink-0" style={{ width: 44, height: 44 }}>
                    <i className="fas fa-user" />
                  </div>
                  <div>
                    <h6 className="fw-bold mb-0">{t('supportTickets.yourMessage')}</h6>
                    <small className="text-muted">{formatDateTime(ticket.createdAt)}</small>
                  </div>
                </div>
                <p className="mb-0" dir="auto" style={{ whiteSpace: 'pre-wrap', color: '#374151' }}>{ticket.message}</p>
              </div>
            </div>

            {/* Admin reply */}
            {ticket.adminReply ? (
              <div className="card border-0 shadow-sm" style={{ borderLeft: '4px solid #10B981' }}>
                <div className="card-body p-4">
                  <div className="d-flex align-items-center gap-3 mb-3">
                    <div className="rounded-circle bg-success text-white d-flex align-items-center justify-content-center flex-shrink-0" style={{ width: 44, height: 44 }}>
                      <i className="fas fa-headset" />
                    </div>
                    <div>
                      <h6 className="fw-bold mb-0">{ticket.repliedBy || t('supportTickets.supportTeam')}</h6>
                      <small className="text-muted">{ticket.repliedAt && formatDateTime(ticket.repliedAt)}</small>
                    </div>
                  </div>
                  <p className="mb-0" dir="auto" style={{ whiteSpace: 'pre-wrap', color: '#065f46' }}>{ticket.adminReply}</p>
                </div>
              </div>
            ) : (
              <div className="card border-0 shadow-sm">
                <div className="card-body p-4 text-center text-muted">
                  <i className="fas fa-clock mb-2" style={{ fontSize: '1.5rem' }} />
                  <p className="mb-0">{t('supportTickets.awaitingReplyDetail')}</p>
                </div>
              </div>
            )}
          </div>

          <div className="col-lg-4">
            <div className="card border-0 shadow-sm">
              <div className="card-body p-4">
                <h6 className="fw-semibold mb-3">{t('supportTickets.ticketDetails')}</h6>
                <div className="d-flex justify-content-between mb-2">
                  <span className="text-muted small">{t('supportTickets.ticketId')}</span>
                  <span className="fw-semibold small">#{ticket.id.slice(0, 8)}</span>
                </div>
                <div className="d-flex justify-content-between mb-2">
                  <span className="text-muted small">{t('supportTickets.status')}</span>
                  <span className="fw-semibold small">
                    {ticket.status === 'Replied' && t('supportTickets.statusReplied')}
                    {ticket.status === 'Closed' && t('supportTickets.statusClosed')}
                    {ticket.status === 'Open' && t('supportTickets.statusOpen')}
                  </span>
                </div>
              </div>
            </div>
            <button className="btn btn-outline-primary w-100 mt-3" onClick={() => navigate('/support')}>
              <i className="fas fa-arrow-left me-2" />
              {t('supportTickets.backToTickets')}
            </button>
          </div>
        </div>
      </div>
    </>
  );
};
