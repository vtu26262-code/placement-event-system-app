const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { pool } = require('../config/db');
const { logAudit } = require('../utils/auditLogger');
const { sendEmail } = require('../services/emailService');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VALID_ROLES = ['admin', 'coordinator', 'student'];

function signAccessToken(user) {
  const secret = process.env.JWT_SECRET || 'smart_campus_dev_jwt_secret';
  const expiresIn = process.env.JWT_EXPIRES_IN || '8h';
  return jwt.sign(
    { id: user.id, email: user.email, role: user.role },
    secret,
    { expiresIn }
  );
}

async function getUserProfileById(userId) {
  const [rows] = await pool.query(
    `SELECT u.id, u.name, u.email, u.role, u.is_active, u.created_at,
            s.id AS student_id, s.roll_number, s.department, s.year_of_study, s.cgpa, s.skills, s.phone, s.graduation_year
     FROM users u
     LEFT JOIN students s ON s.user_id = u.id
     WHERE u.id = ?
     LIMIT 1`,
    [userId]
  );
  return rows[0] || null;
}

exports.register = async (req, res, next) => {
  const connection = await pool.getConnection();
  try {
    const {
      name,
      email,
      password,
      role = 'student',
      roll_number,
      department = 'CSE',
      year_of_study = 4,
      cgpa = 0,
      skills = '',
      phone = '',
      graduation_year = 2027,
    } = req.body;

    if (!name || String(name).trim().length < 2) {
      return res.status(400).json({ success: false, message: 'Full name is required (min 2 characters).' });
    }
    if (!email || !EMAIL_REGEX.test(String(email).trim())) {
      return res.status(400).json({ success: false, message: 'Please enter a valid email address.' });
    }
    if (!password || String(password).length < 6) {
      return res.status(400).json({ success: false, message: 'Password must be at least 6 characters long.' });
    }
    if (!VALID_ROLES.includes(role)) {
      return res.status(400).json({ success: false, message: 'Invalid role selected.' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const [existing] = await connection.query('SELECT id FROM users WHERE email = ?', [normalizedEmail]);
    if (existing.length > 0) {
      return res.status(409).json({ success: false, message: 'An account with this email already exists.' });
    }

    if (role === 'student') {
      const normalizedRoll = (roll_number || `STU${Date.now().toString().slice(-6)}`).trim().toUpperCase();
      const [existingRoll] = await connection.query('SELECT id FROM students WHERE roll_number = ?', [normalizedRoll]);
      if (existingRoll.length > 0) {
        return res.status(409).json({ success: false, message: 'A student with this roll number already exists.' });
      }

      const parsedCgpa = Number(cgpa);
      if (Number.isNaN(parsedCgpa) || parsedCgpa < 0 || parsedCgpa > 10) {
        return res.status(400).json({ success: false, message: 'CGPA must be between 0.00 and 10.00.' });
      }
    }

    const passwordHash = await bcrypt.hash(password, 10);

    await connection.beginTransaction();
    const [userResult] = await connection.query(
      'INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)',
      [String(name).trim(), normalizedEmail, passwordHash, role]
    );
    const userId = userResult.insertId;

    if (role === 'student') {
      const normalizedRoll = (roll_number || `STU${userId.toString().padStart(4, '0')}`).trim().toUpperCase();
      await connection.query(
        `INSERT INTO students (user_id, roll_number, department, year_of_study, cgpa, skills, phone, graduation_year)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          userId,
          normalizedRoll,
          String(department).trim().toUpperCase(),
          Number(year_of_study) || 4,
          Number(cgpa) || 0,
          String(skills || '').trim(),
          String(phone || '').trim(),
          Number(graduation_year) || 2027,
        ]
      );
    }

    await connection.commit();

    const user = await getUserProfileById(userId);
    const token = signAccessToken(user);

    await logAudit({
      actorUserId: userId,
      action: 'USER_REGISTER',
      entityType: 'user',
      entityId: userId,
      status: 'SUCCESS',
      details: { role, email: normalizedEmail },
      ipAddress: req.ip,
    });

    res.status(201).json({
      success: true,
      message: 'Registration successful.',
      token,
      user,
    });
  } catch (err) {
    await connection.rollback().catch(() => {});
    next(err);
  } finally {
    connection.release();
  }
};

exports.login = async (req, res, next) => {
  try {
    const { email, password } = req.body;
    if (!email || !EMAIL_REGEX.test(String(email).trim())) {
      return res.status(400).json({ success: false, message: 'Please enter a valid email address.' });
    }
    if (!password) {
      return res.status(400).json({ success: false, message: 'Password is required.' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const [rows] = await pool.query(
      'SELECT id, name, email, password_hash, role, is_active FROM users WHERE email = ? LIMIT 1',
      [normalizedEmail]
    );

    if (!rows.length) {
      await logAudit({
        action: 'USER_LOGIN_FAILED',
        entityType: 'user',
        status: 'REJECTED',
        details: { email: normalizedEmail, reason: 'USER_NOT_FOUND' },
        ipAddress: req.ip,
      });
      return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }

    const account = rows[0];
    if (!account.is_active) {
      return res.status(403).json({ success: false, message: 'Your account has been deactivated.' });
    }

    const isMatch = await bcrypt.compare(password, account.password_hash);
    if (!isMatch) {
      await logAudit({
        actorUserId: account.id,
        action: 'USER_LOGIN_FAILED',
        entityType: 'user',
        entityId: account.id,
        status: 'REJECTED',
        details: { reason: 'WRONG_PASSWORD' },
        ipAddress: req.ip,
      });
      return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }

    const user = await getUserProfileById(account.id);
    const token = signAccessToken(user);

    await logAudit({
      actorUserId: user.id,
      action: 'USER_LOGIN',
      entityType: 'user',
      entityId: user.id,
      status: 'SUCCESS',
      details: { role: user.role },
      ipAddress: req.ip,
    });

    res.json({
      success: true,
      message: 'Login successful.',
      token,
      user,
    });
  } catch (err) {
    next(err);
  }
};

exports.me = async (req, res, next) => {
  try {
    const user = await getUserProfileById(req.user.id);
    res.json({ success: true, user });
  } catch (err) {
    next(err);
  }
};

exports.forgotPassword = async (req, res, next) => {
  try {
    const { email } = req.body;
    if (!email || !EMAIL_REGEX.test(String(email).trim())) {
      return res.status(400).json({ success: false, message: 'Please enter a valid email address.' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const [rows] = await pool.query('SELECT id, name, email FROM users WHERE email = ? LIMIT 1', [normalizedEmail]);

    if (!rows.length) {
      return res.json({
        success: true,
        message: 'If an account exists for that email, a password reset link has been generated.',
      });
    }

    const user = rows[0];
    const rawToken = crypto.randomBytes(24).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000);

    await pool.query(
      'UPDATE users SET reset_token_hash = ?, reset_token_expires_at = ? WHERE id = ?',
      [tokenHash, expiresAt, user.id]
    );

    const clientUrl = process.env.CLIENT_URL || 'http://localhost:5173';
    const resetUrl = `${clientUrl}/forgot-password?token=${rawToken}`;

    await sendEmail({
      to: user.email,
      subject: 'Smart Campus - Password Reset Request',
      html: `
        <p>Hello ${user.name},</p>
        <p>Use the reset token below within 30 minutes to set a new password:</p>
        <p><strong>Reset Token:</strong> <code>${rawToken}</code></p>
        <p>Or open: <a href="${resetUrl}">${resetUrl}</a></p>
      `,
    });

    await logAudit({
      actorUserId: user.id,
      action: 'PASSWORD_RESET_REQUESTED',
      entityType: 'user',
      entityId: user.id,
      status: 'SUCCESS',
      ipAddress: req.ip,
    });

    res.json({
      success: true,
      message: 'Password reset instructions sent. Check your email (or use the demo token in development).',
      ...(process.env.NODE_ENV !== 'production' ? { devResetToken: rawToken } : {}),
    });
  } catch (err) {
    next(err);
  }
};

exports.resetPassword = async (req, res, next) => {
  try {
    const { token, newPassword } = req.body;
    if (!token) {
      return res.status(400).json({ success: false, message: 'Reset token is required.' });
    }
    if (!newPassword || String(newPassword).length < 6) {
      return res.status(400).json({ success: false, message: 'New password must be at least 6 characters.' });
    }

    const tokenHash = crypto.createHash('sha256').update(String(token).trim()).digest('hex');
    const [rows] = await pool.query(
      `SELECT id FROM users
       WHERE reset_token_hash = ? AND reset_token_expires_at > NOW()
       LIMIT 1`,
      [tokenHash]
    );

    if (!rows.length) {
      return res.status(400).json({ success: false, message: 'Invalid or expired reset token.' });
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    await pool.query(
      'UPDATE users SET password_hash = ?, reset_token_hash = NULL, reset_token_expires_at = NULL WHERE id = ?',
      [passwordHash, rows[0].id]
    );

    await logAudit({
      actorUserId: rows[0].id,
      action: 'PASSWORD_RESET_COMPLETED',
      entityType: 'user',
      entityId: rows[0].id,
      status: 'SUCCESS',
      ipAddress: req.ip,
    });

    res.json({ success: true, message: 'Password updated successfully. You may now log in.' });
  } catch (err) {
    next(err);
  }
};

exports.logout = async (req, res) => {
  await logAudit({
    actorUserId: req.user?.id || null,
    action: 'USER_LOGOUT',
    entityType: 'user',
    entityId: req.user?.id || null,
    status: 'SUCCESS',
    ipAddress: req.ip,
  });
  res.json({ success: true, message: 'Logged out successfully.' });
};
