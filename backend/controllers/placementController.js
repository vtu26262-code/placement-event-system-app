const { pool } = require('../config/db');
const { logAudit } = require('../utils/auditLogger');
const { notifyAbsentBatch } = require('../services/absentNotificationService');

function studentMatchesPlacementCriteria(student, placement) {
  const cgpaOk = Number(student.cgpa) >= Number(placement.required_cgpa || 0);
  if (!placement.eligible_departments || placement.eligible_departments.trim().toUpperCase() === 'ALL') {
    return cgpaOk;
  }
  const allowed = placement.eligible_departments
    .split(',')
    .map((d) => d.trim().toUpperCase())
    .filter(Boolean);
  return cgpaOk && allowed.includes(String(student.department || '').trim().toUpperCase());
}

exports.getPlacements = async (req, res, next) => {
  try {
    const { search = '', status = '' } = req.query;
    const params = [];

    let sql = `
      SELECT p.*,
        (SELECT COUNT(*) FROM placement_registrations pr WHERE pr.placement_id = p.id AND pr.registration_status IN ('REGISTERED', 'SHORTLISTED', 'SELECTED')) AS registered_count,
        (SELECT COUNT(*) FROM placement_registrations pr WHERE pr.placement_id = p.id AND pr.is_eligible = 1) AS eligible_count,
        (SELECT COUNT(*) FROM attendance a WHERE a.placement_id = p.id AND a.status = 'PRESENT') AS present_count
      FROM placements p
      WHERE 1=1
    `;

    if (search.trim()) {
      const like = `%${search.trim()}%`;
      sql += ` AND (p.company_name LIKE ? OR p.job_role LIKE ? OR p.required_skills LIKE ? OR p.venue LIKE ?)`;
      params.push(like, like, like, like);
    }
    if (status.trim() && status.trim().toUpperCase() !== 'ALL') {
      sql += ` AND p.status = ?`;
      params.push(status.trim().toUpperCase());
    }
    sql += ` ORDER BY p.placement_date DESC, p.start_time ASC`;

    const [placements] = await pool.query(sql, params);

    if (req.user.role === 'student' && req.user.student_id) {
      const [regs] = await pool.query(
        'SELECT placement_id, is_eligible, registration_status FROM placement_registrations WHERE student_id = ?',
        [req.user.student_id]
      );
      const [atts] = await pool.query(
        'SELECT placement_id, status FROM attendance WHERE student_id = ? AND placement_id IS NOT NULL',
        [req.user.student_id]
      );
      const regMap = new Map(regs.map((r) => [r.placement_id, r]));
      const attMap = new Map(atts.map((a) => [a.placement_id, a.status]));

      const enriched = placements.map((p) => {
        const reg = regMap.get(p.id);
        return {
          ...p,
          my_registration_status: reg?.registration_status || null,
          is_eligible: reg ? Boolean(reg.is_eligible) : studentMatchesPlacementCriteria(req.user, p),
          my_attendance_status: attMap.get(p.id) || null,
        };
      });
      return res.json({ success: true, placements: enriched });
    }

    res.json({ success: true, placements });
  } catch (err) {
    next(err);
  }
};

exports.getPlacementById = async (req, res, next) => {
  try {
    const placementId = Number(req.params.id);
    const [rows] = await pool.query('SELECT * FROM placements WHERE id = ?', [placementId]);
    if (!rows.length) {
      return res.status(404).json({ success: false, message: 'Placement drive not found.' });
    }

    const [registrations] = await pool.query(
      `SELECT pr.*, s.roll_number, s.department, s.cgpa, s.skills, s.phone, u.name, u.email,
              a.status AS attendance_status, a.marked_at
       FROM placement_registrations pr
       INNER JOIN students s ON s.id = pr.student_id
       INNER JOIN users u ON u.id = s.user_id
       LEFT JOIN attendance a ON a.placement_id = pr.placement_id AND a.student_id = pr.student_id
       WHERE pr.placement_id = ?
       ORDER BY s.cgpa DESC, u.name ASC`,
      [placementId]
    );

    res.json({
      success: true,
      placement: rows[0],
      eligibleStudents: registrations.filter((r) => r.is_eligible === 1),
      registeredStudents: registrations.filter((r) =>
        ['REGISTERED', 'SHORTLISTED', 'SELECTED', 'REJECTED'].includes(r.registration_status)
      ),
    });
  } catch (err) {
    next(err);
  }
};

