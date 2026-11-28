import express from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { Patient } from '../models/Patient.js';
import { Assessment } from '../models/Assessment.js';
import { AISummary } from '../models/AISummary.js';
import { RiskFlag } from '../models/RiskFlag.js';
import { FollowUpQuestion } from '../models/FollowUpQuestion.js';
import { OCRResult } from '../models/OCRResult.js';
import { MedicalReport } from '../models/MedicalReport.js';
import { DoctorReview } from '../models/DoctorReview.js';
import { buildAssessmentPDFStream } from '../services/pdfService.js';

const router = express.Router();

router.use(requireAuth, requireRole('patient'));

router.get('/dashboard', async (req, res) => {
  try {
    const patient = await Patient.findOne({ userId: req.user._id });
    const assessments = await Assessment.find({ userId: req.user._id })
      .sort({ submittedAt: -1 })
      .limit(50)
      .lean();

    const totalCases = assessments.length;
    const pendingReviews = assessments.filter((a) =>
      ['Submitted', 'Pending Review', 'Under Review', 'Additional Information Requested'].includes(a.status)
    ).length;
    const reviewedReports = assessments.filter((a) => ['Reviewed', 'Referred'].includes(a.status)).length;
    const emergencyFlags = assessments.filter((a) => a.hasEmergencyFlag).length;

    return res.json({
      profile: patient,
      stats: {
        totalCases,
        pendingReviews,
        reviewedReports,
        emergencyFlags,
      },
      recentReports: assessments.slice(0, 5),
    });
  } catch (err) {
    console.error('Patient dashboard error:', err);
    return res.status(500).json({ error: 'Failed to load dashboard' });
  }
});

router.get('/reports', async (req, res) => {
  try {
    const reports = await Assessment.find({ userId: req.user._id })
      .sort({ submittedAt: -1 })
      .lean();
    return res.json({ reports });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to load reports' });
  }
});

router.get('/reports/:id', async (req, res) => {
  try {
    const assessment = await Assessment.findOne({
      _id: req.params.id,
      userId: req.user._id,
    }).lean();

    if (!assessment) {
      return res.status(404).json({ error: 'Assessment not found' });
    }

    const [patientProfile, aiSummary, riskFlags, followUp, ocrResults, medicalReports, doctorReviews] =
      await Promise.all([
        Patient.findOne({ userId: req.user._id }).lean(),
        AISummary.findOne({ assessmentId: assessment._id }).lean(),
        RiskFlag.find({ assessmentId: assessment._id }).lean(),
        FollowUpQuestion.findOne({ assessmentId: assessment._id }).lean(),
        OCRResult.find({ assessmentId: assessment._id }).lean(),
        MedicalReport.find({ assessmentId: assessment._id }).lean(),
        DoctorReview.find({ assessmentId: assessment._id }).sort({ createdAt: -1 }).lean(),
      ]);

    return res.json({
      assessment,
      patient: {
        name: req.user.name,
        age: patientProfile?.age,
        gender: patientProfile?.gender,
      },
      aiSummary,
      riskFlags,
      followUp,
      ocrResults,
      medicalReports,
      doctorReviews,
    });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to load assessment details' });
  }
});

router.get('/reports/:id/pdf', async (req, res) => {
  try {
    const assessment = await Assessment.findOne({
      _id: req.params.id,
      userId: req.user._id,
    }).lean();

    if (!assessment) {
      return res.status(404).json({ error: 'Assessment not found' });
    }

    const [patientProfile, aiSummary, riskFlags, followUp, ocrResults, doctorReviews] =
      await Promise.all([
        Patient.findOne({ userId: req.user._id }).lean(),
        AISummary.findOne({ assessmentId: assessment._id }).lean(),
        RiskFlag.find({ assessmentId: assessment._id }).lean(),
        FollowUpQuestion.findOne({ assessmentId: assessment._id }).lean(),
        OCRResult.find({ assessmentId: assessment._id }).lean(),
        DoctorReview.find({ assessmentId: assessment._id }).sort({ createdAt: -1 }).lean(),
      ]);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${assessment.referenceNumber}.pdf"`
    );

    const pdfStream = buildAssessmentPDFStream({
      assessment,
      patientUser: req.user,
      patientProfile,
      aiSummary,
      riskFlags,
      ocrResults,
      followUp,
      doctorReviews,
    });
    pdfStream.pipe(res);
  } catch (err) {
    console.error('PDF generation error:', err);
    return res.status(500).json({ error: 'Failed to generate PDF report' });
  }
});

export default router;
