import { generateStructuredJSON } from './aiProviderService.js';

export { processNextFollowUp as generateNextFollowUpQuestion } from './aiFollowupService.js';

export async function generateFollowUpQuestions(params) {
  const { processNextFollowUp } = await import('./aiFollowupService.js');
  const first = await processNextFollowUp({ userId: 'legacy', ...params, history: [] });
  return {
    questions: first.nextQuestion
      ? [
          {
            questionId: first.nextQuestion.questionId,
            questionText: first.nextQuestion.question,
            questionType: first.nextQuestion.answer_type,
            options: first.nextQuestion.options,
            rationale: first.nextQuestion.reason_for_asking,
            answer: '',
            skipped: false,
          },
        ]
      : [],
    missingInformation: first.missingInformation || [],
    generatedByModel: first.generatedByModel,
    aiUsed: first.aiAvailable,
  };
}

/**
 * Organize all collected triage inputs into a structured, non-diagnostic
 * clinical staff summary using aiProviderService (with retry + failover).
 */
export async function generateTriageSummary({
  patientProfile = {},
  symptomsText = '',
  voiceTranscript = '',
  translatedSymptomsEn = '',
  ocrReports = [],
  followUpQuestions = [],
  riskFlags = [],
}) {
  const combinedSymptoms = [translatedSymptomsEn, symptomsText, voiceTranscript]
    .filter(Boolean)
    .join('\n')
    .trim();

  const ocrSection = ocrReports
    .map(
      (r, i) =>
        `Document ${i + 1}: ${r.originalFilename}\nVerified/Raw Text: ${r.verifiedText || r.rawText || 'N/A'}\nValues: ${JSON.stringify(r.extractedValues || [])}\nUncertainty: ${r.uncertaintyNotes || 'None noted'}`
    )
    .join('\n\n');

  const qaSection = followUpQuestions
    .map(
      (q) =>
        `- Q: ${q.question || q.questionText} | A: ${q.skipped ? 'Skipped' : q.answer || 'Not answered'}`
    )
    .join('\n');

  const systemInstruction = `You are a clinical triage documentation assistant.
STRICT RULES:
1. NEVER diagnose diseases, name probable diagnoses, or recommend treatments/prescriptions.
2. Clearly distinguish patient-reported information from OCR-extracted laboratory/report values.
3. Highlight any uncertainty, skipped questions, or OCR confidence issues.
4. Return valid JSON matching:
{
  "mainComplaint": "short 3-8 word chief complaint",
  "symptomSummary": "structured summary of patient-reported symptoms",
  "symptomsList": ["symptom 1", "symptom 2"],
  "duration": "reported duration or Not specified",
  "timeline": "chronological summary or Not specified",
  "patientReportedDetails": "clear summary of what the patient stated",
  "ocrExtractedSummary": "summary of OCR values with units, or No medical reports uploaded",
  "missingOrUnavailableInfo": ["item 1"],
  "clinicalStaffSummary": "concise 3-5 sentence neutral triage summary for the reviewing doctor",
  "uncertaintyHighlights": ["uncertainty 1"]
}`;

  const userPrompt = `Patient: Age=${patientProfile.age ?? 'Not provided'}, Gender=${patientProfile.gender ?? 'Not provided'}
Patient Symptoms:
${combinedSymptoms || 'None'}

OCR Reports:
${ocrSection || 'None'}

Follow-up Q&A:
${qaSection || 'None'}

Rules-Based Risk Flags Triggered:
${riskFlags.map((f) => `- [${f.urgencyCategory}] ${f.title}: ${f.reason}`).join('\n') || 'None'}`;

  try {
    const { data: parsed, model } = await generateStructuredJSON(systemInstruction, userPrompt);
    return {
      mainComplaint: parsed.mainComplaint || 'General health assessment',
      symptomSummary: parsed.symptomSummary || combinedSymptoms,
      symptomsList: Array.isArray(parsed.symptomsList) ? parsed.symptomsList : [],
      duration: parsed.duration || 'Not specified',
      timeline: parsed.timeline || 'Not specified',
      patientReportedDetails: parsed.patientReportedDetails || combinedSymptoms,
      ocrExtractedSummary:
        parsed.ocrExtractedSummary ||
        (ocrReports.length ? 'See extracted report values' : 'No medical reports uploaded'),
      missingOrUnavailableInfo: Array.isArray(parsed.missingOrUnavailableInfo)
        ? parsed.missingOrUnavailableInfo
        : [],
      clinicalStaffSummary:
        parsed.clinicalStaffSummary ||
        'Patient submitted triage assessment. Clinical review required.',
      uncertaintyHighlights: Array.isArray(parsed.uncertaintyHighlights)
        ? parsed.uncertaintyHighlights
        : [],
      generatedByModel: model,
      aiUsed: true,
    };
  } catch {
    const skipped = followUpQuestions
      .filter((q) => q.skipped || !q.answer)
      .map((q) => q.question || q.questionText);
    const firstSentence = combinedSymptoms.split(/[.!?\n]/)[0]?.trim() || 'Symptom assessment';
    const ocrSummary =
      ocrReports.length > 0
        ? ocrReports
            .map((r) => `${r.originalFilename}: ${(r.verifiedText || r.rawText || '').slice(0, 180)}`)
            .join(' | ')
        : 'No medical reports uploaded.';

    return {
      mainComplaint: firstSentence.slice(0, 70),
      symptomSummary: combinedSymptoms || 'See patient input.',
      symptomsList: firstSentence ? [firstSentence.slice(0, 60)] : [],
      duration: 'See patient-reported details',
      timeline: 'See patient-reported details',
      patientReportedDetails: combinedSymptoms || 'No text symptoms provided.',
      ocrExtractedSummary: ocrSummary,
      missingOrUnavailableInfo: skipped,
      clinicalStaffSummary: `Patient-reported: ${combinedSymptoms.slice(0, 260) || 'N/A'}. ${
        ocrReports.length
          ? `Uploaded ${ocrReports.length} medical report(s) with OCR extraction.`
          : 'No medical reports uploaded.'
      } Clinical review required.`,
      uncertaintyHighlights: [
        'Automated AI summary was unavailable; structured intake summary generated from patient inputs.',
        ...(ocrReports.some((r) => r.uncertaintyNotes)
          ? ['OCR uncertainty noted on uploaded documents.']
          : []),
      ],
      generatedByModel: 'structured_intake_summary',
      aiUsed: false,
    };
  }
}
