const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

const Transaction = require('../models/Transaction');
const User = require('../models/User');
const {
  awardDirectReferral,
  calculateCommissionQualification,
  evaluateAndAwardSponsorCommissions
} = require('../services/commissionEngine');
const { calculateMemberLevel } = require('../services/treeService');

test('awardDirectReferral creates exactly one ₹100 direct commission', async (t) => {
  const recruiterId = new mongoose.Types.ObjectId();
  const recruitedMemberId = new mongoose.Types.ObjectId();
  const idempotencyKey = `direct-referral-${recruitedMemberId}`;
  let created;

  t.mock.method(Transaction, 'findOne', () => {
    const query = {
      session() { return query; },
      select() { return query; },
      lean: async () => null
    };
    return query;
  });
  t.mock.method(User, 'findById', (id) => {
    const query = {
      select() { return query; },
      session() { return query; },
      then(resolve) { resolve({ _id: id, role: 'member' }); }
    };
    return query;
  });
  t.mock.method(Transaction, 'create', async (records) => {
    created = records[0];
    return [{
      _id: new mongoose.Types.ObjectId(),
      ...created
    }];
  });

  const transaction = await awardDirectReferral({
    recruiterId,
    recruitedMemberId,
    idempotencyKey,
    session: null
  });

  assert.equal(transaction.category, 'DIRECT_REFERRAL');
  assert.equal(transaction.amount, 100);
  assert.equal(transaction.member.toString(), recruiterId.toString());
  assert.equal(transaction.recipient.toString(), recruitedMemberId.toString());
  assert.equal(transaction.idempotencyKey, idempotencyKey);
  assert.equal(created.status, 'COMPLETED');
});

test('awardDirectReferral returns the same existing transaction on duplicate calls', async (t) => {
  const recruiterId = new mongoose.Types.ObjectId();
  const recruitedMemberId = new mongoose.Types.ObjectId();
  const idempotencyKey = `direct-referral-${recruitedMemberId}`;
  const existingId = new mongoose.Types.ObjectId();
  const existingTransaction = {
    _id: existingId,
    transactionId: `DIRECT-${idempotencyKey}`,
    idempotencyKey
  };
  let createCalled = false;

  t.mock.method(Transaction, 'findOne', () => {
    const query = {
      session() { return query; },
      select() { return query; },
      lean: async () => ({ _id: existingId })
    };
    return query;
  });
  t.mock.method(Transaction, 'findById', () => {
    const query = {
      session() { return query; },
      lean: async () => existingTransaction
    };
    return query;
  });
  t.mock.method(Transaction, 'create', async () => {
    createCalled = true;
    throw new Error('Duplicate commission must not create another transaction.');
  });

  const first = await awardDirectReferral({
    recruiterId,
    recruitedMemberId,
    idempotencyKey,
    session: null
  });
  const second = await awardDirectReferral({
    recruiterId,
    recruitedMemberId,
    idempotencyKey,
    session: null
  });

  assert.equal(first._id.toString(), existingId.toString());
  assert.equal(second._id.toString(), existingId.toString());
  assert.equal(createCalled, false);
});

test('structural row qualification for Cyon and Sona (Row 1 complete, Row 2 incomplete = Level 1)', () => {
  const sona = new mongoose.Types.ObjectId();
  const cyon = new mongoose.Types.ObjectId();
  const apple = new mongoose.Types.ObjectId();
  const lays = new mongoose.Types.ObjectId();
  const maggie = new mongoose.Types.ObjectId();
  const red = new mongoose.Types.ObjectId();

  // Sona: Row 1 complete (Cyon, Apple); Row 2 incomplete (Lays, Maggie, Apple's 2 slots vacant) -> Level 1
  const recordsStage1 = [
    { _id: sona, sponsor: null, placementParent: null, placementSide: null },
    { _id: cyon, sponsor: sona, placementParent: sona, placementSide: 'left' },
    { _id: apple, sponsor: sona, placementParent: sona, placementSide: 'right' },
    { _id: lays, sponsor: sona, placementParent: cyon, placementSide: 'left' },
    { _id: maggie, sponsor: cyon, placementParent: cyon, placementSide: 'right' }
  ];

  assert.equal(calculateMemberLevel(recordsStage1, cyon), 1);
  assert.equal(calculateCommissionQualification({ memberId: cyon, records: recordsStage1 }).eligibleLevel, 1);

  assert.equal(calculateMemberLevel(recordsStage1, sona), 1);
  assert.equal(calculateCommissionQualification({ memberId: sona, records: recordsStage1 }).eligibleLevel, 1);

  const recordsStage2 = [
    ...recordsStage1,
    { _id: red, sponsor: cyon, placementParent: lays, placementSide: 'left' }
  ];

  assert.equal(calculateMemberLevel(recordsStage2, sona), 1);
  assert.equal(calculateCommissionQualification({ memberId: sona, records: recordsStage2 }).eligibleLevel, 1);
});

