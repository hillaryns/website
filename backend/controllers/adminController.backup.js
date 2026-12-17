const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const mongoose = require('mongoose');

const User = require('../models/User');
const Transaction = require('../models/Transaction');
const PaymentRequest = require('../models/PaymentRequest');
const WithdrawalRequest = require('../models/WithdrawalRequest');
const KycApplication = require('../models/KycApplication');
const Pin = require('../models/Pin');
const SponsorPlacementSequence = require('../models/SponsorPlacementSequence');
const AdminAuditLog = require('../models/AdminAuditLog');
const { registerMember } = require('../services/registrationService');
const { evaluateCommissionsForPlacementUpdate } = require('../services/commissionEngine');
const {
  calculateMemberLevel,
  validatePlacementData,
  validateSponsorData
} = require('../services/treeService');

const error = (res, status, message, details) =>
  res.status(status).json({ success: false, message, ...(details ? { details } : {}) });

const rangeFilter = (from, to) => {
  const filter = {};
  if (from || to) {
    filter.createdAt = {};
    if (from) filter.createdAt.$gte = new Date(from);
    if (to) {
      const end = new Date(to);
      end.setHours(23, 59, 59, 999);
      filter.createdAt.$lte = end;
    }
  }
  return filter;
};

const pagination = (req) => {
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
  return { page, limit, skip: (page - 1) * limit };
};

const indirectReferralCount = async (memberId) => {
  const direct = await User.find({ role: 'member', sponsor: memberId })
    .select('_id')
    .lean();
  const seen = new Set(direct.map((child) => child._id.toString()));
  let frontier = direct.map((child) => child._id);
  let count = 0;
  while (frontier.length) {
    const children = await User.find({
      role: 'member',
      sponsor: { $in: frontier }
    })
      .select('_id')
      .lean();
    const next = [];
    children.forEach((child) => {
      const id = child._id.toString();
      if (!seen.has(id)) {
        seen.add(id);
        count += 1;
        next.push(child._id);
      }
    });
    frontier = next;
  }
  return count;
};

const audit = async ({ adminId, memberId, action, previousValue, newValue, session }) => {
  await AdminAuditLog.create([{
    admin: adminId,
    affectedMember: memberId,
    action,
    previousValue,
    newValue
  }], { session });
};

const resolveMemberId = async (identifier, session) => {
  if (!identifier) return null;
  const filter = mongoose.isValidObjectId(identifier)
    ? { _id: identifier, role: 'member' }
    : { memberId: identifier, role: 'member' };
  const member = await User.findOne(filter).session(session).select('_id').lean();
  if (!member) throw new Error('Relationship member identifier was not found.');
  return member._id;
};

