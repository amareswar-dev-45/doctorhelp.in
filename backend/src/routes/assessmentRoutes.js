import crypto from 'node:crypto';
import express from 'express';
import QRCode from 'qrcode';
import { z } from 'zod';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { uploadDocument, uploadAudio } from '../middleware/upload.js';
import { validateBody } from '../middleware/validate.js';
import { Patient } from '../models/Patient.js';
import { Counter } from '../models/Counter.js';
import { Assessment } from '../models/Assessment.js';
import { MedicalReport } from '../models/MedicalReport.js';
import { OCRResult } from '../models/OCRResult.js';
import { FollowUpQuestion } from '../models/FollowUpQuestion.js';
import { AISummary } from '../models/AISummary.js';
import { RiskFlag } from '../models/RiskFlag.js';
import { ConsentRecord } from '../models/ConsentRecord.js';
import { recordAudit } from '../utils/audit.js';
import {
  runOCRService,
  runSTTService,
  runTranslateService,
  runRulesEngine,
} from '../services/aiBridgeService.js';
import { generateFollowUpQuestions, generateTriageSummary } from '../services/geminiService.js';
import { processNextFollowUp } from '../services/aiFollowupService.js';
import { getSession, updateSession, clearSession } from '../services/conversationService.js';

const router = express.Router();

router.use(requireAuth, requireRole('patient'));

async function getOrCreatePatient(userId) {
  let patient = await Patient.findOne({ userId });
  if (!patient) {
    patient = await Patient.create({ userId });
  }
  return patient;
}

// 1. Upload medical report or captured image and run OCR
router.post('/upload-report', uploadDocument.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }
    const sourceType = ['report_upload', 'camera_capture', 'previous_report'].includes(req.body.sourceType)
      ? req.body.sourceType
      : 'report_upload';

    const patient = await getOrCreatePatient(req.user._id);

    const report = await MedicalReport.create({
      patientId: patient._id,
      userId: req.user._id,
      sourceType,
      originalFilename: req.file.originalname,
      storedFilename: req.file.filename,
      mimeType: req.file.mimetype,
      fileSizeBytes: req.file.size,
      storagePath: req.file.path,
    });

    const ocrData = await runOCRService({
      filePath: req.file.path,
      originalFilename: req.file.originalname,
      mimeType: req.file.mimetype,
    });

    const ocrResult = await OCRResult.create({
      medicalReportId: report._id,
      engine: ocrData.engine || 'paddleocr',
      rawText: ocrData.rawText || '',
      verifiedText: ocrData.rawText || '',
      extractedValues: ocrData.extractedValues || [],
      uncertaintyNotes: ocrData.uncertaintyNotes || '',
    });

    report.ocrResultId = ocrResult._id;
    await report.save();

    await recordAudit({
      actorUserId: req.user._id,
      actorRole: 'patient',
      action: 'medical_report_uploaded',
      resourceType: 'medical_report',
      resourceId: report._id,
      details: { sourceType, originalFilename: req.file.originalname },
      ipAddress: req.ip,
    });

    return res.status(201).json({
      medicalReportId: report._id,
      ocrResultId: ocrResult._id,
      originalFilename: report.originalFilename,
      sourceType: report.sourceType,
      engine: ocrResult.engine,
      rawText: ocrResult.rawText,
      verifiedText: ocrResult.verifiedText,
      extractedValues: ocrResult.extractedValues,
      uncertaintyNotes: ocrResult.uncertaintyNotes,
    });
  } catch (err) {
    console.error('Upload report error:', err);
    return res.status(500).json({ error: err.message || 'Failed to upload and process report' });
  }
});

// 2. Verify / correct OCR extracted text
const verifyOcrSchema = z.object({
  verifiedText: z.string(),
  extractedValues: z
    .array(
      z.object({
        parameter: z.string(),
        value: z.string(),
        unit: z.string().optional().default(''),
        referenceRange: z.string().optional().default(''),
        rawLine: z.string().optional().default(''),
        confidence: z.number().optional().default(1),
      })
    )
    .optional(),
});

