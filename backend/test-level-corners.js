
const { calculateMemberLevel } = require('./services/treeService');

const tests = [
  {
    name: 'Three members: both corners filled, middle empty',
    records: [
      { _id: 'MANIPUR', placementParent: 'SONA', placementSide: 'left' },
      { _id: 'NAGALAND', placementParent: 'SONA', placementSide: 'right' },
      { _id: 'LEFT_CORNER', placementParent: 'MANIPUR', placementSide: 'left' },
      { _id: 'RIGHT_CORNER', placementParent: 'NAGALAND', placementSide: 'right' }
    ],
    expected: 2
  },
  {
    name: 'Only LEFT corner filled',
    records: [
      { _id: 'MANIPUR', placementParent: 'SONA', placementSide: 'left' },
      { _id: 'NAGALAND', placementParent: 'SONA', placementSide: 'right' },
      { _id: 'LEFT_CORNER', placementParent: 'MANIPUR', placementSide: 'left' }
    ],
    expected: 1
  },
  {
    name: 'Only RIGHT corner filled',
    records: [
      { _id: 'MANIPUR', placementParent: 'SONA', placementSide: 'left' },
      { _id: 'NAGALAND', placementParent: 'SONA', placementSide: 'right' },
      { _id: 'RIGHT_CORNER', placementParent: 'NAGALAND', placementSide: 'right' }
    ],
    expected: 1
  },
  {
    name: 'Both middle positions filled, corners empty',
    records: [
      { _id: 'MANIPUR', placementParent: 'SONA', placementSide: 'left' },
      { _id: 'NAGALAND', placementParent: 'SONA', placementSide: 'right' },
      { _id: 'LEFT_MIDDLE', placementParent: 'MANIPUR', placementSide: 'right' },
      { _id: 'RIGHT_MIDDLE', placementParent: 'NAGALAND', placementSide: 'left' }
    ],
    expected: 1
  },
  {
    name: 'All four positions filled',
    records: [
      { _id: 'MANIPUR', placementParent: 'SONA', placementSide: 'left' },
      { _id: 'NAGALAND', placementParent: 'SONA', placementSide: 'right' },
      { _id: 'LEFT_CORNER', placementParent: 'MANIPUR', placementSide: 'left' },
      { _id: 'LEFT_MIDDLE', placementParent: 'MANIPUR', placementSide: 'right' },
      { _id: 'RIGHT_MIDDLE', placementParent: 'NAGALAND', placementSide: 'left' },
      { _id: 'RIGHT_CORNER', placementParent: 'NAGALAND', placementSide: 'right' }
    ],
    expected: 2
  },
  {
    name: 'Missing one immediate child',
    records: [
      { _id: 'MANIPUR', placementParent: 'SONA', placementSide: 'left' }
    ],
    expected: 0
  },
  {
    name: 'Level 3 requires the next two outer corners',
    records: [
      { _id: 'MANIPUR', placementParent: 'SONA', placementSide: 'left' },
      { _id: 'NAGALAND', placementParent: 'SONA', placementSide: 'right' },
      { _id: 'LEFT_CORNER', placementParent: 'MANIPUR', placementSide: 'left' },
      { _id: 'RIGHT_CORNER', placementParent: 'NAGALAND', placementSide: 'right' },
      { _id: 'NEXT_LEFT_CORNER', placementParent: 'LEFT_CORNER', placementSide: 'left' },
      { _id: 'NEXT_RIGHT_CORNER', placementParent: 'RIGHT_CORNER', placementSide: 'right' }
    ],
    expected: 3
  }
];

let passed = 0;
let failed = 0;

console.log('\n========== LEVEL CORNER TESTS ==========\n');

for (const test of tests) {
  const actual = calculateMemberLevel(test.records, 'SONA');
  const success = actual === test.expected;

  console.log(test.name);
  console.log('Expected level:', test.expected);
  console.log('Actual level:', actual);
  console.log(success ? 'PASS\n' : 'FAIL\n');

  if (success) passed++;
  else failed++;
}

console.log('========================================');
console.log(`PASSED: ${passed}/${tests.length}`);
console.log(`FAILED: ${failed}/${tests.length}`);

if (failed > 0) {
  process.exitCode = 1;
} else {
  console.log('\nALL LEVEL CORNER TESTS PASSED.');
}
