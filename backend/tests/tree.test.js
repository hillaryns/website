const test = require('node:test');
const assert = require('node:assert/strict');

const {
  buildTreeFromRecords,
  calculateMemberLevel,
  findNetworkRoot,
  isDescendantOf,
  relationshipColorFor,
  validateSponsorData,
  validatePlacementData
} = require('../services/treeService');
const { assertMemberCanReceiveCommission } = require('../services/commissionEngine');
const { authorize } = require('../middleware/authMiddleware');

const record = (id, parent, side, sponsor = null) => ({
  _id: id,
  memberId: id,
  name: `Member ${id}`,
  status: 'active',
  placementParent: parent,
  placementSide: side,
  sponsor
});

const findNode = (node, memberId) => {
  if (!node || node.vacant) return null;
  if (node.memberId === memberId) return node;
  return findNode(node.left, memberId) || findNode(node.right, memberId);
};

test('empty tree returns null', () => {
  assert.equal(buildTreeFromRecords({ records: [], rootId: 'S' }), null);
});

test('Sample 1 preserves standard two-branch placement', () => {
  const records = [
    record('S', null, null),
    record('A', 'S', 'left'),
    record('B', 'S', 'right'),
    record('C', 'A', 'left'),
    record('D', 'A', 'right'),
    record('E', 'B', 'left'),
    record('F', 'B', 'right')
  ];
  const tree = buildTreeFromRecords({ records, rootId: 'S', depth: 2 });
  assert.equal(findNode(tree, 'A').placementSide, 'left');
  assert.equal(findNode(tree, 'B').placementSide, 'right');
  assert.equal(findNode(tree, 'C').placementSide, 'left');
  assert.equal(findNode(tree, 'F').placementSide, 'right');
});

test('Sample 2 stage 1 and stage 2 preserve incremental placements', () => {
  const stage1 = [
    record('S', null, null),
    record('A', 'S', 'left'),
    record('B', 'S', 'right'),
    record('C', 'A', 'left'),
    record('D', 'B', 'right')
  ];
  const stage1Tree = buildTreeFromRecords({ records: stage1, rootId: 'S', depth: 2 });
  assert.equal(findNode(stage1Tree, 'C').placementSide, 'left');
  assert.equal(findNode(stage1Tree, 'D').placementSide, 'right');

  const stage2 = [
    record('S', null, null),
    record('A', 'S', 'left'),
    record('B', 'S', 'right'),
    record('C', 'A', 'left'),
    record('D', 'A', 'right'),
    record('E', 'B', 'left'),
    record('F', 'B', 'right')
  ];
  const stage2Tree = buildTreeFromRecords({ records: stage2, rootId: 'S', depth: 2 });
  assert.equal(findNode(stage2Tree, 'C').placementSide, 'left');
  assert.equal(findNode(stage2Tree, 'D').placementSide, 'right');
  assert.equal(findNode(stage2Tree, 'E').placementSide, 'left');
  assert.equal(findNode(stage2Tree, 'F').placementSide, 'right');
});

test('Sample 3 preserves the exact original zigzag layout', () => {
  const records = [
    record('S', null, null),
    record('1', 'S', 'left'),
    record('2', 'S', 'right'),
    record('3', '1', 'left'),
    record('4', '2', 'right'),
    record('5', '3', 'left'),
    record('6', '4', 'right'),
    record('7', '5', 'left'),
    record('8', '6', 'right'),
    record('9', '7', 'left'),
    record('10', '8', 'right')
  ];
  const tree = buildTreeFromRecords({ records, rootId: 'S', depth: 5 });
  assert.equal(findNode(tree, '3').placementParentId, '1');
  assert.equal(findNode(tree, '4').placementParentId, '2');
  assert.equal(findNode(tree, '9').placementParentId, '7');
  assert.equal(findNode(tree, '10').placementParentId, '8');
  assert.equal(findNode(tree, '1').right.vacant, true);
  assert.equal(findNode(tree, '2').left.vacant, true);
});