router.patch('/ocr/:ocrId/verify', validateBody(verifyOcrSchema), async (req, res) => {
  try {
    const ocr = await OCRResult.findById(req.params.ocrId);
    if (!ocr) return res.status(404).json({ error: 'OCR result not found' });

    const report = await MedicalReport.findOne({ _id: ocr.medicalReportId, userId: req.user._id });
    if (!report) return res.status(403).json({ error: 'Unauthorized' });

    ocr.verifiedText = req.validatedBody.verifiedText;
    if (req.validatedBody.extractedValues) {
      ocr.extractedValues = req.validatedBody.extractedValues;
    }
    ocr.patientVerified = true;
    await ocr.save();

    return res.json({ ocr });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to update OCR verification' });
  }
});

// 3. Whisper Speech-to-Text transcription
router.post('/transcribe', uploadAudio.single('audio'), async (req, res) => {
  const audioPath = req.file?.path;
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Audio recording is required' });
    }
    const language = ['en', 'hi', 'or', 'auto'].includes(req.body.language) ? req.body.language : 'auto';
    const result = await runSTTService({
      filePath: req.file.path,
      originalFilename: req.file.originalname,
      mimeType: req.file.mimetype,
      language,
    });

    return res.json(result);
  } catch (err) {
    console.error('STT error:', err);
    return res.status(500).json({ error: 'Speech transcription failed' });
  } finally {
    if (audioPath) {
      import('node:fs').then((fs) => {
        if (fs.existsSync(audioPath)) fs.unlink(audioPath, () => {});
      });
    }
  }
});

// 4. Generate dynamic AI follow-up questions
const followUpReqSchema = z.object({
  symptomsText: z.string().optional().default(''),
  voiceTranscript: z.string().optional().default(''),
  voiceLanguage: z.enum(['en', 'hi', 'or', 'auto']).optional().default('en'),
  preferredLanguage: z.enum(['en', 'hi', 'or']).optional().default('en'),
  medicalReportIds: z.array(z.string()).optional().default([]),
});

router.post('/follow-up', validateBody(followUpReqSchema), async (req, res) => {
  try {
    const { symptomsText, voiceTranscript, voiceLanguage, preferredLanguage, medicalReportIds } =
      req.validatedBody;

    const combinedRaw = [symptomsText, voiceTranscript].filter(Boolean).join('\n').trim();
    if (!combinedRaw && medicalReportIds.length === 0) {
      return res.status(400).json({ error: 'Please provide symptoms or upload a medical report first.' });
    }

    // Translate to English if non-English input provided
    let translatedSymptomsEn = combinedRaw;
    if (combinedRaw && (voiceLanguage === 'hi' || voiceLanguage === 'or' || preferredLanguage !== 'en')) {
      const src = voiceLanguage !== 'auto' ? voiceLanguage : preferredLanguage;
      const tr = await runTranslateService({ text: combinedRaw, sourceLang: src, targetLang: 'en' });
      translatedSymptomsEn = tr.translatedText || combinedRaw;
    }

    const patientProfile = await getOrCreatePatient(req.user._id);
    const reports = medicalReportIds.length
      ? await MedicalReport.find({ _id: { $in: medicalReportIds }, userId: req.user._id }).lean()
      : [];
    const ocrResults = reports.length
      ? await OCRResult.find({ medicalReportId: { $in: reports.map((r) => r._id) } }).lean()
      : [];

    const ocrReports = reports.map((r) => {
      const ocr = ocrResults.find((o) => o.medicalReportId.toString() === r._id.toString());
      return {
        originalFilename: r.originalFilename,
        rawText: ocr?.rawText || '',
        verifiedText: ocr?.verifiedText || '',
      };
    });

    const aiResult = await generateFollowUpQuestions({
      symptomsText,
      voiceTranscript,
      translatedSymptomsEn,
      ocrReports,
      patientProfile,
      preferredLanguage,
    });

    return res.json({
      translatedSymptomsEn,
      ...aiResult,
    });
  } catch (err) {
    console.error('Follow-up generation error:', err);
    return res.status(500).json({ error: 'Failed to generate follow-up questions' });
  }
});

