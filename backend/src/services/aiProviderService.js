import https from 'node:https';
import axios from 'axios';
import { cacheService } from './cacheService.js';

const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
const PROVIDER_HEALTH_KEY = 'ai:provider:health';

// Reuse TLS/HTTP connections across AI requests to eliminate handshake latency
const keepAliveAgent = new https.Agent({ keepAlive: true, maxSockets: 20 });
const aiHttp = axios.create({ httpsAgent: keepAliveAgent });

function stripJsonFences(raw) {
  return String(raw || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
}

function isPermanentAuthError(status, reason) {
  return (
    status === 401 ||
    status === 403 ||
    status === 400 ||
    reason === 'CONSUMER_SUSPENDED' ||
    reason === 'API_KEY_INVALID'
  );
}

function isTransientError(err) {
  const status = err.response?.status;
  return (
    status === 429 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    err.code === 'ECONNABORTED' ||
    err.code === 'ETIMEDOUT' ||
    err.code === 'ECONNRESET'
  );
}

export function classifyProviderError(err, providerName = 'gemini') {
  const status = err.response?.status;
  const apiErr = err.response?.data?.error;
  const reason = apiErr?.details?.[0]?.reason || apiErr?.status || '';
  const apiMessage = apiErr?.message || err.message || 'Unknown error';

  console.error(`[AIProvider:${providerName}] Request failed:`, {
    httpStatus: status || null,
    reason,
    message: apiMessage,
  });

  if (err.message === 'GEMINI_API_KEY is not configured') {
    return {
      permanent: true,
      httpStatus: 503,
      errorCode: 'AI_CONFIG_MISSING',
      userMessage: 'AI follow-up service is not configured. You may continue with manual triage questions.',
    };
  }
  if (isPermanentAuthError(status, reason)) {
    return {
      permanent: true,
      httpStatus: 503,
      errorCode: 'AI_AUTH_OR_PROJECT_ERROR',
      userMessage:
        'Primary AI provider authorization failed. Using controlled triage fallback so you can continue.',
    };
  }
  if (status === 429) {
    return {
      permanent: false,
      httpStatus: 429,
      errorCode: 'AI_RATE_LIMIT',
      userMessage: 'AI service is temporarily busy. Please wait a moment or continue with fallback questions.',
    };
  }
  if (err.code === 'ECONNABORTED' || err.code === 'ETIMEDOUT') {
    return {
      permanent: false,
      httpStatus: 504,
      errorCode: 'AI_TIMEOUT',
      userMessage: 'AI request timed out. You can retry or continue with fallback questions.',
    };
  }
  return {
    permanent: false,
    httpStatus: 502,
    errorCode: 'AI_UPSTREAM_ERROR',
    userMessage: 'AI service is temporarily unavailable. You can retry or continue with fallback questions.',
  };
}

/**
 * Validate configured AI providers at server startup and cache status.
 */
export async function validateAIProvidersOnStartup() {
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const secondaryKey = process.env.SECONDARY_AI_API_KEY?.trim();
  const secondaryProvider = process.env.SECONDARY_AI_PROVIDER?.trim();

  const status = {
    primary: { name: 'gemini', model: GEMINI_MODEL, configured: Boolean(geminiKey), healthy: Boolean(geminiKey) },
    secondary: {
      name: secondaryProvider || 'openai_compatible',
      model: process.env.SECONDARY_AI_MODEL || '',
      configured: Boolean(secondaryKey && process.env.SECONDARY_AI_BASE_URL),
      healthy: Boolean(secondaryKey && process.env.SECONDARY_AI_BASE_URL),
    },
    checkedAt: new Date().toISOString(),
  };

  if (!geminiKey) {
    console.warn('[AIProvider] GEMINI_API_KEY is missing in environment variables.');
  } else {
    console.log(`[AIProvider] Primary provider configured: gemini (${GEMINI_MODEL})`);
  }
  if (status.secondary.configured) {
    console.log(`[AIProvider] Secondary provider configured: ${status.secondary.name}`);
  }

  cacheService.set(PROVIDER_HEALTH_KEY, status, 10 * 60 * 1000);
  return status;
}

async function callGeminiWithRetry(systemInstruction, userPrompt, options = {}) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured');
  }

  // Check if primary was marked permanently unauthorized recently
  const disabledReason = cacheService.get('ai:primary:disabled');
  if (disabledReason) {
    const err = new Error(disabledReason);
    err.response = { status: 403, data: { error: { message: disabledReason, status: 'PERMISSION_DENIED' } } };
    throw err;
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const generationConfig = {
    temperature: 0.2,
    maxOutputTokens: options.maxOutputTokens || 320,
    responseMimeType: 'application/json',
  };
  if (options.disableThinking !== false && !cacheService.get('ai:no_thinking_cfg')) {
    generationConfig.thinkingConfig = { thinkingBudget: 0 };
  }

  const body = {
    systemInstruction: { parts: [{ text: systemInstruction }] },
    contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
    generationConfig,
  };

  const maxAttempts = 3;
  let lastErr;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      const response = await aiHttp.post(url, body, { timeout: 15000 });
      const text = response.data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) throw new Error('Empty response from Gemini API');
      return { data: JSON.parse(stripJsonFences(text)), provider: 'gemini', model: GEMINI_MODEL };
    } catch (err) {
      lastErr = err;
      const status = err.response?.status;
      const msg = err.response?.data?.error?.message || '';
      // If model doesn't support thinkingConfig, strip it and retry immediately
      if (status === 400 && msg.toLowerCase().includes('thinking')) {
        cacheService.set('ai:no_thinking_cfg', true, 60 * 60 * 1000);
        delete body.generationConfig.thinkingConfig;
        continue;
      }
      const reason = err.response?.data?.error?.details?.[0]?.reason || '';
      if (isPermanentAuthError(status, reason)) {
        // Cache permanent auth failure for 5 min so we don't repeatedly hammer a suspended key
        cacheService.set('ai:primary:disabled', msg || 'Unauthorized', 5 * 60 * 1000);
        throw err;
      }
      if (status === 429 && process.env.SECONDARY_AI_API_KEY?.trim()) {
        // Daily/minute quota hit and secondary provider is configured -> fail over immediately
        cacheService.set('ai:primary:disabled', msg || 'Rate limit exceeded', 2 * 60 * 1000);
        throw err;
      }
      if (attempt < maxAttempts - 1 && isTransientError(err)) {
        const backoffMs = 800 * Math.pow(2, attempt); // 0.8s, 1.6s exponential backoff
        await new Promise((r) => setTimeout(r, backoffMs));
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

async function callSecondaryProvider(systemInstruction, userPrompt) {
  const apiKey = process.env.SECONDARY_AI_API_KEY?.trim();
  const baseUrl = process.env.SECONDARY_AI_BASE_URL?.trim();
  const model = process.env.SECONDARY_AI_MODEL?.trim() || 'llama-3.3-70b-versatile';
  if (!apiKey || !baseUrl) {
    throw new Error('Secondary AI provider not configured');
  }

  const response = await aiHttp.post(
    `${baseUrl.replace(/\/$/, '')}/chat/completions`,
    {
      model,
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: systemInstruction },
        { role: 'user', content: userPrompt },
      ],
    },
    {
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      timeout: 18000,
    }
  );

  const text = response.data?.choices?.[0]?.message?.content;
  if (!text) throw new Error('Empty response from secondary AI provider');
  return {
    data: JSON.parse(stripJsonFences(text)),
    provider: process.env.SECONDARY_AI_PROVIDER || 'secondary_ai',
    model,
  };
}

/**
 * Call primary AI provider (Gemini) with exponential backoff, falling back to
 * configured secondary OpenAI-compatible provider if primary fails.
 */
export async function generateStructuredJSON(systemInstruction, userPrompt, options = {}) {
  try {
    return await callGeminiWithRetry(systemInstruction, userPrompt, options);
  } catch (primaryErr) {
    const classified = classifyProviderError(primaryErr, 'gemini');
    if (process.env.SECONDARY_AI_API_KEY?.trim() && process.env.SECONDARY_AI_BASE_URL?.trim()) {
      try {
        return await callSecondaryProvider(systemInstruction, userPrompt);
      } catch (secErr) {
        classifyProviderError(secErr, 'secondary');
      }
    }
    const wrapped = new Error(classified.userMessage);
    wrapped.classified = classified;
    throw wrapped;
  }
}
