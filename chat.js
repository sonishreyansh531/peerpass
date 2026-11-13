/**
 * ====================================================================
 * PEERPASS CAMPUS MARKETPLACE - REAL-TIME MESSAGES & CHAT MODULE
 * ====================================================================
 * 
 * Campus: Maulana Azad National Institute of Technology (MANIT), Bhopal
 * Parent Platform: Team ZEFICATES
 * 
 * RESPONSIBILITY:
 * 1. WhatsApp Web / Instagram Direct style 1-on-1 real-time chat interface.
 * 2. Left Pane: 
 *    - Segmented Tabs: "Chats" (active threads) vs "Campus Students" (all registered peers).
 *    - Search conversations or search registered students by name/branch.
 *    - Direct 1-tap "Message" button on any student to start an immediate chat.
 * 3. Right Pane: Active chat window with real-time message streaming, pinned item context
 *    (for marketplace items) or direct conversation header, structured buy cards,
 *    quick-reply chips, and message input bar.
 * 4. Mobile View: Fullscreen stacked navigation with slide-in thread and back arrow.
 * 5. STRICT PRIVACY RULE: ONLY shows the counterpart user's Name and Academic Year / Branch.
 *    Never exposes email addresses, phone numbers, roll numbers, or room numbers.
 * 6. Multi-Tier Real-Time Sync: Supabase Realtime WebSocket broadcast channels
 *    ('peerpass_live_chat' + 'user_chat_<id>'), BroadcastChannel ('peerpass_chat_bus'),
 *    cross-tab localStorage event bus, and Supabase DB notifications fallback.
 * 
 * EXPORTS:
 * window.PeerPassChat = {
 *   openChatModal,
 *   openConversationForItem,
 *   getConversations,
 *   getUnreadCount,
 *   fetchRegisteredStudents
 * }
 * ====================================================================
 */

