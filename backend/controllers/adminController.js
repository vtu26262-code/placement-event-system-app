const { pool } = require('../config/db');
const { sendEmail } = require('../services/emailService');
const { logAudit } = require('../utils/auditLogger');
const { processClosedSessionsReminders } = require('../jobs/reminderJob');
const { notifyAbsentBatch } = require('../services/absentNotificationService');

exports.getDashboardOverview = async (req, res, next) => {
  try {
    const [[{ totalStudents }]] = await pool.query('SELECT COUNT(*) AS totalStudents FROM students');
    const [[{ totalEvents }]] = await pool.query('SELECT COUNT(*) AS totalEvents FROM events');
    const [[{ totalPlacements }]] = await pool.query('SELECT COUNT(*) AS totalPlacements FROM placements');

    const [attCounts] = await pool.query(
      `SELECT status, COUNT(*) AS cnt FROM attendance GROUP BY status`
    );
    const countMap = new Map(attCounts.map((r) => [r.status, Number(r.cnt)]));
    const presentStudents = countMap.get('PRESENT') || 0;
    const absentStudents = countMap.get('ABSENT') || 0;
    const pendingReview = countMap.get('PENDING_REVIEW') || 0;
    const totalMarked = presentStudents + absentStudents + pendingReview;
    const attendancePercentage = totalMarked > 0 ? Number(((presentStudents / totalMarked) * 100).toFixed(1)) : 0;

    const [departmentDistribution] = await pool.query(
      `SELECT department AS name, COUNT(*) AS value FROM students GROUP BY department ORDER BY value DESC`
    );

    const [eventChart] = await pool.query(
      `SELECT e.title AS name,
              SUM(CASE WHEN a.status = 'PRESENT' THEN 1 ELSE 0 END) AS present,
              SUM(CASE WHEN a.status = 'ABSENT' THEN 1 ELSE 0 END) AS absent,
              SUM(CASE WHEN a.status = 'PENDING_REVIEW' THEN 1 ELSE 0 END) AS pending
       FROM events e
       LEFT JOIN attendance a ON a.event_id = e.id
       GROUP BY e.id, e.title
       ORDER BY e.event_date DESC
       LIMIT 6`
    );

    const [placementChart] = await pool.query(
      `SELECT p.company_name AS name,
              (SELECT COUNT(*) FROM placement_registrations pr WHERE pr.placement_id = p.id AND pr.registration_status IN ('REGISTERED', 'SHORTLISTED', 'SELECTED')) AS registered,
              SUM(CASE WHEN a.status = 'PRESENT' THEN 1 ELSE 0 END) AS present
       FROM placements p
       LEFT JOIN attendance a ON a.placement_id = p.id
       GROUP BY p.id, p.company_name
       ORDER BY p.placement_date DESC
       LIMIT 6`
    );

    const [recentActivities] = await pool.query(
      `SELECT al.id, al.action, al.entity_type, al.entity_id, al.status, al.details, al.created_at,
              u.name AS actor_name, u.role AS actor_role
       FROM audit_logs al
       LEFT JOIN users u ON u.id = al.actor_user_id
       ORDER BY al.created_at DESC
       LIMIT 12`
    );

    const [notifications] = await pool.query(
      `SELECT n.*, u.name AS recipient_name
       FROM notifications n
       INNER JOIN users u ON u.id = n.user_id
       ORDER BY n.created_at DESC
       LIMIT 10`
    );

    res.json({
      success: true,
      metrics: {
        totalStudents,
        totalEvents,
        totalPlacements,
        presentStudents,
        absentStudents,
        pendingReview,
        attendancePercentage,
      },
      charts: {
        departmentDistribution,
        eventAttendance: eventChart.map((r) => ({
          name: r.name.length > 18 ? `${r.name.slice(0, 18)}...` : r.name,
          present: Number(r.present || 0),
          absent: Number(r.absent || 0),
          pending: Number(r.pending || 0),
        })),
        placementParticipation: placementChart.map((r) => ({
          name: r.name,
          registered: Number(r.registered || 0),
          present: Number(r.present || 0),
        })),
      },
      recentActivities,
      notifications,
    });
  } catch (err) {
    next(err);
  }
};