test('both-side qualification awards ₹100 BINARY_PAIR and ₹500 LEVEL_BONUS once and prevents duplicates', async (t) => {
  const sona = new mongoose.Types.ObjectId();
  const cyon = new mongoose.Types.ObjectId();
  const lays = new mongoose.Types.ObjectId();
  const maggie = new mongoose.Types.ObjectId();
  const red = new mongoose.Types.ObjectId();

  const records = [
    { _id: sona, role: 'member', sponsor: null, placementParent: null, placementSide: null },
    { _id: cyon, role: 'member', sponsor: sona, placementParent: sona, placementSide: 'left' },
    { _id: lays, role: 'member', sponsor: sona, placementParent: cyon, placementSide: 'left' },
    { _id: maggie, role: 'member', sponsor: cyon, placementParent: cyon, placementSide: 'right' },
    { _id: red, role: 'member', sponsor: cyon, placementParent: lays, placementSide: 'left' }
  ];

  const txStore = [];

  t.mock.method(User, 'find', () => {
    const query = {
      select() { return query; },
      session() { return query; },
      lean: async () => records
    };
    return query;
  });

  t.mock.method(User, 'findById', (id) => {
    const query = {
      select() { return query; },
      session() { return query; },
      then(resolve) {
        const found = records.find((r) => r._id.toString() === id.toString());
        resolve(found || null);
      }
    };
    return query;
  });

  t.mock.method(Transaction, 'countDocuments', (filter) => {
    const query = {
      session() { return query; },
      then(resolve) {
        const count = txStore.filter(
          (tx) => tx.member.toString() === filter.member.toString() && tx.category === filter.category
        ).length;
        resolve(count);
      }
    };
    return query;
  });

  t.mock.method(Transaction, 'find', (filter) => {
    const query = {
      select() { return query; },
      session() { return query; },
      lean: async () => txStore.filter(
        (tx) => tx.member.toString() === filter.member.toString() && tx.category === filter.category
      )
    };
    return query;
  });

  t.mock.method(Transaction, 'findOne', (filter) => {
    const query = {
      session() { return query; },
      select() { return query; },
      lean: async () => txStore.find((tx) => tx.idempotencyKey === filter.idempotencyKey) || null
    };
    return query;
  });

  t.mock.method(Transaction, 'create', async (docs) => {
    const doc = { _id: new mongoose.Types.ObjectId(), ...docs[0] };
    txStore.push(doc);
    return [doc];
  });

  // First evaluation for Cyon awards 1 BINARY_PAIR (₹100) and 1 LEVEL_BONUS (₹500)
  const firstRun = await evaluateAndAwardSponsorCommissions({ sponsorId: cyon, session: null });
  assert.equal(firstRun.awardedBinaryPairs.length, 1);
  assert.equal(firstRun.awardedBinaryPairs[0].amount, 100);
  assert.equal(firstRun.awardedBinaryPairs[0].category, 'BINARY_PAIR');
  assert.equal(firstRun.awardedLevelBonuses.length, 1);
  assert.equal(firstRun.awardedLevelBonuses[0].amount, 500);
  assert.equal(firstRun.awardedLevelBonuses[0].category, 'LEVEL_BONUS');

  // Re-evaluating Cyon must NOT award duplicate pair or level
  const secondRun = await evaluateAndAwardSponsorCommissions({ sponsorId: cyon, session: null });
  assert.equal(secondRun.awardedBinaryPairs.length, 0);
  assert.equal(secondRun.awardedLevelBonuses.length, 0);
  assert.equal(txStore.length, 2);

  // Evaluating Lays independently yields 0 pairs and does not touch Cyon
  const laysRun = await evaluateAndAwardSponsorCommissions({ sponsorId: lays, session: null });
  assert.equal(laysRun.qualification.eligiblePairs, 0);
  assert.equal(laysRun.awardedBinaryPairs.length, 0);
  assert.equal(laysRun.awardedLevelBonuses.length, 0);
  assert.equal(txStore.length, 2);
});

