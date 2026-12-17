const express = require('express');
const router = express.Router();

const { protect, authorize } = require('../middleware/authMiddleware');
const tree = require('../controllers/treeController');
const member = require('../controllers/memberController');

router.use(protect, authorize('member'));

router.get('/dashboard', member.dashboard);
router.get('/rewards', member.rewards);
router.get('/tree', tree.memberTree);
router.get('/tree/:memberId', tree.memberTreeMember);

module.exports = router;
