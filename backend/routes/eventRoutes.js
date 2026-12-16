const express = require('express');
const router = express.Router();
const eventController = require('../controllers/eventController');
const { authenticate, authorizeRoles } = require('../middleware/authMiddleware');

router.get('/', authenticate, eventController.getEvents);
router.get('/:id', authenticate, eventController.getEventById);
router.post('/', authenticate, authorizeRoles('admin', 'coordinator'), eventController.createEvent);
router.put('/:id', authenticate, authorizeRoles('admin', 'coordinator'), eventController.updateEvent);
router.delete('/:id', authenticate, authorizeRoles('admin'), eventController.deleteEvent);
router.post('/:id/assign-eligible', authenticate, authorizeRoles('admin', 'coordinator'), eventController.assignEligibleStudents);
router.post('/:id/register', authenticate, authorizeRoles('student'), eventController.registerForEvent);

module.exports = router;
