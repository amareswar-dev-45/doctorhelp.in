import crypto from 'node:crypto';
import express from 'express';
import { z } from 'zod';
import { User } from '../models/User.js';
import { Patient } from '../models/Patient.js';
import { ConsentRecord } from '../models/ConsentRecord.js';
import { requireAuth, signToken } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { recordAudit } from '../utils/audit.js';

const router = express.Router();

const registerSchema = z.object({
  name: z.string().min(2).max(120),
  email: z.string().email(),
  password: z.string().min(8).max(100),
  role: z.enum(['patient']).default('patient'),
  preferredLanguage: z.enum(['en', 'hi', 'or']).default('en'),
  age: z.coerce.number().int().min(0).max(130).optional(),
  gender: z.enum(['male', 'female', 'other', 'prefer_not_to_say']).optional(),
  consentAccepted: z.boolean().optional(),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  role: z.enum(['patient', 'doctor', 'admin']).optional(),
});

const forgotSchema = z.object({
  email: z.string().email(),
});

const resetSchema = z.object({
  token: z.string().min(10),
  newPassword: z.string().min(8).max(100),
});

router.post('/register', (req, res, next) => {
  if (req.body?.role && req.body.role !== 'patient') {
    return res.status(403).json({
      error: 'Public doctor or admin registration is disabled. Please log in with your assigned credentials.',
    });
  }
  next();
}, validateBody(registerSchema), async (req, res) => {
  try {
    const data = req.validatedBody;
    const existing = await User.findOne({ email: data.email.toLowerCase() });
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }

    const passwordHash = await User.hashPassword(data.password);
    const user = await User.create({
      name: data.name,
      email: data.email.toLowerCase(),
      passwordHash,
      role: data.role,
      preferredLanguage: data.preferredLanguage,
      specialization: data.role === 'doctor' ? data.specialization || 'General Medicine' : undefined,
      licenseNumber: data.role === 'doctor' ? data.licenseNumber || '' : undefined,
      facilityName: data.role === 'doctor' ? data.facilityName || '' : undefined,
    });

    let patientProfile = null;
    if (data.role === 'patient') {
      patientProfile = await Patient.create({
        userId: user._id,
        age: data.age,
        gender: data.gender || 'prefer_not_to_say',
      });
    }

    await ConsentRecord.create({
      userId: user._id,
      consentType: 'platform_disclaimer',
      accepted: data.consentAccepted !== false,
      ipAddress: req.ip,
      userAgent: req.get('user-agent') || '',
    });

    await recordAudit({
      actorUserId: user._id,
      actorRole: user.role,
      action: 'user_registered',
      resourceType: 'user',
      resourceId: user._id,
      ipAddress: req.ip,
    });

    const token = signToken(user);
    return res.status(201).json({
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        preferredLanguage: user.preferredLanguage,
        specialization: user.specialization,
      },
      patientProfile,
    });
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(409).json({ error: 'An account with these details already exists' });
    }
    console.error('Register error:', err);
    return res.status(500).json({ error: 'Registration failed' });
  }
});

router.post('/login', validateBody(loginSchema), async (req, res) => {
  try {
    const { email, password, role } = req.validatedBody;
    const user = await User.findOne({ email: email.toLowerCase() }).select('+passwordHash');

    if (!user || !(await user.comparePassword(password))) {
      await recordAudit({
        actorRole: 'anonymous',
        action: 'login_failed',
        resourceType: 'user',
        resourceId: email.toLowerCase(),
        ipAddress: req.ip,
        status: 'denied',
      });
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    if (role && user.role !== role) {
      return res.status(403).json({
        error: `This account is registered as "${user.role}". Please log in using the ${user.role} portal.`,
      });
    }

    const patientProfile = user.role === 'patient' ? await Patient.findOne({ userId: user._id }) : null;

    await recordAudit({
      actorUserId: user._id,
      actorRole: user.role,
      action: 'user_login',
      resourceType: 'user',
      resourceId: user._id,
      ipAddress: req.ip,
    });

    const token = signToken(user);
    return res.json({
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        preferredLanguage: user.preferredLanguage,
        specialization: user.specialization,
        facilityName: user.facilityName,
      },
      patientProfile,
    });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({ error: 'Login failed' });
  }
});