const csv = (res, filename, headers, rows) => {
  const escape = (value) => {
    if (value === null || value === undefined) return '';
    const text = String(value);
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const lines = [
    headers.join(','),
    ...rows.map((row) => headers.map((header) => escape(row[header])).join(','))
  ];
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  return res.send(lines.join('\n'));
};

const balanceFor = async (memberId, session) => {
  const pipeline = [
    {
      $match: {
        member: new mongoose.Types.ObjectId(memberId),
        status: { $in: ['COMPLETED', 'PENDING'] }
      }
    },
    {
      $group: {
        _id: null,
        balance: {
          $sum: {
            $cond: [{ $eq: ['$direction', 'CREDIT'] }, '$amount', { $multiply: ['$amount', -1] }]
          }
        }
      }
    }
  ];
  const result = await Transaction.aggregate(pipeline).option(session ? { session } : {});
  return result[0]?.balance || 0;
};

const dashboard = async (req, res) => {
  try {
    const range = rangeFilter(req.query.from, req.query.to);
    const memberIds = await User.find({ role: 'member' }).select('_id').lean();
    const memberObjectIds = memberIds.map((member) => member._id);
    const [
      totalMembers,
      activeMembers,
      statuses,
      commissionTotals,
      pendingPayments,
      pendingWithdrawals,
      paymentOverview,
      recentTransactions,
      recentRegistrations,
      placementRecords
    ] = await Promise.all([
      User.countDocuments({ role: 'member' }),
      User.countDocuments({ role: 'member', status: 'active' }),
      User.aggregate([{ $match: { role: 'member' } }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
      Transaction.aggregate([
        { $match: { ...range, member: { $in: memberObjectIds }, status: 'COMPLETED' } },
        { $group: { _id: '$category', total: { $sum: '$amount' } } }
      ]),
      PaymentRequest.countDocuments({ status: 'pending' }),
      WithdrawalRequest.countDocuments({ status: 'pending' }),
      PaymentRequest.aggregate([
        { $match: range },
        { $group: { _id: '$status', total: { $sum: '$amount' }, count: { $sum: 1 } } }
      ]),
      Transaction.find({ ...range, member: { $in: memberObjectIds } })
        .populate('member', 'name memberId').sort({ createdAt: -1 }).limit(10).lean(),
      User.find({ role: 'member', ...range }).select('name email memberId status createdAt').sort({ createdAt: -1 }).limit(10).lean(),
      User.find({ role: 'member' })
        .select('_id placementParent placementSide')
        .lean()
    ]);
    const totals = Object.fromEntries(commissionTotals.map((item) => [item._id, item.total]));
    const memberStats = Object.fromEntries(statuses.map((item) => [item._id, item.count]));
    const payments = Object.fromEntries(paymentOverview.map((item) => [item._id, item]));
    const memberLevels = {};
    memberIds.forEach((member) => {
      const level = calculateMemberLevel(placementRecords, member._id);
      memberLevels[level] = (memberLevels[level] || 0) + 1;
    });
    return res.json({
      success: true,
      data: {
        stats: {
          totalMembers,
          activeMembers,
          directCommissions: totals.DIRECT_REFERRAL || 0,
          binaryCommissions: totals.BINARY_PAIR || 0,
          levelBonuses: totals.LEVEL_BONUS || 0,
          commissionPaid: totals.PAYMENT || 0,
          pendingPayments,
          pendingWithdrawals
        },
        paymentOverview: {
          pending: payments.pending || { total: 0, count: 0 },
          approved: payments.approved || { total: 0, count: 0 },
          rejected: payments.rejected || { total: 0, count: 0 },
          paid: payments.paid || { total: 0, count: 0 }
        },
        commissionBreakdown: {
          direct: totals.DIRECT_REFERRAL || 0,
          binary: totals.BINARY_PAIR || 0,
          level: totals.LEVEL_BONUS || 0
        },
        memberStats: {
          active: memberStats.active || 0,
          inactive: memberStats.inactive || 0,
          suspended: memberStats.suspended || 0
        },
        memberLevels,
        recentTransactions,
        recentRegistrations
      }
    });
  } catch (err) {
    return error(res, 500, 'Unable to load dashboard data.', err.message);
  }
};

const listMembers = async (req, res) => {
  try {
    const { page, limit, skip } = pagination(req);
    const filter = { role: 'member', ...rangeFilter(req.query.from, req.query.to) };
    if (['active', 'inactive', 'suspended'].includes(req.query.status)) filter.status = req.query.status;
    if (req.query.search?.trim()) {
      const term = req.query.search.trim();
      filter.$or = [
        { name: { $regex: term, $options: 'i' } },
        { email: { $regex: term, $options: 'i' } },
        { memberId: { $regex: term, $options: 'i' } },
        { phone: { $regex: term, $options: 'i' } },
        { username: { $regex: term, $options: 'i' } },
        { referralCode: { $regex: term, $options: 'i' } }
      ];
    }
    const [members, total] = await Promise.all([
      User.find(filter).select('name email phone username memberId referralCode status sponsor placementParent placementSide createdAt')
        .populate('sponsor', 'name memberId').sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      User.countDocuments(filter)
    ]);
    return res.json({
      success: true,
      data: members,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) }
    });
  } catch (err) {
    return error(res, 500, 'Unable to load members.', err.message);
  }
};

const memberDetails = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return error(res, 400, 'Invalid member identifier.');
    const member = await User.findOne({ _id: req.params.id, role: 'member' }).select('-password')
      .populate('sponsor', 'name email memberId status')
      .populate('placementParent', 'name email memberId status').lean();
    if (!member) return error(res, 404, 'Member not found.');
    const [directReferrals, placementChildren, commissionHistory, indirectCount, placementRecords] = await Promise.all([
      User.find({ role: 'member', sponsor: member._id }).select('name email phone username memberId referralCode status createdAt').sort({ createdAt: -1 }).lean(),
      User.find({ role: 'member', placementParent: member._id }).select('name email memberId status placementSide createdAt').sort({ createdAt: -1 }).lean(),
      Transaction.find({ member: member._id }).sort({ createdAt: -1 }).lean(),
      indirectReferralCount(member._id),
      User.find({ role: 'member' })
        .select('_id placementParent placementSide')
        .lean()
    ]);
    return res.json({
      success: true,
      data: {
        member,
        directReferrals,
        indirectReferralCount: indirectCount,
        level: calculateMemberLevel(placementRecords, member._id),
        placementChildren,
        leftTeam: placementChildren.filter((child) => child.placementSide === 'left'),
        rightTeam: placementChildren.filter((child) => child.placementSide === 'right'),
        commissionHistory
      }
    });
  } catch (err) {
    return error(res, 500, 'Unable to load member details.', err.message);
  }
};

const placementStatus = async (req, res) => {
  try {
    const parentId = req.query.placementParentId;
    const side = req.query.placementSide;
    const excludeMemberId = req.query.excludeMemberId;
    if (!parentId || !['left', 'right'].includes(side)) {
      return error(res, 400, 'Placement parent and a valid placement side are required.');
    }
    const parent = await resolveMemberId(parentId);
    if (!parent) return error(res, 404, 'Placement parent member not found.');
    const occupiedFilter = {
      role: 'member',
      placementParent: parent,
      placementSide: side
    };
    if (excludeMemberId && mongoose.isValidObjectId(excludeMemberId)) {
      occupiedFilter._id = { $ne: excludeMemberId };
    }
    const occupiedBy = await User.findOne(occupiedFilter)
      .select('name memberId status')
      .lean();
    return res.json({
      success: true,
      data: {
        occupied: Boolean(occupiedBy),
        occupiedBy
      }
    });
  } catch (err) {
    return error(res, 500, 'Unable to check placement position.', err.message);
  }
};

