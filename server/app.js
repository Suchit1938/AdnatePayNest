const path = require('path');
const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');

dotenv.config({ path: path.join(__dirname, '.env') });

const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const transferRoutes = require('./routes/transferRoutes');
const approvalRoutes = require('./routes/approvalRoutes');
const tierRoutes = require('./routes/tierRoutes');
const overdraftRoutes = require('./routes/overdraftRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const businessRuleRoutes = require('./routes/businessRuleRoutes');
const loanRoutes = require('./routes/loanRoutes');
const fixedDepositRoutes = require('./routes/fixedDepositRoutes');
const recurringDepositRoutes = require('./routes/recurringDepositRoutes');
const depositApprovalRoutes = require('./routes/depositApprovalRoutes');
const reportRoutes = require('./routes/reportRoutes');
const { errorHandler, notFound } = require('./middleware/errorMiddleware');
const { requestContext } = require('./middleware/requestContext');

const app = express();

app.use(requestContext);

const normalizeOrigin = (origin) => {
  if (!origin) return '';

  try {
    return new URL(origin).origin;
  } catch {
    return String(origin).replace(/\/+$/, '');
  }
};

const parseOrigins = (value) =>
  String(value || '')
    .split(',')
    .map((origin) => normalizeOrigin(origin.trim()))
    .filter(Boolean);

const defaultDevelopmentOrigins = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
];

const allowedOrigins = [
  ...parseOrigins(process.env.CORS_ORIGINS),
  ...parseOrigins(process.env.CLIENT_URL),
  ...parseOrigins(process.env.FRONTEND_URL),
  ...parseOrigins(process.env.APP_URL),
  ...parseOrigins(process.env.RENDER_EXTERNAL_URL),
];
const allowsAnyOrigin = allowedOrigins.includes('*');
const effectiveAllowedOrigins =
  allowedOrigins.length > 0
    ? allowedOrigins
    : process.env.NODE_ENV === 'production'
      ? []
      : defaultDevelopmentOrigins;

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    hsts: process.env.NODE_ENV === 'production',
  })
);

app.use(cors({
  origin(origin, callback) {
    const normalizedOrigin = normalizeOrigin(origin);

    if (
      !normalizedOrigin ||
      allowsAnyOrigin ||
      effectiveAllowedOrigins.includes(normalizedOrigin)
    ) {
      callback(null, true);
      return;
    }

    const error = new Error(`Not allowed by CORS: ${normalizedOrigin}`);
    error.statusCode = 403;
    callback(error);
  },
  credentials: true,
}));

console.log(
  `CORS allowed origins: ${
    allowsAnyOrigin ? '*' : effectiveAllowedOrigins.join(', ') || '(none configured)'
  }`
);

const globalLimiter = rateLimit({
  windowMs: Number(process.env.GLOBAL_RATE_LIMIT_WINDOW_MS || 60 * 1000),
  max: Number(process.env.GLOBAL_RATE_LIMIT_MAX || 100),
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many requests. Please slow down and try again.' },
});

app.use(globalLimiter);
app.use(express.json({ limit: '12mb' }));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

app.get('/', (req, res) => {
  res.send('API Running...');
});

app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    service: 'adnate-pay-nest-api',
    environment: process.env.NODE_ENV || 'development',
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/transfers', transferRoutes);
app.use('/api/approvals', approvalRoutes);
app.use('/api/tiers', tierRoutes);
app.use('/api/overdraft', overdraftRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/business-rules', businessRuleRoutes);
app.use('/api/loans', loanRoutes);
app.use('/api/fixed-deposits', fixedDepositRoutes);
app.use('/api/recurring-deposits', recurringDepositRoutes);
app.use('/api/deposit-approvals', depositApprovalRoutes);
app.use('/api/reports', reportRoutes);

app.use(notFound);
app.use(errorHandler);

module.exports = app;
