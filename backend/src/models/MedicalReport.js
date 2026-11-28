import mongoose from 'mongoose';

const medicalReportSchema = new mongoose.Schema(
  {
    assessmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Assessment', index: true },
    patientId: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    sourceType: { type: String, enum: ['report_upload', 'camera_capture', 'previous_report'], required: true },
    originalFilename: { type: String, required: true },
    storedFilename: { type: String, required: true },
    mimeType: { type: String, required: true },
    fileSizeBytes: { type: Number, required: true },
    storagePath: { type: String, required: true },
    ocrResultId: { type: mongoose.Schema.Types.ObjectId, ref: 'OCRResult' },
  },
  { timestamps: true }
);

export const MedicalReport = mongoose.model('MedicalReport', medicalReportSchema);