const updateMemberStatus = async (req, res) => {
  try {
    if (!['active', 'inactive', 'suspended'].includes(req.body.status)) {
      return error(res, 400, 'Status must be active, inactive or suspended.');
    }
    const session = await mongoose.startSession();
    let member;
    let placementChanged = false;
    try {
      await session.withTransaction(async () => {
        const current = await User.findOne({ _id: req.params.id, role: 'member' }).session(session);
        if (!current) throw new Error('Member not found.');
        const previous = current.status;
        current.status = req.body.status;
        await current.save({ session });
        await audit({
          adminId: req.user.userId,
          memberId: current._id,
          action: 'member.status.update',
          previousValue: { status: previous },
          newValue: { status: req.body.status },
          session
        });
        member = current;
      });
    } finally {
      await session.endSession();
    }
    return res.json({ success: true, message: 'Member status updated.', data: member });
  } catch (err) {
    const status = err.message === 'Member not found.' ? 404 : 500;
    return error(res, status, status === 404 ? err.message : 'Unable to update member status.', err.message);
  }
};

const createMember = async (req, res) => {
  try {
    const member = await registerMember(
      { ...req.body, role: 'member' },
      {
        allowRoot: true,
        sponsorId: req.body.sponsorId || null,
        placementParentId: req.body.placementParentId || null,
        placementSide: req.body.placementSide || null,
        onCreated: async ({ member: createdMember, session }) => {
          await AdminAuditLog.create([{
            admin: req.user.userId,
            affectedMember: createdMember._id,
            action: 'member.create',
            previousValue: null,
            newValue: {
              memberId: createdMember.memberId,
              referralCode: createdMember.referralCode,
              sponsorId: createdMember.sponsor,
              placementParentId: createdMember.placementParent,
              placementSide: createdMember.placementSide,
              status: createdMember.status
            }
          }], { session });
        }
      }
    );
    return res.status(201).json({
      success: true,
      message: 'Member account created.',
      data: {
        id: member._id,
        name: member.name,
        email: member.email,
        memberId: member.memberId,
        referralCode: member.referralCode,
        status: member.status
      }
    });
  } catch (err) {
    if (err.status) return error(res, err.status, err.message, err.code);
    if (err.code === 11000) return error(res, 409, 'Email, username, member ID or referral code already exists.');
    return error(res, 500, 'Unable to create member account.', err.message);
  }
};

const updateMemberProfile = async (req, res) => {
  try {
    const allowed = ['name', 'email', 'phone', 'username', 'memberId'];
    const changes = {};
    allowed.forEach((key) => {
      if (Object.prototype.hasOwnProperty.call(req.body, key)) {
        changes[key] = ['email', 'username'].includes(key)
          ? req.body[key]?.trim().toLowerCase()
          : req.body[key]?.trim();
      }
    });
    if (Object.keys(changes).length === 0) {
      return error(res, 400, 'No permitted profile field was provided.');
    }
    if (changes.name === '' || changes.email === '' || changes.phone === '' ||
      changes.username === '' || changes.memberId === '') {
      return error(res, 400, 'Profile fields cannot be empty.');
    }

    const session = await mongoose.startSession();
    let member;
    let placementChanged = false;
    try {
      await session.withTransaction(async () => {
        const current = await User.findOne({ _id: req.params.id, role: 'member' }).session(session);
        if (!current) throw new Error('Member not found.');
        const previous = {};
        allowed.forEach((key) => {
          if (Object.prototype.hasOwnProperty.call(changes, key)) previous[key] = current[key];
        });
        Object.assign(current, changes);
        await current.save({ session });
        await audit({
          adminId: req.user.userId,
          memberId: current._id,
          action: 'member.profile.update',
          previousValue: previous,
          newValue: changes,
          session
        });
        member = current;
      });
    } finally {
      await session.endSession();
    }
    return res.json({ success: true, message: 'Member profile updated.', data: member });
  } catch (err) {
    if (err.code === 11000) return error(res, 409, 'Email or member ID is already in use.');
    const status = err.message === 'Member not found.' ? 404 : 500;
    return error(res, status, status === 404 ? err.message : 'Unable to update member profile.', err.message);
  }
};

