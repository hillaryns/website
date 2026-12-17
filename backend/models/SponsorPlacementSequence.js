const mongoose = require('mongoose');

const sponsorPlacementSequenceSchema = new mongoose.Schema(
  {
    sponsor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true
    },
    nextSequence: {
      type: Number,
      required: true,
      default: 0,
      min: 0
    }
  },
  {
    timestamps: true
  }
);

module.exports = mongoose.model('SponsorPlacementSequence', sponsorPlacementSequenceSchema);
