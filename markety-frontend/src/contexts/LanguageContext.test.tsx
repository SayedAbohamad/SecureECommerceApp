import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { LanguageProvider } from './LanguageContext';
import { useLanguage } from '../hooks/useLanguage';
import i18n, { LANGUAGE_STORAGE_KEY } from '../i18n';

const LanguageConsumer = () => {
  const { language, isRtl, toggleLanguage } = useLanguage();
  return (
    <div>
      <span data-testid="language-value">{language}</span>
      <span data-testid="rtl-value">{isRtl ? 'rtl' : 'ltr'}</span>
      <button type="button" onClick={toggleLanguage}>
        toggle
      </button>
    </div>
  );
};

describe('LanguageProvider / useLanguage', () => {
  beforeEach(async () => {
    localStorage.clear();
    await i18n.changeLanguage('en');
  });

  it('defaults to English and left-to-right', () => {
    render(
      <LanguageProvider>
        <LanguageConsumer />
      </LanguageProvider>,
    );

    expect(screen.getByTestId('language-value')).toHaveTextContent('en');
    expect(screen.getByTestId('rtl-value')).toHaveTextContent('ltr');
    expect(document.documentElement.lang).toBe('en');
    expect(document.documentElement.dir).toBe('ltr');
  });

  it('toggles to Arabic, flips direction, and persists the choice', async () => {
    render(
      <LanguageProvider>
        <LanguageConsumer />
      </LanguageProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'toggle' }));

    await waitFor(() => {
      expect(screen.getByTestId('language-value')).toHaveTextContent('ar');
    });
    expect(screen.getByTestId('rtl-value')).toHaveTextContent('rtl');
    expect(document.documentElement.lang).toBe('ar');
    expect(document.documentElement.dir).toBe('rtl');
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('ar');
  });
});
