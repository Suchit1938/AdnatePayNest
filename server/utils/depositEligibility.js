const toNumber = (value) => Number(value || 0);

const getClassificationRatio = (classification) => {
  const normalized = String(classification || '').toLowerCase();

  if (normalized === 'platinum') return 1;
  if (normalized === 'gold') return 0.85;
  if (normalized === 'silver') return 0.7;
  return 0.55;
};

const getAccountAgeMonths = (customer) =>
  customer?.createdAt
    ? Math.max(0, Math.floor((Date.now() - new Date(customer.createdAt).getTime()) / (30 * 24 * 60 * 60 * 1000)))
    : 0;

const scoreByBands = (value, bands) => {
  for (const band of bands) {
    if (band.test(value)) return band.ratio;
  }

  return 0;
};

const getDepositRecommendation = (score) => {
  if (score >= 85) return 'Ready for approval';
  if (score >= 70) return 'Eligible';
  if (score >= 50) return 'Review recommended';
  return 'Not recommended';
};

const calculateDepositEligibility = ({ customer, paymentAccount, requestedAmount }) => {
  const amount = Math.max(1, Math.round(toNumber(requestedAmount)));
  const walletBalance = toNumber(paymentAccount?.walletBalance);
  const balanceCoverageRatio = walletBalance / amount;
  const accountAgeMonths = getAccountAgeMonths(customer);

  const componentScores = {
    balanceCoverage: Math.round(
      35 *
        scoreByBands(balanceCoverageRatio, [
          { test: (ratio) => ratio >= 1.5, ratio: 1 },
          { test: (ratio) => ratio >= 1, ratio: 0.85 },
          { test: (ratio) => ratio >= 0.75, ratio: 0.45 },
        ])
    ),
    customerStatus: customer?.status === 'active' ? 20 : 0,
    accountStatus: paymentAccount?.accountStatus === 'active' ? 20 : 0,
    classification: Math.round(15 * getClassificationRatio(customer?.classification)),
    accountHistory: Math.round(
      10 *
        scoreByBands(accountAgeMonths, [
          { test: (months) => months >= 24, ratio: 1 },
          { test: (months) => months >= 12, ratio: 0.8 },
          { test: (months) => months >= 3, ratio: 0.6 },
          { test: () => true, ratio: 0.4 },
        ])
    ),
  };
  const totalScore = Object.values(componentScores).reduce((sum, score) => sum + score, 0);
  const score = Math.max(0, Math.min(100, totalScore));

  return {
    score,
    recommendation: getDepositRecommendation(score),
    details: {
      componentScores,
      requestedAmount: amount,
      walletBalance,
      balanceCoverageRatio: Number(balanceCoverageRatio.toFixed(2)),
      customerStatus: customer?.status || '',
      accountStatus: paymentAccount?.accountStatus || '',
      classification: customer?.classification || '',
      accountAgeMonths,
      scoreWeights: {
        balanceCoverage: 35,
        customerStatus: 20,
        accountStatus: 20,
        classification: 15,
        accountHistory: 10,
      },
    },
  };
};

module.exports = {
  calculateDepositEligibility,
};