const setupCommissionMocks = (t, records, txStore) => {
  t.mock.method(User, 'find', () => {
    const query = {
      select() { return query; },
      session() { return query; },
      lean: async () => records
    };
    return query;
  });

  t.mock.method(User, 'findById', (id) => {
    const query = {
      select() { return query; },
      session() { return query; },
      then(resolve) {
        const found = records.find((r) => r._id.toString() === id.toString());
        resolve(found || null);
      }
    };
    return query;
  });

  t.mock.method(Transaction, 'countDocuments', (filter) => {
    const query = {
      session() { return query; },
      then(resolve) {
        const statuses = filter.status?.$in || null;
        const count = txStore.filter((tx) => (
          tx.member.toString() === filter.member.toString() &&
          tx.category === filter.category &&
          (!filter.direction || tx.direction === filter.direction) &&
          (!statuses || statuses.includes(tx.status))
        )).length;
        resolve(count);
      }
    };
    return query;
  });

  t.mock.method(Transaction, 'find', (filter) => {
    const query = {
      select() { return query; },
      session() { return query; },
      lean: async () => {
        const statuses = filter.status?.$in || null;
        return txStore.filter((tx) => (
          tx.member.toString() === filter.member.toString() &&
          tx.category === filter.category &&
          (!filter.direction || tx.direction === filter.direction) &&
          (!statuses || statuses.includes(tx.status))
        ));
      }
    };
    return query;
  });

  t.mock.method(Transaction, 'findOne', (filter) => {
    const query = {
      session() { return query; },
      select() { return query; },
      lean: async () => txStore.find((tx) => tx.idempotencyKey === filter.idempotencyKey) || null
    };
    return query;
  });

  t.mock.method(Transaction, 'findById', (id) => {
    const query = {
      session() { return query; },
      lean: async () => txStore.find((tx) => tx._id.toString() === id.toString()) || null
    };
    return query;
  });

  t.mock.method(Transaction, 'create', async (docs) => {
    const input = docs[0];
    if (txStore.some((tx) => tx.idempotencyKey === input.idempotencyKey)) {
      const err = new Error('E11000 duplicate key error on idempotencyKey');
      err.code = 11000;
      throw err;
    }
    const doc = { _id: new mongoose.Types.ObjectId(), ...input };
    txStore.push(doc);
    return [doc];
  });
};

test('two complete rows produce ₹300 binary commissions and ₹1,000 level bonuses', async (t) => {
  const sponsor = new mongoose.Types.ObjectId();
  const l1 = new mongoose.Types.ObjectId();
  const r1 = new mongoose.Types.ObjectId();
  const l2 = new mongoose.Types.ObjectId();
  const l3 = new mongoose.Types.ObjectId();
  const r2 = new mongoose.Types.ObjectId();
  const r3 = new mongoose.Types.ObjectId();

  const records = [
    { _id: sponsor, role: 'member', sponsor: null, placementParent: null, placementSide: null },
    { _id: l1, role: 'member', sponsor, placementParent: sponsor, placementSide: 'left' },
    { _id: r1, role: 'member', sponsor, placementParent: sponsor, placementSide: 'right' },
    { _id: l2, role: 'member', sponsor, placementParent: l1, placementSide: 'left' },
    { _id: l3, role: 'member', sponsor, placementParent: l1, placementSide: 'right' },
    { _id: r2, role: 'member', sponsor, placementParent: r1, placementSide: 'left' },
    { _id: r3, role: 'member', sponsor, placementParent: r1, placementSide: 'right' }
  ];
  const txStore = [];
  setupCommissionMocks(t, records, txStore);

  const result = await evaluateAndAwardSponsorCommissions({ sponsorId: sponsor, session: null });
  assert.equal(result.qualification.eligibleLevel, 2);
  assert.equal(result.awardedBinaryPairs.length, 2);
  assert.equal(result.awardedLevelBonuses.length, 2);

  const binaryTotal = txStore
    .filter((tx) => tx.category === 'BINARY_PAIR')
    .reduce((sum, tx) => sum + tx.amount, 0);
  const levelTotal = txStore
    .filter((tx) => tx.category === 'LEVEL_BONUS')
    .reduce((sum, tx) => sum + tx.amount, 0);

  assert.equal(binaryTotal, 300);
  assert.equal(levelTotal, 1000);
});

