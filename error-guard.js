// ============================================================
// PEERPASS ERROR GUARD & NETWORK RESILIENCE ENGINE
// ============================================================
// Provides global error boundary, network health monitoring,
// auto-reconnect logic, and native Capacitor Android bridging.
// ============================================================

(function () {
  'use strict';

  // 1. GLOBAL UNCAUGHT ERROR & REJECTION BOUNDARY
  // -------------------------------------------------------------
  const MAX_LOGGED_ERRORS = 20;
  window.__peerpass_error_log = window.__peerpass_error_log || [];

  function recordError(type, message, source, lineno, colno, errorObj) {
    const errorRecord = {
      type,
      message: String(message || 'Unknown error'),
      source: source || 'app',
      lineno: lineno || 0,
      colno: colno || 0,
      timestamp: new Date().toISOString(),
      stack: errorObj?.stack || ''
    };

    window.__peerpass_error_log.push(errorRecord);
    if (window.__peerpass_error_log.length > MAX_LOGGED_ERRORS) {
      window.__peerpass_error_log.shift();
    }

    // Suppress intrusive browser alert/crash; handle gracefully
    console.warn(`[PeerPass Guard] Handled ${type}:`, message);

    // If socket / Supabase connection dropped, trigger recovery
    if (
      String(message).includes('WebSocket') ||
      String(message).includes('realtime') ||
      String(message).includes('Failed to fetch') ||
      String(message).includes('NetworkError')
    ) {
      triggerNetworkRecovery();
    }
  }

  window.onerror = function (message, source, lineno, colno, error) {
    recordError('uncaught_error', message, source, lineno, colno, error);
    // Return true to prevent default browser error reporting
    return true;
  };

  window.addEventListener('unhandledrejection', function (event) {
    const reason = event.reason;
    const msg = (reason && reason.message) ? reason.message : String(reason);
    recordError('unhandled_rejection', msg, 'promise', 0, 0, reason instanceof Error ? reason : null);
    // Prevent unhandled rejection console red screen
    event.preventDefault();
  });

  // 2. NETWORK HEALTH MONITOR & AUTO-RECONNECTION
  // -------------------------------------------------------------
  let isOnline = navigator.onLine !== false;
  let reconnectTimer = null;
  let offlineToastActive = false;

  function updateNetworkStatus(online) {
    isOnline = online;
    document.documentElement.classList.toggle('is-offline', !online);

    if (!online) {
      offlineToastActive = true;
      if (typeof window.toast === 'function') {
        window.toast('Offline Mode — Viewing cached campus gear', 'info');
      }
    } else {
      if (offlineToastActive) {
        offlineToastActive = false;
        if (typeof window.toast === 'function') {
          window.toast('Back online! Syncing latest updates...', 'success');
        }
      }
      triggerNetworkRecovery();
    }
  }

  window.addEventListener('online', () => updateNetworkStatus(true));
  window.addEventListener('offline', () => updateNetworkStatus(false));

  function triggerNetworkRecovery() {
    clearTimeout(reconnectTimer);
    reconnectTimer = setTimeout(() => {
      // 1. Dispatch global recovery event
      window.dispatchEvent(new CustomEvent('peerpass:network-recovery', {
        detail: { timestamp: Date.now() }
      }));

      // 2. Refresh active chat if open
      if (window.PeerPassChat && typeof window.PeerPassChat.syncConversationsFromSupabase === 'function') {
        try { window.PeerPassChat.syncConversationsFromSupabase(); } catch (e) {}
      }

      // 3. Reconnect realtime channels if Supabase client is active
      const sb = window.getSupabaseClient ? window.getSupabaseClient() : null;
      if (sb && typeof sb.getChannels === 'function') {
        try {
          const channels = sb.getChannels();
          channels.forEach(ch => {
            if (ch && typeof ch.subscribe === 'function' && ch.state !== 'joined') {
              ch.subscribe();
            }
          });
        } catch (e) {}
      }
    }, 1200);
  }

  // 3. CAPACITOR NATIVE BRIDGE & HARDWARE INTEGRATION
  // -------------------------------------------------------------
  function initCapacitorBridge() {
    const isCapacitor = Boolean(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
    if (isCapacitor) {
      document.documentElement.classList.add('is-capacitor-app');
      document.body.classList.add('is-native-android');

      // Native Status Bar & Navigation Bar Styling
      if (window.Capacitor.Plugins && window.Capacitor.Plugins.StatusBar) {
        try {
          window.Capacitor.Plugins.StatusBar.setBackgroundColor({ color: '#08090B' });
          window.Capacitor.Plugins.StatusBar.setStyle({ style: 'DARK' });
        } catch (e) {}
      }

      // Hide Native Splash Screen smoothly once DOM is ready
      if (window.Capacitor.Plugins && window.Capacitor.Plugins.SplashScreen) {
        setTimeout(() => {
          try {
            window.Capacitor.Plugins.SplashScreen.hide({ fadeOutDuration: 300 });
          } catch (e) {}
        }, 400);
      }

      // Native Hardware Back Button Handler
      if (window.Capacitor.Plugins && window.Capacitor.Plugins.App) {
        let lastBackPressTime = 0;
        window.Capacitor.Plugins.App.addListener('backButton', () => {
          // 1. If a modal dialog is open, close it
          const dialog = document.getElementById('appDialog');
          if (dialog && dialog.open) {
            dialog.close();
            return;
          }

          // 2. If inside mobile chat thread, go back to conversation list
          const chatContainer = document.getElementById('peerpassChatContainer');
          if (chatContainer && chatContainer.classList.contains('has-active-thread')) {
            chatContainer.classList.remove('has-active-thread');
            return;
          }

          // 3. Double-tap back within 2 seconds to exit app
          const now = Date.now();
          if (now - lastBackPressTime < 2000) {
            window.Capacitor.Plugins.App.exitApp();
          } else {
            lastBackPressTime = now;
            if (typeof window.toast === 'function') {
              window.toast('Press back again to exit', 'info');
            }
          }
        });
      }
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initCapacitorBridge);
  } else {
    initCapacitorBridge();
  }

  // 4. SUBTLE HAPTIC FEEDBACK HELPER
  // -------------------------------------------------------------
  window.peerPassHaptic = function (type = 'light') {
    if (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Haptics) {
      try {
        if (type === 'medium') {
          window.Capacitor.Plugins.Haptics.impact({ style: 'MEDIUM' });
        } else {
          window.Capacitor.Plugins.Haptics.impact({ style: 'LIGHT' });
        }
      } catch (e) {}
    }
  };

  // Expose error guard API
  window.PeerPassGuard = {
    triggerNetworkRecovery,
    isOnline: () => isOnline,
    getErrorLog: () => [...window.__peerpass_error_log]
  };

})();
