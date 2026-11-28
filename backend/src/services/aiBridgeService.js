import fs from 'node:fs';
import axios from 'axios';

const AI_URL = () =>
  (
    process.env.PYTHON_AI_SERVICE_URL ||
    process.env.AI_SERVICE_URL ||
    'https://doctorhelp-in.onrender.com'
  ).replace(/\/$/, '');
const AI_KEY = () => process.env.AI_SERVICE_INTERNAL_KEY || '';

function internalHeaders() {
  return {
    'x-internal-key': AI_KEY(),
  };
}

export async function runOCRService({ filePath, originalFilename, mimeType }) {
  try {
    const fileBuffer = fs.readFileSync(filePath);
    const form = new FormData();
    const blob = new Blob([fileBuffer], { type: mimeType });
    form.append('file', blob, originalFilename);

    const res = await fetch(`${AI_URL()}/ocr/extract`, {
      method: 'POST',
      headers: internalHeaders(),
      body: form,
      signal: AbortSignal.timeout(60000),
    });

    if (!res.ok) {
      throw new Error(`AI OCR service returned ${res.status}`);
    }
    return await res.json();
  } catch (err) {
    console.error('[AIBridge:OCR] Request failed:', err.message);
    return {
      engine: 'unavailable',
      rawText: '',
      extractedValues: [],
      uncertaintyNotes:
        'Automatic text extraction could not be completed for this file. Please enter or verify the report details below.',
    };
  }
}

export async function runSTTService({ filePath, originalFilename, mimeType, language = 'auto' }) {
  const fileBuffer = fs.readFileSync(filePath);
  const deepgramKey = process.env.DEEPGRAM_API_KEY?.trim();

  // 1. Primary cloud STT: Deepgram Nova-2 (fast, supports en & hi; skip for Odia 'or' which uses Whisper)
  if (deepgramKey && language !== 'or') {
    try {
      const params = new URLSearchParams({
        model: 'nova-2',
        smart_format: 'true',
        punctuate: 'true',
      });
      if (language === 'en') params.set('language', 'en-IN');
      else if (language === 'hi') params.set('language', 'hi');
      else params.set('detect_language', 'true');

      const dgRes = await fetch(`https://api.deepgram.com/v1/listen?${params.toString()}`, {
        method: 'POST',
        headers: {
          Authorization: `Token ${deepgramKey}`,
          'Content-Type': mimeType || 'audio/webm',
        },
        body: fileBuffer,
      });

      if (dgRes.ok) {
        const dgData = await dgRes.json();
        const alt = dgData?.results?.channels?.[0]?.alternatives?.[0];
        const transcript = (alt?.transcript || '').trim();
        if (transcript) {
          return {
            engine: 'deepgram_nova2',
            transcript,
            detectedLanguage: dgData?.results?.channels?.[0]?.detected_language || language,
          };
        }
      } else {
        console.warn('Deepgram STT returned', dgRes.status, 'falling back to local Whisper');
      }
    } catch (err) {
      console.warn('Deepgram STT error, falling back to local Whisper:', err.message);
    }
  }

  // 2. Fallback / Odia STT: Local Faster-Whisper + FFmpeg microservice
  try {
    const form = new FormData();
    const blob = new Blob([fileBuffer], { type: mimeType });
    form.append('file', blob, originalFilename);
    form.append('language', language);

    const res = await fetch(`${AI_URL()}/stt/transcribe`, {
      method: 'POST',
      headers: internalHeaders(),
      body: form,
      signal: AbortSignal.timeout(60000),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Whisper service returned ${res.status}: ${errText}`);
    }
    return await res.json();
  } catch (err) {
    console.error('[AIBridge:STT] Whisper request failed:', err.message);
    return {
      engine: 'unavailable',
      transcript: '',
      detectedLanguage: language,
      error: 'Automatic voice transcription is temporarily unavailable. Please type or edit your symptoms below.',
    };
  }
}

export async function runTranslateService({ text, sourceLang = 'auto', targetLang = 'en' }) {
  if (!text || !text.trim() || sourceLang === targetLang) {
    return { translatedText: text, engine: 'passthrough', sourceLang, targetLang };
  }
  try {
    const res = await axios.post(
      `${AI_URL()}/translate`,
      { text, source_lang: sourceLang, target_lang: targetLang },
      { headers: internalHeaders(), timeout: 25000 }
    );
    return {
      translatedText: res.data.translated_text || text,
      engine: res.data.engine || 'indictrans2',
      sourceLang: res.data.source_lang || sourceLang,
      targetLang,
    };
  } catch (err) {
    return {
      translatedText: text,
      engine: 'passthrough_unavailable',
      warning: err.message,
      sourceLang,
      targetLang,
    };
  }
}

export async function runRulesEngine({ symptomsText = '', ocrValues = [], followUpAnswers = [] }) {
  try {
    const res = await axios.post(
      `${AI_URL()}/rules/evaluate`,
      {
        symptoms_text: symptomsText,
        ocr_values: ocrValues,
        follow_up_answers: followUpAnswers,
      },
      { headers: internalHeaders(), timeout: 25000 }
    );
    return res.data;
  } catch (err) {
    console.error('[AIBridge:Rules] Request failed, using fallback rules:', err.message);
    // Deterministic emergency/urgency fallback if Python service is offline
    const combined = `${symptomsText} ${followUpAnswers.map((a) => `${a.questionText} ${a.answer}`).join(' ')}`.toLowerCase();
    const flags = [];

    if (/\b(chest pain|difficulty breathing|shortness of breath|unconscious|seizure|severe bleeding|stroke|slurred speech)\b/i.test(combined)) {
      flags.push({
        ruleCode: 'RED_FLAG_CARDIORESP_NEURO',
        title: 'Potential Emergency Symptom Reported',
        reason: 'Patient reported high-risk red-flag symptom keywords requiring immediate clinical review.',
        urgencyCategory: 'emergency',
      });
    } else if (/\b(high fever|103|104|persistent vomiting|severe pain|blood in)\b/i.test(combined)) {
      flags.push({
        ruleCode: 'HIGH_PRIORITY_SYMPTOMS',
        title: 'High-Priority Symptom Pattern',
        reason: 'Reported symptoms indicate elevated urgency for clinical triage.',
        urgencyCategory: 'high',
      });
    } else if (/\b(fever|headache|cough|body ache|dizziness)\b/i.test(combined)) {
      flags.push({
        ruleCode: 'MEDIUM_TRIAGE_REVIEW',
        title: 'Moderate Symptom Review',
        reason: 'Standard clinical review recommended for persistent symptoms.',
        urgencyCategory: 'medium',
      });
    }

    const order = { low: 0, medium: 1, high: 2, emergency: 3 };
    let highestUrgency = 'low';
    for (const f of flags) {
      if (order[f.urgencyCategory] > order[highestUrgency]) highestUrgency = f.urgencyCategory;
    }

    return {
      flags,
      highestUrgency,
      hasEmergencyFlag: highestUrgency === 'emergency',
      engine: 'fallback_rules',
    };
  }
}
