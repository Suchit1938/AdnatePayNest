const mongoose = require('mongoose');

const ledgerEntrySchema = new mongoose.Schema(
  {
    ledgerId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    transactionId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    accountNumber: {
      type: String,
      required: true,
      trim: true,
    },
    accountType: {
      type: String,
      enum: ['customer', 'bank', 'system'],
      required: true,
    },
    direction: {
      type: String,
      enum: ['debit', 'credit'],
      required: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 0,
    },
    balanceAfter: {
      type: Number,
      default: null,
    },
    currency: {
      type: String,
      default: 'INR',
      trim: true,
    },
    description: {
      type: String,
      trim: true,
      default: '',
    },
    businessRefType: {
      type: String,
      trim: true,
      default: '',
    },
    businessRefId: {
      type: String,
      trim: true,
      default: '',
    },
    requestId: {
      type: String,
      trim: true,
      default: '',
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  { timestamps: true }
);

ledgerEntrySchema.index({ createdAt: -1 });
ledgerEntrySchema.index({ businessRefType: 1, businessRefId: 1 });

module.exports = mongoose.model('LedgerEntry', ledgerEntrySchema);
