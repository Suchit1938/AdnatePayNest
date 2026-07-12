const BusinessRuleConfig = require('../models/BusinessRuleConfig');
const BankAccount = require('../models/BankAccount');
const Counter = require('../models/Counter');
const RecurringDeposit = require('../models/RecurringDeposit');
const DepositApprovalRequest = require('../models/DepositApprovalRequest');
const Transaction = require('../models/Transaction');
const User = require('../models/User');
const { ensureBankAccountsForUser, syncCustomerAccounts, toWholeRupees } = require('../utils/customerAccounts');
const { calculateDepositEligibility } = require('../utils/depositEligibility');
const {
  sendDepositRequestEmail,
  writeDepositRequestNotifications,
} = require('../utils/depositNotifications');
const { writeSystemLog } = require('../utils/systemLog');

const DEFAULT_RD_RATE_CARDS = [
  {
    productType: 'rd',
    label: 'RD 6 months',
    minTenureMonths: 6,
    maxTenureMonths: 6,
    annualInterestRate: 6.25,
    minAmount: 500,
  },
  {
    productType: 'rd',
    label: 'RD 1 year',
    minTenureMonths: 12,
    maxTenureMonths: 12,
    annualInterestRate: 6.75,
    minAmount: 500,
  },
  {
    productType: 'rd',
    label: 'RD 2 years',
    minTenureMonths: 24,
    maxTenureMonths: 24,
    annualInterestRate: 7.25,
    minAmount: 500,
  },
];

const DEFAULT_DEPOSIT_RATE_CARDS = [
  {
    productType: 'fd',
    label: 'FD 1 year',
    minTenureMonths: 12,
    maxTenureMonths: 12,
    annualInterestRate: 7,
    minAmount: 1000,
  },
  {
    productType: 'fd',
    label: 'FD 2 years',
    minTenureMonths: 24,
    maxTenureMonths: 24,
    annualInterestRate: 7.25,
    minAmount: 1000,
  },
  {
    productType: 'fd',
    label: 'FD 5 years',
    minTenureMonths: 60,
    maxTenureMonths: 60,
    annualInterestRate: 7.75,
    minAmount: 1000,
  },
  ...DEFAULT_RD_RATE_CARDS,
];

const ALLOWED_RD_TENURE_MONTHS = [6, 12, 24];
const MISSED_INSTALLMENT_PENALTY_RATE = 0.02;
const PREMATURE_WITHDRAWAL_PENALTY_RATE = 0.01;

const toNumber = (value) => Number(value || 0);

const parsePositiveWholeAmount = (value) => {
  const amount = Number(value);

  if (!Number.isFinite(amount) || amount <= 0 || !Number.isInteger(amount)) {
    return null;
  }

  return amount;
};

const addMonths = (value, months) => {
  const date = new Date(value || new Date());
  date.setMonth(date.getMonth() + Number(months || 0));
  return date;
};

const normalizeDepositRateCards = (rateCards = []) => {
  const sourceCards = Array.isArray(rateCards) && rateCards.length
    ? rateCards
    : DEFAULT_DEPOSIT_RATE_CARDS;

  return DEFAULT_DEPOSIT_RATE_CARDS.map((template) => {
    const matchingRule = sourceCards.find(
      (rule) =>
        (rule.productType === 'fd' ? 'fd' : 'rd') === template.productType &&
        Math.round(toNumber(rule.minTenureMonths)) === template.minTenureMonths
    );

    return {
      ...template,
      annualInterestRate: Math.max(
        0,
        toNumber(matchingRule?.annualInterestRate ?? template.annualInterestRate)
      ),
      minAmount: Math.max(
        0,
        Math.round(toNumber(matchingRule?.minAmount ?? template.minAmount))
      ),
    };
  });
};

