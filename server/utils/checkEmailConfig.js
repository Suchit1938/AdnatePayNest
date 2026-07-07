const path = require('path');
const dotenv = require('dotenv');
const nodemailer = require('nodemailer');

dotenv.config({ path: path.join(__dirname, '..', '.env') });

const envValue = (key, fallback = '') => String(process.env[key] ?? fallback).trim();
const compactEnvValue = (key) => envValue(key).replace(/\s/g, '');

const verifyGmailApiConfig = async () => {
  const gmailUser = envValue('GMAIL_USER') || envValue('EMAIL_FROM');
  const clientId = compactEnvValue('GMAIL_CLIENT_ID');
  const clientSecret = compactEnvValue('GMAIL_CLIENT_SECRET');
  const refreshToken = compactEnvValue('GMAIL_REFRESH_TOKEN');

  if (!clientId || !clientSecret || !refreshToken || !gmailUser) {
    return false;
  }

  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
  });
  const result = await response.json().catch(() => ({}));

  if (!response.ok || !result.access_token) {
    throw new Error(result.error_description || result.error || 'Unable to refresh Gmail API access token.');
  }

  console.log(`Gmail API config verified for ${gmailUser}.`);
  return true;
};

const main = async () => {
  if (await verifyGmailApiConfig()) {
    return;
  }

  const host = envValue('EMAIL_HOST');
  const port = Number(envValue('EMAIL_PORT', '587'));
  const secureValue = envValue('EMAIL_SECURE').toLowerCase();
  const user = envValue('EMAIL_USER');
  const pass = envValue('EMAIL_PASS').replace(/\s/g, '');

  if (!host || !user || !pass) {
    console.error(
      [
        'Email config is incomplete.',
        'For Render/Vercel-style hosting without SMTP, set:',
        'GMAIL_USER=your-email@gmail.com',
        'GMAIL_CLIENT_ID=your-google-oauth-client-id',
        'GMAIL_CLIENT_SECRET=your-google-oauth-client-secret',
        'GMAIL_REFRESH_TOKEN=your-google-oauth-refresh-token',
        'EMAIL_FROM=your-email@gmail.com',
        '',
        'For local SMTP fallback, set:',
        'EMAIL_HOST=smtp.gmail.com',
        'EMAIL_PORT=465',
        'EMAIL_SECURE=true',
        'EMAIL_USER=your-email@gmail.com',
        'EMAIL_PASS=your-google-app-password',
        'EMAIL_FROM=your-email@gmail.com',
      ].join('\n')
    );
    process.exit(1);
  }

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: secureValue === 'true' || port === 465,
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 20000,
    auth: {
      user,
      pass,
    },
  });

  await transporter.verify();
  console.log(`Email config verified for ${user} via ${host}:${port}.`);
};

main().catch((error) => {
  console.error('Email config verification failed:', {
    code: error.code,
    command: error.command,
    responseCode: error.responseCode,
    message: error.response || error.message,
  });
  process.exit(1);
});
