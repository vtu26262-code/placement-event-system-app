const jwt = require('jsonwebtoken');
const { pool } = require('../config/db');

/**
 * Verify JWT access token and attach user (plus student_id if student) to req.user.
 */
async function authenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        success: false,
        code: 'NO_TOKEN',
        message: 'Authentication required. Please log in.',
      });
    }

    const token = authHeader.slice(7).trim();
    const secret = process.env.JWT_SECRET || 'smart_campus_dev_jwt_secret';

    let decoded;
    try {
      decoded = jwt.verify(token, secret);
    } catch (err) {
      if (err.name === 'TokenExpiredError') {
        return res.status(401).json({
          success: false,
          code: 'TOKEN_EXPIRED',
          message: 'Your session has expired. Please log in again.',
        });
      }
      return res.status(401).json({
        success: false,
        code: 'INVALID_TOKEN',
        message: 'Invalid authentication token.',
      });
    }

    const [rows] = await pool.query(
      `SELECT u.id, u.name, u.email, u.role, u.is_active,
              s.id AS student_id, s.roll_number, s.department, s.year_of_study, s.cgpa, s.skills
       FROM users u
       LEFT JOIN students s ON s.user_id = u.id
       WHERE u.id = ?
       LIMIT 1`,
      [decoded.id]
    );

    if (!rows.length || !rows[0].is_active) {
      return res.status(401).json({
        success: false,
        code: 'USER_INACTIVE',
        message: 'Account not found or inactive.',
      });
    }

    req.user = rows[0];
    next();
  } catch (err) {
    next(err);
  }
}

/**
 * Restrict route access to specific user roles.
 */
function authorizeRoles(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Authentication required.' });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: `Access denied. Required role: ${allowedRoles.join(' or ')}.`,
      });
    }
    next();
  };
}

module.exports = { authenticate, authorizeRoles };