const getDepositRuleConfig = async () => {
  const config = await BusinessRuleConfig.findOneAndUpdate(
    { key: 'global' },
    {
      $setOnInsert: {
        key: 'global',
        depositRules: {
          rateCards: DEFAULT_DEPOSIT_RATE_CARDS,
        },
      },
    },
    { returnDocument: 'after', upsert: true, setDefaultsOnInsert: true }
  );

  if (!config.depositRules?.rateCards?.length) {
    config.depositRules = {
      ...(config.depositRules || {}),
      rateCards: DEFAULT_DEPOSIT_RATE_CARDS,
    };
    await config.save();
  }

  return config;
};

const getApplicableRdRate = (rateCards, tenureMonths) =>
  normalizeDepositRateCards(rateCards).find(
    (rule) =>
      rule.productType === 'rd' &&
      tenureMonths >= rule.minTenureMonths &&
      tenureMonths <= rule.maxTenureMonths
  );

const calculateRecurringDeposit = ({
  monthlyInstallmentAmount,
  interestRate,
  tenureMonths,
  startDate,
}) => {
  const installment = Math.round(toNumber(monthlyInstallmentAmount));
  const months = Math.max(1, Math.round(toNumber(tenureMonths)));
  const monthlyRate = toNumber(interestRate) / 1200;
  const totalInvestment = installment * months;
  const maturityAmount = monthlyRate > 0
    ? Math.round(installment * (((1 + monthlyRate) ** months - 1) / monthlyRate))
    : totalInvestment;

  return {
    maturityDate: addMonths(startDate || new Date(), months),
    totalInvestment,
    maturityAmount,
    interestEarned: Math.max(0, maturityAmount - totalInvestment),
  };
};

const calculateAccumulatedValue = (rd, paidCount = rd.installmentsPaid) => {
  const installment = toNumber(rd.monthlyInstallmentAmount);
  const monthlyRate = toNumber(rd.interestRate) / 1200;

  if (paidCount <= 0) return 0;
  if (monthlyRate <= 0) return Math.round(installment * paidCount);

  return Math.round(installment * (((1 + monthlyRate) ** paidCount - 1) / monthlyRate));
};

const getNextRdNumber = async () => {
  const counter = await Counter.findOneAndUpdate(
    { key: 'recurringDeposit' },
    { $inc: { value: 1 } },
    { new: true, upsert: true }
  );
  const year = new Date().getFullYear().toString().slice(-2);
  return `RD-${year}${String(counter.value).padStart(5, '0')}`;
};

const getNextDepositApprovalRequestId = async () => {
  const counter = await Counter.findOneAndUpdate(
    { key: 'depositApprovalRequest' },
    { $inc: { value: 1 } },
    { new: true, upsert: true }
  );
  const year = new Date().getFullYear().toString().slice(-2);
  return `DAR-${year}${String(counter.value).padStart(5, '0')}`;
};

const serializeRecurringDeposit = (rd) => ({
  id: rd._id,
  rdNumber: rd.rdNumber,
  customer: rd.customer,
  customerName: rd.customerName,
  customerId: rd.customerId,
  bankName: rd.bankName,
  linkedAccountNumber: rd.linkedAccountNumber,
  monthlyInstallmentAmount: rd.monthlyInstallmentAmount,
  interestRate: rd.interestRate,
  tenureMonths: rd.tenureMonths,
  startDate: rd.startDate,
  maturityDate: rd.maturityDate,
  totalInvestment: rd.totalInvestment,
  maturityAmount: rd.maturityAmount,
  maturityInstruction: rd.maturityInstruction || 'credit_to_account',
  interestEarned: rd.interestEarned,
  accumulatedValue: rd.accumulatedValue,
  installmentsPaid: rd.installmentsPaid,
  missedInstallments: rd.missedInstallments,
  penaltyAccrued: rd.penaltyAccrued,
  installments: rd.installments,
  status: rd.status,
  closedAt: rd.closedAt,
  renewedFrom: rd.renewedFrom,
  createdAt: rd.createdAt,
  updatedAt: rd.updatedAt,
});

