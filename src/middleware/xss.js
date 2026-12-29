/**
 * XSS (Cross-Site Scripting) protection middleware
 * Provides sanitization and protection against XSS attacks
 */

/**
 * Escape HTML special characters
 * @param {string} str - String to escape
 * @returns {string} Escaped string
 */
export function escapeHtml(str) {
  if (typeof str !== 'string') return str;
  
  const map = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;'
  };
  
  return str.replace(/[&<>"']/g, (char) => map[char]);
}

/**
 * Escape JavaScript special characters
 * @param {string} str - String to escape
 * @returns {string} Escaped string
 */
export function escapeJs(str) {
  if (typeof str !== 'string') return str;
  
  const map = {
    '\\': '\\\\',
    "'": "\\'",
    '"': '\\"',
    '\n': '\\n',
    '\r': '\\r',
    '\t': '\\t',
    '\b': '\\b',
    '\f': '\\f'
  };
  
  return str.replace(/[\\'"'\n\r\t\b\f]/g, (char) => map[char]);
}

/**
 * Sanitize HTML content (basic)
 * @param {string} html - HTML to sanitize
 * @returns {string} Sanitized HTML
 */
export function sanitizeHtml(html) {
  if (typeof html !== 'string') return html;
  
  // Remove script tags and their content
  let sanitized = html.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');
  
  // Remove on* event handlers
  sanitized = sanitized.replace(/\s*on\w+\s*=\s*["'][^"']*["']/gi, '');
  sanitized = sanitized.replace(/\s*on\w+\s*=\s*[^"'\s>]+/gi, '');
  
  // Remove javascript: protocol
  sanitized = sanitized.replace(/javascript:/gi, '');
  
  // Remove data: URLs (can be used for XSS)
  sanitized = sanitized.replace(/data:[^;]*;base64/gi, '');
  
  return sanitized;
}

/**
 * Sanitize URL to prevent javascript: and other dangerous protocols
 * @param {string} url - URL to sanitize
 * @returns {string} Sanitized URL
 */
export function sanitizeUrl(url) {
  if (typeof url !== 'string') return url;
  
  // Remove javascript: protocol
  url = url.replace(/^javascript:/gi, '');
  
  // Remove data: URLs
  url = url.replace(/^data:/gi, '');
  
  // Remove vbscript: protocol
  url = url.replace(/^vbscript:/gi, '');
  
  // Remove file: protocol
  url = url.replace(/^file:/gi, '');
  
  return url;
}

/**
 * Deep sanitize an object (recursively sanitize all string values)
 * @param {any} obj - Object to sanitize
 * @returns {any} Sanitized object
 */
export function deepSanitize(obj) {
  if (typeof obj === 'string') {
    return escapeHtml(obj);
  }
  
  if (Array.isArray(obj)) {
    return obj.map(deepSanitize);
  }
  
  if (obj && typeof obj === 'object') {
    const sanitized = {};
    for (const [key, value] of Object.entries(obj)) {
      sanitized[key] = deepSanitize(value);
    }
    return sanitized;
  }
  
  return obj;
}

/**
 * XSS protection middleware for request body
 * Automatically sanitizes all string values in request body
 */
export const xssProtection = (req, res, next) => {
  // Telegram update JSON must stay intact. Escaping it breaks commands and names.
  if (req.path === '/telegram/webhook') return next();

  if (req.body) {
    req.body = deepSanitize(req.body);
  }
  if (req.query) {
    req.query = deepSanitize(req.query);
  }
  if (req.params) {
    req.params = deepSanitize(req.params);
  }
  next();
};

/**
 * Content Security Policy middleware
 * Sets CSP headers to prevent XSS
 */
export const contentSecurityPolicy = (req, res, next) => {
  // CSP policy - adjust based on your needs
  const csp = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://telegram.org https://cdn.jsdelivr.net",
    "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net",
    "img-src 'self' data: https: http:",
    "font-src 'self' data:",
    "connect-src 'self' https://api.telegram.org",
    "frame-src 'self' https://telegram.org",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self' https://telegram.org"
  ].join('; ');
  
  res.setHeader('Content-Security-Policy', csp);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  
  next();
};

/**
 * Sanitize user input middleware (selective)
 * Only sanitizes specific fields that are known to be user-generated
 * @param {Array<string>} fields - Fields to sanitize
 */
export const sanitizeFields = (fields) => {
  return (req, res, next) => {
    if (req.body) {
      for (const field of fields) {
        if (req.body[field] && typeof req.body[field] === 'string') {
          req.body[field] = escapeHtml(req.body[field]);
        }
      }
    }
    next();
  };
};

/**
 * Validate and sanitize HTML content
 * For fields that allow HTML (like descriptions, etc.)
 * @param {Array<string>} fields - Fields that allow HTML
 */
export const sanitizeHtmlFields = (fields) => {
  return (req, res, next) => {
    if (req.body) {
      for (const field of fields) {
        if (req.body[field] && typeof req.body[field] === 'string') {
          req.body[field] = sanitizeHtml(req.body[field]);
        }
      }
    }
    next();
  };
};
