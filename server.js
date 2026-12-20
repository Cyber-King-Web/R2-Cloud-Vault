require('dotenv').config();
const express = require('express');
const cookieParser = require('cookie-parser');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const {
  S3Client,
  ListObjectsV2Command,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');

const app = express();
const PORT = process.env.PORT || 3000;
const BUCKET = process.env.R2_BUCKET_NAME;
const MAX_FILE_BYTES = (Number(process.env.MAX_FILE_SIZE_MB) || 500) * 1024 * 1024;

if (!process.env.R2_ACCOUNT_ID || !process.env.R2_ACCESS_KEY_ID || !process.env.R2_SECRET_ACCESS_KEY || !BUCKET) {
  console.error('ERROR: .env me R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, aur R2_BUCKET_NAME set karein.');
  process.exit(1);
}

// Cloudflare R2 S3 Client (checksum settings R2 presigned PUT errors rokne ke liye)
const s3 = new S3Client({
  region: 'auto',
  endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
  },
  requestChecksumCalculation: 'WHEN_REQUIRED',
  responseChecksumValidation: 'WHEN_REQUIRED',
});

app.use(express.json());
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public')));

// ================= ADMIN AUTH STORAGE =================
const DATA_DIR = path.join(__dirname, 'data');
const AUTH_FILE = path.join(DATA_DIR, 'admin.json');

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

function loadAuthConfig() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

  if (!fs.existsSync(AUTH_FILE)) {
    const initialPass = process.env.INITIAL_ADMIN_PASSWORD || 'admin123';
    const { salt, hash } = hashPassword(initialPass);
    const config = {
      salt,
      hash,
      pwVersion: 1,
      sessionSecret: crypto.randomBytes(32).toString('hex'),
    };
    fs.writeFileSync(AUTH_FILE, JSON.stringify(config, null, 2));
    return config;
  }
  return JSON.parse(fs.readFileSync(AUTH_FILE, 'utf8'));
}

