const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const jwt = require('jsonwebtoken');
const QRCode = require('qrcode');
const { pool } = require('../config/db');
const { isValidCoordinates, haversineDistanceMeters } = require('../utils/geo');
const { logAudit } = require('../utils/auditLogger');
const { notifyAbsentStudent } = require('../services/absentNotificationService');
const { parseDescriptor, compareFaceDescriptors } = require('../utils/faceBiometric');

function getQrSecret() {
  return process.env.QR_SECRET || process.env.JWT_SECRET || 'smart_campus_dev_qr_secret';
}

function getLanClientOrigins() {
  const hasCert = fs.existsSync(path.resolve(__dirname, '../../frontend/.cert/cert.pem'));
  const protocol = hasCert ? 'https' : 'http';
  const port = hasCert ? 5174 : 5173;
  const origins = [];
  const nets = os.networkInterfaces();
  for (const list of Object.values(nets)) {
    for (const iface of list || []) {
      if (iface.family === 'IPv4' && !iface.internal) {
        origins.push(`${protocol}://${iface.address}:${port}`);
      }
    }
  }
  return origins;
}

function extractRawToken(input) {
  const raw = String(input || '').trim();
  if (!raw) return '';
  if (raw.startsWith('http://') || raw.startsWith('https://')) {
    try {
      const parsed = new URL(raw);
      const tokenParam = parsed.searchParams.get('token');
      if (tokenParam) return tokenParam.trim();
    } catch {
      // Fallback to raw token
    }
  }
  return raw;
}

async function resolveActiveQrSession(rawToken) {
  const token = extractRawToken(rawToken);
  if (!token) {
    const err = new Error('QR token is required.');
    err.status = 400;
    err.reason = 'MISSING_TOKEN';
    throw err;
  }

  let decoded;
  try {
    decoded = jwt.verify(token, getQrSecret());
  } catch (jwtErr) {
    const err = new Error(
      jwtErr.name === 'TokenExpiredError'
        ? 'This QR code has expired. Please ask the coordinator for a fresh QR code.'
        : 'Invalid or tampered QR code.'
    );
    err.status = 400;
    err.reason = jwtErr.name === 'TokenExpiredError' ? 'QR_EXPIRED' : 'QR_INVALID_SIGNATURE';
    throw err;
  }

  const [qrRows] = await pool.query('SELECT * FROM qr_tokens WHERE token_id = ? LIMIT 1', [decoded.jti]);
  if (!qrRows.length) {
    const err = new Error('QR token record not found.');
    err.status = 400;
    err.reason = 'QR_NOT_FOUND';
    throw err;
  }

  const qrRecord = qrRows[0];
  if (qrRecord.is_revoked) {
    const err = new Error('This QR code has been revoked.');
    err.status = 400;
    err.reason = 'QR_REVOKED';
    throw err;
  }
  if (new Date(qrRecord.expires_at).getTime() < Date.now()) {
    const err = new Error('This QR code has expired.');
    err.status = 400;
    err.reason = 'QR_EXPIRED';
    throw err;
  }

  const targetType = qrRecord.target_type;
  const targetId = targetType === 'event' ? qrRecord.event_id : qrRecord.placement_id;
  const targetTable = targetType === 'event' ? 'events' : 'placements';
  const [targetRows] = await pool.query(`SELECT * FROM ${targetTable} WHERE id = ? LIMIT 1`, [targetId]);
  if (!targetRows.length) {
    const err = new Error('Associated event/placement no longer exists.');
    err.status = 404;
    err.reason = 'TARGET_NOT_FOUND';
    throw err;
  }

  const target = targetRows[0];
  if (target.status !== 'ACTIVE') {
    const err = new Error(`Attendance window is not active (current status: ${target.status}).`);
    err.status = 400;
    err.reason = 'SESSION_NOT_ACTIVE';
    err.targetType = targetType;
    err.targetId = targetId;
    throw err;
  }

  return { token, qrRecord, targetType, targetId, target };
}

async function findStudentByIdentifier(identifier) {
  const clean = String(identifier || '').trim();
  if (!clean) return null;

  const numericId = /^\d+$/.test(clean) ? Number(clean) : -1;
  const [rows] = await pool.query(
    `SELECT s.*, u.id AS user_id, u.name, u.email, u.is_active
     FROM students s
     INNER JOIN users u ON u.id = s.user_id
     WHERE s.id = ?
        OR UPPER(s.roll_number) = UPPER(?)
        OR LOWER(u.email) = LOWER(?)
     LIMIT 1`,
    [numericId, clean, clean]
  );
  return rows[0] || null;
}

