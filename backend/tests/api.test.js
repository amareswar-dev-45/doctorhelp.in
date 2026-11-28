import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { createApp } from '../src/app.js';
import { seedPredefinedDoctor } from '../src/seed/seedDoctor.js';
import { User } from '../src/models/User.js';

let app;
let patientToken;
let doctorToken;
let submittedAssessmentId;
let submittedRefNumber;
let submittedQrToken;

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = 'test_secret_key_for_vitest';
  process.env.USE_IN_MEMORY_DB = 'true';
  process.env.MONGODB_URI = '';
  process.env.PYTHON_AI_SERVICE_URL = 'http://127.0.0.1:8000';
  process.env.DOCTOR_EMAIL = 'doctor@gmail.com';
  process.env.DOCTOR_PASSWORD = 'doctor@123';
  await connectDB();
  await seedPredefinedDoctor();
  await seedPredefinedDoctor(); // verify idempotency
  app = createApp();
}, 60000);

afterAll(async () => {
  await disconnectDB();
});

describe('HealthTriage Updated Integration Tests', () => {
  it('GET /api/health returns ok and allows Vercel CORS preflight on /api/auth/login', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');

    const preflight = await request(app)
      .options('/api/auth/login')
      .set('Origin', 'https://doctorhelp-in-seven.vercel.app')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'Content-Type,Authorization');

    expect(preflight.status).toBe(204);
    expect(preflight.headers['access-control-allow-origin']).toBe(
      'https://doctorhelp-in-seven.vercel.app'
    );
    expect(preflight.headers['access-control-allow-credentials']).toBe('true');

    const blocked = await request(app)
      .options('/api/auth/login')
      .set('Origin', 'https://evil.example.com')
      .set('Access-Control-Request-Method', 'POST');
    expect(blocked.status).toBe(403);
  });

  it('blocks public doctor signup and logs in predefined doctor without duplicates', async () => {
    const count = await User.countDocuments({ email: 'doctor@gmail.com' });
    expect(count).toBe(1);

    // Public doctor registration must be rejected
    const blockRes = await request(app).post('/api/auth/register').send({
      name: 'Fake Doctor',
      email: 'fakedoc@example.com',
      password: 'Password123!',
      role: 'doctor',
    });
    expect(blockRes.status).toBe(403);

    // Predefined doctor login succeeds
    const docLogin = await request(app).post('/api/auth/login').send({
      email: 'doctor@gmail.com',
      password: 'doctor@123',
      role: 'doctor',
    });
    expect(docLogin.status).toBe(200);
    expect(docLogin.body.user.role).toBe('doctor');
    doctorToken = docLogin.body.token;
  });

  it('registers patient, logs in, and enforces RBAC', async () => {
    const pRes = await request(app).post('/api/auth/register').send({
      name: 'Priya Sharma',
      email: 'priya@example.com',
      password: 'Password123!',
      role: 'patient',
      age: 32,
      gender: 'female',
      preferredLanguage: 'en',
    });
    expect(pRes.status).toBe(201);
    expect(pRes.body.token).toBeTruthy();
    patientToken = pRes.body.token;

    // Patient must NEVER access doctor-only routes
    const forbiddenDoc = await request(app)
      .get('/api/doctor/queue')
      .set('Authorization', `Bearer ${patientToken}`);
    expect(forbiddenDoc.status).toBe(403);

    // Doctor must NEVER access patient-only dashboard
    const forbiddenPat = await request(app)
      .get('/api/patient/dashboard')
      .set('Authorization', `Bearer ${doctorToken}`);
    expect(forbiddenPat.status).toBe(403);
  });

  it('handles dynamic follow-up endpoint, emergency detection, and max question limit', async () => {
    // 1. Emergency symptom scenario (works even if upstream Gemini returns 503)
    const emergRes = await request(app)
      .post('/api/assessments/follow-up/next')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({
        symptomsText: 'I have chest pain and difficulty breathing.',
        preferredLanguage: 'en',
        history: [],
      });
    expect([200, 503]).toContain(emergRes.status);
    expect(emergRes.body.emergencyDetected).toBe(true);
    expect(emergRes.body.emergencyGuidance).toBeTruthy();

    // 2. Max question limit (5) stops asking questions
    const maxHistory = Array.from({ length: 5 }, (_, i) => ({
      questionId: `q_${i + 1}`,
      question: `Sample question ${i + 1}?`,
      answer: 'Yes',
      skipped: false,
    }));
    const limitRes = await request(app)
      .post('/api/assessments/follow-up/next')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({
        symptomsText: 'I have had a fever and headache for three days.',
        preferredLanguage: 'en',
        history: maxHistory,
        maxQuestions: 5,
      });
    expect(limitRes.status).toBe(200);
    expect(limitRes.body.sufficientInformation).toBe(true);
    expect(limitRes.body.nextQuestion).toBeNull();

    // 3. Request deduplication & session restore
    const [r1, r2] = await Promise.all([
      request(app)
        .post('/api/assessments/follow-up/next')
        .set('Authorization', `Bearer ${patientToken}`)
        .send({
          sessionId: 'sess_dedupe_test',
          symptomsText: 'I have stomach pain.',
          preferredLanguage: 'en',
          history: [],
        }),
      request(app)
        .post('/api/assessments/follow-up/next')
        .set('Authorization', `Bearer ${patientToken}`)
        .send({
          sessionId: 'sess_dedupe_test',
          symptomsText: 'I have stomach pain.',
          preferredLanguage: 'en',
          history: [],
        }),
    ]);
    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(r1.body.nextQuestion?.question).toBe(r2.body.nextQuestion?.question);

    const restoreRes = await request(app)
      .get('/api/assessments/follow-up/session/sess_dedupe_test')
      .set('Authorization', `Bearer ${patientToken}`);
    expect(restoreRes.status).toBe(200);
    expect(restoreRes.body.session.sessionId).toBe('sess_dedupe_test');
  });

  it('submits triage assessment with unique ref & QR, allows doctor lookup/review, and streams PDF', async () => {
    const submitRes = await request(app)
      .post('/api/assessments/submit')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({
        inputMethodsUsed: ['text'],
        symptomsText: 'I have had high fever 103 F and chest pain since yesterday.',
        preferredLanguage: 'en',
        followUpQuestions: [
          {
            questionId: 'q_1',
            questionText: 'Have you taken any medication?',
            answer: 'No',
            skipped: false,
          },
          {
            questionId: 'q_2',
            questionText: 'Any known allergies?',
            answer: '',
            skipped: true,
          },
        ],
      });

    expect(submitRes.status).toBe(201);
    expect(submitRes.body.assessment.referenceNumber).toMatch(/^HT-\d{4}-\d{6}$/);
    expect(submitRes.body.assessment.qrCodeDataUrl).toContain('data:image/png;base64,');
    expect(submitRes.body.assessment.hasEmergencyFlag).toBe(true);

    submittedAssessmentId = submitRes.body.assessment._id;
    submittedRefNumber = submitRes.body.assessment.referenceNumber;
    const urlObj = new URL(submitRes.body.assessment.qrLookupUrl);
    submittedQrToken = urlObj.searchParams.get('token');
    expect(submittedQrToken).toBeTruthy();

    const qrRes = await request(app)
      .get(`/api/doctor/lookup/qr?token=${submittedQrToken}`)
      .set('Authorization', `Bearer ${doctorToken}`);
    expect(qrRes.status).toBe(200);
    expect(qrRes.body.assessment.referenceNumber).toBe(submittedRefNumber);

    const revRes = await request(app)
      .post(`/api/doctor/assessments/${submittedAssessmentId}/review`)
      .set('Authorization', `Bearer ${doctorToken}`)
      .send({
        action: 'marked_reviewed',
        notes: 'Reviewed clinical presentation and advised immediate ER evaluation.',
      });
    expect(revRes.status).toBe(200);
    expect(revRes.body.assessment.status).toBe('Reviewed');

    const pdfRes = await request(app)
      .get(`/api/patient/reports/${submittedAssessmentId}/pdf`)
      .set('Authorization', `Bearer ${patientToken}`);
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');
  });
});
