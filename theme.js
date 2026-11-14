/**
 * ====================================================================
 * PEERPASS CAMPUS MARKETPLACE - THEME & 3D PLATE ANIMATIONS MODULE
 * ====================================================================
 * 
 * Campus: Maulana Azad National Institute of Technology (MANIT), Bhopal
 * Parent Platform: Team ZEFICATES
 * 
 * RESPONSIBILITY:
 * 1. Global Dark Mode & Light Mode management with persistent storage.
 * 2. System color-scheme detection (prefers-color-scheme: dark).
 * 3. 3D Tilt Plate Animations physics inspired by Wanted/Campus Board
 *    (smooth perspective, mousemove physics, dynamic glare, graceful touch fallback).
 * 
 * EXPORTS:
 * window.PeerPassTheme = { initTheme, toggleTheme, attachCard3dTiltEffects, isDarkMode }
 * ====================================================================
 */

(function() {
  'use strict';

  // -------------------------------------------------------------
  // 1. THEME STATE & PERSISTENCE
  // -------------------------------------------------------------
  const THEME_STORAGE_KEY = 'peerpass_theme';

  /**
   * Checks if dark mode is currently active.
   * @returns {boolean}
   */
  function isDarkMode() {
    return document.documentElement.classList.contains('dark-mode');
  }

  /**
   * Applies the chosen theme to the DOM.
   * Synchronizes classes on <html> and <body> and updates UI toggle buttons.
   * 
   * @param {string} mode - 'dark' or 'light'
   */
  function applyTheme(mode) {
    const isDark = mode === 'dark';
    const root = document.documentElement;
    const body = document.body;

    if (isDark) {
      root.classList.add('dark-mode', 'mobile-dark');
      if (body) body.classList.add('dark-mode', 'mobile-dark');
    } else {
      root.classList.remove('dark-mode', 'mobile-dark');
      if (body) body.classList.remove('dark-mode', 'mobile-dark');
    }

    try {
      localStorage.setItem(THEME_STORAGE_KEY, mode);
    } catch (e) {
      // Ignore private browsing storage restrictions
    }

    // Update theme toggle icons across desktop and mobile headers
    updateToggleButtons(isDark);
  }

  /**
   * Updates icon/label on any theme toggle buttons on the page.
   * @param {boolean} isDark
   */
  function updateToggleButtons(isDark) {
    document.querySelectorAll('.theme-toggle, #themeToggle, #themeToggleButton, #drawerThemeToggle, #mobileThemeToggle, .mobile-theme-toggle').forEach(btn => {
      const icon = btn.querySelector('.theme-icon') || btn;
      if (icon) {
        icon.innerHTML = isDark
          ? '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"/><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/></svg>'
          : '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
      }
      btn.setAttribute('aria-label', isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode');
      btn.setAttribute('title', isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode');
    });
  }

  /**
   * Toggles between dark and light modes.
   */
  function toggleTheme() {
    const nextMode = isDarkMode() ? 'light' : 'dark';
    applyTheme(nextMode);
  }

  /**
   * Initializes theme on page boot.
   * Reads from localStorage or defaults to dark mode (MANIT Midnight theme).
   */
  function initTheme() {
    let saved = null;
    try {
      saved = localStorage.getItem(THEME_STORAGE_KEY);
    } catch (e) {}

    if (saved === 'dark' || saved === 'light') {
      applyTheme(saved);
    } else {
      // Default to dark mode for modern campus aesthetics
      applyTheme('dark');
    }

    // Bind click events on all theme toggles
    document.querySelectorAll('.theme-toggle, #themeToggle, #themeToggleButton, #drawerThemeToggle, #mobileThemeToggle, .mobile-theme-toggle').forEach(btn => {
      btn.addEventListener('click', e => {
        e.preventDefault();
        toggleTheme();
      });
    });

    // Watch OS system preference changes
    if (window.matchMedia) {
      window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', e => {
        try {
          if (!localStorage.getItem(THEME_STORAGE_KEY)) {
            applyTheme(e.matches ? 'dark' : 'light');
          }
        } catch (err) {}
      });
    }

    // Initial 3D plate animations setup
    attachCard3dTiltEffects();
  }

  // -------------------------------------------------------------
  // 2. 3D PLATE & CARD TILT ANIMATIONS (plate-animations skill)
  // -------------------------------------------------------------
  /**
   * Attaches interactive 3D physics tilt and dynamic lighting sheen
   * to listing cards, hero preview plates, and action cards.
   * 
   * Physics parameters:
   * - Max tilt angle: 9 degrees
   * - Perspective: 1000px
   * - Micro-spring damping: 0.12s cubic-bezier(0.25, 1, 0.5, 1) eliminates mouse twitching
   * - Smooth transition on mouse leave: 0.4s cubic-bezier(0.16, 1, 0.3, 1)
   * - Compositor-only transforms: 60/120fps hardware acceleration with zero paint lag
   */
  function attachCard3dTiltEffects() {
    // Respect user motion preferences
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }

    // Touch devices use standard tactile CSS hover instead of pointer tilt
    if (window.matchMedia && !window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
      return;
    }

    // Target only hero preview cards, interactive plates, or elements with explicit data-tilt-interactive
    // Standard marketplace grid cards use CSS GPU transforms for 120fps stutter-free rendering
    const cards = document.querySelectorAll('.hero-preview-card, .plate-anim, [data-tilt-interactive="true"]');
    cards.forEach(card => {
      // Avoid binding multiple times
      if (card.dataset.tiltBound === 'true') return;
      card.dataset.tiltBound = 'true';

      // Ensure proper 3D transform context
      card.style.transformStyle = 'preserve-3d';

      let cachedRect = null;
      let rafId = null;

      card.addEventListener('mouseenter', () => {
        cachedRect = card.getBoundingClientRect();
        card.style.willChange = 'transform';
        // Spring damping micro-transition eliminates jitter and makes motion feel organic
        card.style.transition = 'transform 0.12s cubic-bezier(0.25, 1, 0.5, 1)';
      });

      card.addEventListener('mousemove', e => {
        if (!cachedRect || cachedRect.width === 0 || cachedRect.height === 0) {
          cachedRect = card.getBoundingClientRect();
        }
        if (rafId) return; // Throttled to display refresh rate (60fps/120fps)

        const clientX = e.clientX;
        const clientY = e.clientY;

        rafId = requestAnimationFrame(() => {
          rafId = null;
          if (!cachedRect) return;

          // Calculate cursor position from center (-0.5 to +0.5)
          const xVal = (clientX - cachedRect.left) / cachedRect.width - 0.5;
          const yVal = (clientY - cachedRect.top) / cachedRect.height - 0.5;

          // Calculate tilt angles (reversed Y for natural tilt towards cursor)
          const rotX = (-yVal * 9).toFixed(2);
          const rotY = (xVal * 9).toFixed(2);

          // Only mutate transform: 100% GPU compositor thread, zero paint/layout reflow
          card.style.transform = `perspective(1000px) rotateX(${rotX}deg) rotateY(${rotY}deg) scale3d(1.02, 1.02, 1.02)`;
        });
      });

      card.addEventListener('mouseleave', () => {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
        cachedRect = null;
        card.style.willChange = 'auto';
        card.style.transition = 'transform 0.4s cubic-bezier(0.16, 1, 0.3, 1)';
        card.style.transform = 'perspective(1000px) rotateX(0deg) rotateY(0deg) scale3d(1, 1, 1)';
      });
    });
  }

  // -------------------------------------------------------------
  // 3. ULTRA-FAST PROGRESS & TRANSITION LOADER
  // -------------------------------------------------------------
  window.PeerPassProgress = {
    start() {
      const el = document.getElementById('topProgressBar');
      if (el) {
        el.classList.add('is-active');
        el.style.width = '35%';
      }
    },
    set(pct) {
      const el = document.getElementById('topProgressBar');
      if (el) el.style.width = pct + '%';
    },
    done() {
      const el = document.getElementById('topProgressBar');
      if (el) {
        el.style.width = '100%';
        setTimeout(() => {
          el.classList.remove('is-active');
          setTimeout(() => { el.style.width = '0%'; }, 250);
        }, 220);
      }
    }
  };

  // -------------------------------------------------------------
  // 4. EXPORT TO GLOBAL WINDOW OBJECT
  // -------------------------------------------------------------
  window.PeerPassTheme = {
    initTheme,
    toggleTheme,
    isDarkMode,
    applyTheme,
    attachCard3dTiltEffects
  };

  // Run immediately so dark mode applies before layout rendering (no flash of white)
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initTheme);
  } else {
    initTheme();
  }

})();
