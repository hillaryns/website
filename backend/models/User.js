
const mongoose = require('mongoose');
const {
  validatePlacementData,
  validateSponsorData
} = require('../services/treeService');

const validateRoleRelationships = async (user) => {
  const role = user.role;
  const sponsor = user.sponsor;
  const placementParent = user.placementParent;
  const placementSide = user.placementSide;

  if (role === 'admin') {
    if (sponsor || placementParent || placementSide) {
      throw new Error(
        'An admin account cannot participate in the member network.'
      );
    }
    return;
  }

  if (sponsor) {
    const sponsorRecord = await user.constructor
      .findById(sponsor)
      .select('role')
      .lean();

    if (!sponsorRecord || sponsorRecord.role !== 'member') {
      throw new Error('Sponsor must be a member account.');
    }
  }

  if (placementParent) {
    const parentRecord = await user.constructor
      .findById(placementParent)
      .select('role')
      .lean();

    if (!parentRecord || parentRecord.role !== 'member') {
      throw new Error('Placement parent must be a member account.');
    }
  }
};

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true
    },

    password: {
      type: String,
      required: true,
      select: false
    },

    role: {
      type: String,
      enum: ['admin', 'member'],
      required: true,
      default: 'member'
    },

    memberId: {
      type: String,
      unique: true,
      sparse: true,
      trim: true
    },

    username: {
      type: String,
      unique: true,
      sparse: true,
      lowercase: true,
      trim: true
    },

    phone: {
      type: String,
      trim: true,
      default: null
    },

    referralCode: {
      type: String,
      unique: true,
      sparse: true,
      uppercase: true,
      trim: true
    },

    sponsor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },

    sponsorSequence: {
      type: Number,
      default: null,
      min: 1
    },

    placementParent: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },

    placementSide: {
      type: String,
      enum: ['left', 'right', null],
      default: null
    },

    balance: {
      type: Number,
      default: 0,
      min: 0
    },

    status: {
      type: String,
      enum: ['active', 'inactive', 'suspended'],
      default: 'active'
    }
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true }
  }
);

// Sponsor virtual.
userSchema.virtual('sponsorId')
  .get(function getSponsorId() {
    return this.sponsor;
  })
  .set(function setSponsorId(value) {
    this.sponsor = value;
  });

// Placement parent virtual.
userSchema.virtual('placementParentId')
  .get(function getPlacementParentId() {
    return this.placementParent;
  })
  .set(function setPlacementParentId(value) {
    this.placementParent = value;
  });

// A parent can have only one LEFT and one RIGHT member.
userSchema.index(
  { placementParent: 1, placementSide: 1 },
  {
    unique: true,
    partialFilterExpression: {
      placementParent: { $type: 'objectId' },
      placementSide: { $in: ['left', 'right'] }
    },
    name: 'placementParent_1_placementSide_1'
  }
);

// A sponsor cannot have duplicate registration sequence numbers.
userSchema.index(
  { sponsor: 1, sponsorSequence: 1 },
  {
    unique: true,
    partialFilterExpression: {
      sponsor: { $type: 'objectId' },
      sponsorSequence: { $type: 'number' }
    },
    name: 'sponsor_1_sponsorSequence_1'
  }
);

// Validate relationships and placement on document saves.
userSchema.pre('save', async function validatePlacement() {
  if (
    this.isModified('role') ||
    this.isModified('sponsor') ||
    this.isModified('placementParent') ||
    this.isModified('placementSide')
  ) {
    await validateRoleRelationships(this);
  }

  if (this.isModified('sponsor')) {
    const records = await this.constructor
      .find({ role: 'member' })
      .select('_id sponsor')
      .lean();

    validateSponsorData({
      memberId: this._id,
      sponsorId: this.sponsor,
      records
    });
  }

  if (
    !this.isModified('placementParent') &&
    !this.isModified('placementSide')
  ) {
    return;
  }

  const records = await this.constructor
    .find({})
    .select('_id placementParent placementSide')
    .lean();

  validatePlacementData({
    memberId: this._id,
    placementParentId: this.placementParent,
    placementSide: this.placementSide,
    records
  });
});

// Validate relationship changes made through findOneAndUpdate.
userSchema.pre('findOneAndUpdate', async function validatePlacementUpdate() {
  const update = this.getUpdate() || {};
  const set = update.$set || update;

  const placementChanged =
    Object.prototype.hasOwnProperty.call(set, 'placementParent') ||
    Object.prototype.hasOwnProperty.call(set, 'placementSide');

  const roleChanged =
    Object.prototype.hasOwnProperty.call(set, 'role');

  const sponsorChanged =
    Object.prototype.hasOwnProperty.call(set, 'sponsor');

  if (!placementChanged && !roleChanged && !sponsorChanged) {
    return;
  }

  const current = await this.model
    .findOne(this.getQuery())
    .select('_id role sponsor placementParent placementSide')
    .lean();

  if (!current) return;

  const placementParent =
    Object.prototype.hasOwnProperty.call(set, 'placementParent')
      ? set.placementParent
      : current.placementParent;

  const placementSide =
    Object.prototype.hasOwnProperty.call(set, 'placementSide')
      ? set.placementSide
      : current.placementSide;

  const role =
    Object.prototype.hasOwnProperty.call(set, 'role')
      ? set.role
      : current.role;

  const sponsor =
    Object.prototype.hasOwnProperty.call(set, 'sponsor')
      ? set.sponsor
      : current.sponsor;

  if (role === 'admin' && (sponsor || placementParent || placementSide)) {
    throw new Error(
      'An admin account cannot participate in the member network.'
    );
  }

  if (role === 'member' && sponsor) {
    const sponsorRecord = await this.model
      .findById(sponsor)
      .select('role')
      .lean();

    if (!sponsorRecord || sponsorRecord.role !== 'member') {
      throw new Error('Sponsor must be a member account.');
    }
  }

  if (role === 'member' && placementParent) {
    const parentRecord = await this.model
      .findById(placementParent)
      .select('role')
      .lean();

    if (!parentRecord || parentRecord.role !== 'member') {
      throw new Error('Placement parent must be a member account.');
    }

    if (sponsorChanged) {
      const sponsorRecords = await this.model
        .find({ role: 'member' })
        .select('_id sponsor')
        .lean();

      validateSponsorData({
        memberId: current._id,
        sponsorId: sponsor,
        records: sponsorRecords
      });
    }
  }

  if (!placementChanged) return;

  const records = await this.model
    .find({})
    .select('_id placementParent placementSide')
    .lean();

  validatePlacementData({
    memberId: current._id,
    placementParentId: placementParent,
    placementSide,
    records
  });
});

module.exports = mongoose.model('User', userSchema);
