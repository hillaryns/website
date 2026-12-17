const mongoose = require('mongoose');
const User = require('../models/User');
const Transaction = require('../models/Transaction');
const {
  buildTreeFromRecords,
  calculateMemberLevel,
  escapeRegex,
  findNetworkRoot,
  idOf,
  isDescendantOf,
  isValidObjectId,
  relationshipColorFor
} = require('../services/treeService');

const error = (res, status, message) =>
  res.status(status).json({ success: false, message });

const queryDepth = (value) => Math.min(4, Math.max(1, Number.parseInt(value, 10) || 3));

const resolveMember = async (identifier) => {
  if (!identifier) return null;
  const filter = isValidObjectId(identifier)
    ? { _id: identifier }
    : { memberId: identifier };
  return User.findOne({ ...filter, role: 'member' }).lean();
};

const getNetworkRoot = async () => {
  const members = await User.find({ role: 'member' })
    .select('_id role placementParent createdAt')
    .lean();
  return findNetworkRoot(members);
};

const loadTreeRecords = async (rootId, depth) => {
  const records = [];
  const root = await User.findOne({ _id: rootId, role: 'member' }).lean();
  if (!root) return records;
  records.push(root);
  let frontier = [rootId.toString()];

  for (let level = 0; level < depth; level += 1) {
    if (!frontier.length) break;
    const children = await User.find({
      role: 'member',
      placementParent: { $in: frontier.map((id) => new mongoose.Types.ObjectId(id)) }
    })
      .select('_id name memberId status sponsor placementParent placementSide createdAt')
      .sort({ placementSide: 1, createdAt: 1 })
      .lean();
    if (!children.length) break;
    records.push(...children);
    frontier = children.map((child) => child._id.toString());
  }
  return records;
};

const loadPlacementRecords = async () =>
  User.find({ role: 'member' })
    .select('_id placementParent placementSide')
    .lean();

const getCommissionSummary = async (memberIds) => {
  if (!memberIds.length) return new Map();
  const rows = await Transaction.aggregate([
    {
      $match: {
        member: { $in: memberIds.map((id) => new mongoose.Types.ObjectId(id)) },
        status: 'COMPLETED',
        category: { $in: ['DIRECT_REFERRAL', 'BINARY_PAIR', 'LEVEL_BONUS'] }
      }
    },
    {
      $group: {
        _id: { member: '$member', category: '$category' },
        total: { $sum: '$amount' },
        count: { $sum: 1 }
      }
    }
  ]);
  const summary = new Map();
  rows.forEach((row) => {
    const id = row._id.member.toString();
    const current = summary.get(id) || {};
    current[row._id.category] = { total: row.total, count: row.count };
    summary.set(id, current);
  });
  return summary;
};

const getRelationshipColor = async ({ node, viewerId }) => {
  if (!viewerId) return 'neutral';
  const sponsorMap = new Map();
  let cursor = node.sponsorId;
  const seen = new Set();
  while (cursor && !seen.has(cursor)) {
    seen.add(cursor);
    const sponsorRecord = await User.findOne({ _id: cursor, role: 'member' })
      .select('sponsor')
      .lean();
    const sponsorId = idOf(sponsorRecord?.sponsor);
    sponsorMap.set(cursor, sponsorId);
    cursor = sponsorId;
  }
  return relationshipColorFor({
    memberId: node.id,
    sponsorId: node.sponsorId,
    viewerId,
    sponsorMap
  });
};

const decorateTree = async (tree, rootId, viewerId) => {
  if (!tree) return null;
  const ids = [];
  const visit = (node) => {
    if (!node || node.vacant || !node.id) return;
    ids.push(node.id);
    visit(node.left);
    visit(node.right);
  };
  visit(tree);
  const commissionSummary = await getCommissionSummary(ids);

  const decorate = async (node) => {
    if (!node || node.vacant) return node;
    const summary = commissionSummary.get(node.id) || {};
    node.commissionSummary = {
      directReferral: summary.DIRECT_REFERRAL || { total: 0, count: 0 },
      binaryPair: summary.BINARY_PAIR || { total: 0, count: 0 },
      levelBonus: summary.LEVEL_BONUS || { total: 0, count: 0 }
    };
    node.paidPairs = summary.BINARY_PAIR?.count || 0;
    node.relationshipColor = await getRelationshipColor({ node, viewerId });
    await Promise.all([
      decorate(node.left),
      decorate(node.right)
    ]);
    return node;
  };
  await decorate(tree);
  tree.rootId = rootId;
  return tree;
};

