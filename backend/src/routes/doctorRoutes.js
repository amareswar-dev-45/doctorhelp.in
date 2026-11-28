import crypto from 'node:crypto';
import fs from 'node:fs';
import express from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { User } from '../models/User.js';
import { Patient } from '../models/Patient.js';
import { Assessment } from '../models/Assessment.js';
import { AISummary } from '../models/AISummary.js';
import { RiskFlag } from '../models/RiskFlag.js';
import { FollowUpQuestion } from '../models/FollowUpQuestion.js';
import { OCRResult } from '../models/OCRResult.js';
import { MedicalReport } from '../models/MedicalReport.js';
import { DoctorReview } from '../models/DoctorReview.js';
import { Referral } from '../models/Referral.js';
import { AuditLog } from '../models/AuditLog.js';
import { recordAudit } from '../utils/audit.js';
import { buildAssessmentPDFStream } from '../services/pdfService.js';

const router = express.Router();

router.use(requireAuth, requireRole('doctor', 'admin'));

async function loadFullAssessmentPayload(assessment) {
  const [patientUser, patientProfile, aiSummary, riskFlags, followUp, ocrResults, medicalReports, doctorReviews, referrals] =
    await Promise.all([
      User.findById(assessment.userId).select('name email preferredLanguage').lean(),
      Patient.findById(assessment.patientId).lean(),
      AISummary.findOne({ assessmentId: assessment._id }).lean(),
      RiskFlag.find({ assessmentId: assessment._id }).lean(),
      FollowUpQuestion.findOne({ assessmentId: assessment._id }).lean(),
      OCRResult.find({ assessmentId: assessment._id }).lean(),
      MedicalReport.find({ assessmentId: assessment._id }).lean(),
      DoctorReview.find({ assessmentId: assessment._id })
        .populate('doctorId', 'name specialization')
        .sort({ createdAt: -1 })
        .lean(),
      Referral.find({ assessmentId: assessment._id }).sort({ createdAt: -1 }).lean(),
    ]);

  return {
    assessment,
    patient: {
      name: patientUser?.name || 'Unknown Patient',
      email: patientUser?.email,
      preferredLanguage: patientUser?.preferredLanguage || assessment.preferredLanguage,
      age: patientProfile?.age,
      gender: patientProfile?.gender,
      bloodGroup: patientProfile?.bloodGroup,
      knownAllergies: patientProfile?.knownAllergies || [],
      chronicConditions: patientProfile?.chronicConditions || [],
    },
    aiSummary,
    riskFlags,
    followUp,
    ocrResults,
    medicalReports,
    doctorReviews,
    referrals,
  };
}

router.get('/dashboard', async (req, res) => {
  try {
    const [totalCases, pendingReviews, reviewedCases, emergencyFlags, referralsCount, urgencyDist] =
      await Promise.all([
        Assessment.countDocuments(),
        Assessment.countDocuments({
          status: { $in: ['Submitted', 'Pending Review', 'Under Review', 'Additional Information Requested'] },
        }),
        Assessment.countDocuments({ status: 'Reviewed' }),
        Assessment.countDocuments({ hasEmergencyFlag: true }),
        Referral.countDocuments(),
        Assessment.aggregate([
          { $group: { _id: '$highestUrgency', count: { $sum: 1 } } },
        ]),
      ]);

    const urgencyMap = { low: 0, medium: 0, high: 0, emergency: 0 };
    urgencyDist.forEach((item) => {
      if (item._id in urgencyMap) urgencyMap[item._id] = item.count;
    });

    return res.json({
      stats: {
        totalCases,
        pendingReviews,
        reviewedCases,
        emergencyFlags,
        referrals: referralsCount,
      },
      urgencyDistribution: [
        { name: 'Low', count: urgencyMap.low },
        { name: 'Medium', count: urgencyMap.medium },
        { name: 'High', count: urgencyMap.high },
        { name: 'Emergency', count: urgencyMap.emergency },
      ],
    });
  } catch (err) {
    console.error('Doctor dashboard error:', err);
    return res.status(500).json({ error: 'Failed to load doctor dashboard' });
  }
});

