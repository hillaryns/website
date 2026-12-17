
const {
  calculateRowBasedBinaryQualification
} = require('./services/commissionEngine');

const root = 'sona';

const scenarios = [
  {
    name: 'Case 1: Two members under Nikki',
    records: [
      { _id: 'mercy', placementParent: root, placementSide: 'left' },
      { _id: 'nikki', placementParent: root, placementSide: 'right' },
      { _id: 'a', placementParent: 'nikki', placementSide: 'left' },
      { _id: 'b', placementParent: 'nikki', placementSide: 'right' }
    ],
    expected: 100
  },
  {
    name: 'Case 2: One under Mercy, one under Nikki',
    records: [
      { _id: 'mercy', placementParent: root, placementSide: 'left' },
      { _id: 'nikki', placementParent: root, placementSide: 'right' },
      { _id: 'a', placementParent: 'mercy', placementSide: 'left' },
      { _id: 'b', placementParent: 'nikki', placementSide: 'left' }
    ],
    expected: 100
  },
  {
    name: 'Case 3: Three occupied positions',
    records: [
      { _id: 'mercy', placementParent: root, placementSide: 'left' },
      { _id: 'nikki', placementParent: root, placementSide: 'right' },
      { _id: 'a', placementParent: 'mercy', placementSide: 'left' },
      { _id: 'b', placementParent: 'mercy', placementSide: 'right' },
      { _id: 'c', placementParent: 'nikki', placementSide: 'left' }
    ],
    expected: 100
  },

  {
    name: 'Case 4: Four occupied positions',
    records: [
        { _id: 'mercy', placementParent: 'sona', placementSide: 'left' },
        { _id: 'nikki', placementParent: 'sona', placementSide: 'right' },
        { _id: 'a', placementParent: 'mercy', placementSide: 'left' },
        { _id: 'b', placementParent: 'mercy', placementSide: 'right' },
        { _id: 'c', placementParent: 'nikki', placementSide: 'left' },
        { _id: 'd', placementParent: 'nikki', placementSide: 'right' }
    ],
    expected: 200
   }
];

for (const scenario of scenarios) {
  const result = calculateRowBasedBinaryQualification({
    memberId: root,
    records: scenario.records
  });

  const row2 = result.completedRows.find(
    row => row.rowNumber === 2
  );

  const actual = row2?.reward ?? 0;

  console.log(`\n${scenario.name}`);
  console.log('Expected:', scenario.expected);
  console.log('Actual:', actual);
  console.log(
    actual === scenario.expected ? 'PASS' : 'FAIL'
  );
}
