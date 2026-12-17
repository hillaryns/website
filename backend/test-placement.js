
const {
  findSidePriorityPlacementSlot
} = require('./services/placementService');

const tests = [
  // ==========================================
  // SONA — ROOT SPONSOR
  // Sequence: L -> R -> LL -> RR -> LLL -> RRR
  // ==========================================

  {
    name: 'Sona — first recruit LEFT',
    sponsorId: 'SONA',
    records: [],
    expectedParent: 'SONA',
    expectedSide: 'left'
  },
  {
    name: 'Sona — second recruit RIGHT',
    sponsorId: 'SONA',
    records: [
      { _id: 'MANIPUR', placementParent: 'SONA', placementSide: 'left' }
    ],
    expectedParent: 'SONA',
    expectedSide: 'right'
  },
  {
    name: 'Sona — third recruit under Manipur LEFT',
    sponsorId: 'SONA',
    records: [
      { _id: 'MANIPUR', placementParent: 'SONA', placementSide: 'left' },
      { _id: 'NAGALAND', placementParent: 'SONA', placementSide: 'right' }
    ],
    expectedParent: 'MANIPUR',
    expectedSide: 'left'
  },
  {
    name: 'Sona — fourth recruit under Nagaland RIGHT',
    sponsorId: 'SONA',
    records: [
      { _id: 'MANIPUR', placementParent: 'SONA', placementSide: 'left' },
      { _id: 'NAGALAND', placementParent: 'SONA', placementSide: 'right' },
      { _id: 'IMPHAL', placementParent: 'MANIPUR', placementSide: 'left' }
    ],
    expectedParent: 'NAGALAND',
    expectedSide: 'right'
  },

  // ==========================================
  // MANIPUR — INDEPENDENT SPONSOR
  // Relative sequence: L -> R -> LL -> LR...
  // Absolute positions: LL -> LR -> LLL -> LLR...
  // ==========================================

  {
    name: 'Manipur — first recruit LEFT',
    sponsorId: 'MANIPUR',
    records: [
      { _id: 'MANIPUR', placementParent: 'SONA', placementSide: 'left' },
      { _id: 'NAGALAND', placementParent: 'SONA', placementSide: 'right' }
    ],
    expectedParent: 'MANIPUR',
    expectedSide: 'left'
  },
  {
    name: 'Manipur — second recruit RIGHT',
    sponsorId: 'MANIPUR',
    records: [
      { _id: 'MANIPUR', placementParent: 'SONA', placementSide: 'left' },
      { _id: 'NAGALAND', placementParent: 'SONA', placementSide: 'right' },
      { _id: 'IMPHAL', placementParent: 'MANIPUR', placementSide: 'left' }
    ],
    expectedParent: 'MANIPUR',
    expectedSide: 'right'
  },
  {
    name: 'Manipur — third recruit under LEFT child LEFT',
    sponsorId: 'MANIPUR',
    records: [
      { _id: 'MANIPUR', placementParent: 'SONA', placementSide: 'left' },
      { _id: 'NAGALAND', placementParent: 'SONA', placementSide: 'right' },
      { _id: 'IMPHAL', placementParent: 'MANIPUR', placementSide: 'left' },
      { _id: 'KOHIMA', placementParent: 'MANIPUR', placementSide: 'right' }
    ],
    expectedParent: 'IMPHAL',
    expectedSide: 'left'
  },

  // ==========================================
  // NAGALAND — INDEPENDENT SPONSOR
  // Relative sequence: L -> R -> LL -> LR...
  // Absolute positions: RL -> RR -> RLL -> RLR...
  // ==========================================

  {
    name: 'Nagaland — first recruit LEFT',
    sponsorId: 'NAGALAND',
    records: [
      { _id: 'MANIPUR', placementParent: 'SONA', placementSide: 'left' },
      { _id: 'NAGALAND', placementParent: 'SONA', placementSide: 'right' }
    ],
    expectedParent: 'NAGALAND',
    expectedSide: 'left'
  },
  {
    name: 'Nagaland — second recruit RIGHT when RIGHT is empty',
    sponsorId: 'NAGALAND',
    records: [
      { _id: 'MANIPUR', placementParent: 'SONA', placementSide: 'left' },
      { _id: 'NAGALAND', placementParent: 'SONA', placementSide: 'right' },
      { _id: 'KOHIMA', placementParent: 'NAGALAND', placementSide: 'left' }
    ],
    expectedParent: 'NAGALAND',
    expectedSide: 'right'
  },
  {
    name: 'Nagaland — skip ancestor-occupied RIGHT and continue to LEFT-LEFT',
    sponsorId: 'NAGALAND',
    records: [
      { _id: 'MANIPUR', placementParent: 'SONA', placementSide: 'left' },
      { _id: 'NAGALAND', placementParent: 'SONA', placementSide: 'right' },

      // Nagaland LEFT filled by Nagaland's first recruit.
      { _id: 'KOHIMA', placementParent: 'NAGALAND', placementSide: 'left' },

      // Nagaland RIGHT filled by Sona's placement.
      { _id: 'MIZORAM', placementParent: 'NAGALAND', placementSide: 'right' }
    ],
    expectedParent: 'KOHIMA',
    expectedSide: 'left'
  },

  // ==========================================
  // NEVER SKIP AN EMPTY INTERMEDIATE POSITION
  // ==========================================

  {
    name: 'Manipur — do not skip empty RIGHT position',
    sponsorId: 'MANIPUR',
    records: [
      { _id: 'MANIPUR', placementParent: 'SONA', placementSide: 'left' },
      { _id: 'NAGALAND', placementParent: 'SONA', placementSide: 'right' },
      { _id: 'IMPHAL', placementParent: 'MANIPUR', placementSide: 'left' }
    ],
    expectedParent: 'MANIPUR',
    expectedSide: 'right'
  },

  // ==========================================
  // DEEP PLACEMENT
  // ==========================================

  {
    name: 'Manipur — continue down its LEFT spine',
    sponsorId: 'MANIPUR',
    records: [
      { _id: 'MANIPUR', placementParent: 'SONA', placementSide: 'left' },
      { _id: 'NAGALAND', placementParent: 'SONA', placementSide: 'right' },
      { _id: 'IMPHAL', placementParent: 'MANIPUR', placementSide: 'left' },
      { _id: 'KOHIMA', placementParent: 'MANIPUR', placementSide: 'right' },
      { _id: 'BISHNUPUR', placementParent: 'IMPHAL', placementSide: 'left' },
      { _id: 'THOUBAL', placementParent: 'IMPHAL', placementSide: 'right' }
    ],
    expectedParent: 'BISHNUPUR',
    expectedSide: 'left'
  },

  {
    name: 'Nagaland — continue down its LEFT spine',
    sponsorId: 'NAGALAND',
    records: [
      { _id: 'MANIPUR', placementParent: 'SONA', placementSide: 'left' },
      { _id: 'NAGALAND', placementParent: 'SONA', placementSide: 'right' },
      { _id: 'KOHIMA', placementParent: 'NAGALAND', placementSide: 'left' },
      { _id: 'DIMAPUR', placementParent: 'NAGALAND', placementSide: 'right' },
      { _id: 'MOKOKCHUNG', placementParent: 'KOHIMA', placementSide: 'left' },
      { _id: 'WOKHA', placementParent: 'KOHIMA', placementSide: 'right' }
    ],
    expectedParent: 'MOKOKCHUNG',
    expectedSide: 'left'
  }
];

let failed = false;

console.log('\n========== SPONSOR PLACEMENT TESTS ==========\n');

for (const test of tests) {
  try {
    const result = findSidePriorityPlacementSlot({
      sponsorId: test.sponsorId,
      records: test.records
    });

    const passed =
      result.placementParentId === test.expectedParent &&
      result.placementSide === test.expectedSide;

    console.log(test.name);
    console.log('Sponsor:', test.sponsorId);

    console.log('Expected:', {
      parent: test.expectedParent,
      side: test.expectedSide
    });

    console.log('Actual:', {
      parent: result.placementParentId,
      side: result.placementSide
    });

    console.log(passed ? 'PASS\n' : 'FAIL\n');

    if (!passed) failed = true;
  } catch (error) {
    console.log(test.name);
    console.log('ERROR:', error.message, '\n');
    failed = true;
  }
}

console.log('============================================');

if (failed) {
  console.log('SOME PLACEMENT TESTS FAILED');
  process.exitCode = 1;
} else {
  console.log('ALL SPONSOR PLACEMENT TESTS PASSED');
}
