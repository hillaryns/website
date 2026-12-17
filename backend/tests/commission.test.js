const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

const Transaction = require('../models/Transaction');
const User = require('../models/User');
const {
  awardDirectReferral
} = require('../services/commissionEngine');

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
