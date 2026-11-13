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
 * 2. Left Pane: Active conversations list with item thumbnail, counterpart user's info,
 *    last message preview snippet, timestamp, and unread indicator.
 * 3. Right Pane: Active chat window with real-time message streaming, a small pinned
 *    header card showing the item being discussed, message bubbles, and message input bar.
 * 4. Mobile View: Fullscreen stacked navigation (clicking conversation opens chat fullscreen
 *    with back arrow returning to conversation list).
 * 5. STRICT PRIVACY RULE: ONLY shows the counterpart user's Name and Academic Year
 *    (e.g., "Rahul Verma • 1st Year"). Never exposes email addresses, phone numbers,
 *    roll numbers, or hostel details.
 * 6. Real-Time Sync: Supabase Realtime channel subscriptions on 'conversations' and
 *    'messages', backed by local storage persistence and cross-tab storage listeners.
 * 
 * EXPORTS:
 * window.PeerPassChat = {
 *   openChatModal,
 *   openConversationForItem,
 *   getConversations,
 *   getUnreadCount
 * }
 * ====================================================================
 */

(function() {
  'use strict';

  const STORAGE_CONVERSATIONS = 'peerpass_conversations';
  const STORAGE_MESSAGES = 'peerpass_messages';

  let conversations = [];
  let messagesMap = {}; // conversation_id -> Array of message objects
  let activeConversationId = null;
  let realtimeBound = false;
  let profilesCache = {}; // user_id -> { id, full_name, academic_year }

  // -------------------------------------------------------------
  // 1. INITIALIZE & LOAD PERSISTED CHAT DATA
  // -------------------------------------------------------------
  function loadLocalChatData() {
    try {
      const rawC = localStorage.getItem(STORAGE_CONVERSATIONS);
      if (rawC) conversations = JSON.parse(rawC);
      if (!Array.isArray(conversations)) conversations = [];

      const rawM = localStorage.getItem(STORAGE_MESSAGES);
      if (rawM) messagesMap = JSON.parse(rawM);
      if (typeof messagesMap !== 'object' || messagesMap === null) messagesMap = {};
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

  // Listen for storage changes across tabs for instant multi-tab testing
  window.addEventListener('storage', e => {
    if (e.key === STORAGE_CONVERSATIONS || e.key === STORAGE_MESSAGES) {
      loadLocalChatData();
      updateUnreadBadges();
      const chatContainer = document.getElementById('peerpassChatContainer');
      if (chatContainer) {
        renderConversationsList();
        if (activeConversationId) renderActiveThread();
      }
    }
  });

  // -------------------------------------------------------------
  // 2. PRIVACY-SAFE PROFILE RESOLVER
  // STRICT PRIVACY RULE: Returns ONLY { id, full_name, academic_year }.
  // Never exposes email, phone, roll number, or hostel details!
  // -------------------------------------------------------------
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
        // Query public chat_profiles view (returns ONLY id, full_name, academic_year)
        const { data, error } = await sb
          .from('chat_profiles')
          .select('id, full_name, academic_year')
          .eq('id', userId)
          .single();

        if (!error && data) {
          resolved = {
            id: data.id,
            full_name: data.full_name || fallbackName,
            academic_year: data.academic_year || 'Student'
          };
        } else {
          // Fallback to student_profiles projection
          const fallbackQuery = await sb
            .from('student_profiles')
            .select('user_id, full_name, study_year')
            .eq('user_id', userId)
            .single();

          if (!fallbackQuery.error && fallbackQuery.data) {
            resolved = {
              id: fallbackQuery.data.user_id,
              full_name: fallbackQuery.data.full_name || fallbackName,
              academic_year: formatStudyYearLabel(fallbackQuery.data.study_year)
            };
          }
        }
      } catch (err) {
        console.warn('Profile fetch notice:', err);
      }
    }

    profilesCache[userId] = resolved;
    return resolved;
  }

  // -------------------------------------------------------------
  // 3. FETCH CONVERSATIONS & REALTIME SUBSCRIPTION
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

      if (!error && Array.isArray(data)) {
        // Merge with local conversations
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

  let liveChatBroadcastChannel = null;

  function playChatChime() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(783.99, ctx.currentTime + 0.1);
      gain.gain.setValueAtTime(0.06, ctx.currentTime);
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
      openChatModal();
    });

    setTimeout(dismiss, 6500);
  }

  function setupRealtimeChat() {
    const user = window.peerPassGetCurrentUser ? window.peerPassGetCurrentUser() : null;
    const sb = window.getSupabaseClient ? window.getSupabaseClient() : null;
    if (!sb || !user?.id || realtimeBound) return;
    realtimeBound = true;

    try {
      sb.channel('realtime:chat_messages')
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, payload => {
          if (payload.new) {
            handleIncomingRealtimeMessage(payload.new);
          }
        })
        .subscribe();

      sb.channel('realtime:chat_conversations')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'conversations' }, payload => {
          if (payload.new) {
            const conv = payload.new;
            if (conv.buyer_id === user.id || conv.seller_id === user.id) {
              const idx = conversations.findIndex(c => c.id === conv.id);
              if (idx >= 0) conversations[idx] = { ...conversations[idx], ...conv };
              else conversations.unshift(conv);
              conversations.sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at));
              saveLocalChatData();
              renderConversationsList();
              updateUnreadBadges();
            }
          }
        })
        .subscribe();

      // Multi-client WebSocket broadcast channel for instant multi-user delivery
      liveChatBroadcastChannel = sb.channel('peerpass_live_chat', { config: { broadcast: { self: false } } });
      liveChatBroadcastChannel.on('broadcast', { event: 'new_chat_message' }, msg => {
        if (msg?.payload?.counterpart_id === user.id && msg?.payload?.message) {
          handleIncomingRealtimeMessage(msg.payload.message, {
            full_name: msg.payload.sender_name,
            academic_year: msg.payload.sender_year
          });
        }
      });
      liveChatBroadcastChannel.subscribe();
    } catch (err) {
      console.warn('Realtime chat subscription notice:', err);
    }
  }

  // Cross-tab broadcast bus listener
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const bc = new BroadcastChannel('peerpass_chat_bus');
      bc.onmessage = e => {
        const user = window.peerPassGetCurrentUser ? window.peerPassGetCurrentUser() : null;
        if (e.data?.event === 'new_chat_message' && e.data.payload) {
          if (user && e.data.payload.counterpart_id === user.id) {
            handleIncomingRealtimeMessage(e.data.payload.message, {
              full_name: e.data.payload.sender_name,
              academic_year: e.data.payload.sender_year
            });
          }
        }
      };
    } catch (e) {}
  }

  // Cross-tab storage listener
  window.addEventListener('storage', e => {
    if (e.key === 'peerpass_live_chat_event' && e.newValue) {
      try {
        const data = JSON.parse(e.newValue);
        const user = window.peerPassGetCurrentUser ? window.peerPassGetCurrentUser() : null;
        if (data.event === 'new_chat_message' && data.payload) {
          if (user && data.payload.counterpart_id === user.id) {
            handleIncomingRealtimeMessage(data.payload.message, {
              full_name: data.payload.sender_name,
              academic_year: data.payload.sender_year
            });
          }
        }
      } catch (err) {}
    }
  });

  function handleIncomingRealtimeMessage(msg, senderProfile = null) {
    const user = window.peerPassGetCurrentUser ? window.peerPassGetCurrentUser() : null;
    if (!msg || !msg.conversation_id) return;

    if (!messagesMap[msg.conversation_id]) {
      messagesMap[msg.conversation_id] = [];
    }

    // Avoid duplicates
    if (!messagesMap[msg.conversation_id].some(m => m.id === msg.id)) {
      messagesMap[msg.conversation_id].push(msg);
      messagesMap[msg.conversation_id].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));

      // Update conversation last message
      const conv = conversations.find(c => c.id === msg.conversation_id);
      if (conv) {
        conv.last_message = msg.content;
        conv.updated_at = msg.created_at;
        if (msg.sender_id !== user?.id && activeConversationId !== msg.conversation_id) {
          conv.unread_count = (conv.unread_count || 0) + 1;
        }
      }

      saveLocalChatData();
      updateUnreadBadges();
      renderConversationsList();

      const chatDialog = document.getElementById('appDialog');
      const isChatOpen = chatDialog?.open && chatDialog.classList.contains('is-chat-mode');

      if (isChatOpen && activeConversationId === msg.conversation_id) {
        renderActiveThread();
      } else if (user && msg.sender_id !== user.id) {
        // Incoming message audio chime & floating notification banner
        playChatChime();
        if (senderProfile) {
          showIncomingChatToast(msg, senderProfile);
        } else {
          resolvePrivacySafeProfile(msg.sender_id).then(prof => {
            showIncomingChatToast(msg, prof);
          });
        }
      }
    }
  }

  // -------------------------------------------------------------
  // 4. INITIATE / OPEN CONVERSATION FOR ITEM (BUY & MESSAGE FLOW)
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

    if (!conv) {
      const sb = window.getSupabaseClient ? window.getSupabaseClient() : null;
      if (sb && !itemId.startsWith('item_')) {
        try {
          const { data } = await sb
            .from('conversations')
            .select('*')
            .eq('item_id', itemId)
            .eq('buyer_id', buyerId)
            .eq('seller_id', sellerId)
            .single();

          if (data?.id) conv = data;
        } catch (e) {}
      }
    }

    // If conversation already exists, open it and send buy request if applicable
    if (conv) {
      activeConversationId = conv.id;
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

    // Persist to Supabase if connected
    const sb = window.getSupabaseClient ? window.getSupabaseClient() : null;
    if (sb && !itemId.startsWith('item_')) {
      try {
        const insertPayload = {
          item_id: itemId,
          buyer_id: buyerId,
          seller_id: sellerId,
          last_message: initialMessageContent,
          updated_at: new Date().toISOString()
        };
        const { data } = await sb.from('conversations').insert(insertPayload).select().single();
        if (data?.id) {
          conv.id = String(data.id);
          initialMsg.conversation_id = conv.id;
          delete messagesMap[convId];
          messagesMap[conv.id] = [initialMsg];
          saveLocalChatData();
          await sb.from('messages').insert({
            conversation_id: conv.id,
            sender_id: buyerId,
            content: initialMessageContent,
            created_at: initialMsg.created_at,
            is_read: false
          });
        }
      } catch (dbErr) {
        console.warn('Supabase conversation insert notice:', dbErr);
      }
    }

    activeConversationId = conv.id;
    openChatModal();
  }

  // -------------------------------------------------------------
  // 5. OPEN CHAT MODAL (WHATSAPP WEB / INSTAGRAM DIRECT LAYOUT)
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

    dialog.classList.remove('is-auth-mode');
    dialog.classList.remove('is-item-detail-mode');
    dialog.classList.remove('is-listing-form-mode');
    dialog.classList.add('is-chat-mode');

    // Default to first conversation if none active
    if (!activeConversationId && conversations.length > 0) {
      activeConversationId = conversations[0].id;
    }

    content.innerHTML = `
      <div id="peerpassChatContainer" class="peerpass-chat-modal ${activeConversationId ? 'has-active-thread' : ''}">
        <!-- LEFT PANE: CONVERSATIONS LIST -->
        <aside class="chat-sidebar" id="chatSidebar">
          <div class="chat-sidebar-header">
            <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px;">
              <div style="display: flex; align-items: center; gap: 8px;">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
                <h2 style="font-size: 19px; font-weight: 800; color: var(--ink); margin: 0;">Messages</h2>
              </div>
              <!-- Desktop / Mobile Close Button -->
              <button type="button" class="dialog-card-close-x" id="chatModalCloseBtn" aria-label="Close messages" style="position: static;">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </button>
            </div>

            <!-- Search Conversations Input -->
            <div class="chat-search-wrap" style="position: relative;">
              <span style="position: absolute; left: 10px; top: 50%; transform: translateY(-50%); color: var(--muted); pointer-events: none;">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
              </span>
              <input 
                type="search" 
                id="chatSearchInput" 
                placeholder="Search conversations..." 
                style="width: 100%; padding: 8px 10px 8px 32px; border-radius: 9px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font-size: 12.5px; outline: none;"
              >
            </div>
          </div>

          <!-- Conversations Scroll List -->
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

    document.getElementById('chatSearchInput')?.addEventListener('input', e => {
      renderConversationsList(e.target.value.trim().toLowerCase());
    });

    renderConversationsList();
    renderActiveThread();
  }

  // -------------------------------------------------------------
  // 6. RENDER CONVERSATIONS LIST (LEFT PANE)
  // -------------------------------------------------------------
  async function renderConversationsList(query = '') {
    const listEl = document.getElementById('chatConversationsList');
    if (!listEl) return;

    const user = window.peerPassGetCurrentUser ? window.peerPassGetCurrentUser() : null;

    if (conversations.length === 0) {
      listEl.innerHTML = `
        <div style="text-align: center; padding: 48px 16px; color: var(--muted);">
          <div style="width: 44px; height: 44px; border-radius: 50%; background: var(--mint); display: inline-flex; align-items: center; justify-content: center; margin-bottom: 10px; color: var(--muted);">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
          </div>
          <h4 style="font-size: 14.5px; font-weight: 800; color: var(--ink); margin: 0 0 4px;">No messages yet</h4>
          <p style="font-size: 12px; margin: 0; line-height: 1.4;">Click "Message" on any campus item to chat directly with the student lister.</p>
        </div>
      `;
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
      const counterpartId = isBuyer ? c.seller_id : c.buyer_id;

      // STRICT PRIVACY RULE: ONLY Show Name and Academic Year
      const counterpartName = esc(c.counterpart_name || (isBuyer ? 'Seller Peer' : 'Student Buyer'));
      const counterpartYear = esc(c.counterpart_year || '1st Year');
      const itemTitle = esc(c.item_title || 'Campus Item');
      const lastSnippet = esc(c.last_message || 'Chat started');
      const timeStr = formatChatTimestamp(c.updated_at);
      const hasUnread = Boolean(c.unread_count && c.unread_count > 0);

      return `
        <article class="chat-conv-item ${isActive ? 'active' : ''} ${hasUnread ? 'has-unread' : ''}" data-conv-id="${c.id}" tabindex="0" role="button">
          <!-- Item Thumbnail -->
          <div class="conv-item-avatar">
            ${c.item_photo ? `
              <img src="${c.item_photo}" alt="${itemTitle}" style="width: 100%; height: 100%; object-fit: cover;">
            ` : `
              <div style="width: 100%; height: 100%; background: #0f172a; color: #FFC900; display: flex; align-items: center; justify-content: center; font-size: 14px; font-weight: 800;">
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
  // 7. RENDER ACTIVE CHAT WINDOW (RIGHT PANE)
  // -------------------------------------------------------------
  async function renderActiveThread() {
    const pane = document.getElementById('chatMainPane');
    if (!pane) return;

    const user = window.peerPassGetCurrentUser ? window.peerPassGetCurrentUser() : null;
    const conv = conversations.find(c => c.id === activeConversationId);

    if (!conv) {
      pane.innerHTML = `
        <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100%; text-align: center; padding: 40px 20px; color: var(--muted);">
          <div style="width: 58px; height: 58px; border-radius: 50%; background: var(--mint); display: flex; align-items: center; justify-content: center; margin-bottom: 14px; color: var(--muted);">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
          </div>
          <h3 style="font-size: 16px; font-weight: 800; color: var(--ink); margin: 0 0 4px;">Select a conversation</h3>
          <p style="font-size: 12.5px; margin: 0; max-width: 280px; line-height: 1.45;">Choose a conversation from the left to view messages and discuss campus gear.</p>
        </div>
      `;
      return;
    }

    const isBuyer = conv.buyer_id === user?.id;
    const counterpartId = isBuyer ? conv.seller_id : conv.buyer_id;

    // Resolve counterpart profile ensuring strict privacy
    const counterpart = await resolvePrivacySafeProfile(counterpartId, conv.counterpart_name || 'MANIT Peer');
    conv.counterpart_name = counterpart.full_name;
    conv.counterpart_year = counterpart.academic_year;

    const counterpartName = esc(counterpart.full_name);
    const counterpartYear = esc(counterpart.academic_year);

    // Look up live item from marketplace listings for pinned context banner
    let liveItem = null;
    if (window.PeerPassMarketplace && typeof window.PeerPassMarketplace.getListings === 'function') {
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

        <!-- PINNED "ITEM CONTEXT BANNER" INSIDE REAL-TIME CHAT -->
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

        <!-- SCROLLABLE MESSAGES STREAM -->
        <div class="chat-messages-stream" id="chatMessagesStream">
          ${msgs.map(m => {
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
          <button type="button" class="chat-quick-chip" data-msg="👋 Hi, is this item still available?">Still available?</button>
          <button type="button" class="chat-quick-chip" data-msg="📍 Can we meet at Nescafe / SAC?">Meet at Nescafe?</button>
          <button type="button" class="chat-quick-chip" data-msg="🕒 What time works best for you today?">Free time today?</button>
          <button type="button" class="chat-quick-chip" data-msg="💵 Can you do a small discount?">Negotiate price</button>
          <button type="button" class="chat-quick-chip" data-msg="🤝 I am waiting at the handover location.">At meetup spot</button>
        </div>

        <!-- MESSAGE INPUT BAR -->
        <form class="chat-input-bar" id="chatInputForm">
          <input 
            type="text" 
            id="chatInputMessage" 
            placeholder="Type a message..." 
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

    // Send handler
    const form = document.getElementById('chatInputForm');
    const input = document.getElementById('chatInputMessage');
    form?.addEventListener('submit', async e => {
      e.preventDefault();
      const text = input?.value.trim();
      if (!text) return;
      input.value = '';
      await sendChatMessage(conv.id, text);
    });

    setTimeout(() => input?.focus(), 50);
  }

  // -------------------------------------------------------------
  // 8. SEND MESSAGE ENGINE & MULTI-TIER REALTIME BROADCAST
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
      created_at: newMsg.created_at
    };

    // 1. Supabase Realtime WebSocket broadcast
    try {
      if (liveChatBroadcastChannel) {
        liveChatBroadcastChannel.send({
          type: 'broadcast',
          event: 'new_chat_message',
          payload: payload
        });
      }
    } catch (e) {}

    // 2. BroadcastChannel across tabs
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        const bc = new BroadcastChannel('peerpass_chat_bus');
        bc.postMessage({ event: 'new_chat_message', payload });
      } catch (e) {}
    }

    // 3. LocalStorage cross-tab event
    try {
      localStorage.setItem('peerpass_live_chat_event', JSON.stringify({
        event: 'new_chat_message',
        payload: payload,
        timestamp: Date.now()
      }));
    } catch (e) {}

    // 4. Supabase Notifications row for recipient
    if (counterpartId && !String(counterpartId).startsWith('unknown')) {
      const sb = window.getSupabaseClient ? window.getSupabaseClient() : null;
      if (sb) {
        const isBuy = newMsg.content && newMsg.content.includes('[BUY_REQUEST]');
        sb.from('notifications').insert({
          user_id: counterpartId,
          type: isBuy ? 'buy_requested' : 'new_message',
          title: isBuy ? 'New Buy Request!' : `Message from ${senderName}`,
          body: isBuy ? `${senderName} sent a purchase request for "${conv?.item_title || 'your item'}".` : newMsg.content.substring(0, 80)
        }).then(() => {}).catch(() => {});
      }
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
      counterpartId = conv.buyer_id === user.id ? conv.seller_id : conv.buyer_id;
    }

    // Sort conversations
    conversations.sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at));

    saveLocalChatData();
    renderActiveThread();
    renderConversationsList();

    // Multi-tier instant real-time broadcast to recipient
    broadcastChatMessage(conversationId, newMsg, counterpartId, conv);

    // Persist to Supabase if connected
    const sb = window.getSupabaseClient ? window.getSupabaseClient() : null;
    if (sb && !conversationId.startsWith('conv_')) {
      try {
        await sb.from('messages').insert({
          conversation_id: conversationId,
          sender_id: user.id,
          content: contentText,
          created_at: newMsg.created_at,
          is_read: false
        });

        await sb.from('conversations').update({
          last_message: contentText,
          updated_at: newMsg.created_at
        }).eq('id', conversationId);
      } catch (err) {
        console.warn('Supabase message send notice:', err);
      }
    }
  }

  // -------------------------------------------------------------
  // 9. HELPERS & BADGES
  // -------------------------------------------------------------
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
    const total = getUnreadCount();
    const badges = document.querySelectorAll('#drawerMsgBadge, #messagesBadge, .chat-unread-badge');
    badges.forEach(b => {
      if (total > 0) {
        b.textContent = total > 9 ? '9+' : total;
        b.style.display = 'inline-flex';
      } else {
        b.style.display = 'none';
      }
    });
  }

  // Bind any Messages tab or header button triggers
  function bindChatTriggers() {
    document.querySelectorAll('#drawerTabMessages, #messagesButton, .messages-nav-link').forEach(btn => {
      btn.addEventListener('click', e => {
        e.preventDefault();
        openChatModal();
      });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindChatTriggers);
  } else {
    bindChatTriggers();
  }

  // Exports
  window.PeerPassChat = {
    openChatModal,
    openConversationForItem,
    getConversations: () => conversations,
    getUnreadCount
  };

})();
