import crypto from 'node:crypto';
import { cacheService } from './cacheService.js';

const SESSION_TTL_MS = 30 * 60 * 1000; // 30 minutes

function sessionKey(userId, sessionId) {
  return `conv:${String(userId)}:${String(sessionId)}`;
}

export function hashPatientInputs({ symptomsText = '', voiceTranscript = '', medicalReportIds = [] }) {
  const raw = JSON.stringify({
    s: symptomsText.trim(),
    v: voiceTranscript.trim(),
    r: [...medicalReportIds].sort(),
  });
  return crypto.createHash('sha256').update(raw).digest('hex').slice(0, 16);
}

/**
 * Retrieve or initialize a user-scoped conversation session.
 * Automatically invalidates cached context if the patient's symptoms or reports changed.
 */
export function getOrInitSession({ userId, sessionId, inputHash }) {
  const key = sessionKey(userId, sessionId);
  const existing = cacheService.get(key);

  if (existing) {
    if (inputHash && existing.inputHash && existing.inputHash !== inputHash) {
      // Symptoms or reports changed -> invalidate outdated session context
      cacheService.del(key);
    } else {
      return existing;
    }
  }

  const fresh = {
    sessionId,
    userId: String(userId),
    inputHash: inputHash || '',
    translatedSymptomsEn: '',
    ocrSummaryText: '',
    patientProfileSummary: '',
    history: [],
    currentQuestion: null,
    emergencyDetected: false,
    emergencyGuidance: '',
    sufficientInformation: false,
    updatedAt: Date.now(),
  };
  cacheService.set(key, fresh, SESSION_TTL_MS);
  return fresh;
}

export function getSession(userId, sessionId) {
  return cacheService.get(sessionKey(userId, sessionId));
}

export function updateSession(userId, sessionId, patch) {
  const key = sessionKey(userId, sessionId);
  const current = cacheService.get(key) || { sessionId, userId: String(userId), history: [] };
  const updated = {
    ...current,
    ...patch,
    updatedAt: Date.now(),
  };
  cacheService.set(key, updated, SESSION_TTL_MS);
  return updated;
}

export function clearSession(userId, sessionId) {
  cacheService.del(sessionKey(userId, sessionId));
}
