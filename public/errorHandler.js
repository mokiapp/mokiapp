/**
 * Error Handler
 * Provides user-friendly error messages and global error handling
 */

class ErrorHandler {
  constructor() {
    this.errorMessages = {
      // Network errors
      NETWORK_ERROR: 'Internet bilan aloqa yo\'q. Iltimos, internetingizni tekshiring.',
      TIMEOUT_ERROR: 'Server javob bermadi. Iltimos, keyinroq urinib ko\'ring.',
      
      // Authentication errors
      UNAUTHORIZED: 'Tizimga kira olmadingiz. Iltimos, qayta kiring.',
      FORBIDDEN: 'Bu amalni bajarishga ruxsat yo\'q.',
      SESSION_EXPIRED: 'Sessiya tugadi. Iltimos, qayta kiring.',
      
      // Validation errors
      INVALID_INPUT: 'Kiritilgan ma\'lumotlar noto\'g\'ri.',
      REQUIRED_FIELD: 'Bu maydon to\'ldirilishi shart.',
      INVALID_FORMAT: 'Format noto\'g\'ri.',
      
      // Resource errors
      NOT_FOUND: 'Ma\'lumot topilmadi.',
      ALREADY_EXISTS: 'Bu ma\'lumot allaqachon mavjud.',
      
      // Server errors
      SERVER_ERROR: 'Server xatosi yuz berdi. Iltimos, keyinroq urinib ko\'ring.',
      MAINTENANCE: 'Server texnik ishlarda. Iltimos, keyinroq urinib ko\'ring.',
      
      // Payment errors
      PAYMENT_FAILED: 'To\'lov amalga oshmadi.',
      INSUFFICIENT_BALANCE: 'Balans yetarli emas.',
      PAYMENT_CANCELLED: 'To\'lov bekor qilindi.',
      
      // Order errors
      ORDER_FAILED: 'Buyurtma amalga oshmadi.',
      ORDER_NOT_FOUND: 'Buyurtma topilmadi.',
      ORDER_ALREADY_PROCESSED: 'Buyurtma allaqachon qayta ishlangan.',
      
      // User errors
      USER_NOT_FOUND: 'Foydalanuvchi topilmadi.',
      USER_BANNED: 'Sizning hisobingiz bloklangan.',
      
      // Generic errors
      UNKNOWN_ERROR: 'Noma\'lum xatolik yuz berdi. Iltimos, keyinroq urinib ko\'ring.'
    };

    this.initGlobalHandler();
  }

  /**
   * Get user-friendly error message
   * @param {Error|string} error - Error object or message
   * @returns {string} User-friendly message
   */
  getMessage(error) {
    if (typeof error === 'string') {
      return this.errorMessages[error] || error;
    }

    if (error?.response?.data?.message) {
      const serverMessage = error.response.data.message;
      return this.errorMessages[serverMessage] || serverMessage;
    }

    if (error?.message) {
      const message = error.message.toUpperCase();
      return this.errorMessages[message] || error.message;
    }

    return this.errorMessages.UNKNOWN_ERROR;
  }

  /**
   * Get error type for toast notification
   * @param {Error|string} error - Error object or message
   * @returns {string} Error type: 'error', 'warning', 'info'
   */
  getType(error) {
    if (typeof error === 'string') {
      if (error.includes('WARNING') || error.includes('CANCELLED')) {
        return 'warning';
      }
      return 'error';
    }

    const status = error?.response?.status;
    if (status >= 400 && status < 500) {
      return 'warning';
    }
    return 'error';
  }

  /**
   * Handle error with toast notification
   * @param {Error|string} error - Error object or message
   * @param {string} customTitle - Custom title for the toast
   */
  handle(error, customTitle = null) {
    const message = this.getMessage(error);
    const type = this.getType(error);
    const title = customTitle || (type === 'error' ? 'Xatolik' : 'Diqqat');

    // Log error for debugging
    console.error('Error handled:', error);

    // Show toast notification
    if (window.toast) {
      toast[type](title, message);
    }

    // Show error overlay for critical errors
    if (this.isCritical(error)) {
      this.showErrorOverlay(message);
    }
  }

  /**
   * Check if error is critical
   * @param {Error|string} error - Error object or message
   * @returns {boolean}
   */
  isCritical(error) {
    const criticalErrors = [
      'NETWORK_ERROR',
      'SERVER_ERROR',
      'SESSION_EXPIRED',
      'MAINTENANCE'
    ];

    if (typeof error === 'string') {
      return criticalErrors.some(key => error.includes(key));
    }

    const status = error?.response?.status;
    return status >= 500 || criticalErrors.some(key => 
      error?.message?.toUpperCase().includes(key)
    );
  }

  /**
   * Show error overlay
   * @param {string} message - Error message
   */
  showErrorOverlay(message) {
    const overlay = document.getElementById('errorOverlay');
    const messageElement = document.getElementById('errorMessage');
    
    if (overlay && messageElement) {
      messageElement.textContent = message;
      overlay.style.display = 'flex';
    }
  }

  /**
   * Hide error overlay
   */
  hideErrorOverlay() {
    const overlay = document.getElementById('errorOverlay');
    if (overlay) {
      overlay.style.display = 'none';
    }
  }

  /**
   * Initialize global error handler
   */
  initGlobalHandler() {
    // Handle uncaught errors
    window.addEventListener('error', (event) => {
      this.handle(event.error);
    });

    // Handle unhandled promise rejections
    window.addEventListener('unhandledrejection', (event) => {
      this.handle(event.reason);
    });

    // Setup error overlay buttons
    const retryButton = document.getElementById('errorRetryButton');
    const closeButton = document.getElementById('errorCloseButton');

    retryButton?.addEventListener('click', () => {
      this.hideErrorOverlay();
      window.location.reload();
    });

    closeButton?.addEventListener('click', () => {
      this.hideErrorOverlay();
    });
  }

  /**
   * Wrap async function with error handling
   * @param {Function} fn - Async function to wrap
   * @param {string} customTitle - Custom error title
   * @returns {Function} Wrapped function
   */
  withErrorHandling(fn, customTitle = null) {
    return async (...args) => {
      try {
        return await fn(...args);
      } catch (error) {
        this.handle(error, customTitle);
        throw error;
      }
    };
  }
}

// Create global instance
const errorHandler = new ErrorHandler();
if (typeof window !== 'undefined') {
  window.errorHandler = errorHandler;
}

// Export for use in modules
if (typeof module !== 'undefined' && module.exports) {
  module.exports = errorHandler;
}
