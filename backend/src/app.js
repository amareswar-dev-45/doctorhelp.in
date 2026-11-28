import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import morgan from 'morgan';

import authRoutes from './routes/authRoutes.js';
import patientRoutes from './routes/patientRoutes.js';
import assessmentRoutes from './routes/assessmentRoutes.js';
import doctorRoutes from './routes/doctorRoutes.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  const allowedOrigins = (process.env.CORS_ORIGINS || process.env.FRONTEND_URL || 'http://localhost:5173')
    .split(',')
    .map((o) => o.trim().replace(/\/$/, ''))
    .filter(Boolean);

  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes(origin.replace(/\/$/, ''))) {
          return callback(null, true);
        }
        return callback(new Error('Not allowed by CORS'));
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ extended: true }));

  if (process.env.NODE_ENV !== 'test') {
    app.use(morgan('dev'));
  }

  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
  });
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 40,
    message: { error: 'Too many authentication attempts. Please try again shortly.' },
  });

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'healthtriage-backend', timestamp: new Date().toISOString() });
  });

  app.use('/api/auth', authLimiter, authRoutes);
  app.use('/api/patient', apiLimiter, patientRoutes);
  app.use('/api/assessments', apiLimiter, assessmentRoutes);
  app.use('/api/doctor', apiLimiter, doctorRoutes);

  app.use((err, _req, res, _next) => {
    console.error('Unhandled error:', err.message);
    if (err.name === 'MulterError') {
      return res.status(400).json({ error: err.message });
    }
    return res.status(err.status || 500).json({ error: err.message || 'Internal server error' });
  });

  return app;
}
