
const mongoose = require('mongoose');
const Transaction = require('../models/Transaction');
const User = require('../models/User');
const { calculateMemberLevel } = require('./treeService');

const DIRECT_REFERRAL_AMOUNT = 100;
const BINARY_PAIR_AMOUNT = 100;
const LEVEL_BONUS_AMOUNT = 500;

const idOf = (value) => {
  if (!value) return null;
  if (typeof value === 'string') return value;
  if (value._id) return value._id.toString();
  return value.toString();
};

const assertMemberCanReceiveCommission = (role) => {
  if (role !== 'member') {
    throw new Error('Admin accounts cannot receive member commissions.');
  }
};

const countSponsoredInSubtree = ({ rootChildId, sponsorId, childrenByParent }) => {
  if (!rootChildId) return 0;

  const visited = new Set();
  const queue = [rootChildId];
  let count = 0;

  while (queue.length) {
    const currentId = queue.shift();

    if (!currentId || visited.has(currentId)) continue;
    visited.add(currentId);

    const children = childrenByParent.get(currentId) || [];

    children.forEach((child) => {
      const childId = idOf(child._id || child.id);
      if (childId) queue.push(childId);
    });
  }

  return { visited, count };
};

// Every two occupied positions in a row form one binary pair.
// The positions do not need to be balanced between left and right.
const calculateRowBasedBinaryQualification = ({
  memberId,
  records = []
}) => {
  const targetId = idOf(memberId);

  if (!targetId) {
    return {
      completedRows: [],
      totalPairs: 0,
      totalReward: 0
    };
  }

  const childrenByParent = new Map();

  records.forEach((record) => {
    const parentId = idOf(record.placementParent);
    const side = record.placementSide;

    if (!parentId || !['left', 'right'].includes(side)) return;

    const children = childrenByParent.get(parentId) || {
      left: null,
      right: null
    };

    children[side] = idOf(record._id || record.id);
    childrenByParent.set(parentId, children);
  });

  const visited = new Set([targetId]);
  let currentRowParents = [targetId];
  let rowNumber = 1;

  const completedRows = [];
  let totalPairs = 0;
  let totalReward = 0;

  while (currentRowParents.length > 0) {
    const nextRowNodes = [];

    for (const parentId of currentRowParents) {
      const children = childrenByParent.get(parentId);

      if (!children) continue;

      for (const childId of [children.left, children.right]) {
        if (!childId) continue;

        if (visited.has(childId)) {
          throw new Error('Circular placement relationship detected.');
        }

        visited.add(childId);
        nextRowNodes.push(childId);
      }
    }

    if (nextRowNodes.length === 0) break;

    const pairCount = Math.floor(nextRowNodes.length / 2);
    const reward = pairCount * BINARY_PAIR_AMOUNT;

    completedRows.push({
      rowNumber,
      memberCount: nextRowNodes.length,
      pairCount,
      reward
    });

    totalPairs += pairCount;
    totalReward += reward;

    currentRowParents = nextRowNodes;
    rowNumber += 1;
  }

  return {
    completedRows,
    totalPairs,
    totalReward
  };
};

const getPlacementAncestors = ({ member, records = [] }) => {
  const byId = new Map();

  records.forEach((record) => {
    const id = idOf(record._id || record.id);
    if (id) byId.set(id, record);
  });

  const ancestors = [];
  const visited = new Set();

  const selfId = idOf(member?._id || member?.id);
  if (selfId) visited.add(selfId);

  let cursor = idOf(member?.placementParent);

  while (cursor) {
    if (visited.has(cursor)) {
      throw new Error('Circular placement relationship detected.');
    }

    visited.add(cursor);

    const ancestor = byId.get(cursor);
    if (!ancestor) break;

    ancestors.push(cursor);
    cursor = idOf(ancestor.placementParent);
  }

  return ancestors;
};

