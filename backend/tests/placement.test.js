const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

const User = require('../models/User');
const SponsorPlacementSequence = require('../models/SponsorPlacementSequence');
const {
  findSidePriorityPlacementSlot,
  resolvePlacement
} = require('../services/placementService');

const makeChain = (execute) => {
  const query = {
    select() { return query; },
    session() { return query; },
    lean() { return query; },
    then(resolve, reject) {
      return Promise.resolve().then(() => execute()).then(resolve, reject);
    }
  };
  return query;
};

const setupPlacementStore = (t, initialUsers = []) => {
  const users = [...initialUsers];
  const sequences = new Map();
  const idEq = (a, b) => a && b && a.toString() === b.toString();

  t.mock.method(User, 'countDocuments', (filter = {}) => makeChain(() => (
    users.filter((u) => !filter.sponsor || idEq(u.sponsor, filter.sponsor)).length
  )));

  t.mock.method(User, 'find', (filter = {}) => makeChain(() => (
    users.filter((u) => (
      (!filter.role || u.role === filter.role) &&
      (!filter.sponsor || idEq(u.sponsor, filter.sponsor))
    ))
  )));

  t.mock.method(User, 'findOne', (filter = {}) => makeChain(() => {
    if (filter._id) {
      return users.find((u) => idEq(u._id, filter._id) && (!filter.role || u.role === filter.role)) || null;
    }
    if (filter.placementParent && filter.placementSide) {
      return users.find(
        (u) => idEq(u.placementParent, filter.placementParent) && u.placementSide === filter.placementSide
      ) || null;
    }
    return null;
  }));

  t.mock.method(SponsorPlacementSequence, 'findOneAndUpdate', async (filter, update) => {
    const key = filter.sponsor.toString();
    const existing = sequences.has(key) ? sequences.get(key) : null;
    const base = existing !== null ? existing : update[0].$set.nextSequence.$add[0].$ifNull[1];
    const next = base + 1;
    sequences.set(key, next);
    return { sponsor: filter.sponsor, nextSequence: next };
  });

  const insertMemberWithUniqueSlot = (member) => {
    const conflict = users.find(
      (u) => idEq(u.placementParent, member.placementParent) && u.placementSide === member.placementSide
    );
    if (conflict) {
      const err = new Error('E11000 duplicate key error on placementParent_1_placementSide_1');
      err.code = 11000;
      throw err;
    }
    users.push(member);
    return member;
  };

  return {
    users,
    sequences,
    insertMemberWithUniqueSlot,
    recruit: async (sponsorId, name) => {
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const placement = await resolvePlacement({ sponsorId, session: null });
        const candidate = {
          _id: new mongoose.Types.ObjectId(),
          name,
          role: 'member',
          sponsor: sponsorId,
          sponsorSequence: placement.sequence,
          placementParent: placement.placementParentId,
          placementSide: placement.placementSide,
          createdAt: new Date(Date.now() + users.length * 10)
        };
        try {
          insertMemberWithUniqueSlot(candidate);
          return { placement, user: candidate };
        } catch (err) {
          if (err.code === 11000 && attempt < 4) continue;
          throw err;
        }
      }
      throw new Error('Failed to place recruit after retries.');
    }
  };
};

test('LEFT-side node prioritizes LEFT then RIGHT', async (t) => {
  const rootId = new mongoose.Types.ObjectId();
  const leftNodeId = new mongoose.Types.ObjectId();

  const store = setupPlacementStore(t, [
    { _id: rootId, name: 'Root', role: 'member', sponsor: null, placementParent: null, placementSide: null },
    { _id: leftNodeId, name: 'LeftNode', role: 'member', sponsor: rootId, placementParent: rootId, placementSide: 'left' }
  ]);

  const r1 = await store.recruit(leftNodeId, 'L-1');
  assert.equal(r1.placement.placementParentId.toString(), leftNodeId.toString());
  assert.equal(r1.placement.placementSide, 'left');

  const r2 = await store.recruit(leftNodeId, 'L-2');
  assert.equal(r2.placement.placementParentId.toString(), leftNodeId.toString());
  assert.equal(r2.placement.placementSide, 'right');
});

