import { adoptServerSignedSessionId, getRecommendationSessionId } from './recommendationSession';

const SESSION_KEY = 'markety.recommendation.session';

describe('recommendationSession', () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  describe('getRecommendationSessionId', () => {
    it('creates and persists a new session id when none exists', () => {
      expect(sessionStorage.getItem(SESSION_KEY)).toBeNull();

      const sessionId = getRecommendationSessionId();

      expect(sessionId).toBeTruthy();
      expect(sessionStorage.getItem(SESSION_KEY)).toBe(sessionId);
    });

    it('returns the same session id on subsequent calls', () => {
      const first = getRecommendationSessionId();
      const second = getRecommendationSessionId();

      expect(second).toBe(first);
    });

    it('reuses an existing stored session id instead of generating a new one', () => {
      sessionStorage.setItem(SESSION_KEY, 'existing-session-id');

      expect(getRecommendationSessionId()).toBe('existing-session-id');
    });
  });

  describe('adoptServerSignedSessionId', () => {
    it('overwrites the stored session id with the server-signed value', () => {
      sessionStorage.setItem(SESSION_KEY, 'client-generated-id');

      adoptServerSignedSessionId('server-signed-id');

      expect(sessionStorage.getItem(SESSION_KEY)).toBe('server-signed-id');
    });

    it('does nothing when given a null or undefined value', () => {
      sessionStorage.setItem(SESSION_KEY, 'client-generated-id');

      adoptServerSignedSessionId(null);
      adoptServerSignedSessionId(undefined);

      expect(sessionStorage.getItem(SESSION_KEY)).toBe('client-generated-id');
    });

    it('does nothing when given an empty string', () => {
      sessionStorage.setItem(SESSION_KEY, 'client-generated-id');

      adoptServerSignedSessionId('');

      expect(sessionStorage.getItem(SESSION_KEY)).toBe('client-generated-id');
    });
  });
});
