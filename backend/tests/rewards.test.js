const test = require('node:test');
const assert = require('node:assert/strict');

const {
  rewardFilter,
  summarizeRewards
} = require('../services/rewardService');
const {
  DIRECT_REFERRAL_AMOUNT
} = require('../services/commissionEngine');

test('reward summary uses only completed and pending transaction records', () => {
  const summary = summarizeRewards([
    { category: 'DIRECT_REFERRAL', amount: 100, status: 'COMPLETED' },
    { category: 'DIRECT_REFERRAL', amount: 100, status: 'PENDING' },
    { category: 'BINARY_PAIR', amount: 100, status: 'COMPLETED' },
    { category: 'LEVEL_BONUS', amount: 500, status: 'COMPLETED' },
    { category: 'LEVEL_BONUS', amount: 500, status: 'FAILED' }
  ]);
  assert.deepEqual(summary, {
    totalEarned: 800,
    pending: 100,
    paid: 700,
    directReferral: 200,
    binaryPair: 100,
    levelBonus: 500
  });
});

test('reward summary handles empty history', () => {
  assert.deepEqual(summarizeRewards([]), {
    totalEarned: 0,
    pending: 0,
    paid: 0,
    directReferral: 0,
    binaryPair: 0,
    levelBonus: 0
  });
});

test('reward filters apply type, status and date range', () => {
  const filter = rewardFilter({
    memberId: '507f1f77bcf86cd799439011',
    type: 'DIRECT_REFERRAL',
    status: 'COMPLETED',
    from: '2026-01-01',
    to: '2026-01-31'
  });
  assert.equal(filter.category, 'DIRECT_REFERRAL');
  assert.equal(filter.status, 'COMPLETED');
  assert.equal(filter.createdAt.$gte.toISOString().slice(0, 10), '2026-01-01');
  assert.equal(filter.createdAt.$lte.toISOString().slice(0, 10), '2026-01-31');
});

test('reward filter rejects unknown type and status', () => {
  const filter = rewardFilter({
    memberId: '507f1f77bcf86cd799439011',
    type: 'PAYMENT',
    status: 'UNKNOWN'
  });

  test('direct referral commission amount remains ₹100', () => {
    assert.equal(DIRECT_REFERRAL_AMOUNT, 100);
  });
  assert.deepEqual(filter.category.$in, ['DIRECT_REFERRAL', 'BINARY_PAIR', 'LEVEL_BONUS']);
  assert.equal(filter.status, undefined);
});
