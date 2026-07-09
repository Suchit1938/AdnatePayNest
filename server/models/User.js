const mongoose = require('mongoose');

const accountSchema = new mongoose.Schema(
  {
    accountNumber: {
      type: String,
      trim: true,
      sparse: true,
      unique: true,
    },
    bankName: {
      type: String,
      default: 'Adnate Bank',
    },
    ifsc: {
      type: String,
      trim: true,
    },
    accountType: {
      type: String,
      default: 'Savings',
    },
    accountStatus: {
      type: String,
      enum: ['active', 'inactive', 'blocked'],
      default: 'active',
    },
    balance: {
      type: Number,
      default: 0,
      min: 0,
    },
    overdraftLimit: {
      type: Number,
      default: 0,
      min: 0,
    },
    transferLimit: {
      type: Number,
      default: 0,
      min: 0,
    },
    overdraftUsed: {
      type: Number,
      default: 0,
      min: 0,
    },
    odStartedAt: {
      type: Date,
      default: null,
    },
    odDrawdowns: {
      type: [
        {
          amount: {
            type: Number,
            required: true,
            min: 0,
          },
          usedAt: {
            type: Date,
            default: Date.now,
          },
        },
      ],
      default: [],
    },
    odCountThisMonth: {
      type: Number,
      default: 0,
      min: 0,
    },
    odMonthlyUseLimit: {
      type: Number,
      default: 3,
      min: 0,
    },
    odBlocked: {
      type: Boolean,
      default: false,
    },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    password: {
      type: String,
      required: true,
      select: false,
    },
    role: {
      type: String,
      enum: ['customer', 'manager', 'admin'],
      default: 'customer',
    },
    status: {
      type: String,
      enum: ['active', 'inactive', 'suspended'],
      default: 'active',
    },
    customerId: {
      type: String,
      trim: true,
      sparse: true,
      unique: true,
    },
    employeeId: String,
    branch: String,
    phone: {
      type: String,
      trim: true,
    },
    accountType: String,
    panNumber: {
      type: String,
      trim: true,
      uppercase: true,
      sparse: true,
      unique: true,
    },
    aadhaarNumber: {
      type: String,
      trim: true,
      sparse: true,
      unique: true,
    },
    assignedRegion: String,
    branchId: String,
    branchName: String,
    dob: Date,
    address: String,
    isVerified: {
      type: Boolean,
      default: false,
    },
    lastLogin: {
      type: Date,
      default: null,
    },
    activeSessionId: {
      type: String,
      select: false,
    },
    sessionStartedAt: {
      type: Date,
      default: null,
    },
    managerLevel: String,
    createdBy: String,
    classification: {
      type: String,
      trim: true,
      lowercase: true,
    },
    pendingRequests: {
      type: Number,
      default: 0,
    },
    totalTransfers: {
      type: Number,
      default: 0,
    },
    account: accountSchema,
    accounts: {
      type: [accountSchema],
      default: [],
    },
    savedBeneficiaries: {
      type: [
        {
          beneficiaryUser: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: true,
          },
          accountNumber: {
            type: String,
            required: true,
            trim: true,
          },
          accountType: {
            type: String,
            trim: true,
          },
          verificationStatus: {
            type: String,
            enum: ['verified'],
            default: 'verified',
          },
          verifiedAt: {
            type: Date,
            default: Date.now,
          },
        },
      ],
      default: [],
    },
    permissions: {
      type: [String],
      default: [],
    },
    notificationPreferences: {
      inApp: {
        type: Boolean,
        default: true,
      },
      email: {
        type: Boolean,
        default: true,
      },
      transferAlerts: {
        type: Boolean,
        default: true,
      },
      loanAlerts: {
        type: Boolean,
        default: true,
      },
      depositAlerts: {
        type: Boolean,
        default: true,
      },
      securityAlerts: {
        type: Boolean,
        default: true,
      },
    },
    passwordResetOtpHash: {
      type: String,
      select: false,
    },
    passwordResetOtpExpiresAt: {
      type: Date,
      select: false,
    },
    passwordResetOtpAttempts: {
      type: Number,
      default: 0,
      select: false,
    },
    passwordChangeOtpHash: {
      type: String,
      select: false,
    },
    passwordChangeOtpExpiresAt: {
      type: Date,
      select: false,
    },
    passwordChangeOtpAttempts: {
      type: Number,
      default: 0,
      select: false,
    },
    pendingPasswordHash: {
      type: String,
      select: false,
    },
    mustChangePassword: {
      type: Boolean,
      default: false,
    },
    userCreationIdempotencyKey: {
      type: String,
      trim: true,
      select: false,
    },
    userCreationIdempotencyActor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      select: false,
    },
    userCreationEmailDelivery: {
      type: mongoose.Schema.Types.Mixed,
      select: false,
    },
    userCreationManagerReplacement: {
      type: mongoose.Schema.Types.Mixed,
      select: false,
    },
  },
  { timestamps: true }
);

userSchema.index(
  { userCreationIdempotencyActor: 1, userCreationIdempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: {
      userCreationIdempotencyKey: { $type: 'string', $gt: '' },
    },
  }
);

module.exports = mongoose.model('User', userSchema);