const hasPersonalRecruitOnBothSides = ({
  memberId,
  records = []
}) => {
  const targetId = idOf(memberId);

  if (!targetId) return false;

  const recordsById = new Map();

  records.forEach((record) => {
    const id = idOf(record._id || record.id);
    if (id) recordsById.set(id, record);
  });

  const personalRecruits = records.filter(
    (record) => idOf(record.sponsor) === targetId
  );

  let hasLeftRecruit = false;
  let hasRightRecruit = false;

  for (const recruit of personalRecruits) {
    let currentId = idOf(recruit._id || recruit.id);
    const visited = new Set();

    while (currentId && currentId !== targetId) {
      if (visited.has(currentId)) {
        throw new Error('Circular placement relationship detected.');
      }

      visited.add(currentId);

      const current = recordsById.get(currentId);
      if (!current) break;

      const parentId = idOf(current.placementParent);

      if (parentId === targetId) {
        if (current.placementSide === 'left') {
          hasLeftRecruit = true;
        }

        if (current.placementSide === 'right') {
          hasRightRecruit = true;
        }

        break;
      }

      currentId = parentId;
    }

    if (hasLeftRecruit && hasRightRecruit) {
      return true;
    }
  }

  return false;
};

const calculateCommissionQualification = ({ memberId, records = [] }) => {
  const eligibleLevel = calculateMemberLevel(records, memberId);

  return {
    eligibleLevel,
    eligiblePairs: eligibleLevel
  };
};

