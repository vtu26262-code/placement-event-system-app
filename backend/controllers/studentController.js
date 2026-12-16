const bcrypt = require('bcryptjs');
const { parse } = require('csv-parse/sync');
const { pool } = require('../config/db');
const { logAudit } = require('../utils/auditLogger');
const { parseDescriptor } = require('../utils/faceBiometric');

function checkEligibilityForStudent(student, eligibleDepartments, minCgpa) {
  const cgpaOk = Number(student.cgpa) >= Number(minCgpa || 0);
  if (!eligibleDepartments || eligibleDepartments.trim().toUpperCase() === 'ALL') {
    return cgpaOk;
  }
  const allowed = eligibleDepartments
    .split(',')
    .map((d) => d.trim().toUpperCase())
    .filter(Boolean);
  return cgpaOk && allowed.includes(String(student.department || '').trim().toUpperCase());
}

exports.getAllStudents = async (req, res, next) => {
  try {
    const { search = '', department = '', minCgpa = '' } = req.query;
    const params = [];
    let sql = `
      SELECT s.id, s.user_id, u.name, u.email, u.is_active,
             s.roll_number, s.department, s.year_of_study, s.cgpa, s.skills, s.phone, s.graduation_year,
             IF(s.face_descriptor IS NOT NULL, 1, 0) AS face_enrolled, s.face_enrolled_at,
             s.created_at
      FROM students s
      INNER JOIN users u ON u.id = s.user_id
      WHERE 1=1
    `;

    if (search.trim()) {
      const like = `%${search.trim()}%`;
      sql += ` AND (u.name LIKE ? OR u.email LIKE ? OR s.roll_number LIKE ? OR s.skills LIKE ?)`;
      params.push(like, like, like, like);
    }
    if (department.trim() && department.trim().toUpperCase() !== 'ALL') {
      sql += ` AND UPPER(s.department) = ?`;
      params.push(department.trim().toUpperCase());
    }
    if (minCgpa !== '' && !Number.isNaN(Number(minCgpa))) {
      sql += ` AND s.cgpa >= ?`;
      params.push(Number(minCgpa));
    }

    sql += ` ORDER BY s.created_at DESC, u.name ASC`;
    const [rows] = await pool.query(sql, params);
    res.json({ success: true, students: rows });
  } catch (err) {
    next(err);
  }
};

