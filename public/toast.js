/**
 * Toast Notification System
 * Provides user-friendly notifications for success, error, warning, and info messages
 */

class Toast {
  constructor() {
    this.container = document.getElementById('toastContainer');
    if (!this.container) {
      this.container = document.createElement('div');
      this.container.id = 'toastContainer';
      this.container.className = 'toast-container';
      document.body.appendChild(this.container);
    }
  }

  /**
   * Show a toast notification
   * @param {string} type - 'success', 'error', 'warning', 'info'
   * @param {string} title - Title of the toast
   * @param {string} message - Message content
   * @param {number} duration - Auto-dismiss duration in ms (0 for no auto-dismiss)
   * @returns {HTMLElement} The toast element
   */
  show(type, title, message, duration = 5000) {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    
    const icons = {
      success: '✓',
      error: '✕',
      warning: '⚠',
      info: 'ℹ'
    };

    toast.innerHTML = `
      <div class="toast-icon">${icons[type] || icons.info}</div>
      <div class="toast-content">
        <div class="toast-title">${title}</div>
        <div class="toast-message">${message}</div>
      </div>
      <button class="toast-close" aria-label="Close">×</button>
    `;

    // Close button handler
    const closeBtn = toast.querySelector('.toast-close');
    closeBtn.addEventListener('click', () => this.dismiss(toast));

    // Add to container
    this.container.appendChild(toast);

    // Auto-dismiss
    if (duration > 0) {
      setTimeout(() => this.dismiss(toast), duration);
    }

    return toast;
  }

  /**
   * Dismiss a toast notification
   * @param {HTMLElement} toast - The toast element to dismiss
   */
  dismiss(toast) {
    if (!toast || !toast.parentNode) return;
    
    toast.classList.add('removing');
    toast.addEventListener('animationend', () => {
      if (toast.parentNode) {
        toast.parentNode.removeChild(toast);
      }
    });
  }

  /**
   * Show success toast
   */
  success(title, message, duration) {
    return this.show('success', title, message, duration);
  }

  /**
   * Show error toast
   */
  error(title, message, duration) {
    return this.show('error', title, message, duration);
  }

  /**
   * Show warning toast
   */
  warning(title, message, duration) {
    return this.show('warning', title, message, duration);
  }

  /**
   * Show info toast
   */
  info(title, message, duration) {
    return this.show('info', title, message, duration);
  }

  /**
   * Clear all toasts
   */
  clear() {
    const toasts = this.container.querySelectorAll('.toast');
    toasts.forEach(toast => this.dismiss(toast));
  }
}

// Create global instance
const toast = new Toast();

// Create showToast wrapper for backward compatibility
function showToast(message, type = 'info') {
  const titles = {
    success: 'Muvaffaqiyatli',
    error: 'Xatolik',
    warning: 'Ogohlantirish',
    info: 'Ma\'lumot'
  };
  
  return toast.show(type, titles[type] || titles.info, message, 5000);
}

// Export for ES modules
export { toast, showToast };

if (typeof window !== 'undefined') {
  window.toast = toast;
  window.showToast = showToast;
}

// Export for CommonJS
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { toast, showToast };
}
