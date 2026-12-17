const mongoose = require('mongoose');

const User = require('../models/User');
const Transaction = require('../models/Transaction');
const PaymentRequest = require('../models/PaymentRequest');
const WithdrawalRequest = require('../models/WithdrawalRequest');
const { calculateMemberLevel } = require('../services/treeService');
const { rewardFilter, summarizeRewards } = require('../services/rewardService');

const error = (res, status, message) =>
  res.status(status).json({ success: false, message });

const getIndirectReferralCount = async (directReferralIds) => {
  const indirectIds = new Set();
  const seen = new Set(directReferralIds.map((id) => id.toString()));
  let frontier = directReferralIds;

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
        indirectIds.add(id);
        next.push(child._id);
      }
    });
    frontier = next;
  }
  return indirectIds.size;
};

const dashboard = async (req, res) => {
  try {
    const member = await User.findOne({
      _id: req.user.userId,
      role: 'member'
    })
      .select('-password')
      .populate('sponsor', 'name memberId email status')
      .populate('placementParent', 'name memberId email status')
      .lean();
    if (!member) return error(res, 404, 'Member account not found.');

    const [
      directReferrals,
      placementChildren,
      transactionHistory,
      paymentHistory,
      withdrawalHistory,
      walletRows,
      placementRecords
    ] = await Promise.all([
      User.find({ role: 'member', sponsor: member._id })
        .select('_id name memberId status createdAt')
        .sort({ createdAt: 1 })
        .lean(),
      User.find({ role: 'member', placementParent: member._id })
        .select('_id name memberId status placementSide')
        .sort({ placementSide: 1 })
        .lean(),
      Transaction.find({ member: member._id })
        .sort({ createdAt: -1 })
        .limit(100)
        .lean(),
      PaymentRequest.find({ member: member._id })
        .sort({ createdAt: -1 })
        .limit(100)
        .lean(),
      WithdrawalRequest.find({ member: member._id })
        .sort({ createdAt: -1 })
        .limit(100)
        .lean(),
      Transaction.aggregate([
        {
          $match: {
            member: new mongoose.Types.ObjectId(member._id),
            status: { $in: ['COMPLETED', 'PENDING'] }
          }
        },
        {
          $group: {
            _id: null,
            balance: {
              $sum: {
                $cond: [
                  { $eq: ['$direction', 'CREDIT'] },
                  '$amount',
                  { $multiply: ['$amount', -1] }
                ]
              }
            }
          }
        }
      ]),
      User.find({ role: 'member' })
        .select('_id placementParent placementSide')
        .lean()
    ]);

    const indirectReferralCount = await getIndirectReferralCount(
      directReferrals.map((referral) => referral._id)
    );

    let binaryDownlineCount = 0;
    let frontier = [member._id.toString()];
    while (frontier.length) {
      const children = await User.find({
        role: 'member',
        placementParent: { $in: frontier }
      })
        .select('_id')
        .lean();
      binaryDownlineCount += children.length;
      frontier = children.map((child) => child._id.toString());
    }

    return res.json({
      success: true,
      data: {
        profile: {
          id: member._id,
          name: member.name,
          email: member.email,
          phone: member.phone || null,
          username: member.username || null,
          memberId: member.memberId || null,
          referralCode: member.referralCode || null,
          status: member.status,
          role: member.role,
          level: calculateMemberLevel(placementRecords, member._id),
          createdAt: member.createdAt
        },
        sponsor: member.sponsor || null,
        placementParent: member.placementParent || null,
        placementSide: member.placementSide || null,
        directReferrals,
        directReferralCount: directReferrals.length,
        indirectReferralCount,
        binaryDownlineCount,
        placementChildren,
        walletBalance: walletRows[0]?.balance || 0,
        transactionHistory,
        paymentHistory,
        withdrawalHistory
      }
    });
  } catch (err) {
    return error(res, 500, 'Unable to load member dashboard.');
  }
};

const rewards = async (req, res) => {
  try {
    const member = await User.findOne({
      _id: req.user.userId,
      role: 'member'
    })
      .select('_id')
      .lean();
    if (!member) return error(res, 404, 'Member account not found.');

    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
    const skip = (page - 1) * limit;
    const historyFilter = rewardFilter({
      memberId: member._id,
      type: req.query.type,
      status: req.query.status,
      from: req.query.from,
      to: req.query.to
    });

    const [allRewards, history, total] = await Promise.all([
      Transaction.find({
        member: member._id,
        category: { $in: ['DIRECT_REFERRAL', 'BINARY_PAIR', 'LEVEL_BONUS'] }
      })
        .select('category amount status')
        .lean(),
      Transaction.find(historyFilter)
        .select('transactionId category description amount status createdAt')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Transaction.countDocuments(historyFilter)
    ]);

    return res.json({
      success: true,
      data: {
        summary: summarizeRewards(allRewards),
        history,
        pagination: {
          page,
          limit,
          total,
          pages: Math.ceil(total / limit)
        }
      }
    });
  } catch (err) {
    return error(res, 500, 'Unable to load member rewards.');
  }
};

module.exports = { dashboard, rewards };
