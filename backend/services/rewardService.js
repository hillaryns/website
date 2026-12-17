const mongoose = require('mongoose');

const REWARD_CATEGORIES = ['DIRECT_REFERRAL', 'BINARY_PAIR', 'LEVEL_BONUS'];

const rewardFilter = ({
  memberId,
  type,
  status,
  from,
  to
}) => {
  const filter = {
    member: new mongoose.Types.ObjectId(memberId),
    category: { $in: REWARD_CATEGORIES }
  };
  if (REWARD_CATEGORIES.includes(type)) filter.category = type;
  if (['PENDING', 'COMPLETED', 'FAILED', 'REJECTED'].includes(status)) {
    filter.status = status;
  }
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

const summarizeRewards = (transactions) => {
  const summary = {
    totalEarned: 0,
    pending: 0,
    paid: 0,
    directReferral: 0,
    binaryPair: 0,
    levelBonus: 0
  };

  transactions.forEach((transaction) => {
    const amount = Number(transaction.amount) || 0;
    if (transaction.status === 'COMPLETED') {
      summary.totalEarned += amount;
      summary.paid += amount;
    } else if (transaction.status === 'PENDING') {
      summary.totalEarned += amount;
      summary.pending += amount;
    }

    if (['COMPLETED', 'PENDING'].includes(transaction.status)) {
      if (transaction.category === 'DIRECT_REFERRAL') summary.directReferral += amount;
      if (transaction.category === 'BINARY_PAIR') summary.binaryPair += amount;
      if (transaction.category === 'LEVEL_BONUS') summary.levelBonus += amount;
    }
  });

  return summary;
};

module.exports = {
  REWARD_CATEGORIES,
  rewardFilter,
  summarizeRewards
};
