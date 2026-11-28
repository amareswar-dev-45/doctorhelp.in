import mongoose from 'mongoose';

const doctorReviewSchema = new mongoose.Schema(
  {
    assessmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Assessment', required: true, index: true },
    doctorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    action: {
      type: String,
      enum: [
        'verified',
        'edited_summary',
        'added_notes',
        'requested_info',
        'marked_reviewed',
        'escalated',
        'referred',
      ],
      required: true,
    },
    notes: { type: String, default: '' },
    editedSummary: { type: String, default: '' },
    requestedInfoMessage: { type: String, default: '' },
    statusAfterAction: { type: String, required: true },
  },
  { timestamps: true }
);

export const DoctorReview = mongoose.model('DoctorReview', doctorReviewSchema);
