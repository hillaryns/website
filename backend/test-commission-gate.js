
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const User = require('./models/User');
const Transaction = require('./models/Transaction');

const {
  evaluateAndAwardMemberRowBinary,
  evaluateAndAwardSponsorLevelBonuses
} = require('./services/commissionEngine');

const results = [];

function report(name, passed) {
  results.push({ name, passed });
  console.log(`${name}: ${passed ? 'PASS' : 'FAIL'}`);
}

async function createMember(name, sponsor = null, parent = null, side = null) {
  const uniqueId = new mongoose.Types.ObjectId().toString();

  return User.create({
    name,
    email: `${uniqueId}@test.local`,
    password: 'TestPassword123!',
    role: 'member',
    memberId: `TEST-${uniqueId}`,
    username: `test-${uniqueId}`,
    referralCode: `REF-${uniqueId}`,
    sponsor,
    placementParent: parent,
    placementSide: side,
    status: 'active'
  });
}

async function run() {
  let mongo;

  try {
    mongo = await MongoMemoryServer.create();
    await mongoose.connect(mongo.getUri());

    console.log('\n========== COMMISSION GATE TESTS ==========\n');

    // TEST 1: Personal recruit on LEFT only.
    const leftOnly = await createMember('LeftOnly');

    await createMember(
      'LeftRecruit',
      leftOnly._id,
      leftOnly._id,
      'left'
    );

    const leftResult = await evaluateAndAwardMemberRowBinary({
      memberId: leftOnly._id
    });

    const leftCount = await Transaction.countDocuments({
      member: leftOnly._id,
      category: 'BINARY_PAIR'
    });

    report(
      'LEFT only - no binary commission',
      leftResult.personalRecruitmentQualified === false &&
      leftResult.awardedBinaryPairs.length === 0 &&
      leftCount === 0
    );

    // TEST 2: Personal recruit on RIGHT only.
    const rightOnly = await createMember('RightOnly');

    await createMember(
      'RightRecruit',
      rightOnly._id,
      rightOnly._id,
      'right'
    );

    const rightResult = await evaluateAndAwardMemberRowBinary({
      memberId: rightOnly._id
    });

    const rightCount = await Transaction.countDocuments({
      member: rightOnly._id,
      category: 'BINARY_PAIR'
    });

    report(
      'RIGHT only - no binary commission',
      rightResult.personalRecruitmentQualified === false &&
      rightResult.awardedBinaryPairs.length === 0 &&
      rightCount === 0
    );

    // TEST 3: Personal recruits on both sides.
    const both = await createMember('BothSides');

    await createMember('BothLeft', both._id, both._id, 'left');
    await createMember('BothRight', both._id, both._id, 'right');

    const bothResult = await evaluateAndAwardMemberRowBinary({
      memberId: both._id
    });

    const bothCount = await Transaction.countDocuments({
      member: both._id,
      category: 'BINARY_PAIR'
    });

    report(
      'Personal recruits on both sides',
      bothResult.personalRecruitmentQualified === true &&
      bothCount === 1
    );

    // TEST 4: Level bonus is independent of binary eligibility.
    const levelMember = await createMember('LevelMember');
    const anotherSponsor = await createMember('AnotherSponsor');

    // These members occupy LevelMember's positions,
    // but were personally recruited by someone else.
    await createMember(
      'LevelLeft',
      anotherSponsor._id,
      levelMember._id,
      'left'
    );

    await createMember(
      'LevelRight',
      anotherSponsor._id,
      levelMember._id,
      'right'
    );

    const binaryBeforeLevel = await evaluateAndAwardMemberRowBinary({
      memberId: levelMember._id
    });

    const levelResult = await evaluateAndAwardSponsorLevelBonuses({
      sponsorId: levelMember._id
    });

    const levelCount = await Transaction.countDocuments({
      member: levelMember._id,
      category: 'LEVEL_BONUS'
    });

    console.log('LEVEL TEST CONDITIONS:', {
      personalQualified: binaryBeforeLevel.personalRecruitmentQualified,
      binaryAwards: binaryBeforeLevel.awardedBinaryPairs.length,
      eligibleLevel: levelResult.qualification.eligibleLevel,
      awardedBonuses: levelResult.awardedLevelBonuses.length,
      transactionCount: levelCount
    });

    report(
  'Level bonus blocked without personal recruitment on both sides',
  binaryBeforeLevel.personalRecruitmentQualified === false &&
  binaryBeforeLevel.awardedBinaryPairs.length === 0 &&
  levelResult.qualification.eligibleLevel >= 1 &&
  levelResult.awardedLevelBonuses.length === 0 &&
  levelCount === 0
);

    // TEST 5: Deep personal recruits on both sides.
    const deepMember = await createMember('DeepMember');

    const deepLeftChild = await createMember(
      'DeepLeftChild',
      null,
      deepMember._id,
      'left'
    );

    const deepRightChild = await createMember(
      'DeepRightChild',
      null,
      deepMember._id,
      'right'
    );

    await createMember(
      'DeepLeftRecruit',
      deepMember._id,
      deepLeftChild._id,
      'left'
    );

    await createMember(
      'DeepRightRecruit',
      deepMember._id,
      deepRightChild._id,
      'right'
    );

    const deepResult = await evaluateAndAwardMemberRowBinary({
      memberId: deepMember._id
    });

    report(
      'Deep personal recruits on both sides',
      deepResult.personalRecruitmentQualified === true
    );

    // TEST 6: Evaluating twice must not pay the same pair twice.
    await evaluateAndAwardMemberRowBinary({
      memberId: both._id
    });

    const secondRun = await evaluateAndAwardMemberRowBinary({
      memberId: both._id
    });

    const duplicateCount = await Transaction.countDocuments({
      member: both._id,
      category: 'BINARY_PAIR',
      direction: 'CREDIT'
    });

    report(
      'Duplicate-payment prevention',
      duplicateCount === 1 &&
      secondRun.awardedBinaryPairs.length === 0
    );

    // FINAL SUMMARY.
    console.log('\n========== FINAL RESULTS ==========\n');

    results.forEach((result, index) => {
      console.log(
        `${index + 1}. ${result.name}: ${result.passed ? 'PASS' : 'FAIL'}`
      );
    });

    const passed = results.filter(result => result.passed).length;
    const failed = results.length - passed;

    console.log('\n-----------------------------------');
    console.log(`PASSED: ${passed}/${results.length}`);
    console.log(`FAILED: ${failed}/${results.length}`);
    console.log('-----------------------------------');

    if (failed > 0) {
      process.exitCode = 1;
    } else {
      console.log('\nALL COMMISSION GATE TESTS PASSED.');
    }

  } catch (error) {
    console.error('\nTEST ERROR:', error);
    process.exitCode = 1;

  } finally {
    await mongoose.disconnect().catch(() => {});

    if (mongo) {
      await mongo.stop();
    }
  }
}

run();