const awardDirectReferral = async ({
  recruiterId,
  recruitedMemberId,
  idempotencyKey,
  session
}) => {
  if (
    !mongoose.isValidObjectId(recruiterId) ||
    !mongoose.isValidObjectId(recruitedMemberId)
  ) {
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

  if (
    !recruiter ||
    recruiter.role !== 'member' ||
    !recruitedMember ||
    recruitedMember.role !== 'member'
  ) {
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





const awardBinaryPair = async ({
  memberId,
  pairNumber,
  rowNumber = null,
  amount = BINARY_PAIR_AMOUNT,
  idempotencyKey,
  session
}) => {
  if (!mongoose.isValidObjectId(memberId)) {
    throw new Error('A valid member identifier is required.');
  }

  if (!Number.isInteger(pairNumber) || pairNumber < 1) {
    throw new Error('A positive pair number is required.');
  }

  if (!idempotencyKey) {
    throw new Error('An idempotency key is required for binary pair commission.');
  }

  const existing = await Transaction.findOne({ idempotencyKey })
    .session(session)
    .lean();

  if (existing) return existing;

  const member = await User.findById(memberId)
    .select('_id role')
    .session(session);

  if (!member || member.role !== 'member') {
    throw new Error('Binary pair commission requires a member account.');
  }

  assertMemberCanReceiveCommission(member.role);

  const isRowReward = Number.isInteger(rowNumber) && rowNumber >= 1;

  const [transaction] = await Transaction.create([{
    transactionId: `BINARY-${idempotencyKey}`,
    category: 'BINARY_PAIR',
    direction: 'CREDIT',
    status: 'COMPLETED',
    member: member._id,
    recipient: null,
    amount,
    description: isRowReward
      ? `Binary Row ${rowNumber} commission (Pair ${pairNumber})`
      : `Binary pair #${pairNumber} commission`,
    reference: isRowReward
      ? `Row ${rowNumber}, Pair ${pairNumber}`
      : `Pair ${pairNumber}`,
    idempotencyKey
  }], { session });

  return transaction;
};


// Evaluate binary pairs and award only pairs that have not
// already been paid. Supports older row-level transactions.
const evaluateAndAwardMemberRowBinary = async ({
  memberId,
  records,
  session
}) => {
  if (!mongoose.isValidObjectId(memberId)) {
    throw new Error('A valid member identifier is required.');
  }

  const memberRecords = records || await User.find({ role: 'member' })
    .select('_id sponsor placementParent placementSide')
    .session(session)
    .lean();

  const rowQualification = calculateRowBasedBinaryQualification({
    memberId,
    records: memberRecords
  });
  const personallyQualified = hasPersonalRecruitOnBothSides({
  memberId,
  records: memberRecords
});

if (!personallyQualified) {
  return {
    rowQualification,
    personalRecruitmentQualified: false,
    awardedBinaryPairs: []
  };
}
  const existingBinaryTxs = await Transaction.find({
    member: memberId,
    category: 'BINARY_PAIR',
    direction: 'CREDIT',
    status: { $in: ['COMPLETED', 'PENDING'] }
  })
    .select('amount idempotencyKey')
    .session(session)
    .lean();

  const existingByKey = new Map(
    existingBinaryTxs
      .filter((tx) => tx.idempotencyKey)
      .map((tx) => [tx.idempotencyKey, tx])
  );

  const awardedBinaryPairs = [];

  for (const row of rowQualification.completedRows) {
    const legacyRowKey =
      `binary-row-${memberId.toString()}-row-${row.rowNumber}`;

    const legacyRowTransaction = existingByKey.get(legacyRowKey);

    // Older code paid one transaction for an entire row.
    // Preserve that payment when calculating already-paid pairs.
    const legacyPaidPairs = legacyRowTransaction
      ? Math.floor(
          (Number(legacyRowTransaction.amount) || 0) /
          BINARY_PAIR_AMOUNT
        )
      : 0;

    for (let pairIndex = 1; pairIndex <= row.pairCount; pairIndex += 1) {
      const pairIdempotencyKey =
        `binary-row-${memberId.toString()}-row-${row.rowNumber}-pair-${pairIndex}`;

      const alreadyPaid =
        existingByKey.has(pairIdempotencyKey) ||
        pairIndex <= legacyPaidPairs;

      if (alreadyPaid) continue;

      const tx = await awardBinaryPair({
        memberId,
        pairNumber: pairIndex,
        rowNumber: row.rowNumber,
        amount: BINARY_PAIR_AMOUNT,
        idempotencyKey: pairIdempotencyKey,
        session
      });

      awardedBinaryPairs.push(tx);
      existingByKey.set(pairIdempotencyKey, tx);
    }
  }

  return {
    rowQualification,
    personalRecruitmentQualified: true,
    awardedBinaryPairs
  };
};

const awardLevelBonus = async ({
  memberId,
  level,
  idempotencyKey,
  session
}) => {
  if (!mongoose.isValidObjectId(memberId)) {
    throw new Error('A valid member identifier is required.');
  }

  if (!Number.isInteger(level) || level < 1) {
    throw new Error('A positive level is required.');
  }

  if (!idempotencyKey) {
    throw new Error('An idempotency key is required for level bonus.');
  }

  const existing = await Transaction.findOne({ idempotencyKey })
    .session(session)
    .select('_id')
    .lean();

  if (existing) {
    return Transaction.findById(existing._id).session(session).lean();
  }

  const member = await User.findById(memberId)
    .select('_id role')
    .session(session);

  if (!member || member.role !== 'member') {
    throw new Error('Level bonus requires a member account.');
  }

  assertMemberCanReceiveCommission(member.role);

  const [transaction] = await Transaction.create([{
    transactionId: `LEVEL-${idempotencyKey}`,
    category: 'LEVEL_BONUS',
    direction: 'CREDIT',
    status: 'COMPLETED',
    member: member._id,
    recipient: null,
    amount: LEVEL_BONUS_AMOUNT,
    description: `Level ${level} achievement bonus`,
    reference: `Level ${level}`,
    idempotencyKey
  }], { session });

  return transaction;
};

const evaluateAndAwardSponsorLevelBonuses = async ({
  sponsorId,
  records,
  session
}) => {
  if (!sponsorId) {
    return {
      qualification: calculateCommissionQualification({
        memberId: null,
        records: []
      }),     
      awardedLevelBonuses: []
    };
  }

  if (!mongoose.isValidObjectId(sponsorId)) {
    throw new Error('A valid sponsor identifier is required.');
  }

  const [memberRecords, existingLevelCount] = await Promise.all([
    records
      ? Promise.resolve(records)
      : User.find({ role: 'member' })
          .select('_id sponsor placementParent placementSide')
          .session(session)
          .lean(),

    Transaction.countDocuments({
      member: sponsorId,
      category: 'LEVEL_BONUS',
      direction: 'CREDIT',
      status: { $in: ['COMPLETED', 'PENDING'] }
    }).session(session)
  ]);

  const qualification = calculateCommissionQualification({
    memberId: sponsorId,
    records: memberRecords
  });
  const personallyQualified = hasPersonalRecruitOnBothSides({
  memberId: sponsorId,
  records: memberRecords
});

if (!personallyQualified) {
  return {
    qualification,
    personalRecruitmentQualified: false,
    awardedLevelBonuses: []
  };
}

  const awardedLevelBonuses = [];

  for (
    let level = existingLevelCount + 1;
    level <= qualification.eligibleLevel;
    level += 1
  ) {
    const tx = await awardLevelBonus({
      memberId: sponsorId,
      level,
      idempotencyKey: `level-bonus-${sponsorId.toString()}-level-${level}`,
      session
    });

    awardedLevelBonuses.push(tx);
  }

  return {
    qualification,
    awardedLevelBonuses
  };
};

const evaluateAndAwardSponsorCommissions = async ({
  sponsorId,
  session
}) => {
  if (!sponsorId) {
    return {
      qualification: calculateCommissionQualification({
        memberId: null,
        records: []
      }),
      rowQualification: calculateRowBasedBinaryQualification({
        memberId: null,
        records: []
      }),
      awardedBinaryPairs: [],
      awardedLevelBonuses: []
    };
  }

  if (!mongoose.isValidObjectId(sponsorId)) {
    throw new Error('A valid sponsor identifier is required.');
  }

  const records = await User.find({ role: 'member' })
    .select('_id sponsor placementParent placementSide')
    .session(session)
    .lean();

  const [binaryResult, levelResult] = await Promise.all([
    evaluateAndAwardMemberRowBinary({
      memberId: sponsorId,
      records,
      session
    }),

    evaluateAndAwardSponsorLevelBonuses({
      sponsorId,
      records,
      session
    })
  ]);

  return {
    qualification: levelResult.qualification,
    rowQualification: binaryResult.rowQualification,
    awardedBinaryPairs: binaryResult.awardedBinaryPairs,
    awardedLevelBonuses: levelResult.awardedLevelBonuses
  };
};

const evaluateAncestorsCommissions = async ({
  ancestorIds = [],
  records,
  session
}) => {
  const uniqueAncestors = [
    ...new Set(ancestorIds.map((id) => idOf(id)).filter(Boolean))
  ];

  const awardedBinaryPairs = [];
  const awardedLevelBonuses = [];

  for (const ancestorId of uniqueAncestors) {
    const [
      { awardedBinaryPairs: ancestorPairs },
      { awardedLevelBonuses: ancestorLevels }
    ] = await Promise.all([
      evaluateAndAwardMemberRowBinary({
        memberId: ancestorId,
        records,
        session
      }),

      evaluateAndAwardSponsorLevelBonuses({
        sponsorId: ancestorId,
        records,
        session
      })
    ]);

    awardedBinaryPairs.push(...ancestorPairs);
    awardedLevelBonuses.push(...ancestorLevels);
  }

  return {
    ancestorsEvaluated: uniqueAncestors,
    awardedBinaryPairs,
    awardedLevelBonuses
  };
};


const evaluateCommissionsForNewMember = async ({
  member,
  sponsor,
  session
}) => {
  const records = await User.find({ role: 'member' })
    .select('_id sponsor placementParent placementSide')
    .session(session)
    .lean();

  const placementAncestors = getPlacementAncestors({
    member,
    records
  });

  const sponsorId = idOf(sponsor?._id || sponsor?.id);

  // Evaluate both placement ancestors and personal sponsor.
  const affectedMembers = [
    ...new Set([
      ...placementAncestors,
      ...(sponsorId ? [sponsorId] : [])
    ])
  ];

  return evaluateAncestorsCommissions({
    ancestorIds: affectedMembers,
    records,
    session
  });
};


const evaluateCommissionsForPlacementUpdate = async ({
  member,
  previousPlacementParentId = null,
  session
}) => {
  const records = await User.find({ role: 'member' })
    .select('_id sponsor placementParent placementSide')
    .session(session)
    .lean();

  const oldAncestors = previousPlacementParentId
    ? getPlacementAncestors({
        member: {
          _id: member?._id || member?.id,
          placementParent: previousPlacementParentId
        },
        records
      })
    : [];

  const newAncestors = getPlacementAncestors({
    member,
    records
  });

  return evaluateAncestorsCommissions({
    ancestorIds: [...oldAncestors, ...newAncestors],
    records,
    session
  });
};

module.exports = {
  DIRECT_REFERRAL_AMOUNT,
  BINARY_PAIR_AMOUNT,
  LEVEL_BONUS_AMOUNT,
  assertMemberCanReceiveCommission,
  calculateRowBasedBinaryQualification,
  getPlacementAncestors,
  calculateCommissionQualification,
  awardDirectReferral,
  awardBinaryPair,
  awardLevelBonus,
  evaluateAndAwardMemberRowBinary,
  evaluateAndAwardSponsorLevelBonuses,
  evaluateAndAwardSponsorCommissions,
  evaluateAncestorsCommissions,
  evaluateCommissionsForNewMember,
  evaluateCommissionsForPlacementUpdate,
  hasPersonalRecruitOnBothSides
};
