import mongoose from 'mongoose';

const patientSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
    age: { type: Number, min: 0, max: 130 },
    gender: { type: String, enum: ['male', 'female', 'other', 'prefer_not_to_say'], default: 'prefer_not_to_say' },
    bloodGroup: { type: String, trim: true },
    location: { type: String, trim: true },
    knownAllergies: [{ type: String, trim: true }],
    chronicConditions: [{ type: String, trim: true }],
    emergencyContactName: { type: String, trim: true },
    emergencyContactPhone: { type: String, trim: true },
  },
  { timestamps: true }
);

export const Patient = mongoose.model('Patient', patientSchema);