exports.createStudent = async (req, res, next) => {
  const connection = await pool.getConnection();
  try {
    const {
      name,
      email,
      password = 'Password@123',
      roll_number,
      department,
      year_of_study = 4,
      cgpa = 0,
      skills = '',
      phone = '',
      graduation_year = 2027,
    } = req.body;

    if (!name || !email || !roll_number || !department) {
      return res.status(400).json({
        success: false,
        message: 'Name, email, roll number, and department are required.',
      });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const normalizedRoll = String(roll_number).trim().toUpperCase();
    const parsedCgpa = Number(cgpa);
    if (Number.isNaN(parsedCgpa) || parsedCgpa < 0 || parsedCgpa > 10) {
      return res.status(400).json({ success: false, message: 'CGPA must be between 0 and 10.' });
    }

    const [dupUser] = await connection.query('SELECT id FROM users WHERE email = ?', [normalizedEmail]);
    if (dupUser.length) {
      return res.status(409).json({ success: false, message: 'Email already exists.' });
    }

    const [dupRoll] = await connection.query('SELECT id FROM students WHERE roll_number = ?', [normalizedRoll]);
    if (dupRoll.length) {
      return res.status(409).json({ success: false, message: 'Roll number already exists.' });
    }

    const hash = await bcrypt.hash(String(password), 10);

    await connection.beginTransaction();
    const [userRes] = await connection.query(
      'INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)',
      [String(name).trim(), normalizedEmail, hash, 'student']
    );
    const userId = userRes.insertId;

    const [stuRes] = await connection.query(
      `INSERT INTO students (user_id, roll_number, department, year_of_study, cgpa, skills, phone, graduation_year)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        userId,
        normalizedRoll,
        String(department).trim().toUpperCase(),
        Number(year_of_study) || 4,
        parsedCgpa,
        String(skills || '').trim(),
        String(phone || '').trim(),
        Number(graduation_year) || 2027,
      ]
    );
    await connection.commit();

    await logAudit({
      actorUserId: req.user.id,
      action: 'STUDENT_CREATED',
      entityType: 'student',
      entityId: stuRes.insertId,
      status: 'SUCCESS',
      details: { roll_number: normalizedRoll, email: normalizedEmail },
      ipAddress: req.ip,
    });

    const [created] = await pool.query(
      `SELECT s.*, u.name, u.email, u.is_active
       FROM students s INNER JOIN users u ON u.id = s.user_id WHERE s.id = ?`,
      [stuRes.insertId]
    );

    res.status(201).json({ success: true, message: 'Student added.', student: created[0] });
  } catch (err) {
    await connection.rollback().catch(() => {});
    next(err);
  } finally {
    connection.release();
  }
};

exports.updateStudent = async (req, res, next) => {
  const connection = await pool.getConnection();
  try {
    const studentId = Number(req.params.id);
    const [existingRows] = await connection.query(
      'SELECT s.*, u.email FROM students s INNER JOIN users u ON u.id = s.user_id WHERE s.id = ?',
      [studentId]
    );
    if (!existingRows.length) {
      return res.status(404).json({ success: false, message: 'Student not found.' });
    }
    const current = existingRows[0];

    const {
      name,
      email,
      roll_number,
      department,
      year_of_study,
      cgpa,
      skills,
      phone,
      graduation_year,
      is_active,
    } = req.body;

    if (cgpa !== undefined) {
      const numCgpa = Number(cgpa);
      if (Number.isNaN(numCgpa) || numCgpa < 0 || numCgpa > 10) {
        return res.status(400).json({ success: false, message: 'CGPA must be between 0 and 10.' });
      }
    }

    await connection.beginTransaction();
    await connection.query(
      `UPDATE users SET name = COALESCE(?, name), email = COALESCE(?, email), is_active = COALESCE(?, is_active) WHERE id = ?`,
      [
        name !== undefined ? String(name).trim() : null,
        email !== undefined ? String(email).trim().toLowerCase() : null,
        is_active !== undefined ? (is_active ? 1 : 0) : null,
        current.user_id,
      ]
    );

    await connection.query(
      `UPDATE students
       SET roll_number = COALESCE(?, roll_number),
           department = COALESCE(?, department),
           year_of_study = COALESCE(?, year_of_study),
           cgpa = COALESCE(?, cgpa),
           skills = COALESCE(?, skills),
           phone = COALESCE(?, phone),
           graduation_year = COALESCE(?, graduation_year)
       WHERE id = ?`,
      [
        roll_number !== undefined ? String(roll_number).trim().toUpperCase() : null,
        department !== undefined ? String(department).trim().toUpperCase() : null,
        year_of_study !== undefined ? Number(year_of_study) : null,
        cgpa !== undefined ? Number(cgpa) : null,
        skills !== undefined ? String(skills).trim() : null,
        phone !== undefined ? String(phone).trim() : null,
        graduation_year !== undefined ? Number(graduation_year) : null,
        studentId,
      ]
    );
    await connection.commit();

    await logAudit({
      actorUserId: req.user.id,
      action: 'STUDENT_UPDATED',
      entityType: 'student',
      entityId: studentId,
      status: 'SUCCESS',
      ipAddress: req.ip,
    });

    const [updated] = await pool.query(
      `SELECT s.*, u.name, u.email, u.is_active
       FROM students s INNER JOIN users u ON u.id = s.user_id WHERE s.id = ?`,
      [studentId]
    );
    res.json({ success: true, message: 'Student updated.', student: updated[0] });
  } catch (err) {
    await connection.rollback().catch(() => {});
    next(err);
  } finally {
    connection.release();
  }
};

exports.deleteStudent = async (req, res, next) => {
  try {
    const studentId = Number(req.params.id);
    const [rows] = await pool.query('SELECT user_id, roll_number FROM students WHERE id = ?', [studentId]);
    if (!rows.length) {
      return res.status(404).json({ success: false, message: 'Student not found.' });
    }

    await pool.query('DELETE FROM users WHERE id = ?', [rows[0].user_id]);

    await logAudit({
      actorUserId: req.user.id,
      action: 'STUDENT_DELETED',
      entityType: 'student',
      entityId: studentId,
      status: 'SUCCESS',
      details: { roll_number: rows[0].roll_number },
      ipAddress: req.ip,
    });

    res.json({ success: true, message: 'Student deleted successfully.' });
  } catch (err) {
    next(err);
  }
};

exports.uploadStudentsCsv = async (req, res, next) => {
  try {
    if (!req.file || !req.file.buffer) {
      return res.status(400).json({ success: false, message: 'Please upload a valid CSV file.' });
    }

    const csvText = req.file.buffer.toString('utf8');
    const records = parse(csvText, {
      columns: true,
      skip_empty_lines: true,
      trim: true,
    });

    if (!records.length) {
      return res.status(400).json({ success: false, message: 'CSV file contains no rows.' });
    }

    const defaultPasswordHash = await bcrypt.hash('Password@123', 10);
    let inserted = 0;
    let skipped = 0;
    const errors = [];

    for (let idx = 0; idx < records.length; idx++) {
      const row = records[idx];
      const name = row.name || row.Name;
      const email = (row.email || row.Email || '').toLowerCase();
      const rollNumber = (row.roll_number || row.RollNumber || row.roll || '').toUpperCase();
      const department = (row.department || row.Department || 'CSE').toUpperCase();
      const cgpa = Number(row.cgpa || row.CGPA || 0);
      const yearOfStudy = Number(row.year_of_study || row.year || 4);
      const skills = row.skills || row.Skills || '';
      const phone = row.phone || row.Phone || '';
      const graduationYear = Number(row.graduation_year || 2027);

      if (!name || !email || !rollNumber) {
        skipped++;
        errors.push(`Row ${idx + 2}: missing name, email, or roll_number`);
        continue;
      }

      const connection = await pool.getConnection();
      try {
        const [dup] = await connection.query(
          `SELECT u.id FROM users u LEFT JOIN students s ON s.user_id = u.id
           WHERE u.email = ? OR s.roll_number = ? LIMIT 1`,
          [email, rollNumber]
        );
        if (dup.length) {
          skipped++;
          errors.push(`Row ${idx + 2}: duplicate email (${email}) or roll (${rollNumber})`);
          connection.release();
          continue;
        }

        await connection.beginTransaction();
        const [uRes] = await connection.query(
          'INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)',
          [name, email, defaultPasswordHash, 'student']
        );
        await connection.query(
          `INSERT INTO students (user_id, roll_number, department, year_of_study, cgpa, skills, phone, graduation_year)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [uRes.insertId, rollNumber, department, yearOfStudy, cgpa, skills, phone, graduationYear]
        );
        await connection.commit();
        inserted++;
      } catch (rowErr) {
        await connection.rollback().catch(() => {});
        skipped++;
        errors.push(`Row ${idx + 2}: ${rowErr.message}`);
      } finally {
        connection.release();
      }
    }

    await logAudit({
      actorUserId: req.user.id,
      action: 'STUDENTS_CSV_IMPORT',
      entityType: 'student',
      status: 'SUCCESS',
      details: { total: records.length, inserted, skipped },
      ipAddress: req.ip,
    });

    res.json({
      success: true,
      message: `CSV processed: ${inserted} imported, ${skipped} skipped.`,
      summary: { total: records.length, inserted, skipped, errors: errors.slice(0, 15) },
    });
  } catch (err) {
    next(err);
  }
};

