const fs = require('fs').promises;
const path = require('path');
const cloudinary = require('cloudinary').v2;
const { S3Client, PutObjectCommand } = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');

// Config Cloudinary
if (process.env.CLOUDINARY_CLOUD_NAME) {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  });
}

// Config S3
let s3Client = null;
if (process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY) {
  s3Client = new S3Client({
    region: process.env.AWS_REGION || 'us-east-1',
    credentials: {
      accessKeyId: process.env.AWS_ACCESS_KEY_ID,
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    },
  });
}

const getStorageProvider = () =>
  (process.env.STORAGE_PROVIDER || process.env.UPLOAD_PROVIDER || 'local').toLowerCase();

const sanitizeFileName = (fileName = 'document') =>
  path
    .basename(fileName)
    .replace(/[^a-zA-Z0-9._-]/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 120) || 'document';

const makeObjectKey = (folder = 'uploads', fileName = 'document') =>
  `adnate-pay-nest/${folder}/${Date.now()}-${Math.round(Math.random() * 1e9)}-${sanitizeFileName(fileName)}`;

const getS3BucketName = () => process.env.S3_BUCKET_NAME || process.env.AWS_S3_BUCKET;

const getS3FileUrl = (bucketName, region, key) => {
  const publicBaseUrl = String(process.env.S3_PUBLIC_BASE_URL || '').replace(/\/$/, '');

  if (publicBaseUrl) return `${publicBaseUrl}/${key}`;

  return `https://${bucketName}.s3.${region}.amazonaws.com/${key}`;
};

const ensureCloudinaryConfigured = () => {
  if (
    !process.env.CLOUDINARY_CLOUD_NAME ||
    !process.env.CLOUDINARY_API_KEY ||
    !process.env.CLOUDINARY_API_SECRET
  ) {
    throw new Error('Cloudinary credentials are not configured in environment variables');
  }
};

const ensureS3Configured = () => {
  if (!s3Client || !getS3BucketName()) {
    throw new Error('S3 credentials are not configured in environment variables');
  }
};

const createDirectUploadTarget = async ({ fileName, mimeType, folder = 'uploads' }) => {
  const provider = getStorageProvider();

  if (provider === 'cloudinary') {
    ensureCloudinaryConfigured();

    const timestamp = Math.round(Date.now() / 1000);
    const targetFolder = `adnate-pay-nest/${folder}`;
    const publicId = sanitizeFileName(fileName).replace(/\.[^.]+$/, '');
    const paramsToSign = {
      folder: targetFolder,
      public_id: `${Date.now()}-${Math.round(Math.random() * 1e9)}-${publicId}`,
      timestamp,
    };
    const signature = cloudinary.utils.api_sign_request(
      paramsToSign,
      process.env.CLOUDINARY_API_SECRET
    );

    return {
      provider,
      method: 'POST',
      uploadUrl: `https://api.cloudinary.com/v1_1/${process.env.CLOUDINARY_CLOUD_NAME}/auto/upload`,
      fields: {
        ...paramsToSign,
        api_key: process.env.CLOUDINARY_API_KEY,
        signature,
      },
      headers: {},
    };
  }

  if (provider === 's3') {
    ensureS3Configured();

    const region = process.env.AWS_REGION || 'us-east-1';
    const bucketName = getS3BucketName();
    const key = makeObjectKey(folder, fileName);
    const command = new PutObjectCommand({
      Bucket: bucketName,
      Key: key,
      ContentType: mimeType,
    });
    const uploadUrl = await getSignedUrl(s3Client, command, { expiresIn: 5 * 60 });

    return {
      provider,
      method: 'PUT',
      uploadUrl,
      fields: {},
      headers: {
        'Content-Type': mimeType,
      },
      result: {
        fileUrl: getS3FileUrl(bucketName, region, key),
        storedFileName: key,
      },
    };
  }

  return {
    provider,
    directUpload: false,
  };
};

/**
 * Uploads a buffer to the configured storage provider.
 * @param {Buffer} buffer - File buffer.
 * @param {string} fileName - Original filename.
 * @param {string} mimeType - File mimetype.
 * @param {string} folder - Destination folder.
 * @returns {Promise<{ fileUrl: string, dataUrl?: string }>}
 */
async function uploadBuffer(buffer, fileName, mimeType, folder = 'uploads') {
  const provider = getStorageProvider();

  if (provider === 'cloudinary') {
    ensureCloudinaryConfigured();

    return new Promise((resolve, reject) => {
      const uploadStream = cloudinary.uploader.upload_stream(
        {
          folder: `adnate-pay-nest/${folder}`,
          resource_type: 'auto',
        },
        (error, result) => {
          if (error) return reject(error);
          resolve({
            fileUrl: result.secure_url,
            storedFileName: result.public_id || '',
            dataUrl: '',
          });
        }
      );
      uploadStream.end(buffer);
    });
  }

  if (provider === 's3') {
    ensureS3Configured();

    const bucketName = getS3BucketName();
    const uniqueKey = makeObjectKey(folder, fileName);
    const command = new PutObjectCommand({
      Bucket: bucketName,
      Key: uniqueKey,
      Body: buffer,
      ContentType: mimeType,
    });
    await s3Client.send(command);
    const region = process.env.AWS_REGION || 'us-east-1';
    const fileUrl = getS3FileUrl(bucketName, region, uniqueKey);
    return { fileUrl, storedFileName: uniqueKey, dataUrl: '' };
  }

  // Local fallback: return base64 dataUrl (matching current behavior)
  const base64 = buffer.toString('base64');
  const dataUrl = `data:${mimeType};base64,${base64}`;
  return { fileUrl: '', dataUrl };
}

/**
 * Uploads a local file (e.g. generated PDF) to the configured storage provider.
 * If provider is local, it just returns the existing relative path.
 * If provider is cloudinary/s3, it uploads the file and deletes the local copy.
 * @param {string} localPath - Absolute path of the local file.
 * @param {string} relativePath - The current relative path (e.g. /uploads/loan-agreements/...)
 * @param {string} mimeType - File mimetype.
 * @param {string} folder - Destination folder.
 * @returns {Promise<string>} The file URL (cloud URL or relative local path).
 */
async function uploadLocalFile(localPath, relativePath, mimeType, folder = 'documents') {
  const provider = getStorageProvider();

  if (provider === 'cloudinary') {
    try {
      ensureCloudinaryConfigured();

      const result = await cloudinary.uploader.upload(localPath, {
        folder: `adnate-pay-nest/${folder}`,
        resource_type: 'auto',
      });
      await fs.unlink(localPath).catch(() => {});
      return result.secure_url;
    } catch (error) {
      console.error('Error uploading local file to Cloudinary:', error);
      throw error;
    }
  }

  if (provider === 's3') {
    try {
      ensureS3Configured();

      const fileBuffer = await fs.readFile(localPath);
      const fileName = path.basename(localPath);
      const bucketName = getS3BucketName();
      const uniqueKey = makeObjectKey(folder, fileName);

      const command = new PutObjectCommand({
        Bucket: bucketName,
        Key: uniqueKey,
        Body: fileBuffer,
        ContentType: mimeType,
      });
      await s3Client.send(command);
      await fs.unlink(localPath).catch(() => {});
      
      const region = process.env.AWS_REGION || 'us-east-1';
      return getS3FileUrl(bucketName, region, uniqueKey);
    } catch (error) {
      console.error('Error uploading local file to S3:', error);
      throw error;
    }
  }

  return relativePath;
}

module.exports = {
  createDirectUploadTarget,
  uploadBuffer,
  uploadLocalFile,
};