const getSearchMatches = async ({ query, rootId, scopeMemberId }) => {
  if (!query?.trim()) return [];
  const term = escapeRegex(query.trim());
  const matches = await User.find({
    role: 'member',
    $or: [
      { name: { $regex: term, $options: 'i' } },
      { memberId: { $regex: term, $options: 'i' } }
    ]
  })
    .select('_id name memberId status placementParent placementSide')
    .sort({ name: 1 })
    .limit(50)
    .lean();

  if (!scopeMemberId) return matches;
  const authorized = [];
  for (const match of matches) {
    const chain = [];
    let cursor = match;
    const seen = new Set();
    while (cursor && !seen.has(cursor._id.toString())) {
      seen.add(cursor._id.toString());
      chain.push(cursor);
      if (cursor._id.toString() === scopeMemberId) break;
      cursor = cursor.placementParent
        ? await User.findById(cursor.placementParent).select('_id placementParent').lean()
        : null;
    }
    if (chain.some((item) => item._id.toString() === scopeMemberId)) authorized.push(match);
  }
  return authorized;
};

const getMemberDetails = async (memberId) => {
  const member = await User.findOne({ _id: memberId, role: 'member' })
    .populate('sponsor', 'name memberId email status')
    .populate('placementParent', 'name memberId email status')
    .lean();
  if (!member) return null;

  const [placementChildren, directReferrals, commissionRows, placementRecords] = await Promise.all([
    User.find({ role: 'member', placementParent: memberId })
      .select('_id name memberId status placementSide')
      .sort({ placementSide: 1 })
      .lean(),
    User.find({ role: 'member', sponsor: memberId })
      .select('_id name memberId status')
      .sort({ createdAt: 1 })
      .lean(),
    Transaction.aggregate([
      {
        $match: {
          member: new mongoose.Types.ObjectId(memberId),
          status: 'COMPLETED',
          category: { $in: ['DIRECT_REFERRAL', 'BINARY_PAIR', 'LEVEL_BONUS'] }
        }
      },
      {
        $group: {
          _id: '$category',
          total: { $sum: '$amount' },
          count: { $sum: 1 }
        }
      }
    ]),
    loadPlacementRecords()
  ]);

  const commission = Object.fromEntries(commissionRows.map((row) => [row._id, row]));
  const left = placementChildren.find((child) => child.placementSide === 'left');
  const right = placementChildren.find((child) => child.placementSide === 'right');

  let downlineCount = 0;
  let frontier = [memberId];
  while (frontier.length) {
    const children = await User.find({ role: 'member', placementParent: { $in: frontier } })
      .select('_id')
      .lean();
    downlineCount += children.length;
    frontier = children.map((child) => child._id.toString());
  }

  let indirectReferralCount = 0;
  const directReferralIds = directReferrals.map((referral) => referral._id);
  let indirectFrontier = directReferralIds;
  const indirectSeen = new Set(directReferralIds.map((id) => id.toString()));
  while (indirectFrontier.length) {
    const children = await User.find({
      role: 'member',
      sponsor: { $in: indirectFrontier }
    })
      .select('_id')
      .lean();
    const next = [];
    children.forEach((child) => {
      const id = child._id.toString();
      if (!indirectSeen.has(id)) {
        indirectSeen.add(id);
        indirectReferralCount += 1;
        next.push(child._id);
      }
    });
    indirectFrontier = next;
  }

  const treeLevel = calculateMemberLevel(placementRecords, memberId);

  return {
    member,
    sponsor: member.sponsor || null,
    placementParent: member.placementParent || null,
    directReferrals,
    indirectReferralCount,
    placementChildren,
    downlineCount,
    treeLevel,
    pairProgress: {
      leftOccupied: Boolean(left),
      rightOccupied: Boolean(right),
      complete: Boolean(left && right)
    },
    paidPairs: commission.BINARY_PAIR?.count || 0,
    commissionSummary: {
      directReferral: commission.DIRECT_REFERRAL || { total: 0, count: 0 },
      binaryPair: commission.BINARY_PAIR || { total: 0, count: 0 },
      levelBonus: commission.LEVEL_BONUS || { total: 0, count: 0 }
    }
  };
};