async function getStudentSessionStatus(student, target, targetType) {
  const regTable = targetType === 'event' ? 'event_registrations' : 'placement_registrations';
  const regCol = targetType === 'event' ? 'event_id' : 'placement_id';
  const [regRows] = await pool.query(
    `SELECT * FROM ${regTable} WHERE ${regCol} = ? AND student_id = ? LIMIT 1`,
    [target.id, student.id]
  );
  const eligibleByProfile = isStudentEligibleByCriteria(student, target, targetType);
  const isEligible = regRows.length
    ? regRows[0].is_eligible === 1 && regRows[0].registration_status !== 'CANCELLED'
    : eligibleByProfile;

  const [existingAtt] = await pool.query(
    `SELECT id, status, marked_at, distance_meters, remarks FROM attendance WHERE student_id = ? AND ${regCol} = ? LIMIT 1`,
    [student.id, target.id]
  );

  return {
    regTable,
    regCol,
    regRow: regRows[0] || null,
    isEligible,
    existingAttendance: existingAtt[0] || null,
  };
}

async function evaluateFaceCheck({ student, faceDescriptor, targetType, targetId, ipAddress }) {
  const live = parseDescriptor(faceDescriptor);
  if (!live) {
    const err = new Error('Face biometric capture is required to mark Present. Please scan your face using the camera.');
    err.status = 400;
    err.reason = 'MISSING_FACE_BIOMETRIC';
    throw err;
  }

  if (student.face_descriptor) {
    const cmp = compareFaceDescriptors(student.face_descriptor, live);
    if (!cmp.matched) {
      await logAudit({
        actorUserId: student.user_id,
        action: 'ATTENDANCE_FACE_MISMATCH',
        entityType: targetType,
        entityId: targetId,
        status: 'REJECTED',
        details: { studentId: student.id, distance: cmp.distance, similarityPercent: cmp.similarityPercent },
        ipAddress,
      });
      const err = new Error(
        `Face biometric mismatch (${cmp.similarityPercent}% similarity). Your face did not match the enrolled profile for ${student.name}.`
      );
      err.status = 403;
      err.reason = 'FACE_MISMATCH';
      throw err;
    }
    return { faceVerified: 1, faceDistance: cmp.distance, similarityPercent: cmp.similarityPercent, enrolled: true };
  }

  return { faceVerified: 0, faceDistance: null, similarityPercent: null, enrolled: false };
}

function isStudentEligibleByCriteria(student, target, targetType) {
  const requiredCgpa = targetType === 'placement' ? target.required_cgpa : target.min_cgpa;
  const cgpaOk = Number(student.cgpa) >= Number(requiredCgpa || 0);
  if (!target.eligible_departments || target.eligible_departments.trim().toUpperCase() === 'ALL') {
    return cgpaOk;
  }
  const allowed = target.eligible_departments
    .split(',')
    .map((d) => d.trim().toUpperCase())
    .filter(Boolean);
  return cgpaOk && allowed.includes(String(student.department || '').trim().toUpperCase());
}

exports.getQrNetworkInfo = async (req, res) => {
  res.json({
    success: true,
    lanOrigins: getLanClientOrigins(),
  });
};

