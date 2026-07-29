const express = require('express');

const {
  createLoan,
  createLoanDocumentUploadTarget,
  disburseLoan,
  forecloseLoan,
  getLoans,
  makePartPayment,
  payLoanEmi,
  processDueEmis,
  processMonthlyRepayments,
  reviewLoanDocument,
  reviewLoan,
  resubmitLoanDocument,
  addLoanDocument,
  replyToManager,
} = require('../controllers/loanController');
const { protect } = require('../middleware/authMiddleware');
const { authorize } = require('../middleware/roleMiddleware');

const router = express.Router();

router.get('/', protect, authorize('customer', 'manager', 'admin'), getLoans);
router.post('/document-upload-target', protect, authorize('customer'), createLoanDocumentUploadTarget);
router.post('/', protect, authorize('customer'), createLoan);
router.post('/process-due-emis', protect, authorize('manager', 'admin'), processDueEmis);
router.post('/process-monthly-repayments', protect, authorize('manager', 'admin'), processMonthlyRepayments);
router.patch('/:id/review', protect, authorize('manager'), reviewLoan);
router.patch('/:id/documents/:documentId', protect, authorize('manager'), reviewLoanDocument);
router.patch('/:id/documents/:documentId/resubmit', protect, authorize('customer'), resubmitLoanDocument);
router.post('/:id/documents', protect, authorize('customer'), addLoanDocument);
router.patch('/:id/reply', protect, authorize('customer'), replyToManager);
router.patch('/:id/disburse', protect, authorize('manager'), disburseLoan);
router.patch('/:id/emis/:emiNumber/pay', protect, authorize('customer'), payLoanEmi);
router.post('/:id/part-payments', protect, authorize('customer'), makePartPayment);
router.post('/:id/foreclose', protect, authorize('customer'), forecloseLoan);

module.exports = router;
