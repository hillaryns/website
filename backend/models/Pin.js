const mongoose = require('mongoose');

const pinSchema = new mongoose.Schema(
  {
    pinCode: {
      type: String,
      required: true,
      unique: true,
      trim: true
    },
    status: {
      type: String,
      enum: ['unused', 'assigned', 'used'],
      default: 'unused'
    },
    assignedMember: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    assignmentHistory: [
      {
        member: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'User',
          required: true
        },
        assignedBy: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'User',
          required: true
        },
        assignedAt: {
          type: Date,
          default: Date.now
        }
      }
    ],
    generatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    }
  },
  { timestamps: true }
);

pinSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model('Pin', pinSchema);
