const express = require('express');

const {
  createFixedDeposit,
  getDepositRates,
  getFixedDepositCustomers,
  getFixedDeposits,
  renewFixedDeposit,
  requestMaturityPayout,
  requestPrematureWithdrawal,
  updateMaturityInstruction,
  updateDepositRates,
  updateFixedDepositStatus,
} = require('../controllers/fixedDepositController');
const { protect } = require('../middleware/authMiddleware');
const { authorize } = require('../middleware/roleMiddleware');

const router = express.Router();

router.get('/', protect, authorize('customer', 'admin'), getFixedDeposits);
router.post('/', protect, authorize('customer'), createFixedDeposit);
router.get('/rates', protect, authorize('customer', 'admin'), getDepositRates);
router.patch('/rates', protect, authorize('admin'), updateDepositRates);
router.get('/customers', protect, authorize('admin'), getFixedDepositCustomers);
router.post('/:id/premature-withdrawal', protect, authorize('customer'), requestPrematureWithdrawal);
router.patch('/:id/maturity-instruction', protect, authorize('customer'), updateMaturityInstruction);
router.post('/:id/payout', protect, authorize('customer'), requestMaturityPayout);
router.post('/:id/renew', protect, authorize('customer'), renewFixedDeposit);
router.patch('/:id/status', protect, authorize('admin'), updateFixedDepositStatus);

module.exports = router;
