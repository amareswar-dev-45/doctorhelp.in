import { cacheService } from './cacheService.js';
import {
  getOrInitSession,
  updateSession,
  hashPatientInputs,
} from './conversationService.js';
import { generateStructuredJSON } from './aiProviderService.js';

const STATIC_PROMPT_CACHE_KEY = 'ai:static:followup_rules_v1';

function getFollowupSystemPrompt(langLabel) {
  const cached = cacheService.get(`${STATIC_PROMPT_CACHE_KEY}:${langLabel}`);
  if (cached) return cached;

  const prompt = `Non-diagnostic clinical triage assistant (India). Never diagnose or prescribe.
Return JSON ONLY:
{"emergencyDetected":bool,"emergencyGuidance":"str","sufficientInformation":bool,"missingInformation":["str"],"nextQuestion":{"question":"str","reason_for_asking":"str","answer_type":"yes_no_unsure"|"choice"|"text","options":["str"],"required_or_optional":"required"|"optional"}|null}
Rules:
- If chest pain, breathing trouble, unconsciousness, severe bleeding, or stroke signs: set emergencyDetected=true + calm emergencyGuidance.
- Ask ONE simple next question in ${langLabel} for the most important missing triage detail.
- Never repeat or rephrase questions in History. Stop (sufficientInformation=true, nextQuestion=null) when enough info is collected or 5 asked.`;

  cacheService.set(`${STATIC_PROMPT_CACHE_KEY}:${langLabel}`, prompt, 15 * 60 * 1000);
  return prompt;
}

function detectImmediateEmergency(text) {
  const lower = (text || '').toLowerCase();
  const redFlags = [
    'chest pain',
    'chest tightness',
    'difficulty breathing',
    'shortness of breath',
    'cannot breathe',
    'unconscious',
    'fainted',
    'seizure',
    'convulsion',
    'severe bleeding',
    'coughing blood',
    'vomiting blood',
    'slurred speech',
    'facial droop',
    'stroke',
  ];
  return redFlags.some((kw) => lower.includes(kw));
}