const findCustomerPaymentAccount = async (customer, accountNumber, session) => {
  await ensureBankAccountsForUser(customer, { session });

  const query = {
    customerId: customer.customerId,
    accountStatus: 'active',
  };

  if (accountNumber) {
    query.accountNumber = String(accountNumber).trim();
  }

  return BankAccount.findOne(query).sort({ createdAt: 1 }).session(session);
};

const logRdEvent = (rd, customer, action, message, severity = 'info', metadata = {}, session) =>
  writeSystemLog(
    {
      action,
      message,
      actor: customer._id,
      actorName: customer.name,
      recipient: customer._id,
      entityType: 'RecurringDeposit',
      entityId: rd.rdNumber,
      severity,
      metadata: {
        rdNumber: rd.rdNumber,
        ...metadata,
      },
    },
    { session }
  );

const getRecurringDeposits = async (req, res) => {
  const query = req.user.role === 'customer' ? { customer: req.user._id } : {};
  const recurringDeposits = await RecurringDeposit.find(query)
    .sort({ createdAt: -1 });

  res.json({ recurringDeposits: recurringDeposits.map(serializeRecurringDeposit) });
};

const createRecurringDeposit = async (req, res) => {
  const {
    monthlyInstallmentAmount,
    tenureMonths,
    startDate,
    linkedAccountNumber,
  } = req.body;

  const installment = parsePositiveWholeAmount(monthlyInstallmentAmount);
  const numericTenureMonths = Math.round(toNumber(tenureMonths));

  if (installment === null) {
    return res.status(400).json({ message: 'RD installment must be a positive whole rupee amount' });
  }

  if (!ALLOWED_RD_TENURE_MONTHS.includes(numericTenureMonths)) {
    return res.status(400).json({ message: 'RD tenure must be 6 months, 1 year, or 2 years' });
  }

  const rateConfig = await getDepositRuleConfig();
  const matchingRate = getApplicableRdRate(rateConfig.depositRules?.rateCards, numericTenureMonths);

  if (!matchingRate?.annualInterestRate) {
    return res.status(400).json({ message: 'Interest rate must be configured for this RD tenure' });
  }

  const minimumInstallmentAmount = Math.max(0, Math.round(toNumber(matchingRate.minAmount ?? 500)));

  if (installment < minimumInstallmentAmount) {
    return res.status(400).json({ message: `Minimum RD installment is ${minimumInstallmentAmount}` });
  }

  const customer = await User.findOne({ _id: req.user._id, role: 'customer' });

  if (!customer) {
    return res.status(404).json({ message: 'Customer not found' });
  }

  const openingDate = startDate ? new Date(startDate) : new Date();
  const calculation = calculateRecurringDeposit({
    monthlyInstallmentAmount: installment,
    interestRate: matchingRate.annualInterestRate,
    tenureMonths: numericTenureMonths,
    startDate: openingDate,
  });

  const session = await RecurringDeposit.startSession();

  try {
    let responsePayload;

    await session.withTransaction(async () => {
      const paymentAccount = await findCustomerPaymentAccount(customer, linkedAccountNumber, session);

      if (!paymentAccount) throw new Error('Linked account not found');
      if (toWholeRupees(paymentAccount.walletBalance) < installment) {
        throw new Error('Insufficient balance for the first RD installment');
      }

      const existingPendingRequest = await DepositApprovalRequest.findOne({
        customer: customer._id,
        productType: 'rd',
        actionType: 'create',
        status: 'pending',
      }).session(session);

      if (existingPendingRequest) {
        throw new Error('An RD creation request is already pending manager approval');
      }

      const eligibility = calculateDepositEligibility({
        customer,
        paymentAccount,
        requestedAmount: installment,
      });

      const [approvalRequest] = await DepositApprovalRequest.create(
        [
          {
            requestId: await getNextDepositApprovalRequestId(),
            customer: customer._id,
            customerName: customer.name,
            customerId: customer.customerId,
            productType: 'rd',
            actionType: 'create',
            linkedAccountNumber: paymentAccount.accountNumber,
            amount: installment,
            payload: {
              linkedAccountNumber: paymentAccount.accountNumber,
              monthlyInstallmentAmount: installment,
              interestRate: matchingRate.annualInterestRate,
              tenureMonths: numericTenureMonths,
              startDate: openingDate,
            },
            calculation,
            eligibilityScore: eligibility.score,
            eligibilityRecommendation: eligibility.recommendation,
            eligibilityDetails: eligibility.details,
          },
        ],
        { session, ordered: true }
      );

      await writeDepositRequestNotifications({
        customer,
        request: approvalRequest,
        productType: 'rd',
        actionType: 'create',
        amount: installment,
        session,
      });

      responsePayload = {
        message: 'RD request submitted for manager approval',
        approvalRequest,
      };
    });

    const email = await sendDepositRequestEmail({
      customer,
      request: responsePayload.approvalRequest,
    });

    res.status(202).json({ ...responsePayload, email });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: 'An RD creation request is already pending manager approval' });
    }

    res.status(400).json({ message: error.message || 'Unable to create RD request' });
  } finally {
    session.endSession();
  }
};

