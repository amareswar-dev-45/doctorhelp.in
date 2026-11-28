import { User } from '../models/User.js';

/**
 * Seeds the predefined doctor account from environment variables.
 * Idempotent: never creates duplicate accounts if the doctor email already exists.
 */
export async function seedPredefinedDoctor() {
  const email = (process.env.DOCTOR_EMAIL || 'doctor@gmail.com').trim().toLowerCase();
  const password = process.env.DOCTOR_PASSWORD || 'doctor@123';
  const name = process.env.DOCTOR_NAME || 'Dr. Medical Officer';
  const specialization = process.env.DOCTOR_SPECIALIZATION || 'General Medicine & Triage';

  if (!email || !password) {
    console.warn('DOCTOR_EMAIL or DOCTOR_PASSWORD not set; skipping doctor seed.');
    return null;
  }

  const existing = await User.findOne({ email });
  if (existing) {
    return existing;
  }

  const passwordHash = await User.hashPassword(password);
  const doctor = await User.create({
    name,
    email,
    passwordHash,
    role: 'doctor',
    preferredLanguage: 'en',
    specialization,
    licenseNumber: 'MCI-TRIAGE-001',
    facilityName: 'HealthTriage Clinical Center',
    isActive: true,
  });

  console.log(`Seeded predefined doctor account: ${email}`);
  return doctor;
}
