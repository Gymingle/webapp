/* =============================================
   GYMINGLE — theme.js
   Global Light/Dark Theme Management System
   ============================================= */

'use strict';

// ── Theme Configuration ────────────────────────
const ThemeConfig = {
  STORAGE_KEY: 'gymingle_theme',
  THEME_LIGHT: 'light',
  THEME_DARK: 'dark',
  DEFAULT_THEME: 'light',
  TRANSITION_DURATION: 300, // ms
};

// ── Theme Manager ──────────────────────────────
class ThemeManager {
  constructor() {
    this.currentTheme = null;
    this.initialized = false;
    this.themeToggle = null;
    this.systemPreference = null;
    this.transitionTimer = null;
  }

  /**
   * Initialize the theme manager
   * Should be called on page load (early in the DOM ready)
   */
  init() {
    if (this.initialized) return;

    // Get system preference
    this.systemPreference = this.getSystemPreference();

    // Load saved theme or default
    const savedTheme = this.getSavedTheme();
    const themeToApply = savedTheme || this.systemPreference || ThemeConfig.DEFAULT_THEME;

    // Apply theme immediately (no transition on load)
    this.applyTheme(themeToApply, false);

    // Listen for theme toggle events
    this.setupThemeToggleListeners();

    // Listen for system preference changes
    this.setupSystemPreferenceListener();

    this.initialized = true;
  }

  /**
   * Get saved theme from localStorage
   */
  getSavedTheme() {
    try {
      const saved = localStorage.getItem(ThemeConfig.STORAGE_KEY);
      if (saved === ThemeConfig.THEME_LIGHT || saved === ThemeConfig.THEME_DARK) {
        return saved;
      }
      return null;
    } catch (error) {
      console.warn('Failed to read theme from localStorage:', error);
      return null;
    }
  }

  /**
   * Save theme to localStorage
   */
  saveTheme(theme) {
    try {
      localStorage.setItem(ThemeConfig.STORAGE_KEY, theme);
    } catch (error) {
      console.warn('Failed to save theme to localStorage:', error);
    }
  }