const updateMemberRelationships = async (req, res) => {
  try {
    const hasSponsor = Object.prototype.hasOwnProperty.call(req.body, 'sponsorId');
    const hasParent = Object.prototype.hasOwnProperty.call(req.body, 'placementParentId');
    const hasSide = Object.prototype.hasOwnProperty.call(req.body, 'placementSide');
    if (!hasSponsor && !hasParent && !hasSide) {
      return error(res, 400, 'Sponsor or placement relationship data is required.');
    }

    const session = await mongoose.startSession();
    let member;
    let placementChanged = false;
    try {
      await session.withTransaction(async () => {
        const current = await User.findOne({ _id: req.params.id, role: 'member' }).session(session);
        if (!current) throw new Error('Member not found.');
        const previous = {
          sponsorId: current.sponsor,
          placementParentId: current.placementParent,
          placementSide: current.placementSide
        };
        const next = {
          sponsorId: hasSponsor ? req.body.sponsorId : current.sponsor,
          placementParentId: hasParent ? req.body.placementParentId : current.placementParent,
          placementSide: hasSide ? req.body.placementSide : current.placementSide
        };

        const sponsorId = next.sponsorId
          ? await resolveMemberId(next.sponsorId, session)
          : null;
        const placementParentId = next.placementParentId
          ? await resolveMemberId(next.placementParentId, session)
          : null;
        if (sponsorId && sponsorId.toString() === current._id.toString()) {
          throw new Error('A member cannot sponsor themselves.');
        }
        if (placementParentId && placementParentId.toString() === current._id.toString()) {
          throw new Error('A member cannot be placed beneath themselves.');
        }
        if (placementParentId && !next.placementSide) {
          throw new Error('Placement side is required when a placement parent is provided.');
        }
        if (!placementParentId && next.placementSide) {
          throw new Error('Placement parent is required when a placement side is provided.');
        }
        if (next.placementSide && !['left', 'right'].includes(next.placementSide)) {
          throw new Error('Placement side must be left or right.');
        }

        const records = await User.find({ role: 'member' })
          .select('_id sponsor placementParent placementSide')
          .session(session)
          .lean();
        validateSponsorData({
          memberId: current._id,
          sponsorId,
          records
        });
        validatePlacementData({
          memberId: current._id,
          placementParentId,
          placementSide: next.placementSide,
          records
        });

        placementChanged =
          String(previous.placementParentId || '') !== String(placementParentId || '') ||
          (previous.placementSide || null) !== (next.placementSide || null);

        current.sponsor = sponsorId || null;
        current.placementParent = placementParentId || null;
        current.placementSide = next.placementSide || null;
        await current.save({ session });
        await audit({
          adminId: req.user.userId,
          memberId: current._id,
          action: 'member.relationships.update',
          previousValue: previous,
          newValue: {
            sponsorId,
            placementParentId,
            placementSide: next.placementSide || null
          },
          session
        });
        if (placementChanged) {
          await evaluateCommissionsForPlacementUpdate({
            member: current,
            previousPlacementParentId: previous.placementParentId,
            session
          });
        }
        member = current;
      });
    } finally {
      await session.endSession();
    }
    return res.json({
      success: true,
      message: placementChanged
        ? 'Member relationships updated and affected ancestor commissions evaluated.'
        : 'Member relationships updated. Commission history was not recalculated.',
      data: member
    });
  } catch (err) {
    const conflict = /already occupied|descendant|itself|cannot|must|required|invalid/i.test(err.message);
    const status = err.message === 'Member not found.' ? 404 : conflict ? 400 : 500;
    return error(res, status, status === 500 ? 'Unable to update member relationships.' : err.message, err.message);
  }
};

const listAuditLogs = async (req, res) => {
  try {
    const { page, limit, skip } = pagination(req);
    const filter = {};
    if (req.query.memberId && mongoose.isValidObjectId(req.query.memberId)) {
      filter.affectedMember = req.query.memberId;
    }
    if (req.query.action) filter.action = req.query.action;
    const [logs, total] = await Promise.all([
      AdminAuditLog.find(filter)
        .populate('admin', 'name email')
        .populate('affectedMember', 'name memberId email')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      AdminAuditLog.countDocuments(filter)
    ]);
    return res.json({
      success: true,
      data: logs,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) }
    });
  } catch (err) {
    return error(res, 500, 'Unable to load audit logs.', err.message);
  }
};

const listKyc = async (req, res) => {
  try {
    const { page, limit, skip } = pagination(req);
    const filter = {};
    if (['pending', 'approved', 'rejected'].includes(req.query.status)) filter.status = req.query.status;
    const [applications, total] = await Promise.all([
      KycApplication.find(filter).populate('member', 'name email memberId status')
        .populate('reviewedBy', 'name email').sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      KycApplication.countDocuments(filter)
    ]);
    return res.json({
      success: true,
      data: applications,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) }
    });
  } catch (err) {
    return error(res, 500, 'Unable to load KYC applications.', err.message);
  }
};

const reviewKyc = async (req, res) => {
  try {
    const { action, reason } = req.body;
    if (!['approve', 'reject'].includes(action)) return error(res, 400, 'Action must be approve or reject.');
    if (action === 'reject' && !reason?.trim()) return error(res, 400, 'A rejection reason is required.');
    const application = await KycApplication.findOneAndUpdate(
      { _id: req.params.id, status: 'pending' },
      {
        status: action === 'approve' ? 'approved' : 'rejected',
        rejectionReason: action === 'reject' ? reason.trim() : '',
        reviewedBy: req.user.userId,
        reviewedAt: new Date()
      },
      { new: true, runValidators: true }
    ).populate('member', 'name email memberId');
    if (!application) return error(res, 409, 'KYC application is not pending.');
    return res.json({ success: true, message: `KYC ${application.status}.`, data: application });
  } catch (err) {
    return error(res, 500, 'Unable to review KYC application.', err.message);
  }
};

const listTransactions = async (req, res) => {
  try {
    const { page, limit, skip } = pagination(req);
    const filter = rangeFilter(req.query.from, req.query.to);
    if (['DIRECT_REFERRAL', 'BINARY_PAIR', 'LEVEL_BONUS', 'PAYMENT', 'WITHDRAWAL'].includes(req.query.type)) {
      filter.category = req.query.type;
    }
    if (['PENDING', 'COMPLETED', 'FAILED', 'REJECTED'].includes(req.query.status)) filter.status = req.query.status;
    if (req.query.memberId) {
      const member = await User.findOne({ memberId: req.query.memberId.trim() }).select('_id');
      filter.member = member?._id || new mongoose.Types.ObjectId();
    }
    const [transactions, total] = await Promise.all([
      Transaction.find(filter).populate('member', 'name email memberId')
        .populate('recipient', 'name email memberId').populate('admin', 'name email')
        .sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Transaction.countDocuments(filter)
    ]);
    return res.json({
      success: true,
      data: transactions,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) }
    });
  } catch (err) {
    return error(res, 500, 'Unable to load transactions.', err.message);
  }
};