test('RIGHT-side node prioritizes RIGHT then LEFT', async (t) => {
  const rootId = new mongoose.Types.ObjectId();
  const rightNodeId = new mongoose.Types.ObjectId();

  const store = setupPlacementStore(t, [
    { _id: rootId, name: 'Root', role: 'member', sponsor: null, placementParent: null, placementSide: null },
    { _id: rightNodeId, name: 'RightNode', role: 'member', sponsor: rootId, placementParent: rootId, placementSide: 'right' }
  ]);

  const r1 = await store.recruit(rightNodeId, 'R-1');
  assert.equal(r1.placement.placementParentId.toString(), rightNodeId.toString());
  assert.equal(r1.placement.placementSide, 'right');

  const r2 = await store.recruit(rightNodeId, 'R-2');
  assert.equal(r2.placement.placementParentId.toString(), rightNodeId.toString());
  assert.equal(r2.placement.placementSide, 'left');
});

test('recursive placement follows each node own side: Cyon places under Maggie RIGHT after Lays LEFT is Red', async (t) => {
  const sonaId = new mongoose.Types.ObjectId();
  const cyonId = new mongoose.Types.ObjectId();
  const laysId = new mongoose.Types.ObjectId();
  const maggieId = new mongoose.Types.ObjectId();
  const redId = new mongoose.Types.ObjectId();

  const store = setupPlacementStore(t, [
    { _id: sonaId, name: 'Sona', role: 'member', sponsor: null, placementParent: null, placementSide: null },
    { _id: cyonId, name: 'Cyon', role: 'member', sponsor: sonaId, placementParent: sonaId, placementSide: 'left' },
    { _id: laysId, name: 'Lays', role: 'member', sponsor: sonaId, placementParent: cyonId, placementSide: 'left' },
    { _id: maggieId, name: 'Maggie', role: 'member', sponsor: cyonId, placementParent: cyonId, placementSide: 'right' },
    { _id: redId, name: 'Red', role: 'member', sponsor: cyonId, placementParent: laysId, placementSide: 'left' }
  ]);

  // First-priority of Maggie (RIGHT-side node) is Maggie RIGHT
  const next1 = await store.recruit(cyonId, 'Next-1');
  assert.equal(next1.placement.placementParentId.toString(), maggieId.toString());
  assert.equal(next1.placement.placementSide, 'right');

  // Now all first-priority slots at depth 2 (Lays.left, Maggie.right) are occupied;
  // second-priority slots at depth 2 are Lays.right (left-side node) then Maggie.left (right-side node)
  const next2 = await store.recruit(cyonId, 'Next-2');
  assert.equal(next2.placement.placementParentId.toString(), laysId.toString());
  assert.equal(next2.placement.placementSide, 'right');

  const next3 = await store.recruit(cyonId, 'Next-3');
  assert.equal(next3.placement.placementParentId.toString(), maggieId.toString());
  assert.equal(next3.placement.placementSide, 'left');
});

test('existing occupied positions are never overwritten (even with Chicken at Maggie LEFT)', async (t) => {
  const sonaId = new mongoose.Types.ObjectId();
  const cyonId = new mongoose.Types.ObjectId();
  const laysId = new mongoose.Types.ObjectId();
  const maggieId = new mongoose.Types.ObjectId();
  const redId = new mongoose.Types.ObjectId();
  const chickenId = new mongoose.Types.ObjectId();

  const store = setupPlacementStore(t, [
    { _id: sonaId, name: 'Sona', role: 'member', sponsor: null, placementParent: null, placementSide: null },
    { _id: cyonId, name: 'Cyon', role: 'member', sponsor: sonaId, placementParent: sonaId, placementSide: 'left' },
    { _id: laysId, name: 'Lays', role: 'member', sponsor: sonaId, placementParent: cyonId, placementSide: 'left' },
    { _id: maggieId, name: 'Maggie', role: 'member', sponsor: cyonId, placementParent: cyonId, placementSide: 'right' },
    { _id: redId, name: 'Red', role: 'member', sponsor: cyonId, placementParent: laysId, placementSide: 'left' },
    { _id: chickenId, name: 'Chicken', role: 'member', sponsor: cyonId, placementParent: maggieId, placementSide: 'left' }
  ]);

  const next = await store.recruit(cyonId, 'NewMember');
  assert.equal(next.placement.placementParentId.toString(), maggieId.toString());
  assert.equal(next.placement.placementSide, 'right');
  // Chicken remains untouched at Maggie LEFT
  const chicken = store.users.find((u) => u._id.toString() === chickenId.toString());
  assert.equal(chicken.placementParent.toString(), maggieId.toString());
  assert.equal(chicken.placementSide, 'left');
});