router.get('/queue', async (req, res) => {
  try {
    const {
      search = '',
      status = 'all',
      urgency = 'all',
      view = 'all',
      sortBy = 'submittedAt',
      sortDir = 'desc',
      page = '1',
      limit = '10',
    } = req.query;

    const filter = {};
    if (status && status !== 'all') {
      filter.status = status;
    } else if (view === 'pending') {
      filter.status = { $in: ['Submitted', 'Pending Review', 'Under Review', 'Additional Information Requested'] };
    } else if (view === 'reviewed') {
      filter.status = 'Reviewed';
    } else if (view === 'emergency') {
      filter.hasEmergencyFlag = true;
    } else if (view === 'referrals') {
      filter.status = 'Referred';
    }

    if (urgency && urgency !== 'all') {
      filter.highestUrgency = urgency;
    }

    if (search && String(search).trim()) {
      const q = String(search).trim();
      const matchingUsers = await User.find({
        role: 'patient',
        name: { $regex: q, $options: 'i' },
      })
        .select('_id')
        .lean();
      const userIds = matchingUsers.map((u) => u._id);

      filter.$or = [
        { referenceNumber: { $regex: q, $options: 'i' } },
        { mainComplaint: { $regex: q, $options: 'i' } },
        ...(userIds.length > 0 ? [{ userId: { $in: userIds } }] : []),
      ];
    }

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(50, Math.max(1, parseInt(limit, 10) || 10));
    const sortField = ['submittedAt', 'highestUrgency', 'status', 'referenceNumber'].includes(sortBy)
      ? sortBy
      : 'submittedAt';
    const sortOrder = sortDir === 'asc' ? 1 : -1;

    const [total, items] = await Promise.all([
      Assessment.countDocuments(filter),
      Assessment.find(filter)
        .populate('userId', 'name')
        .populate('patientId', 'age gender')
        .sort({ [sortField]: sortOrder })
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum)
        .lean(),
    ]);

    const rows = items.map((a) => ({
      _id: a._id,
      referenceNumber: a.referenceNumber,
      patientName: a.userId?.name || 'Unknown',
      age: a.patientId?.age ?? '—',
      gender: a.patientId?.gender || '—',
      mainComplaint: a.mainComplaint || a.symptomsText?.slice(0, 60) || 'Triage Assessment',
      submittedAt: a.submittedAt,
      highestUrgency: a.highestUrgency,
      hasEmergencyFlag: a.hasEmergencyFlag,
      status: a.status,
    }));

    return res.json({
      items: rows,
      pagination: {
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.max(1, Math.ceil(total / limitNum)),
      },
    });
  } catch (err) {
    console.error('Queue error:', err);
    return res.status(500).json({ error: 'Failed to load patient queue' });
  }
});

// Method 1: QR Code Lookup (via opaque token)
router.get('/lookup/qr', async (req, res) => {
  try {
    let rawToken = String(req.query.token || '').trim();
    if (!rawToken) {
      return res.status(400).json({ error: 'QR token is required' });
    }
    // Support pasting full QR URL or raw token
    if (rawToken.includes('token=')) {
      try {
        const parsed = new URL(rawToken);
        rawToken = parsed.searchParams.get('token') || rawToken;
      } catch {
        const m = rawToken.match(/token=([a-f0-9]+)/i);
        if (m) rawToken = m[1];
      }
    }

    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const assessment = await Assessment.findOne({ qrTokenHash: tokenHash }).lean();

    if (!assessment) {
      await recordAudit({
        actorUserId: req.user._id,
        actorRole: req.user.role,
        action: 'qr_lookup_failed',
        resourceType: 'assessment',
        ipAddress: req.ip,
        status: 'denied',
      });
      return res.status(404).json({ error: 'Invalid QR code or assessment not found' });
    }

    await recordAudit({
      actorUserId: req.user._id,
      actorRole: req.user.role,
      action: 'qr_lookup_success',
      resourceType: 'assessment',
      resourceId: assessment._id,
      details: { referenceNumber: assessment.referenceNumber },
      ipAddress: req.ip,
    });

    const payload = await loadFullAssessmentPayload(assessment);
    return res.json(payload);
  } catch (err) {
    return res.status(500).json({ error: 'QR lookup failed' });
  }
});

