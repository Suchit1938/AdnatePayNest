const multer = require('multer');

const allowedMimeTypes = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
]);

const uploadLoanDocuments = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 2 * 1024 * 1024,
    files: 8,
  },
  fileFilter: (req, file, cb) => {
    if (!allowedMimeTypes.has(file.mimetype)) {
      cb(new Error('Only PDF, JPG, and PNG documents are allowed'));
      return;
    }

    cb(null, true);
  },
});

module.exports = { uploadLoanDocuments };
