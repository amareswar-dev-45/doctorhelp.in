import mongoose from 'mongoose';

const riskFlagSchema = new mongoose.Schema(
  {
    assessmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Assessment', required: true, index: true },
    ruleCode: { type: String, required: true },
    title: { type: String, required: true },
    reason: { type: String, required: true },
    urgencyCategory: { type: String, enum: ['low', 'medium', 'high', 'emergency'], required: true },
    source: { type: String, default: 'python_rules_engine' },
    clinicalReviewRequired: { type: Boolean, default: true },
    doctorDecision: {
      type: String,
      enum: ['pending', 'confirmed', 'dismissed'],
      default: 'pending',
    },
    decisionReason: { type: String, default: '' },
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    decidedAt: { type: Date },
  },
  { timestamps: true }
);

export const RiskFlag = mongoose.model('RiskFlag', riskFlagSchema);