// Method 2: Reference Number Lookup
router.get('/lookup/ref/:referenceNumber', async (req, res) => {
  try {
    const ref = String(req.params.referenceNumber || '').trim().toUpperCase();
    const assessment = await Assessment.findOne({ referenceNumber: ref }).lean();

    if (!assessment) {
      return res.status(404).json({ error: `No assessment found for reference ${ref}` });
    }

    await recordAudit({
      actorUserId: req.user._id,
      actorRole: req.user.role,
      action: 'reference_lookup',
      resourceType: 'assessment',
      resourceId: assessment._id,
      details: { referenceNumber: ref },
      ipAddress: req.ip,
    });

    const payload = await loadFullAssessmentPayload(assessment);
    return res.json(payload);
  } catch (err) {
    return res.status(500).json({ error: 'Reference lookup failed' });
  }
});

router.get('/assessments/:id', async (req, res) => {
  try {
    const assessment = await Assessment.findById(req.params.id).lean();
    if (!assessment) return res.status(404).json({ error: 'Assessment not found' });

    await recordAudit({
      actorUserId: req.user._id,
      actorRole: req.user.role,
      action: 'doctor_viewed_assessment',
      resourceType: 'assessment',
      resourceId: assessment._id,
      details: { referenceNumber: assessment.referenceNumber },
      ipAddress: req.ip,
    });

    const payload = await loadFullAssessmentPayload(assessment);
    return res.json(payload);
  } catch (err) {
    return res.status(500).json({ error: 'Failed to load assessment' });
  }
});