const postMonthlyInstallment = async (req, res) => {
  const session = await RecurringDeposit.startSession();

  try {
    let responsePayload;

    await session.withTransaction(async () => {
      const rd = await RecurringDeposit.findOne({
        _id: req.params.id,
        customer: req.user._id,
      }).session(session);
      const customer = await User.findOne({
        _id: req.user._id,
        role: 'customer',
      }).session(session);

      if (!rd) throw new Error('Recurring deposit not found');
      if (!customer) throw new Error('Customer not found');
      if (rd.status !== 'active') throw new Error('Only active RDs can accept installments');
      if (rd.installmentsPaid >= rd.tenureMonths) throw new Error('All RD installments are already completed');

      const paymentAccount = await findCustomerPaymentAccount(
        customer,
        rd.linkedAccountNumber,
        session
      );

      if (!paymentAccount) throw new Error('Linked account not found');

      const installmentNumber = rd.installments.length + 1;
      const amountDue = Math.round(toNumber(rd.monthlyInstallmentAmount));
      const dueDate = addMonths(rd.startDate, installmentNumber - 1);
      const currentBalance = toWholeRupees(paymentAccount.walletBalance);

      if (currentBalance < amountDue) {
        const penaltyAmount = Math.round(amountDue * MISSED_INSTALLMENT_PENALTY_RATE);
        const [transaction] = await Transaction.create(
          [
            {
              transactionId: `RDFAIL${Date.now()}`,
              sender: customer._id,
              senderName: customer.name,
              receiverName: 'Adnate Bank',
              receiverType: 'bank',
              fromAccountNumber: paymentAccount.accountNumber,
              toAccountNumber: rd.rdNumber,
              amount: amountDue,
              remarks: `RD installment ${installmentNumber} missed for ${rd.rdNumber}`,
              status: 'failed',
              failureReason: 'Insufficient balance',
              type: 'rd-installment',
              category: 'investment',
              businessRefType: 'RecurringDeposit',
              businessRefId: rd.rdNumber,
              displayTitle: `Missed RD installment ${installmentNumber}`,
              displaySubtitle: `Penalty applied for ${rd.rdNumber}`,
            },
          ],
          { session, ordered: true }
        );

        rd.missedInstallments += 1;
        rd.penaltyAccrued += penaltyAmount;
        rd.installments.push({
          installmentNumber,
          amount: amountDue,
          status: 'missed',
          dueDate,
          penaltyAmount,
          transactionId: transaction.transactionId,
          remarks: 'Insufficient balance. Penalty applied.',
        });
        await rd.save({ session });
        await logRdEvent(
          rd,
          customer,
          'rd.installment.missed.customer',
          `Installment missed for RD ${rd.rdNumber}; penalty applied.`,
          'warning',
          {
            installmentNumber,
            penaltyAmount,
            transactionId: transaction.transactionId,
          },
          session
        );

        responsePayload = {
          message: 'Installment missed, penalty applied',
          recurringDeposit: serializeRecurringDeposit(rd),
        };
        return;
      }

      paymentAccount.walletBalance = currentBalance - amountDue;
      paymentAccount.availableBalance = paymentAccount.walletBalance;
      await paymentAccount.save({ session });

      const [transaction] = await Transaction.create(
        [
          {
            transactionId: `RDPAY${Date.now()}`,
            sender: customer._id,
            senderName: customer.name,
            receiverName: 'Adnate Bank',
            receiverType: 'bank',
            fromAccountNumber: paymentAccount.accountNumber,
            toAccountNumber: rd.rdNumber,
            amount: amountDue,
            remarks: `RD installment ${installmentNumber} auto-debit for ${rd.rdNumber}`,
            status: 'success',
            type: 'rd-installment',
            category: 'investment',
            businessRefType: 'RecurringDeposit',
            businessRefId: rd.rdNumber,
            displayTitle: `RD installment ${installmentNumber}`,
            displaySubtitle: `Auto-debit successful for ${rd.rdNumber}`,
          },
        ],
        { session, ordered: true }
      );

      rd.installmentsPaid += 1;
      rd.accumulatedValue = calculateAccumulatedValue(rd, rd.installmentsPaid);
      rd.installments.push({
        installmentNumber,
        amount: amountDue,
        status: 'paid',
        dueDate,
        paidAt: new Date(),
        transactionId: transaction.transactionId,
        remarks: 'Auto-debit successful.',
      });

      if (rd.installmentsPaid >= rd.tenureMonths) {
        rd.status = 'matured';
      }

      await rd.save({ session });
      await syncCustomerAccounts(customer, { session });
      await logRdEvent(
        rd,
        customer,
        rd.status === 'matured' ? 'rd.matured.customer' : 'rd.installment.paid.customer',
        rd.status === 'matured'
          ? `RD ${rd.rdNumber} matured.`
          : `Installment ${installmentNumber} paid for RD ${rd.rdNumber}.`,
        'success',
        {
          installmentNumber,
          transactionId: transaction.transactionId,
          installmentsPaid: rd.installmentsPaid,
          tenureMonths: rd.tenureMonths,
        },
        session
      );

      responsePayload = {
        message: rd.status === 'matured' ? 'RD Matured' : 'Installment success',
        recurringDeposit: serializeRecurringDeposit(rd),
      };
    });

    res.json(responsePayload);
  } catch (error) {
    res.status(400).json({ message: error.message || 'Unable to post RD installment' });
  } finally {
    session.endSession();
  }
};