test('Sample 3 extension preserves existing zigzag positions and adds 11-13', () => {
  const records = [
    record('S', null, null),
    record('1', 'S', 'left'),
    record('2', 'S', 'right'),
    record('3', '1', 'left'),
    record('4', '2', 'right'),
    record('5', '3', 'left'),
    record('6', '4', 'right'),
    record('7', '5', 'left'),
    record('8', '6', 'right'),
    record('9', '7', 'left'),
    record('10', '8', 'right'),
    record('11', '1', 'right'),
    record('12', '11', 'right'),
    record('13', '12', 'right')
  ];
  const tree = buildTreeFromRecords({ records, rootId: 'S', depth: 5 });
  assert.equal(findNode(tree, '11').placementParentId, '1');
  assert.equal(findNode(tree, '12').placementParentId, '11');
  assert.equal(findNode(tree, '13').placementParentId, '12');
  assert.equal(findNode(tree, '3').placementParentId, '1');
  assert.equal(findNode(tree, '4').placementParentId, '2');
});

test('duplicate placement is rejected', () => {
  const records = [
    record('S', null, null),
    record('A', 'S', 'left')
  ];
  assert.throws(
    () => validatePlacementData({
      memberId: 'B',
      placementParentId: 'S',
      placementSide: 'left',
      records
    }),
    /already occupied/
  );
});

test('self placement and circular placement are rejected', () => {
  assert.throws(
    () => validatePlacementData({
      memberId: 'A',
      placementParentId: 'A',
      placementSide: 'left',
      records: []
    }),
    /itself/
  );
  assert.throws(
    () => validatePlacementData({
      memberId: 'A',
      placementParentId: 'B',
      placementSide: 'left',
      records: [record('B', 'A', 'right')]
    }),
    /descendant/
  );
});

test('member tree authorization only accepts descendants', () => {
  const records = [
    record('root', null, null),
    record('A', 'root', 'left'),
    record('B', 'A', 'right'),
    record('outside', null, null)
  ];
  assert.equal(isDescendantOf({ memberId: 'B', ancestorId: 'root', records }), true);
  assert.equal(isDescendantOf({ memberId: 'outside', ancestorId: 'root', records }), false);
});

test('large networks are depth-limited instead of rendering every node', () => {
  const records = [record('root', null, null)];
  for (let index = 1; index < 5000; index += 1) {
    const parent = records[Math.floor((index - 1) / 2)]._id;
    const side = (index - 1) % 2 === 0 ? 'left' : 'right';
    records.push(record(`M${index}`, parent, side));
  }
  const tree = buildTreeFromRecords({ records, rootId: 'root', depth: 4 });
  let count = 0;
  const visit = (node) => {
    if (!node || node.vacant || node.loaded === false) return;
    count += 1;
    visit(node.left);
    visit(node.right);
  };
  visit(tree);
  assert.equal(count, 31);
});

test('admin is excluded from network root selection', () => {
  const records = [
    { _id: 'admin', role: 'admin', placementParent: null, createdAt: '2025-01-01' },
    { _id: 'member', role: 'member', placementParent: null, createdAt: '2025-01-02' }
  ];
  assert.equal(findNetworkRoot(records)._id, 'member');
});

test('empty network has no root', () => {
  assert.equal(findNetworkRoot([]), null);
});

test('first registered member becomes the network root', () => {
  const records = [
    { _id: 'first', role: 'member', placementParent: null, createdAt: '2025-01-01' },
    { _id: 'second', role: 'member', placementParent: 'first', createdAt: '2025-01-02' }
  ];
  assert.equal(findNetworkRoot(records)._id, 'first');
});

test('multiple members preserve placement relationships', () => {
  const records = [
    record('root', null, null, null),
    record('left', 'root', 'left', null),
    record('right', 'root', 'right', null)
  ];
  const tree = buildTreeFromRecords({ records, rootId: 'root', depth: 2 });
  assert.equal(findNode(tree, 'left').placementParentId, 'root');
  assert.equal(findNode(tree, 'right').placementParentId, 'root');
});

test('admin cannot receive commissions', () => {
  assert.throws(
    () => assertMemberCanReceiveCommission('admin'),
    /Admin accounts cannot receive/
  );
  assert.doesNotThrow(() => assertMemberCanReceiveCommission('member'));
});

