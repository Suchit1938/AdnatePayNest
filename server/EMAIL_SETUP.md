# Email Setup For Hosted Deployments

This project can send email through:

- Gmail API over HTTPS: best for Render/Vercel-style hosting where SMTP ports are blocked.
- SMTP: useful locally or on hosts that allow SMTP.
- Resend: useful only when you have a verified sender/domain.

## Recommended: free, no domain, hosted-safe

Use the Gmail API with your Gmail account. This does not need SMTP ports and does not need a custom domain.

Add these variables to the hosted backend service:

```env
GMAIL_USER=your-email@gmail.com
GMAIL_CLIENT_ID=your-google-oauth-client-id
GMAIL_CLIENT_SECRET=your-google-oauth-client-secret
GMAIL_REFRESH_TOKEN=your-google-oauth-refresh-token
EMAIL_FROM=your-email@gmail.com
```

Notes:

- Add these on the backend host only, not in the frontend.
- Restart or redeploy the backend after changing environment variables.
- If old `RESEND_API_KEY` variables are present, Gmail API still takes priority when the Gmail variables are configured.
- Do not commit these values to `server/.env`.

## How to get Gmail API credentials

1. Create or select a Google Cloud project.
2. Enable the Gmail API.
3. Configure the OAuth consent screen.
4. Create an OAuth Client ID for a web or desktop app.
5. Generate a refresh token with the Gmail send scope:

```text
https://www.googleapis.com/auth/gmail.send
```

Use that refresh token as `GMAIL_REFRESH_TOKEN`.

## Verify configuration

From `server/`:

```bash
npm run email:check
```

With Gmail API variables present, this checks that the refresh token can get an access token over HTTPS.

## Optional local SMTP fallback

If you run locally or on a host that allows SMTP, Gmail SMTP can also work:

```env
EMAIL_HOST=smtp.gmail.com
EMAIL_PORT=465
EMAIL_SECURE=true
EMAIL_USER=your-email@gmail.com
EMAIL_PASS=your-16-character-google-app-password
EMAIL_FROM=your-email@gmail.com
```

Use a Google App Password for `EMAIL_PASS`, not your normal Gmail password.

