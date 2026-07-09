const express = require('express');

const {
  changePasswordSendOtp,
  changePasswordVerifyOtp,
  forgotPasswordReset,
  forgotPasswordSendOtp,
  login,
  logout,
  me,
} = require('../controllers/authController');
const { protect } = require('../middleware/authMiddleware');
const {
  loginLimiter,
  passwordChangeLimiter,
  passwordResetLimiter,
} = require('../middleware/authRateLimiters');

const router = express.Router();

router.post('/login', loginLimiter, login);
router.post('/logout', protect, logout);
router.post('/forgot-password/send-otp', passwordResetLimiter, forgotPasswordSendOtp);
router.post('/forgot-password/reset', passwordResetLimiter, forgotPasswordReset);
router.get('/me', protect, me);
router.post('/password/send-otp', protect, passwordChangeLimiter, changePasswordSendOtp);
router.post('/password/verify-otp', protect, passwordChangeLimiter, changePasswordVerifyOtp);

module.exports = router;