exports.getStudentDashboard = async (req, res, next) => {
  try {
    if (req.user.role !== 'student' || !req.user.student_id) {
      return res.status(403).json({ success: false, message: 'Student profile required.' });
    }
    const studentId = req.user.student_id;

    const [studentRows] = await pool.query(
      `SELECT s.id, s.user_id, s.roll_number, s.department, s.year_of_study, s.cgpa, s.skills, s.phone,
              s.graduation_year, IF(s.face_descriptor IS NOT NULL, 1, 0) AS face_enrolled, s.face_enrolled_at,
              u.name, u.email
       FROM students s INNER JOIN users u ON u.id = s.user_id WHERE s.id = ?`,
      [studentId]
    );
    const student = studentRows[0];

    const [placements] = await pool.query(
      `SELECT p.*, pr.registration_status, pr.is_eligible AS assigned_eligible,
              a.status AS attendance_status, a.marked_at AS attendance_marked_at
       FROM placements p
       LEFT JOIN placement_registrations pr ON pr.placement_id = p.id AND pr.student_id = ?
       LEFT JOIN attendance a ON a.placement_id = p.id AND a.student_id = ?
       WHERE p.status IN ('UPCOMING', 'ACTIVE')
       ORDER BY p.placement_date ASC, p.start_time ASC`,
      [studentId, studentId]
    );

    const enrichedPlacements = placements.map((p) => ({
      ...p,
      is_eligible:
        p.assigned_eligible !== null
          ? Boolean(p.assigned_eligible)
          : checkEligibilityForStudent(student, p.eligible_departments, p.required_cgpa),
    }));

    const [events] = await pool.query(
      `SELECT e.*, er.registration_status, er.is_eligible AS assigned_eligible,
              a.status AS attendance_status, a.marked_at AS attendance_marked_at
       FROM events e
       LEFT JOIN event_registrations er ON er.event_id = e.id AND er.student_id = ?
       LEFT JOIN attendance a ON a.event_id = e.id AND a.student_id = ?
       WHERE e.status IN ('UPCOMING', 'ACTIVE')
       ORDER BY e.event_date ASC, e.start_time ASC`,
      [studentId, studentId]
    );

    const enrichedEvents = events.map((e) => ({
      ...e,
      is_eligible:
        e.assigned_eligible !== null
          ? Boolean(e.assigned_eligible)
          : checkEligibilityForStudent(student, e.eligible_departments, e.min_cgpa),
    }));

    const [attendanceHistory] = await pool.query(
      `SELECT a.*,
              e.title AS event_title, e.event_date, e.venue AS event_venue,
              p.company_name, p.job_role, p.placement_date, p.venue AS placement_venue
       FROM attendance a
       LEFT JOIN events e ON e.id = a.event_id
       LEFT JOIN placements p ON p.id = a.placement_id
       WHERE a.student_id = ?
       ORDER BY a.marked_at DESC`,
      [studentId]
    );

    const [notifications] = await pool.query(
      `SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 20`,
      [req.user.id]
    );

    const presentCount = attendanceHistory.filter((r) => r.status === 'PRESENT').length;
    const absentCount = attendanceHistory.filter((r) => r.status === 'ABSENT').length;
    const pendingCount = attendanceHistory.filter((r) => r.status === 'PENDING_REVIEW').length;
    const totalMarked = attendanceHistory.length;

    res.json({
      success: true,
      profile: student,
      stats: {
        upcomingPlacements: enrichedPlacements.length,
        upcomingEvents: enrichedEvents.length,
        presentCount,
        absentCount,
        pendingCount,
        attendancePercentage: totalMarked ? Math.round((presentCount / totalMarked) * 100) : 100,
      },
      upcomingPlacements: enrichedPlacements,
      upcomingEvents: enrichedEvents,
      registeredEvents: enrichedEvents.filter((e) => e.registration_status === 'REGISTERED'),
      registeredPlacements: enrichedPlacements.filter((p) =>
        ['REGISTERED', 'SHORTLISTED', 'SELECTED'].includes(p.registration_status)
      ),
      attendanceHistory,
      notifications,
    });
  } catch (err) {
    next(err);
  }
};

