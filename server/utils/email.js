const fs = require('fs');
const net = require('net');
const nodemailer = require('nodemailer');
const { logoCid, logoPath } = require('./branding');

const placeholderValues = new Set([
  'your_email@gmail.com',
  'your_gmail_app_password',
]);

const isPlaceholder = (value) => placeholderValues.has(String(value || '').trim());

const envValue = (key, fallback = '') => String(process.env[key] ?? fallback).trim();

const emailHost = () => envValue('EMAIL_HOST');
const emailUser = () => envValue('EMAIL_USER');
const emailPass = () => envValue('EMAIL_PASS').replace(/\s/g, '');
const emailPort = () => Number(envValue('EMAIL_PORT', '587'));
const emailFrom = () => envValue('EMAIL_FROM') || emailUser();
const resendApiKey = () => envValue('RESEND_API_KEY');
const gmailCredential = (key) => envValue(key).replace(/\s/g, '');
const gmailClientId = () => gmailCredential('GMAIL_CLIENT_ID');
const gmailClientSecret = () => gmailCredential('GMAIL_CLIENT_SECRET');
const gmailRefreshToken = () => gmailCredential('GMAIL_REFRESH_TOKEN');
const gmailUser = () => envValue('GMAIL_USER') || emailFrom();
const emailSecure = () => {
  const value = envValue('EMAIL_SECURE').toLowerCase();
  return value === 'true' || emailPort() === 465;
};

const hasResendConfig = () => Boolean(resendApiKey() && envValue('EMAIL_FROM'));
const hasGmailApiConfig = () =>
  Boolean(gmailClientId() && gmailClientSecret() && gmailRefreshToken() && gmailUser());

const hasSmtpConfig = () =>
  Boolean(
    emailHost() &&
    emailUser() &&
    emailPass() &&
    !isPlaceholder(emailUser()) &&
    !isPlaceholder(emailPass())
  );

const hasEmailConfig = () => hasResendConfig() || hasGmailApiConfig() || hasSmtpConfig();
const isLocalEmailFallbackEnabled = () => {
  const configuredValue = envValue('EMAIL_LOCAL_FALLBACK').toLowerCase();

  if (configuredValue) {
    return configuredValue === 'true';
  }

  return false;
};

const logLocalEmail = ({ to, subject, text, html }, reason) => {
  console.warn('Email delivery fell back to local logging:', reason);
  console.log(
    [
      '--- Local email preview ---',
      `To: ${Array.isArray(to) ? to.join(', ') : to}`,
      `Subject: ${subject}`,
      text || html || '',
      '--- End local email preview ---',
    ].join('\n')
  );

  return {
    sent: true,
    fallback: true,
    messageId: `local-${Date.now()}`,
    message: 'Email was logged locally because provider delivery is unavailable.',
  };
};

const resolveEmailHost = () => {
  const host = emailHost();

  if (net.isIP(host)) {
    return { host };
  }

  return { host, servername: host };
};

const createTransporter = async (overrides = {}) => {
  const resolvedHost = resolveEmailHost();

  return nodemailer.createTransport({
    host: resolvedHost.host,
    port: overrides.port ?? emailPort(),
    secure: overrides.secure ?? emailSecure(),
    family: 4,
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 20000,
    auth: {
      user: emailUser(),
      pass: emailPass(),
    },
    tls: resolvedHost.servername
      ? {
        servername: resolvedHost.servername,
      }
      : undefined,
  });
};

const isConnectionTimeout = (error) =>
  ['ETIMEDOUT', 'ESOCKET', 'ECONNECTION'].includes(error?.code) ||
  /timeout|timed out/i.test(error?.message || '');

const sendMailWithConfiguredTransport = async (mailOptions) =>
  (await createTransporter()).sendMail(mailOptions);

const sendMailWithFallbackTransport = async (mailOptions, error) => {
  if (!isConnectionTimeout(error) || emailPort() === 465) {
    throw error;
  }

  console.warn('Email send retrying with SMTP SSL port 465 after connection timeout.');

  return (await createTransporter({ port: 465, secure: true })).sendMail(mailOptions);
};

const toResendAttachment = (attachment) => {
  if (!attachment || attachment.cid) {
    return null;
  }

  const content = attachment.content ?? (attachment.path ? fs.readFileSync(attachment.path) : null);

  if (!content) {
    return null;
  }

  return {
    filename: attachment.filename,
    content: Buffer.isBuffer(content) ? content.toString('base64') : Buffer.from(String(content)).toString('base64'),
  };
};

