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

const cleanHtml = (html) => {
  if (!html) return '';

  let cleaned = html.trim();

  // 1. Check for standard double-wrapper: outer background div + card div + padding div
  // E.g., <div ...><div ...><div ...padding:22px... > CORE CONTENT </div></div></div>
  const paddingDivRegex = /<div style="padding:\s*(?:22px|24px)\s*;?">([\s\S]*)<\/div>\s*<\/div>\s*<\/div>/i;
  let match = cleaned.match(paddingDivRegex);
  if (match) {
    cleaned = match[1].trim();
  } else {
    // Check if it's the simpler single wrapper div
    // E.g., <div style="font-family:Arial,sans-serif;color:#0f172a;"> CORE CONTENT </div>
    const simpleDivRegex = /<div style="font-family:Arial,sans-serif;color:#0f172a;">([\s\S]*)<\/div>/i;
    match = cleaned.match(simpleDivRegex);
    if (match) {
      cleaned = match[1].trim();
    }
  }

  // 2. Strip redundant signatures like "Regards, ... Adnate PayNest"
  cleaned = cleaned.replace(/<p style="margin:18px 0 0;">Regards,<br \/><strong>Team AdnatePayNest<\/strong><\/p>/gi, '');
  cleaned = cleaned.replace(/<p>Regards,<br \/>Adnate PayNest<\/p>/gi, '');
  cleaned = cleaned.replace(/<p>Regards,<br \/><strong>Adnate PayNest<\/strong><\/p>/gi, '');
  cleaned = cleaned.replace(/<p>Regards,<br \/><strong>Team AdnatePayNest<\/strong><br \/>Our Technology, Your Trust<\/p>/gi, '');
  cleaned = cleaned.replace(/<p style="margin-top:18px;color:#475569;">Please keep these limits in mind[\s\S]*Regards,<br \/><strong>Adnate PayNest<\/strong><\/p>/gi, '<p style="margin-top:18px;color:#475569;">Please keep these limits in mind while using transfers and overdraft facilities. Monthly OD usage resets at the start of the next month.</p>');

  return cleaned.trim();
};

const wrapInPremiumTemplate = (subject, html, text) => {
  const innerContent = html ? cleanHtml(html) : buildHtmlFromText(text);

  const logoHtml = getLogoAttachment()
    ? `<img src="cid:${logoCid}" alt="Adnate PayNest Logo" width="48" height="48" style="display:block;border-radius:50%;" />`
    : `<div style="width:48px;height:48px;border-radius:50%;background-color:#0057b8;color:#ffffff;font-size:18px;font-weight:800;line-height:48px;text-align:center;display:inline-block;">AP</div>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased;">
  <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="background-color:#f8fafc;padding:40px 16px;">
    <tr>
      <td align="center" valign="top">
        <!-- Main Card -->
        <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="max-width:580px;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;box-shadow:0 4px 20px rgba(15, 23, 42, 0.03);">
          <!-- Top Accent Bar -->
          <tr>
            <td style="background-color:#0057b8;height:4px;font-size:1px;line-height:1px;">&nbsp;</td>
          </tr>
          <!-- Branded Header -->
          <tr>
            <td style="padding:32px 32px 16px;">
              <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
                <tr>
                  <td width="48" valign="middle">
                    ${logoHtml}
                  </td>
                  <td style="padding-left:12px;" valign="middle">
                    <span style="font-size:13px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#0057b8;display:block;">Adnate PayNest</span>
                    <span style="font-size:11px;color:#64748b;display:block;margin-top:1px;">Online Banking Services</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <!-- Divider line -->
          <tr>
            <td style="padding:0 32px;">
              <div style="border-top:1px solid #f1f5f9;line-height:1px;font-size:1px;">&nbsp;</div>
            </td>
          </tr>
          <!-- Heading / Subject -->
          <tr>
            <td style="padding:24px 32px 0;">
              <h1 style="margin:0;font-size:22px;font-weight:700;color:#0f172a;line-height:1.3;letter-spacing:-0.015em;">${escapeHtml(subject)}</h1>
            </td>
          </tr>
          <!-- Body Content -->
          <tr>
            <td align="left" valign="top" style="padding:20px 32px 32px;color:#334155;font-size:15px;line-height:1.6;">
              ${innerContent}
            </td>
          </tr>
          <!-- Divider -->
          <tr>
            <td style="padding:0 32px;">
              <div style="border-top:1px solid #f1f5f9;line-height:1px;font-size:1px;">&nbsp;</div>
            </td>
          </tr>
          <!-- Footer Disclaimer -->
          <tr>
            <td style="padding:24px 32px 32px;background-color:#fafafa;text-align:left;">
              <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">
                <tr>
                  <td style="font-size:12px;color:#64748b;line-height:1.6;">
                    <p style="margin:0 0 12px;font-weight:600;color:#475569;">Security Note</p>
                    <p style="margin:0 0 16px;">This is a secure, automated notification regarding your Adnate PayNest account. Adnate Bank will never ask for your password, PIN, or full card details in an email.</p>
                    <p style="margin:0;font-size:11px;color:#94a3b8;">&copy; 2026 Adnate PayNest. All rights reserved. Registered address: Adnate Bank Tower, Mumbai, India.</p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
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
      return logLocalEmail({ to, subject, text, html: wrapInPremiumTemplate(subject, html, text) }, message);
    }

    console.warn(`Email skipped: ${message}`);
    return {
      sent: false,
      skipped: true,
      message: 'Email settings are not configured.',
    };
  }

  const from = hasGmailApiConfig() ? gmailUser() : emailFrom();
  const finalHtml = wrapInPremiumTemplate(subject, html, text);
  const finalAttachments = addLogoAttachment(attachments);

  const commonMailOptions = {
    from,
    to,
    subject,
    text,
    html: finalHtml,
    attachments: finalAttachments,
  };

  try {
    let info;

    if (hasGmailApiConfig()) {
      info = await sendMailWithGmailApi(commonMailOptions);
    } else if (hasResendConfig()) {
      info = await sendMailWithResend(commonMailOptions);
    } else {
      try {
        info = await sendMailWithConfiguredTransport(commonMailOptions);
      } catch (error) {
        info = await sendMailWithFallbackTransport(commonMailOptions, error);
      }
    }

    return {
      sent: true,
      messageId: info.messageId,
    };
  } catch (error) {
    const failureMessage = error.response || error.message || 'Email provider rejected the message.';

    if (isLocalEmailFallbackEnabled()) {
      return logLocalEmail({ to, subject, text, html: finalHtml }, failureMessage);
    }

    console.warn('Email send failed:', {
      code: error.code,
      command: error.command,
      responseCode: error.responseCode,
      message: failureMessage,
    });

    const isAuthError =
      error.code === 'EAUTH' ||
      /BadCredentials|535|Username and Password not accepted/i.test(failureMessage);

    const userFriendlyMessage = isAuthError
      ? 'Email service authentication failed (Google 535 Bad Credentials). Please update the Gmail App Password in server/.env or enable EMAIL_LOCAL_FALLBACK=true.'
      : (failureMessage || 'Unable to send email. Please try again later.');

    return {
      sent: false,
      message: userFriendlyMessage,
      code: error.code,
    };
  }
};

module.exports = { sendEmail, wrapInPremiumTemplate };
