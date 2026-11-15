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
 * 6. Cloud Persistence & Multi-Tier Real-Time Sync:
 *    - Permanent PostgreSQL cloud storage: 'conversations' & 'messages' tables in Supabase.
 *    - Full cloud sync on tab reopen, page load, window focus, and visibility change.
 *    - Supabase Realtime WebSocket broadcast channels ('peerpass_live_chat' + 'user_chat_<id>').
 *    - BroadcastChannel ('peerpass_chat_bus') + cross-tab localStorage event bus.
 *    - Pre-unlocked audio chime, native browser push alerts, and tab title flashing.
 * 
 * EXPORTS:
 * window.PeerPassChat = {
 *   openChatModal,
 *   openConversationForItem,
 *   getConversations,
 *   getUnreadCount,
 *   fetchRegisteredStudents,
 *   syncConversationsFromSupabase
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
  let cachedFallbackListingId = null;
  let isSendingMessage = false;
  const seenMessageIds = new Set();
  const seenContentFingerprints = new Map(); // key -> timestamp
  let lastChatChimeTime = 0;
  const conversationAliasMap = new Map(); // secondary_conversation_id -> primary_conversation_id

  // -------------------------------------------------------------
  // 1. HELPERS, UUID GENERATOR & STRING ESCAPING
  // -------------------------------------------------------------
  function generateUUID() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
      const r = Math.random() * 16 | 0, v = c === 'x' ? r : (r & 0x3 | 0x8);
      return v.toString(16);
    });
  }

  function isValidUUID(str) {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(str || ''));
  }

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

  async function getFallbackListingId() {
    if (cachedFallbackListingId && isValidUUID(cachedFallbackListingId)) {
      return cachedFallbackListingId;
    }
    const sb = window.getSupabaseClient ? window.getSupabaseClient() : null;
    if (sb) {
      try {
        const { data } = await sb.from('listings').select('id').limit(1).maybeSingle();
        if (data?.id && isValidUUID(data.id)) {
          cachedFallbackListingId = data.id;
          return cachedFallbackListingId;
        }
      } catch (e) {}
    }
    return 'd4bbaaea-f012-4269-b6aa-4083cd9367cb';
  }

  // -------------------------------------------------------------
  // 2. CONVERSATION DEDUPLICATION & PRODUCT HIGHLIGHT RESOLVER
  // ARCHITECTURE: 1 Person = 1 Chat Thread (No Duplicate Chats Per Item)
  // -------------------------------------------------------------
  function extractItemTitleFromMessages(msgs) {
    if (!Array.isArray(msgs)) return '';
    // Reverse scan to prioritize the most recently discussed product
    for (let i = msgs.length - 1; i >= 0; i--) {
      const text = msgs[i]?.content || '';
      const buyMatch = text.match(/\[BUY_REQUEST\]\s*(?:🛍️\s*)?Purchase Request for\s+([^\n•]+)/i);
      if (buyMatch && buyMatch[1]) return buyMatch[1].trim();
      const regMatch = text.match(/Regarding (?:📦\s*)?([^:\n]+):/i);
      if (regMatch && regMatch[1]) return regMatch[1].trim();
      const interestMatch = text.match(/interested in (?:buying your |borrowing your |your )([^.?\n(]+)/i);
      if (interestMatch && interestMatch[1]) return interestMatch[1].trim();
      const questionMatch = text.match(/question about your ([^.?\n(]+)/i);
      if (questionMatch && questionMatch[1]) return questionMatch[1].trim();
    }
    return '';
  }

  function extractAllItemTitlesFromMessages(msgs) {
    if (!Array.isArray(msgs)) return [];
    const titles = new Set();
    for (const m of msgs) {
      const text = m?.content || '';
      const buyMatch = text.match(/\[BUY_REQUEST\]\s*(?:🛍️\s*)?Purchase Request for\s+([^\n•]+)/i);
      if (buyMatch && buyMatch[1]) titles.add(buyMatch[1].trim());
      const regMatch = text.match(/Regarding (?:📦\s*)?([^:\n]+):/i);
      if (regMatch && regMatch[1]) titles.add(regMatch[1].trim());
      const interestMatch = text.match(/interested in (?:buying your |borrowing your |your )([^.?\n(]+)/i);
      if (interestMatch && interestMatch[1]) titles.add(interestMatch[1].trim());
      const questionMatch = text.match(/question about your ([^.?\n(]+)/i);
      if (questionMatch && questionMatch[1]) titles.add(questionMatch[1].trim());
    }
    return Array.from(titles);
  }

  function highlightProductsInText(rawText, activeTitle = '', allTitles = []) {
    if (!rawText) return '';
    let escaped = esc(rawText).replace(/\n/g, '<br>');

    const candidates = new Set();
    if (activeTitle && activeTitle !== 'Direct Chat' && activeTitle !== 'Campus Item' && activeTitle.trim().length >= 3) {
      candidates.add(activeTitle.trim());
    }
    if (Array.isArray(allTitles)) {
      allTitles.forEach(t => {
        if (t && t !== 'Direct Chat' && t !== 'Campus Item' && t.trim().length >= 3) {
          candidates.add(t.trim());
        }
      });
    }

    if (candidates.size === 0) return escaped;

    // Sort by length descending so longer compound titles match before substrings
    const sorted = Array.from(candidates).sort((a, b) => b.length - a.length);
    const pattern = sorted
      .map(t => esc(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('|');

    if (!pattern) return escaped;

    try {
      const regex = new RegExp(`(^|[^a-zA-Z0-9_])(${pattern})([^a-zA-Z0-9_]|$)`, 'gi');
      return escaped.replace(regex, (fullMatch, prefix, match, suffix) => {
        const badge = `<span class="chat-product-highlight"><svg class="chat-product-icon" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg><span>${match}</span></span>`;
        return `${prefix}${badge}${suffix}`;
      });
    } catch (e) {
      return escaped;
    }
  }

  function mergeAndDeduplicateConversations() {
    if (!Array.isArray(conversations) || conversations.length === 0) return;

    const user = window.peerPassGetCurrentUser ? window.peerPassGetCurrentUser() : null;
    const myId = user?.id ? String(user.id).toLowerCase() : '';
    const myName = (user?.user_metadata?.full_name || '').trim().toLowerCase();

    // 0. Eliminate true self-chats where user is chatting with themselves
    conversations = conversations.filter(c => {
      if (!c) return false;
      const bId = c.buyer_id ? String(c.buyer_id).toLowerCase() : '';
      const sId = c.seller_id ? String(c.seller_id).toLowerCase() : '';
      const cpId = c.counterpart_id ? String(c.counterpart_id).toLowerCase() : '';

      // If user is both buyer and seller, or user is counterpart and there is no other participant
      if (myId && bId === myId && sId === myId) return false;
      if (myId && cpId === myId && (!bId || bId === myId) && (!sId || sId === myId)) return false;
      return true;
    });

    // Gather listings pool to resolve item titles, images, and prices
    const allListings = (window.PeerPassMarketplace && typeof window.PeerPassMarketplace.getListings === 'function')
      ? window.PeerPassMarketplace.getListings()
      : [];
    let customListings = [];
    try {
      const raw = localStorage.getItem('peerpass_custom_listings');
      if (raw) customListings = JSON.parse(raw);
    } catch (e) {}
    let cachedListings = [];
    try {
      const raw = localStorage.getItem('peerpass_cached_listings');
      if (raw) cachedListings = JSON.parse(raw);
    } catch (e) {}
    const listingsPool = [...allListings, ...customListings, ...cachedListings];

    // 1. Resolve and normalize metadata for all conversations
    conversations.forEach(c => {
      const bId = c.buyer_id ? String(c.buyer_id).toLowerCase() : '';
      const sId = c.seller_id ? String(c.seller_id).toLowerCase() : '';
      let cpId = c.counterpart_id ? String(c.counterpart_id).toLowerCase() : '';

      // Fix counterpart if it was mistakenly set to the active user!
      if (myId && (cpId === myId || !cpId)) {
        if (bId && bId !== myId) {
          c.counterpart_id = c.buyer_id;
        } else if (sId && sId !== myId) {
          c.counterpart_id = c.seller_id;
        }
      } else if (!c.counterpart_id) {
        c.counterpart_id = (myId && bId === myId) ? c.seller_id : c.buyer_id;
      }

      // If counterpart name matches the current user or is a scholar number, fix it!
      const currentCpName = (c.counterpart_name || '').trim();
      const isScholarNum = /^\d+$/.test(currentCpName);
      const isMyName = myName && currentCpName.toLowerCase() === myName;
      if (isScholarNum || isMyName || !currentCpName) {
        const effectiveCpId = c.counterpart_id ? String(c.counterpart_id).toLowerCase() : '';
        const foundStudent = (registeredStudents || []).find(s => 
          (s.user_id && String(s.user_id).toLowerCase() === effectiveCpId) ||
          (effectiveCpId && s.user_id && String(s.user_id).toLowerCase().includes(effectiveCpId))
        );
        if (foundStudent && foundStudent.full_name && !/^\d+$/.test(foundStudent.full_name.trim())) {
          c.counterpart_name = foundStudent.full_name.trim();
          c.counterpart_year = formatStudyYearLabel(foundStudent.study_year);
        } else if (profilesCache[c.counterpart_id]?.full_name && !/^\d+$/.test(profilesCache[c.counterpart_id].full_name)) {
          c.counterpart_name = profilesCache[c.counterpart_id].full_name;
          c.counterpart_year = profilesCache[c.counterpart_id].academic_year || c.counterpart_year;
        } else {
          c.counterpart_name = 'Peer Student';
        }
      }

      // Try resolving item details if item_title is missing or generic 'Campus Item'
      if (!c.item_title || c.item_title === 'Campus Item') {
        if (c.item_id && c.item_id !== cachedFallbackListingId && c.item_id !== 'd4bbaaea-f012-4269-b6aa-4083cd9367cb') {
          const found = listingsPool.find(l => String(l.id).toLowerCase() === String(c.item_id).toLowerCase());
          if (found) {
            c.item_title = found.title || c.item_title;
            if (!c.item_photo && (found.image_url || found.photo)) {
              c.item_photo = found.image_url || found.photo;
            }
            if (!c.item_price && (found.selling_price || found.price)) {
              c.item_price = found.selling_price || found.price;
            }
          }
        }

        const msgs = messagesMap[c.id] || [];
        const extractedTitle = extractItemTitleFromMessages(msgs);
        if (extractedTitle) {
          c.item_title = extractedTitle;
        }

        if (!c.item_title || c.item_title === 'Campus Item') {
          if (!c.item_id || c.item_id === cachedFallbackListingId || c.item_id === 'd4bbaaea-f012-4269-b6aa-4083cd9367cb') {
            c.item_title = 'Direct Chat';
          }
        }
      }

      // If photo is still missing, search listings by title
      if (!c.item_photo && c.item_title && c.item_title !== 'Direct Chat' && c.item_title !== 'Campus Item') {
        const foundByTitle = listingsPool.find(l => l.title && l.title.trim().toLowerCase() === c.item_title.trim().toLowerCase());
        if (foundByTitle && (foundByTitle.image_url || foundByTitle.photo)) {
          c.item_photo = foundByTitle.image_url || foundByTitle.photo;
        }
      }
    });

    // Cross-conversation counterpart normalization:
    // If one conversation has counterpart_name (e.g. 'Rishabh') and has a valid counterpart_id,
    // backfill that counterpart_id into any other conversation with counterpart_name 'Rishabh'
    const nameToId = new Map();
    conversations.forEach(c => {
      const name = (c.counterpart_name || '').trim().toLowerCase();
      if (name && name !== 'peer student' && name !== 'student' && c.counterpart_id) {
        nameToId.set(name, c.counterpart_id);
      }
    });
    conversations.forEach(c => {
      const name = (c.counterpart_name || '').trim().toLowerCase();
      if ((!c.counterpart_id || (myId && String(c.counterpart_id).toLowerCase() === myId)) && nameToId.has(name)) {
        c.counterpart_id = nameToId.get(name);
      }
    });

    // 2. UNIFIED 1-ON-1 ARCHITECTURE: Group conversations STRICTLY by counterpart student
    // One person = One chat thread. No separate chats for different items.
    const groups = new Map();

    conversations.forEach(c => {
      let cpId = c.counterpart_id ? String(c.counterpart_id).toLowerCase() : '';
      if (!cpId) {
        if (myId && String(c.buyer_id).toLowerCase() === myId) {
          cpId = String(c.seller_id || '').toLowerCase();
        } else if (myId && String(c.seller_id).toLowerCase() === myId) {
          cpId = String(c.buyer_id || '').toLowerCase();
        }
      }
      const groupKey = cpId || (c.counterpart_name ? String(c.counterpart_name).trim().toLowerCase() : 'peer');
      if (!groups.has(groupKey)) {
        groups.set(groupKey, [c]);
      } else {
        groups.get(groupKey).push(c);
      }
    });

    // 3. Merge duplicate conversations within each counterpart group
    const deduplicated = [];

    for (const [groupKey, convList] of groups.entries()) {
      if (convList.length === 1) {
        const single = convList[0];
        const sMsgs = messagesMap[single.id] || [];
        const latestTitle = extractItemTitleFromMessages(sMsgs);
        if (latestTitle) {
          single.item_title = latestTitle;
          const found = listingsPool.find(l => l.title && l.title.trim().toLowerCase() === latestTitle.toLowerCase());
          if (found) {
            if (found.image_url || found.photo) single.item_photo = found.image_url || found.photo;
            if (found.selling_price || found.price) single.item_price = found.selling_price || found.price;
          }
        }
        deduplicated.push(single);
        continue;
      }

      // Prioritize valid cloud UUID, then newest timestamp
      convList.sort((a, b) => {
        const aIsUUID = isValidUUID(a.id) ? 1 : 0;
        const bIsUUID = isValidUUID(b.id) ? 1 : 0;
        if (aIsUUID !== bIsUUID) return bIsUUID - aIsUUID;

        return new Date(b.updated_at || 0) - new Date(a.updated_at || 0);
      });

      const primary = convList[0];
      const duplicates = convList.slice(1);

      if (!messagesMap[primary.id]) messagesMap[primary.id] = [];
      const primaryMsgs = messagesMap[primary.id];

      for (const dup of duplicates) {
        conversationAliasMap.set(dup.id, primary.id);

        if ((!primary.item_title || primary.item_title === 'Campus Item' || primary.item_title === 'Direct Chat') &&
            dup.item_title && dup.item_title !== 'Campus Item' && dup.item_title !== 'Direct Chat') {
          primary.item_title = dup.item_title;
        }
        if (!primary.item_photo && dup.item_photo) {
          primary.item_photo = dup.item_photo;
        }
        if (!primary.item_price && dup.item_price) {
          primary.item_price = dup.item_price;
        }
        if ((!primary.counterpart_name || primary.counterpart_name === 'Peer Student') && dup.counterpart_name && dup.counterpart_name !== 'Peer Student') {
          primary.counterpart_name = dup.counterpart_name;
        }
        if (!primary.counterpart_year && dup.counterpart_year) {
          primary.counterpart_year = dup.counterpart_year;
        }
        primary.unread_count = Math.max(primary.unread_count || 0, dup.unread_count || 0);

        // Merge all messages from duplicate thread into primary thread without losing any
        const dupMsgs = messagesMap[dup.id] || [];
        dupMsgs.forEach(dm => {
          const alreadyExists = primaryMsgs.some(pm =>
            (pm.id && dm.id && String(pm.id) === String(dm.id)) ||
            (String(pm.sender_id).toLowerCase() === String(dm.sender_id).toLowerCase() &&
             (pm.content || '').trim() === (dm.content || '').trim() &&
             Math.abs(new Date(pm.created_at || 0) - new Date(dm.created_at || 0)) < 60000)
          );
          if (!alreadyExists) {
            primaryMsgs.push({
              ...dm,
              conversation_id: primary.id
            });
            if (dm.id) seenMessageIds.add(String(dm.id));
          }
        });

        if (activeConversationId === dup.id) {
          activeConversationId = primary.id;
        }

        if (dup.id !== primary.id) {
          delete messagesMap[dup.id];
        }
      }

      primaryMsgs.sort((a, b) => new Date(a.created_at || 0) - new Date(b.created_at || 0));
      if (primaryMsgs.length > 0) {
        const lastMsg = primaryMsgs[primaryMsgs.length - 1];
        primary.last_message = lastMsg.content;
        primary.updated_at = lastMsg.created_at || primary.updated_at;
      }

      // Extract the most recently discussed item title from the combined message history
      const latestTitle = extractItemTitleFromMessages(primaryMsgs);
      if (latestTitle) {
        primary.item_title = latestTitle;
        const found = listingsPool.find(l => l.title && l.title.trim().toLowerCase() === latestTitle.toLowerCase());
        if (found) {
          if (found.image_url || found.photo) primary.item_photo = found.image_url || found.photo;
          if (found.selling_price || found.price) primary.item_price = found.selling_price || found.price;
        }
      }

      deduplicated.push(primary);
    }

    deduplicated.sort((a, b) => new Date(b.updated_at || 0) - new Date(a.updated_at || 0));
    conversations = deduplicated;
    saveLocalChatData();
  }

  // -------------------------------------------------------------
  // 3. PERSISTENCE (LOCAL STORAGE CACHE)
  // -------------------------------------------------------------
  function loadLocalChatData() {
    try {
      const rawC = localStorage.getItem(STORAGE_CONVERSATIONS);
      if (rawC) conversations = JSON.parse(rawC);
      if (!Array.isArray(conversations)) conversations = [];

      const rawM = localStorage.getItem(STORAGE_MESSAGES);
      if (rawM) messagesMap = JSON.parse(rawM);
      if (typeof messagesMap !== 'object' || messagesMap === null) messagesMap = {};
      Object.values(messagesMap).forEach(msgs => {
        if (Array.isArray(msgs)) {
          msgs.forEach(m => {
            if (m && m.id) seenMessageIds.add(String(m.id));
          });
        }
      });

      const rawS = localStorage.getItem(STORAGE_STUDENTS);
      if (rawS) registeredStudents = JSON.parse(rawS);
      if (!Array.isArray(registeredStudents)) registeredStudents = [];

      mergeAndDeduplicateConversations();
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
  // 3. ZERO-LATENCY AUDIO CHIME & BACKGROUND NOTIFICATIONS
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
    // Automatically sync latest cloud messages when returning to tab
    syncConversationsFromSupabase();
  });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      syncConversationsFromSupabase();
    }
  });

  // -------------------------------------------------------------
  // SERVICE WORKER PERSISTENT SYNC (FOR BACKGROUND NOTIFICATIONS)
  // -------------------------------------------------------------
  function syncUserWithServiceWorker() {
    const user = window.peerPassGetCurrentUser ? window.peerPassGetCurrentUser() : null;
    if (!user?.id || !('serviceWorker' in navigator)) return;

    const payload = {
      type: 'PEERPASS_USER_SYNC',
      userId: user.id,
      supabaseUrl: window.PEERPASS_SUPABASE_URL || 'https://spambtycfsinmwgkiavz.supabase.co',
      supabaseKey: window.PEERPASS_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_jsqES7jKFis35WG9oCpBgg_oooRaKAs'
    };

    if (navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage(payload);
    }
    navigator.serviceWorker.ready.then(reg => {
      if (reg.active) {
        reg.active.postMessage(payload);
      }
      if ('periodicSync' in reg) {
        reg.periodicSync.register('peerpass-unread-check', {
          minInterval: 60 * 1000
        }).catch(() => {});
      }
    }).catch(() => {});
  }

  // Deduplication cache to guarantee notifications fire strictly once per message
  const seenNotificationFingerprints = new Map();

  // Native Device Push & Alert (Zero Vibration, Single Delivery Guarantee)
  async function showNativeChatBrowserNotification(senderName, snippet, conversationId) {
    const cleanSnippet = (snippet || 'New campus message').replace(/\[BUY_REQUEST\]/g, '🛍️ Purchase: ').trim();
    const notifKey = `${conversationId || 'general'}_${senderName}_${cleanSnippet}`;
    const now = Date.now();
    const lastTime = seenNotificationFingerprints.get(notifKey);

    // Strictly send notification only a single time (prevent 2-3 duplicate bursts across channels)
    if (lastTime && (now - lastTime < 7000)) {
      return;
    }
    seenNotificationFingerprints.set(notifKey, now);
    if (seenNotificationFingerprints.size > 150) {
      for (const [k, ts] of seenNotificationFingerprints.entries()) {
        if (now - ts > 15000) seenNotificationFingerprints.delete(k);
      }
    }

    if (document.hidden) {
      flashChatTabTitle(`Message from ${senderName}`);
    }

    const title = `💬 ${senderName}`;
    const tag = `peerpass_chat_${conversationId || 'msg'}`;

    const options = {
      body: cleanSnippet,
      icon: '/assets/icons/icon-192.png',
      badge: '/assets/icons/icon-72.png',
      vibrate: [], // Zero vibration per user requirement
      tag: tag,
      renotify: false,
      requireInteraction: false,
      silent: false,
      data: {
        conversation_id: conversationId,
        url: `/?chat=${conversationId}`
      },
      actions: [
        { action: 'open_chat', title: 'Reply' },
        { action: 'dismiss', title: 'Dismiss' }
      ]
    };

    // 1. Prefer Service Worker registration (native Android & Desktop OS push tray integration)
    if ('serviceWorker' in navigator) {
      try {
        const reg = await navigator.serviceWorker.ready;
        if (reg && typeof reg.showNotification === 'function') {
          await reg.showNotification(title, options);
          return;
        }
      } catch (err) {}
    }

    // 2. Standard Notification constructor fallback
    try {
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        const notif = new Notification(title, {
          body: cleanSnippet,
          icon: '/assets/icons/icon-192.png',
          badge: '/assets/icons/icon-72.png',
          vibrate: [],
          tag: tag,
          renotify: false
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
      const now = Date.now();
      if (now - lastChatChimeTime < 700) return; // Prevent duplicate chime bursts within 700ms
      lastChatChimeTime = now;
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
  // 5. CAMPUS STUDENTS DIRECTORY & ACTIVE USER EXCLUSION
  // -------------------------------------------------------------
  function getCampusStudents(query = '') {
    const user = window.peerPassGetCurrentUser ? window.peerPassGetCurrentUser() : null;
    const myId = user?.id ? String(user.id).toLowerCase().trim() : '';
    const myEmail = user?.email ? String(user.email).toLowerCase().trim() : '';

    // Strictly exclude the active logged-in user by ID and MANIT email
    let list = (registeredStudents || []).filter(s => {
      if (!s) return false;
      const sId = s.user_id ? String(s.user_id).toLowerCase().trim() : '';
      const sEmail = (s.manit_email || s.email) ? String(s.manit_email || s.email).toLowerCase().trim() : '';
      if (myId && sId === myId) return false;
      if (myEmail && sEmail && sEmail === myEmail) return false;
      return true;
    });

    // Deduplicate students by user_id and full_name
    const seen = new Set();
    list = list.filter(s => {
      const key = (s.user_id ? String(s.user_id).toLowerCase() : '') || (s.full_name ? s.full_name.toLowerCase().trim() : '');
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    const q = (query || '').toLowerCase().trim();
    if (q) {
      list = list.filter(s =>
        (s.full_name && s.full_name.toLowerCase().includes(q)) ||
        (s.branch && s.branch.toLowerCase().includes(q)) ||
        (s.hostel && s.hostel.toLowerCase().includes(q))
      );
    }
    return list;
  }

  function updateStudentsBadge() {
    const students = getCampusStudents();
    const studentsBadge = document.getElementById('chatTabStudentsBadge');
    if (studentsBadge) {
      studentsBadge.textContent = String(students.length || '0');
    }
  }

  async function fetchRegisteredStudents(force = false) {
    if (registeredStudents.length > 0 && !force) {
      updateStudentsBadge();
      return registeredStudents;
    }

    isLoadingStudents = true;
    const sb = window.getSupabaseClient ? window.getSupabaseClient() : null;

    try {
      if (sb) {
        const { data, error } = await sb
          .from('student_profiles')
          .select('*')
          .order('full_name', { ascending: true });

        if (!error && Array.isArray(data)) {
          registeredStudents = data;
          try {
            localStorage.setItem(STORAGE_STUDENTS, JSON.stringify(registeredStudents));
          } catch (e) {}
        }
      }

      // Merge any listing sellers who may not be in student_profiles yet
      let allListings = [];
      if (window.PeerPassMarketplace && typeof window.PeerPassMarketplace.getListings === 'function') {
        allListings = window.PeerPassMarketplace.getListings();
      }
      try {
        const custom = JSON.parse(localStorage.getItem('peerpass_custom_listings') || '[]');
        if (Array.isArray(custom)) allListings = [...allListings, ...custom];
      } catch (e) {}
      try {
        const cached = JSON.parse(localStorage.getItem('peerpass_cached_listings') || '[]');
        if (Array.isArray(cached)) allListings = [...allListings, ...cached];
      } catch (e) {}

      allListings.forEach(l => {
        if (l.user_id && !registeredStudents.some(s => String(s.user_id).toLowerCase() === String(l.user_id).toLowerCase())) {
          let sellerName = (l.owner_name && !/^\d+$/.test(String(l.owner_name).trim())) ? l.owner_name.trim() : 'Verified Student';
          registeredStudents.push({
            user_id: l.user_id,
            full_name: sellerName,
            branch: 'Engineering',
            study_year: 1,
            verification_status: 'verified'
          });
        }
      });
    } catch (err) {
      console.warn('Fetch registered students error:', err);
    } finally {
      isLoadingStudents = false;
    }

    updateStudentsBadge();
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
          if (u && String(payload.counterpart_id).toLowerCase() === String(u.id).toLowerCase()) {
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
              syncConversationsFromSupabase();
            }
          })
          .subscribe();

        // 4. Postgres messages table changes
        sb.channel('realtime:chat_messages_' + user.id)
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
          if (user && String(e.data.payload.counterpart_id).toLowerCase() === String(user.id).toLowerCase()) {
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
          if (user && String(data.payload.counterpart_id).toLowerCase() === String(user.id).toLowerCase()) {
            handleIncomingRealtimeMessage(data.payload);
          }
        }
      } catch (err) {}
    }
  });

  // -------------------------------------------------------------
  // 7. INCOMING MESSAGE HANDLER (UNIFIED 1-ON-1 THREAD ROUTING)
  // -------------------------------------------------------------
  function handleIncomingRealtimeMessage(payload, senderProfile = null) {
    if (!payload) return;
    const user = window.peerPassGetCurrentUser ? window.peerPassGetCurrentUser() : null;

    const msg = payload.message || payload;
    const rawConvId = payload.conversation_id || msg.conversation_id;
    if (!msg || !rawConvId) return;

    // Resolve conversation ID through alias map if needed
    const resolvedConvId = conversationAliasMap.get(rawConvId) || rawConvId;

    // Never process or notify for messages sent by the active user
    const myId = user?.id ? String(user.id).toLowerCase() : '';
    const senderId = msg.sender_id ? String(msg.sender_id).toLowerCase() : '';
    if (myId && senderId && myId === senderId) return;

    // 1. Check if this exact message ID was already processed
    const msgIdStr = msg.id ? String(msg.id) : '';
    if (msgIdStr && seenMessageIds.has(msgIdStr)) {
      return; // Already processed, ignore redundant realtime broadcast
    }

    // 2. Find existing 1-on-1 conversation with this counterpart student
    let conv = conversations.find(c => {
      if (c.id === resolvedConvId || c.id === rawConvId) return true;
      if (conversationAliasMap.get(c.id) === resolvedConvId) return true;
      const cpId = c.counterpart_id ? String(c.counterpart_id).toLowerCase() : '';
      if (senderId && cpId === senderId) return true;
      const bId = c.buyer_id ? String(c.buyer_id).toLowerCase() : '';
      const sId = c.seller_id ? String(c.seller_id).toLowerCase() : '';
      if (senderId && (bId === senderId || sId === senderId)) return true;
      return false;
    });

    const targetConvId = conv?.id || resolvedConvId;
    if (rawConvId !== targetConvId) {
      conversationAliasMap.set(rawConvId, targetConvId);
    }
    msg.conversation_id = targetConvId;

    // 3. Check content fingerprint to debounce bursts across multiple WebSocket channels
    const cleanContent = (msg.content || '').trim();
    const contentKey = `${targetConvId}_${senderId}_${cleanContent}`;
    const lastSeenTime = seenContentFingerprints.get(contentKey);
    const now = Date.now();
    if (lastSeenTime && (now - lastSeenTime < 4000)) {
      if (msgIdStr) seenMessageIds.add(msgIdStr);
      return; // Duplicate message burst across channels, skip safely
    }

    if (!messagesMap[targetConvId]) {
      messagesMap[targetConvId] = [];
    }

    // 4. Check existing messages in thread to avoid duplicates
    const alreadyExistsInMap = messagesMap[targetConvId].some(m => 
      (m.id && msg.id && String(m.id) === String(msg.id)) ||
      (String(m.sender_id).toLowerCase() === senderId && 
       (m.content || '').trim() === cleanContent && 
       Math.abs(new Date(m.created_at || now) - new Date(msg.created_at || now)) < 4000)
    );

    if (alreadyExistsInMap) {
      if (msgIdStr) seenMessageIds.add(msgIdStr);
      return; // Already present in local store
    }

    // Mark as seen in deduplication sets
    if (msgIdStr) seenMessageIds.add(msgIdStr);
    seenContentFingerprints.set(contentKey, now);
    if (seenContentFingerprints.size > 200) {
      for (const [k, ts] of seenContentFingerprints.entries()) {
        if (now - ts > 10000) seenContentFingerprints.delete(k);
      }
    }

    messagesMap[targetConvId].push(msg);
    messagesMap[targetConvId].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));

    const senderName = payload.sender_name || senderProfile?.full_name || 'MANIT Student';
    const senderYear = payload.sender_year || senderProfile?.academic_year || 'Student';

    if (!conv) {
      conv = {
        id: targetConvId,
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
      if (payload.item_title && payload.item_title !== 'Direct Chat' && payload.item_title !== 'Campus Item') {
        conv.item_title = payload.item_title;
        if (payload.item_photo) conv.item_photo = payload.item_photo;
        if (payload.item_price) conv.item_price = payload.item_price;
        if (payload.item_id) conv.item_id = payload.item_id;
      }
      if (activeConversationId !== targetConvId) {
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
      if (activeConversationId === targetConvId) {
        renderActiveThread();
      }
    }

    if (user && senderId && senderId !== myId) {
      playChatChime();
      showIncomingChatToast(msg, { full_name: senderName, academic_year: senderYear });
      const snippet = (msg.content || '').replace(/\[BUY_REQUEST\]/g, '🛍️ Purchase: ').substring(0, 80);
      showNativeChatBrowserNotification(senderName, snippet, targetConvId);
    }
  }

  // -------------------------------------------------------------
  // 8. FULL CLOUD SYNC: CONVERSATIONS & ALL MESSAGES FROM SUPABASE
  // -------------------------------------------------------------
  async function syncConversationsFromSupabase() {
    const user = window.peerPassGetCurrentUser ? window.peerPassGetCurrentUser() : null;
    const sb = window.getSupabaseClient ? window.getSupabaseClient() : null;
    if (!sb || !user?.id) return;

    try {
      // 1. Query all conversations involving this user
      const { data: dbConvs, error: convErr } = await sb
        .from('conversations')
        .select('*')
        .or(`buyer_id.eq.${user.id},seller_id.eq.${user.id}`)
        .order('updated_at', { ascending: false });

      if (!convErr && Array.isArray(dbConvs) && dbConvs.length > 0) {
        const convIds = dbConvs.map(c => c.id).filter(isValidUUID);

        // 2. Fetch all messages belonging to these conversations from the cloud
        if (convIds.length > 0) {
          const { data: dbMsgs, error: msgErr } = await sb
            .from('messages')
            .select('*')
            .in('conversation_id', convIds)
            .order('created_at', { ascending: true });

          if (!msgErr && Array.isArray(dbMsgs)) {
            dbMsgs.forEach(m => {
              const cId = m.conversation_id;
              if (!messagesMap[cId]) messagesMap[cId] = [];
              const exists = messagesMap[cId].some(ex => 
                (ex.id && m.id && String(ex.id) === String(m.id)) ||
                (String(ex.sender_id).toLowerCase() === String(m.sender_id).toLowerCase() &&
                 (ex.content || '').trim() === (m.content || '').trim() &&
                 Math.abs(new Date(ex.created_at) - new Date(m.created_at)) < 4000)
              );
              if (!exists) {
                messagesMap[cId].push({
                  id: m.id,
                  conversation_id: cId,
                  sender_id: m.sender_id,
                  content: m.content,
                  created_at: m.created_at,
                  is_read: m.is_read
                });
                seenMessageIds.add(String(m.id));
              }
            });

            // Sort each thread's messages chronologically
            Object.keys(messagesMap).forEach(cId => {
              messagesMap[cId].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
            });
          }
        }

        // 3. Merge conversations with local store
        for (const dbC of dbConvs) {
          const isBuyer = String(dbC.buyer_id) === String(user.id);
          const counterpartId = isBuyer ? dbC.seller_id : dbC.buyer_id;
          const profile = await resolvePrivacySafeProfile(counterpartId);

          const msgsForThisConv = messagesMap[dbC.id] || [];
          const lastMsgObj = msgsForThisConv[msgsForThisConv.length - 1];
          const lastMessageText = lastMsgObj ? lastMsgObj.content : (dbC.last_message || '');
          const unreadMsgs = msgsForThisConv.filter(m => m.sender_id !== user.id && !m.is_read).length;

          const localIdx = conversations.findIndex(c => 
            c.id === dbC.id || 
            (c.counterpart_id && String(c.counterpart_id) === String(counterpartId) && !isValidUUID(c.id))
          );

          let resolvedItemTitle = null;
          let resolvedItemPhoto = '';
          let resolvedItemPrice = 0;

          // 1. Check if local conversation already has a specific item title & photo
          if (localIdx >= 0) {
            const existingLoc = conversations[localIdx];
            if (existingLoc.item_title && existingLoc.item_title !== 'Campus Item') {
              resolvedItemTitle = existingLoc.item_title;
            }
            if (existingLoc.item_photo) {
              resolvedItemPhoto = existingLoc.item_photo;
            }
            if (existingLoc.item_price) {
              resolvedItemPrice = existingLoc.item_price;
            }
          }

          // 2. If not resolved, search in marketplace listings by item_id
          if (!resolvedItemTitle && dbC.item_id) {
            let allListings = [];
            if (window.PeerPassMarketplace && typeof window.PeerPassMarketplace.getListings === 'function') {
              allListings = window.PeerPassMarketplace.getListings();
            }
            const found = allListings.find(l => String(l.id).toLowerCase() === String(dbC.item_id).toLowerCase());
            if (found) {
              resolvedItemTitle = found.title;
              resolvedItemPhoto = found.image_url || found.photo || '';
              resolvedItemPrice = found.selling_price || found.price || 0;
            }
          }

          // 3. If still not resolved, try extracting title from messages
          if (!resolvedItemTitle) {
            const extracted = extractItemTitleFromMessages(msgsForThisConv);
            if (extracted) resolvedItemTitle = extracted;
          }

          if (!resolvedItemTitle) {
            resolvedItemTitle = dbC.item_id ? 'Campus Item' : 'Direct Chat';
          }

          const mergedConv = {
            id: dbC.id,
            item_id: dbC.item_id || null,
            buyer_id: dbC.buyer_id,
            seller_id: dbC.seller_id,
            counterpart_id: counterpartId,
            counterpart_name: profile.full_name,
            counterpart_year: profile.academic_year,
            item_title: resolvedItemTitle,
            item_photo: resolvedItemPhoto,
            item_price: resolvedItemPrice,
            last_message: lastMessageText,
            updated_at: dbC.updated_at || new Date().toISOString(),
            unread_count: unreadMsgs
          };

          if (localIdx >= 0) {
            // Migrate messages from non-UUID local ID if needed
            const oldId = conversations[localIdx].id;
            if (oldId !== dbC.id && messagesMap[oldId]) {
              const targetList = messagesMap[dbC.id] || [];
              messagesMap[oldId].forEach(oldM => {
                const alreadyExists = targetList.some(ex => 
                  (ex.id && oldM.id && String(ex.id) === String(oldM.id)) ||
                  (String(ex.sender_id).toLowerCase() === String(oldM.sender_id).toLowerCase() &&
                   (ex.content || '').trim() === (oldM.content || '').trim() &&
                   Math.abs(new Date(ex.created_at) - new Date(oldM.created_at)) < 4000)
                );
                if (!alreadyExists) {
                  targetList.push({ ...oldM, conversation_id: dbC.id });
                }
              });
              messagesMap[dbC.id] = targetList.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
              delete messagesMap[oldId];
            }
            conversations[localIdx] = { ...conversations[localIdx], ...mergedConv };
          } else {
            conversations.push(mergedConv);
          }
        }

        // Comprehensive deduplication: merges duplicate student/item rows safely
        mergeAndDeduplicateConversations();
        updateUnreadBadges();

        const chatDialog = document.getElementById('appDialog');
        if (chatDialog?.open && chatDialog.classList.contains('is-chat-mode')) {
          if (currentSidebarTab === 'chats') renderConversationsList();
          if (activeConversationId) renderActiveThread();
        }
      }
    } catch (err) {
      console.warn('Supabase full chat sync notice:', err);
    }
  }

  // -------------------------------------------------------------
  // 9. PERSISTENT CONVERSATION RESOLVER (GET OR INSERT DB ROW)
  // -------------------------------------------------------------
  async function getOrCreateCloudConversation(buyerId, sellerId, itemId = null, initialText = '') {
    const sb = window.getSupabaseClient ? window.getSupabaseClient() : null;
    if (!sb || !buyerId || !sellerId) return null;

    try {
      // 1. Check existing in Supabase (1-on-1 between buyer and seller, regardless of specific item)
      let query = sb.from('conversations').select('*');
      query = query.or(`and(buyer_id.eq.${buyerId},seller_id.eq.${sellerId}),and(buyer_id.eq.${sellerId},seller_id.eq.${buyerId})`);

      const { data: existingList } = await query.order('updated_at', { ascending: false }).limit(1);
      const existing = (Array.isArray(existingList) && existingList.length > 0) ? existingList[0] : null;
      if (existing?.id && isValidUUID(existing.id)) {
        if (itemId && isValidUUID(itemId) && existing.item_id !== itemId) {
          sb.from('conversations').update({ item_id: itemId, updated_at: new Date().toISOString() }).eq('id', existing.id).then(() => {}).catch(() => {});
          existing.item_id = itemId;
        }
        return existing;
      }

      // 2. Prepare listing ID if required by DB schema foreign key
      let listingId = (itemId && isValidUUID(itemId)) ? itemId : null;
      if (!listingId) {
        listingId = await getFallbackListingId();
      }

      const newConvId = generateUUID();
      const insertPayload = {
        id: newConvId,
        item_id: listingId,
        buyer_id: buyerId,
        seller_id: sellerId,
        last_message: initialText || '',
        updated_at: new Date().toISOString()
      };

      const { data: created, error } = await sb.from('conversations').insert(insertPayload).select().maybeSingle();
      if (!error && created?.id) {
        return created;
      }

      // 3. If duplicate key conflict or insert rejected, fetch the existing conversation
      if (error && (error.code === '23505' || error.message?.includes('duplicate key') || error.code === '409')) {
        const { data: retryList } = await sb.from('conversations').select('*')
          .or(`and(buyer_id.eq.${buyerId},seller_id.eq.${sellerId}),and(buyer_id.eq.${sellerId},seller_id.eq.${buyerId})`)
          .order('updated_at', { ascending: false }).limit(1);
        if (Array.isArray(retryList) && retryList.length > 0) return retryList[0];
      }
    } catch (err) {
      console.warn('Cloud conversation creation notice:', err);
    }

    return null;
  }

  // -------------------------------------------------------------
  // 10. START DIRECT CONVERSATION WITH REGISTERED STUDENT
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

    const myId = String(user.id).toLowerCase();
    const studentId = String(student.user_id).toLowerCase();

    // Self-chat guard
    if (myId === studentId) {
      if (typeof window.toast === 'function') {
        window.toast('You cannot message yourself.', 'info');
      }
      return;
    }

    // Merge duplicates first to ensure clean state
    mergeAndDeduplicateConversations();

    // Check if 1-on-1 conversation already exists locally with this student
    let conv = conversations.find(c => {
      const isPeer = (c.counterpart_id && String(c.counterpart_id).toLowerCase() === studentId) ||
                     (String(c.buyer_id).toLowerCase() === myId && String(c.seller_id).toLowerCase() === studentId) ||
                     (String(c.seller_id).toLowerCase() === myId && String(c.buyer_id).toLowerCase() === studentId);
      return isPeer;
    });

    // Ensure conversation exists in Supabase Cloud Database with valid UUID
    const cloudConv = await getOrCreateCloudConversation(user.id, student.user_id, null, '');
    const realConvId = cloudConv?.id || conv?.id || generateUUID();

    if (!conv) {
      const yearLabel = formatStudyYearLabel(student.study_year);
      conv = {
        id: realConvId,
        item_id: cloudConv?.item_id || null,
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
      if (!messagesMap[realConvId]) messagesMap[realConvId] = [];
      saveLocalChatData();
    } else if (conv.id !== realConvId) {
      // Migrate non-UUID ID to Cloud UUID
      const oldId = conv.id;
      conversationAliasMap.set(oldId, realConvId);
      conv.id = realConvId;
      if (messagesMap[oldId]) {
        messagesMap[realConvId] = messagesMap[oldId];
        delete messagesMap[oldId];
      }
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
  }

  // -------------------------------------------------------------
  // 11. INITIATE / OPEN CONVERSATION FOR ITEM (BUY & MESSAGE FLOW)
  // ARCHITECTURE: Uses the 1 Unified Conversation with the Seller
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
    const myId = String(user.id || '').toLowerCase();

    // Identify counterpart: if I am seller, counterpart is buyer. If I am buyer, counterpart is seller.
    let sellerId = String(item.user_id || item.seller_id || '').toLowerCase();
    let buyerId = myId;
    let counterpartId = sellerId;

    if (item.buyer_id && String(item.buyer_id).toLowerCase() !== myId) {
      counterpartId = String(item.buyer_id).toLowerCase();
      sellerId = myId;
      buyerId = counterpartId;
    }

    // Self-Buy & Self-Chat Prevention Guard
    if (myId && counterpartId && myId === counterpartId) {
      if (typeof window.toast === 'function') {
        window.toast('You listed this item. You cannot chat with yourself.', 'info');
      }
      return;
    }

    const isOwner = (item.user_id && String(item.user_id).toLowerCase() === myId) ||
      (window.PeerPassMarketplace && typeof window.PeerPassMarketplace.isItemOwner === 'function' && window.PeerPassMarketplace.isItemOwner(item));
    if (isOwner && (!item.buyer_id || String(item.buyer_id).toLowerCase() === myId)) {
      if (typeof window.toast === 'function') {
        window.toast('You listed this item. You cannot chat with yourself.', 'info');
      }
      return;
    }

    // Merge duplicates first to ensure clean state
    mergeAndDeduplicateConversations();

    // Look for ANY existing 1-on-1 conversation with this counterpart student
    let conv = conversations.find(c => {
      const cCpId = c.counterpart_id ? String(c.counterpart_id).toLowerCase() : '';
      if (counterpartId && cCpId === counterpartId) return true;
      const cBuyer = c.buyer_id ? String(c.buyer_id).toLowerCase() : '';
      const cSeller = c.seller_id ? String(c.seller_id).toLowerCase() : '';
      if (counterpartId && (cBuyer === counterpartId || cSeller === counterpartId)) return true;
      if (cBuyer === myId && cSeller === counterpartId) return true;
      if (cBuyer === counterpartId && cSeller === myId) return true;
      return false;
    });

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

    // Ensure conversation exists in Supabase Cloud Database with valid UUID
    const cloudConv = await getOrCreateCloudConversation(buyerId, sellerId, itemId, initialMessageContent);
    const realConvId = cloudConv?.id || conv?.id || generateUUID();

    if (conv) {
      if (conv.id !== realConvId) {
        const oldId = conv.id;
        conversationAliasMap.set(oldId, realConvId);
        conv.id = realConvId;
        if (messagesMap[oldId]) {
          messagesMap[realConvId] = messagesMap[oldId];
          delete messagesMap[oldId];
        }
        saveLocalChatData();
      }

      // Update active product details on the unified 1-on-1 thread
      conv.item_id = itemId || conv.item_id;
      conv.item_title = item.title;
      if (item.image_url || item.photo) conv.item_photo = item.image_url || item.photo;
      if (buyPrice) conv.item_price = buyPrice;
      if (item.condition) conv.item_condition = item.condition;

      saveLocalChatData();

      activeConversationId = conv.id;
      currentSidebarTab = 'chats';
      openChatModal();

      if (mode === 'buy_request' && buyDetails) {
        await sendChatMessage(conv.id, initialMessageContent);
      } else {
        const threadMsgs = messagesMap[conv.id] || [];
        const lastMsg = threadMsgs[threadMsgs.length - 1];
        const itemLower = (item.title || '').toLowerCase().trim();
        const alreadyInquiredRecently = lastMsg &&
          String(lastMsg.sender_id).toLowerCase() === myId &&
          (Date.now() - new Date(lastMsg.created_at).getTime() < 45000) &&
          lastMsg.content.toLowerCase().includes(itemLower);

        if (!alreadyInquiredRecently) {
          await sendChatMessage(conv.id, initialMessageContent);
        }
      }
      return;
    }

    // Resolve counterpart profile (seller)
    const counterpartProfile = await resolvePrivacySafeProfile(sellerId, item.owner_name || 'Verified Student');

    conv = {
      id: realConvId,
      item_id: cloudConv?.item_id || itemId,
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
      id: generateUUID(),
      conversation_id: realConvId,
      sender_id: buyerId,
      content: initialMessageContent,
      created_at: new Date().toISOString(),
      is_read: false
    };

    seenMessageIds.add(String(initialMsg.id));
    const initKey = `${realConvId}_${String(buyerId).toLowerCase()}_${initialMessageContent.trim()}`;
    seenContentFingerprints.set(initKey, Date.now());

    if (!messagesMap[realConvId]) messagesMap[realConvId] = [];
    if (!messagesMap[realConvId].some(m => m.content === initialMessageContent)) {
      messagesMap[realConvId].push(initialMsg);
    }
    saveLocalChatData();

    // Broadcast initial message
    broadcastChatMessage(realConvId, initialMsg, sellerId, conv);

    // Persist initial message to Supabase
    const sb = window.getSupabaseClient ? window.getSupabaseClient() : null;
    if (sb && isValidUUID(realConvId)) {
      sb.from('messages').insert({
        id: initialMsg.id,
        conversation_id: realConvId,
        sender_id: buyerId,
        content: initialMessageContent,
        created_at: initialMsg.created_at,
        is_read: false
      }).then(() => {}).catch(() => {});
    }

    activeConversationId = conv.id;
    currentSidebarTab = 'chats';
    openChatModal();
  }

  // -------------------------------------------------------------
  // 12. OPEN CHAT MODAL & SHELL
  // -------------------------------------------------------------
  function openChatModal(targetConvId = null) {
    const user = window.peerPassGetCurrentUser ? window.peerPassGetCurrentUser() : null;
    const dialog = document.getElementById('appDialog');
    const content = document.getElementById('dialogContent');
    if (!dialog || !content) return;

    if (!user) {
      if (typeof window.toast === 'function') {
        window.toast('Please sign in to view your messages.');
      }
      if (window.peerPassRequireAuth) {
        window.peerPassRequireAuth(() => openChatModal(targetConvId));
      }
      return;
    }

    dialog.classList.remove('is-auth-mode');
    dialog.classList.remove('is-item-detail-mode');
    dialog.classList.remove('is-listing-form-mode');
    dialog.classList.add('is-chat-mode');

    // Handle direct target conversation selection
    if (targetConvId) {
      activeConversationId = targetConvId;
      currentSidebarTab = 'chats';
      const targetConv = conversations.find(c => c.id === targetConvId);
      if (targetConv) targetConv.unread_count = 0;
    } else if (conversations.length > 0) {
      if (!activeConversationId) activeConversationId = conversations[0].id;
    } else {
      currentSidebarTab = 'students';
    }

    const needsNotifPermission = (typeof Notification !== 'undefined' && Notification.permission === 'default');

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

            <!-- Segmented Control: Recent vs Campus Students -->
            <div class="chat-sidebar-tabs">
              <button type="button" class="chat-tab-btn ${currentSidebarTab === 'chats' ? 'active' : ''}" id="chatTabChats">
                <span>Recent</span>
                <span class="chat-tab-badge" id="chatTabChatsBadge">${conversations.length}</span>
              </button>
              <button type="button" class="chat-tab-btn ${currentSidebarTab === 'students' ? 'active' : ''}" id="chatTabStudents">
                <span>Campus Students</span>
                <span class="chat-tab-badge" id="chatTabStudentsBadge">${getCampusStudents().length || ''}</span>
              </button>
            </div>

            <!-- Notification Opt-in Prompt -->
            ${needsNotifPermission ? `
              <div class="chat-notif-optin-banner" id="chatNotifOptInBanner">
                <div style="display: flex; align-items: center; gap: 8px; overflow: hidden; flex: 1;">
                  <span style="font-size: 14px;">🔔</span>
                  <span style="font-size: 11.5px; font-weight: 700; color: var(--ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">Enable chat notifications</span>
                </div>
                <button type="button" class="btn-chat-optin-enable" id="btnChatOptInEnable">Enable</button>
              </div>
            ` : ''}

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

    // WhatsApp-Style Notification Opt-in Click Handler
    document.getElementById('btnChatOptInEnable')?.addEventListener('click', async () => {
      try {
        const perm = await Notification.requestPermission();
        if (perm === 'granted') {
          document.getElementById('chatNotifOptInBanner')?.remove();
          syncUserWithServiceWorker();
          playChatChime();
          showNativeChatBrowserNotification('PeerPass Alerts', 'Notifications active! You will now receive alerts when peers message you, even when tab is closed.', null);
          if (typeof window.toast === 'function') {
            window.toast('Notifications enabled! Alerts active.', 'success');
          }
        }
      } catch (e) {}
    });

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
      fetchRegisteredStudents(true).then(() => {
        if (currentSidebarTab === 'students') renderStudentsList();
      });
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
    updateStudentsBadge();

    // Defer network operations by 80ms so modal pops open in 0ms with zero stutter
    setTimeout(() => {
      syncConversationsFromSupabase();
      setupRealtimeChat();
      fetchRegisteredStudents(true).then(() => {
        if (currentSidebarTab === 'students') renderStudentsList();
      });
      syncUserWithServiceWorker();
    }, 80);
  }

  // -------------------------------------------------------------
  // 13. RENDER CONVERSATIONS LIST (LEFT PANE)
  // -------------------------------------------------------------
  async function renderConversationsList(query = '') {
    mergeAndDeduplicateConversations();
    const listEl = document.getElementById('chatConversationsList');
    if (!listEl) return;

    const user = window.peerPassGetCurrentUser ? window.peerPassGetCurrentUser() : null;

    if (conversations.length === 0) {
      listEl.innerHTML = `
        <div style="text-align: center; padding: 40px 16px; color: var(--muted);">
          <div style="width: 44px; height: 44px; border-radius: 50%; background: rgba(251, 191, 36, 0.12); color: #fbbf24; display: inline-flex; align-items: center; justify-content: center; margin-bottom: 10px;">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
          </div>
          <h4 style="font-size: 14.5px; font-weight: 800; color: var(--ink); margin: 0 0 4px;">No recent chats</h4>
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

    let displayList = conversations;
    if (query) {
      displayList = conversations.filter(c => 
        (c.item_title && c.item_title.toLowerCase().includes(query)) ||
        (c.counterpart_name && c.counterpart_name.toLowerCase().includes(query)) ||
        (c.last_message && c.last_message.toLowerCase().includes(query))
      );
    }

    const myId = user?.id ? String(user.id).toLowerCase() : '';
    const myName = (user?.user_metadata?.full_name || '').trim().toLowerCase();

    // Render-time safety guard: strictly 1 chat per counterpart person in the UI
    const seenDisplayKeys = new Set();
    displayList = displayList.filter(c => {
      if (!c) return false;
      const cpId = c.counterpart_id ? String(c.counterpart_id).toLowerCase() : '';
      const cpName = (c.counterpart_name || '').trim().toLowerCase();
      if (myId && cpId === myId) return false;
      if (myName && cpName && cpName === myName) return false;

      const personKey = cpId || cpName;
      if (seenDisplayKeys.has(personKey)) return false;
      seenDisplayKeys.add(personKey);
      return true;
    });

    listEl.innerHTML = displayList.map(c => {
      const isActive = c.id === activeConversationId;
      const isBuyer = c.buyer_id === user?.id;

      // STRICT PRIVACY RULE: ONLY Show Name and Academic Year
      const counterpartName = esc(c.counterpart_name || (isBuyer ? 'Seller Peer' : 'Student Buyer'));
      const counterpartYear = esc(c.counterpart_year || '1st Year');
      const itemTitle = esc(c.item_title || '');
      const hasProduct = Boolean(c.item_title && c.item_title !== 'Direct Chat' && c.item_title !== 'Campus Item');
      const lastSnippet = esc((c.last_message || 'Chat started').replace(/\[BUY_REQUEST\]/g, '🛍️ Purchase: '));
      const timeStr = formatChatTimestamp(c.updated_at);
      const hasUnread = Boolean(c.unread_count && c.unread_count > 0);

      return `
        <article class="chat-conv-item ${isActive ? 'active' : ''} ${hasUnread ? 'has-unread' : ''}" data-conv-id="${c.id}" tabindex="0" role="button">
          <div class="conv-item-avatar">
            ${c.item_photo ? `
              <img src="${c.item_photo}" alt="${hasProduct ? itemTitle : counterpartName}" style="width: 100%; height: 100%; object-fit: cover; border-radius: 50%;">
            ` : `
              <div style="width: 100%; height: 100%; background: #0f172a; color: #fbbf24; display: flex; align-items: center; justify-content: center; font-size: 14px; font-weight: 800; border-radius: 50%;">
                ${counterpartName[0] || 'S'}
              </div>
            `}
            <span class="conv-online-dot"></span>
          </div>

          <div class="conv-item-content">
            <div style="display: flex; align-items: baseline; justify-content: space-between; margin-bottom: 2px;">
              <strong class="conv-user-name">${counterpartName} <span class="conv-year-tag">• ${counterpartYear}</span></strong>
              <span class="conv-time">${timeStr}</span>
            </div>

            ${hasProduct ? `
              <div class="conv-item-tag-line">
                <span class="conv-product-highlight-badge" title="Discussing Product: ${itemTitle}">
                  <svg class="chat-product-icon" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg>
                  <span>${itemTitle}</span>
                </span>
              </div>
            ` : ''}

            <p class="conv-last-message">${lastSnippet}</p>
          </div>

          ${hasUnread ? `<span class="conv-unread-dot"></span>` : ''}
        </article>
      `;
    }).join('');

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
  // 14. RENDER REGISTERED STUDENTS LIST (CAMPUS DIRECTORY)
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

    const students = getCampusStudents(query);
    updateStudentsBadge();

    if (students.length === 0) {
      const q = (query || '').trim();
      listEl.innerHTML = `
        <div style="text-align: center; padding: 40px 16px; color: var(--muted);">
          <div style="font-size: 24px; margin-bottom: 8px;">🎓</div>
          <div style="font-size: 13.5px; font-weight: 700; color: var(--ink); margin-bottom: 4px;">
            ${q ? 'No students match "' + esc(q) + '"' : 'No other students registered yet'}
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
  // 15. RENDER ACTIVE CHAT WINDOW (RIGHT PANE)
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

    const counterpart = await resolvePrivacySafeProfile(counterpartId, conv.counterpart_name || 'MANIT Peer');
    conv.counterpart_name = counterpart.full_name;
    conv.counterpart_year = counterpart.academic_year;

    const counterpartName = esc(counterpart.full_name);
    const counterpartYear = esc(counterpart.academic_year);

    const msgs = messagesMap[conv.id] || [];

    // Extract all product titles discussed across this unified conversation
    const discussedTitles = extractAllItemTitlesFromMessages(msgs);
    if (conv.item_title && conv.item_title !== 'Direct Chat' && conv.item_title !== 'Campus Item') {
      if (!discussedTitles.includes(conv.item_title)) discussedTitles.push(conv.item_title);
    }

    // Determine current active product (latest product discussed in messages, or fallback to conv.item_title)
    const latestItemTitle = extractItemTitleFromMessages(msgs) || conv.item_title;
    if (latestItemTitle && latestItemTitle !== 'Direct Chat' && latestItemTitle !== 'Campus Item') {
      conv.item_title = latestItemTitle;
    }

    const isDirectChat = !conv.item_title || conv.item_title === 'Direct Chat' || conv.item_title === 'Campus Item';

    let liveItem = null;
    if (!isDirectChat && window.PeerPassMarketplace && typeof window.PeerPassMarketplace.getListings === 'function') {
      liveItem = window.PeerPassMarketplace.getListings().find(x => 
        (conv.item_id && String(x.id).toLowerCase() === String(conv.item_id).toLowerCase()) ||
        (x.title && x.title.trim().toLowerCase() === conv.item_title.trim().toLowerCase())
      );
    }
    const itemTitle = esc(liveItem?.title || conv.item_title || 'Campus Item');
    const itemPhoto = liveItem?.image_url || conv.item_photo || '';
    const itemSellingPrice = liveItem?.selling_price != null ? liveItem.selling_price : (liveItem?.price != null ? liveItem.price : (conv.item_price || 0));
    const itemCondition = esc(liveItem?.condition || conv.item_condition || 'Good');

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

        <!-- PINNED HEADER: ITEM BANNER OR DIRECT CONVERSATION PLATE -->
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
                <div style="display: flex; align-items: center; gap: 6px;">
                  <strong class="pinned-item-title" style="font-size: 13px; font-weight: 800; color: var(--ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; display: block; margin-bottom: 2px;">
                    ${itemTitle}
                  </strong>
                </div>
                <div style="display: flex; align-items: center; gap: 8px;">
                  <span class="pinned-item-price" style="font-size: 12px; font-weight: 800; color: var(--ink);">₹${itemSellingPrice}</span>
                  <span class="pinned-condition-badge" style="padding: 1.5px 6px; border-radius: 4px; font-size: 10px; font-weight: 700; background: rgba(251, 191, 36, 0.2); color: #d97706; border: 1px solid rgba(251, 191, 36, 0.4);">
                    ${itemCondition}
                  </span>
                  ${discussedTitles.length > 1 ? `
                    <span style="font-size: 10px; color: var(--muted); font-weight: 600;">(${discussedTitles.length} items discussed)</span>
                  ` : ''}
                </div>
              </div>
            </div>
            <div style="display: flex; align-items: center; gap: 4px; color: var(--muted); font-size: 11px; font-weight: 700; flex-shrink: 0; padding-left: 8px;">
              <span>View</span>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"/></svg>
            </div>
          </div>
        `}

        <!-- SAFETY TIP BANNER -->
        <div class="chat-safety-banner" style="background: rgba(251, 191, 36, 0.08); border-bottom: 1px solid rgba(251, 191, 36, 0.2); padding: 7px 12px; font-size: 11px; line-height: 1.4; color: #fbbf24; display: flex; align-items: center; gap: 8px;">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
          <span><strong>Safety Tip:</strong> Share your phone/WhatsApp number at your own discretion. Always inspect the item in person on campus before paying or borrowing via UPI or cash.</span>
        </div>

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
              const reqTitleMatch = cleanContent.match(/Purchase Request for\s+([^\n•]+)/i);
              const cardItemTitle = reqTitleMatch ? reqTitleMatch[1].trim() : itemTitle;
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
                    <div class="chat-buy-title">
                      <span class="chat-product-highlight">
                        <svg class="chat-product-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg>
                        <span>${esc(cardItemTitle)}</span>
                      </span>
                    </div>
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
                  <div class="chat-message-text">${highlightProductsInText(m.content, conv.item_title, discussedTitles)}</div>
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

    document.getElementById('chatMobileBackBtn')?.addEventListener('click', () => {
      const container = document.getElementById('peerpassChatContainer');
      if (container) container.classList.remove('has-active-thread');
    });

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

    pane.querySelectorAll('.chat-btn-accept-buy').forEach(btn => {
      btn.addEventListener('click', async () => {
        const loc = btn.dataset.loc || 'Campus Handover Spot';
        await sendChatMessage(conv.id, `✅ Purchase request accepted! Let's meet at ${loc} for handover.`);
      });
    });

    pane.querySelectorAll('.chat-btn-suggest-spot').forEach(btn => {
      btn.addEventListener('click', () => {
        const input = document.getElementById('chatInputMessage');
        if (input) {
          input.value = "Hi! Could we meet at Nescafe / SAC instead?";
          input.focus();
        }
      });
    });

    pane.querySelectorAll('.chat-quick-chip').forEach(btn => {
      btn.addEventListener('click', () => {
        const input = document.getElementById('chatInputMessage');
        if (input) {
          input.value = btn.dataset.msg || '';
          input.focus();
        }
      });
    });

    document.getElementById('chatThreadCloseBtn')?.addEventListener('click', () => {
      const dialog = document.getElementById('appDialog');
      if (dialog) dialog.close();
    });

    const stream = document.getElementById('chatMessagesStream');
    if (stream) stream.scrollTop = stream.scrollHeight;

    const form = document.getElementById('chatInputForm');
    const input = document.getElementById('chatInputMessage');
    const btnSend = document.getElementById('btnSendChat');
    form?.addEventListener('submit', async e => {
      e.preventDefault();
      if (isSendingMessage) return;
      const text = input?.value.trim();
      if (!text) return;

      isSendingMessage = true;
      if (btnSend) btnSend.disabled = true;
      input.value = '';

      try {
        await sendChatMessage(conv.id, text);
      } finally {
        isSendingMessage = false;
        if (btnSend) btnSend.disabled = false;
      }
    });
  }

  // -------------------------------------------------------------
  // 16. SEND MESSAGE, CLOUD PERSISTENCE & MULTI-TIER BROADCAST
  // -------------------------------------------------------------
  function broadcastChatMessage(conversationId, newMsg, counterpartId, conv) {
    const user = window.peerPassGetCurrentUser ? window.peerPassGetCurrentUser() : null;
    const profile = (window.PeerPassAuth && typeof window.PeerPassAuth.getCurrentProfile === 'function')
      ? window.PeerPassAuth.getCurrentProfile()
      : null;

    // Strict Privacy: Never expose raw scholar numbers as student names
    let senderName = '';
    const profName = (profile?.full_name || '').trim();
    if (profName && !/^\d+$/.test(profName)) {
      senderName = profName;
    } else if (user?.id && profilesCache[user.id]?.full_name && !/^\d+$/.test(profilesCache[user.id].full_name)) {
      senderName = profilesCache[user.id].full_name;
    } else {
      const emailPrefix = (user?.email || '').split('@')[0] || '';
      if (emailPrefix && !/^\d+$/.test(emailPrefix)) {
        senderName = emailPrefix.replace(/[._-]/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
      }
    }
    if (!senderName || /^\d+$/.test(senderName)) {
      senderName = 'Campus Student';
    }

    // Register sender's outgoing message in deduplication caches
    if (newMsg?.id) seenMessageIds.add(String(newMsg.id));
    if (user?.id && newMsg?.content) {
      const contentKey = `${conversationId}_${String(user.id).toLowerCase()}_${(newMsg.content || '').trim()}`;
      seenContentFingerprints.set(contentKey, Date.now());
    }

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

    // 2. Direct broadcast on target counterpart's private channel (auto-cleanup to prevent listener leak)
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
            }).then(() => {
              setTimeout(() => {
                try { sb.removeChannel(directChan); } catch (e) {}
              }, 1200);
            }).catch(() => {});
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
        type: isBuy ? 'buy_request' : 'chat_message',
        title: isBuy ? 'New Buy Request!' : `Message from ${senderName}`,
        body: isBuy ? `${senderName} sent a purchase request for "${conv?.item_title || 'your item'}".` : newMsg.content.substring(0, 80)
      }).then(() => {}).catch(() => {});
    }
  }

  async function sendChatMessage(conversationId, contentText) {
    const user = window.peerPassGetCurrentUser ? window.peerPassGetCurrentUser() : null;
    if (!user?.id || !conversationId || !contentText) return;

    let targetConvId = conversationAliasMap.get(conversationId) || conversationId;
    let conv = conversations.find(c => c.id === targetConvId || c.id === conversationId);
    let counterpartId = conv?.counterpart_id || 
      (String(conv?.buyer_id) === String(user.id) ? conv?.seller_id : conv?.buyer_id);

    // If conversation is missing in Supabase Cloud or has non-UUID ID, ensure cloud registration
    if (!isValidUUID(targetConvId) && counterpartId) {
      const cloudConv = await getOrCreateCloudConversation(user.id, counterpartId, conv?.item_id, contentText);
      if (cloudConv?.id) {
        const oldConvId = targetConvId;
        targetConvId = cloudConv.id;
        conversationAliasMap.set(oldConvId, targetConvId);
        if (conv) conv.id = targetConvId;
        if (activeConversationId === oldConvId) activeConversationId = targetConvId;
        if (messagesMap[oldConvId]) {
          messagesMap[targetConvId] = messagesMap[oldConvId];
          delete messagesMap[oldConvId];
        }
      }
    }

    // Duplicate send prevention check (within 1.8 seconds)
    if (!messagesMap[targetConvId]) messagesMap[targetConvId] = [];
    const thread = messagesMap[targetConvId];
    const lastMsg = thread[thread.length - 1];
    if (lastMsg && 
        String(lastMsg.sender_id).toLowerCase() === String(user.id).toLowerCase() && 
        (lastMsg.content || '').trim() === contentText.trim() && 
        (Date.now() - new Date(lastMsg.created_at).getTime() < 1800)) {
      return; // Duplicate send prevention
    }

    const msgId = generateUUID();
    seenMessageIds.add(String(msgId));
    const contentKey = `${targetConvId}_${String(user.id).toLowerCase()}_${contentText.trim()}`;
    seenContentFingerprints.set(contentKey, Date.now());

    const newMsg = {
      id: msgId,
      conversation_id: targetConvId,
      sender_id: user.id,
      content: contentText,
      created_at: new Date().toISOString(),
      is_read: false
    };

    messagesMap[targetConvId].push(newMsg);

    if (conv) {
      conv.last_message = contentText;
      conv.updated_at = newMsg.created_at;
    }

    conversations.sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at));

    saveLocalChatData();
    renderActiveThread();
    if (currentSidebarTab === 'chats') renderConversationsList();

    // 1. Multi-tier instant real-time broadcast to recipient (<20ms)
    broadcastChatMessage(targetConvId, newMsg, counterpartId, conv);

    // 2. Cloud Persistence into Supabase Database
    const sb = window.getSupabaseClient ? window.getSupabaseClient() : null;
    if (sb && isValidUUID(targetConvId)) {
      try {
        await sb.from('messages').insert({
          id: msgId,
          conversation_id: targetConvId,
          sender_id: user.id,
          content: contentText,
          created_at: newMsg.created_at,
          is_read: false
        });

        await sb.from('conversations').update({
          last_message: contentText,
          updated_at: newMsg.created_at
        }).eq('id', targetConvId);
      } catch (err) {
        console.warn('Supabase message persist notice:', err);
      }
    }
  }

  // -------------------------------------------------------------
  // 17. EVENT TRIGGERS & LIFECYCLE BINDING
  // -------------------------------------------------------------
  function bindChatTriggers() {
    document.querySelectorAll('#drawerTabMessages, #messagesButton, .messages-nav-link').forEach(btn => {
      btn.addEventListener('click', e => {
        e.preventDefault();
        openChatModal();
      });
    });
  }

  function checkDeepLinkedChat() {
    try {
      const params = new URLSearchParams(window.location.search);
      const targetConvId = params.get('chat');
      if (targetConvId) {
        const cleanUrl = window.location.pathname + window.location.hash;
        window.history.replaceState({}, document.title, cleanUrl);

        if (targetConvId === 'latest') {
          if (conversations.length > 0) activeConversationId = conversations[0].id;
        } else {
          activeConversationId = targetConvId;
        }
        currentSidebarTab = 'chats';
        openChatModal();
      }
    } catch (e) {}
  }

  // Listen for deep-link messages from Service Worker notification clicks
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', e => {
      if (e.data?.type === 'PEERPASS_OPEN_CHAT' && e.data.conversationId) {
        activeConversationId = e.data.conversationId;
        currentSidebarTab = 'chats';
        openChatModal();
        renderConversationsList();
        renderActiveThread();
      }
    });
  }

  function autoInitRealtime() {
    const user = window.peerPassGetCurrentUser ? window.peerPassGetCurrentUser() : null;
    if (user?.id) {
      setupRealtimeChat();
      syncConversationsFromSupabase();
      fetchRegisteredStudents();
      syncUserWithServiceWorker();
      checkDeepLinkedChat();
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
      setTimeout(autoInitRealtime, 500);
    });
  } else {
    bindChatTriggers();
    setTimeout(autoInitRealtime, 500);
  }

  // Exports
  window.PeerPassChat = {
    openChatModal,
    openConversationForItem,
    getConversations: () => conversations,
    getUnreadCount,
    fetchRegisteredStudents,
    syncConversationsFromSupabase
  };

})();
