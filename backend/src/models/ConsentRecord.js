import mongoose from 'mongoose';

const consentRecordSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    assessmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Assessment', index: true },
    consentType: {
      type: String,
      enum: ['platform_disclaimer', 'triage_data_processing', 'doctor_qr_access'],
      required: true,
    },
    accepted: { type: Boolean, required: true },
    version: { type: String, default: '1.0' },
    ipAddress: { type: String, default: '' },
    userAgent: { type: String, default: '' },
  },
  { timestamps: true }
);

export const ConsentRecord = mongoose.model('ConsentRecord', consentRecordSchema);