router.post('/forgot-password', validateBody(forgotSchema), async (req, res) => {
  const { email } = req.validatedBody;
  const user = await User.findOne({ email: email.toLowerCase() });
  if (!user) {
    return res.json({
      message: 'If an account with that email exists, password reset instructions have been generated.',
    });
  }

  const rawToken = crypto.randomBytes(24).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  user.resetTokenHash = tokenHash;
  user.resetTokenExpiresAt = new Date(Date.now() + 15 * 60 * 1000);
  await user.save();

  await recordAudit({
    actorUserId: user._id,
    actorRole: user.role,
    action: 'password_reset_requested',
    resourceType: 'user',
    resourceId: user._id,
    ipAddress: req.ip,
  });

  return res.json({
    message: 'Password reset token generated (valid for 15 minutes).',
    ...(process.env.NODE_ENV !== 'production' ? { devResetToken: rawToken } : {}),
  });
});

router.post('/reset-password', validateBody(resetSchema), async (req, res) => {
  const { token, newPassword } = req.validatedBody;
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const user = await User.findOne({
    resetTokenHash: tokenHash,
    resetTokenExpiresAt: { $gt: new Date() },
  }).select('+resetTokenHash +resetTokenExpiresAt');

  if (!user) {
    return res.status(400).json({ error: 'Invalid or expired reset token' });
  }

  user.passwordHash = await User.hashPassword(newPassword);
  user.resetTokenHash = undefined;
  user.resetTokenExpiresAt = undefined;
  await user.save();

  await recordAudit({
    actorUserId: user._id,
    actorRole: user.role,
    action: 'password_reset_completed',
    resourceType: 'user',
    resourceId: user._id,
    ipAddress: req.ip,
  });

  return res.json({ message: 'Password updated successfully' });
});

router.get('/me', requireAuth, async (req, res) => {
  const patientProfile =
    req.user.role === 'patient' ? await Patient.findOne({ userId: req.user._id }) : null;
  return res.json({
    user: {
      id: req.user._id,
      name: req.user.name,
      email: req.user.email,
      role: req.user.role,
      preferredLanguage: req.user.preferredLanguage,
      phone: req.user.phone,
      specialization: req.user.specialization,
      licenseNumber: req.user.licenseNumber,
      facilityName: req.user.facilityName,
    },
    patientProfile,
  });
});

const profileUpdateSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  preferredLanguage: z.enum(['en', 'hi', 'or']).optional(),
  phone: z.string().max(20).optional(),
  age: z.coerce.number().int().min(0).max(130).optional(),
  gender: z.enum(['male', 'female', 'other', 'prefer_not_to_say']).optional(),
  bloodGroup: z.string().max(10).optional(),
  location: z.string().max(120).optional(),
  knownAllergies: z.array(z.string()).optional(),
  chronicConditions: z.array(z.string()).optional(),
  specialization: z.string().max(120).optional(),
  facilityName: z.string().max(120).optional(),
});

router.patch('/profile', requireAuth, validateBody(profileUpdateSchema), async (req, res) => {
  const d = req.validatedBody;
  if (d.name) req.user.name = d.name;
  if (d.preferredLanguage) req.user.preferredLanguage = d.preferredLanguage;
  if (d.phone !== undefined) req.user.phone = d.phone;
  if (req.user.role === 'doctor') {
    if (d.specialization !== undefined) req.user.specialization = d.specialization;
    if (d.facilityName !== undefined) req.user.facilityName = d.facilityName;
  }
  await req.user.save();

  let patientProfile = null;
  if (req.user.role === 'patient') {
    patientProfile = await Patient.findOneAndUpdate(
      { userId: req.user._id },
      {
        $set: {
          ...(d.age !== undefined ? { age: d.age } : {}),
          ...(d.gender ? { gender: d.gender } : {}),
          ...(d.bloodGroup !== undefined ? { bloodGroup: d.bloodGroup } : {}),
          ...(d.location !== undefined ? { location: d.location } : {}),
          ...(d.knownAllergies ? { knownAllergies: d.knownAllergies } : {}),
          ...(d.chronicConditions ? { chronicConditions: d.chronicConditions } : {}),
        },
      },
      { new: true, upsert: true }
    );
  }

  return res.json({
    user: {
      id: req.user._id,
      name: req.user.name,
      email: req.user.email,
      role: req.user.role,
      preferredLanguage: req.user.preferredLanguage,
      phone: req.user.phone,
      specialization: req.user.specialization,
      facilityName: req.user.facilityName,
    },
    patientProfile,
  });
});

export default router;