router.get('/assessments/:id/file/:reportId', async (req, res) => {
  try {
    const report = await MedicalReport.findOne({
      _id: req.params.reportId,
      assessmentId: req.params.id,
    }).lean();
    if (!report || !fs.existsSync(report.storagePath)) {
      return res.status(404).json({ error: 'File not found' });
    }
    res.setHeader('Content-Type', report.mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${report.originalFilename}"`);
    return fs.createReadStream(report.storagePath).pipe(res);
  } catch {
    return res.status(500).json({ error: 'Failed to serve medical report file' });
  }
});

router.get('/assessments/:id/pdf', async (req, res) => {
  try {
    const assessment = await Assessment.findById(req.params.id).lean();
    if (!assessment) return res.status(404).json({ error: 'Assessment not found' });
    const payload = await loadFullAssessmentPayload(assessment);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${assessment.referenceNumber}.pdf"`);
    const stream = buildAssessmentPDFStream({
      assessment,
      patientUser: payload.patient,
      patientProfile: payload.patient,
      aiSummary: payload.aiSummary,
      riskFlags: payload.riskFlags,
      ocrResults: payload.ocrResults,
      followUp: payload.followUp,
      doctorReviews: payload.doctorReviews,
    });
    stream.pipe(res);
  } catch (err) {
    return res.status(500).json({ error: 'Failed to generate PDF' });
  }
});

const reviewActionSchema = z.object({
  action: z.enum([
    'verified',
    'edited_summary',
    'added_notes',
    'requested_info',
    'marked_reviewed',
    'escalated',
    'referred',
  ]),
  notes: z.string().optional().default(''),
  editedSummary: z.string().optional().default(''),
  requestedInfoMessage: z.string().optional().default(''),
  referral: z
    .object({
      referredToSpecialty: z.string().min(2),
      referredToFacility: z.string().optional().default(''),
      urgency: z.enum(['routine', 'urgent', 'emergency']).default('urgent'),
      referralSummary: z.string().min(5),
    })
    .optional(),
});

router.post('/assessments/:id/review', validateBody(reviewActionSchema), async (req, res) => {
  try {
    const assessment = await Assessment.findById(req.params.id);
    if (!assessment) return res.status(404).json({ error: 'Assessment not found' });

    const { action, notes, editedSummary, requestedInfoMessage, referral } = req.validatedBody;

    let newStatus = assessment.status;
    if (action === 'verified' || action === 'edited_summary' || action === 'added_notes') {
      if (assessment.status === 'Pending Review' || assessment.status === 'Submitted') {
        newStatus = 'Under Review';
      }
    } else if (action === 'requested_info') {
      newStatus = 'Additional Information Requested';
    } else if (action === 'marked_reviewed') {
      newStatus = 'Reviewed';
      assessment.reviewedBy = req.user._id;
      assessment.reviewedAt = new Date();
    } else if (action === 'escalated') {
      newStatus = 'Under Review';
      assessment.highestUrgency = 'emergency';
      assessment.hasEmergencyFlag = true;
    } else if (action === 'referred') {
      newStatus = 'Referred';
      assessment.reviewedBy = req.user._id;
      assessment.reviewedAt = new Date();
    }

    assessment.assignedDoctorId = req.user._id;
    assessment.status = newStatus;
    await assessment.save();

    if (editedSummary && editedSummary.trim()) {
      await AISummary.findOneAndUpdate(
        { assessmentId: assessment._id },
        { $set: { doctorEditedSummary: editedSummary.trim() } }
      );
    }

    const review = await DoctorReview.create({
      assessmentId: assessment._id,
      doctorId: req.user._id,
      action,
      notes,
      editedSummary,
      requestedInfoMessage,
      statusAfterAction: newStatus,
    });

    let createdReferral = null;
    if (action === 'referred' && referral) {
      createdReferral = await Referral.create({
        assessmentId: assessment._id,
        patientId: assessment.patientId,
        doctorId: req.user._id,
        referredToSpecialty: referral.referredToSpecialty,
        referredToFacility: referral.referredToFacility,
        urgency: referral.urgency,
        referralSummary: referral.referralSummary,
      });
    }

    await recordAudit({
      actorUserId: req.user._id,
      actorRole: req.user.role,
      action: `doctor_${action}`,
      resourceType: 'assessment',
      resourceId: assessment._id,
      details: { statusAfterAction: newStatus, notes },
      ipAddress: req.ip,
    });

    const payload = await loadFullAssessmentPayload(assessment.toObject());
    return res.json({
      ...payload,
      latestReview: review,
      createdReferral,
    });
  } catch (err) {
    console.error('Doctor review error:', err);
    return res.status(500).json({ error: 'Failed to submit doctor review action' });
  }
});

const flagDecisionSchema = z.object({
  decision: z.enum(['confirmed', 'dismissed']),
  reason: z.string().min(3, 'Please provide a reason for confirming or dismissing this flag'),
});

router.post('/assessments/:id/flags/:flagId', validateBody(flagDecisionSchema), async (req, res) => {
  try {
    const flag = await RiskFlag.findOne({
      _id: req.params.flagId,
      assessmentId: req.params.id,
    });
    if (!flag) return res.status(404).json({ error: 'Risk flag not found' });

    flag.doctorDecision = req.validatedBody.decision;
    flag.decisionReason = req.validatedBody.reason;
    flag.decidedBy = req.user._id;
    flag.decidedAt = new Date();
    await flag.save();

    await recordAudit({
      actorUserId: req.user._id,
      actorRole: req.user.role,
      action: `risk_flag_${req.validatedBody.decision}`,
      resourceType: 'risk_flag',
      resourceId: flag._id,
      details: { reason: req.validatedBody.reason },
      ipAddress: req.ip,
    });

    return res.json({ flag });
  } catch {
    return res.status(500).json({ error: 'Failed to update risk flag' });
  }
});

router.get('/referrals', async (req, res) => {
  try {
    const referrals = await Referral.find()
      .populate('assessmentId', 'referenceNumber mainComplaint highestUrgency status')
      .populate('doctorId', 'name specialization')
      .sort({ createdAt: -1 })
      .lean();
    return res.json({ referrals });
  } catch {
    return res.status(500).json({ error: 'Failed to load referrals' });
  }
});

router.get('/audit-logs', async (req, res) => {
  try {
    const logs = await AuditLog.find()
      .populate('actorUserId', 'name email role')
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    return res.json({ logs });
  } catch {
    return res.status(500).json({ error: 'Failed to load audit logs' });
  }
});

export default router;
