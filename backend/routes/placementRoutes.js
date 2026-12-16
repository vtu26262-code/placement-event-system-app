const express = require('express');
const router = express.Router();
const placementController = require('../controllers/placementController');
const { authenticate, authorizeRoles } = require('../middleware/authMiddleware');

router.get('/', authenticate, placementController.getPlacements);
router.get('/:id', authenticate, placementController.getPlacementById);
router.post('/', authenticate, authorizeRoles('admin', 'coordinator'), placementController.createPlacement);
router.put('/:id', authenticate, authorizeRoles('admin', 'coordinator'), placementController.updatePlacement);
router.delete('/:id', authenticate, authorizeRoles('admin'), placementController.deletePlacement);
router.post('/:id/assign-eligible', authenticate, authorizeRoles('admin', 'coordinator'), placementController.assignEligibleStudents);
router.post('/:id/register', authenticate, authorizeRoles('student'), placementController.registerForPlacement);
router.patch('/:id/registrations/:studentId', authenticate, authorizeRoles('admin', 'coordinator'), placementController.updateRegistrationStatus);
router.get('/:id/absent-students', authenticate, authorizeRoles('admin', 'coordinator'), placementController.getAbsentStudentsForPlacement);
router.post('/:id/notify-absent', authenticate, authorizeRoles('admin', 'coordinator'), placementController.notifyAbsentStudentsForPlacement);

module.exports = router;
