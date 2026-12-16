const express = require('express');
const multer = require('multer');
const router = express.Router();
const studentController = require('../controllers/studentController');
const { authenticate, authorizeRoles } = require('../middleware/authMiddleware');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024 },
});

router.get('/me/dashboard', authenticate, authorizeRoles('student'), studentController.getStudentDashboard);
router.post('/me/face-enroll', authenticate, authorizeRoles('student'), studentController.enrollStudentFace);
router.get('/', authenticate, authorizeRoles('admin', 'coordinator'), studentController.getAllStudents);
router.post('/', authenticate, authorizeRoles('admin', 'coordinator'), studentController.createStudent);
router.post('/upload-csv', authenticate, authorizeRoles('admin', 'coordinator'), upload.single('file'), studentController.uploadStudentsCsv);
router.post('/:id/face-enroll', authenticate, authorizeRoles('admin', 'coordinator'), studentController.enrollStudentFace);
router.put('/:id', authenticate, authorizeRoles('admin', 'coordinator'), studentController.updateStudent);
router.delete('/:id', authenticate, authorizeRoles('admin'), studentController.deleteStudent);

module.exports = router;
