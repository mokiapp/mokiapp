/**
 * Loading State Manager
 * Provides utilities for managing loading states across the application
 */

class LoadingManager {
  constructor() {
    this.overlay = document.getElementById('loadingOverlay');
    this.textElement = document.getElementById('loadingText');
    this.activeLoaders = new Map();
  }

  /**
   * Show loading overlay
   * @param {string} text - Loading text to display
   */
  show(text = 'Yuklanmoqda...') {
    if (this.textElement) {
      this.textElement.textContent = text;
    }
    if (this.overlay) {
      this.overlay.classList.remove('hidden');
    }
  }

  /**
   * Hide loading overlay
   */
  hide() {
    if (this.overlay) {
      this.overlay.classList.add('hidden');
    }
  }

  /**
   * Set loading state for a button
   * @param {HTMLElement} button - The button element
   * @param {boolean} isLoading - Whether the button should be in loading state
   * @param {string} originalText - Original button text to restore
   */
  setButtonLoading(button, isLoading, originalText = null) {
    if (!button) return;

    if (isLoading) {
      if (originalText && !button.dataset.originalText) {
        button.dataset.originalText = originalText;
      }
      button.classList.add('loading');
      button.disabled = true;
    } else {
      button.classList.remove('loading');
      button.disabled = false;
    }
  }

  /**
   * Create a skeleton element
   * @param {string} type - 'text', 'avatar', 'card', 'button'
   * @param {string} size - 'small', 'large' (for text)
   * @returns {HTMLElement} Skeleton element
   */
  createSkeleton(type = 'text', size = null) {
    const skeleton = document.createElement('div');
    skeleton.className = `skeleton skeleton-${type}`;
    
    if (size && type === 'text') {
      skeleton.classList.add(size);
    }

    return skeleton;
  }

  /**
   * Replace content with skeleton
   * @param {HTMLElement} container - Container to replace
   * @param {number} count - Number of skeleton items
   * @param {string} type - Type of skeleton
   */
  showSkeleton(container, count = 3, type = 'text') {
    if (!container) return;

    // Store original content
    if (!container.dataset.originalContent) {
      container.dataset.originalContent = container.innerHTML;
    }

    container.innerHTML = '';
    for (let i = 0; i < count; i++) {
      container.appendChild(this.createSkeleton(type));
    }
  }

  /**
   * Restore original content from skeleton
   * @param {HTMLElement} container - Container to restore
   */
  hideSkeleton(container) {
    if (!container || !container.dataset.originalContent) return;

    container.innerHTML = container.dataset.originalContent;
    delete container.dataset.originalContent;
  }

  /**
   * Wrap an async function with loading state
   * @param {Function} fn - Async function to wrap
   * @param {HTMLElement} button - Optional button to set loading state
   * @param {string} loadingText - Optional loading text
   * @returns {Function} Wrapped function
   */
  withLoading(fn, button = null, loadingText = null) {
    return async (...args) => {
      try {
        if (button) {
          this.setButtonLoading(button, true, button.textContent);
        }
        if (loadingText) {
          this.show(loadingText);
        }
        
        const result = await fn(...args);
        
        return result;
      } finally {
        if (button) {
          this.setButtonLoading(button, false);
        }
        this.hide();
      }
    };
  }
}

// Create global instance
const loading = new LoadingManager();

// Export for use in modules
if (typeof module !== 'undefined' && module.exports) {
  module.exports = loading;
}
