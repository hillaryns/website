const mongoose = require('mongoose');

const idOf = (value) => {
  if (!value) return null;
  if (typeof value === 'string') return value;
  if (value._id) return value._id.toString();
  return value.toString();
};

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const findNetworkRoot = (records) => {
  const members = records.filter((record) => record.role === 'member');
  const roots = members.filter((record) => !idOf(record.placementParent));
  return roots.sort((left, right) =>
    new Date(left.createdAt || 0).getTime() - new Date(right.createdAt || 0).getTime()
  )[0] || null;
};

const calculateMemberLevel = (records, memberId) => {
  const root = idOf(memberId);
  if (!root) return 0;

  const childrenByParent = new Map();
  records.forEach((record) => {
    const parent = idOf(record.placementParent);
    const side = record.placementSide;
    if (!parent || !['left', 'right'].includes(side)) return;
    const entry = childrenByParent.get(parent) || { left: null, right: null };
    if (side === 'left') entry.left = idOf(record._id || record.id);
    if (side === 'right') entry.right = idOf(record._id || record.id);
    childrenByParent.set(parent, entry);
  });

  const rootEntry = childrenByParent.get(root);
  if (!rootEntry || !rootEntry.left || !rootEntry.right) {
    return 0;
  }

  let level = 1;
  let leftCursor = rootEntry.left;
  let rightCursor = rootEntry.right;
  const visited = new Set([root, leftCursor, rightCursor]);

  while (true) {
    // Left-side descendants prioritize LEFT; right-side descendants prioritize RIGHT
    const nextLeft = childrenByParent.get(leftCursor)?.left || null;
    const nextRight = childrenByParent.get(rightCursor)?.right || null;
    if (!nextLeft || !nextRight) {
      return level;
    }
    if (visited.has(nextLeft) || visited.has(nextRight)) {
      return level;
    }
    visited.add(nextLeft);
    visited.add(nextRight);
    level += 1;
    leftCursor = nextLeft;
    rightCursor = nextRight;
  }
};

const validatePlacementData = ({
  memberId,
  placementParentId,
  placementSide,
  records = []
}) => {
  const member = idOf(memberId);
  const parent = idOf(placementParentId);
  const side = placementSide || null;

  if (!member) throw new Error('Member identifier is required.');
  if ((parent && !side) || (!parent && side)) {
    throw new Error('Placement parent and placement side must be provided together.');
  }
  if (side && !['left', 'right'].includes(side)) {
    throw new Error('Placement side must be left or right.');
  }
  if (!parent) return true;
  if (parent === member) throw new Error('A member cannot be placed beneath itself.');

  const recordMap = new Map(records.map((record) => [idOf(record._id || record.id), record]));
  const duplicate = records.find((record) => {
    const recordId = idOf(record._id || record.id);
    return recordId !== member &&
      idOf(record.placementParent) === parent &&
      record.placementSide === side;
  });
  if (duplicate) throw new Error('This placement position is already occupied.');

  const visited = new Set();
  let cursor = parent;
  while (cursor) {
    if (cursor === member) {
      throw new Error('A member cannot be placed beneath its descendant.');
    }
    if (visited.has(cursor)) throw new Error('Circular placement relationship detected.');
    visited.add(cursor);
    const record = recordMap.get(cursor);
    cursor = record ? idOf(record.placementParent) : null;
  }
  return true;
};

const validateSponsorData = ({
  memberId,
  sponsorId,
  records = []
}) => {
  const member = idOf(memberId);
  const sponsor = idOf(sponsorId);
  if (!member) throw new Error('Member identifier is required.');
  if (!sponsor) return true;
  if (sponsor === member) throw new Error('A member cannot sponsor themselves.');

  const recordMap = new Map(records.map((record) => [
    idOf(record._id || record.id),
    record
  ]));
  const visited = new Set();
  let cursor = sponsor;
  while (cursor) {
    if (cursor === member) {
      throw new Error('A sponsor relationship cannot be circular.');
    }
    if (visited.has(cursor)) {
      throw new Error('Circular sponsor relationship detected.');
    }
    visited.add(cursor);
    const record = recordMap.get(cursor);
    cursor = record ? idOf(record.sponsor) : null;
  }
  return true;
};

