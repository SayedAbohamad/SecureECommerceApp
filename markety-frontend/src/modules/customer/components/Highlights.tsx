import { useTranslation } from 'react-i18next';

export const Highlights = () => {
  const { t } = useTranslation();

  const highlights = [
    {
      icon: 'fas fa-award',
      title: t('highlights.premiumQualityTitle'),
      description: t('highlights.premiumQualityDesc'),
    },
    {
      icon: 'fas fa-shipping-fast',
      title: t('highlights.freeShippingTitle'),
      description: t('highlights.freeShippingDesc'),
    },
    {
      icon: 'fas fa-undo',
      title: t('highlights.returnsTitle'),
      description: t('highlights.returnsDesc'),
    },
  ];

  return (
    <div className="container py-5">
      <div className="row g-4">
        {highlights.map((item) => (
          <div className="col-lg-4" key={item.title}>
            <div className="card border-0 shadow-sm h-100">
              <div className="card-body d-flex align-items-start gap-3">
                <div className="btn btn-primary btn-lg-square rounded-circle">
                  <i className={item.icon} />
                </div>
                <div>
                  <h5 className="card-title">{item.title}</h5>
                  <p className="card-text text-muted">{item.description}</p>
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