// 4b. Conversational one-question-at-a-time dynamic AI follow-up (with session cache & deduplication)
const nextQuestionSchema = z.object({
  sessionId: z.string().min(1).max(80).optional().default('default'),
  symptomsText: z.string().optional().default(''),
  voiceTranscript: z.string().optional().default(''),
  voiceLanguage: z.enum(['en', 'hi', 'or', 'auto']).optional().default('en'),
  preferredLanguage: z.enum(['en', 'hi', 'or']).optional().default('en'),
  medicalReportIds: z.array(z.string()).optional().default([]),
  history: z
    .array(
      z.object({
        questionId: z.string().optional(),
        question: z.string(),
        answer: z.string().optional().default(''),
        skipped: z.boolean().optional().default(false),
        reason_for_asking: z.string().optional().default(''),
        answer_type: z.string().optional().default('yes_no_unsure'),
        options: z.array(z.string()).optional().default([]),
      })
    )
    .optional()
    .default([]),
  maxQuestions: z.coerce.number().int().min(1).max(8).optional().default(5),
});

router.get('/follow-up/session/:sessionId', (req, res) => {
  const session = getSession(req.user._id, req.params.sessionId);
  if (!session) {
    return res.status(404).json({ error: 'No active follow-up session found' });
  }
  return res.json({ session });
});

router.post('/follow-up/next', validateBody(nextQuestionSchema), async (req, res) => {
  try {
    const {
      sessionId,
      symptomsText,
      voiceTranscript,
      voiceLanguage,
      preferredLanguage,
      medicalReportIds,
      history,
      maxQuestions,
    } = req.validatedBody;

    const combinedRaw = [symptomsText, voiceTranscript].filter(Boolean).join('\n').trim();
    if (!combinedRaw && medicalReportIds.length === 0) {
      return res.status(400).json({ error: 'Please provide symptoms or upload a medical report first.' });
    }

    const existingSession = getSession(req.user._id, sessionId);
    let translatedSymptomsEn = existingSession?.translatedSymptomsEn || combinedRaw;
    if (
      !existingSession?.translatedSymptomsEn &&
      combinedRaw &&
      (voiceLanguage === 'hi' || voiceLanguage === 'or' || preferredLanguage !== 'en')
    ) {
      const src = voiceLanguage !== 'auto' ? voiceLanguage : preferredLanguage;
      const tr = await runTranslateService({ text: combinedRaw, sourceLang: src, targetLang: 'en' });
      translatedSymptomsEn = tr.translatedText || combinedRaw;
    }

    const patientProfile =
      existingSession?.patientProfile || (await getOrCreatePatient(req.user._id));
    let ocrReports = [];
    if (!existingSession?.ocrSummaryText && medicalReportIds.length) {
      const reports = await MedicalReport.find({ _id: { $in: medicalReportIds }, userId: req.user._id }).lean();
      const ocrResults = reports.length
        ? await OCRResult.find({ medicalReportId: { $in: reports.map((r) => r._id) } }).lean()
        : [];
      ocrReports = reports.map((r) => {
        const ocr = ocrResults.find((o) => o.medicalReportId.toString() === r._id.toString());
        return {
          originalFilename: r.originalFilename,
          rawText: ocr?.rawText || '',
          verifiedText: ocr?.verifiedText || '',
        };
      });
    }

    const result = await processNextFollowUp({
      userId: req.user._id,
      sessionId,
      symptomsText,
      voiceTranscript,
      translatedSymptomsEn,
      ocrReports,
      patientProfile,
      preferredLanguage,
      history,
      maxQuestions,
      medicalReportIds,
    });

    if (!existingSession?.patientProfile) {
      updateSession(req.user._id, sessionId, { patientProfile });
    }

    if (result.aiAvailable === false && !result.nextQuestion && !result.fallbackUsed) {
      return res.status(result.httpStatus || 503).json({
        translatedSymptomsEn,
        ...result,
      });
    }

    return res.json({
      translatedSymptomsEn,
      ...result,
    });
  } catch (err) {
    console.error('Dynamic next follow-up error:', err);
    return res.status(500).json({ error: 'Unable to evaluate next follow-up question' });
  }
});

