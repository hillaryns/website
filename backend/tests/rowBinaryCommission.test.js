const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

const User = require('../models/User');
const Transaction = require('../models/Transaction');
const {
  calculateRowBasedBinaryQualification,
  getPlacementAncestors,
  evaluateAndAwardMemberRowBinary,
  evaluateCommissionsForNewMember
} = require('../services/commissionEngine');

const buildCompleteTree = (depth) => {
  const rootId = new mongoose.Types.ObjectId();
  const records = [
    { _id: rootId, role: 'member', sponsor: null, placementParent: null, placementSide: null }
  ];
  let currentLevel = [rootId];

  for (let row = 1; row <= depth; row += 1) {
    const nextLevel = [];
    for (const parentId of currentLevel) {
      const leftId = new mongoose.Types.ObjectId();
      const rightId = new mongoose.Types.ObjectId();
      records.push(
        { _id: leftId, role: 'member', sponsor: rootId, placementParent: parentId, placementSide: 'left' },
        { _id: rightId, role: 'member', sponsor: rootId, placementParent: parentId, placementSide: 'right' }
      );
      nextLevel.push(leftId, rightId);
    }
    currentLevel = nextLevel;
  }

  return { rootId, records };
};

const setupLedgerMocks = (t, records, txStore) => {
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
        resolve(records.find((r) => r._id.toString() === id.toString()) || null);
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

  t.mock.method(Transaction, 'findOne', (filter) => {
    const query = {
      session() { return query; },
      select() { return query; },
      lean: async () => txStore.find((tx) => tx.idempotencyKey === filter.idempotencyKey) || null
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

test('rows 1 to 4 rewards: ₹100, ₹200, ₹400, ₹800', () => {
  const { rootId: r1Id, records: r1 } = buildCompleteTree(1);
  assert.deepEqual(calculateRowBasedBinaryQualification({ memberId: r1Id, records: r1 }), {
    completedRows: [{ rowNumber: 1, memberCount: 2, pairCount: 1, reward: 100 }],
    totalPairs: 1,
    totalReward: 100
  });

  const { rootId: r2Id, records: r2 } = buildCompleteTree(2);
  const q2 = calculateRowBasedBinaryQualification({ memberId: r2Id, records: r2 });
  assert.equal(q2.completedRows[1].reward, 200);
  assert.equal(q2.totalReward, 300);

  const { rootId: r3Id, records: r3 } = buildCompleteTree(3);
  const q3 = calculateRowBasedBinaryQualification({ memberId: r3Id, records: r3 });
  assert.equal(q3.completedRows[2].reward, 400);
  assert.equal(q3.totalReward, 700);

  const { rootId: r4Id, records: r4 } = buildCompleteTree(4);
  const q4 = calculateRowBasedBinaryQualification({ memberId: r4Id, records: r4 });
  assert.equal(q4.completedRows[3].reward, 800);
  assert.equal(q4.totalReward, 1500);
});

test('incomplete rows earn ₹0 and row becomes eligible only when final vacant slot is filled', () => {
  const { rootId, records } = buildCompleteTree(2);
  const removed = records.pop(); // 3 of 4 positions in Row 2

  const beforeFinal = calculateRowBasedBinaryQualification({ memberId: rootId, records });
  assert.equal(beforeFinal.completedRows.length, 1);
  assert.equal(beforeFinal.totalReward, 100); // Row 2 earns ₹0

  records.push(removed); // Fill final vacant slot in Row 2
  const afterFinal = calculateRowBasedBinaryQualification({ memberId: rootId, records });
  assert.equal(afterFinal.completedRows.length, 2);
  assert.equal(afterFinal.completedRows[1].reward, 200);
  assert.equal(afterFinal.totalReward, 300);
});

test('ancestor commissions & multiple ancestors & mixed sponsors: Sona/Cyon/Apple/Lays/Maggie/Red', async (t) => {
  const sona = new mongoose.Types.ObjectId();
  const cyon = new mongoose.Types.ObjectId();
  const apple = new mongoose.Types.ObjectId();
  const lays = new mongoose.Types.ObjectId();
  const maggie = new mongoose.Types.ObjectId();
  const red = new mongoose.Types.ObjectId();
  const appleL = new mongoose.Types.ObjectId();
  const appleR = new mongoose.Types.ObjectId();

  // Base network: Sona -> (Cyon, Apple); Cyon -> (Lays[Sona], Maggie[Cyon]); Lays -> Red[Cyon]
  const records = [
    { _id: sona, role: 'member', sponsor: null, placementParent: null, placementSide: null },
    { _id: cyon, role: 'member', sponsor: sona, placementParent: sona, placementSide: 'left' },
    { _id: apple, role: 'member', sponsor: sona, placementParent: sona, placementSide: 'right' },
    { _id: lays, role: 'member', sponsor: sona, placementParent: cyon, placementSide: 'left' },
    { _id: maggie, role: 'member', sponsor: cyon, placementParent: cyon, placementSide: 'right' },
    { _id: red, role: 'member', sponsor: cyon, placementParent: lays, placementSide: 'left' }
  ];
  const txStore = [];
  setupLedgerMocks(t, records, txStore);

  // Evaluate Maggie's registration: Cyon completes Row 1 (Lays + Maggie), Sona completes Row 1 (Cyon + Apple)
  await evaluateCommissionsForNewMember({
    member: records[4],
    sponsor: records[1],
    session: null
  });

  const sonaPairs1 = txStore.filter((tx) => tx.member.toString() === sona.toString() && tx.category === 'BINARY_PAIR');
  const cyonPairs1 = txStore.filter((tx) => tx.member.toString() === cyon.toString() && tx.category === 'BINARY_PAIR');
  const applePairs1 = txStore.filter((tx) => tx.member.toString() === apple.toString() && tx.category === 'BINARY_PAIR');

  assert.equal(sonaPairs1.reduce((s, x) => s + x.amount, 0), 100);
  assert.equal(cyonPairs1.reduce((s, x) => s + x.amount, 0), 100);
  assert.equal(applePairs1.length, 0);

  // Now Apple gets AppleL (sponsored by Apple) and AppleR (sponsored by Sona) -> Apple completes Row 1 AND Sona completes Row 2!
  const appleLRec = { _id: appleL, role: 'member', sponsor: apple, placementParent: apple, placementSide: 'left' };
  const appleRRec = { _id: appleR, role: 'member', sponsor: sona, placementParent: apple, placementSide: 'right' };
  records.push(appleLRec, appleRRec);

  await evaluateCommissionsForNewMember({
    member: appleRRec,
    sponsor: records[0], // Sona
    session: null
  });

  const sonaBinaryTotal = txStore
    .filter((tx) => tx.member.toString() === sona.toString() && tx.category === 'BINARY_PAIR')
    .reduce((s, x) => s + x.amount, 0);
  const cyonBinaryTotal = txStore
    .filter((tx) => tx.member.toString() === cyon.toString() && tx.category === 'BINARY_PAIR')
    .reduce((s, x) => s + x.amount, 0);
  const appleBinaryTotal = txStore
    .filter((tx) => tx.member.toString() === apple.toString() && tx.category === 'BINARY_PAIR')
    .reduce((s, x) => s + x.amount, 0);

  // Sona: Row 1 (100) + Row 2 (200) = 300; Cyon: Row 1 (100); Apple: Row 1 (100)
  assert.equal(sonaBinaryTotal, 300);
  assert.equal(cyonBinaryTotal, 100);
  assert.equal(appleBinaryTotal, 100);
});

test('repeated evaluation and existing legacy Cyon/Sona transactions prevent duplicate rewards', async (t) => {
  const sona = new mongoose.Types.ObjectId('6b23ac22556f9eccbc8d5b4c');
  const cyon = new mongoose.Types.ObjectId('6b23af705979ba02b4e289a0');
  const apple = new mongoose.Types.ObjectId('6b23b7642f5d655099b5817c');
  const lays = new mongoose.Types.ObjectId('6b23d851798438c2d8026777');
  const maggie = new mongoose.Types.ObjectId('6b23dffc81a07de093fd132d');

  const records = [
    { _id: sona, role: 'member', sponsor: null, placementParent: null, placementSide: null },
    { _id: cyon, role: 'member', sponsor: sona, placementParent: sona, placementSide: 'left' },
    { _id: apple, role: 'member', sponsor: sona, placementParent: sona, placementSide: 'right' },
    { _id: lays, role: 'member', sponsor: sona, placementParent: cyon, placementSide: 'left' },
    { _id: maggie, role: 'member', sponsor: cyon, placementParent: cyon, placementSide: 'right' }
  ];

  // Legacy Sona and Cyon Row 1 BINARY_PAIR transactions already in DB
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
      _id: new mongoose.Types.ObjectId('6b23ed1bb641454ab78efc4b'),
      member: cyon,
      category: 'BINARY_PAIR',
      direction: 'CREDIT',
      status: 'COMPLETED',
      amount: 100,
      idempotencyKey: `binary-pair-${cyon}-pair-1`
    }
  ];
  setupLedgerMocks(t, records, txStore);

  const sonaRes = await evaluateAndAwardMemberRowBinary({ memberId: sona, records, session: null });
  const cyonRes = await evaluateAndAwardMemberRowBinary({ memberId: cyon, records, session: null });

  assert.equal(sonaRes.awardedBinaryPairs.length, 0);
  assert.equal(cyonRes.awardedBinaryPairs.length, 0);
  assert.equal(txStore.length, 2);
});

test('multiple newly completed rows award all unpaid rows in one evaluation', async (t) => {
  const { rootId, records } = buildCompleteTree(2);
  const txStore = [];
  setupLedgerMocks(t, records, txStore);

  const res = await evaluateAndAwardMemberRowBinary({ memberId: rootId, records, session: null });
  assert.equal(res.awardedBinaryPairs.length, 2);
  assert.equal(res.awardedBinaryPairs[0].amount, 100);
  assert.equal(res.awardedBinaryPairs[1].amount, 200);
});

test('level bonuses follow consecutive full-row structural qualification for Cyon and ancestors', async (t) => {
  const sona = new mongoose.Types.ObjectId();
  const cyon = new mongoose.Types.ObjectId();
  const lays = new mongoose.Types.ObjectId();
  const maggie = new mongoose.Types.ObjectId();

  // Cyon completes Row 1 structurally (Lays + Maggie) -> earns ₹100 binary AND ₹500 Level 1 bonus
  const records = [
    { _id: sona, role: 'member', sponsor: null, placementParent: null, placementSide: null },
    { _id: cyon, role: 'member', sponsor: sona, placementParent: sona, placementSide: 'left' },
    { _id: lays, role: 'member', sponsor: sona, placementParent: cyon, placementSide: 'left' },
    { _id: maggie, role: 'member', sponsor: cyon, placementParent: cyon, placementSide: 'right' }
  ];
  const txStore = [];
  setupLedgerMocks(t, records, txStore);

  const res = await evaluateCommissionsForNewMember({
    member: records[3],
    sponsor: records[1],
    session: null
  });

  assert.equal(res.awardedBinaryPairs.length, 1);
  assert.equal(res.awardedBinaryPairs[0].amount, 100);
  assert.equal(res.awardedLevelBonuses.length, 1);
  assert.equal(res.awardedLevelBonuses[0].amount, 500);
  assert.equal(res.awardedLevelBonuses[0].reference, 'Level 1');
});

test('concurrent registrations & transaction retries prevent duplicate row payouts', async (t) => {
  const { rootId, records } = buildCompleteTree(1);
  const txStore = [];
  setupLedgerMocks(t, records, txStore);

  const runWithRetry = async () => {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        return await evaluateAndAwardMemberRowBinary({ memberId: rootId, records, session: null });
      } catch (err) {
        if (err.code === 11000 && attempt < 2) continue;
        throw err;
      }
    }
    throw new Error('Exhausted retries');
  };

  await Promise.all([runWithRetry(), runWithRetry()]);
  assert.equal(txStore.filter((tx) => tx.category === 'BINARY_PAIR').length, 1);
  assert.equal(txStore[0].amount, 100);
});

