const mongoose = require('mongoose');

const User = require('../models/User');
const SponsorPlacementSequence = require('../models/SponsorPlacementSequence');

const placementRelationshipForSequence = ({
  sequence,
  sponsorId,
  directRecruitIds = []
}) => {
  if (!Number.isInteger(sequence) || sequence < 1) {
    throw new Error('Placement sequence must be a positive integer.');
  }
  const placementSide = sequence % 2 === 1 ? 'left' : 'right';
  if (sequence <= 2) {
    return {
      sequence,
      placementParentId: sponsorId,
      placementSide
    };
  }
  const parentId = directRecruitIds[sequence - 3];
  if (!parentId) {
    throw new Error('The required direct recruit placement parent was not found.');
  }
  return {
    sequence,
    placementParentId: parentId,
    placementSide
  };
};

const reserveSponsorSequence = async ({ sponsorId, session }) => {
  const directRecruitCount = await User.countDocuments({ sponsor: sponsorId }).session(session);
  const counter = await SponsorPlacementSequence.findOneAndUpdate(
    { sponsor: sponsorId },
    [
      {
        $set: {
          nextSequence: {
            $add: [
              { $ifNull: ['$nextSequence', directRecruitCount] },
              1
            ]
          }
        }
      }
    ],
    {
      upsert: true,
      new: true,
      session,
      setDefaultsOnInsert: true,
      updatePipeline: true
    }
  );
  return counter.nextSequence;
};

const resolvePlacement = async ({ sponsorId, session }) => {
  if (!mongoose.isValidObjectId(sponsorId)) {
    throw new Error('A valid sponsor identifier is required.');
  }
  const sequence = await reserveSponsorSequence({ sponsorId, session });
  const directRecruitIds = sequence <= 2
    ? []
    : await User.find({ sponsor: sponsorId })
      .select('_id')
      .sort({ createdAt: 1, _id: 1 })
      .skip(sequence - 3)
      .limit(1)
      .session(session)
      .lean()
      .then((records) => records.map((record) => record._id));

  const placement = placementRelationshipForSequence({
    sequence,
    sponsorId,
    directRecruitIds
  });

  const parent = await User.findOne({
    _id: placement.placementParentId,
    role: 'member'
  })
    .session(session)
    .select('_id')
    .lean();
  if (!parent) {
    throw new Error('The placement parent is not an eligible member.');
  }

  const occupied = await User.findOne({
    placementParent: placement.placementParentId,
    placementSide: placement.placementSide
  })
    .session(session)
    .select('_id')
    .lean();
  if (occupied) {
    throw new Error('The calculated placement position is already occupied.');
  }

  return placement;
};

module.exports = {
  placementRelationshipForSequence,
  reserveSponsorSequence,
  resolvePlacement
};