exports.sendManualReminders = async (req, res, next) => {
  try {
    const { mode = 'auto_absent', title, message, targetRole = 'student' } = req.body || {};

    if (mode === 'auto_absent') {
      const summary = await processClosedSessionsReminders();
      await logAudit({
        actorUserId: req.user.id,
        action: 'MANUAL_REMINDER_JOB_TRIGGERED',
        entityType: 'system',
        status: 'SUCCESS',
        details: summary,
        ipAddress: req.ip,
      });
      return res.json({
        success: true,
        message: `Absent reminder job completed: ${summary.notificationsCreated} alert(s) processed (Email: ${summary.emailsSent} sent / ${summary.emailPreviews} preview; WhatsApp: ${summary.whatsappsSent} sent / ${summary.whatsappPreviews} preview).`,
        summary,
      });
    }

    if (!title || !message) {
      return res.status(400).json({ success: false, message: 'Title and message are required for broadcast reminders.' });
    }

    const [recipients] = await pool.query(
      'SELECT id, name, email FROM users WHERE role = ? AND is_active = 1',
      [targetRole]
    );

    let sentCount = 0;
    for (const u of recipients) {
      const refKey = `broadcast_${Date.now()}_${u.id}`;
      const mailRes = await sendEmail({
        to: u.email,
        subject: `Smart Campus: ${title}`,
        html: `<p>Hello ${u.name},</p><p>${message}</p>`,
      });
      await pool.query(
        `INSERT INTO notifications (user_id, title, message, type, reference_key, email_sent)
         VALUES (?, ?, ?, 'REMINDER', ?, ?)`,
        [u.id, title, message, refKey, mailRes.sent ? 1 : 0]
      );
      sentCount++;
    }

    await logAudit({
      actorUserId: req.user.id,
      action: 'BROADCAST_REMINDER_SENT',
      entityType: 'notification',
      status: 'SUCCESS',
      details: { sentCount, title },
      ipAddress: req.ip,
    });

    res.json({ success: true, message: `Reminder sent to ${sentCount} recipient(s).` });
  } catch (err) {
    next(err);
  }
};

exports.getAllAbsentStudents = async (req, res, next) => {
  try {
    const { targetType = 'all' } = req.query;
    const params = [];
    let sql = `
      SELECT a.id AS attendance_id, a.target_type, a.event_id, a.placement_id, a.status, a.marked_at,
             s.id AS student_id, s.roll_number, s.department, s.phone,
             u.id AS user_id, u.name, u.email,
             e.title AS event_title, e.event_date, e.venue AS event_venue,
             p.company_name, p.job_role, p.placement_date, p.venue AS placement_venue
      FROM attendance a
      INNER JOIN students s ON s.id = a.student_id
      INNER JOIN users u ON u.id = s.user_id
      LEFT JOIN events e ON e.id = a.event_id
      LEFT JOIN placements p ON p.id = a.placement_id
      WHERE a.status = 'ABSENT'
    `;

    if (targetType === 'placement' || targetType === 'event') {
      sql += ` AND a.target_type = ?`;
      params.push(targetType);
    }
    sql += ` ORDER BY a.marked_at DESC, u.name ASC`;

    const [absentRecords] = await pool.query(sql, params);

    const [[{ unmarkedPlacementCount }]] = await pool.query(
      `SELECT COUNT(*) AS unmarkedPlacementCount
       FROM placement_registrations pr
       INNER JOIN placements p ON p.id = pr.placement_id
       LEFT JOIN attendance a ON a.placement_id = pr.placement_id AND a.student_id = pr.student_id
       WHERE p.status = 'CLOSED'
         AND pr.is_eligible = 1
         AND pr.registration_status IN ('REGISTERED', 'ASSIGNED', 'SHORTLISTED')
         AND a.id IS NULL`
    );

    const [[{ unmarkedEventCount }]] = await pool.query(
      `SELECT COUNT(*) AS unmarkedEventCount
       FROM event_registrations er
       INNER JOIN events e ON e.id = er.event_id
       LEFT JOIN attendance a ON a.event_id = er.event_id AND a.student_id = er.student_id
       WHERE e.status = 'CLOSED'
         AND er.is_eligible = 1
         AND er.registration_status IN ('REGISTERED', 'ASSIGNED')
         AND a.id IS NULL`
    );

    res.json({
      success: true,
      absentRecords: absentRecords.map((r) => ({
        attendance_id: r.attendance_id,
        student_id: r.student_id,
        user_id: r.user_id,
        name: r.name,
        email: r.email,
        phone: r.phone,
        roll_number: r.roll_number,
        department: r.department,
        target_type: r.target_type,
        session_id: r.target_type === 'placement' ? r.placement_id : r.event_id,
        session_title: r.target_type === 'placement' ? `${r.company_name} (${r.job_role})` : r.event_title,
        venue: r.target_type === 'placement' ? r.placement_venue : r.event_venue,
        session_date: r.target_type === 'placement' ? r.placement_date : r.event_date,
        marked_at: r.marked_at,
      })),
      unmarkedClosedCount: Number(unmarkedPlacementCount || 0) + Number(unmarkedEventCount || 0),
    });
  } catch (err) {
    next(err);
  }
};