exports.generateQrToken = async (req, res, next) => {
  try {
    const { targetType, targetId, expiresInMinutes = 15, clientOrigin, latitude, longitude } = req.body;

    if (!['event', 'placement'].includes(targetType) || !targetId) {
      return res.status(400).json({
        success: false,
        message: 'Valid targetType ("event" or "placement") and targetId are required.',
      });
    }

    const ttlMinutes = Math.min(Math.max(Number(expiresInMinutes) || 15, 1), 240);
    const table = targetType === 'event' ? 'events' : 'placements';
    const [targetRows] = await pool.query(`SELECT * FROM ${table} WHERE id = ?`, [Number(targetId)]);

    if (!targetRows.length) {
      return res.status(404).json({ success: false, message: `${targetType} not found.` });
    }
    const target = targetRows[0];

    if (target.status !== 'ACTIVE') {
      return res.status(400).json({
        success: false,
        message: `Cannot generate QR code for a ${target.status} ${targetType}. Edit and set its status to ACTIVE first.`,
      });
    }

    // Update target coordinates to the coordinator's present GPS location when supplied
    if (isValidCoordinates(latitude, longitude)) {
      const nextLat = Number(Number(latitude).toFixed(7));
      const nextLng = Number(Number(longitude).toFixed(7));
      await pool.query(`UPDATE ${table} SET latitude = ?, longitude = ? WHERE id = ?`, [
        nextLat,
        nextLng,
        Number(targetId),
      ]);
      target.latitude = nextLat;
      target.longitude = nextLng;
    }

    // Revoke previous active QR tokens for this target so only fresh codes are valid
    const targetCol = targetType === 'event' ? 'event_id' : 'placement_id';
    await pool.query(
      `UPDATE qr_tokens SET is_revoked = 1 WHERE target_type = ? AND ${targetCol} = ? AND is_revoked = 0`,
      [targetType, Number(targetId)]
    );

    const tokenId = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + ttlMinutes * 60 * 1000);
    const signedToken = jwt.sign(
      {
        jti: tokenId,
        targetType,
        targetId: Number(targetId),
      },
      getQrSecret(),
      { expiresIn: `${ttlMinutes}m` }
    );

    await pool.query(
      `INSERT INTO qr_tokens (token_id, target_type, event_id, placement_id, signed_token, expires_at, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        tokenId,
        targetType,
        targetType === 'event' ? Number(targetId) : null,
        targetType === 'placement' ? Number(targetId) : null,
        signedToken,
        expiresAt,
        req.user.id,
      ]
    );

    const lanOrigins = getLanClientOrigins();
    const safeClientOrigin =
      typeof clientOrigin === 'string' && /^https?:\/\/[^/\s]+$/i.test(clientOrigin.trim())
        ? clientOrigin.trim()
        : null;
    const baseOrigin = (safeClientOrigin || process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/+$/, '');
    const checkInUrl = `${baseOrigin}/qr-checkin?token=${encodeURIComponent(signedToken)}`;

    // Encode full check-in URL so Google Lens and phone camera apps open the check-in page directly
    const qrDataUrl = await QRCode.toDataURL(checkInUrl, {
      width: 320,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
    });

    await logAudit({
      actorUserId: req.user.id,
      action: 'QR_TOKEN_GENERATED',
      entityType: targetType,
      entityId: Number(targetId),
      status: 'SUCCESS',
      details: { tokenId, expiresInMinutes: ttlMinutes, baseOrigin },
      ipAddress: req.ip,
    });

    res.status(201).json({
      success: true,
      message: `Signed QR code generated (valid for ${ttlMinutes} minutes).`,
      qr: {
        tokenId,
        signedToken,
        checkInUrl,
        lanOrigins,
        qrDataUrl,
        expiresAt: expiresAt.toISOString(),
        targetType,
        targetId: Number(targetId),
        targetTitle: targetType === 'event' ? target.title : `${target.company_name} - ${target.job_role}`,
        venue: target.venue,
        latitude: Number(target.latitude),
        longitude: Number(target.longitude),
        radiusMeters: Number(target.radius_meters),
      },
    });
  } catch (err) {
    next(err);
  }
};

exports.verifyQrToken = async (req, res, next) => {
  try {
    const { qrRecord, targetType, targetId, target } = await resolveActiveQrSession(req.query.token);
    res.json({
      success: true,
      session: {
        targetType,
        targetId,
        targetTitle: targetType === 'event' ? target.title : `${target.company_name} - ${target.job_role}`,
        venue: target.venue,
        latitude: Number(target.latitude),
        longitude: Number(target.longitude),
        radiusMeters: Number(target.radius_meters),
        date: targetType === 'event' ? target.event_date : target.placement_date,
        startTime: target.start_time,
        endTime: target.end_time,
        expiresAt: qrRecord.expires_at,
      },
    });
  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({ success: false, message: err.message, reason: err.reason });
    }
    next(err);
  }
};

exports.lookupStudentForQr = async (req, res, next) => {
  try {
    const { token, studentId } = req.query;
    const { targetType, target } = await resolveActiveQrSession(token);

    if (!studentId || !String(studentId).trim()) {
      return res.status(400).json({ success: false, message: 'Please enter a Student ID or Roll Number.' });
    }

    const student = await findStudentByIdentifier(studentId);
    if (!student) {
      return res.status(404).json({
        success: false,
        message: `No student found matching "${String(studentId).trim()}".`,
      });
    }

    const { regRow, isEligible, existingAttendance } = await getStudentSessionStatus(student, target, targetType);

    res.json({
      success: true,
      student: {
        id: student.id,
        userId: student.user_id,
        roll_number: student.roll_number,
        name: student.name,
        email: student.email,
        phone: student.phone || '',
        department: student.department,
        year_of_study: student.year_of_study,
        cgpa: Number(student.cgpa),
        skills: student.skills || '',
        isEligible,
        faceEnrolled: Boolean(student.face_descriptor),
        faceEnrolledAt: student.face_enrolled_at || null,
        registrationStatus: regRow?.registration_status || (isEligible ? 'ELIGIBLE' : 'NOT_ELIGIBLE'),
        existingAttendance,
      },
    });
  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({ success: false, message: err.message, reason: err.reason });
    }
    next(err);
  }
};

exports.submitQrCheckin = async (req, res, next) => {
  try {
    const { token, studentId, action = 'PRESENT', latitude, longitude, phone, remarks = '', faceDescriptor } = req.body;
    const normalizedAction = String(action).trim().toUpperCase();

    if (!['PRESENT', 'ABSENT'].includes(normalizedAction)) {
      return res.status(400).json({ success: false, message: 'Action must be PRESENT or ABSENT.' });
    }

    const { qrRecord, targetType, targetId, target } = await resolveActiveQrSession(token);

    if (!studentId || !String(studentId).trim()) {
      return res.status(400).json({ success: false, message: 'Please enter a Student ID or Roll Number.' });
    }

    const student = await findStudentByIdentifier(studentId);
    if (!student) {
      return res.status(404).json({
        success: false,
        message: `No student found matching "${String(studentId).trim()}".`,
      });
    }

    // Allow saving phone number if student filled it in during check-in
    if (phone && String(phone).trim() && String(phone).trim() !== String(student.phone || '').trim()) {
      await pool.query('UPDATE students SET phone = ? WHERE id = ?', [String(phone).trim(), student.id]);
      student.phone = String(phone).trim();
    }

    const { regTable, regCol, regRow, isEligible, existingAttendance } = await getStudentSessionStatus(
      student,
      target,
      targetType
    );

    if (!isEligible) {
      await logAudit({
        actorUserId: student.user_id,
        action: 'ATTENDANCE_SCAN_REJECTED',
        entityType: targetType,
        entityId: targetId,
        status: 'REJECTED',
        details: { reason: 'STUDENT_INELIGIBLE', studentId: student.id },
        ipAddress: req.ip,
      });
      return res.status(403).json({
        success: false,
        message: `${student.name} (${student.roll_number}) is not eligible for this ${targetType}.`,
      });
    }

    if (existingAttendance) {
      return res.status(409).json({
        success: false,
        message: `Attendance already recorded for ${student.name} as ${existingAttendance.status}.`,
        existingAttendance,
      });
    }

    if (!regRow) {
      await pool.query(
        `INSERT INTO ${regTable} (${regCol}, student_id, is_eligible, registration_status)
         VALUES (?, ?, 1, 'REGISTERED')`,
        [targetId, student.id]
      );
    }

    const targetTitle = targetType === 'event' ? target.title : `${target.company_name} - ${target.job_role}`;
    const hasCoords = isValidCoordinates(latitude, longitude);
    const distanceMeters = hasCoords
      ? haversineDistanceMeters(
          Number(latitude),
          Number(longitude),
          Number(target.latitude),
          Number(target.longitude)
        )
      : null;
    const allowedRadius = Number(target.radius_meters || 150);

    if (normalizedAction === 'PRESENT') {
      if (!hasCoords) {
        return res.status(400).json({
          success: false,
          message: 'Location permission is required to mark PRESENT. Allow GPS access and try again.',
        });
      }

      if (distanceMeters <= allowedRadius) {
        const faceCheck = await evaluateFaceCheck({
          student,
          faceDescriptor,
          targetType,
          targetId,
          ipAddress: req.ip,
        });

        const [attResult] = await pool.query(
          `INSERT INTO attendance
           (student_id, target_type, event_id, placement_id, status, marked_by, qr_token_id,
            student_latitude, student_longitude, distance_meters, face_verified, face_distance, remarks)
           VALUES (?, ?, ?, ?, 'PRESENT', 'QR_GPS', ?, ?, ?, ?, ?, ?, ?)`,
          [
            student.id,
            targetType,
            targetType === 'event' ? targetId : null,
            targetType === 'placement' ? targetId : null,
            qrRecord.id,
            Number(latitude),
            Number(longitude),
            distanceMeters,
            faceCheck.faceVerified,
            faceCheck.faceDistance,
            remarks ||
              `Verified via QR, GPS (${distanceMeters}m) & ${
                faceCheck.faceVerified ? `Face Biometric (${faceCheck.similarityPercent}% match)` : 'Live Face Capture'
              }`,
          ]
        );

        await logAudit({
          actorUserId: student.user_id,
          action: 'ATTENDANCE_MARKED_PRESENT',
          entityType: targetType,
          entityId: targetId,
          status: 'SUCCESS',
          details: {
            attendanceId: attResult.insertId,
            studentId: student.id,
            distanceMeters,
            allowedRadius,
            faceVerified: Boolean(faceCheck.faceVerified),
            faceDistance: faceCheck.faceDistance,
          },
          ipAddress: req.ip,
        });

        return res.status(201).json({
          success: true,
          status: 'PRESENT',
          outOfRange: false,
          message: `${student.name} (${student.roll_number}) marked PRESENT (${distanceMeters}m from ${target.venue} • ${
            faceCheck.faceVerified
              ? `Face verified ${faceCheck.similarityPercent}%`
              : 'Live face captured'
          }).`,
          attendance: {
            id: attResult.insertId,
            status: 'PRESENT',
            targetType,
            targetId,
            targetTitle,
            distanceMeters,
            allowedRadius,
            faceVerified: Boolean(faceCheck.faceVerified),
            faceSimilarityPercent: faceCheck.similarityPercent,
            markedAt: new Date().toISOString(),
          },
        });
      }

      // Outside allowed location -> mark ABSENT and notify student
      const outRemark =
        remarks ||
        `Marked ABSENT: outside ${target.venue} radius (${distanceMeters}m > ${allowedRadius}m)`;
      const [attResult] = await pool.query(
        `INSERT INTO attendance
         (student_id, target_type, event_id, placement_id, status, marked_by, qr_token_id,
          student_latitude, student_longitude, distance_meters, remarks)
         VALUES (?, ?, ?, ?, 'ABSENT', 'QR_GPS', ?, ?, ?, ?, ?)`,
        [
          student.id,
          targetType,
          targetType === 'event' ? targetId : null,
          targetType === 'placement' ? targetId : null,
          qrRecord.id,
          Number(latitude),
          Number(longitude),
          distanceMeters,
          outRemark,
        ]
      );

      const notificationResult = await notifyAbsentStudent({
        student: { ...student, student_id: student.id },
        targetType,
        session: target,
        assignedStatus: 'ABSENT',
        referenceKey: `absent_${targetType}_${targetId}_student_${student.id}`,
        forceResend: true,
      });

      await logAudit({
        actorUserId: student.user_id,
        action: 'ATTENDANCE_GPS_OUT_OF_RANGE_MARKED_ABSENT',
        entityType: targetType,
        entityId: targetId,
        status: 'REJECTED',
        details: {
          attendanceId: attResult.insertId,
          studentId: student.id,
          distanceMeters,
          allowedRadius,
        },
        ipAddress: req.ip,
      });

      return res.status(201).json({
        success: true,
        status: 'ABSENT',
        outOfRange: true,
        message: `You are not in the mentioned location (${target.venue}). You are ${distanceMeters}m away (allowed: ${allowedRadius}m), so you cannot mark Present. Attendance marked ABSENT.`,
        attendance: {
          id: attResult.insertId,
          status: 'ABSENT',
          targetType,
          targetId,
          targetTitle,
          distanceMeters,
          allowedRadius,
          markedAt: new Date().toISOString(),
        },
        notificationResult,
      });
    }

    // Explicit ABSENT action
    const [attResult] = await pool.query(
      `INSERT INTO attendance
       (student_id, target_type, event_id, placement_id, status, marked_by, qr_token_id,
        student_latitude, student_longitude, distance_meters, remarks)
       VALUES (?, ?, ?, ?, 'ABSENT', 'QR_GPS', ?, ?, ?, ?, ?)`,
      [
        student.id,
        targetType,
        targetType === 'event' ? targetId : null,
        targetType === 'placement' ? targetId : null,
        qrRecord.id,
        hasCoords ? Number(latitude) : null,
        hasCoords ? Number(longitude) : null,
        distanceMeters,
        remarks || 'Marked ABSENT via QR check-in',
      ]
    );

    const notificationResult = await notifyAbsentStudent({
      student: { ...student, student_id: student.id },
      targetType,
      session: target,
      assignedStatus: 'ABSENT',
      referenceKey: `absent_${targetType}_${targetId}_student_${student.id}`,
      forceResend: true,
    });

    await logAudit({
      actorUserId: student.user_id,
      action: 'ATTENDANCE_MARKED_ABSENT_QR',
      entityType: targetType,
      entityId: targetId,
      status: 'SUCCESS',
      details: { attendanceId: attResult.insertId, studentId: student.id },
      ipAddress: req.ip,
    });

    return res.status(201).json({
      success: true,
      status: 'ABSENT',
      outOfRange: false,
      message: `${student.name} (${student.roll_number}) marked ABSENT.`,
      attendance: {
        id: attResult.insertId,
        status: 'ABSENT',
        targetType,
        targetId,
        targetTitle,
        distanceMeters,
        allowedRadius,
        markedAt: new Date().toISOString(),
      },
      notificationResult,
    });
  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({ success: false, message: err.message, reason: err.reason });
    }
    next(err);
  }
};

exports.markAttendanceWithQr = async (req, res, next) => {
  try {
    if (req.user.role !== 'student' || !req.user.student_id) {
      return res.status(403).json({
        success: false,
        message: 'Only logged-in students can scan QR attendance.',
      });
    }

    const { token, latitude, longitude, faceDescriptor } = req.body;
    const studentId = req.user.student_id;

    if (!token || typeof token !== 'string') {
      return res.status(400).json({ success: false, message: 'QR token is required.' });
    }

    if (!isValidCoordinates(latitude, longitude)) {
      await logAudit({
        actorUserId: req.user.id,
        action: 'ATTENDANCE_SCAN_REJECTED',
        entityType: 'attendance',
        status: 'REJECTED',
        details: { reason: 'INVALID_GPS_COORDINATES' },
        ipAddress: req.ip,
      });
      return res.status(400).json({
        success: false,
        message: 'Valid GPS coordinates are required. Please allow location permission in your browser.',
      });
    }

    let decoded;
    try {
      decoded = jwt.verify(extractRawToken(token), getQrSecret());
    } catch (err) {
      await logAudit({
        actorUserId: req.user.id,
        action: 'ATTENDANCE_SCAN_REJECTED',
        entityType: 'attendance',
        status: 'REJECTED',
        details: { reason: err.name === 'TokenExpiredError' ? 'QR_EXPIRED' : 'QR_INVALID_SIGNATURE' },
        ipAddress: req.ip,
      });
      return res.status(400).json({
        success: false,
        message:
          err.name === 'TokenExpiredError'
            ? 'This QR code has expired. Please ask the coordinator for a fresh QR code.'
            : 'Invalid or tampered QR code.',
      });
    }

    const [qrRows] = await pool.query(
      'SELECT * FROM qr_tokens WHERE token_id = ? LIMIT 1',
      [decoded.jti]
    );
    if (!qrRows.length) {
      return res.status(400).json({ success: false, message: 'QR token record not found.' });
    }
    const qrRecord = qrRows[0];
    if (qrRecord.is_revoked) {
      return res.status(400).json({ success: false, message: 'This QR code has been revoked.' });
    }
    if (new Date(qrRecord.expires_at).getTime() < Date.now()) {
      return res.status(400).json({ success: false, message: 'This QR code has expired.' });
    }

    const targetType = qrRecord.target_type;
    const targetId = targetType === 'event' ? qrRecord.event_id : qrRecord.placement_id;
    const targetTable = targetType === 'event' ? 'events' : 'placements';

    const [targetRows] = await pool.query(`SELECT * FROM ${targetTable} WHERE id = ? LIMIT 1`, [targetId]);
    if (!targetRows.length) {
      return res.status(404).json({ success: false, message: 'Associated event/placement no longer exists.' });
    }
    const target = targetRows[0];

    if (target.status !== 'ACTIVE') {
      await logAudit({
        actorUserId: req.user.id,
        action: 'ATTENDANCE_SCAN_REJECTED',
        entityType: targetType,
        entityId: targetId,
        status: 'REJECTED',
        details: { reason: 'SESSION_NOT_ACTIVE', status: target.status },
        ipAddress: req.ip,
      });
      return res.status(400).json({
        success: false,
        message: `Attendance window is not active (current status: ${target.status}).`,
      });
    }

    // Verify eligibility
    const regTable = targetType === 'event' ? 'event_registrations' : 'placement_registrations';
    const regCol = targetType === 'event' ? 'event_id' : 'placement_id';
    const [regRows] = await pool.query(
      `SELECT * FROM ${regTable} WHERE ${regCol} = ? AND student_id = ? LIMIT 1`,
      [targetId, studentId]
    );

    const eligibleByProfile = isStudentEligibleByCriteria(req.user, target, targetType);
    const isEligible = regRows.length
      ? regRows[0].is_eligible === 1 && regRows[0].registration_status !== 'CANCELLED'
      : eligibleByProfile;

    if (!isEligible) {
      await logAudit({
        actorUserId: req.user.id,
        action: 'ATTENDANCE_SCAN_REJECTED',
        entityType: targetType,
        entityId: targetId,
        status: 'REJECTED',
        details: { reason: 'STUDENT_INELIGIBLE', studentId },
        ipAddress: req.ip,
      });
      return res.status(403).json({
        success: false,
        message: 'You are not eligible for this event/placement drive.',
      });
    }

    // Prevent duplicate attendance
    const [existingAtt] = await pool.query(
      `SELECT id, status FROM attendance WHERE student_id = ? AND ${regCol} = ? LIMIT 1`,
      [studentId, targetId]
    );
    if (existingAtt.length) {
      await logAudit({
        actorUserId: req.user.id,
        action: 'ATTENDANCE_DUPLICATE_BLOCKED',
        entityType: targetType,
        entityId: targetId,
        status: 'REJECTED',
        details: { existingStatus: existingAtt[0].status },
        ipAddress: req.ip,
      });
      return res.status(409).json({
        success: false,
        message: `Attendance already recorded as ${existingAtt[0].status}.`,
      });
    }

    // Backend GPS radius validation (one-time check, no continuous tracking)
    const distanceMeters = haversineDistanceMeters(
      Number(latitude),
      Number(longitude),
      Number(target.latitude),
      Number(target.longitude)
    );
    const allowedRadius = Number(target.radius_meters || 150);

    if (distanceMeters > allowedRadius) {
      await logAudit({
        actorUserId: req.user.id,
        action: 'ATTENDANCE_GPS_OUT_OF_RANGE',
        entityType: targetType,
        entityId: targetId,
        status: 'REJECTED',
        details: {
          distanceMeters,
          allowedRadius,
          studentLat: Number(latitude),
          studentLng: Number(longitude),
        },
        ipAddress: req.ip,
      });
      return res.status(403).json({
        success: false,
        message: `You are ${distanceMeters}m away from ${target.venue}, which exceeds the allowed ${allowedRadius}m GPS radius.`,
        distanceMeters,
        allowedRadius,
      });
    }

    // Face biometric check (required on QR check-in)
    const [[studentRow]] = await pool.query(
      'SELECT s.id, s.user_id, s.face_descriptor, u.name FROM students s INNER JOIN users u ON u.id = s.user_id WHERE s.id = ? LIMIT 1',
      [studentId]
    );
    let faceCheck;
    try {
      faceCheck = await evaluateFaceCheck({
        student: studentRow || { id: studentId, user_id: req.user.id, name: req.user.name, face_descriptor: null },
        faceDescriptor,
        targetType,
        targetId,
        ipAddress: req.ip,
      });
    } catch (faceErr) {
      return res.status(faceErr.status || 400).json({
        success: false,
        message: faceErr.message,
        reason: faceErr.reason,
      });
    }

    // Ensure registration exists if student qualified by criteria
    if (!regRows.length) {
      await pool.query(
        `INSERT INTO ${regTable} (${regCol}, student_id, is_eligible, registration_status)
         VALUES (?, ?, 1, 'REGISTERED')`,
        [targetId, studentId]
      );
    }

    const [attResult] = await pool.query(
      `INSERT INTO attendance
       (student_id, target_type, event_id, placement_id, status, marked_by, qr_token_id,
        student_latitude, student_longitude, distance_meters, face_verified, face_distance, remarks)
       VALUES (?, ?, ?, ?, 'PRESENT', 'QR_GPS', ?, ?, ?, ?, ?, ?, ?)`,
      [
        studentId,
        targetType,
        targetType === 'event' ? targetId : null,
        targetType === 'placement' ? targetId : null,
        qrRecord.id,
        Number(latitude),
        Number(longitude),
        distanceMeters,
        faceCheck.faceVerified,
        faceCheck.faceDistance,
        `Verified via QR, GPS (${distanceMeters}m) & ${
          faceCheck.faceVerified ? `Face Biometric (${faceCheck.similarityPercent}% match)` : 'Live Face Capture'
        }`,
      ]
    );

    await logAudit({
      actorUserId: req.user.id,
      action: 'ATTENDANCE_MARKED_PRESENT',
      entityType: targetType,
      entityId: targetId,
      status: 'SUCCESS',
      details: {
        attendanceId: attResult.insertId,
        distanceMeters,
        allowedRadius,
        faceVerified: Boolean(faceCheck.faceVerified),
        faceDistance: faceCheck.faceDistance,
      },
      ipAddress: req.ip,
    });

    res.status(201).json({
      success: true,
      message: `Attendance marked PRESENT (${distanceMeters}m from ${target.venue} • ${
        faceCheck.faceVerified ? `Face verified ${faceCheck.similarityPercent}%` : 'Live face captured'
      }).`,
      attendance: {
        id: attResult.insertId,
        status: 'PRESENT',
        targetType,
        targetId,
        targetTitle: targetType === 'event' ? target.title : `${target.company_name} - ${target.job_role}`,
        distanceMeters,
        allowedRadius,
        faceVerified: Boolean(faceCheck.faceVerified),
        faceSimilarityPercent: faceCheck.similarityPercent,
        markedAt: new Date().toISOString(),
      },
    });
  } catch (err) {
    next(err);
  }
};

exports.manualAttendanceCorrection = async (req, res, next) => {
  try {
    const { studentId, targetType, targetId, status, remarks = '' } = req.body;

    if (!studentId || !['event', 'placement'].includes(targetType) || !targetId) {
      return res.status(400).json({
        success: false,
        message: 'studentId, targetType ("event" or "placement"), and targetId are required.',
      });
    }
    if (!['PRESENT', 'ABSENT', 'PENDING_REVIEW'].includes(status)) {
      return res.status(400).json({
        success: false,
        message: 'Status must be PRESENT, ABSENT, or PENDING_REVIEW.',
      });
    }

    const targetCol = targetType === 'event' ? 'event_id' : 'placement_id';
    const [existing] = await pool.query(
      `SELECT id, status FROM attendance WHERE student_id = ? AND ${targetCol} = ? LIMIT 1`,
      [Number(studentId), Number(targetId)]
    );

    if (existing.length) {
      await pool.query(
        `UPDATE attendance
         SET status = ?, marked_by = 'ADMIN_MANUAL', remarks = ?, updated_by = ?, marked_at = NOW()
         WHERE id = ?`,
        [status, remarks || `Manually updated from ${existing[0].status} to ${status}`, req.user.id, existing[0].id]
      );
    } else {
      await pool.query(
        `INSERT INTO attendance
         (student_id, target_type, event_id, placement_id, status, marked_by, remarks, updated_by)
         VALUES (?, ?, ?, ?, ?, 'ADMIN_MANUAL', ?, ?)`,
        [
          Number(studentId),
          targetType,
          targetType === 'event' ? Number(targetId) : null,
          targetType === 'placement' ? Number(targetId) : null,
          status,
          remarks || 'Manually recorded by Admin',
          req.user.id,
        ]
      );
    }

    let notificationResult = null;
    if (status === 'ABSENT') {
      const targetTable = targetType === 'event' ? 'events' : 'placements';
      const [[studentRow]] = await pool.query(
        `SELECT s.id AS student_id, s.roll_number, s.phone, u.id AS user_id, u.name, u.email
         FROM students s
         INNER JOIN users u ON u.id = s.user_id
         WHERE s.id = ? LIMIT 1`,
        [Number(studentId)]
      );
      const [[sessionRow]] = await pool.query(
        `SELECT * FROM ${targetTable} WHERE id = ? LIMIT 1`,
        [Number(targetId)]
      );
      if (studentRow && sessionRow) {
        notificationResult = await notifyAbsentStudent({
          student: studentRow,
          targetType,
          session: sessionRow,
          assignedStatus: 'ABSENT',
          referenceKey: `absent_${targetType}_${Number(targetId)}_student_${Number(studentId)}`,
          forceResend: true,
        });
      }
    }

    await logAudit({
      actorUserId: req.user.id,
      action: 'ATTENDANCE_MANUAL_CORRECTION',
      entityType: targetType,
      entityId: Number(targetId),
      status: 'SUCCESS',
      details: {
        studentId: Number(studentId),
        newStatus: status,
        remarks,
        emailSent: notificationResult?.emailResult?.sent || false,
        whatsappSent: notificationResult?.whatsappResult?.sent || false,
      },
      ipAddress: req.ip,
    });

    res.json({
      success: true,
      message:
        status === 'ABSENT' && notificationResult
          ? 'Manual attendance saved as ABSENT and Email + WhatsApp alert dispatched.'
          : `Manual attendance saved as ${status}.`,
      notificationResult,
    });
  } catch (err) {
    next(err);
  }
};

exports.getAttendanceReport = async (req, res, next) => {
  try {
    const { targetType = '', targetId = '', status = '', search = '' } = req.query;
    const params = [];

    let sql = `
      SELECT a.*,
             s.roll_number, s.department, s.cgpa,
             u.name AS student_name, u.email AS student_email,
             e.title AS event_title, e.event_date,
             p.company_name, p.job_role, p.placement_date
      FROM attendance a
      INNER JOIN students s ON s.id = a.student_id
      INNER JOIN users u ON u.id = s.user_id
      LEFT JOIN events e ON e.id = a.event_id
      LEFT JOIN placements p ON p.id = a.placement_id
      WHERE 1=1
    `;

    if (['event', 'placement'].includes(targetType)) {
      sql += ` AND a.target_type = ?`;
      params.push(targetType);
    }
    if (targetId && !Number.isNaN(Number(targetId))) {
      if (targetType === 'placement') {
        sql += ` AND a.placement_id = ?`;
        params.push(Number(targetId));
      } else if (targetType === 'event') {
        sql += ` AND a.event_id = ?`;
        params.push(Number(targetId));
      }
    }
    if (['PRESENT', 'ABSENT', 'PENDING_REVIEW'].includes(status)) {
      sql += ` AND a.status = ?`;
      params.push(status);
    }
    if (search.trim()) {
      const like = `%${search.trim()}%`;
      sql += ` AND (u.name LIKE ? OR s.roll_number LIKE ? OR e.title LIKE ? OR p.company_name LIKE ?)`;
      params.push(like, like, like, like);
    }

    sql += ` ORDER BY a.marked_at DESC LIMIT 200`;
    const [records] = await pool.query(sql, params);

    res.json({ success: true, records });
  } catch (err) {
    next(err);
  }
};

exports.getAuditLogs = async (req, res, next) => {
  try {
    const [logs] = await pool.query(
      `SELECT al.*, u.name AS actor_name, u.email AS actor_email, u.role AS actor_role
       FROM audit_logs al
       LEFT JOIN users u ON u.id = al.actor_user_id
       ORDER BY al.created_at DESC
       LIMIT 100`
    );
    res.json({ success: true, logs });
  } catch (err) {
    next(err);
  }
};