const buildTreeFromRecords = ({
  records,
  rootId,
  depth = 3,
  includeVacancies = true,
  levelRecords = records
}) => {
  const root = idOf(rootId);
  if (!root) return null;
  const byId = new Map();
  const childrenByParent = new Map();

  records.forEach((record) => {
    const id = idOf(record._id || record.id);
    byId.set(id, record);
    const parent = idOf(record.placementParent);
    if (!parent) return;
    const list = childrenByParent.get(parent) || [];
    list.push(record);
    childrenByParent.set(parent, list);
  });

  const buildNode = (record, level, remainingDepth) => {
    const id = idOf(record._id || record.id);
    const children = childrenByParent.get(id) || [];
    const left = children.find((child) => child.placementSide === 'left');
    const right = children.find((child) => child.placementSide === 'right');
    const node = {
      id,
      memberId: record.memberId || null,
      name: record.name,
      status: record.status,
      treeLevel: calculateMemberLevel(levelRecords, id),
      placementSide: record.placementSide || null,
      placementParentId: idOf(record.placementParent),
      sponsorId: idOf(record.sponsor),
      hasLeft: Boolean(left),
      hasRight: Boolean(right),
      childrenLoaded: remainingDepth > 0,
      left: null,
      right: null
    };

    if (remainingDepth <= 0) {
      if (includeVacancies) {
        node.left = left ? { id: `unloaded-${id}-left`, vacant: false, loaded: false, placementSide: 'left' } : { id: `vacant-${id}-left`, vacant: true, placementSide: 'left' };
        node.right = right ? { id: `unloaded-${id}-right`, vacant: false, loaded: false, placementSide: 'right' } : { id: `vacant-${id}-right`, vacant: true, placementSide: 'right' };
      }
      return node;
    }

    node.left = left
      ? buildNode(left, level + 1, remainingDepth - 1)
      : includeVacancies
        ? { id: `vacant-${id}-left`, vacant: true, placementSide: 'left' }
        : null;
    node.right = right
      ? buildNode(right, level + 1, remainingDepth - 1)
      : includeVacancies
        ? { id: `vacant-${id}-right`, vacant: true, placementSide: 'right' }
        : null;
    return node;
  };

  const rootRecord = byId.get(root);
  return rootRecord ? buildNode(rootRecord, 0, depth) : null;
};

const isDescendantOf = ({ memberId, ancestorId, records }) => {
  const member = idOf(memberId);
  const ancestor = idOf(ancestorId);
  if (!member || !ancestor) return false;
  if (member === ancestor) return true;
  const map = new Map(records.map((record) => [idOf(record._id || record.id), record]));
  const visited = new Set();
  let cursor = member;
  while (cursor && !visited.has(cursor)) {
    visited.add(cursor);
    const record = map.get(cursor);
    if (!record) return false;
    cursor = idOf(record.placementParent);
    if (cursor === ancestor) return true;
  }
  return false;
};

const isValidObjectId = (value) => mongoose.isValidObjectId(value);

const relationshipColorFor = ({
  memberId,
  sponsorId,
  viewerId,
  sponsorMap = new Map()
}) => {
  const member = idOf(memberId);
  const sponsor = idOf(sponsorId);
  const viewer = idOf(viewerId);
  if (!viewer) return 'neutral';
  if (member === viewer) return 'self';
  if (sponsor === viewer) return 'direct';

  const seen = new Set();
  let cursor = sponsor;
  while (cursor && !seen.has(cursor)) {
    seen.add(cursor);
    if (cursor === viewer) return 'indirect';
    cursor = idOf(sponsorMap.get(cursor));
  }
  return 'other';
};

module.exports = {
  buildTreeFromRecords,
  calculateMemberLevel,
  escapeRegex,
  findNetworkRoot,
  idOf,
  isDescendantOf,
  isValidObjectId,
  relationshipColorFor,
  validateSponsorData,
  validatePlacementData
};
