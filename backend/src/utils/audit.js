import { AuditLog } from '../models/AuditLog.js';

export async function recordAudit({
  actorUserId = null,
  actorRole = 'system',
  action,
  resourceType,
  resourceId = '',
  details = {},
  ipAddress = '',
  status = 'success',
}) {
  try {
    await AuditLog.create({
      actorUserId,
      actorRole,
      action,
      resourceType,
      resourceId: String(resourceId),
      details,
      ipAddress,
      status,
    });
  } catch (err) {
    console.error('AuditLog write error:', err.message);
  }
}
