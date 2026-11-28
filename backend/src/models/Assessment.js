import mongoose from 'mongoose';

const assessmentSchema = new mongoose.Schema(
  {
    referenceNumber: { type: String, required: true, unique: true, index: true },
    qrTokenHash: { type: String, required: true, unique: true, index: true },
    qrLookupUrl: { type: String, required: true },
    qrCodeDataUrl: { type: String },

    patientId: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },

    // Input methods used
    inputMethodsUsed: [{ type: String, enum: ['text', 'voice', 'report', 'camera'] }],

    // Patient-reported data
    symptomsText: { type: String, trim: true, default: '' },
    voiceTranscript: { type: String, trim: true, default: '' },
    voiceLanguage: { type: String, enum: ['en', 'hi', 'or', 'auto'], default: 'en' },
    translatedSymptomsEn: { type: String, trim: true, default: '' },
    preferredLanguage: { type: String, enum: ['en', 'hi', 'or'], default: 'en' },

    mainComplaint: { type: String, trim: true, default: '' },
    durationText: { type: String, trim: true, default: '' },
    timelineNotes: { type: String, trim: true, default: '' },

    // Review lifecycle
    status: {
      type: String,
      enum: [
        'Submitted',
        'Pending Review',
        'Under Review',
        'Additional Information Requested',
        'Reviewed',
        'Referred',
      ],
      default: 'Pending Review',
      index: true,
    },
    highestUrgency: {
      type: String,
      enum: ['low', 'medium', 'high', 'emergency'],
      default: 'low',
      index: true,
    },
    hasEmergencyFlag: { type: Boolean, default: false, index: true },
    assignedDoctorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    reviewedAt: { type: Date },
    submittedAt: { type: Date, default: Date.now, index: true },
  },
  { timestamps: true }
);

assessmentSchema.index({ patientId: 1, submittedAt: -1 });
assessmentSchema.index({ status: 1, highestUrgency: 1, submittedAt: -1 });

export const Assessment = mongoose.model('Assessment', assessmentSchema);
