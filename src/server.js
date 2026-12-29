import { xssProtection } from './middleware/xss.js';
import express from 'express';
import helmet from 'helmet';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApiRouter } from './api/routes.js';
import { createMagicAuthRouter } from './routes/magic-auth.route.js';
import multer from 'multer';
import fs from 'fs';
import crypto from 'crypto';
import compression from 'compression';
import { logger } from './utils/logger.js';
import rateLimit from 'express-rate-limit';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    const uploadDir = path.join(__dirname, '..', 'public', 'uploads');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: function (req, file, cb) {
    const ext = path.extname(file.originalname);
    const filename = `receipt-${crypto.randomBytes(16).toString('hex')}${ext}`;
    cb(null, filename);
  }
});

const upload = multer({
  storage: storage,
  limits: {
    fileSize: 5 * 1024 * 1024 // 5MB limit
  },
  fileFilter: function (req, file, cb) {
    const allowedTypes = /jpeg|jpg|png|gif|webp/;
    const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
    const mimetype = allowedTypes.test(file.mimetype);
    if (extname && mimetype) {
      return cb(null, true);
    } else {
      cb(new Error('Only image files are allowed'));
    }
  }
});

export function createServer(bot) {
  const app = express();

  // Trust proxy headers for 1 hop (localtunnel, ngrok, nginx)
  app.set('trust proxy', 1);

  // Enable gzip compression for all responses
  app.use(compression({
    filter: (req, res) => {
      if (req.headers['x-no-compression']) {
        return false;
      }
      return compression.filter(req, res);
    },
    threshold: 1024, // Only compress responses larger than 1KB
    level: 6 // Compression level (1-9, 6 is default)
  }));



  app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'", "'unsafe-eval'", "https://telegram.org", "https://cdn.jsdelivr.net"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com", "https://cdn.jsdelivr.net"],
      imgSrc: ["'self'", "data:", "https://*", "http://*"],
      fontSrc: ["'self'", "https://fonts.gstatic.com"],
      connectSrc: ["'self'", "https://*", "wss://*", "http://localhost:*", "ws://localhost:*"],
      manifestSrc: ["'self'"],
      workerSrc: ["'self'"],
    }
  }
}));
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false }));
  
  // Apply XSS protection globally after body parsing
  app.use(xssProtection);

  // Static file serving with cache headers
  const staticOptions = {
    setHeaders: (res, filePath) => {
      // Prevent caching for HTML, JS, CSS to avoid localtunnel/Telegram caching issues
      if (filePath.match(/\.(html|js|css)$/)) {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      } else if (filePath.match(/\.(png|jpg|jpeg|gif|webp|avif|svg)$/)) {
        res.setHeader('Cache-Control', 'public, max-age=2592000'); // 30 days
      }
    }
  };

  // Rate Limiting for API routes
  const apiLimiter = rateLimit({
    windowMs: 60 * 1000, // 1 minute
    max: 100, // Limit each IP to 100 requests per `window` (here, per minute)
    message: { error: 'So\'rovlar soni oshib ketdi. Iltimos, bir daqiqadan keyin urinib ko\'ring.' },
    standardHeaders: true, // Return rate limit info in the `RateLimit-*` headers
    legacyHeaders: false, // Disable the `X-RateLimit-*` headers
  });

  app.use('/api', apiLimiter, createApiRouter(bot, upload));
  app.use(createMagicAuthRouter(bot));
  
  // Redirect duplicate /app/app root paths without breaking /app/app.js
  app.use((req, res, next) => {
    if (req.path === '/app/app' || req.path === '/app/app/') {
      return res.redirect(301, '/app');
    }
    next();
  });

  const distPath = path.join(__dirname, '..', 'dist');
  const publicPath = path.join(__dirname, '..', 'public');
  
  if (fs.existsSync(distPath)) {
    logger.info('Serving static files from dist/ (Vite build)');
    app.use('/app', express.static(distPath, staticOptions));
    app.use(express.static(distPath, staticOptions));
  } else {
    logger.info('Serving static files from public/ (Development mode)');
    app.use('/app', express.static(publicPath, staticOptions));
    app.use(express.static(publicPath, staticOptions));
  }
  
  app.use('/uploads', express.static(path.join(__dirname, '..', 'public', 'uploads'), staticOptions));
  app.use('/img', express.static(path.join(__dirname, '..', 'public', 'img'), staticOptions));

  app.get('/manifest.json', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.type('application/manifest+json');
    res.sendFile(path.join(publicPath, 'manifest.json'));
  });

  app.get('/sw.js', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.type('application/javascript');
    res.sendFile(path.join(publicPath, 'sw.js'));
  });

  app.get('/', (_req, res) => {
    res.redirect('/app');
  });

  app.use((error, _req, res, _next) => {
    logger.error('API error', error);
    res.status(error.status || 400).json({
      error: error.message || 'Request failed'
    });
  });

  return app;
}

