/**
 * ====================================================================
 * PEERPASS CAMPUS MARKETPLACE - SUPABASE CONFIGURATION & CLIENT FACTORY
 * ====================================================================
 * 
 * Campus: Maulana Azad National Institute of Technology (MANIT), Bhopal
 * Parent Platform: Team ZEFICATES
 * 
 * RESPONSIBILITY:
 * 1. Safely stores public Supabase project credentials (URL & Publishable Anon Key).
 * 2. Initializes and caches the singleton Supabase client instance.
 * 3. Provides global accessors (window.peerPassSupabase, window.getSupabaseClient).
 * 4. Supplies connection health checks and graceful fallback detection.
 * 
 * SECURITY NOTE:
 * Only the public anonymous/publishable key is stored here. Never place service_role
 * or backend administrative secrets in client-side code.
 * ====================================================================
 */

// 1. Supabase Project Credentials
window.PEERPASS_SUPABASE_URL = 'https://spambtycfsinmwgkiavz.supabase.co';
window.PEERPASS_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_jsqES7jKFis35WG9oCpBgg_oooRaKAs';

// 2. Global Client Instance Variable
window.peerPassSupabase = window.peerPassSupabase || null;
var sbClient = null;

/**
 * Returns or initializes the singleton Supabase Client.
 * Safe to call at any time from any module (auth, marketplace, hub).
 * 
 * @returns {object|null} The active Supabase client instance, or null if library not loaded.
 */
window.getSupabaseClient = function() {
  // If already instantiated and valid, reuse the instance
  if (window.peerPassSupabase && window.peerPassSupabase.auth) {
    return window.peerPassSupabase;
  }
  if (sbClient && sbClient.auth) {
    window.peerPassSupabase = sbClient;
    return sbClient;
  }

  // Resolve the factory function from window.supabase or global createClient
  var createFn = null;
  if (typeof window.supabase !== 'undefined' && typeof window.supabase.createClient === 'function') {
    createFn = window.supabase.createClient;
  } else if (typeof createClient === 'function') {
    createFn = createClient;
  }

  var url = window.PEERPASS_SUPABASE_URL;
  var key = window.PEERPASS_SUPABASE_PUBLISHABLE_KEY;

  if (typeof createFn === 'function' && url && key && !key.includes('PASTE_')) {
    try {
      sbClient = createFn(url, key, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
          storage: window.localStorage
        },
        realtime: {
          params: {
            eventsPerSecond: 10
          }
        }
      });
      // Attach to global window for seamless cross-module access
      window.peerPassSupabase = sbClient;
      console.log('✓ PeerPass: Supabase client successfully initialized.');
    } catch (err) {
      console.warn('PeerPass: Supabase client initialization warning:', err);
    }
  }

  return window.peerPassSupabase || sbClient || null;
};

// Global function alias for non-window scoped calls
var getSupabaseClient = window.getSupabaseClient;

// Network Health Ping Helper
window.peerPassCheckConnection = async function() {
  var sb = window.getSupabaseClient ? window.getSupabaseClient() : null;
  if (!sb) return false;
  try {
    var timer = new Promise(function(_, reject) { setTimeout(function() { reject(new Error('timeout')); }, 3500); });
    var query = sb.from('listings').select('id').limit(1);
    await Promise.race([query, timer]);
    return true;
  } catch (e) {
    return false;
  }
};

// Listen to network recovery from error-guard
window.addEventListener('peerpass:network-recovery', function() {
  if (sbClient && sbClient.realtime) {
    try {
      if (typeof sbClient.realtime.disconnect === 'function') {
        sbClient.realtime.disconnect();
      }
      setTimeout(function() {
        if (typeof sbClient.realtime.connect === 'function') {
          sbClient.realtime.connect();
        }
      }, 500);
    } catch (e) {}
  }
});

// Perform immediate initialization attempt
try {
  window.getSupabaseClient();
} catch (e) {}
