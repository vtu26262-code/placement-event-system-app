const express = require('express');
const router = express.Router();
const attendanceController = require('../controllers/attendanceController');
const { authenticate, authorizeRoles } = require('../middleware/authMiddleware');
const { qrScanLimiter } = require('../middleware/rateLimiters');

router.get('/qr/network-info', authenticate, authorizeRoles('admin', 'coordinator'), attendanceController.getQrNetworkInfo);
router.post('/qr/generate', authenticate, authorizeRoles('admin', 'coordinator'), attendanceController.generateQrToken);
router.get('/qr/verify', attendanceController.verifyQrToken);
router.get('/qr/student-lookup', qrScanLimiter, attendanceController.lookupStudentForQr);
router.post('/qr/checkin', qrScanLimiter, attendanceController.submitQrCheckin);
router.post('/scan', authenticate, authorizeRoles('student'), qrScanLimiter, attendanceController.markAttendanceWithQr);
router.post('/manual', authenticate, authorizeRoles('admin'), attendanceController.manualAttendanceCorrection);
router.get('/report', authenticate, authorizeRoles('admin', 'coordinator'), attendanceController.getAttendanceReport);
router.get('/audit-logs', authenticate, authorizeRoles('admin', 'coordinator'), attendanceController.getAuditLogs);

module.exports = router;
