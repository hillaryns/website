const mongoose = require('mongoose');

const transactionSchema = new mongoose.Schema(
  {
    transactionId: {
      type: String,
      required: true,
      unique: true,
      trim: true
    },
    category: {
      type: String,
      enum: ['DIRECT_REFERRAL', 'BINARY_PAIR', 'LEVEL_BONUS', 'PAYMENT', 'WITHDRAWAL'],
      required: true
    },
    direction: {
      type: String,
      enum: ['CREDIT', 'DEBIT'],
      required: true
    },
    status: {
      type: String,
      enum: ['PENDING', 'COMPLETED', 'FAILED', 'REJECTED'],
      default: 'COMPLETED'
    },
    member: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    recipient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    amount: {
      type: Number,
      required: true,
      min: 0
    },
    description: {
      type: String,
      trim: true,
      default: ''
    },
    reference: {
      type: String,
      trim: true,
      default: ''
    },
    idempotencyKey: {
      type: String,
      unique: true,
      sparse: true,
      trim: true
    },
    admin: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    }
  },
  { timestamps: true }
);

transactionSchema.pre('validate', async function validateMemberRecipient() {
  if (!this.member) return;
  const member = await this.constructor.db.model('User').findById(this.member)
    .select('role')
    .lean();
  if (!member || member.role !== 'member') {
    throw new Error('Transactions can only belong to member accounts.');
  }
});

transactionSchema.index({ member: 1, createdAt: -1 });
transactionSchema.index({ category: 1, status: 1, createdAt: -1 });

module.exports = mongoose.model('Transaction', transactionSchema);