function normalizeQuestionText(q) {
  return String(q || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .trim();
}

function generateControlledFallbackQuestion(combinedSymptoms, history, maxQuestions) {
  if (history.length >= Math.min(maxQuestions, 5)) {
    return null;
  }

  const lower = combinedSymptoms.toLowerCase();
  const askedSet = new Set(history.map((h) => normalizeQuestionText(h.question || h.questionText)));
  const candidates = [];

  if (/\b(fever|temperature|chills)\b/i.test(lower)) {
    if (!/\b(10[0-5]|9[7-9]|°f|°c|degree|measured)\b/i.test(lower)) {
      candidates.push({
        question: 'What is your current or highest measured body temperature, if known?',
        reason_for_asking: 'Measured temperature helps assess fever severity.',
        answer_type: 'text',
        options: [],
      });
    }
    candidates.push({
      question: 'Are you experiencing chills, shivering, or body aches?',
      reason_for_asking: 'Associated systemic symptoms help clinical triage.',
      answer_type: 'yes_no_unsure',
      options: ['Yes', 'No', 'Not Sure'],
    });
  }

  if (/\b(headache|migraine|head pain)\b/i.test(lower)) {
    candidates.push({
      question: 'Is your headache mild, moderate, or severe?',
      reason_for_asking: 'Severity helps prioritize clinical review.',
      answer_type: 'choice',
      options: ['Mild', 'Moderate', 'Severe'],
    });
    candidates.push({
      question: 'Are you experiencing nausea, vomiting, or sensitivity to light?',
      reason_for_asking: 'Associated neurological/GI symptoms are important for triage.',
      answer_type: 'yes_no_unsure',
      options: ['Yes', 'No', 'Not Sure'],
    });
  }

  if (/\b(stomach|abdomen|abdominal|belly|tummy)\b/i.test(lower)) {
    candidates.push({
      question: 'Where exactly is the stomach pain located (upper, lower, left, right, or all over)?',
      reason_for_asking: 'Pain location helps the reviewing doctor narrow the assessment.',
      answer_type: 'text',
      options: [],
    });
    candidates.push({
      question: 'Is the pain constant, or does it come and go?',
      reason_for_asking: 'Pain pattern helps evaluate urgency.',
      answer_type: 'choice',
      options: ['Constant', 'Comes and goes', 'Not Sure'],
    });
    candidates.push({
      question: 'Are you experiencing vomiting, diarrhea, or loss of appetite?',
      reason_for_asking: 'Associated GI symptoms help assess hydration and risk.',
      answer_type: 'yes_no_unsure',
      options: ['Yes', 'No', 'Not Sure'],
    });
  }

  if (/\b(cough|cold|throat|sneeze|congestion|phlegm)\b/i.test(lower)) {
    candidates.push({
      question: 'Is your cough dry or producing phlegm/mucus?',
      reason_for_asking: 'Cough character helps differentiate respiratory complaints.',
      answer_type: 'choice',
      options: ['Dry cough', 'With phlegm', 'Not Sure'],
    });
    candidates.push({
      question: 'Are you experiencing any shortness of breath or wheezing?',
      reason_for_asking: 'Breathing status is a key respiratory safety check.',
      answer_type: 'yes_no_unsure',
      options: ['Yes', 'No', 'Not Sure'],
    });
  }

  if (!/\b(\d+\s*(day|days|week|weeks|hour|hours|month)|yesterday|since)\b/i.test(lower)) {
    candidates.push({
      question: 'When did these symptoms start (how many hours or days ago)?',
      reason_for_asking: 'Symptom duration was not specified.',
      answer_type: 'text',
      options: [],
    });
  }

  if (!/\b(medication|medicine|tablet|paracetamol|crocin|pill|taking)\b/i.test(lower)) {
    candidates.push({
      question: 'Have you taken any medication for these symptoms so far?',
      reason_for_asking: 'Prior medication affects clinical assessment.',
      answer_type: 'yes_no_unsure',
      options: ['Yes', 'No', 'Not Sure'],
    });
  }

  candidates.push({
    question: 'Do you have any existing medical conditions (such as diabetes, high blood pressure, or asthma)?',
    reason_for_asking: 'Relevant medical history assists the reviewing clinician.',
    answer_type: 'yes_no_unsure',
    options: ['Yes', 'No', 'Not Sure'],
  });

  for (const cand of candidates) {
    if (!askedSet.has(normalizeQuestionText(cand.question))) {
      return {
        questionId: `fb_${history.length + 1}_${Date.now()}`,
        question: cand.question,
        reason_for_asking: cand.reason_for_asking,
        answer_type: cand.answer_type,
        options: cand.options,
        required_or_optional: 'optional',
      };
    }
  }
  return null;
}

/**
 * Orchestrates user-scoped session caching, in-flight request deduplication,
 * multi-provider AI calls, and controlled fallback for dynamic follow-up questions.
 */
export async function processNextFollowUp({
  userId,
  sessionId = 'default',
  symptomsText = '',
  voiceTranscript = '',
  translatedSymptomsEn = '',
  ocrReports = [],
  patientProfile = {},
  preferredLanguage = 'en',
  history = [],
  maxQuestions = 5,
  medicalReportIds = [],
}) {
  const inputHash = hashPatientInputs({ symptomsText, voiceTranscript, medicalReportIds });
  const dedupeKey = `dedupe:${userId}:${sessionId}:${inputHash}:h${history.length}`;

  return cacheService.deduplicate(dedupeKey, async () => {
    const session = getOrInitSession({ userId, sessionId, inputHash });

    // If identical turn was already computed and cached for this user+session, return it immediately
    if (
      session.lastTurnKey === dedupeKey &&
      session.lastResponse &&
      session.history.length === history.length
    ) {
      return session.lastResponse;
    }

    const combinedSymptoms = [translatedSymptomsEn, symptomsText, voiceTranscript]
      .filter(Boolean)
      .join('\n')
      .trim();

    const ocrSummaryText =
      session.ocrSummaryText ||
      ocrReports
        .map((r, idx) => `Report ${idx + 1} (${r.originalFilename}): ${r.verifiedText || r.rawText || 'No text'}`)
        .join('\n');

    const preDetectedEmergency = detectImmediateEmergency(
      `${combinedSymptoms} ${history.map((h) => `${h.question} ${h.answer}`).join(' ')}`
    );

    if (history.length >= maxQuestions) {
      const doneRes = {
        sessionId,
        aiAvailable: true,
        fallbackUsed: false,
        emergencyDetected: preDetectedEmergency,
        emergencyGuidance: preDetectedEmergency
          ? 'Your symptoms may require urgent medical attention. Please seek immediate emergency care or contact your nearest emergency department while your report is flagged for urgent clinical review.'
          : '',
        sufficientInformation: true,
        missingInformation: [],
        nextQuestion: null,
        generatedByModel: 'session_limit_reached',
      };
      updateSession(userId, sessionId, {
        history,
        sufficientInformation: true,
        currentQuestion: null,
        emergencyDetected: doneRes.emergencyDetected,
        emergencyGuidance: doneRes.emergencyGuidance,
        lastTurnKey: dedupeKey,
        lastResponse: doneRes,
      });
      return doneRes;
    }

    const historyText = history.length
      ? history
          .map(
            (h, idx) =>
              `${idx + 1}. Q: "${h.question}" | Answer: ${h.skipped ? 'Skipped' : `"${h.answer}"`}`
          )
          .join('\n')
      : '(none yet)';

    const langLabel =
      preferredLanguage === 'hi'
        ? 'Hindi (हिन्दी)'
        : preferredLanguage === 'or'
          ? 'Odia (ଓଡ଼ିଆ)'
          : 'English';

    const systemInstruction = getFollowupSystemPrompt(langLabel);
    const userPrompt = `Patient Profile: Age=${patientProfile.age ?? 'unknown'}, Gender=${patientProfile.gender ?? 'unknown'}
Patient Symptoms Input:
${combinedSymptoms || '(none provided)'}

Medical Report OCR Text:
${ocrSummaryText || '(no medical report uploaded)'}

Previous Follow-Up Q&A History (${history.length}/${maxQuestions} asked):
${historyText}`;

    let resultPayload;
    try {
      const { data: parsed, model, provider } = await generateStructuredJSON(
        systemInstruction,
        userPrompt,
        { maxOutputTokens: 260, disableThinking: true }
      );
      const emergencyDetected = Boolean(parsed.emergencyDetected) || preDetectedEmergency;
      const emergencyGuidance = emergencyDetected
        ? parsed.emergencyGuidance ||
          'Your symptoms may require urgent medical attention. Please seek immediate emergency care or go to the nearest emergency department.'
        : '';

      const askedSet = new Set(history.map((h) => normalizeQuestionText(h.question || h.questionText)));
      let nextQ = null;

      if (!parsed.sufficientInformation && parsed.nextQuestion && parsed.nextQuestion.question) {
        const candidateText = String(parsed.nextQuestion.question).trim();
        if (candidateText && !askedSet.has(normalizeQuestionText(candidateText))) {
          const answerType = ['yes_no_unsure', 'choice', 'text'].includes(parsed.nextQuestion.answer_type)
            ? parsed.nextQuestion.answer_type
            : 'yes_no_unsure';

          nextQ = {
            questionId: `q_${history.length + 1}_${Date.now()}`,
            question: candidateText,
            reason_for_asking: String(parsed.nextQuestion.reason_for_asking || '').trim(),
            answer_type: answerType,
            options:
              answerType === 'text'
                ? []
                : Array.isArray(parsed.nextQuestion.options) && parsed.nextQuestion.options.length > 0
                  ? parsed.nextQuestion.options.map(String)
                  : ['Yes', 'No', 'Not Sure'],
            required_or_optional:
              parsed.nextQuestion.required_or_optional === 'required' ? 'required' : 'optional',
          };
        }
      }

      resultPayload = {
        sessionId,
        aiAvailable: true,
        fallbackUsed: false,
        provider,
        emergencyDetected,
        emergencyGuidance,
        sufficientInformation: Boolean(parsed.sufficientInformation) || !nextQ,
        missingInformation: Array.isArray(parsed.missingInformation) ? parsed.missingInformation : [],
        nextQuestion: nextQ,
        generatedByModel: model,
      };
    } catch (err) {
      const classified = err.classified || {
        httpStatus: 503,
        errorCode: 'AI_UNAVAILABLE',
        userMessage: 'AI follow-up service is temporarily unavailable. Continuing with manual triage questions.',
      };
      const fallbackQ = generateControlledFallbackQuestion(combinedSymptoms, history, maxQuestions);
      resultPayload = {
        sessionId,
        aiAvailable: false,
        fallbackUsed: true,
        provider: 'clinical_fallback',
        httpStatus: classified.httpStatus,
        errorCode: classified.errorCode,
        emergencyDetected: preDetectedEmergency,
        emergencyGuidance: preDetectedEmergency
          ? 'Your symptoms may require urgent medical attention. Please seek immediate emergency care or go to the nearest emergency department.'
          : '',
        sufficientInformation: !fallbackQ,
        missingInformation: [],
        nextQuestion: fallbackQ,
        errorMessage: classified.userMessage,
        generatedByModel: 'clinical_gap_fallback',
      };
    }

    updateSession(userId, sessionId, {
      inputHash,
      translatedSymptomsEn,
      ocrSummaryText,
      history,
      currentQuestion: resultPayload.nextQuestion,
      emergencyDetected: resultPayload.emergencyDetected,
      emergencyGuidance: resultPayload.emergencyGuidance,
      sufficientInformation: resultPayload.sufficientInformation,
      lastTurnKey: dedupeKey,
      lastResponse: resultPayload,
    });

    return resultPayload;
  });
}
