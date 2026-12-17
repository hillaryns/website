
const {
  hasPersonalRecruitOnBothSides,
  calculateRowBasedBinaryQualification
} = require('./services/commissionEngine');

const cases = [
  {
    name: 'Personal recruit on LEFT only',
    memberId: 'M',
    records: [
      { _id: 'L1', sponsor: 'M', placementParent: 'M', placementSide: 'left' }
    ],
    expected: false
  },
  {
    name: 'Personal recruit on RIGHT only',
    memberId: 'M',
    records: [
      { _id: 'R1', sponsor: 'M', placementParent: 'M', placementSide: 'right' }
    ],
    expected: false
  },
  {
    name: 'Personal recruits on both sides',
    memberId: 'M',
    records: [
      { _id: 'L1', sponsor: 'OTHER', placementParent: 'M', placementSide: 'left' },
      { _id: 'L2', sponsor: 'OTHER', placementParent: 'L1', placementSide: 'left' },
      { _id: 'PERSONAL_L', sponsor: 'M', placementParent: 'L2', placementSide: 'left' },

      { _id: 'R1', sponsor: 'OTHER', placementParent: 'M', placementSide: 'right' },
      { _id: 'PERSONAL_R', sponsor: 'M', placementParent: 'R1', placementSide: 'right' }
    ],
    expected: true
  },
  {
    name: 'Deep LEFT recruit and deep RIGHT recruit',
    memberId: 'M',
    records: [
      { _id: 'L1', sponsor: 'OTHER', placementParent: 'M', placementSide: 'left' },
      { _id: 'L2', sponsor: 'OTHER', placementParent: 'L1', placementSide: 'left' },
      { _id: 'L3', sponsor: 'OTHER', placementParent: 'L2', placementSide: 'left' },
      { _id: 'PERSONAL_L', sponsor: 'M', placementParent: 'L3', placementSide: 'left' },

      { _id: 'R1', sponsor: 'OTHER', placementParent: 'M', placementSide: 'right' },
      { _id: 'R2', sponsor: 'OTHER', placementParent: 'R1', placementSide: 'right' },
      { _id: 'PERSONAL_R', sponsor: 'M', placementParent: 'R2', placementSide: 'right' }
    ],
    expected: true
  }
];

let failed = 0;

console.log('\n========== PERSONAL RECRUITMENT TESTS ==========\n');

for (const test of cases) {
  const actual = hasPersonalRecruitOnBothSides({
    memberId: test.memberId,
    records: test.records
  });

  const passed = actual === test.expected;

  console.log(test.name);
  console.log('Expected:', test.expected);
  console.log('Actual:', actual);
  console.log(passed ? 'PASS\n' : 'FAIL\n');

  if (!passed) failed++;
}

console.log('========== PAIR COUNT TEST ==========\n');

const qualification = calculateRowBasedBinaryQualification({
  memberId: 'M',
  records: [
    { _id: 'L1', placementParent: 'M', placementSide: 'left' },
    { _id: 'R1', placementParent: 'M', placementSide: 'right' }
  ]
});

console.log('Two occupied positions produce one pair.');
console.log('Expected pairs:', 1);
console.log('Actual pairs:', qualification.totalPairs);
console.log(qualification.totalPairs === 1 ? 'PASS' : 'FAIL');

if (qualification.totalPairs !== 1) failed++;

console.log('\n==============================================');
console.log(failed === 0 ? 'ALL TESTS PASSED' : `${failed} TEST(S) FAILED`);

process.exitCode = failed === 0 ? 0 : 1;