function saveAuthConfig(config) {
  const tmpFile = `${AUTH_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(config, null, 2));
  fs.renameSync(tmpFile, AUTH_FILE);
}

function createSessionToken(config) {
  const payload = Buffer.from(
    JSON.stringify({
      role: 'admin',
      v: config.pwVersion,
      exp: Date.now() + 24 * 60 * 60 * 1000, // 24 hours
    })
  ).toString('base64url');

  const sig = crypto
    .createHmac('sha256', config.sessionSecret)
    .update(payload)
    .digest('base64url');

  return `${payload}.${sig}`;
}

function verifySessionToken(token, config) {
  if (!token || !token.includes('.')) return false;
  const [payload, sig] = token.split('.');
  const expectedSig = crypto
    .createHmac('sha256', config.sessionSecret)
    .update(payload)
    .digest('base64url');

  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;

  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return data.role === 'admin' && data.v === config.pwVersion && data.exp > Date.now();
  } catch {
    return false;
  }
}

function requireAdmin(req, res, next) {
  const config = loadAuthConfig();
  if (!verifySessionToken(req.cookies.admin_session, config)) {
    return res.status(401).json({ error: 'Unauthorized. Admin login zaroori hai.' });
  }
  next();
}

// ================= HELPERS =================
function sanitizeFolderName(name) {
  if (!name || typeof name !== 'string') return '';
  const cleaned = name
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\/+|\/+$/g, '')
    .replace(/\.\./g, '');
  if (!cleaned || !/^[a-zA-Z0-9 _\-\/]+$/.test(cleaned)) return '';
  return cleaned;
}

function sanitizeFileName(name) {
  if (!name || typeof name !== 'string') return '';
  return path
    .basename(name)
    .replace(/[\r\n"<>|:*?\\\/]/g, '_')
    .trim();
}

async function listAllFolders(prefix = '') {
  const folders = [];
  let continuationToken;

  do {
    const cmd = new ListObjectsV2Command({
      Bucket: BUCKET,
      Prefix: prefix,
      Delimiter: '/',
      ContinuationToken: continuationToken,
    });
    const res = await s3.send(cmd);
    if (res.CommonPrefixes) {
      for (const p of res.CommonPrefixes) {
        const folderPath = p.Prefix.replace(/\/$/, '');
        if (folderPath) folders.push(folderPath);
      }
    }
    continuationToken = res.IsTruncated ? res.NextContinuationToken : undefined;
  } while (continuationToken);

  return folders.sort((a, b) => a.localeCompare(b));
}

// ================= PUBLIC FRONTEND ROUTES =================

// 1. Get R2 folders list
app.get('/api/folders', async (req, res) => {
  try {
    const folders = await listAllFolders();
    res.json({ folders });
  } catch (err) {
    console.error('List folders error:', err);
    res.status(500).json({ error: 'R2 folders fetch nahi ho paye. Credentials/Bucket check karein.' });
  }
});

// 2. Create a new folder in R2 (creates 0-byte .keep marker)
app.post('/api/folders', async (req, res) => {
  try {
    const folderName = sanitizeFolderName(req.body.folderName);
    if (!folderName) {
      return res.status(400).json({
        error: 'Invalid folder name. Sirf letters, numbers, space, - aur _ use karein.',
      });
    }

    await s3.send(
      new PutObjectCommand({
        Bucket: BUCKET,
        Key: `${folderName}/.keep`,
        Body: '',
        ContentType: 'text/plain',
      })
    );

    res.json({ success: true, folder: folderName });
  } catch (err) {
    console.error('Create folder error:', err);
    res.status(500).json({ error: 'Folder create nahi ho paya.' });
  }
});

// 3. Generate Presigned PUT URL for direct browser -> R2 upload
app.post('/api/upload-url', async (req, res) => {
  try {
    const { folder, fileName, contentType, fileSize } = req.body;

    if (fileSize && Number(fileSize) > MAX_FILE_BYTES) {
      return res.status(400).json({
        error: `File size limit (${process.env.MAX_FILE_SIZE_MB || 500} MB) se zyada hai.`,
      });
    }

    const safeFile = sanitizeFileName(fileName);
    if (!safeFile) {
      return res.status(400).json({ error: 'Valid file name zaroori hai.' });
    }

    const safeFolder = folder ? sanitizeFolderName(folder) : '';
    const key = safeFolder ? `${safeFolder}/${safeFile}` : safeFile;
    const safeContentType = contentType || 'application/octet-stream';

    const cmd = new PutObjectCommand({
      Bucket: BUCKET,
      Key: key,
      ContentType: safeContentType,
    });

    const uploadUrl = await getSignedUrl(s3, cmd, { expiresIn: 900 }); // 15 min
    res.json({ uploadUrl, key, contentType: safeContentType });
  } catch (err) {
    console.error('Presign upload error:', err);
    res.status(500).json({ error: 'Upload URL generate nahi ho paya.' });
  }
});

// ================= ADMIN AUTH ROUTES =================

app.get('/api/admin/me', (req, res) => {
  const config = loadAuthConfig();
  const authenticated = verifySessionToken(req.cookies.admin_session, config);
  res.json({ authenticated });
});

app.post('/api/admin/login', (req, res) => {
  const { password } = req.body;
  if (!password) return res.status(400).json({ error: 'Password enter karein.' });

  const config = loadAuthConfig();
  const { hash } = hashPassword(password, config.salt);
  const valid = crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(config.hash, 'hex'));

  if (!valid) {
    return res.status(401).json({ error: 'Galat password.' });
  }

  const token = createSessionToken(config);
  res.cookie('admin_session', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 24 * 60 * 60 * 1000,
  });

  res.json({ success: true });
});

app.post('/api/admin/logout', (req, res) => {
  res.clearCookie('admin_session');
  res.json({ success: true });
});

app.post('/api/admin/change-password', requireAdmin, (req, res) => {
  const { currentPassword, newPassword } = req.body;

  if (!currentPassword || !newPassword || newPassword.length < 6) {
    return res.status(400).json({ error: 'Naya password kam se kam 6 characters ka hona chahiye.' });
  }

  const config = loadAuthConfig();
  const { hash } = hashPassword(currentPassword, config.salt);
  const valid = crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(config.hash, 'hex'));

  if (!valid) {
    return res.status(401).json({ error: 'Current password galat hai.' });
  }

  const updated = hashPassword(newPassword);
  config.salt = updated.salt;
  config.hash = updated.hash;
  config.pwVersion = (config.pwVersion || 1) + 1;
  saveAuthConfig(config);

  // Refresh current user's cookie (purane sab sessions invalidate ho jayenge)
  const newToken = createSessionToken(config);
  res.cookie('admin_session', newToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 24 * 60 * 60 * 1000,
  });

  res.json({ success: true });
});

// ================= ADMIN R2 EXPLORER ROUTES =================

const THUMB_IMAGE_EXTS = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'bmp', 'avif']);
const THUMB_VIDEO_EXTS = new Set(['mp4', 'webm', 'mov', 'ogg']);

app.get('/api/admin/files', requireAdmin, async (req, res) => {
  try {
    const rawFolder = req.query.folder ? String(req.query.folder) : '';
    const folder = rawFolder ? sanitizeFolderName(rawFolder) : '';
    const prefix = folder ? `${folder}/` : '';

    const rawFiles = [];
    const subFolders = [];
    let continuationToken;

    do {
      const cmd = new ListObjectsV2Command({
        Bucket: BUCKET,
        Prefix: prefix,
        Delimiter: '/',
        ContinuationToken: continuationToken,
      });
      const data = await s3.send(cmd);

      if (data.CommonPrefixes) {
        for (const p of data.CommonPrefixes) {
          subFolders.push(p.Prefix.replace(/\/$/, ''));
        }
      }

      if (data.Contents) {
        for (const item of data.Contents) {
          const name = item.Key.slice(prefix.length);
          if (!name || name === '.keep') continue;
          rawFiles.push({
            key: item.Key,
            name,
            size: item.Size,
            lastModified: item.LastModified,
          });
        }
      }

      continuationToken = data.IsTruncated ? data.NextContinuationToken : undefined;
    } while (continuationToken);

    // Har image/video ke liye direct thumbnail URL attach karein
    const files = await Promise.all(
      rawFiles.map(async (file) => {
        const ext = path.extname(file.name).slice(1).toLowerCase();
        let thumbType = 'file';
        let thumbUrl = null;

        if (THUMB_IMAGE_EXTS.has(ext)) {
          thumbType = 'image';
          thumbUrl = await getSignedUrl(
            s3,
            new GetObjectCommand({ Bucket: BUCKET, Key: file.key }),
            { expiresIn: 3600 }
          );
        } else if (THUMB_VIDEO_EXTS.has(ext)) {
          thumbType = 'video';
          thumbUrl = await getSignedUrl(
            s3,
            new GetObjectCommand({ Bucket: BUCKET, Key: file.key }),
            { expiresIn: 3600 }
          );
        }

        return { ...file, ext, thumbType, thumbUrl };
      })
    );

    res.json({ folder, subFolders, files });
  } catch (err) {
    console.error('Admin list files error:', err);
    res.status(500).json({ error: 'Files load nahi ho payi.' });
  }
});

app.get('/api/admin/file-url', requireAdmin, async (req, res) => {
  try {
    const key = req.query.key ? String(req.query.key) : '';
    const mode = req.query.mode === 'download' ? 'download' : 'preview';

    if (!key) return res.status(400).json({ error: 'File key missing hai.' });

    const safeFileName = sanitizeFileName(key);
    const params = {
      Bucket: BUCKET,
      Key: key,
      ResponseContentDisposition:
        mode === 'download'
          ? `attachment; filename="${safeFileName}"`
          : `inline; filename="${safeFileName}"`,
    };

    const url = await getSignedUrl(s3, new GetObjectCommand(params), { expiresIn: 3600 });
    res.json({ url });
  } catch (err) {
    console.error('File URL error:', err);
    res.status(500).json({ error: 'File link generate nahi ho paya.' });
  }
});

app.delete('/api/admin/file', requireAdmin, async (req, res) => {
  try {
    const { key } = req.body;
    if (!key) return res.status(400).json({ error: 'File key missing hai.' });

    await s3.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: key }));
    res.json({ success: true });
  } catch (err) {
    console.error('Delete error:', err);
    res.status(500).json({ error: 'File delete nahi ho payi.' });
  }
});

app.listen(PORT, () => {
  loadAuthConfig();
  console.log(`R2 Cloud Vault running at http://localhost:${PORT}`);
});