import mongoose from 'mongoose';

const referralSchema = new mongoose.Schema(
  {
    assessmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Assessment', required: true, index: true },
    patientId: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
    doctorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    referredToSpecialty: { type: String, required: true, trim: true },
    referredToFacility: { type: String, trim: true, default: '' },
    urgency: { type: String, enum: ['routine', 'urgent', 'emergency'], default: 'urgent' },
    referralSummary: { type: String, required: true },
    status: { type: String, enum: ['pending', 'accepted', 'completed'], default: 'pending' },
  },
  { timestamps: true }
);

export const Referral = mongoose.model('Referral', referralSchema);
