const cron = require('node-cron');
const { pool } = require('../config/db');
const { notifyAbsentStudent } = require('../services/absentNotificationService');
const { logAudit } = require('../utils/auditLogger');

async function processClosedTargetType({ targetType, tableName, regTable, idColumn, dateColumn, allowedRegStatuses, stats }) {
  await pool.query(
    `UPDATE ${tableName}
     SET status = 'CLOSED'
     WHERE status IN ('UPCOMING', 'ACTIVE')
       AND (${dateColumn} < CURDATE() OR (${dateColumn} = CURDATE() AND end_time < CURTIME()))`
  );

  const [closedSessions] = await pool.query(
    `SELECT * FROM ${tableName} WHERE status = 'CLOSED' AND reminders_processed = 0`
  );

  const placeholders = allowedRegStatuses.map(() => '?').join(', ');

  for (const session of closedSessions) {
    stats.sessionsProcessed++;
    const [missingStudents] = await pool.query(
      `SELECT s.id AS student_id, s.roll_number, s.phone, u.id AS user_id, u.name, u.email
       FROM ${regTable} r
       INNER JOIN students s ON s.id = r.student_id
       INNER JOIN users u ON u.id = s.user_id
       LEFT JOIN attendance a ON a.${idColumn} = r.${idColumn} AND a.student_id = r.student_id
       WHERE r.${idColumn} = ?
         AND r.is_eligible = 1
         AND r.registration_status IN (${placeholders})
         AND a.id IS NULL`,
      [session.id, ...allowedRegStatuses]
    );

    const assignedStatus = session.absent_rule === 'PENDING_REVIEW' ? 'PENDING_REVIEW' : 'ABSENT';
    const remark =
      targetType === 'placement'
        ? `Auto-marked ${assignedStatus} after placement drive window closed`
        : `Auto-marked ${assignedStatus} after attendance window closed`;

    for (const st of missingStudents) {
      await pool.query(
        `INSERT IGNORE INTO attendance
         (student_id, target_type, ${idColumn}, status, marked_by, remarks)
         VALUES (?, ?, ?, ?, 'CRON_AUTO', ?)`,
        [st.student_id, targetType, session.id, assignedStatus, remark]
      );
      stats.absentMarked++;

      const refKey = `absent_${targetType}_${session.id}_student_${st.student_id}`;
      const notifyRes = await notifyAbsentStudent({
        student: st,
        targetType,
        session,
        assignedStatus,
        referenceKey: refKey,
        forceResend: false,
      });

      if (!notifyRes.skipped) {
        stats.notificationsCreated++;
        if (notifyRes.emailResult?.sent) stats.emailsSent++;
        else if (notifyRes.emailResult?.previewMode) stats.emailPreviews++;
        if (notifyRes.whatsappResult?.sent) stats.whatsappsSent++;
        else if (notifyRes.whatsappResult?.previewMode) stats.whatsappPreviews++;
      }
    }

    await pool.query(`UPDATE ${tableName} SET reminders_processed = 1 WHERE id = ?`, [session.id]);
  }
}

/**
 * Process closed or expired events and placements:
 * - Identify eligible/registered students without attendance records.
 * - Mark them ABSENT or PENDING_REVIEW according to absent_rule.
 * - Send deduplicated email, WhatsApp, and dashboard notifications.
 */
async function processClosedSessionsReminders() {
  const stats = {
    sessionsProcessed: 0,
    absentMarked: 0,
    notificationsCreated: 0,
    emailsSent: 0,
    emailPreviews: 0,
    whatsappsSent: 0,
    whatsappPreviews: 0,
  };

  await processClosedTargetType({
    targetType: 'event',
    tableName: 'events',
    regTable: 'event_registrations',
    idColumn: 'event_id',
    dateColumn: 'event_date',
    allowedRegStatuses: ['REGISTERED', 'ASSIGNED'],
    stats,
  });

  await processClosedTargetType({
    targetType: 'placement',
    tableName: 'placements',
    regTable: 'placement_registrations',
    idColumn: 'placement_id',
    dateColumn: 'placement_date',
    allowedRegStatuses: ['REGISTERED', 'ASSIGNED', 'SHORTLISTED'],
    stats,
  });

  if (stats.sessionsProcessed > 0) {
    await logAudit({
      action: 'CRON_ABSENT_REMINDERS_PROCESSED',
      entityType: 'system',
      status: 'SUCCESS',
      details: stats,
    });
  }

  return stats;
}

function startReminderCron() {
  // Run every 5 minutes
  const task = cron.schedule('*/5 * * * *', async () => {
    try {
      const result = await processClosedSessionsReminders();
      if (result.sessionsProcessed > 0) {
        console.log('[Cron Reminder Job]', result);
      }
    } catch (err) {
      console.error('[Cron Reminder Job Error]', err.message);
    }
  });
  console.log('Automated absent-student reminder cron job scheduled (every 5 minutes).');
  return task;
}

module.exports = { startReminderCron, processClosedSessionsReminders };