// 5. Submit final assessment -> Reference Number + QR Code + Rules Engine + AI Summary
const submitSchema = z.object({
  inputMethodsUsed: z.array(z.enum(['text', 'voice', 'report', 'camera'])).min(1),
  symptomsText: z.string().optional().default(''),
  voiceTranscript: z.string().optional().default(''),
  voiceLanguage: z.enum(['en', 'hi', 'or', 'auto']).optional().default('en'),
  translatedSymptomsEn: z.string().optional().default(''),
  preferredLanguage: z.enum(['en', 'hi', 'or']).optional().default('en'),
  medicalReportIds: z.array(z.string()).optional().default([]),
  followUpQuestions: z
    .array(
      z.object({
        questionId: z.string(),
        questionText: z.string(),
        questionType: z.enum(['yes_no_unsure', 'text', 'choice']).optional().default('yes_no_unsure'),
        options: z.array(z.string()).optional().default([]),
        answer: z.string().optional().default(''),
        skipped: z.boolean().optional().default(false),
        rationale: z.string().optional().default(''),
      })
    )
    .optional()
    .default([]),
  missingInformation: z.array(z.string()).optional().default([]),
});

router.post('/submit', validateBody(submitSchema), async (req, res) => {
  try {
    const d = req.validatedBody;
    const hasSymptomText = Boolean((d.symptomsText || '').trim() || (d.voiceTranscript || '').trim());
    if (!hasSymptomText && d.medicalReportIds.length === 0) {
      return res.status(400).json({
        error: 'At least one valid symptom input (text, voice, report, or image) is required.',
      });
    }

    const patientProfile = await getOrCreatePatient(req.user._id);
    const referenceNumber = await Counter.nextReferenceNumber();

    // Opaque random token for QR code (never encode raw medical info in QR)
    const rawQrToken = crypto.randomBytes(24).toString('hex');
    const qrTokenHash = crypto.createHash('sha256').update(rawQrToken).digest('hex');
    const frontendBase = (process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/$/, '');
    const qrLookupUrl = `${frontendBase}/doctor/lookup?token=${rawQrToken}`;
    const qrCodeDataUrl = await QRCode.toDataURL(qrLookupUrl, { width: 280, margin: 2 });

    // Load linked medical reports & OCR
    const reports = d.medicalReportIds.length
      ? await MedicalReport.find({ _id: { $in: d.medicalReportIds }, userId: req.user._id })
      : [];
    const ocrResults = reports.length
      ? await OCRResult.find({ medicalReportId: { $in: reports.map((r) => r._id) } })
      : [];

    const ocrReports = reports.map((r) => {
      const ocr = ocrResults.find((o) => o.medicalReportId.toString() === r._id.toString());
      return {
        originalFilename: r.originalFilename,
        rawText: ocr?.rawText || '',
        verifiedText: ocr?.verifiedText || '',
        extractedValues: ocr?.extractedValues || [],
        uncertaintyNotes: ocr?.uncertaintyNotes || '',
      };
    });

    const combinedEnglish = [d.translatedSymptomsEn, d.symptomsText, d.voiceTranscript]
      .filter(Boolean)
      .join('\n')
      .trim();

    // 1. Run Python Rules Engine for safety flags
    const allOcrValues = ocrResults.flatMap((o) => o.extractedValues || []);
    const rulesResult = await runRulesEngine({
      symptomsText: combinedEnglish,
      ocrValues: allOcrValues,
      followUpAnswers: d.followUpQuestions,
    });

    // 2. Run Gemini AI Triage Summary
    const summaryResult = await generateTriageSummary({
      patientProfile,
      symptomsText: d.symptomsText,
      voiceTranscript: d.voiceTranscript,
      translatedSymptomsEn: d.translatedSymptomsEn || combinedEnglish,
      ocrReports,
      followUpQuestions: d.followUpQuestions,
      riskFlags: rulesResult.flags || [],
    });

    // 3. Persist Assessment
    const assessment = await Assessment.create({
      referenceNumber,
      qrTokenHash,
      qrLookupUrl,
      qrCodeDataUrl,
      patientId: patientProfile._id,
      userId: req.user._id,
      inputMethodsUsed: d.inputMethodsUsed,
      symptomsText: d.symptomsText,
      voiceTranscript: d.voiceTranscript,
      voiceLanguage: d.voiceLanguage,
      translatedSymptomsEn: d.translatedSymptomsEn || combinedEnglish,
      preferredLanguage: d.preferredLanguage,
      mainComplaint: summaryResult.mainComplaint,
      durationText: summaryResult.duration,
      timelineNotes: summaryResult.timeline,
      status: 'Pending Review',
      highestUrgency: rulesResult.highestUrgency || 'low',
      hasEmergencyFlag: Boolean(rulesResult.hasEmergencyFlag),
      submittedAt: new Date(),
    });

    // Link reports & OCR results to assessment
    if (reports.length > 0) {
      await MedicalReport.updateMany(
        { _id: { $in: reports.map((r) => r._id) } },
        { $set: { assessmentId: assessment._id } }
      );
      await OCRResult.updateMany(
        { _id: { $in: ocrResults.map((o) => o._id) } },
        { $set: { assessmentId: assessment._id } }
      );
    }

    // Persist FollowUpQuestion, AISummary, RiskFlags, Consent, AuditLog
    await FollowUpQuestion.create({
      assessmentId: assessment._id,
      questions: d.followUpQuestions,
      missingInformation: d.missingInformation,
    });

    const aiSummary = await AISummary.create({
      assessmentId: assessment._id,
      mainComplaint: summaryResult.mainComplaint,
      symptomSummary: summaryResult.symptomSummary,
      symptomsList: summaryResult.symptomsList,
      duration: summaryResult.duration,
      timeline: summaryResult.timeline,
      patientReportedDetails: summaryResult.patientReportedDetails,
      ocrExtractedSummary: summaryResult.ocrExtractedSummary,
      missingOrUnavailableInfo: summaryResult.missingOrUnavailableInfo,
      clinicalStaffSummary: summaryResult.clinicalStaffSummary,
      uncertaintyHighlights: summaryResult.uncertaintyHighlights,
      generatedByModel: summaryResult.generatedByModel,
    });

    const savedFlags = await RiskFlag.insertMany(
      (rulesResult.flags || []).map((f) => ({
        assessmentId: assessment._id,
        ruleCode: f.ruleCode,
        title: f.title,
        reason: f.reason,
        urgencyCategory: f.urgencyCategory,
        source: rulesResult.engine || 'python_rules_engine',
      }))
    );

    await ConsentRecord.create({
      userId: req.user._id,
      assessmentId: assessment._id,
      consentType: 'triage_data_processing',
      accepted: true,
      ipAddress: req.ip,
      userAgent: req.get('user-agent') || '',
    });

    await recordAudit({
      actorUserId: req.user._id,
      actorRole: 'patient',
      action: 'assessment_submitted',
      resourceType: 'assessment',
      resourceId: assessment._id,
      details: {
        referenceNumber: assessment.referenceNumber,
        highestUrgency: assessment.highestUrgency,
      },
      ipAddress: req.ip,
    });

    if (req.body.sessionId) {
      clearSession(req.user._id, req.body.sessionId);
    }

    return res.status(201).json({
      assessment,
      aiSummary,
      riskFlags: savedFlags,
    });
  } catch (err) {
    console.error('Submit assessment error:', err);
    return res.status(500).json({ error: 'Failed to submit assessment' });
  }
});

export default router;