const requestPrematureWithdrawal = async (req, res) => {
  const session = await RecurringDeposit.startSession();

  try {
    let responsePayload;

    await session.withTransaction(async () => {
      const rd = await RecurringDeposit.findOne({
        _id: req.params.id,
        customer: req.user._id,
      }).session(session);
      const customer = await User.findOne({
        _id: req.user._id,
        role: 'customer',
      }).session(session);

      if (!rd) throw new Error('Recurring deposit not found');
      if (!customer) throw new Error('Customer not found');
      if (rd.status !== 'active') throw new Error('Only active RDs can be withdrawn prematurely');

      const accumulatedAmount = calculateAccumulatedValue(rd);
      const penaltyAmount = Math.round(accumulatedAmount * PREMATURE_WITHDRAWAL_PENALTY_RATE);
      const payoutAmount = Math.max(0, accumulatedAmount - penaltyAmount - toNumber(rd.penaltyAccrued));

      const existingPendingRequest = await DepositApprovalRequest.findOne({
        customer: customer._id,
        productType: 'rd',
        actionType: 'premature_withdrawal',
        depositRef: rd._id,
        status: 'pending',
      }).session(session);

      if (existingPendingRequest) {
        throw new Error('A premature withdrawal request is already pending for this RD');
      }

      const [approvalRequest] = await DepositApprovalRequest.create(
        [
          {
            requestId: await getNextDepositApprovalRequestId(),
            customer: customer._id,
            customerName: customer.name,
            customerId: customer.customerId,
            productType: 'rd',
            actionType: 'premature_withdrawal',
            depositRef: rd._id,
            depositModel: 'RecurringDeposit',
            depositNumber: rd.rdNumber,
            linkedAccountNumber: rd.linkedAccountNumber,
            amount: payoutAmount,
            payload: {
              rdNumber: rd.rdNumber,
              monthlyInstallmentAmount: rd.monthlyInstallmentAmount,
              interestRate: rd.interestRate,
              tenureMonths: rd.tenureMonths,
              installmentsPaid: rd.installmentsPaid,
            },
            calculation: {
              accumulatedAmount,
              penaltyAmount,
              payoutAmount,
              accruedPenalty: rd.penaltyAccrued,
            },
          },
        ],
        { session, ordered: true }
      );

      await writeDepositRequestNotifications({
        customer,
        request: approvalRequest,
        productType: 'rd',
        actionType: 'premature_withdrawal',
        amount: payoutAmount,
        depositNumber: rd.rdNumber,
        session,
      });

      responsePayload = {
        message: 'RD premature withdrawal request submitted for manager approval',
        penaltyAmount,
        payoutAmount,
        approvalRequest,
        recurringDeposit: serializeRecurringDeposit(rd),
      };
    });

    const email = await sendDepositRequestEmail({
      customer: req.user,
      request: responsePayload.approvalRequest,
    });

    res.json({ ...responsePayload, email });
  } catch (error) {
    res.status(400).json({ message: error.message || 'Unable to withdraw RD' });
  } finally {
    session.endSession();
  }
};

