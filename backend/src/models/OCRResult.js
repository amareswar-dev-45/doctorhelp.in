import mongoose from 'mongoose';

const extractedValueSchema = new mongoose.Schema(
  {
    parameter: { type: String, required: true },
    value: { type: String, required: true },
    unit: { type: String, default: '' },
    referenceRange: { type: String, default: '' },
    rawLine: { type: String, default: '' },
    confidence: { type: Number, min: 0, max: 1, default: 0.8 },
  },
  { _id: false }
);

const ocrResultSchema = new mongoose.Schema(
  {
    medicalReportId: { type: mongoose.Schema.Types.ObjectId, ref: 'MedicalReport', required: true, index: true },
    assessmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Assessment', index: true },
    engine: { type: String, default: 'paddleocr' },
    rawText: { type: String, default: '' },
    verifiedText: { type: String, default: '' },
    extractedValues: [extractedValueSchema],
    uncertaintyNotes: { type: String, default: '' },
    patientVerified: { type: Boolean, default: false },
  },
  { timestamps: true }
);

export const OCRResult = mongoose.model('OCRResult', ocrResultSchema);