const exportTransactions = async (req, res) => {
  try {
    const filter = rangeFilter(req.query.from, req.query.to);
    if (req.query.type) filter.category = req.query.type;
    const transactions = await Transaction.find(filter).populate('member', 'name memberId').sort({ createdAt: -1 }).lean();
    return csv(res, 'transactions.csv', ['transactionId', 'category', 'direction', 'status', 'memberId', 'memberName', 'amount', 'reference', 'date'],
      transactions.map((item) => ({
        transactionId: item.transactionId,
        category: item.category,
        direction: item.direction,
        status: item.status,
        memberId: item.member?.memberId || '',
        memberName: item.member?.name || '',
        amount: item.amount,
        reference: item.reference,
        date: item.createdAt
      })));
  } catch (err) {
    return error(res, 500, 'Unable to export transactions.', err.message);
  }
};

const listPaymentRequests = async (req, res) => {
  try {
    const { page, limit, skip } = pagination(req);
    const filter = {};
    if (['pending', 'approved', 'rejected', 'paid'].includes(req.query.status)) filter.status = req.query.status;
    const [requests, total] = await Promise.all([
      PaymentRequest.find(filter).populate('member', 'name email memberId status')
        .populate('reviewedBy', 'name email').sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      PaymentRequest.countDocuments(filter)
    ]);
    return res.json({
      success: true,
      data: requests,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) }
    });
  } catch (err) {
    return error(res, 500, 'Unable to load payment requests.', err.message);
  }
};

const reviewPaymentRequest = async (req, res) => {
  try {
    const { action, reason, paymentReference } = req.body;
    if (!['approve', 'reject', 'pay'].includes(action)) return error(res, 400, 'Action must be approve, reject or pay.');
    if (action === 'reject' && !reason?.trim()) return error(res, 400, 'A rejection reason is required.');
    if (action === 'pay' && !paymentReference?.trim()) return error(res, 400, 'A payment reference is required.');

    if (action !== 'pay') {
      const request = await PaymentRequest.findOneAndUpdate(
        { _id: req.params.id, status: 'pending' },
        {
          status: action === 'approve' ? 'approved' : 'rejected',
          reason: action === 'reject' ? reason.trim() : '',
          reviewedBy: req.user.userId,
          reviewedAt: new Date()
        },
        { new: true, runValidators: true }
      );
      if (!request) return error(res, 409, 'Payment request is not pending.');
      return res.json({ success: true, message: `Payment request ${request.status}.`, data: request });
    }

    const session = await mongoose.startSession();
    let result;
    try {
      await session.withTransaction(async () => {
        const request = await PaymentRequest.findOne({ _id: req.params.id, status: 'approved' }).session(session);
        if (!request) throw new Error('Payment request is not approved.');
        await Transaction.create([{
          transactionId: `PAY-${request.requestId}`,
          category: 'PAYMENT',
          direction: 'DEBIT',
          status: 'COMPLETED',
          member: request.member,
          amount: request.amount,
          description: 'Approved payment request',
          reference: paymentReference.trim(),
          idempotencyKey: `payment-${request.requestId}`,
          admin: req.user.userId
        }], { session });
        request.status = 'paid';
        request.paymentReference = paymentReference.trim();
        request.paidAt = new Date();
        await request.save({ session });
        result = request;
      });
    } finally {
      await session.endSession();
    }
    return res.json({ success: true, message: 'Payment marked paid.', data: result });
  } catch (err) {
    const conflict = err.message.includes('not approved');
    return error(res, conflict ? 409 : 500, conflict ? err.message : 'Unable to review payment request.', err.message);
  }
};

const listWithdrawalRequests = async (req, res) => {
  try {
    const { page, limit, skip } = pagination(req);
    const filter = {};
    if (['pending', 'approved', 'rejected', 'paid'].includes(req.query.status)) filter.status = req.query.status;
    const [requests, total] = await Promise.all([
      WithdrawalRequest.find(filter).populate('member', 'name email memberId status')
        .populate('reviewedBy', 'name email').sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      WithdrawalRequest.countDocuments(filter)
    ]);
    return res.json({
      success: true,
      data: requests,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) }
    });
  } catch (err) {
    return error(res, 500, 'Unable to load withdrawal requests.', err.message);
  }
};