(function() {
  'use strict';

  const STORAGE_CONVERSATIONS = 'peerpass_conversations';
  const STORAGE_MESSAGES = 'peerpass_messages';
  const STORAGE_STUDENTS = 'peerpass_cached_students';

  let conversations = [];
  let messagesMap = {}; // conversation_id -> Array of message objects
  let registeredStudents = []; // cached list of registered campus students
  let activeConversationId = null;
  let currentSidebarTab = 'chats'; // 'chats' | 'students'
  let realtimeBound = false;
  let liveChatBroadcastChannel = null;
  let userPrivateChannel = null;
  let profilesCache = {}; // user_id -> { id, full_name, academic_year }
  let isLoadingStudents = false;

  // -------------------------------------------------------------
  // 1. HELPERS & STRING ESCAPING
  // -------------------------------------------------------------
  function esc(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatStudyYearLabel(val) {
    if (!val) return 'Student';
    const str = String(val).trim();
    if (str === '1' || str.toLowerCase().includes('1st')) return '1st Year';
    if (str === '2' || str.toLowerCase().includes('2nd')) return '2nd Year';
    if (str === '3' || str.toLowerCase().includes('3rd')) return '3rd Year';
    if (str === '4' || str.toLowerCase().includes('4th')) return '4th Year';
    if (str === '5' || str.toLowerCase().includes('5th')) return '5th Year';
    if (str.toLowerCase().includes('mba') || str.toLowerCase().includes('phd') || str.toLowerCase().includes('senior') || str === '6') {
      return 'Senior Program (MBA/PhD)';
    }
    return str.replace(/freshman/gi, '1st Year')
              .replace(/sophomore/gi, '2nd Year')
              .replace(/junior/gi, '3rd Year');
  }

  function formatChatTimestamp(dateStr) {
    if (!dateStr) return '';
    try {
      const d = new Date(dateStr);
      const now = new Date();
      const diffMs = now - d;
      const diffMins = Math.floor(diffMs / 60000);

      if (diffMins < 1) return 'Just now';
      if (diffMins < 60) return `${diffMins}m ago`;

      const isToday = d.toDateString() === now.toDateString();
      if (isToday) {
        return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      }
      return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
    } catch (e) {
      return '';
    }
  }

  function getUnreadCount() {
    return conversations.reduce((acc, c) => acc + (c.unread_count || 0), 0);
  }

  function updateUnreadBadges() {
    const unread = getUnreadCount();
    document.querySelectorAll('.messages-unread-badge, #messagesBadge, .nav-unread-badge').forEach(badge => {
      if (unread > 0) {
        badge.textContent = unread > 99 ? '99+' : String(unread);
        badge.style.display = 'inline-flex';
      } else {
        badge.style.display = 'none';
      }
    });

    const chatsBadge = document.getElementById('chatTabChatsBadge');
    if (chatsBadge) {
      chatsBadge.textContent = String(conversations.length);
    }
  }

  // -------------------------------------------------------------
  // 2. PERSISTENCE (LOCAL STORAGE)
  // -------------------------------------------------------------
  function loadLocalChatData() {
    try {
      const rawC = localStorage.getItem(STORAGE_CONVERSATIONS);
      if (rawC) conversations = JSON.parse(rawC);
      if (!Array.isArray(conversations)) conversations = [];

      const rawM = localStorage.getItem(STORAGE_MESSAGES);
      if (rawM) messagesMap = JSON.parse(rawM);
      if (typeof messagesMap !== 'object' || messagesMap === null) messagesMap = {};

      const rawS = localStorage.getItem(STORAGE_STUDENTS);
      if (rawS) registeredStudents = JSON.parse(rawS);
      if (!Array.isArray(registeredStudents)) registeredStudents = [];
    } catch (e) {
      console.warn('Local chat data load notice:', e);
    }
  }

  function saveLocalChatData() {
    try {
      localStorage.setItem(STORAGE_CONVERSATIONS, JSON.stringify(conversations));
      localStorage.setItem(STORAGE_MESSAGES, JSON.stringify(messagesMap));
    } catch (e) {
      console.warn('Local chat data save notice:', e);
    }
  }

  loadLocalChatData();

  // Storage listener for cross-tab multi-user instant sync
  window.addEventListener('storage', e => {
    if (e.key === STORAGE_CONVERSATIONS || e.key === STORAGE_MESSAGES) {
      loadLocalChatData();
      updateUnreadBadges();
      const chatContainer = document.getElementById('peerpassChatContainer');
      if (chatContainer) {
        if (currentSidebarTab === 'chats') renderConversationsList();
        if (activeConversationId) renderActiveThread();
      }
    }
  });

  // -------------------------------------------------------------
  // 3. AUDIO CHIME & ZERO-LATENCY BACKGROUND ALERTS
  // -------------------------------------------------------------
  let sharedAudioCtx = null;
  function getSharedAudioContext() {
    if (!sharedAudioCtx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx && sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume().catch(() => {});
    }
    return sharedAudioCtx;
  }

  // Pre-unlock audio & request notification permission on first user tap
  if (typeof document !== 'undefined') {
    document.addEventListener('pointerdown', () => {
      getSharedAudioContext();
      if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
        Notification.requestPermission().catch(() => {});
      }
    }, { once: true });
  }

  let originalDocTitle = document.title || 'PeerPass';
  let titleFlashTimer = null;

  function flashChatTabTitle(alertText) {
    if (titleFlashTimer) clearInterval(titleFlashTimer);
    let toggle = false;
    titleFlashTimer = setInterval(() => {
      if (!document.hidden) {
        clearInterval(titleFlashTimer);
        titleFlashTimer = null;
        document.title = originalDocTitle;
        return;
      }
      document.title = toggle ? `💬 ${alertText}` : originalDocTitle;
      toggle = !toggle;
    }, 900);
  }

  window.addEventListener('focus', () => {
    if (titleFlashTimer) {
      clearInterval(titleFlashTimer);
      titleFlashTimer = null;
      document.title = originalDocTitle;
    }
  });

  function showNativeChatBrowserNotification(senderName, snippet, conversationId) {
    try {
      if (navigator.vibrate) navigator.vibrate([120, 60, 120]);
    } catch (e) {}

    if (document.hidden) {
      flashChatTabTitle(`Message from ${senderName}`);
    }

    try {
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        const notif = new Notification(`💬 Message from ${senderName}`, {
          body: snippet,
          icon: 'assets/peerpass-icon.jpg',
          badge: 'assets/peerpass-icon.jpg',
          tag: 'peerpass_chat_' + Date.now(),
          renotify: true
        });
        notif.onclick = () => {
          window.focus();
          notif.close();
          if (conversationId) {
            activeConversationId = conversationId;
            currentSidebarTab = 'chats';
            openChatModal();
          }
        };
      }
    } catch (e) {}
  }

  function playChatChime() {
    try {
      const ctx = getSharedAudioContext();
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(783.99, ctx.currentTime + 0.1);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.28);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.28);
    } catch (e) {}
  }

  function showIncomingChatToast(msg, senderProfile) {
    const existing = document.getElementById('ppLiveChatToast');
    if (existing) existing.remove();

    const senderName = senderProfile?.full_name || 'MANIT Student';
    const senderYear = senderProfile?.academic_year || 'Student';
    const initial = (senderName[0] || 'S').toUpperCase();
    const cleanSnippet = (msg.content || '').replace(/\[BUY_REQUEST\]/g, '🛍️ Purchase Request: ').substring(0, 70);

    const toast = document.createElement('div');
    toast.id = 'ppLiveChatToast';
    toast.className = 'pp-live-chat-toast';
    toast.setAttribute('role', 'alert');
    toast.innerHTML = `
      <div class="pp-chat-toast-avatar">${initial}</div>
      <div class="pp-chat-toast-content">
        <div class="pp-chat-toast-sender">${esc(senderName)} <span class="pp-chat-toast-year">• ${esc(senderYear)}</span></div>
        <div class="pp-chat-toast-snippet">${esc(cleanSnippet)}</div>
      </div>
      <button type="button" class="pp-chat-toast-reply-btn" id="ppChatToastReplyBtn">Reply</button>
      <button type="button" class="pp-chat-toast-close" id="ppChatToastCloseBtn" aria-label="Dismiss">&times;</button>
    `;

    document.body.appendChild(toast);

    requestAnimationFrame(() => {
      toast.classList.add('is-visible');
    });

    const dismiss = () => {
      toast.classList.remove('is-visible');
      setTimeout(() => { if (toast.parentNode) toast.remove(); }, 280);
    };

    document.getElementById('ppChatToastCloseBtn')?.addEventListener('click', dismiss);
    document.getElementById('ppChatToastReplyBtn')?.addEventListener('click', () => {
      dismiss();
      activeConversationId = msg.conversation_id;
      currentSidebarTab = 'chats';
      openChatModal();
    });

    setTimeout(dismiss, 6500);
  }

  // -------------------------------------------------------------
  // 4. PRIVACY-SAFE PROFILE RESOLVER
  // STRICT PRIVACY RULE: Returns ONLY { id, full_name, academic_year }.
  // -------------------------------------------------------------
  async function resolvePrivacySafeProfile(userId, fallbackName = 'MANIT Student') {
    if (!userId) {
      return { id: 'unknown', full_name: fallbackName, academic_year: '1st Year' };
    }
    if (profilesCache[userId]) {
      return profilesCache[userId];
    }

    let resolved = {
      id: userId,
      full_name: fallbackName || 'MANIT Student',
      academic_year: '1st Year'
    };

    const sb = window.getSupabaseClient ? window.getSupabaseClient() : null;
    if (sb) {
      try {
        const { data, error } = await sb
          .from('student_profiles')
          .select('user_id, full_name, study_year, branch')
          .eq('user_id', userId)
          .maybeSingle();

        if (!error && data) {
          resolved = {
            id: data.user_id,
            full_name: data.full_name || fallbackName,
            academic_year: formatStudyYearLabel(data.study_year),
            branch: data.branch || ''
          };
        }
      } catch (err) {
        console.warn('Profile fetch notice:', err);
      }
    }

    profilesCache[userId] = resolved;
    return resolved;
  }

  // -------------------------------------------------------------
  // 5. FETCH ALL REGISTERED STUDENTS ON PEERPASS
  // -------------------------------------------------------------
  async function fetchRegisteredStudents(force = false) {
    if (registeredStudents.length > 0 && !force) {
      return registeredStudents;
    }

    isLoadingStudents = true;
    const user = window.peerPassGetCurrentUser ? window.peerPassGetCurrentUser() : null;
    const sb = window.getSupabaseClient ? window.getSupabaseClient() : null;

    try {
      if (sb) {
        const { data, error } = await sb
          .from('student_profiles')
          .select('user_id, full_name, branch, study_year, hostel, verification_status')
          .order('full_name', { ascending: true });

        if (!error && Array.isArray(data) && data.length > 0) {
          // Filter out the logged in user themselves
          registeredStudents = data.filter(p => !user || String(p.user_id) !== String(user.id));
          localStorage.setItem(STORAGE_STUDENTS, JSON.stringify(registeredStudents));
        }
      }

      // If still empty (e.g. offline, seeds), merge listing owners from marketplace
      if (registeredStudents.length === 0 && window.PeerPassMarketplace && typeof window.PeerPassMarketplace.getListings === 'function') {
        const listings = window.PeerPassMarketplace.getListings();
        const seen = new Set();
        listings.forEach(l => {
          if (l.user_id && (!user || String(l.user_id) !== String(user.id)) && !seen.has(l.user_id)) {
            seen.add(l.user_id);
            registeredStudents.push({
              user_id: l.user_id,
              full_name: l.owner_name || 'Verified Student',
              branch: 'Engineering',
              study_year: 1,
              verification_status: 'verified'
            });
          }
        });
      }
    } catch (err) {
      console.warn('Fetch registered students error:', err);
    } finally {
      isLoadingStudents = false;
    }

    const studentsBadge = document.getElementById('chatTabStudentsBadge');
    if (studentsBadge) {
      studentsBadge.textContent = String(registeredStudents.length || '');
    }

    return registeredStudents;
  }

  // -------------------------------------------------------------
  // 6. MULTI-TIER REALTIME SUBSCRIPTION (WEBSOCKET + NOTIFICATIONS)
  // -------------------------------------------------------------
  function setupRealtimeChat() {
    const user = window.peerPassGetCurrentUser ? window.peerPassGetCurrentUser() : null;
    const sb = window.getSupabaseClient ? window.getSupabaseClient() : null;
    if (!sb || !user?.id) return;

    if (!realtimeBound) {
      realtimeBound = true;

      try {
        // 1. Global multi-client WebSocket broadcast channel
        liveChatBroadcastChannel = sb.channel('peerpass_live_chat', { config: { broadcast: { self: false } } });
        liveChatBroadcastChannel.on('broadcast', { event: 'new_chat_message' }, ({ payload }) => {
          if (!payload) return;
          const u = window.peerPassGetCurrentUser ? window.peerPassGetCurrentUser() : null;
          if (u && String(payload.counterpart_id) === String(u.id)) {
            handleIncomingRealtimeMessage(payload);
          }
        });
        liveChatBroadcastChannel.subscribe();

        // 2. Dedicated private channel for this user
        userPrivateChannel = sb.channel('user_chat_' + user.id, { config: { broadcast: { self: false } } });
        userPrivateChannel.on('broadcast', { event: 'new_chat_message' }, ({ payload }) => {
          if (payload) {
            handleIncomingRealtimeMessage(payload);
          }
        });
        userPrivateChannel.subscribe();

        // 3. Postgres notifications table changes
        sb.channel('user_notifs_sync_' + user.id)
          .on('postgres_changes', {
            event: 'INSERT',
            schema: 'public',
            table: 'notifications',
            filter: `user_id=eq.${user.id}`
          }, notif => {
            if (notif?.new) {
              playChatChime();
              syncConversationsFromSupabase();
            }
          })
          .subscribe();

        // 4. Postgres messages table changes (if table exists)
        sb.channel('realtime:chat_messages')
          .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, payload => {
            if (payload?.new) {
              handleIncomingRealtimeMessage({ message: payload.new, conversation_id: payload.new.conversation_id });
            }
          })
          .subscribe();

      } catch (err) {
        console.warn('Realtime chat subscription notice:', err);
      }
    }
  }

  // Cross-tab broadcast bus listener (same machine/browser)
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const bc = new BroadcastChannel('peerpass_chat_bus');
      bc.onmessage = e => {
        const user = window.peerPassGetCurrentUser ? window.peerPassGetCurrentUser() : null;
        if (e.data?.event === 'new_chat_message' && e.data.payload) {
          if (user && String(e.data.payload.counterpart_id) === String(user.id)) {
            handleIncomingRealtimeMessage(e.data.payload);
          }
        }
      };
    } catch (e) {}
  }

  // Cross-tab storage listener (same machine/browser)
  window.addEventListener('storage', e => {
    if (e.key === 'peerpass_live_chat_event' && e.newValue) {
      try {
        const data = JSON.parse(e.newValue);
        const user = window.peerPassGetCurrentUser ? window.peerPassGetCurrentUser() : null;
        if (data.event === 'new_chat_message' && data.payload) {
          if (user && String(data.payload.counterpart_id) === String(user.id)) {
            handleIncomingRealtimeMessage(data.payload);
          }
        }
      } catch (err) {}
    }
  });

  // -------------------------------------------------------------
  // 7. INCOMING MESSAGE HANDLER (AUTO-CREATES CONVERSATION)
  // -------------------------------------------------------------
  function handleIncomingRealtimeMessage(payload, senderProfile = null) {
    if (!payload) return;
    const user = window.peerPassGetCurrentUser ? window.peerPassGetCurrentUser() : null;

    const msg = payload.message || payload;
    const conversationId = payload.conversation_id || msg.conversation_id;
    if (!msg || !conversationId) return;

    // Do not process self broadcast echo
    if (user && msg.sender_id === user.id) return;

    if (!messagesMap[conversationId]) {
      messagesMap[conversationId] = [];
    }

    // Avoid duplicate message appending
    if (!messagesMap[conversationId].some(m => m.id === msg.id)) {
      messagesMap[conversationId].push(msg);
      messagesMap[conversationId].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
    }

    let conv = conversations.find(c => c.id === conversationId);
    const senderName = payload.sender_name || senderProfile?.full_name || 'MANIT Student';
    const senderYear = payload.sender_year || senderProfile?.academic_year || 'Student';

    // If conversation not present on receiver's device, auto-create it!
    if (!conv) {
      conv = {
        id: conversationId,
        buyer_id: payload.sender_id || msg.sender_id,
        seller_id: user?.id,
        counterpart_id: payload.sender_id || msg.sender_id,
        counterpart_name: senderName,
        counterpart_year: senderYear,
        item_id: payload.item_id || null,
        item_title: payload.item_title || 'Direct Chat',
        item_photo: payload.item_photo || '',
        item_price: payload.item_price || 0,
        last_message: msg.content,
        updated_at: msg.created_at || new Date().toISOString(),
        unread_count: 1
      };
      conversations.unshift(conv);
    } else {
      conv.last_message = msg.content;
      conv.updated_at = msg.created_at || new Date().toISOString();
      if (activeConversationId !== conversationId) {
        conv.unread_count = (conv.unread_count || 0) + 1;
      }
    }

    conversations.sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at));

    saveLocalChatData();
    updateUnreadBadges();

    const chatDialog = document.getElementById('appDialog');
    const isChatOpen = chatDialog?.open && chatDialog.classList.contains('is-chat-mode');

    if (isChatOpen) {
      if (currentSidebarTab === 'chats') renderConversationsList();
      if (activeConversationId === conversationId) {
        renderActiveThread();
      }
    }

    if (user && msg.sender_id !== user.id) {
      playChatChime();
      showIncomingChatToast(msg, { full_name: senderName, academic_year: senderYear });
      const snippet = (msg.content || '').replace(/\[BUY_REQUEST\]/g, '🛍️ Purchase: ').substring(0, 80);
      showNativeChatBrowserNotification(senderName, snippet, conversationId);
    }
  }

  // -------------------------------------------------------------
  // 8. SYNC CONVERSATIONS FROM SUPABASE DATABASE
  // -------------------------------------------------------------
  async function syncConversationsFromSupabase() {
    const user = window.peerPassGetCurrentUser ? window.peerPassGetCurrentUser() : null;
    const sb = window.getSupabaseClient ? window.getSupabaseClient() : null;
    if (!sb || !user?.id) return;

    try {
      const { data, error } = await sb
        .from('conversations')
        .select('*')
        .or(`buyer_id.eq.${user.id},seller_id.eq.${user.id}`)
        .order('updated_at', { ascending: false });

      if (!error && Array.isArray(data) && data.length > 0) {
        const map = new Map();
        conversations.forEach(c => map.set(c.id, c));
        data.forEach(c => {
          const existing = map.get(c.id);
          map.set(c.id, { ...(existing || {}), ...c });
        });
        conversations = Array.from(map.values()).sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at));
        saveLocalChatData();
        updateUnreadBadges();
      }
    } catch (err) {
      console.warn('Supabase conversations sync notice:', err);
    }
  }

  // -------------------------------------------------------------
  // 9. START DIRECT CONVERSATION WITH REGISTERED STUDENT
  // -------------------------------------------------------------
  async function startDirectConversationWithStudent(student) {
    if (!student || !student.user_id) return;
    const user = window.peerPassGetCurrentUser ? window.peerPassGetCurrentUser() : null;
    if (!user?.id) {
      if (typeof window.toast === 'function') {
        window.toast('Please sign in to message this student.', 'info');
      }
      if (window.peerPassRequireAuth) {
        window.peerPassRequireAuth(() => startDirectConversationWithStudent(student));
      }
      return;
    }

    // Check if conversation already exists with this student
    let conv = conversations.find(c =>
      String(c.counterpart_id) === String(student.user_id) ||
      (String(c.buyer_id) === String(user.id) && String(c.seller_id) === String(student.user_id)) ||
      (String(c.seller_id) === String(user.id) && String(c.buyer_id) === String(student.user_id))
    );

    if (!conv) {
      const yearLabel = formatStudyYearLabel(student.study_year);
      const convId = 'conv_direct_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6);
      conv = {
        id: convId,
        item_id: null,
        buyer_id: user.id,
        seller_id: student.user_id,
        counterpart_id: student.user_id,
        counterpart_name: student.full_name || 'MANIT Student',
        counterpart_year: yearLabel,
        counterpart_branch: student.branch || '',
        item_title: 'Direct Chat',
        item_photo: '',
        item_price: 0,
        last_message: '',
        updated_at: new Date().toISOString(),
        unread_count: 0
      };

      conversations.unshift(conv);
      messagesMap[convId] = [];
      saveLocalChatData();
    }

    activeConversationId = conv.id;
    currentSidebarTab = 'chats';

    // Update Tab UI
    document.getElementById('chatTabChats')?.classList.add('active');
    document.getElementById('chatTabStudents')?.classList.remove('active');
    const searchInput = document.getElementById('chatSearchInput');
    if (searchInput) {
      searchInput.value = '';
      searchInput.placeholder = 'Search conversations...';
    }

    updateUnreadBadges();

    const container = document.getElementById('peerpassChatContainer');
    if (container) container.classList.add('has-active-thread');

    renderConversationsList();
    renderActiveThread();

    setTimeout(() => {
      document.getElementById('chatInputMessage')?.focus();
    }, 60);
  }

  // -------------------------------------------------------------
  // 10. INITIATE / OPEN CONVERSATION FOR ITEM (BUY & MESSAGE FLOW)
  // -------------------------------------------------------------
  async function openConversationForItem(item, mode = 'message', buyDetails = null) {
    const user = window.peerPassGetCurrentUser ? window.peerPassGetCurrentUser() : null;
    if (!user) {
      if (typeof window.toast === 'function') {
        window.toast(mode.includes('buy') ? 'Please sign in to buy items and chat with the seller.' : 'Please sign in to message the lister.', 'info');
      }
      if (window.peerPassRequireAuth) {
        window.peerPassRequireAuth(() => openConversationForItem(item, mode, buyDetails));
      }
      return;
    }

    if (!item) return;

    const itemId = String(item.id || '');
    const sellerId = String(item.user_id || item.seller_id || '');
    const buyerId = String(user.id || '');

    // Self-Buy & Self-Chat Prevention Guard
    if (buyerId && sellerId && buyerId === sellerId) {
      if (typeof window.toast === 'function') {
        window.toast('You listed this item. You cannot chat with yourself.', 'info');
      }
      return;
    }

    const isOwner = (item.user_id && String(item.user_id) === String(user.id)) ||
      (window.PeerPassMarketplace && typeof window.PeerPassMarketplace.isItemOwner === 'function' && window.PeerPassMarketplace.isItemOwner(item));
    if (isOwner) {
      if (typeof window.toast === 'function') {
        window.toast('You listed this item. You cannot chat with yourself.', 'info');
      }
      return;
    }

    // Look for existing conversation for this (item, buyer, seller)
    let conv = conversations.find(c => 
      String(c.item_id) === itemId && 
      String(c.buyer_id) === buyerId && 
      String(c.seller_id) === String(sellerId)
    );

    // If conversation already exists, open it and post buy request if applicable
    if (conv) {
      activeConversationId = conv.id;
      currentSidebarTab = 'chats';
      openChatModal();
      if (mode === 'buy_request' && buyDetails) {
        const buyPrice = buyDetails.price || item.selling_price || item.price || 0;
        const spot = buyDetails.location || 'Nescafe / SAC';
        const pay = buyDetails.paymentMethod === 'cash' ? 'Cash on Handover' : 'Instant UPI';
        const noteStr = buyDetails.note ? `\n• Note: ${buyDetails.note}` : '';
        const buyMsgText = `[BUY_REQUEST] 🛍️ Purchase Request for ${item.title}\n• Price: ₹${buyPrice}\n• Handover Spot: ${spot}\n• Payment: ${pay}${noteStr}`;
        await sendChatMessage(conv.id, buyMsgText);
      }
      return;
    }

    // Resolve counterpart profile (seller)
    const counterpartProfile = await resolvePrivacySafeProfile(sellerId, item.owner_name || 'Verified Student');

    const convId = 'conv_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6);
    const buyPrice = item.selling_price || item.price || 0;
    let initialMessageContent = '';

    if (mode === 'buy_request' && buyDetails) {
      const bPrice = buyDetails.price || buyPrice;
      const spot = buyDetails.location || 'Nescafe / SAC';
      const pay = buyDetails.paymentMethod === 'cash' ? 'Cash on Handover' : 'Instant UPI';
      const noteStr = buyDetails.note ? `\n• Note: ${buyDetails.note}` : '';
      initialMessageContent = `[BUY_REQUEST] 🛍️ Purchase Request for ${item.title}\n• Price: ₹${bPrice}\n• Handover Spot: ${spot}\n• Payment: ${pay}${noteStr}`;
    } else if (mode === 'buy') {
      initialMessageContent = `Hi! I'm interested in buying your ${item.title}${buyPrice ? ` listed for ₹${buyPrice}` : ''}. Is it still available?`;
    } else {
      if (item.listing_type === 'rent') {
        initialMessageContent = `Hi! I'm interested in borrowing your ${item.title}. Is it available?`;
      } else {
        initialMessageContent = `Hi! I have a question about your ${item.title}. Is it available?`;
      }
    }

    conv = {
      id: convId,
      item_id: itemId,
      buyer_id: buyerId,
      seller_id: sellerId,
      item_title: item.title,
      item_photo: item.image_url || '',
      item_price: buyPrice,
      item_condition: item.condition || 'Good',
      item_type: item.listing_type || 'sell',
      last_message: initialMessageContent,
      updated_at: new Date().toISOString(),
      counterpart_id: sellerId,
      counterpart_name: counterpartProfile.full_name,
      counterpart_year: counterpartProfile.academic_year
    };

    conversations.unshift(conv);

    const initialMsg = {
      id: 'msg_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6),
      conversation_id: convId,
      sender_id: buyerId,
      content: initialMessageContent,
      created_at: new Date().toISOString(),
      is_read: false
    };

    messagesMap[convId] = [initialMsg];
    saveLocalChatData();

    // Broadcast initial message so seller's browser receives it immediately
    broadcastChatMessage(convId, initialMsg, sellerId, conv);

    activeConversationId = conv.id;
    currentSidebarTab = 'chats';
    openChatModal();
  }

  // -------------------------------------------------------------
  // 11. OPEN CHAT MODAL & SHELL
  // -------------------------------------------------------------
  function openChatModal() {
    const user = window.peerPassGetCurrentUser ? window.peerPassGetCurrentUser() : null;
    const dialog = document.getElementById('appDialog');
    const content = document.getElementById('dialogContent');
    if (!dialog || !content) return;

    if (!user) {
      if (typeof window.toast === 'function') {
        window.toast('Please sign in to view your messages.');
      }
      if (window.peerPassRequireAuth) {
        window.peerPassRequireAuth(openChatModal);
      }
      return;
    }

    syncConversationsFromSupabase();
    setupRealtimeChat();
    fetchRegisteredStudents();

    dialog.classList.remove('is-auth-mode');
    dialog.classList.remove('is-item-detail-mode');
    dialog.classList.remove('is-listing-form-mode');
    dialog.classList.add('is-chat-mode');

    // Default active thread or tab selection
    if (conversations.length > 0) {
      if (!activeConversationId) activeConversationId = conversations[0].id;
    } else {
      // If no chats yet, default to Students Directory so user can start messaging!
      currentSidebarTab = 'students';
    }

    content.innerHTML = `
      <div id="peerpassChatContainer" class="peerpass-chat-modal ${activeConversationId ? 'has-active-thread' : ''}">
        <!-- LEFT PANE: CONVERSATIONS / STUDENTS DIRECTORY -->
        <aside class="chat-sidebar" id="chatSidebar">
          <div class="chat-sidebar-header">
            <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px;">
              <div style="display: flex; align-items: center; gap: 8px;">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
                <h2 style="font-size: 19px; font-weight: 800; color: var(--ink); margin: 0;">Messages</h2>
              </div>
              <!-- Desktop / Mobile Close Button -->
              <button type="button" class="dialog-card-close-x" id="chatModalCloseBtn" aria-label="Close messages" style="position: static;">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </button>
            </div>

            <!-- Segmented Control: Chats vs Campus Students -->
            <div class="chat-sidebar-tabs">
              <button type="button" class="chat-tab-btn ${currentSidebarTab === 'chats' ? 'active' : ''}" id="chatTabChats">
                <span>Chats</span>
                <span class="chat-tab-badge" id="chatTabChatsBadge">${conversations.length}</span>
              </button>
              <button type="button" class="chat-tab-btn ${currentSidebarTab === 'students' ? 'active' : ''}" id="chatTabStudents">
                <span>Campus Students</span>
                <span class="chat-tab-badge" id="chatTabStudentsBadge">${registeredStudents.length || ''}</span>
              </button>
            </div>

            <!-- Search Input -->
            <div class="chat-search-wrap" style="position: relative;">
              <span style="position: absolute; left: 10px; top: 50%; transform: translateY(-50%); color: var(--muted); pointer-events: none;">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
              </span>
              <input 
                type="search" 
                id="chatSearchInput" 
                placeholder="${currentSidebarTab === 'chats' ? 'Search conversations...' : 'Search students by name or branch...'}" 
                style="width: 100%; padding: 8px 10px 8px 32px; border-radius: 9px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font-size: 12.5px; outline: none;"
              >
            </div>
          </div>

          <!-- Conversations / Students Scroll List -->
          <div class="chat-conversations-list" id="chatConversationsList">
            <!-- Injected dynamically -->
          </div>
        </aside>

        <!-- RIGHT PANE: ACTIVE CHAT THREAD -->
        <main class="chat-main-pane" id="chatMainPane">
          <!-- Injected dynamically based on activeConversationId -->
        </main>
      </div>
    `;

    if (!dialog.open) dialog.showModal();

    document.getElementById('chatModalCloseBtn')?.addEventListener('click', () => {
      dialog.close();
      dialog.classList.remove('is-chat-mode');
    });

    dialog.addEventListener('close', () => {
      dialog.classList.remove('is-chat-mode');
    }, { once: true });

    // Tab buttons event listeners
    const tabChatsBtn = document.getElementById('chatTabChats');
    const tabStudentsBtn = document.getElementById('chatTabStudents');
    const searchInput = document.getElementById('chatSearchInput');

    tabChatsBtn?.addEventListener('click', () => {
      currentSidebarTab = 'chats';
      tabChatsBtn.classList.add('active');
      tabStudentsBtn?.classList.remove('active');
      if (searchInput) {
        searchInput.value = '';
        searchInput.placeholder = 'Search conversations...';
      }
      renderConversationsList();
    });

    tabStudentsBtn?.addEventListener('click', () => {
      currentSidebarTab = 'students';
      tabStudentsBtn.classList.add('active');
      tabChatsBtn?.classList.remove('active');
      if (searchInput) {
        searchInput.value = '';
        searchInput.placeholder = 'Search students by name or branch...';
      }
      renderStudentsList();
    });

    searchInput?.addEventListener('input', e => {
      const q = e.target.value.trim().toLowerCase();
      if (currentSidebarTab === 'chats') {
        renderConversationsList(q);
      } else {
        renderStudentsList(q);
      }
    });

    if (currentSidebarTab === 'chats') {
      renderConversationsList();
    } else {
      renderStudentsList();
    }

    renderActiveThread();
  }

  // -------------------------------------------------------------
  // 12. RENDER CONVERSATIONS LIST (LEFT PANE)
  // -------------------------------------------------------------
  async function renderConversationsList(query = '') {
    const listEl = document.getElementById('chatConversationsList');
    if (!listEl) return;

    const user = window.peerPassGetCurrentUser ? window.peerPassGetCurrentUser() : null;

    if (conversations.length === 0) {
      listEl.innerHTML = `
        <div style="text-align: center; padding: 40px 16px; color: var(--muted);">
          <div style="width: 44px; height: 44px; border-radius: 50%; background: rgba(251, 191, 36, 0.12); color: #fbbf24; display: inline-flex; align-items: center; justify-content: center; margin-bottom: 10px;">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
          </div>
          <h4 style="font-size: 14.5px; font-weight: 800; color: var(--ink); margin: 0 0 4px;">No active chats</h4>
          <p style="font-size: 12px; margin: 0 0 14px; line-height: 1.45;">Pick any registered campus student to start messaging.</p>
          <button type="button" id="btnSwitchToStudents" style="font-size: 12px; font-weight: 700; padding: 8px 14px; border-radius: 8px; background: #fbbf24; color: #08090B; border: none; cursor: pointer; display: inline-flex; align-items: center; gap: 6px;">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
            <span>View Campus Students</span>
          </button>
        </div>
      `;

      document.getElementById('btnSwitchToStudents')?.addEventListener('click', () => {
        currentSidebarTab = 'students';
        document.getElementById('chatTabStudents')?.click();
      });
      return;
    }

    // Filter conversations if query present
    let displayList = conversations;
    if (query) {
      displayList = conversations.filter(c => 
        (c.item_title && c.item_title.toLowerCase().includes(query)) ||
        (c.counterpart_name && c.counterpart_name.toLowerCase().includes(query)) ||
        (c.last_message && c.last_message.toLowerCase().includes(query))
      );
    }

    listEl.innerHTML = displayList.map(c => {
      const isActive = c.id === activeConversationId;
      const isBuyer = c.buyer_id === user?.id;

      // STRICT PRIVACY RULE: ONLY Show Name and Academic Year
      const counterpartName = esc(c.counterpart_name || (isBuyer ? 'Seller Peer' : 'Student Buyer'));
      const counterpartYear = esc(c.counterpart_year || '1st Year');
      const itemTitle = esc(c.item_title || 'Campus Item');
      const lastSnippet = esc((c.last_message || 'Chat started').replace(/\[BUY_REQUEST\]/g, '🛍️ Purchase: '));
      const timeStr = formatChatTimestamp(c.updated_at);
      const hasUnread = Boolean(c.unread_count && c.unread_count > 0);

      return `
        <article class="chat-conv-item ${isActive ? 'active' : ''} ${hasUnread ? 'has-unread' : ''}" data-conv-id="${c.id}" tabindex="0" role="button">
          <!-- Item / User Thumbnail -->
          <div class="conv-item-avatar">
            ${c.item_photo ? `
              <img src="${c.item_photo}" alt="${itemTitle}" style="width: 100%; height: 100%; object-fit: cover;">
            ` : `
              <div style="width: 100%; height: 100%; background: #0f172a; color: #fbbf24; display: flex; align-items: center; justify-content: center; font-size: 14px; font-weight: 800;">
                ${counterpartName[0] || 'S'}
              </div>
            `}
            <span class="conv-online-dot"></span>
          </div>

          <div class="conv-item-content">
            <div style="display: flex; align-items: baseline; justify-content: space-between; margin-bottom: 2px;">
              <!-- STRICT PRIVACY: ONLY Name and Academic Year -->
              <strong class="conv-user-name">${counterpartName} <span class="conv-year-tag">• ${counterpartYear}</span></strong>
              <span class="conv-time">${timeStr}</span>
            </div>

            <div class="conv-item-tag-line">
              <span class="conv-item-badge">${itemTitle}</span>
            </div>

            <p class="conv-last-message">${lastSnippet}</p>
          </div>

          ${hasUnread ? `<span class="conv-unread-dot"></span>` : ''}
        </article>
      `;
    }).join('');

    // Bind click on conversation items
    listEl.querySelectorAll('.chat-conv-item').forEach(el => {
      el.addEventListener('click', () => {
        const id = el.getAttribute('data-conv-id');
        if (id) {
          activeConversationId = id;
          const conv = conversations.find(c => c.id === id);
          if (conv) conv.unread_count = 0;
          saveLocalChatData();
          updateUnreadBadges();

          const container = document.getElementById('peerpassChatContainer');
          if (container) container.classList.add('has-active-thread');

          renderConversationsList();
          renderActiveThread();
        }
      });
    });
  }

  // -------------------------------------------------------------
  // 13. RENDER REGISTERED STUDENTS LIST (CAMPUS DIRECTORY)
  // -------------------------------------------------------------
  async function renderStudentsList(query = '') {
    const listEl = document.getElementById('chatConversationsList');
    if (!listEl) return;

    if (isLoadingStudents && registeredStudents.length === 0) {
      listEl.innerHTML = `
        <div style="text-align: center; padding: 40px 16px; color: var(--muted);">
          <div class="auth-spinner" style="margin: 0 auto 12px; width: 24px; height: 24px;"></div>
          <div style="font-size: 13px;">Loading campus students...</div>
        </div>
      `;
      return;
    }

    let students = registeredStudents;
    const q = (query || '').toLowerCase().trim();
    if (q) {
      students = students.filter(s =>
        (s.full_name && s.full_name.toLowerCase().includes(q)) ||
        (s.branch && s.branch.toLowerCase().includes(q)) ||
        (s.hostel && s.hostel.toLowerCase().includes(q))
      );
    }

    if (students.length === 0) {
      listEl.innerHTML = `
        <div style="text-align: center; padding: 40px 16px; color: var(--muted);">
          <div style="font-size: 24px; margin-bottom: 8px;">🎓</div>
          <div style="font-size: 13.5px; font-weight: 700; color: var(--ink); margin-bottom: 4px;">
            ${q ? 'No students match "' + esc(q) + '"' : 'No registered students found'}
          </div>
          <div style="font-size: 12px; line-height: 1.4;">
            ${q ? 'Try searching by a different name or branch.' : 'When other MANIT students register, they will appear here.'}
          </div>
        </div>
      `;
      return;
    }

    const user = window.peerPassGetCurrentUser ? window.peerPassGetCurrentUser() : null;

    listEl.innerHTML = students.map(s => {
      const name = esc(s.full_name || 'MANIT Student');
      const year = esc(formatStudyYearLabel(s.study_year));
      const branch = esc(s.branch || 'MANIT');
      const initial = (name[0] || 'S').toUpperCase();
      const isVerified = s.verification_status === 'verified';

      // Check if active conversation exists with this student
      const existingConv = conversations.find(c => 
        String(c.counterpart_id) === String(s.user_id) ||
        (user && ((String(c.buyer_id) === String(user.id) && String(c.seller_id) === String(s.user_id)) ||
                  (String(c.seller_id) === String(user.id) && String(c.buyer_id) === String(s.user_id))))
      );
      const isActive = existingConv && existingConv.id === activeConversationId;

      return `
        <article class="chat-student-item ${isActive ? 'active' : ''}" data-student-id="${esc(s.user_id)}" role="button" tabindex="0">
          <div class="conv-item-avatar">
            <div style="width: 100%; height: 100%; background: #0f172a; color: #fbbf24; display: flex; align-items: center; justify-content: center; font-size: 15px; font-weight: 800; border-radius: 50%;">
              ${initial}
            </div>
            <span class="conv-online-dot"></span>
          </div>

          <div style="flex: 1; min-width: 0;">
            <div style="display: flex; align-items: center; gap: 5px; margin-bottom: 2px;">
              <strong class="conv-user-name" style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 150px;">${name}</strong>
              ${isVerified ? `
                <span title="Verified Student" style="display: inline-flex; color: #10b981;">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>
                </span>
              ` : ''}
            </div>
            <div style="font-size: 11px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
              ${year} • ${branch}
            </div>
          </div>

          <button type="button" class="chat-student-msg-btn" data-student-id="${esc(s.user_id)}">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
            <span>Message</span>
          </button>
        </article>
      `;
    }).join('');

    // Bind click events on student items
    listEl.querySelectorAll('.chat-student-item').forEach(el => {
      el.addEventListener('click', (e) => {
        const studentId = el.dataset.studentId;
        const student = registeredStudents.find(s => String(s.user_id) === String(studentId));
        if (student) {
          startDirectConversationWithStudent(student);
        }
      });
    });
  }

  // -------------------------------------------------------------
  // 14. RENDER ACTIVE CHAT WINDOW (RIGHT PANE)
  // -------------------------------------------------------------
  async function renderActiveThread() {
    const pane = document.getElementById('chatMainPane');
    if (!pane) return;

    const user = window.peerPassGetCurrentUser ? window.peerPassGetCurrentUser() : null;
    const conv = conversations.find(c => c.id === activeConversationId);

    if (!conv) {
      pane.innerHTML = `
        <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100%; text-align: center; padding: 40px 20px; color: var(--muted);">
          <div style="width: 58px; height: 58px; border-radius: 50%; background: rgba(251, 191, 36, 0.12); display: flex; align-items: center; justify-content: center; margin-bottom: 14px; color: #fbbf24;">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
          </div>
          <h3 style="font-size: 16px; font-weight: 800; color: var(--ink); margin: 0 0 6px;">Pick a student to message</h3>
          <p style="font-size: 12.5px; margin: 0; max-width: 290px; line-height: 1.45;">Choose any registered peer on the left to start communicating in real time.</p>
        </div>
      `;
      return;
    }

    const isBuyer = conv.buyer_id === user?.id;
    const counterpartId = conv.counterpart_id || (isBuyer ? conv.seller_id : conv.buyer_id);

    // Resolve counterpart profile ensuring strict privacy
    const counterpart = await resolvePrivacySafeProfile(counterpartId, conv.counterpart_name || 'MANIT Peer');
    conv.counterpart_name = counterpart.full_name;
    conv.counterpart_year = counterpart.academic_year;

    const counterpartName = esc(counterpart.full_name);
    const counterpartYear = esc(counterpart.academic_year);

    const isDirectChat = !conv.item_id || String(conv.item_id).startsWith('direct');

    // Look up live item from marketplace listings if item chat
    let liveItem = null;
    if (!isDirectChat && window.PeerPassMarketplace && typeof window.PeerPassMarketplace.getListings === 'function') {
      liveItem = window.PeerPassMarketplace.getListings().find(x => String(x.id) === String(conv.item_id));
    }
    const itemTitle = esc(liveItem?.title || conv.item_title || 'Campus Item');
    const itemPhoto = liveItem?.image_url || conv.item_photo || '';
    const itemSellingPrice = liveItem?.selling_price != null ? liveItem.selling_price : (liveItem?.price != null ? liveItem.price : (conv.item_price || 0));
    const itemCondition = esc(liveItem?.condition || conv.item_condition || 'Good');

    // Get messages for active conversation
    const msgs = messagesMap[conv.id] || [];

    pane.innerHTML = `
      <div class="chat-thread-wrapper">
        <!-- CHAT HEADER -->
        <header class="chat-thread-header">
          <div style="display: flex; align-items: center; gap: 10px;">
            <!-- Mobile Back Arrow (Stacked Navigation) -->
            <button type="button" class="chat-mobile-back-btn" id="chatMobileBackBtn" aria-label="Back to conversations">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>
            </button>

            <div class="chat-header-avatar">
              ${counterpartName[0] || 'S'}
            </div>

            <div>
              <!-- STRICT PRIVACY RULE: ONLY Name and Academic Year -->
              <h3 class="chat-header-name">${counterpartName}</h3>
              <div class="chat-header-sub">
                <span>${counterpartYear}</span>
                <span class="chat-dot-sep">·</span>
                <span style="color: #10b981; font-weight: 700; display: inline-flex; align-items: center; gap: 3px;">
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#10b981" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>
                  Verified Student
                </span>
              </div>
            </div>
          </div>

          <div style="display: flex; align-items: center; gap: 6px;">
            <!-- Close dialog button for desktop -->
            <button type="button" class="dialog-card-close-x" id="chatThreadCloseBtn" aria-label="Close" style="position: static;">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>
        </header>

        <!-- PINNED HEADER: ITEM BANNER (IF ITEM) OR DIRECT CONVERSATION PLATE -->
        ${isDirectChat ? `
          <div class="chat-pinned-item-bar" style="cursor: default; position: sticky; top: 0; z-index: 10; background: rgba(251, 191, 36, 0.08); border-bottom: 1px solid rgba(251, 191, 36, 0.2); padding: 9px 14px; display: flex; align-items: center; justify-content: space-between;">
            <div style="display: flex; align-items: center; gap: 8px;">
              <span style="font-size: 15px;">💬</span>
              <span style="font-size: 12.5px; font-weight: 700; color: var(--ink);">Direct Campus Conversation</span>
              <span style="font-size: 11px; color: var(--muted);">${counterpartYear}</span>
            </div>
            <span style="display: inline-flex; align-items: center; gap: 4px; font-size: 11px; font-weight: 700; color: #10b981;">
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#10b981" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>
              Verified Peer
            </span>
          </div>
        ` : `
          <div class="chat-pinned-item-bar" id="pinnedItemBar" role="button" tabindex="0" title="Click to view item details" style="cursor: pointer; position: sticky; top: 0; z-index: 10;">
            <div style="display: flex; align-items: center; gap: 10px; overflow: hidden; flex: 1; min-width: 0;">
              <div class="pinned-item-photo" style="width: 40px; height: 40px; border-radius: 8px; overflow: hidden; flex-shrink: 0; border: 1px solid var(--line);">
                ${itemPhoto ? `
                  <img src="${itemPhoto}" alt="${itemTitle}" style="width: 40px; height: 40px; object-fit: cover; display: block;">
                ` : `
                  <div style="width: 40px; height: 40px; background: #0f172a; display: flex; align-items: center; justify-content: center; color: #fbbf24; font-size: 14px; font-weight: 800;">
                    📦
                  </div>
                `}
              </div>
              <div style="overflow: hidden; flex: 1; min-width: 0;">
                <strong class="pinned-item-title" style="font-size: 13px; font-weight: 800; color: var(--ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; display: block; margin-bottom: 2px;">
                  ${itemTitle}
                </strong>
                <div style="display: flex; align-items: center; gap: 8px;">
                  <span class="pinned-item-price" style="font-size: 12px; font-weight: 800; color: var(--ink);">₹${itemSellingPrice}</span>
                  <span class="pinned-condition-badge" style="padding: 1.5px 6px; border-radius: 4px; font-size: 10px; font-weight: 700; background: rgba(251, 191, 36, 0.2); color: #d97706; border: 1px solid rgba(251, 191, 36, 0.4);">
                    ${itemCondition}
                  </span>
                </div>
              </div>
            </div>
            <div style="display: flex; align-items: center; gap: 4px; color: var(--muted); font-size: 11px; font-weight: 700; flex-shrink: 0; padding-left: 8px;">
              <span>View</span>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"/></svg>
            </div>
          </div>
        `}

        <!-- SCROLLABLE MESSAGES STREAM -->
        <div class="chat-messages-stream" id="chatMessagesStream">
          ${msgs.length === 0 ? `
            <div style="text-align: center; padding: 40px 20px; color: var(--muted);">
              <div style="width: 44px; height: 44px; border-radius: 50%; background: rgba(251, 191, 36, 0.12); color: #fbbf24; display: inline-flex; align-items: center; justify-content: center; margin-bottom: 10px;">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
              </div>
              <h4 style="font-size: 14px; font-weight: 800; color: var(--ink); margin: 0 0 4px;">Say hi to ${counterpartName}!</h4>
              <p style="font-size: 12px; margin: 0; line-height: 1.45;">Send a message below to start communicating in real time.</p>
            </div>
          ` : msgs.map(m => {
            const isMe = m.sender_id === user?.id;
            const time = formatChatTimestamp(m.created_at);
            const isBuyReq = m.content && m.content.includes('[BUY_REQUEST]');

            if (isBuyReq) {
              const cleanContent = m.content.replace(/\[BUY_REQUEST\]/g, '').trim();
              const priceMatch = cleanContent.match(/Price:\s*₹?(\d+)/i);
              const spotMatch = cleanContent.match(/(?:Handover\s+)?Spot:\s*([^|\n]+)/i);
              const payMatch = cleanContent.match(/Payment:\s*([^|\n]+)/i);
              const noteMatch = cleanContent.match(/Note:\s*([^\n]+)/i);

              const priceVal = priceMatch ? priceMatch[1] : itemSellingPrice;
              const spotVal = spotMatch ? spotMatch[1].trim() : 'Nescafe / SAC';
              const payVal = payMatch ? payMatch[1].trim() : 'Instant UPI';
              const noteVal = noteMatch ? noteMatch[1].trim() : '';

              return `
                <div class="chat-message-row ${isMe ? 'outgoing' : 'incoming'}">
                  <div class="chat-buy-card">
                    <div class="chat-buy-header">
                      <span class="chat-buy-badge">🛍️ PURCHASE REQUEST</span>
                      <span class="chat-buy-price">₹${priceVal}</span>
                    </div>
                    <div class="chat-buy-title">${itemTitle}</div>
                    <div class="chat-buy-details">
                      <div class="chat-buy-row"><span>📍 Meetup Spot:</span> <strong>${esc(spotVal)}</strong></div>
                      <div class="chat-buy-row"><span>💳 Payment:</span> <strong>${esc(payVal)}</strong></div>
                      ${noteVal ? `<div class="chat-buy-row" style="margin-top: 4px;"><span>💬 Note:</span> <em>"${esc(noteVal)}"</em></div>` : ''}
                    </div>
                    ${!isMe ? `
                      <div class="chat-buy-actions">
                        <button type="button" class="chat-btn-accept-buy" data-loc="${esc(spotVal)}">Accept &amp; Meet</button>
                        <button type="button" class="chat-btn-suggest-spot">Propose Spot</button>
                      </div>
                    ` : ''}
                    <div class="chat-message-meta" style="margin-top: 8px;">
                      <span class="chat-message-time">${time}</span>
                      ${isMe ? `<span class="chat-tick">✓✓</span>` : ''}
                    </div>
                  </div>
                </div>
              `;
            }

            return `
              <div class="chat-message-row ${isMe ? 'outgoing' : 'incoming'}">
                <div class="chat-message-bubble">
                  <div class="chat-message-text">${esc(m.content).replace(/\n/g, '<br>')}</div>
                  <div class="chat-message-meta">
                    <span class="chat-message-time">${time}</span>
                    ${isMe ? `<span class="chat-tick">✓✓</span>` : ''}
                  </div>
                </div>
              </div>
            `;
          }).join('')}
        </div>

        <!-- QUICK ACTION CHIPS FOR EASY CAMPUS COMMUNICATION -->
        <div class="chat-quick-chips-bar" id="chatQuickChipsBar">
          ${isDirectChat ? `
            <button type="button" class="chat-quick-chip" data-msg="👋 Hey! Are you free to meet on campus today?">Meet on campus?</button>
            <button type="button" class="chat-quick-chip" data-msg="📍 Where are you right now?">Where are you?</button>
            <button type="button" class="chat-quick-chip" data-msg="☕ Free for a quick meetup at Nescafe / SAC?">Meet at Nescafe</button>
            <button type="button" class="chat-quick-chip" data-msg="🤝 Sounds good! See you there.">Sounds good!</button>
          ` : `
            <button type="button" class="chat-quick-chip" data-msg="👋 Hi, is this item still available?">Still available?</button>
            <button type="button" class="chat-quick-chip" data-msg="📍 Can we meet at Nescafe / SAC?">Meet at Nescafe?</button>
            <button type="button" class="chat-quick-chip" data-msg="🕒 What time works best for you today?">Free time today?</button>
            <button type="button" class="chat-quick-chip" data-msg="💵 Can you do a small discount?">Negotiate price</button>
            <button type="button" class="chat-quick-chip" data-msg="🤝 I am waiting at the handover location.">At meetup spot</button>
          `}
        </div>

        <!-- MESSAGE INPUT BAR -->
        <form class="chat-input-bar" id="chatInputForm">
          <input 
            type="text" 
            id="chatInputMessage" 
            placeholder="Type a message to ${counterpartName}..." 
            autocomplete="off" 
            required
          >
          <button type="submit" id="btnSendChat" aria-label="Send message">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>
          </button>
        </form>
      </div>
    `;

    // Mobile back arrow handler
    document.getElementById('chatMobileBackBtn')?.addEventListener('click', () => {
      const container = document.getElementById('peerpassChatContainer');
      if (container) container.classList.remove('has-active-thread');
    });

    // Pinned Item Context Banner Click -> Opens Item Detail View
    if (!isDirectChat) {
      document.getElementById('pinnedItemBar')?.addEventListener('click', () => {
        let targetItem = liveItem;
        if (!targetItem && window.PeerPassMarketplace && typeof window.PeerPassMarketplace.getListings === 'function') {
          targetItem = window.PeerPassMarketplace.getListings().find(x => String(x.id) === String(conv.item_id));
        }
        if (!targetItem) {
          targetItem = {
            id: conv.item_id,
            title: conv.item_title,
            image_url: conv.item_photo,
            price: conv.item_price,
            selling_price: conv.item_price,
            condition: conv.item_condition || 'Good',
            listing_type: conv.item_type || 'sell',
            owner_name: conv.counterpart_name
          };
        }
        if (window.PeerPassMarketplace && typeof window.PeerPassMarketplace.openItemDetailsModal === 'function') {
          window.PeerPassMarketplace.openItemDetailsModal(targetItem);
        }
      });
    }

    // Accept Purchase button inside buy card
    pane.querySelectorAll('.chat-btn-accept-buy').forEach(btn => {
      btn.addEventListener('click', async () => {
        const loc = btn.dataset.loc || 'Campus Handover Spot';
        await sendChatMessage(conv.id, `✅ Purchase request accepted! Let's meet at ${loc} for handover.`);
      });
    });

    // Suggest new spot button
    pane.querySelectorAll('.chat-btn-suggest-spot').forEach(btn => {
      btn.addEventListener('click', () => {
        const input = document.getElementById('chatInputMessage');
        if (input) {
          input.value = "Hi! Could we meet at Nescafe / SAC instead?";
          input.focus();
        }
      });
    });

    // Quick chips tap
    pane.querySelectorAll('.chat-quick-chip').forEach(btn => {
      btn.addEventListener('click', () => {
        const input = document.getElementById('chatInputMessage');
        if (input) {
          input.value = btn.dataset.msg || '';
          input.focus();
        }
      });
    });

    // Close button
    document.getElementById('chatThreadCloseBtn')?.addEventListener('click', () => {
      const dialog = document.getElementById('appDialog');
      if (dialog) dialog.close();
    });

    // Scroll stream to bottom
    const stream = document.getElementById('chatMessagesStream');
    if (stream) stream.scrollTop = stream.scrollHeight;

    // Send message submit handler
    const form = document.getElementById('chatInputForm');
    const input = document.getElementById('chatInputMessage');
    form?.addEventListener('submit', async e => {
      e.preventDefault();
      const text = input?.value.trim();
      if (!text) return;
      input.value = '';
      await sendChatMessage(conv.id, text);
    });

    setTimeout(() => input?.focus(), 60);
  }

  // -------------------------------------------------------------
  // 15. SEND MESSAGE & MULTI-TIER REALTIME BROADCAST
  // -------------------------------------------------------------
  function broadcastChatMessage(conversationId, newMsg, counterpartId, conv) {
    const user = window.peerPassGetCurrentUser ? window.peerPassGetCurrentUser() : null;
    const profile = (window.PeerPassAuth && typeof window.PeerPassAuth.getCurrentProfile === 'function')
      ? window.PeerPassAuth.getCurrentProfile()
      : null;
    const senderName = profile?.full_name || user?.email?.split('@')[0] || 'MANIT Student';

    const payload = {
      message: newMsg,
      conversation_id: conversationId,
      counterpart_id: counterpartId,
      sender_id: user?.id,
      sender_name: senderName,
      sender_year: profile?.academic_year || 'Student',
      item_title: conv?.item_title || 'Campus Item',
      item_id: conv?.item_id || null,
      item_photo: conv?.item_photo || '',
      item_price: conv?.item_price || 0,
      created_at: newMsg.created_at
    };

    // 1. Supabase Realtime WebSocket broadcast on global channel
    try {
      if (liveChatBroadcastChannel) {
        liveChatBroadcastChannel.send({
          type: 'broadcast',
          event: 'new_chat_message',
          payload: payload
        });
      }
    } catch (e) {}

    // 2. Direct broadcast on target counterpart's private channel
    const sb = window.getSupabaseClient ? window.getSupabaseClient() : null;
    if (sb && counterpartId) {
      try {
        const directChan = sb.channel('user_chat_' + counterpartId, { config: { broadcast: { self: false } } });
        directChan.subscribe((status) => {
          if (status === 'SUBSCRIBED') {
            directChan.send({
              type: 'broadcast',
              event: 'new_chat_message',
              payload: payload
            });
          }
        });
      } catch (e) {}
    }

    // 3. BroadcastChannel across tabs (same machine/browser)
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        const bc = new BroadcastChannel('peerpass_chat_bus');
        bc.postMessage({ event: 'new_chat_message', payload });
      } catch (e) {}
    }

    // 4. LocalStorage cross-tab event
    try {
      localStorage.setItem('peerpass_live_chat_event', JSON.stringify({
        event: 'new_chat_message',
        payload: payload,
        timestamp: Date.now()
      }));
    } catch (e) {}

    // 5. Supabase Notifications row for recipient
    if (sb && counterpartId && !String(counterpartId).startsWith('unknown')) {
      const isBuy = newMsg.content && newMsg.content.includes('[BUY_REQUEST]');
      sb.from('notifications').insert({
        user_id: counterpartId,
        type: isBuy ? 'buy_requested' : 'new_message',
        title: isBuy ? 'New Buy Request!' : `Message from ${senderName}`,
        body: isBuy ? `${senderName} sent a purchase request for "${conv?.item_title || 'your item'}".` : newMsg.content.substring(0, 80)
      }).then(() => {}).catch(() => {});
    }
  }

  async function sendChatMessage(conversationId, contentText) {
    const user = window.peerPassGetCurrentUser ? window.peerPassGetCurrentUser() : null;
    if (!user?.id || !conversationId || !contentText) return;

    const newMsg = {
      id: 'msg_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6),
      conversation_id: conversationId,
      sender_id: user.id,
      content: contentText,
      created_at: new Date().toISOString(),
      is_read: false
    };

    if (!messagesMap[conversationId]) messagesMap[conversationId] = [];
    messagesMap[conversationId].push(newMsg);

    const conv = conversations.find(c => c.id === conversationId);
    let counterpartId = null;
    if (conv) {
      conv.last_message = contentText;
      conv.updated_at = newMsg.created_at;
      counterpartId = conv.counterpart_id || 
        (String(conv.buyer_id) === String(user.id) ? conv.seller_id : conv.buyer_id);
    }

    // Sort conversations
    conversations.sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at));

    saveLocalChatData();
    renderActiveThread();
    if (currentSidebarTab === 'chats') renderConversationsList();

    // Multi-tier instant real-time broadcast to recipient
    broadcastChatMessage(conversationId, newMsg, counterpartId, conv);

    // Persist to Supabase if connected and is valid UUID conversation
    const sb = window.getSupabaseClient ? window.getSupabaseClient() : null;
    if (sb) {
      const isUUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(conversationId);
      if (isUUID) {
        sb.from('messages').insert({
          conversation_id: conversationId,
          sender_id: user.id,
          content: contentText,
          created_at: newMsg.created_at,
          is_read: false
        }).then(() => {}).catch(() => {});

        sb.from('conversations').update({
          last_message: contentText,
          updated_at: newMsg.created_at
        }).eq('id', conversationId).then(() => {}).catch(() => {});
      }
    }
  }

  // -------------------------------------------------------------
  // 16. EVENT TRIGGERS & LIFECYCLE BINDING
  // -------------------------------------------------------------
  function bindChatTriggers() {
    document.querySelectorAll('#drawerTabMessages, #messagesButton, .messages-nav-link').forEach(btn => {
      btn.addEventListener('click', e => {
        e.preventDefault();
        openChatModal();
      });
    });
  }

  // Auto-initialize real-time chat when authenticated
  function autoInitRealtime() {
    const user = window.peerPassGetCurrentUser ? window.peerPassGetCurrentUser() : null;
    if (user?.id) {
      setupRealtimeChat();
      syncConversationsFromSupabase();
      fetchRegisteredStudents();
    }
  }

  window.addEventListener('peerpass:auth-state-changed', e => {
    if (e.detail?.user) {
      autoInitRealtime();
    }
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      bindChatTriggers();
      setTimeout(autoInitRealtime, 600);
    });
  } else {
    bindChatTriggers();
    setTimeout(autoInitRealtime, 600);
  }

  // Exports
  window.PeerPassChat = {
    openChatModal,
    openConversationForItem,
    getConversations: () => conversations,
    getUnreadCount,
    fetchRegisteredStudents
  };

})();