exports.enrollStudentFace = async (req, res, next) => {
  try {
    const isSelf = req.params.id === undefined;
    const targetStudentId = isSelf ? req.user.student_id : Number(req.params.id);

    if (!targetStudentId) {
      return res.status(400).json({ success: false, message: 'Valid student profile is required.' });
    }

    const descriptor = parseDescriptor(req.body?.descriptor);
    if (!descriptor) {
      return res.status(400).json({
        success: false,
        message: 'Valid 128-point face biometric descriptor is required.',
      });
    }

    const [rows] = await pool.query(
      'SELECT s.id, s.roll_number, u.name FROM students s INNER JOIN users u ON u.id = s.user_id WHERE s.id = ? LIMIT 1',
      [targetStudentId]
    );
    if (!rows.length) {
      return res.status(404).json({ success: false, message: 'Student not found.' });
    }

    await pool.query(
      'UPDATE students SET face_descriptor = ?, face_enrolled_at = NOW() WHERE id = ?',
      [JSON.stringify(descriptor), targetStudentId]
    );

    await logAudit({
      actorUserId: req.user.id,
      action: 'FACE_BIOMETRIC_ENROLLED',
      entityType: 'student',
      entityId: targetStudentId,
      status: 'SUCCESS',
      details: { roll_number: rows[0].roll_number, selfEnrolled: isSelf },
      ipAddress: req.ip,
    });

    res.json({
      success: true,
      message: `Face biometric enrolled successfully for ${rows[0].name} (${rows[0].roll_number}).`,
      face_enrolled: true,
      face_enrolled_at: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
};
