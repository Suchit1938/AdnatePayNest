const crypto = require('crypto');

const requestContext = (req, res, next) => {
  const requestId = req.get('x-request-id') || crypto.randomUUID();
  const startedAt = Date.now();

  req.requestId = requestId;
  res.setHeader('x-request-id', requestId);

  res.on('finish', () => {
    const durationMs = Date.now() - startedAt;
    const log = {
      requestId,
      method: req.method,
      path: req.originalUrl,
      statusCode: res.statusCode,
      durationMs,
      origin: req.get('origin') || '',
      userId: req.user?._id ? String(req.user._id) : '',
    };

    if (res.statusCode >= 500) {
      console.error(JSON.stringify({ level: 'error', ...log }));
    } else if (process.env.REQUEST_LOGS === 'true') {
      console.log(JSON.stringify({ level: 'info', ...log }));
    }
  });

  next();
};

module.exports = { requestContext };
