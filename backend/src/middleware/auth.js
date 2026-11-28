import jwt from 'jsonwebtoken';
import { User } from '../models/User.js';
import { recordAudit } from '../utils/audit.js';

function getJwtSecret() {
  return process.env.JWT_SECRET || 'healthtriage_hackathon_fallback_secret';
}

export function signToken(user) {
  return jwt.sign(
    {
      sub: user._id.toString(),
      role: user.role,
      email: user.email,
    },
    getJwtSecret(),
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );
}

export async function requireAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;

    if (!token) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const payload = jwt.verify(token, getJwtSecret());
    const user = await User.findById(payload.sub).select('-passwordHash');

    if (!user || !user.isActive) {
      return res.status(401).json({ error: 'Invalid or inactive account' });
    }

    req.user = user;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired authentication token' });
  }
}

export function requireRole(...allowedRoles) {
  return async (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    if (!allowedRoles.includes(req.user.role)) {
      await recordAudit({
        actorUserId: req.user._id,
        actorRole: req.user.role,
        action: 'unauthorized_role_access',
        resourceType: 'route',
        resourceId: req.originalUrl,
        details: { requiredRoles: allowedRoles },
        ipAddress: req.ip,
        status: 'denied',
      });
      return res.status(403).json({
        error: 'Access denied: insufficient permissions for this resource',
      });
    }
    next();
  };
}