const sendMailWithResend = async ({ from, to, subject, text, html, attachments }) => {
  const resendAttachments = (attachments || [])
    .map(toResendAttachment)
    .filter(Boolean);

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${resendApiKey()}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: Array.isArray(to) ? to : [to],
      subject,
      text,
      html: html || buildHtmlFromText(text),
      attachments: resendAttachments.length ? resendAttachments : undefined,
    }),
  });

  const result = await response.json().catch(() => ({}));

  if (!response.ok) {
    const message = result?.message || result?.error || `Resend rejected the email with status ${response.status}.`;
    const error = new Error(message);
    error.code = result?.name || `RESEND_${response.status}`;
    throw error;
  }

  return {
    messageId: result?.id,
  };
};

const encodeBase64Url = (value) =>
  Buffer.from(value)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');

const encodeHeader = (value) => {
  const cleanValue = String(value || '').replace(/[\r\n]+/g, ' ').trim();

  return /^[\x00-\x7F]*$/.test(cleanValue)
    ? cleanValue
    : `=?UTF-8?B?${Buffer.from(cleanValue).toString('base64')}?=`;
};

const chunkBase64 = (value) => String(value || '').match(/.{1,76}/g)?.join('\r\n') || '';

const getAttachmentContentType = (attachment = {}) => {
  if (attachment.contentType) return attachment.contentType;

  const fileName = String(attachment.filename || attachment.path || '').toLowerCase();
  if (fileName.endsWith('.pdf')) return 'application/pdf';
  if (fileName.endsWith('.png')) return 'image/png';
  if (fileName.endsWith('.jpg') || fileName.endsWith('.jpeg')) return 'image/jpeg';
  if (fileName.endsWith('.webp')) return 'image/webp';

  return 'application/octet-stream';
};

const getAttachmentContent = (attachment = {}) => {
  if (attachment.content) {
    return Buffer.isBuffer(attachment.content)
      ? attachment.content
      : Buffer.from(String(attachment.content));
  }

  return attachment.path ? fs.readFileSync(attachment.path) : null;
};

const createMimePart = ({ contentType, content, encoding = 'quoted-printable', extraHeaders = [] }) =>
  [
    `Content-Type: ${contentType}`,
    `Content-Transfer-Encoding: ${encoding}`,
    ...extraHeaders,
    '',
    content,
  ].join('\r\n');

const buildGmailMimeMessage = ({ from, to, subject, text, html, attachments = [] }) => {
  const recipients = Array.isArray(to) ? to.join(', ') : to;
  const headers = [
    `From: ${encodeHeader(from)}`,
    `To: ${recipients}`,
    `Subject: ${encodeHeader(subject)}`,
    'MIME-Version: 1.0',
  ];
  const bodyText = text || String(html || '').replace(/<[^>]*>/g, ' ');
  const bodyHtml = html || buildHtmlFromText(text);
  const textPart = createMimePart({
    contentType: 'text/plain; charset="UTF-8"',
    content: bodyText,
    encoding: '8bit',
  });
  const htmlPart = createMimePart({
    contentType: 'text/html; charset="UTF-8"',
    content: bodyHtml,
    encoding: '8bit',
  });
  const alternativeBoundary = `alt_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const alternativeBody = [
    `--${alternativeBoundary}`,
    textPart,
    `--${alternativeBoundary}`,
    htmlPart,
    `--${alternativeBoundary}--`,
  ].join('\r\n');
  const alternativePart = createMimePart({
    contentType: `multipart/alternative; boundary="${alternativeBoundary}"`,
    content: alternativeBody,
    encoding: '7bit',
  });

  if (!attachments.length) {
    return [
      ...headers,
      `Content-Type: multipart/alternative; boundary="${alternativeBoundary}"`,
      '',
      alternativeBody,
    ].join('\r\n');
  }

  const mixedBoundary = `mixed_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const attachmentParts = attachments
    .filter((attachment) => !attachment.cid)
    .map((attachment) => {
      const content = getAttachmentContent(attachment);
      if (!content) return '';

      const filename = encodeHeader(attachment.filename || 'attachment');

      return [
        `--${mixedBoundary}`,
        createMimePart({
          contentType: `${getAttachmentContentType(attachment)}; name="${filename}"`,
          content: chunkBase64(content.toString('base64')),
          encoding: 'base64',
          extraHeaders: [`Content-Disposition: attachment; filename="${filename}"`],
        }),
      ].join('\r\n');
    })
    .filter(Boolean);

  return [
    ...headers,
    `Content-Type: multipart/mixed; boundary="${mixedBoundary}"`,
    '',
    `--${mixedBoundary}`,
    alternativePart,
    ...attachmentParts,
    `--${mixedBoundary}--`,
  ].join('\r\n');
};

