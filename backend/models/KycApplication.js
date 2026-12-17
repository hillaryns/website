const mongoose = require('mongoose');

const documentSchema = new mongoose.Schema(
  {
    type: { type: String, required: true, trim: true },
    url: { type: String, required: true, trim: true },
    fileName: { type: String, trim: true, default: '' }
  },
  { _id: false }
);

const kycApplicationSchema = new mongoose.Schema(
  {
    kycId: {
      type: String,
      required: true,
      unique: true,
      trim: true
    },
    member: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected'],
      default: 'pending'
    },
    personalDetails: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    },
    documents: {
      type: [documentSchema],
      default: []
    },
    rejectionReason: {
      type: String,
      trim: true,
      default: ''
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    reviewedAt: {
      type: Date,
      default: null
    }
  },
  { timestamps: true }
);

kycApplicationSchema.index({ member: 1, createdAt: -1 });
kycApplicationSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model('KycApplication', kycApplicationSchema);
