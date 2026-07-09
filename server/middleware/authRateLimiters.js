const rateLimit = require('express-rate-limit');

const minutes = (value) => value * 60 * 1000;

const createAuthLimiter = ({ windowMs, max, message }) =>
  rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message },
  });

const loginLimiter = createAuthLimiter({
  windowMs: minutes(Number(process.env.LOGIN_RATE_LIMIT_WINDOW_MINUTES || 15)),
  max: Number(process.env.LOGIN_RATE_LIMIT_MAX || 5),
  message: 'Too many login attempts. Please wait a few minutes and try again.',
});

const passwordResetLimiter = createAuthLimiter({
  windowMs: minutes(Number(process.env.PASSWORD_RESET_RATE_LIMIT_WINDOW_MINUTES || 15)),
  max: Number(process.env.PASSWORD_RESET_RATE_LIMIT_MAX || 3),
  message: 'Too many password reset attempts. Please wait before trying again.',
});

const passwordChangeLimiter = createAuthLimiter({
  windowMs: minutes(Number(process.env.PASSWORD_CHANGE_RATE_LIMIT_WINDOW_MINUTES || 15)),
  max: Number(process.env.PASSWORD_CHANGE_RATE_LIMIT_MAX || 5),
  message: 'Too many password change attempts. Please wait before trying again.',
});

module.exports = {
  loginLimiter,
  passwordChangeLimiter,
  passwordResetLimiter,
};