const getGmailAccessToken = async () => {
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      client_id: gmailClientId(),
      client_secret: gmailClientSecret(),
      refresh_token: gmailRefreshToken(),
      grant_type: 'refresh_token',
    }),
  });

  const result = await response.json().catch(() => ({}));

  if (!response.ok || !result.access_token) {
    throw new Error(result.error_description || result.error || 'Unable to refresh Gmail API access token.');
  }

  return result.access_token;
};

const sendMailWithGmailApi = async ({ from, to, subject, text, html, attachments }) => {
  const accessToken = await getGmailAccessToken();
  const mimeMessage = buildGmailMimeMessage({
    from,
    to,
    subject,
    text,
    html,
    attachments,
  });
  const response = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      raw: encodeBase64Url(mimeMessage),
    }),
  });
  const result = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(result?.error?.message || `Gmail API rejected the email with status ${response.status}.`);
  }

  return {
    messageId: result.id,
  };
};
const getLogoAttachment = () =>
  fs.existsSync(logoPath)
    ? {
      filename: 'adnatepaynest-logo.png',
      path: logoPath,
      cid: logoCid,
    }
    : null;

const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const buildHtmlFromText = (text) => {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((line) => line.trim());

  return lines
    .map((line) => (line ? `<p style="margin:0 0 10px;">${escapeHtml(line)}</p>` : '<br />'))
    .join('');
};

const addLogoToHtml = (html, text) => {
  const bodyHtml = html || buildHtmlFromText(text);

  if (!bodyHtml || bodyHtml.includes(`cid:${logoCid}`)) {
    return bodyHtml;
  }

  const logoAttachment = getLogoAttachment();

  if (!logoAttachment) {
    return bodyHtml;
  }

  return `
    <div style="font-family:Arial,sans-serif;">
      <div style="text-align:center;margin:0 0 16px;">
        <img src="cid:${logoCid}" alt="AdnatePayNest" style="width:76px;height:76px;border-radius:999px;display:inline-block;" />
      </div>
      ${bodyHtml}
    </div>
  `;
};

const addLogoAttachment = (attachments = []) => {
  const logoAttachment = getLogoAttachment();

  if (!logoAttachment) {
    return attachments;
  }

  const hasLogoAttachment = attachments.some((attachment) => attachment.cid === logoCid);

  return hasLogoAttachment ? attachments : [logoAttachment, ...attachments];
};

const sendEmail = async ({ to, subject, text, html, attachments }) => {
  if (!hasEmailConfig()) {
    const message = 'Email API or SMTP settings are missing.';

    if (isLocalEmailFallbackEnabled()) {
      return logLocalEmail({ to, subject, text, html }, message);
    }

    console.warn(`Email skipped: ${message}`);
    return {
      sent: false,
      skipped: true,
      message: 'Email settings are not configured.',
    };
  }

  const from = hasGmailApiConfig() ? gmailUser() : emailFrom();
  const commonMailOptions = {
    from,
    to,
    subject,
    text,
    html,
    attachments,
  };

  try {
    let info;

    if (hasGmailApiConfig()) {
      info = await sendMailWithGmailApi(commonMailOptions);
    } else if (hasResendConfig()) {
      info = await sendMailWithResend(commonMailOptions);
    } else {
      const smtpMailOptions = {
        ...commonMailOptions,
        html: addLogoToHtml(html, text),
        attachments: addLogoAttachment(attachments),
      };

      try {
        info = await sendMailWithConfiguredTransport(smtpMailOptions);
      } catch (error) {
        info = await sendMailWithFallbackTransport(smtpMailOptions, error);
      }
    }

    return {
      sent: true,
      messageId: info.messageId,
    };
  } catch (error) {
    const failureMessage = error.response || error.message || 'Email provider rejected the message.';

    if (isLocalEmailFallbackEnabled()) {
      return logLocalEmail({ to, subject, text, html }, failureMessage);
    }

    console.warn('Email send failed:', {
      code: error.code,
      command: error.command,
      responseCode: error.responseCode,
      message: failureMessage,
    });

    return {
      sent: false,
      message: failureMessage,
      code: error.code,
    };
  }
};

module.exports = { sendEmail };
