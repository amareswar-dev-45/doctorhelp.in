import mongoose from 'mongoose';

const counterSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  seq: { type: Number, default: 0 },
});

counterSchema.statics.nextReferenceNumber = async function nextReferenceNumber() {
  const year = new Date().getFullYear();
  const key = `assessment_${year}`;
  const doc = await this.findOneAndUpdate(
    { _id: key },
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );
  const padded = String(doc.seq).padStart(6, '0');
  return `HT-${year}-${padded}`;
};

export const Counter = mongoose.model('Counter', counterSchema);