const requestMaturityPayout = async (req, res) => {
  const session = await RecurringDeposit.startSession();

  try {
    let responsePayload;

    await session.withTransaction(async () => {
      const rd = await RecurringDeposit.findOne({
        _id: req.params.id,
        customer: req.user._id,
      }).session(session);
      const customer = await User.findOne({
        _id: req.user._id,
        role: 'customer',
      }).session(session);

      if (!rd) throw new Error('Recurring deposit not found');
      if (!customer) throw new Error('Customer not found');
      if (rd.status !== 'matured') throw new Error('Only matured RDs can be paid out');

      const paymentAccount = await findCustomerPaymentAccount(customer, rd.linkedAccountNumber, session);
      if (!paymentAccount) throw new Error('Linked account not found');

      paymentAccount.walletBalance = toWholeRupees(paymentAccount.walletBalance) + toNumber(rd.maturityAmount);
      paymentAccount.availableBalance = paymentAccount.walletBalance;
      await paymentAccount.save({ session });

      rd.status = 'closed';
      rd.closedAt = new Date();
      await rd.save({ session });
      await syncCustomerAccounts(customer, { session });

      await logRdEvent(
        rd,
        customer,
        'rd.maturity_credited.customer',
        `Maturity amount credited for RD ${rd.rdNumber}.`,
        'success',
        {
          payoutAmount: rd.maturityAmount,
        },
        session
      );

      responsePayload = {
        message: 'Maturity Amount Credited',
        payoutAmount: rd.maturityAmount,
        recurringDeposit: serializeRecurringDeposit(rd),
      };
    });

    res.json(responsePayload);
  } catch (error) {
    res.status(400).json({ message: error.message || 'Unable to credit RD maturity amount' });
  } finally {
    session.endSession();
  }
};