const reviewWithdrawalRequest = async (req, res) => {
  try {
    const { action, reason, paymentReference } = req.body;
    if (!['approve', 'reject', 'pay'].includes(action)) return error(res, 400, 'Action must be approve, reject or pay.');
    if (action === 'reject' && !reason?.trim()) return error(res, 400, 'A rejection reason is required.');
    if (action === 'pay' && !paymentReference?.trim()) return error(res, 400, 'A payment reference is required.');

    if (action === 'reject') {
      const request = await WithdrawalRequest.findOneAndUpdate(
        { _id: req.params.id, status: 'pending' },
        {
          status: 'rejected',
          reason: reason.trim(),
          reviewedBy: req.user.userId,
          reviewedAt: new Date()
        },
        { new: true, runValidators: true }
      );
      if (!request) return error(res, 409, 'Withdrawal request is not pending.');
      return res.json({ success: true, message: 'Withdrawal request rejected.', data: request });
    }

    const session = await mongoose.startSession();
    let result;
    try {
      await session.withTransaction(async () => {
        const request = await WithdrawalRequest.findOne({ _id: req.params.id }).session(session);
        if (!request) throw new Error('Withdrawal request not found.');
        if (action === 'approve') {
          if (request.status !== 'pending') throw new Error('Withdrawal request is not pending.');
          const balance = await balanceFor(request.member, session);
          if (request.amount > balance) throw new Error('Insufficient available balance.');
          request.status = 'approved';
          request.availableBalance = balance;
          request.reviewedBy = req.user.userId;
          request.reviewedAt = new Date();
          await request.save({ session });
          await Transaction.create([{
            transactionId: `WD-${request.requestId}`,
            category: 'WITHDRAWAL',
            direction: 'DEBIT',
            status: 'PENDING',
            member: request.member,
            amount: request.amount,
            description: 'Withdrawal approved and pending payment',
            idempotencyKey: `withdrawal-${request.requestId}`,
            admin: req.user.userId
          }], { session });
          result = request;
        } else {
          if (request.status !== 'approved') throw new Error('Withdrawal request is not approved.');
          const transaction = await Transaction.findOne({
            transactionId: `WD-${request.requestId}`,
            status: 'PENDING'
          }).session(session);
          if (!transaction) throw new Error('Pending withdrawal transaction not found.');
          transaction.status = 'COMPLETED';
          transaction.reference = paymentReference.trim();
          await transaction.save({ session });
          request.status = 'paid';
          request.paymentReference = paymentReference.trim();
          request.paidAt = new Date();
          await request.save({ session });
          result = request;
        }
      });
    } finally {
      await session.endSession();
    }
    return res.json({
      success: true,
      message: action === 'approve' ? 'Withdrawal approved.' : 'Withdrawal marked paid.',
      data: result
    });
  } catch (err) {
    const conflict = /not pending|not approved|Insufficient|not found/.test(err.message);
    return error(res, conflict ? 409 : 500, conflict ? err.message : 'Unable to review withdrawal request.', err.message);
  }
};

const listPins = async (req, res) => {
  try {
    const { page, limit, skip } = pagination(req);
    const filter = {};
    if (['unused', 'assigned', 'used'].includes(req.query.status)) filter.status = req.query.status;
    const [pins, total] = await Promise.all([
      Pin.find(filter).populate('assignedMember', 'name email memberId')
        .populate('generatedBy', 'name email').sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Pin.countDocuments(filter)
    ]);
    return res.json({
      success: true,
      data: pins,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) }
    });
  } catch (err) {
    return error(res, 500, 'Unable to load PIN inventory.', err.message);
  }
};

const generatePins = async (req, res) => {
  try {
    const count = Number.parseInt(req.body.count, 10) || 1;
    if (count < 1 || count > 100) return error(res, 400, 'Count must be between 1 and 100.');
    const pins = [];
    for (let index = 0; index < count; index += 1) {
      let created = false;
      while (!created) {
        const code = crypto.randomBytes(6).toString('hex').toUpperCase();
        try {
          pins.push(await Pin.create({ pinCode: code, generatedBy: req.user.userId }));
          created = true;
        } catch (err) {
          if (err.code !== 11000) throw err;
        }
      }
    }
    return res.status(201).json({ success: true, message: `${pins.length} PIN(s) generated.`, data: pins });
  } catch (err) {
    return error(res, 500, 'Unable to generate PINs.', err.message);
  }
};

const assignPin = async (req, res) => {
  try {
    const identifier = req.body.memberId?.trim();
    if (!identifier) return error(res, 400, 'A member identifier is required.');
    const memberFilter = mongoose.isValidObjectId(identifier)
      ? { _id: identifier, role: 'member' }
      : { memberId: identifier, role: 'member' };
    const member = await User.findOne(memberFilter).select('name memberId');
    if (!member) return error(res, 404, 'Member not found.');
    const pin = await Pin.findOneAndUpdate(
      { _id: req.params.id, status: 'unused' },
      {
        status: 'assigned',
        assignedMember: member._id,
        $push: {
          assignmentHistory: {
            member: member._id,
            assignedBy: req.user.userId,
            assignedAt: new Date()
          }
        }
      },
      { new: true, runValidators: true }
    );
    if (!pin) return error(res, 409, 'PIN is not available.');
    return res.json({ success: true, message: 'PIN assigned.', data: pin });
  } catch (err) {
    return error(res, 500, 'Unable to assign PIN.', err.message);
  }
};