exports.notifyAllAbsentStudents = async (req, res, next) => {
  try {
    const { targetType = 'all', includeClosedUnmarked = true, attendanceIds = [] } = req.body || {};

    if (includeClosedUnmarked) {
      await processClosedSessionsReminders();
    }

    const requestedIds = Array.isArray(attendanceIds) ? attendanceIds.map(Number).filter(Boolean) : [];
    const params = [];
    let sql = `
      SELECT a.id AS attendance_id, a.target_type, a.event_id, a.placement_id,
             s.id AS student_id, s.roll_number, s.phone,
             u.id AS user_id, u.name, u.email,
             e.title AS event_title, e.event_date, e.venue AS event_venue,
             p.company_name, p.job_role, p.placement_date, p.venue AS placement_venue
      FROM attendance a
      INNER JOIN students s ON s.id = a.student_id
      INNER JOIN users u ON u.id = s.user_id
      LEFT JOIN events e ON e.id = a.event_id
      LEFT JOIN placements p ON p.id = a.placement_id
      WHERE a.status = 'ABSENT'
    `;

    if (targetType === 'placement' || targetType === 'event') {
      sql += ` AND a.target_type = ?`;
      params.push(targetType);
    }
    if (requestedIds.length) {
      sql += ` AND a.id IN (${requestedIds.map(() => '?').join(', ')})`;
      params.push(...requestedIds);
    }
    sql += ` ORDER BY a.marked_at DESC, u.name ASC`;

    const [rows] = await pool.query(sql, params);
    if (!rows.length) {
      return res.status(400).json({
        success: false,
        message: 'No absent students found to notify.',
      });
    }

    const batchItems = rows.map((r) => {
      const isPlacement = r.target_type === 'placement';
      const session = isPlacement
        ? {
            id: r.placement_id,
            company_name: r.company_name,
            job_role: r.job_role,
            placement_date: r.placement_date,
            venue: r.placement_venue,
          }
        : {
            id: r.event_id,
            title: r.event_title,
            event_date: r.event_date,
            venue: r.event_venue,
          };

      return {
        student: {
          student_id: r.student_id,
          user_id: r.user_id,
          name: r.name,
          email: r.email,
          phone: r.phone,
          roll_number: r.roll_number,
        },
        targetType: r.target_type,
        session,
        assignedStatus: 'ABSENT',
        referenceKey: `absent_${r.target_type}_${session.id}_student_${r.student_id}`,
        forceResend: true,
      };
    });

    const { summary, bulkEmail, bulkWhatsApp, results } = await notifyAbsentBatch(batchItems);

    await logAudit({
      actorUserId: req.user.id,
      action: 'BULK_ABSENT_ALERTS_SENT',
      entityType: 'system',
      status: 'SUCCESS',
      details: { targetType, ...summary },
      ipAddress: req.ip,
    });

    res.json({
      success: true,
      message: `Sent absent reminders to ${summary.total} absent record(s) at once (Email: ${summary.emailsSent} sent / ${summary.emailPreviews} ready; WhatsApp: ${summary.whatsappsSent} sent / ${summary.whatsappPreviews} ready).`,
      summary,
      bulkEmail,
      bulkWhatsApp,
      results,
    });
  } catch (err) {
    next(err);
  }
};