  /**
   * Get system preference for color scheme
   */
  getSystemPreference() {
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      return ThemeConfig.THEME_DARK;
    }
    return ThemeConfig.THEME_LIGHT;
  }

  /**
   * Apply theme to the page
   * @param {string} theme - 'light' or 'dark'
   * @param {boolean} animate - Whether to animate the transition
   */
  applyTheme(theme, animate = true) {
    if (theme !== ThemeConfig.THEME_LIGHT && theme !== ThemeConfig.THEME_DARK) {
      console.warn('Invalid theme:', theme);
      return;
    }

    if (this.currentTheme === theme && this.initialized) return;

    this.currentTheme = theme;

    // Apply theme class to document root
    const html = document.documentElement;
    
    if (animate) {
      // Animate the transition
      this.animateThemeChange(html, theme);
    } else {
      // Apply without animation
      this.applyThemeClass(html, theme);
    }

    // Save preference
    this.saveTheme(theme);

    // Update theme toggle UI if it exists
    this.updateThemeToggleUI(theme);

    // Dispatch custom event for other components
    this.dispatchThemeChangeEvent(theme);
  }

  /**
   * Apply theme class with animation
   */
  animateThemeChange(html, theme) {
    // Add transition class for smooth change
    html.classList.add('theme-transitioning');

    // Apply the theme class
    this.applyThemeClass(html, theme);

    // Remove transition class after animation completes
    clearTimeout(this.transitionTimer);
    this.transitionTimer = setTimeout(() => {
      html.classList.remove('theme-transitioning');
    }, ThemeConfig.TRANSITION_DURATION);
  }

  /**
   * Apply theme class to HTML element
   */
  applyThemeClass(html, theme) {
    html.classList.remove(ThemeConfig.THEME_LIGHT, ThemeConfig.THEME_DARK);
    html.classList.add(theme);
    
    // Update meta theme-color if available
    this.updateMetaThemeColor(theme);
  }

  /**
   * Update meta theme-color tag for mobile browsers
   */
  updateMetaThemeColor(theme) {
    const metaThemeColor = document.querySelector('meta[name="theme-color"]');
    if (metaThemeColor) {
      const color = theme === ThemeConfig.THEME_DARK ? '#1a1a2e' : '#f8f9fa';
      metaThemeColor.content = color;
    }
  }

  /**
   * Toggle between light and dark themes
   */
  toggleTheme() {
    const newTheme = this.currentTheme === ThemeConfig.THEME_LIGHT 
      ? ThemeConfig.THEME_DARK 
      : ThemeConfig.THEME_LIGHT;
    this.applyTheme(newTheme, true);
  }

  /**
   * Setup theme toggle button listeners
   */
  setupThemeToggleListeners() {
    // Find all theme toggle buttons on the page
    const toggleButtons = document.querySelectorAll('.theme-toggle, [data-theme-toggle]');
    
    toggleButtons.forEach((button) => {
      // Remove any existing listener to prevent duplicates
      button.removeEventListener('click', this.handleToggleClick);
      button.addEventListener('click', this.handleToggleClick.bind(this));
    });

    // Store reference for future updates
    this.themeToggle = toggleButtons;
  }

  /**
   * Handle toggle button click
   */
  handleToggleClick(e) {
    e.preventDefault();
    this.toggleTheme();
  }

  /**
   * Update theme toggle UI to reflect current theme
   */
  updateThemeToggleUI(theme) {
    const toggleButtons = document.querySelectorAll('.theme-toggle, [data-theme-toggle]');
    const isDark = theme === ThemeConfig.THEME_DARK;

    toggleButtons.forEach((button) => {
      // Update button state
      button.setAttribute('aria-pressed', isDark);
      button.setAttribute('aria-label', isDark ? 'Switch to light mode' : 'Switch to dark mode');
      
      // Update icon if using icon-based toggle
      const icon = button.querySelector('.theme-icon');
      if (icon) {
        // You can update icon here if needed
      }
    });
  }

  /**
   * Setup listener for system preference changes
   */
  setupSystemPreferenceListener() {
    if (window.matchMedia) {
      const darkModeMedia = window.matchMedia('(prefers-color-scheme: dark)');
      
      // Use the modern 'change' event if available, fallback to 'addListener'
      try {
        darkModeMedia.addEventListener('change', this.handleSystemPreferenceChange.bind(this));
      } catch (error) {
        // Fallback for older browsers
        darkModeMedia.addListener(this.handleSystemPreferenceChange.bind(this));
      }
    }
  }

  /**
   * Handle system preference changes
   * Only apply if user hasn't manually set a preference
   */
  handleSystemPreferenceChange(event) {
    // Only auto-switch if user hasn't manually set a theme
    const hasUserPreference = localStorage.getItem(ThemeConfig.STORAGE_KEY) !== null;
    if (!hasUserPreference) {
      const newTheme = event.matches ? ThemeConfig.THEME_DARK : ThemeConfig.THEME_LIGHT;
      this.applyTheme(newTheme, true);
    }
  }

  /**
   * Dispatch custom event when theme changes
   */
  dispatchThemeChangeEvent(theme) {
    const event = new CustomEvent('themeChanged', {
      detail: { theme: theme }
    });
    document.dispatchEvent(event);
  }

  /**
   * Get current theme
   */
  getCurrentTheme() {
    return this.currentTheme || ThemeConfig.DEFAULT_THEME;
  }

  /**
   * Check if dark mode is active
   */
  isDarkMode() {
    return this.currentTheme === ThemeConfig.THEME_DARK;
  }

  /**
   * Clean up and remove event listeners
   * Useful for SPA navigation
   */
  destroy() {
    const toggleButtons = document.querySelectorAll('.theme-toggle, [data-theme-toggle]');
    toggleButtons.forEach((button) => {
      button.removeEventListener('click', this.handleToggleClick);
    });
    
    if (this.transitionTimer) {
      clearTimeout(this.transitionTimer);
    }
    
    this.initialized = false;
  }
}

// ── Initialize Theme Manager ──────────────────
// Create a single instance
const themeManager = new ThemeManager();

// ── Auto-initialize when DOM is ready ─────────
// This ensures theme is applied before any rendering
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    themeManager.init();
  });
} else {
  // DOM is already loaded, init immediately
  themeManager.init();
}

// ── Prevent theme flicker ─────────────────────
// Add a small CSS class to hide content during initial load
// This class should be removed after theme is applied
document.addEventListener('DOMContentLoaded', () => {
  // Remove the 'loading-theme' class after theme is applied
  const html = document.documentElement;
  if (html.classList.contains('loading-theme')) {
    html.classList.remove('loading-theme');
  }
});

// ── Export for use in other modules ────────────
// If using ES modules, uncomment the export
// export { themeManager, ThemeConfig };