import mongoose from 'mongoose';

const aiSummarySchema = new mongoose.Schema(
  {
    assessmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Assessment', required: true, unique: true, index: true },
    mainComplaint: { type: String, default: '' },
    symptomSummary: { type: String, default: '' },
    symptomsList: [{ type: String }],
    duration: { type: String, default: '' },
    timeline: { type: String, default: '' },
    patientReportedDetails: { type: String, default: '' },
    ocrExtractedSummary: { type: String, default: '' },
    missingOrUnavailableInfo: [{ type: String }],
    clinicalStaffSummary: { type: String, required: true },
    uncertaintyHighlights: [{ type: String }],
    doctorEditedSummary: { type: String, default: '' },
    generatedByModel: { type: String, default: 'gemini' },
    disclaimer: {
      type: String,
      default:
        'This platform is an educational prototype for healthcare triage support. It does not diagnose diseases or prescribe treatments. All information must be reviewed by qualified medical professionals.',
    },
  },
  { timestamps: true }
);

export const AISummary = mongoose.model('AISummary', aiSummarySchema);