const updateMaturityInstruction = async (req, res) => {
  const allowedInstructions = ['credit_to_account', 'renew_principal_interest', 'manual_review'];
  const maturityInstruction = String(req.body.maturityInstruction || '').trim();

  if (!allowedInstructions.includes(maturityInstruction)) {
    return res.status(400).json({ message: 'Select a valid maturity instruction' });
  }

  const rd = await RecurringDeposit.findOne({
    _id: req.params.id,
    customer: req.user._id,
  });

  if (!rd) {
    return res.status(404).json({ message: 'Recurring deposit not found' });
  }

  if (!['active', 'matured'].includes(rd.status)) {
    return res.status(400).json({ message: 'Maturity instruction can be updated only for active or matured RDs' });
  }

  rd.maturityInstruction = maturityInstruction;
  await rd.save();

  await logRdEvent(
    rd,
    req.user,
    'rd.maturity_instruction.updated.customer',
    `Maturity instruction updated for RD ${rd.rdNumber}.`,
    'info',
    { maturityInstruction }
  );

  res.json({
    message: 'RD maturity instruction updated.',
    recurringDeposit: serializeRecurringDeposit(rd),
  });
};

const renewRecurringDeposit = async (req, res) => {
  const originalRd = await RecurringDeposit.findOne({
    _id: req.params.id,
    customer: req.user._id,
  });

  if (!originalRd) {
    return res.status(404).json({ message: 'Recurring deposit not found' });
  }

  if (originalRd.status !== 'matured') {
    return res.status(400).json({ message: 'Only matured RDs can be renewed' });
  }

  const customer = await User.findOne({ _id: req.user._id, role: 'customer' });

  if (!customer) {
    return res.status(404).json({ message: 'Customer not found' });
  }

  const rateConfig = await getDepositRuleConfig();
  const matchingRate = getApplicableRdRate(rateConfig.depositRules?.rateCards, originalRd.tenureMonths);

  if (!matchingRate?.annualInterestRate) {
    return res.status(400).json({ message: 'Current RD rate is not configured for this tenure' });
  }

  const openingDate = new Date();
  const calculation = calculateRecurringDeposit({
    monthlyInstallmentAmount: originalRd.monthlyInstallmentAmount,
    interestRate: matchingRate.annualInterestRate,
    tenureMonths: originalRd.tenureMonths,
    startDate: openingDate,
  });

  const renewedRd = await RecurringDeposit.create({
    rdNumber: await getNextRdNumber(),
    customer: customer._id,
    customerName: customer.name,
    customerId: customer.customerId,
    linkedAccountNumber: originalRd.linkedAccountNumber,
    monthlyInstallmentAmount: originalRd.monthlyInstallmentAmount,
    interestRate: matchingRate.annualInterestRate,
    tenureMonths: originalRd.tenureMonths,
    startDate: openingDate,
    renewedFrom: originalRd._id,
    ...calculation,
    createdBy: req.user._id,
  });

  originalRd.status = 'renewed';
  originalRd.closedAt = new Date();
  await originalRd.save();

  await logRdEvent(
    renewedRd,
    customer,
    'rd.renewed.customer',
    `RD ${originalRd.rdNumber} renewed at ${matchingRate.annualInterestRate}% for ${originalRd.tenureMonths} months as ${renewedRd.rdNumber}.`,
    'success',
    {
      renewedFrom: originalRd.rdNumber,
      currentRate: matchingRate.annualInterestRate,
      tenureMonths: originalRd.tenureMonths,
    }
  );

  res.status(201).json({
    message: 'RD Renewed',
    recurringDeposit: serializeRecurringDeposit(renewedRd),
  });
};

module.exports = {
  createRecurringDeposit,
  getRecurringDeposits,
  postMonthlyInstallment,
  renewRecurringDeposit,
  requestMaturityPayout,
  requestPrematureWithdrawal,
  updateMaturityInstruction,
};
