/**
 * Middleware d'upload d'images (logos, favicons) via multer.
 *
 * Les fichiers sont stockés sous frontend/public/uploads/logos et servis
 * statiquement à l'URL /public/uploads/logos/<fichier>.
 */
const path = require('path');
const fs = require('fs');
const multer = require('multer');

const LOGO_DIR = path.join(__dirname, '../../frontend/public/uploads/logos');
const LOGO_PUBLIC_PREFIX = '/public/uploads/logos';
const MAX_SIZE = 2 * 1024 * 1024; // 2 Mo
const ALLOWED_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.ico'];
const ALLOWED_MIMES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/svg+xml', 'image/x-icon', 'image/vnd.microsoft.icon'];

function ensureDir() {
  if (!fs.existsSync(LOGO_DIR)) {
    fs.mkdirSync(LOGO_DIR, { recursive: true });
  }
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    try {
      ensureDir();
      cb(null, LOGO_DIR);
    } catch (error) {
      cb(error);
    }
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const base = file.fieldname.replace(/[^a-z0-9_-]/gi, '') || 'image';
    cb(null, `${base}-${Date.now()}-${Math.round(Math.random() * 1e6)}${ext}`);
  }
});

const fileFilter = (req, file, cb) => {
  const ext = path.extname(file.originalname).toLowerCase();
  if (ALLOWED_MIMES.includes(file.mimetype) && ALLOWED_EXTENSIONS.includes(ext)) {
    return cb(null, true);
  }
  cb(new Error('Format d\'image non supporté. Formats acceptés : PNG, JPG, GIF, WEBP, SVG, ICO.'), false);
};

const upload = multer({ storage, fileFilter, limits: { fileSize: MAX_SIZE } });

/** Un seul fichier dans le champ `logo` */
const uploadLogo = upload.single('logo');

/** Logo et/ou favicon (champs `logo` et `favicon`) */
const uploadLogoEtFavicon = upload.fields([
  { name: 'logo', maxCount: 1 },
  { name: 'favicon', maxCount: 1 }
]);

/** Convertit un fichier multer en URL publique */
const publicUrl = (file) => (file ? `${LOGO_PUBLIC_PREFIX}/${file.filename}` : null);

/** Traduit les erreurs multer en réponses 400 lisibles */
function handleUploadError(err, req, res, next) {
  if (!err) return next();
  if (err instanceof multer.MulterError) {
    const message = err.code === 'LIMIT_FILE_SIZE'
      ? 'Fichier trop volumineux (2 Mo maximum)'
      : `Erreur d'upload : ${err.message}`;
    return res.status(400).json({ error: 'Upload invalide', message });
  }
  return res.status(400).json({ error: 'Upload invalide', message: err.message });
}

module.exports = { uploadLogo, uploadLogoEtFavicon, handleUploadError, publicUrl, LOGO_DIR, LOGO_PUBLIC_PREFIX };
