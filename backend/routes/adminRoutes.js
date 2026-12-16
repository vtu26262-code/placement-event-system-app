const express = require('express');
const router = express.Router();
const adminController = require('../controllers/adminController');
const { authenticate, authorizeRoles } = require('../middleware/authMiddleware');

router.get('/dashboard', authenticate, authorizeRoles('admin', 'coordinator'), adminController.getDashboardOverview);
router.post('/send-reminders', authenticate, authorizeRoles('admin', 'coordinator'), adminController.sendManualReminders);
router.get('/absent-students', authenticate, authorizeRoles('admin', 'coordinator'), adminController.getAllAbsentStudents);
router.post('/notify-all-absent', authenticate, authorizeRoles('admin', 'coordinator'), adminController.notifyAllAbsentStudents);

module.exports = router;
