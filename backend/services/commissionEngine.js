const mongoose = require('mongoose');
const Transaction = require('../models/Transaction');
const User = require('../models/User');

const DIRECT_REFERRAL_AMOUNT = 100;

const assertMemberCanReceiveCommission = (role) => {
  if (role !== 'member') {
    throw new Error('Admin accounts cannot receive member commissions.');
  }
};

const awardDirectReferral = async ({
  recruiterId,
  recruitedMemberId,
  idempotencyKey,
  session
}) => {
  if (!mongoose.isValidObjectId(recruiterId) || !mongoose.isValidObjectId(recruitedMemberId)) {
    throw new Error('Valid recruiter and recruited member identifiers are required.');
  }
  if (!idempotencyKey) {
    throw new Error('An idempotency key is required for direct referral commission.');
  }

  const existing = await Transaction.findOne({ idempotencyKey })
    .session(session)
    .select('_id')
    .lean();
  if (existing) {
    return Transaction.findById(existing._id).session(session).lean();
  }

  const [recruiter, recruitedMember] = await Promise.all([
    User.findById(recruiterId).select('_id role').session(session),
    User.findById(recruitedMemberId).select('_id role').session(session)
  ]);
  if (!recruiter || recruiter.role !== 'member' || !recruitedMember || recruitedMember.role !== 'member') {
    throw new Error('Direct referral commission requires two member accounts.');
  }
  assertMemberCanReceiveCommission(recruiter.role);

  const [transaction] = await Transaction.create([{
    transactionId: `DIRECT-${idempotencyKey}`,
    category: 'DIRECT_REFERRAL',
    direction: 'CREDIT',
    status: 'COMPLETED',
    member: recruiter._id,
    recipient: recruitedMember._id,
    amount: DIRECT_REFERRAL_AMOUNT,
    description: 'Direct referral commission',
    idempotencyKey
  }], { session });
  return transaction;
};

module.exports = {
  DIRECT_REFERRAL_AMOUNT,
  assertMemberCanReceiveCommission,
  awardDirectReferral
};