test('independent sponsors start from their own node and side priority', async (t) => {
  const sonaId = new mongoose.Types.ObjectId();
  const cyonId = new mongoose.Types.ObjectId();
  const appleId = new mongoose.Types.ObjectId();

  const store = setupPlacementStore(t, [
    { _id: sonaId, name: 'Sona', role: 'member', sponsor: null, placementParent: null, placementSide: null },
    { _id: cyonId, name: 'Cyon', role: 'member', sponsor: sonaId, placementParent: sonaId, placementSide: 'left' },
    { _id: appleId, name: 'Apple', role: 'member', sponsor: sonaId, placementParent: sonaId, placementSide: 'right' }
  ]);

  // Apple (RIGHT-side) prioritizes Apple RIGHT
  const appleR1 = await store.recruit(appleId, 'Apple-R1');
  assert.equal(appleR1.placement.placementParentId.toString(), appleId.toString());
  assert.equal(appleR1.placement.placementSide, 'right');

  // Cyon (LEFT-side) prioritizes Cyon LEFT
  const cyonR1 = await store.recruit(cyonId, 'Cyon-R1');
  assert.equal(cyonR1.placement.placementParentId.toString(), cyonId.toString());
  assert.equal(cyonR1.placement.placementSide, 'left');
});

test('concurrent registrations cannot select the same position and retry cleanly', async (t) => {
  const cyonId = new mongoose.Types.ObjectId();
  const laysId = new mongoose.Types.ObjectId();

  const store = setupPlacementStore(t, [
    { _id: cyonId, name: 'Cyon', role: 'member', sponsor: null, placementParent: null, placementSide: 'left' },
    { _id: laysId, name: 'Lays', role: 'member', sponsor: cyonId, placementParent: cyonId, placementSide: 'left' }
  ]);

  const [res1, res2] = await Promise.all([
    store.recruit(cyonId, 'Concurrent-1'),
    store.recruit(cyonId, 'Concurrent-2')
  ]);

  const slots = [
    `${res1.placement.placementParentId}:${res1.placement.placementSide}`,
    `${res2.placement.placementParentId}:${res2.placement.placementSide}`
  ].sort();

  assert.deepEqual(slots, [
    `${cyonId}:right`,
    `${laysId}:left`
  ].sort());
});

test('cycle safety: circular placementParent relationships throw instead of looping', () => {
  const a = new mongoose.Types.ObjectId();
  const b = new mongoose.Types.ObjectId();
  const c = new mongoose.Types.ObjectId();
  const d = new mongoose.Types.ObjectId();
  const e = new mongoose.Types.ObjectId();
  const f = new mongoose.Types.ObjectId();

  assert.throws(
    () => findSidePriorityPlacementSlot({
      sponsorId: a,
      records: [
        { _id: b, placementParent: a, placementSide: 'left' },
        { _id: c, placementParent: a, placementSide: 'right' },
        { _id: a, placementParent: b, placementSide: 'left' },
        { _id: e, placementParent: b, placementSide: 'right' },
        { _id: d, placementParent: c, placementSide: 'right' },
        { _id: f, placementParent: c, placementSide: 'left' }
      ]
    }),
    /Circular placement relationship detected/
  );
});
