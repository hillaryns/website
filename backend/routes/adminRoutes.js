const express = require('express');
const router = express.Router();

const { protect, authorize } = require('../middleware/authMiddleware');
const admin = require('../controllers/adminController');
const tree = require('../controllers/treeController');

router.use(protect, authorize('admin'));

router.get('/dashboard', admin.dashboard);
router.get('/tree', tree.adminTree);
router.get('/tree/:memberId', tree.adminTreeMember);
router.get('/members', admin.listMembers);
router.post('/members', admin.createMember);
router.get('/members/placement-status', admin.placementStatus);
router.get('/members/:id', admin.memberDetails);
router.patch('/members/:id/status', admin.updateMemberStatus);
router.delete('/members/:id', admin.deleteMember);
router.patch('/members/:id/profile', admin.updateMemberProfile);
router.patch('/members/:id/relationships', admin.updateMemberRelationships);
router.get('/audit-logs', admin.listAuditLogs);
router.delete('/members/sona/rewards', admin.resetSonaRewards);
router.get('/kyc', admin.listKyc);
router.patch('/kyc/:id/review', admin.reviewKyc);

router.get('/transactions', admin.listTransactions);
router.get('/transactions/export', admin.exportTransactions);

router.get('/payment-requests', admin.listPaymentRequests);
router.patch('/payment-requests/:id', admin.reviewPaymentRequest);

router.get('/withdrawal-requests', admin.listWithdrawalRequests);
router.patch('/withdrawal-requests/:id', admin.reviewWithdrawalRequest);

router.get('/pins', admin.listPins);
router.post('/pins/generate', admin.generatePins);
router.patch('/pins/:id/assign', admin.assignPin);

router.get('/reports', admin.reports);
router.get('/reports/export', admin.exportReports);

router.get('/settings/profile', admin.profile);
router.put('/settings/profile', admin.updateProfile);
router.put('/settings/password', admin.changePassword);

module.exports = router;