const buildReports = async (query) => {
  const range = rangeFilter(query.from, query.to);
  const memberIds = await User.find({ role: 'member' }).select('_id').lean();
  const memberObjectIds = memberIds.map((member) => member._id);
  const [memberSummary, transactionSummary, pendingPayments, pendingWithdrawals, memberRows, placementRecords] = await Promise.all([
    User.aggregate([
      { $match: { role: 'member', ...range } },
      { $group: { _id: '$status', count: { $sum: 1 } } }
    ]),
    Transaction.aggregate([
      { $match: { ...range, member: { $in: memberObjectIds }, status: 'COMPLETED' } },
      { $group: { _id: '$category', total: { $sum: '$amount' }, count: { $sum: 1 } } }
    ]),
    PaymentRequest.aggregate([
      { $match: { status: 'pending', ...range } },
      { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } }
    ]),
    WithdrawalRequest.aggregate([
      { $match: { status: 'pending', ...range } },
      { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } }
    ]),
    User.find({ role: 'member', ...range })
      .select('_id')
      .lean(),
    User.find({ role: 'member' })
      .select('_id placementParent placementSide')
      .lean()
  ]);
  const members = Object.fromEntries(memberSummary.map((item) => [item._id, item.count]));
  const transactions = Object.fromEntries(transactionSummary.map((item) => [item._id, item]));
  const total = memberSummary.reduce((sum, item) => sum + item.count, 0);
  const memberLevels = {};
  memberRows.forEach((member) => {
    const level = calculateMemberLevel(placementRecords, member._id);
    memberLevels[level] = (memberLevels[level] || 0) + 1;
  });
  return {
    totalMembers: total,
    newRegistrations: total,
    activeMembers: members.active || 0,
    suspendedMembers: members.suspended || 0,
    memberLevels,
    directReferralCommissions: transactions.DIRECT_REFERRAL || { total: 0, count: 0 },
    binaryCommissions: transactions.BINARY_PAIR || { total: 0, count: 0 },
    levelBonuses: transactions.LEVEL_BONUS || { total: 0, count: 0 },
    payments: transactions.PAYMENT || { total: 0, count: 0 },
    withdrawals: transactions.WITHDRAWAL || { total: 0, count: 0 },
    pendingLiabilities: {
      payments: pendingPayments[0] || { total: 0, count: 0 },
      withdrawals: pendingWithdrawals[0] || { total: 0, count: 0 }
    }
  };
};

const reports = async (req, res) => {
  try {
    return res.json({ success: true, data: await buildReports(req.query) });
  } catch (err) {
    return error(res, 500, 'Unable to load reports.', err.message);
  }
};

const exportReports = async (req, res) => {
  try {
    const data = await buildReports(req.query);
    return csv(res, 'report.csv', ['metric', 'value'], [
      { metric: 'Total members', value: data.totalMembers },
      { metric: 'New registrations', value: data.newRegistrations },
      { metric: 'Active members', value: data.activeMembers },
      { metric: 'Suspended members', value: data.suspendedMembers },
      ...Object.entries(data.memberLevels).map(([level, count]) => ({
        metric: `Level ${level} members`,
        value: count
      })),
      { metric: 'Direct referral commissions', value: data.directReferralCommissions.total },
      { metric: 'Binary commissions', value: data.binaryCommissions.total },
      { metric: 'Level bonuses', value: data.levelBonuses.total },
      { metric: 'Payments', value: data.payments.total },
      { metric: 'Withdrawals', value: data.withdrawals.total },
      { metric: 'Pending payment liabilities', value: data.pendingLiabilities.payments.total },
      { metric: 'Pending withdrawal liabilities', value: data.pendingLiabilities.withdrawals.total }
    ]);
  } catch (err) {
    return error(res, 500, 'Unable to export report.', err.message);
  }
};

const profile = async (req, res) => {
  try {
    const admin = await User.findById(req.user.userId).select('name email role status createdAt');
    if (!admin) return error(res, 404, 'Administrator not found.');
    return res.json({ success: true, data: admin });
  } catch (err) {
    return error(res, 500, 'Unable to load profile.', err.message);
  }
};

const updateProfile = async (req, res) => {
  try {
    const name = req.body.name?.trim();
    const email = req.body.email?.trim().toLowerCase();
    if (!name || !email) return error(res, 400, 'Name and email are required.');
    const admin = await User.findByIdAndUpdate(
      req.user.userId,
      { name, email },
      { new: true, runValidators: true }
    ).select('name email role status');
    return res.json({ success: true, message: 'Profile updated.', data: admin });
  } catch (err) {
    if (err.code === 11000) return error(res, 409, 'Email is already in use.');
    return error(res, 500, 'Unable to update profile.', err.message);
  }
};

const changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword || newPassword.length < 12) {
      return error(res, 400, 'Current password and a 12-character new password are required.');
    }
    const admin = await User.findById(req.user.userId).select('+password');
    if (!admin || !(await bcrypt.compare(currentPassword, admin.password))) {
      return error(res, 401, 'Current password is incorrect.');
    }
    admin.password = await bcrypt.hash(newPassword, 12);
    await admin.save();
    return res.json({ success: true, message: 'Password changed successfully.' });
  } catch (err) {
    return error(res, 500, 'Unable to change password.', err.message);
  }
};

