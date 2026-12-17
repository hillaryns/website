
const mongoose = require('mongoose');

const User = require('../models/User');
const SponsorPlacementSequence = require('../models/SponsorPlacementSequence');

const idOf = (value) => {
  if (!value) return null;
  if (typeof value === 'string') return value;
  if (value._id) return value._id.toString();
  return value.toString();
};

/**
 * Reserve a unique sequence number for each sponsor.
 */
const reserveSponsorSequence = async ({ sponsorId, session }) => {
  if (!session) {
    throw new Error('A MongoDB session is required for placement locking.');
  }

  const counter = await SponsorPlacementSequence.findOneAndUpdate(
    { sponsor: sponsorId },
    {
      $inc: { nextSequence: 1 },
      $setOnInsert: { sponsor: sponsorId }
    },
    {
      upsert: true,
      new: true,
      session,
      setDefaultsOnInsert: true
    }
  );

  if (!counter) {
    throw new Error('Unable to reserve sponsor placement sequence.');
  }

  return counter.nextSequence;
};

/**
 * Generate placement paths.
 *
 * ROOT SPONSOR (Sona):
 * L -> R -> LL -> RR -> LLL -> RRR
 * -> LLLL -> RRRR ...
 *
 * EVERY OTHER SPONSOR:
 * L -> R -> LL -> LR -> LLL -> LLR
 * -> LLLL -> LLLR ...
 *
 * All paths are relative to the sponsor.
 */
const generatePlacementPaths = (isRoot, maxDepth) => {
  const paths = ['L', 'R'];

  for (let depth = 2; depth <= maxDepth; depth++) {
    if (isRoot) {
      paths.push('L'.repeat(depth));
      paths.push('R'.repeat(depth));
    } else {
      const leftSpine = 'L'.repeat(depth - 1);

      paths.push(leftSpine + 'L');
      paths.push(leftSpine + 'R');
    }
  }

  return paths;
};

/**
 * Find the first available position in a sponsor's
 * independent placement sequence.
 *
 * An ancestor's placement can occupy a descendant's
 * position. Occupied positions are never overwritten.
 *
 * If a candidate is already occupied, continue to the
 * next candidate in that sponsor's sequence.
 */
const findSidePriorityPlacementSlot = ({
  sponsorId,
  records = []
}) => {
  const startId = idOf(sponsorId);

  if (!startId) {
    throw new Error('A valid sponsor identifier is required.');
  }

  const recordMap = new Map();
  const slotMap = new Map();

  // Build the member and occupied-slot maps.
  for (const record of records) {
    const recordId = idOf(record._id || record.id);

    if (recordId) {
      recordMap.set(recordId, record);
    }

    const parentId = idOf(record.placementParent);
    const side = record.placementSide;

    if (!parentId || !['left', 'right'].includes(side)) {
      continue;
    }

    const key = `${parentId}:${side}`;

    if (slotMap.has(key)) {
      throw new Error(`Duplicate placement detected: ${key}`);
    }

    slotMap.set(key, record);
  }

  // Determine whether this sponsor is the root.
  // A root sponsor has no placement parent.
  const sponsorRecord = recordMap.get(startId);

  const isRoot =
    !sponsorRecord ||
    !idOf(sponsorRecord.placementParent);

  // Non-root sponsors must exist in the placement tree.
  if (!isRoot && !sponsorRecord) {
    throw new Error('Sponsor is not present in the placement tree.');
  }

  // Generate enough candidates for the existing tree.
  const candidatePaths = generatePlacementPaths(
    isRoot,
    records.length + 2
  );

  // Check candidates in their exact sequence.
  for (const path of candidatePaths) {
    let currentId = startId;
    let occupied = true;

    for (let index = 0; index < path.length; index++) {
      const side =
        path[index] === 'L' ? 'left' : 'right';

      const key = `${currentId}:${side}`;
      const child = slotMap.get(key);

      if (!child) {
        // This is the first empty position on this path.
        // Earlier sequence positions have already been checked.
        return {
          placementParentId: currentId,
          placementSide: side
        };
      }

      currentId = idOf(child._id || child.id);

      if (!currentId) {
        throw new Error('Invalid member found in placement tree.');
      }
    }

    if (occupied) {
      // This complete candidate path is already occupied.
      // Continue to the next candidate.
      continue;
    }
  }

  throw new Error('Unable to find an available placement position.');
};

/**
 * Backward-compatible function name.
 */
const findFirstAvailableOuterZigzagSlot =
  findSidePriorityPlacementSlot;

/**
 * Resolve and reserve placement during registration.
 *
 * Must run inside a MongoDB transaction.
 */
const resolvePlacement = async ({ sponsorId, session }) => {
  if (!mongoose.isValidObjectId(sponsorId)) {
    throw new Error('A valid sponsor identifier is required.');
  }

  if (!session) {
    throw new Error('A MongoDB session is required for placement.');
  }

  const sponsor = await User.findOne({
    _id: sponsorId,
    role: 'member',
    status: 'active'
  })
    .session(session)
    .select('_id')
    .lean();

  if (!sponsor) {
    throw new Error('The sponsor is not an eligible active member.');
  }

  const sequence = await reserveSponsorSequence({
    sponsorId: sponsor._id,
    session
  });

  const records = await User.find({
    role: 'member'
  })
    .select('_id sponsor placementParent placementSide')
    .session(session)
    .lean();

  const slot = findSidePriorityPlacementSlot({
    sponsorId: sponsor._id,
    records
  });

  return {
    sequence,
    placementParentId: new mongoose.Types.ObjectId(
      slot.placementParentId
    ),
    placementSide: slot.placementSide
  };
};

module.exports = {
  findSidePriorityPlacementSlot,
  findFirstAvailableOuterZigzagSlot,
  reserveSponsorSequence,
  resolvePlacement
};