exports.createPlacement = async (req, res, next) => {
  try {
    const {
      company_name,
      job_role,
      package_lpa = '',
      description = '',
      eligibility_criteria = '',
      required_cgpa = 0,
      required_skills = '',
      eligible_departments = 'ALL',
      placement_date,
      start_time,
      end_time,
      venue,
      latitude = 12.9716,
      longitude = 77.5946,
      radius_meters = 150,
      absent_rule = 'ABSENT',
      status = 'UPCOMING',
    } = req.body;

    if (!company_name || !job_role || !placement_date || !start_time || !end_time || !venue) {
      return res.status(400).json({
        success: false,
        message: 'Company name, job role, date, start time, end time, and venue are required.',
      });
    }

    const [result] = await pool.query(
      `INSERT INTO placements
       (company_name, job_role, package_lpa, description, eligibility_criteria, required_cgpa,
        required_skills, eligible_departments, placement_date, start_time, end_time, venue,
        latitude, longitude, radius_meters, absent_rule, status, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        String(company_name).trim(),
        String(job_role).trim(),
        String(package_lpa || '').trim(),
        String(description || '').trim(),
        String(eligibility_criteria || '').trim(),
        Number(required_cgpa) || 0,
        String(required_skills || '').trim(),
        String(eligible_departments || 'ALL').trim(),
        placement_date,
        start_time,
        end_time,
        String(venue).trim(),
        Number(latitude),
        Number(longitude),
        Number(radius_meters) || 150,
        absent_rule === 'PENDING_REVIEW' ? 'PENDING_REVIEW' : 'ABSENT',
        ['UPCOMING', 'ACTIVE', 'CLOSED', 'CANCELLED'].includes(status) ? status : 'UPCOMING',
        req.user.id,
      ]
    );

    await logAudit({
      actorUserId: req.user.id,
      action: 'PLACEMENT_CREATED',
      entityType: 'placement',
      entityId: result.insertId,
      status: 'SUCCESS',
      details: { company_name, job_role },
      ipAddress: req.ip,
    });

    const [created] = await pool.query('SELECT * FROM placements WHERE id = ?', [result.insertId]);
    res.status(201).json({ success: true, message: 'Placement drive created.', placement: created[0] });
  } catch (err) {
    next(err);
  }
};

exports.updatePlacement = async (req, res, next) => {
  try {
    const placementId = Number(req.params.id);
    const [existing] = await pool.query('SELECT * FROM placements WHERE id = ?', [placementId]);
    if (!existing.length) {
      return res.status(404).json({ success: false, message: 'Placement drive not found.' });
    }

    const fields = [
      'company_name',
      'job_role',
      'package_lpa',
      'description',
      'eligibility_criteria',
      'required_cgpa',
      'required_skills',
      'eligible_departments',
      'placement_date',
      'start_time',
      'end_time',
      'venue',
      'latitude',
      'longitude',
      'radius_meters',
      'absent_rule',
      'status',
    ];
    const updates = [];
    const values = [];

    for (const f of fields) {
      if (req.body[f] !== undefined) {
        updates.push(`${f} = ?`);
        values.push(req.body[f]);
      }
    }

    if (!updates.length) {
      return res.status(400).json({ success: false, message: 'No fields provided for update.' });
    }

    values.push(placementId);
    await pool.query(`UPDATE placements SET ${updates.join(', ')} WHERE id = ?`, values);

    await logAudit({
      actorUserId: req.user.id,
      action: 'PLACEMENT_UPDATED',
      entityType: 'placement',
      entityId: placementId,
      status: 'SUCCESS',
      ipAddress: req.ip,
    });

    const [updated] = await pool.query('SELECT * FROM placements WHERE id = ?', [placementId]);
    res.json({ success: true, message: 'Placement drive updated.', placement: updated[0] });
  } catch (err) {
    next(err);
  }
};

exports.deletePlacement = async (req, res, next) => {
  try {
    const placementId = Number(req.params.id);
    const [result] = await pool.query('DELETE FROM placements WHERE id = ?', [placementId]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ success: false, message: 'Placement drive not found.' });
    }

    await logAudit({
      actorUserId: req.user.id,
      action: 'PLACEMENT_DELETED',
      entityType: 'placement',
      entityId: placementId,
      status: 'SUCCESS',
      ipAddress: req.ip,
    });

    res.json({ success: true, message: 'Placement drive deleted.' });
  } catch (err) {
    next(err);
  }
};

exports.assignEligibleStudents = async (req, res, next) => {
  try {
    const placementId = Number(req.params.id);
    const { studentIds = [], autoByCriteria = false } = req.body;

    const [rows] = await pool.query('SELECT * FROM placements WHERE id = ?', [placementId]);
    if (!rows.length) {
      return res.status(404).json({ success: false, message: 'Placement drive not found.' });
    }
    const placement = rows[0];

    let targetIds = Array.isArray(studentIds) ? studentIds.map(Number).filter(Boolean) : [];
    if (autoByCriteria) {
      const [allStudents] = await pool.query('SELECT id, department, cgpa FROM students');
      targetIds = allStudents
        .filter((s) => studentMatchesPlacementCriteria(s, placement))
        .map((s) => s.id);
    }

    if (!targetIds.length) {
      return res.status(400).json({ success: false, message: 'No matching eligible students found.' });
    }

    for (const sid of targetIds) {
      await pool.query(
        `INSERT INTO placement_registrations (placement_id, student_id, is_eligible, registration_status)
         VALUES (?, ?, 1, 'ASSIGNED')
         ON DUPLICATE KEY UPDATE is_eligible = 1`,
        [placementId, sid]
      );
    }

    await logAudit({
      actorUserId: req.user.id,
      action: 'PLACEMENT_ELIGIBLE_ASSIGNED',
      entityType: 'placement',
      entityId: placementId,
      status: 'SUCCESS',
      details: { count: targetIds.length, autoByCriteria },
      ipAddress: req.ip,
    });

    res.json({
      success: true,
      message: `${targetIds.length} eligible student(s) assigned to placement drive.`,
    });
  } catch (err) {
    next(err);
  }
};

exports.registerForPlacement = async (req, res, next) => {
  try {
    const placementId = Number(req.params.id);
    if (req.user.role !== 'student' || !req.user.student_id) {
      return res.status(403).json({ success: false, message: 'Only students can register for placement drives.' });
    }

    const [rows] = await pool.query('SELECT * FROM placements WHERE id = ?', [placementId]);
    if (!rows.length) {
      return res.status(404).json({ success: false, message: 'Placement drive not found.' });
    }
    const placement = rows[0];

    if (['CLOSED', 'CANCELLED'].includes(placement.status)) {
      return res.status(400).json({ success: false, message: `Registration closed (drive is ${placement.status}).` });
    }

    const [existingReg] = await pool.query(
      'SELECT * FROM placement_registrations WHERE placement_id = ? AND student_id = ?',
      [placementId, req.user.student_id]
    );

    const eligibleByCriteria = studentMatchesPlacementCriteria(req.user, placement);
    const isEligible = existingReg.length ? existingReg[0].is_eligible === 1 || eligibleByCriteria : eligibleByCriteria;

    if (!isEligible) {
      return res.status(403).json({
        success: false,
        message: `You are not eligible for ${placement.company_name} (Required CGPA: ${placement.required_cgpa}, Departments: ${placement.eligible_departments}).`,
      });
    }

    await pool.query(
      `INSERT INTO placement_registrations (placement_id, student_id, is_eligible, registration_status)
       VALUES (?, ?, 1, 'REGISTERED')
       ON DUPLICATE KEY UPDATE registration_status = 'REGISTERED', is_eligible = 1`,
      [placementId, req.user.student_id]
    );

    await logAudit({
      actorUserId: req.user.id,
      action: 'PLACEMENT_STUDENT_REGISTERED',
      entityType: 'placement',
      entityId: placementId,
      status: 'SUCCESS',
      ipAddress: req.ip,
    });

    res.json({ success: true, message: `Registered for ${placement.company_name} placement drive.` });
  } catch (err) {
    next(err);
  }
};

exports.updateRegistrationStatus = async (req, res, next) => {
  try {
    const placementId = Number(req.params.id);
    const studentId = Number(req.params.studentId);
    const { registration_status } = req.body;
    const allowed = ['ASSIGNED', 'REGISTERED', 'SHORTLISTED', 'SELECTED', 'REJECTED', 'CANCELLED'];

    if (!allowed.includes(registration_status)) {
      return res.status(400).json({ success: false, message: 'Invalid registration status.' });
    }

    const [result] = await pool.query(
      'UPDATE placement_registrations SET registration_status = ? WHERE placement_id = ? AND student_id = ?',
      [registration_status, placementId, studentId]
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ success: false, message: 'Registration record not found.' });
    }

    await logAudit({
      actorUserId: req.user.id,
      action: 'PLACEMENT_STATUS_UPDATED',
      entityType: 'placement',
      entityId: placementId,
      status: 'SUCCESS',
      details: { studentId, registration_status },
      ipAddress: req.ip,
    });

    res.json({ success: true, message: `Student status updated to ${registration_status}.` });
  } catch (err) {
    next(err);
  }
};

exports.getAbsentStudentsForPlacement = async (req, res, next) => {
  try {
    const placementId = Number(req.params.id);
    const [rows] = await pool.query('SELECT * FROM placements WHERE id = ?', [placementId]);
    if (!rows.length) {
      return res.status(404).json({ success: false, message: 'Placement drive not found.' });
    }
    const placement = rows[0];

    const [absentStudents] = await pool.query(
      `SELECT s.id AS student_id, s.roll_number, s.department, s.phone,
              u.id AS user_id, u.name, u.email,
              a.status AS attendance_status, a.marked_at, a.marked_by
       FROM attendance a
       INNER JOIN students s ON s.id = a.student_id
       INNER JOIN users u ON u.id = s.user_id
       WHERE a.placement_id = ? AND a.status = 'ABSENT'
       ORDER BY u.name ASC`,
      [placementId]
    );

    const [unmarkedStudents] = await pool.query(
      `SELECT s.id AS student_id, s.roll_number, s.department, s.phone,
              u.id AS user_id, u.name, u.email,
              pr.registration_status
       FROM placement_registrations pr
       INNER JOIN students s ON s.id = pr.student_id
       INNER JOIN users u ON u.id = s.user_id
       LEFT JOIN attendance a ON a.placement_id = pr.placement_id AND a.student_id = pr.student_id
       WHERE pr.placement_id = ?
         AND pr.is_eligible = 1
         AND pr.registration_status IN ('REGISTERED', 'ASSIGNED', 'SHORTLISTED')
         AND a.id IS NULL
       ORDER BY u.name ASC`,
      [placementId]
    );

    res.json({
      success: true,
      placement,
      absentStudents,
      unmarkedStudents,
    });
  } catch (err) {
    next(err);
  }
};

exports.notifyAbsentStudentsForPlacement = async (req, res, next) => {
  try {
    const placementId = Number(req.params.id);
    const { includeUnmarked = false, studentIds = [] } = req.body || {};

    const [rows] = await pool.query('SELECT * FROM placements WHERE id = ?', [placementId]);
    if (!rows.length) {
      return res.status(404).json({ success: false, message: 'Placement drive not found.' });
    }
    const placement = rows[0];
    const requestedIds = Array.isArray(studentIds) ? studentIds.map(Number).filter(Boolean) : [];

    if (includeUnmarked || placement.status === 'CLOSED') {
      const [unmarked] = await pool.query(
        `SELECT s.id AS student_id
         FROM placement_registrations pr
         INNER JOIN students s ON s.id = pr.student_id
         LEFT JOIN attendance a ON a.placement_id = pr.placement_id AND a.student_id = pr.student_id
         WHERE pr.placement_id = ?
           AND pr.is_eligible = 1
           AND pr.registration_status IN ('REGISTERED', 'ASSIGNED', 'SHORTLISTED')
           AND a.id IS NULL`,
        [placementId]
      );

      for (const st of unmarked) {
        if (requestedIds.length && !requestedIds.includes(st.student_id)) continue;
        await pool.query(
          `INSERT IGNORE INTO attendance
           (student_id, target_type, placement_id, status, marked_by, remarks)
           VALUES (?, 'placement', ?, 'ABSENT', 'ADMIN_MANUAL', 'Marked ABSENT during absent alert dispatch')`,
          [st.student_id, placementId]
        );
      }
    }

    let sql = `
      SELECT s.id AS student_id, s.roll_number, s.department, s.phone,
             u.id AS user_id, u.name, u.email
      FROM attendance a
      INNER JOIN students s ON s.id = a.student_id
      INNER JOIN users u ON u.id = s.user_id
      WHERE a.placement_id = ? AND a.status = 'ABSENT'
    `;
    const params = [placementId];
    if (requestedIds.length) {
      sql += ` AND s.id IN (${requestedIds.map(() => '?').join(', ')})`;
      params.push(...requestedIds);
    }
    sql += ' ORDER BY u.name ASC';

    const [absentStudents] = await pool.query(sql, params);
    if (!absentStudents.length) {
      return res.status(400).json({
        success: false,
        message: 'No absent students found for this placement drive. Enable "Include unmarked registered students" or mark students absent first.',
      });
    }

    const dateStr = placement.placement_date
      ? String(placement.placement_date instanceof Date ? placement.placement_date.toISOString().slice(0, 10) : placement.placement_date).slice(0, 10)
      : '';
    const driveLabel = `${placement.company_name} (${placement.job_role})`;

    const batchItems = absentStudents.map((st) => ({
      student: st,
      targetType: 'placement',
      session: placement,
      assignedStatus: 'ABSENT',
      referenceKey: `absent_placement_${placement.id}_student_${st.student_id}`,
      forceResend: true,
    }));

    const { summary, bulkEmail, bulkWhatsApp, results } = await notifyAbsentBatch(batchItems, {
      bulkSubject: `Smart Campus Alert: Absent for Placement Drive - ${driveLabel}`,
      bulkText: [
        'Hello Student,',
        '',
        `You are marked ABSENT for this placement drive: ${driveLabel} at ${placement.venue}${dateStr ? ` on ${dateStr}` : ''}.`,
        'Please contact the placement coordinator if this needs review.',
      ].join('\n'),
    });

    await logAudit({
      actorUserId: req.user.id,
      action: 'PLACEMENT_ABSENT_ALERTS_SENT',
      entityType: 'placement',
      entityId: placementId,
      status: 'SUCCESS',
      details: summary,
      ipAddress: req.ip,
    });

    res.json({
      success: true,
      message: `Absent alerts processed for ${summary.total} student(s) (Email: ${summary.emailsSent} sent / ${summary.emailPreviews} ready; WhatsApp: ${summary.whatsappsSent} sent / ${summary.whatsappPreviews} ready).`,
      summary,
      bulkEmail,
      bulkWhatsApp,
      results,
    });
  } catch (err) {
    next(err);
  }
};