const deleteMember = async (req, res) => {
  const { id } = req.params;

  if (!mongoose.isValidObjectId(id)) {
    return error(res, 400, 'Invalid member identifier.');
  }

  const session = await mongoose.startSession();

  try {
    let deletedMember;
    let cleanup = {};

    await session.withTransaction(async () => {
      const member = await User.findOne({
        _id: id,
        role: 'member',
        memberId: { $ne: 'BCM2E2F7512E0' }
      }).session(session);

      if (!member) {
        const exists = await User.exists({ _id: id }).session(session);
        throw new Error(exists
          ? 'This account cannot be deleted.'
          : 'Member not found.');
      }

      // Never delete a member who still has direct network dependents.
      const [sponsoredMembers, placementChildren] = await Promise.all([
        User.countDocuments({ role: 'member', sponsor: member._id }).session(session),
        User.countDocuments({ role: 'member', placementParent: member._id }).session(session)
      ]);

      if (sponsoredMembers || placementChildren) {
        throw new Error(
          `Deletion blocked: this member has ${sponsoredMembers} sponsored member(s) and ${placementChildren} placement child(ren). Reassign those relationships first.`
        );
      }

      const memberId = member._id;

      const [
        transactions,
        payments,
        withdrawals,
        kyc,
        sequences
      ] = await Promise.all([
        Transaction.deleteMany({ member: memberId }, { session }),
        PaymentRequest.deleteMany({ member: memberId }, { session }),
        WithdrawalRequest.deleteMany({ member: memberId }, { session }),
        KycApplication.deleteMany({ member: memberId }, { session }),
        SponsorPlacementSequence.deleteMany({ sponsor: memberId }, { session })
      ]);

      // Preserve other members' transactions, but remove this member
      // as a recipient so no dangling User reference remains.
      await Transaction.updateMany(
        { recipient: memberId },
        { $unset: { recipient: 1 } },
        { session }
      );

      // Return assigned PINs to inventory and remove this member's history.
      const pinResult = await Pin.updateMany(
        {
          $or: [
            { assignedMember: memberId },
            { 'assignmentHistory.member': memberId }
          ]
        },
        {
          $set: { status: 'unused', assignedMember: null },
          $pull: { assignmentHistory: { member: memberId } }
        },
        { session }
      );

      // A PIN generated by this member cannot retain a required
      // generatedBy reference to an account that no longer exists.
      const generatedPins = await Pin.deleteMany(
        { generatedBy: memberId },
        { session }
      );

      deletedMember = {
        name: member.name,
        memberId: member.memberId
      };

      cleanup = {
        transactions: transactions.deletedCount,
        paymentRequests: payments.deletedCount,
        withdrawalRequests: withdrawals.deletedCount,
        kycApplications: kyc.deletedCount,
        placementSequences: sequences.deletedCount,
        pinsUpdated: pinResult.modifiedCount,
        generatedPinsDeleted: generatedPins.deletedCount
      };

      await User.deleteOne({ _id: memberId, role: 'member' }, { session });
    });

    return res.json({
      success: true,
      message: `${deletedMember.name} was permanently deleted.`,
      data: { member: deletedMember, cleanup }
    });
  } catch (err) {
    const status =
      err.message === 'Member not found.' ? 404 :
      err.message === 'This account cannot be deleted.' ||
      err.message.startsWith('Deletion blocked:') ? 409 : 500;

    return error(
      res,
      status,
      status === 500 ? 'Unable to delete member.' : err.message
    );
  } finally {
    await session.endSession();
  }
};
const resetSonaRewards = async (req, res) => {
  const session = await mongoose.startSession();

  try {
    let deletedCount = 0;

    await session.withTransaction(async () => {
      // Find Sona's member account
      const sona = await User.findOne({
        memberId: 'BCM2E2F7512E0',
        role: 'member'
      })
        .select('_id name memberId')
        .session(session);

      if (!sona) {
        throw new Error('Sona account not found.');
      }

      // Delete all commission transactions belonging to Sona,
      // regardless of whether they are pending or completed.
      const result = await Transaction.deleteMany(
        {
          member: sona._id,
          category: {
            $in: [
              'DIRECT_REFERRAL',
              'BINARY_PAIR',
              'LEVEL_BONUS'
            ]
          }
        },
        { session }
      );

      deletedCount = result.deletedCount || 0;

      // Record the reset in the admin audit log
      await audit({
        adminId: req.user.userId,
        memberId: sona._id,
        action: 'member.rewards.reset',
        previousValue: {
          deletedCommissionTransactions: deletedCount,
          categories: [
            'DIRECT_REFERRAL',
            'BINARY_PAIR',
            'LEVEL_BONUS'
          ]
        },
        newValue: {
          commissionBalanceReset: true
        },
        session
      });
    });

    return res.json({
      success: true,
      message: "Sona's commission history has been reset.",
      data: {
        memberId: 'BCM2E2F7512E0',
        deletedTransactions: deletedCount
      }
    });

  } catch (err) {
    const status =
      err.message === 'Sona account not found.' ? 404 : 500;

    return error(
      res,
      status,
      status === 404
        ? err.message
        : 'Unable to reset Sona rewards.',
      status === 500 ? err.message : undefined
    );

  } finally {
    await session.endSession();
  }
};
module.exports = {
  dashboard,
  listMembers,
  memberDetails,
  updateMemberStatus,
  deleteMember,
  placementStatus,
  createMember,
  updateMemberProfile,
  updateMemberRelationships,
  listAuditLogs,
  listKyc,
  reviewKyc,
  listTransactions,
  exportTransactions,
  listPaymentRequests,
  reviewPaymentRequest,
  listWithdrawalRequests,
  reviewWithdrawalRequest,
  listPins,
  generatePins,
  assignPin,
  reports,
  exportReports,
  profile,
  updateProfile,
  changePassword,
  resetSonaRewards
};