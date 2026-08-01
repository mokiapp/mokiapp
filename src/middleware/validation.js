/**
 * Input validation middleware
 * Provides validation functions for common input types
 */

/**
 * Validate Telegram ID
 * @param {string|number} telegramId - Telegram ID to validate
 * @returns {boolean} Valid or not
 */
export function isValidTelegramId(telegramId) {
  const id = String(telegramId);
  return /^\d{5,20}$/.test(id) && parseInt(id) > 0;
}

/**
 * Validate username
 * @param {string} username - Username to validate
 * @returns {boolean} Valid or not
 */
export function isValidUsername(username) {
  return /^[a-zA-Z0-9_]{5,32}$/.test(username);
}

/**
 * Validate email
 * @param {string} email - Email to validate
 * @returns {boolean} Valid or not
 */
export function isValidEmail(email) {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

/**
 * Validate phone number
 * @param {string} phone - Phone number to validate
 * @returns {boolean} Valid or not
 */
export function isValidPhone(phone) {
  const phoneRegex = /^\+?[1-9]\d{1,14}$/;
  return phoneRegex.test(phone);
}

/**
 * Validate amount (positive number)
 * @param {number|string} amount - Amount to validate
 * @returns {boolean} Valid or not
 */
export function isValidAmount(amount) {
  const num = Number(amount);
  return !isNaN(num) && num > 0 && num <= 1000000; // Max 1 million
}

/**
 * Validate URL
 * @param {string} url - URL to validate
 * @returns {boolean} Valid or not
 */
export function isValidUrl(url) {
  try {
    new URL(url);
    return true;
  } catch {
    return false;
  }
}

/**
 * Sanitize string input (basic XSS prevention)
 * @param {string} str - String to sanitize
 * @returns {string} Sanitized string
 */
export function sanitizeString(str) {
  if (typeof str !== 'string') return str;
  return str
    .replace(/[<>]/g, '') // Remove < and >
    .replace(/javascript:/gi, '') // Remove javascript: protocol
    .replace(/on\w+=/gi, ''); // Remove event handlers like onclick=
}

/**
 * Validate and sanitize object
 * @param {Object} obj - Object to validate
 * @param {Object} schema - Validation schema
 * @returns {Object} Validated and sanitized object
 */
export function validateObject(obj, schema) {
  const result = {};
  const errors = [];

  for (const [key, rules] of Object.entries(schema)) {
    const value = obj[key];

    // Check required
    if (rules.required && (value === undefined || value === null || value === '')) {
      errors.push(`${key} is required`);
      continue;
    }

    // Skip validation if not required and value is empty
    if (!rules.required && (value === undefined || value === null || value === '')) {
      continue;
    }

    // Type validation
    if (rules.type) {
      if (rules.type === 'string' && typeof value !== 'string') {
        errors.push(`${key} must be a string`);
        continue;
      }
      if (rules.type === 'number' && typeof value !== 'number') {
        errors.push(`${key} must be a number`);
        continue;
      }
      if (rules.type === 'boolean' && typeof value !== 'boolean') {
        errors.push(`${key} must be a boolean`);
        continue;
      }
    }

    // Min/Max validation
    if (rules.min !== undefined && value < rules.min) {
      errors.push(`${key} must be at least ${rules.min}`);
    }
    if (rules.max !== undefined && value > rules.max) {
      errors.push(`${key} must be at most ${rules.max}`);
    }

    // Length validation
    if (rules.minLength !== undefined && String(value).length < rules.minLength) {
      errors.push(`${key} must be at least ${rules.minLength} characters`);
    }
    if (rules.maxLength !== undefined && String(value).length > rules.maxLength) {
      errors.push(`${key} must be at most ${rules.maxLength} characters`);
    }

    // Pattern validation
    if (rules.pattern && !rules.pattern.test(value)) {
      errors.push(`${key} format is invalid`);
    }

    // Custom validation
    if (rules.validate && !rules.validate(value)) {
      errors.push(`${key} is invalid`);
    }

    // Sanitize string values
    if (typeof value === 'string') {
      result[key] = sanitizeString(value);
    } else {
      result[key] = value;
    }
  }

  if (errors.length > 0) {
    const error = new Error('Validation failed');
    error.errors = errors;
    throw error;
  }

  return result;
}

/**
 * Validation middleware factory
 * @param {Object} schema - Validation schema
 * @returns {Function} Express middleware
 */
export function validateBody(schema) {
  return (req, res, next) => {
    try {
      req.body = validateObject(req.body, schema);
      next();
    } catch (error) {
      if (error.errors) {
        return res.status(400).json({
          error: 'Validation failed',
          details: error.errors
        });
      }
      next(error);
    }
  };
}

/**
 * Validation middleware for query parameters
 * @param {Object} schema - Validation schema
 * @returns {Function} Express middleware
 */
export function validateQuery(schema) {
  return (req, res, next) => {
    try {
      req.query = validateObject(req.query, schema);
      next();
    } catch (error) {
      if (error.errors) {
        return res.status(400).json({
          error: 'Validation failed',
          details: error.errors
        });
      }
      next(error);
    }
  };
}

/**
 * Validation middleware for route parameters
 * @param {Object} schema - Validation schema
 * @returns {Function} Express middleware
 */
export function validateParams(schema) {
  return (req, res, next) => {
    try {
      req.params = validateObject(req.params, schema);
      next();
    } catch (error) {
      if (error.errors) {
        return res.status(400).json({
          error: 'Validation failed',
          details: error.errors
        });
      }
      next(error);
    }
  };
}

// Common validation schemas
export const commonSchemas = {
  userId: {
    id: {
      type: 'number',
      required: true,
      min: 1
    }
  },
  orderId: {
    id: {
      type: 'number',
      required: true,
      min: 1
    }
  },
  productId: {
    id: {
      type: 'number',
      required: true,
      min: 1
    }
  },
  pagination: {
    limit: {
      type: 'number',
      required: false,
      min: 1,
      max: 100,
      default: 20
    },
    offset: {
      type: 'number',
      required: false,
      min: 0,
      default: 0
    }
  },
  dateRange: {
    startDate: {
      type: 'string',
      required: false,
      pattern: /^\d{4}-\d{2}-\d{2}$/
    },
    endDate: {
      type: 'string',
      required: false,
      pattern: /^\d{4}-\d{2}-\d{2}$/
    }
  }
};