test('cycle safety: circular placementParent throws in row calculation and ancestor traversal', () => {
  const a = new mongoose.Types.ObjectId();
  const b = new mongoose.Types.ObjectId();
  const c = new mongoose.Types.ObjectId();
  const d = new mongoose.Types.ObjectId();
  const records = [
    { _id: a, placementParent: b, placementSide: 'left' },
    { _id: b, placementParent: a, placementSide: 'left' },
    { _id: c, placementParent: a, placementSide: 'right' },
    { _id: d, placementParent: b, placementSide: 'right' }
  ];

  assert.throws(
    () => calculateRowBasedBinaryQualification({ memberId: a, records }),
    /Circular placement relationship detected/
  );
  assert.throws(
    () => getPlacementAncestors({ member: records[0], records }),
    /Circular placement relationship detected/
  );
});

test('side-priority Level 2 bonus for Cyon while row-based binary stays independent (Row 1 only)', async (t) => {
  const sona = new mongoose.Types.ObjectId();
  const cyon = new mongoose.Types.ObjectId();
  const lays = new mongoose.Types.ObjectId();
  const maggie = new mongoose.Types.ObjectId();
  const red = new mongoose.Types.ObjectId();
  const chicken = new mongoose.Types.ObjectId();

  // Cyon has Lays (left), Maggie (right), Red (Lays.left), Chicken (Maggie.right)
  // Row 1 is complete (₹100 binary), Row 2 is incomplete (2/4, ₹0 binary), Side-priority level = 2
  const records = [
    { _id: sona, role: 'member', sponsor: null, placementParent: null, placementSide: null },
    { _id: cyon, role: 'member', sponsor: sona, placementParent: sona, placementSide: 'left' },
    { _id: lays, role: 'member', sponsor: sona, placementParent: cyon, placementSide: 'left' },
    { _id: maggie, role: 'member', sponsor: cyon, placementParent: cyon, placementSide: 'right' },
    { _id: red, role: 'member', sponsor: cyon, placementParent: lays, placementSide: 'left' },
    { _id: chicken, role: 'member', sponsor: cyon, placementParent: maggie, placementSide: 'right' }
  ];
  const txStore = [
    {
      _id: new mongoose.Types.ObjectId(),
      member: cyon,
      category: 'BINARY_PAIR',
      direction: 'CREDIT',
      status: 'COMPLETED',
      amount: 100,
      idempotencyKey: `binary-pair-${cyon}-pair-1`
    },
    {
      _id: new mongoose.Types.ObjectId(),
      member: cyon,
      category: 'LEVEL_BONUS',
      direction: 'CREDIT',
      status: 'COMPLETED',
      amount: 500,
      idempotencyKey: `level-bonus-${cyon}-level-1`
    }
  ];
  setupLedgerMocks(t, records, txStore);

  const res = await evaluateCommissionsForNewMember({
    member: records[5],
    sponsor: records[1],
    session: null
  });

  // Binary Row 1 already paid, Row 2 incomplete -> 0 new binary payouts
  assert.equal(res.awardedBinaryPairs.length, 0);
  // Level 1 already paid, Level 2 newly achieved -> exactly 1 new ₹500 Level 2 bonus
  assert.equal(res.awardedLevelBonuses.length, 1);
  assert.equal(res.awardedLevelBonuses[0].reference, 'Level 2');
  assert.equal(res.awardedLevelBonuses[0].amount, 500);
});
