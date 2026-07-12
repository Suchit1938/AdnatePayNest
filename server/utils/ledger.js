const crypto = require('crypto');

const LedgerEntry = require('../models/LedgerEntry');

const makeLedgerId = () => `LED-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

const sumEntries = (entries, direction) =>
  entries
    .filter((entry) => entry.direction === direction)
    .reduce((sum, entry) => sum + Number(entry.amount || 0), 0);

const writeLedgerEntries = async (entries = [], options = {}) => {
  if (!entries.length) return [];

  const debitTotal = sumEntries(entries, 'debit');
  const creditTotal = sumEntries(entries, 'credit');

  if (Math.round(debitTotal) !== Math.round(creditTotal)) {
    throw new Error('Ledger entries must balance before posting');
  }

  const rows = entries.map((entry) => ({
    ledgerId: entry.ledgerId || makeLedgerId(),
    transactionId: entry.transactionId,
    accountNumber: entry.accountNumber,
    accountType: entry.accountType,
    direction: entry.direction,
    amount: Math.round(Number(entry.amount || 0)),
    balanceAfter: entry.balanceAfter ?? null,
    currency: entry.currency || 'INR',
    description: entry.description || '',
    businessRefType: entry.businessRefType || '',
    businessRefId: entry.businessRefId || '',
    requestId: entry.requestId || '',
    metadata: entry.metadata || {},
  }));

  return LedgerEntry.create(rows, { ...options, ordered: true });
};

module.exports = { writeLedgerEntries };
