const { pool } = require('../config/db');
const { logAudit } = require('../utils/auditLogger');

function studentMatchesEventCriteria(student, event) {
  const cgpaOk = Number(student.cgpa) >= Number(event.min_cgpa || 0);
  if (!event.eligible_departments || event.eligible_departments.trim().toUpperCase() === 'ALL') {
    return cgpaOk;
  }
  const allowed = event.eligible_departments
    .split(',')
    .map((d) => d.trim().toUpperCase())
    .filter(Boolean);
  return cgpaOk && allowed.includes(String(student.department || '').trim().toUpperCase());
}

exports.getEvents = async (req, res, next) => {
  try {
    const { search = '', status = '' } = req.query;
    const params = [];

    let sql = `
      SELECT e.*,
        (SELECT COUNT(*) FROM event_registrations er WHERE er.event_id = e.id AND er.registration_status = 'REGISTERED') AS registered_count,
        (SELECT COUNT(*) FROM event_registrations er WHERE er.event_id = e.id AND er.is_eligible = 1) AS eligible_count,
        (SELECT COUNT(*) FROM attendance a WHERE a.event_id = e.id AND a.status = 'PRESENT') AS present_count
      FROM events e
      WHERE 1=1
    `;

    if (search.trim()) {
      const like = `%${search.trim()}%`;
      sql += ` AND (e.title LIKE ? OR e.description LIKE ? OR e.venue LIKE ? OR e.category LIKE ?)`;
      params.push(like, like, like, like);
    }
    if (status.trim() && status.trim().toUpperCase() !== 'ALL') {
      sql += ` AND e.status = ?`;
      params.push(status.trim().toUpperCase());
    }
    sql += ` ORDER BY e.event_date DESC, e.start_time ASC`;

    const [events] = await pool.query(sql, params);

    if (req.user.role === 'student' && req.user.student_id) {
      const [regs] = await pool.query(
        'SELECT event_id, is_eligible, registration_status FROM event_registrations WHERE student_id = ?',
        [req.user.student_id]
      );
      const [atts] = await pool.query(
        'SELECT event_id, status FROM attendance WHERE student_id = ? AND event_id IS NOT NULL',
        [req.user.student_id]
      );
      const regMap = new Map(regs.map((r) => [r.event_id, r]));
      const attMap = new Map(atts.map((a) => [a.event_id, a.status]));

      const enriched = events.map((ev) => {
        const reg = regMap.get(ev.id);
        return {
          ...ev,
          my_registration_status: reg?.registration_status || null,
          is_eligible: reg ? Boolean(reg.is_eligible) : studentMatchesEventCriteria(req.user, ev),
          my_attendance_status: attMap.get(ev.id) || null,
        };
      });
      return res.json({ success: true, events: enriched });
    }

    res.json({ success: true, events });
  } catch (err) {
    next(err);
  }
};

exports.getEventById = async (req, res, next) => {
  try {
    const eventId = Number(req.params.id);
    const [rows] = await pool.query('SELECT * FROM events WHERE id = ?', [eventId]);
    if (!rows.length) {
      return res.status(404).json({ success: false, message: 'Event not found.' });
    }

    const [registrations] = await pool.query(
      `SELECT er.*, s.roll_number, s.department, s.cgpa, u.name, u.email,
              a.status AS attendance_status, a.marked_at
       FROM event_registrations er
       INNER JOIN students s ON s.id = er.student_id
       INNER JOIN users u ON u.id = s.user_id
       LEFT JOIN attendance a ON a.event_id = er.event_id AND a.student_id = er.student_id
       WHERE er.event_id = ?
       ORDER BY u.name ASC`,
      [eventId]
    );

    res.json({
      success: true,
      event: rows[0],
      eligibleStudents: registrations.filter((r) => r.is_eligible === 1),
      registeredStudents: registrations.filter((r) => r.registration_status === 'REGISTERED'),
    });
  } catch (err) {
    next(err);
  }
};

