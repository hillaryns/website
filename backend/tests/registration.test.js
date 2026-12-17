const test = require('node:test');
const assert = require('node:assert/strict');

const {
  validateRegistrationInput,
  createDirectReferralCommissionForRegistration,
  validateSponsor,
  validateSelfReferral,
  validateUniqueRegistrationFields
} = require('../services/registrationService');
const {
  placementRelationshipForSequence
} = require('../services/placementService');
const {
  assertMemberCanReceiveCommission
} = require('../services/commissionEngine');

const validInput = {
  name: 'Test Member',
  email: 'member@example.com',
  phone: '+91 9876543210',
  username: 'testmember',
  password: 'Password123',
  confirmPassword: 'Password123',
  referralCode: 'BCREF12345678'
};

test('valid member registration input is normalized', () => {
  const normalized = validateRegistrationInput({
    ...validInput,
    email: ' MEMBER@EXAMPLE.COM ',
    username: ' TESTMEMBER ',
    referralCode: ' bref12345678 '
  });
  assert.equal(normalized.email, 'member@example.com');
  assert.equal(normalized.username, 'testmember');
  assert.equal(normalized.referralCode, 'BREF12345678');
});

test('invalid referral code is rejected', () => {
  assert.throws(
    () => validateSponsor(null),
    /Referral code is invalid/
  );
});

test('admin cannot register through public member registration', () => {
  assert.throws(
    () => validateRegistrationInput({ ...validInput, role: 'admin' }),
    /only create member/
  );
});

test('suspended sponsor is rejected', () => {
  assert.throws(
    () => validateSponsor({ role: 'member', status: 'suspended' }),
    /not active/
  );
});

test('self referral is rejected', () => {
  assert.throws(
    () => validateSelfReferral({
      sponsor: { email: 'member@example.com', username: 'testmember' },
      email: 'member@example.com',
      username: 'another'
    }),
    /own referral/
  );
});

test('duplicate email and username are rejected', async () => {
  await assert.rejects(
    validateUniqueRegistrationFields({
      email: 'member@example.com',
      username: 'testmember',
      findEmail: async () => ({ _id: 'existing' }),
      findUsername: async () => null
    }),
    /email already exists/
  );
  await assert.rejects(
    validateUniqueRegistrationFields({
      email: 'new@example.com',
      username: 'testmember',
      findEmail: async () => null,
      findUsername: async () => ({ _id: 'existing' })
    }),
    /username already exists/
  );
});

test('zigzag placement sequence follows the exact sponsor-specific rule', () => {
  const directRecruitIds = ['A', 'B', 'C', 'D', 'E'];
  const expected = [
    { sequence: 1, placementParentId: 'S', placementSide: 'left' },
    { sequence: 2, placementParentId: 'S', placementSide: 'right' },
    { sequence: 3, placementParentId: 'A', placementSide: 'left' },
    { sequence: 4, placementParentId: 'B', placementSide: 'right' },
    { sequence: 5, placementParentId: 'C', placementSide: 'left' },
    { sequence: 6, placementParentId: 'D', placementSide: 'right' }
  ];
  expected.forEach((item, index) => {
    assert.deepEqual(
      placementRelationshipForSequence({
        sequence: index + 1,
        sponsorId: 'S',
        directRecruitIds
      }),
      item
    );
  });
});

test('different sponsors maintain independent placement sequences', () => {
  assert.deepEqual(
    placementRelationshipForSequence({
      sequence: 3,
      sponsorId: 'S1',
      directRecruitIds: ['A']
    }),
    { sequence: 3, placementParentId: 'A', placementSide: 'left' }
  );
  assert.deepEqual(
    placementRelationshipForSequence({
      sequence: 3,
      sponsorId: 'S2',
      directRecruitIds: ['X']
    }),
    { sequence: 3, placementParentId: 'X', placementSide: 'left' }
  );
});

test('successful registration calls direct commission with a member-specific idempotency key', async () => {
  let captured;
  const result = await createDirectReferralCommissionForRegistration({
    sponsor: { _id: '507f1f77bcf86cd799439011' },
    member: { _id: '507f191e810c19729de860ea' },
    session: null,
    awardCommission: async (input) => {
      captured = input;
      return { transactionId: 'DIRECT-test' };
    }
  });
  assert.equal(result.transactionId, 'DIRECT-test');
  assert.equal(captured.recruiterId, '507f1f77bcf86cd799439011');
  assert.equal(captured.recruitedMemberId, '507f191e810c19729de860ea');
  assert.equal(captured.idempotencyKey, 'direct-referral-507f191e810c19729de860ea');
});

test('direct commission helper rejects admin recipients', () => {
  assert.throws(
    () => assertMemberCanReceiveCommission('admin'),
    /Admin accounts cannot receive/
  );
});

test('direct commission helper accepts member recipients', () => {
  assert.doesNotThrow(() => assertMemberCanReceiveCommission('member'));
});