test('unauthorized users cannot perform admin moderation', () => {
  const middleware = authorize('admin');
  let status;
  let body;
  const response = {
    status(code) {
      status = code;
      return this;
    },
    json(value) {
      body = value;
      return this;
    }
  };
  let nextCalled = false;
  middleware({ user: { role: 'member' } }, response, () => {
    nextCalled = true;
  });

  test('tree sponsorship colors distinguish direct, indirect and other viewers', () => {
    const sponsorMap = new Map([
      ['C', 'A'],
      ['A', 'S'],
      ['B', 'S']
    ]);
    assert.equal(relationshipColorFor({
      memberId: 'A',
      sponsorId: 'S',
      viewerId: 'S',
      sponsorMap
    }), 'direct');
    assert.equal(relationshipColorFor({
      memberId: 'C',
      sponsorId: 'A',
      viewerId: 'S',
      sponsorMap
    }), 'indirect');
    assert.equal(relationshipColorFor({
      memberId: 'C',
      sponsorId: 'A',
      viewerId: 'B',
      sponsorMap
    }), 'other');
    assert.equal(relationshipColorFor({
      memberId: 'A',
      sponsorId: 'S',
      viewerId: null,
      sponsorMap
    }), 'neutral');
  });

  test('circular sponsor relationships are rejected', () => {
    const records = [
      record('root', null, null, null),
      record('A', null, null, 'root'),
      record('B', null, null, 'A')
    ];
    assert.throws(
      () => validateSponsorData({
        memberId: 'root',
        sponsorId: 'B',
        records
      }),
      /circular/
    );
    assert.doesNotThrow(() => validateSponsorData({
      memberId: 'B',
      sponsorId: 'root',
      records
    }));
  });

  test('member level counts completed pairs across all depths', () => {
    assert.equal(calculateMemberLevel([], 'root'), 0);

    const oneChild = [
      record('root', null, null),
      record('left', 'root', 'left')
    ];
    assert.equal(calculateMemberLevel(oneChild, 'root'), 0);

    const twoChildren = [
      record('root', null, null),
      record('left', 'root', 'left'),
      record('right', 'root', 'right')
    ];
    assert.equal(calculateMemberLevel(twoChildren, 'root'), 1);

    const multipleDepthPairs = [
      record('root', null, null),
      record('left', 'root', 'left'),
      record('right', 'root', 'right'),
      record('left-left', 'left', 'left'),
      record('left-right', 'left', 'right'),
      record('right-left', 'right', 'left'),
      record('right-right', 'right', 'right')
    ];
    assert.equal(calculateMemberLevel(multipleDepthPairs, 'root'), 2);

    const incomplete = multipleDepthPairs.slice(0, -1);
    assert.equal(calculateMemberLevel(incomplete, 'root'), 1);
  });

  test('Sample 2 Stage 1 progresses to Level 2 via outer side-priority positions', () => {
    const stage1 = [
      record('root', null, null),
      record('left', 'root', 'left'),
      record('right', 'root', 'right'),
      record('C', 'left', 'left'),
      record('D', 'right', 'right')
    ];
    assert.equal(calculateMemberLevel(stage1, 'root'), 2);
    assert.equal(calculateMemberLevel(stage1, 'left'), 0);
    assert.equal(calculateMemberLevel(stage1, 'right'), 0);
  });

  test('Sample 2 Stage 2 counts two consecutive full rows', () => {
    const stage2 = [
      record('root', null, null),
      record('A', 'root', 'left'),
      record('B', 'root', 'right'),
      record('C', 'A', 'left'),
      record('D', 'A', 'right'),
      record('E', 'B', 'left'),
      record('F', 'B', 'right')
    ];
    assert.equal(calculateMemberLevel(stage2, 'root'), 2);
    assert.equal(calculateMemberLevel(stage2, 'A'), 1);
    assert.equal(calculateMemberLevel(stage2, 'B'), 1);
    assert.equal(calculateMemberLevel(stage2, 'C'), 0);
    assert.equal(calculateMemberLevel(stage2, 'D'), 0);
    assert.equal(calculateMemberLevel(stage2, 'E'), 0);
    assert.equal(calculateMemberLevel(stage2, 'F'), 0);
  });

  test('placement changes recalculate affected subtree levels', () => {
    const original = [
      record('root', null, null),
      record('left', 'root', 'left'),
      record('right', 'root', 'right'),
      record('left-left', 'left', 'left'),
      record('left-right', 'left', 'right'),
      record('right-left', 'right', 'left'),
      record('right-right', 'right', 'right')
    ];
    assert.equal(calculateMemberLevel(original, 'root'), 2);

    const moved = [
      record('root', null, null),
      record('left', 'root', 'left'),
      record('right', 'root', 'right'),
      record('left-left', 'left', 'left'),
      record('left-right', 'left', 'right'),
      record('right-left', 'right', 'left'),
      record('other', null, null),
      record('right-right', 'other', 'left')
    ];
    assert.equal(calculateMemberLevel(moved, 'root'), 1);
    assert.equal(calculateMemberLevel(moved, 'other'), 0);
  });

  test('Sona tree, gaps in deeper rows, and level progression', () => {
    // Sona: Row 1 complete (Cyon, Apple); Row 2 incomplete (Lays, Maggie, Apple vacant) -> Level 1
    const sonaTree = [
      record('Sona', null, null),
      record('Cyon', 'Sona', 'left'),
      record('Apple', 'Sona', 'right'),
      record('Lays', 'Cyon', 'left'),
      record('Maggie', 'Cyon', 'right'),
      record('Red', 'Lays', 'left')
    ];
    assert.equal(calculateMemberLevel(sonaTree, 'Sona'), 1);
    assert.equal(calculateMemberLevel(sonaTree, 'Cyon'), 1);
    assert.equal(calculateMemberLevel(sonaTree, 'Apple'), 0);

    // Gap in Row 2 (Apple.right missing) blocks Level 2 and Level 3 even if Row 3 has descendants under Cyon
    const withRow3Gap = [
      ...sonaTree,
      record('Lays-R', 'Lays', 'right'),
      record('Maggie-L', 'Maggie', 'left'),
      record('Maggie-R', 'Maggie', 'right'),
      record('Apple-L', 'Apple', 'left')
    ];
    assert.equal(calculateMemberLevel(withRow3Gap, 'Sona'), 1);

    // Filling final vacant Row 2 position (Apple-R) progresses Sona to Level 2
    const withRow2Complete = [
      ...withRow3Gap,
      record('Apple-R', 'Apple', 'right')
    ];
    assert.equal(calculateMemberLevel(withRow2Complete, 'Sona'), 2);
  });

  test('side-priority progression: Cyon Level 2, Sona Level 1, recursive Level 3, and missing first-priority blocks progression', () => {
    // Sona (root) -> Cyon (left), Apple (right); Cyon.left = Lays; Apple.right = vacant -> Sona Level 1
    // Cyon -> Lays (left), Maggie (right); Lays.left = Red; Maggie.right = Chicken -> Cyon Level 2
    const network = [
      record('Sona', null, null),
      record('Cyon', 'Sona', 'left'),
      record('Apple', 'Sona', 'right'),
      record('Lays', 'Cyon', 'left'),
      record('Maggie', 'Cyon', 'right'),
      record('Red', 'Lays', 'left'),
      record('Chicken', 'Maggie', 'right'),
      // Second-priority child on Apple (Apple.left) does NOT advance Sona without Apple.right
      record('Apple-SecondPriority', 'Apple', 'left')
    ];

    assert.equal(calculateMemberLevel(network, 'Sona'), 1);
    assert.equal(calculateMemberLevel(network, 'Cyon'), 2);
    assert.equal(calculateMemberLevel(network, 'Apple'), 0);

    // Recursive Level 3 for Cyon when Red.left and Chicken.right are both occupied
    const deeper = [
      ...network,
      record('Red-L', 'Red', 'left'),
      record('Chicken-R', 'Chicken', 'right')
    ];
    assert.equal(calculateMemberLevel(deeper, 'Cyon'), 3);
    assert.equal(calculateMemberLevel(deeper, 'Sona'), 1);
  });

  test('separate subtrees and incomplete deeper rows', () => {
    const records = [
      record('root', null, null),
      record('A', 'root', 'left'),
      record('B', 'root', 'right'),
      record('C', 'A', 'left'),
      record('D', 'A', 'right'),
      record('X', null, null),
      record('Y', 'X', 'left'),
      record('Z', 'X', 'right')
    ];
    assert.equal(calculateMemberLevel(records, 'root'), 1);
    assert.equal(calculateMemberLevel(records, 'root'), 1);
    assert.equal(calculateMemberLevel(records, 'A'), 1);
    assert.equal(calculateMemberLevel(records, 'X'), 1);
    assert.equal(calculateMemberLevel(records, 'B'), 0);
  });
  assert.equal(status, 403);
  assert.equal(body.success, false);
  assert.equal(nextCalled, false);
});
