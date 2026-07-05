import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';

export const HomeHero = () => {
  const { t } = useTranslation();
  return (
    <div className="container py-5">
      <div className="row align-items-center g-4">
        <motion.div
          className="col-lg-6"
          initial={{ x: -80, opacity: 0 }}
          whileInView={{ x: 0, opacity: 1 }}
          transition={{ duration: 0.6, ease: 'easeOut' }}
          viewport={{ once: true, amount: 0.5 }}
        >
          <span className="badge bg-primary rounded-pill px-3 py-2 mb-3">{t('homeHero.trendingTech')}</span>
          <h1 className="display-4 fw-bold mb-3">
            {t('homeHero.headingPrefix')} <span className="text-primary">Markety</span>
          </h1>
          <p className="lead text-muted mb-4">
            {t('homeHero.copy')}
          </p>
          <div className="d-flex gap-3">
            <Link to="/shop" className="btn btn-primary btn-lg">{t('homeHero.shopNow')}</Link>
            <Link to="/shop" className="btn btn-outline-secondary btn-lg">{t('homeHero.buildYourSetup')}</Link>
          </div>
        </motion.div>
        <motion.div
          className="col-lg-6"
          initial={{ x: 80, opacity: 0 }}
          whileInView={{ x: 0, opacity: 1 }}
          transition={{ duration: 0.6, ease: 'easeOut' }}
          viewport={{ once: true, amount: 0.5 }}
        >
          <div className="position-relative">
            <img
              src={`${process.env.PUBLIC_URL}/template/img/tech-hero.svg`}
              alt={t('homeHero.heroImageAlt')}
              className="img-fluid rounded-4 shadow-lg"
            />
            <motion.div
              className="position-absolute bottom-0 start-0 m-4 p-3 bg-white rounded-3 shadow-lg"
              initial={{ y: 20, opacity: 0 }}
              whileInView={{ y: 0, opacity: 1 }}
              transition={{ delay: 0.2, duration: 0.5 }}
              viewport={{ once: true, amount: 0.6 }}
            >
              <h4 className="fw-bold mb-0 text-primary">{t('homeHero.performanceReady')}</h4>
              <p className="mb-0 text-muted small">{t('homeHero.performanceReadyCopy')}</p>
            </motion.div>
          </div>
        </motion.div>
      </div>
    </div>
  );
};
