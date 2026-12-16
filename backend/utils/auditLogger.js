const { pool } = require('../config/db');

/**
 * Record a security or domain audit event in MySQL.
 */
async function logAudit({
  actorUserId = null,
  action,
  entityType,
  entityId = null,
  status = 'SUCCESS',
  details = null,
  ipAddress = null,
}) {
  try {
    await pool.query(
      `INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, status, details, ip_address)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        actorUserId,
        action,
        entityType,
        entityId,
        status,
        details ? JSON.stringify(details) : null,
        ipAddress || null,
      ]
    );
  } catch (err) {
    console.error('Audit log insert failed:', err.message);
  }
}

module.exports = { logAudit };
