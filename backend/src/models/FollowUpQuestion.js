import mongoose from 'mongoose';

const questionItemSchema = new mongoose.Schema(
  {
    questionId: { type: String, required: true },
    questionText: { type: String, required: true },
    questionType: { type: String, enum: ['yes_no_unsure', 'text', 'choice'], default: 'yes_no_unsure' },
    options: [{ type: String }],
    answer: { type: String, default: '' },
    skipped: { type: Boolean, default: false },
    rationale: { type: String, default: '' },
  },
  { _id: false }
);

const followUpQuestionSchema = new mongoose.Schema(
  {
    assessmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Assessment', required: true, unique: true, index: true },
    questions: [questionItemSchema],
    missingInformation: [{ type: String }],
    generatedByModel: { type: String, default: 'gemini' },
  },
  { timestamps: true }
);

export const FollowUpQuestion = mongoose.model('FollowUpQuestion', followUpQuestionSchema);
