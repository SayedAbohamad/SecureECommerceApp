const RECOMMENDATION_SESSION_KEY = 'markety.recommendation.session';

const createSessionId = () => {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }

  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
};

export const getRecommendationSessionId = () => {
  let sessionId = sessionStorage.getItem(RECOMMENDATION_SESSION_KEY);
  if (!sessionId) {
    sessionId = createSessionId();
    sessionStorage.setItem(RECOMMENDATION_SESSION_KEY, sessionId);
  }
  return sessionId;
};

// The backend signs (HMAC) the session id it is handed so a client can't forge one to
// poison another session's behavior data. Whenever it issues a new/rotated signed id in
// the response header, adopt it so subsequent requests carry a value the server accepts.
export const adoptServerSignedSessionId = (signedSessionId?: string | null) => {
  if (signedSessionId) {
    sessionStorage.setItem(RECOMMENDATION_SESSION_KEY, signedSessionId);
  }
};