test('existing legacy Sona pair/level transactions prevent duplicate Pair 1 and Level 1 while blocking Level 2 on incomplete Row 2', async (t) => {
  const sona = new mongoose.Types.ObjectId('6b23ac22556f9eccbc8d5b4c');
  const cyon = new mongoose.Types.ObjectId('6b23af705979ba02b4e289a0');
  const apple = new mongoose.Types.ObjectId('6b23b7642f5d655099b5817c');
  const lays = new mongoose.Types.ObjectId();
  const maggie = new mongoose.Types.ObjectId();

  // Sona Row 1 complete (Cyon, Apple), Row 2 incomplete (Apple's 2 child positions vacant)
  const records = [
    { _id: sona, role: 'member', sponsor: null, placementParent: null, placementSide: null },
    { _id: cyon, role: 'member', sponsor: sona, placementParent: sona, placementSide: 'left' },
    { _id: apple, role: 'member', sponsor: sona, placementParent: sona, placementSide: 'right' },
    { _id: lays, role: 'member', sponsor: sona, placementParent: cyon, placementSide: 'left' },
    { _id: maggie, role: 'member', sponsor: cyon, placementParent: cyon, placementSide: 'right' }
  ];

  // Seed legacy Sona Pair 1 and Level 1 transactions
  const txStore = [
    {
      _id: new mongoose.Types.ObjectId('6b23d7a15bf0cfb39da004fe'),
      member: sona,
      category: 'BINARY_PAIR',
      direction: 'CREDIT',
      status: 'COMPLETED',
      amount: 100,
      idempotencyKey: `binary-pair-${sona}-${cyon}-${apple}`
    },
    {
      _id: new mongoose.Types.ObjectId('6b23d7a15bf0cfb39da004ff'),
      member: sona,
      category: 'LEVEL_BONUS',
      direction: 'CREDIT',
      status: 'COMPLETED',
      amount: 500,
      idempotencyKey: `level-bonus-${sona}-level-1`
    }
  ];
  setupCommissionMocks(t, records, txStore);

  const result = await evaluateAndAwardSponsorCommissions({ sponsorId: sona, session: null });
  assert.equal(result.qualification.eligibleLevel, 1);
  assert.equal(result.awardedBinaryPairs.length, 0);
  assert.equal(result.awardedLevelBonuses.length, 0);

  // Now fill Apple's 2 vacant Row 2 positions -> Sona reaches Level 2 and earns Row 2 (₹200) + Level 2 (₹500)
  records.push(
    { _id: new mongoose.Types.ObjectId(), role: 'member', sponsor: apple, placementParent: apple, placementSide: 'left' },
    { _id: new mongoose.Types.ObjectId(), role: 'member', sponsor: apple, placementParent: apple, placementSide: 'right' }
  );

  const resultAfterRow2 = await evaluateAndAwardSponsorCommissions({ sponsorId: sona, session: null });
  assert.equal(resultAfterRow2.qualification.eligibleLevel, 2);
  assert.equal(resultAfterRow2.awardedBinaryPairs.length, 1);
  assert.equal(resultAfterRow2.awardedBinaryPairs[0].amount, 200);
  assert.equal(resultAfterRow2.awardedLevelBonuses.length, 1);
  assert.equal(resultAfterRow2.awardedLevelBonuses[0].reference, 'Level 2');
  assert.equal(resultAfterRow2.awardedLevelBonuses[0].amount, 500);
});

test('concurrent commission evaluation prevents duplicate transactions via idempotencyKey constraint', async (t) => {
  const sponsor = new mongoose.Types.ObjectId();
  const left = new mongoose.Types.ObjectId();
  const right = new mongoose.Types.ObjectId();

  const records = [
    { _id: sponsor, role: 'member', sponsor: null, placementParent: null, placementSide: null },
    { _id: left, role: 'member', sponsor, placementParent: sponsor, placementSide: 'left' },
    { _id: right, role: 'member', sponsor, placementParent: sponsor, placementSide: 'right' }
  ];
  const txStore = [];
  setupCommissionMocks(t, records, txStore);

  // Two concurrent evaluations race before either commits: one succeeds, the other hits E11000 and retries cleanly
  const runWithRetry = async () => {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        return await evaluateAndAwardSponsorCommissions({ sponsorId: sponsor, session: null });
      } catch (err) {
        if (err.code === 11000 && attempt < 2) continue;
        throw err;
      }
    }
    throw new Error('Exhausted retries');
  };

  await Promise.all([runWithRetry(), runWithRetry()]);

  const binaryTxs = txStore.filter((tx) => tx.category === 'BINARY_PAIR');
  const levelTxs = txStore.filter((tx) => tx.category === 'LEVEL_BONUS');
  assert.equal(binaryTxs.length, 1);
  assert.equal(levelTxs.length, 1);
  assert.equal(binaryTxs[0].amount, 100);
  assert.equal(levelTxs[0].amount, 500);
});