exports.createEvent = async (req, res, next) => {
  try {
    const {
      title,
      description = '',
      category = 'Workshop',
      event_date,
      start_time,
      end_time,
      venue,
      latitude = 12.9716,
      longitude = 77.5946,
      radius_meters = 150,
      eligible_departments = 'ALL',
      min_cgpa = 0,
      absent_rule = 'ABSENT',
      status = 'UPCOMING',
    } = req.body;

    if (!title || !event_date || !start_time || !end_time || !venue) {
      return res.status(400).json({
        success: false,
        message: 'Title, date, start time, end time, and venue are required.',
      });
    }

    const [result] = await pool.query(
      `INSERT INTO events
       (title, description, category, event_date, start_time, end_time, venue,
        latitude, longitude, radius_meters, eligible_departments, min_cgpa, absent_rule, status, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        String(title).trim(),
        String(description).trim(),
        String(category).trim(),
        event_date,
        start_time,
        end_time,
        String(venue).trim(),
        Number(latitude),
        Number(longitude),
        Number(radius_meters) || 150,
        String(eligible_departments || 'ALL').trim(),
        Number(min_cgpa) || 0,
        absent_rule === 'PENDING_REVIEW' ? 'PENDING_REVIEW' : 'ABSENT',
        ['UPCOMING', 'ACTIVE', 'CLOSED', 'CANCELLED'].includes(status) ? status : 'UPCOMING',
        req.user.id,
      ]
    );

    await logAudit({
      actorUserId: req.user.id,
      action: 'EVENT_CREATED',
      entityType: 'event',
      entityId: result.insertId,
      status: 'SUCCESS',
      details: { title },
      ipAddress: req.ip,
    });

    const [created] = await pool.query('SELECT * FROM events WHERE id = ?', [result.insertId]);
    res.status(201).json({ success: true, message: 'Event created.', event: created[0] });
  } catch (err) {
    next(err);
  }
};

exports.updateEvent = async (req, res, next) => {
  try {
    const eventId = Number(req.params.id);
    const [existing] = await pool.query('SELECT * FROM events WHERE id = ?', [eventId]);
    if (!existing.length) {
      return res.status(404).json({ success: false, message: 'Event not found.' });
    }

    const fields = [
      'title',
      'description',
      'category',
      'event_date',
      'start_time',
      'end_time',
      'venue',
      'latitude',
      'longitude',
      'radius_meters',
      'eligible_departments',
      'min_cgpa',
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

    values.push(eventId);
    await pool.query(`UPDATE events SET ${updates.join(', ')} WHERE id = ?`, values);

    await logAudit({
      actorUserId: req.user.id,
      action: 'EVENT_UPDATED',
      entityType: 'event',
      entityId: eventId,
      status: 'SUCCESS',
      ipAddress: req.ip,
    });

    const [updated] = await pool.query('SELECT * FROM events WHERE id = ?', [eventId]);
    res.json({ success: true, message: 'Event updated.', event: updated[0] });
  } catch (err) {
    next(err);
  }
};

exports.deleteEvent = async (req, res, next) => {
  try {
    const eventId = Number(req.params.id);
    const [result] = await pool.query('DELETE FROM events WHERE id = ?', [eventId]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ success: false, message: 'Event not found.' });
    }

    await logAudit({
      actorUserId: req.user.id,
      action: 'EVENT_DELETED',
      entityType: 'event',
      entityId: eventId,
      status: 'SUCCESS',
      ipAddress: req.ip,
    });

    res.json({ success: true, message: 'Event deleted.' });
  } catch (err) {
    next(err);
  }
};

exports.assignEligibleStudents = async (req, res, next) => {
  try {
    const eventId = Number(req.params.id);
    const { studentIds = [], autoByCriteria = false } = req.body;

    const [evRows] = await pool.query('SELECT * FROM events WHERE id = ?', [eventId]);
    if (!evRows.length) {
      return res.status(404).json({ success: false, message: 'Event not found.' });
    }
    const event = evRows[0];

    let targetIds = Array.isArray(studentIds) ? studentIds.map(Number).filter(Boolean) : [];

    if (autoByCriteria) {
      const [allStudents] = await pool.query('SELECT id, department, cgpa FROM students');
      targetIds = allStudents
        .filter((s) => studentMatchesEventCriteria(s, event))
        .map((s) => s.id);
    }

    if (!targetIds.length) {
      return res.status(400).json({ success: false, message: 'No matching students selected to assign.' });
    }

    for (const sid of targetIds) {
      await pool.query(
        `INSERT INTO event_registrations (event_id, student_id, is_eligible, registration_status)
         VALUES (?, ?, 1, 'ASSIGNED')
         ON DUPLICATE KEY UPDATE is_eligible = 1`,
        [eventId, sid]
      );
    }

    await logAudit({
      actorUserId: req.user.id,
      action: 'EVENT_ELIGIBLE_ASSIGNED',
      entityType: 'event',
      entityId: eventId,
      status: 'SUCCESS',
      details: { count: targetIds.length, autoByCriteria },
      ipAddress: req.ip,
    });

    res.json({
      success: true,
      message: `${targetIds.length} eligible student(s) assigned to event.`,
    });
  } catch (err) {
    next(err);
  }
};

exports.registerForEvent = async (req, res, next) => {
  try {
    const eventId = Number(req.params.id);
    if (req.user.role !== 'student' || !req.user.student_id) {
      return res.status(403).json({ success: false, message: 'Only students can register for events.' });
    }

    const [evRows] = await pool.query('SELECT * FROM events WHERE id = ?', [eventId]);
    if (!evRows.length) {
      return res.status(404).json({ success: false, message: 'Event not found.' });
    }
    const event = evRows[0];

    if (['CLOSED', 'CANCELLED'].includes(event.status)) {
      return res.status(400).json({ success: false, message: `Registration closed (event is ${event.status}).` });
    }

    const [existingReg] = await pool.query(
      'SELECT * FROM event_registrations WHERE event_id = ? AND student_id = ?',
      [eventId, req.user.student_id]
    );

    const eligibleByCriteria = studentMatchesEventCriteria(req.user, event);
    const isEligible = existingReg.length ? existingReg[0].is_eligible === 1 || eligibleByCriteria : eligibleByCriteria;

    if (!isEligible) {
      return res.status(403).json({
        success: false,
        message: `You do not meet the eligibility criteria (Departments: ${event.eligible_departments}, Min CGPA: ${event.min_cgpa}).`,
      });
    }

    await pool.query(
      `INSERT INTO event_registrations (event_id, student_id, is_eligible, registration_status)
       VALUES (?, ?, 1, 'REGISTERED')
       ON DUPLICATE KEY UPDATE registration_status = 'REGISTERED', is_eligible = 1`,
      [eventId, req.user.student_id]
    );

    await logAudit({
      actorUserId: req.user.id,
      action: 'EVENT_STUDENT_REGISTERED',
      entityType: 'event',
      entityId: eventId,
      status: 'SUCCESS',
      ipAddress: req.ip,
    });

    res.json({ success: true, message: 'Successfully registered for event.' });
  } catch (err) {
    next(err);
  }
};