const buildTreeResponse = async ({ rootId, depth, search, scopeMemberId, viewerId }) => {
  const [records, levelRecords] = await Promise.all([
    loadTreeRecords(rootId, depth),
    loadPlacementRecords()
  ]);
  const tree = buildTreeFromRecords({ records, rootId, depth, levelRecords });
  const decorated = await decorateTree(tree, rootId, viewerId);
  const details = await getMemberDetails(rootId);
  const searchMatches = await getSearchMatches({ query: search, rootId, scopeMemberId });
  return { root: decorated, details, searchMatches };
};

const adminTree = async (req, res) => {
  try {
    const root = await getNetworkRoot();
    if (!root) return res.json({ success: true, data: { root: null, searchMatches: [] } });
    let perspective = null;
    if (req.query.perspectiveMemberId) {
      perspective = await resolveMember(req.query.perspectiveMemberId);
      if (!perspective) return error(res, 404, 'Selected perspective member not found.');
    }
    const data = await buildTreeResponse({
      rootId: root._id.toString(),
      depth: queryDepth(req.query.depth),
      search: req.query.search,
      viewerId: perspective?._id.toString() || null
    });
    return res.json({ success: true, data });
  } catch (err) {
    return error(res, 500, 'Unable to load admin binary tree.');
  }
};

const adminTreeMember = async (req, res) => {
  try {
    const member = await resolveMember(req.params.memberId);
    if (!member) return error(res, 404, 'Member not found.');
    let perspective = null;
    if (req.query.perspectiveMemberId) {
      perspective = await resolveMember(req.query.perspectiveMemberId);
      if (!perspective) return error(res, 404, 'Selected perspective member not found.');
    }
    const depth = queryDepth(req.query.depth);
    const [records, levelRecords] = await Promise.all([
      loadTreeRecords(member._id.toString(), depth),
      loadPlacementRecords()
    ]);
    const tree = await decorateTree(
      buildTreeFromRecords({
        records,
        rootId: member._id.toString(),
        depth,
        levelRecords
      }),
      member._id.toString(),
      perspective?._id.toString() || null
    );
    const details = await getMemberDetails(member._id.toString());
    return res.json({ success: true, data: { root: tree, details } });
  } catch (err) {
    return error(res, 500, 'Unable to load member binary tree.');
  }
};

const memberTree = async (req, res) => {
  try {
    const member = await User.findOne({ _id: req.user.userId, role: 'member' }).lean();
    if (!member) return error(res, 404, 'Member not found.');
    const data = await buildTreeResponse({
      rootId: member._id.toString(),
      depth: queryDepth(req.query.depth),
      search: req.query.search,
      scopeMemberId: member._id.toString(),
      viewerId: member._id.toString()
    });
    return res.json({ success: true, data });
  } catch (err) {
    return error(res, 500, 'Unable to load member binary tree.');
  }
};

const memberTreeMember = async (req, res) => {
  try {
    const current = await User.findOne({ _id: req.user.userId, role: 'member' }).lean();
    const target = await resolveMember(req.params.memberId);
    if (!current || !target) return error(res, 404, 'Member not found.');

    const chain = [];
    let cursor = target;
    const seen = new Set();
    while (cursor && !seen.has(cursor._id.toString())) {
      seen.add(cursor._id.toString());
      chain.push(cursor);
      if (cursor._id.toString() === current._id.toString()) break;
      cursor = cursor.placementParent
        ? await User.findById(cursor.placementParent).select('_id placementParent').lean()
        : null;
    }
    if (!isDescendantOf({
      memberId: target._id,
      ancestorId: current._id,
      records: chain
    })) {
      return error(res, 403, 'You are not authorized to view this member tree.');
    }

    const depth = queryDepth(req.query.depth);
    const [records, levelRecords] = await Promise.all([
      loadTreeRecords(target._id.toString(), depth),
      loadPlacementRecords()
    ]);
    const tree = await decorateTree(
      buildTreeFromRecords({
        records,
        rootId: target._id.toString(),
        depth,
        levelRecords
      }),
      target._id.toString(),
      current._id.toString()
    );
    const details = await getMemberDetails(target._id.toString());
    return res.json({ success: true, data: { root: tree, details } });
  } catch (err) {
    return error(res, 500, 'Unable to load member binary tree.');
  }
};

module.exports = {
  adminTree,
  adminTreeMember,
  memberTree,
  memberTreeMember
};
