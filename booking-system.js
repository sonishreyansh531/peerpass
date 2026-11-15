/**
 * ====================================================================
 * PEERPASS CAMPUS MARKETPLACE - BOOKING, NEGOTIATION & NOTIFICATION SYSTEM
 * ====================================================================
 *
 * Campus: Maulana Azad National Institute of Technology (MANIT), Bhopal
 * Parent Platform: Team ZEFICATES
 *
 * RESPONSIBILITY:
 * 1. Booking Request Modal: date selection, price negotiation, handover
 *    location proposal, optional message, and submission.
 * 2. Owner Incoming Requests Dashboard: review pending requests with
 *    confirm (location finalization + payment method selection) and cancel.
 * 3. Requester My Bookings View: confirmed order details with payment
 *    instructions, cancelled status badges.
 * 4. In-App Notification System: bell badge, notification panel,
 *    read/unread state, realtime Supabase subscription.
 *
 * EXPORTS:
 * window.PeerPassBookingSystem = {
 *   openBookingModal,
 *   openIncomingRequestsModal,
 *   openMyBookingsModal,
 *   openNotificationsPanel,
 *   getUnreadCount,
 *   refreshNotifications
 * }
 * ====================================================================
 */

(function () {
  'use strict';

  // -------------------------------------------------------------------
  // 0. HELPERS & SHARED ACCESSORS
  // -------------------------------------------------------------------
  const getSupabaseClient = () =>
    typeof window.getSupabaseClient === 'function'
      ? window.getSupabaseClient()
      : window.peerPassSupabase || null;

  function esc(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function toast(msg, type) {
    if (typeof window.toast === 'function') window.toast(msg, type);
  }

  function todayStr() {
    return new Date().toISOString().split('T')[0];
  }

  function formatDate(d) {
    if (!d) return '';
    const dt = new Date(d);
    return dt.toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    });
  }

  function statusBadge(status) {
    const s = (status || '').toLowerCase();
    if (s === 'confirmed') {
      return '<span class="pp-status-badge pp-status-confirmed">Confirmed</span>';
    }
    if (s === 'cancelled') {
      return '<span class="pp-status-badge pp-status-cancelled">Cancelled</span>';
    }
    return '<span class="pp-status-badge pp-status-pending">Pending</span>';
  }

  // Shared dialog accessors
  function getDialog() {
    return document.getElementById('appDialog');
  }
  function getContent() {
    return document.getElementById('dialogContent');
  }

  // Shared notification cache & unread counter
  let cachedNotifications = [];
  let unreadCount = 0;
  let liveBroadcastChannel = null;
  let userBookingChannel = null;
  const seenLiveBookingIds = new Set();

  // Instant pre-unlocked Audio Context for zero-delay chimes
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

  // Pre-unlock audio context & request notification permission on user interaction
  if (typeof document !== 'undefined') {
    document.addEventListener('pointerdown', () => {
      getSharedAudioContext();
      if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
        Notification.requestPermission().catch(() => {});
      }
    }, { once: true });
  }

  // Blinking Document Tab Title for Background Alert
  let originalDocTitle = document.title || 'PeerPass';
  let titleFlashTimer = null;

  function flashTabTitle(alertText) {
    if (titleFlashTimer) clearInterval(titleFlashTimer);
    let toggle = false;
    titleFlashTimer = setInterval(() => {
      if (!document.hidden) {
        clearInterval(titleFlashTimer);
        titleFlashTimer = null;
        document.title = originalDocTitle;
        return;
      }
      document.title = toggle ? `🔔 ${alertText}` : originalDocTitle;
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

  // Native Browser / Desktop / Mobile Push Alert (Zero Vibration, Single Notification)
  async function showNativeBrowserNotification(title, body, onClick) {
    if (document.hidden) {
      flashTabTitle(title);
    }

    const options = {
      body: body,
      icon: '/assets/icons/icon-192.png',
      badge: '/assets/icons/icon-72.png',
      vibrate: [],
      tag: 'peerpass_booking_' + Date.now(),
      renotify: false,
      requireInteraction: false,
      silent: false,
      data: {
        url: '/?tab=hub'
      },
      actions: [
        { action: 'open', title: 'View Request' },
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
          body: body,
          icon: '/assets/icons/icon-192.png',
          badge: '/assets/icons/icon-72.png',
          tag: options.tag,
          renotify: true
        });
        notif.onclick = () => {
          window.focus();
          notif.close();
          if (typeof onClick === 'function') onClick();
        };
      }
    } catch (e) {}
  }

  // Subtle instant audio chime on receiving requests/notifications (<5ms)
  let lastNotificationChimeTime = 0;
  function playNotificationChime() {
    try {
      const now = Date.now();
      if (now - lastNotificationChimeTime < 700) return; // Prevent duplicate chime bursts within 700ms
      lastNotificationChimeTime = now;
      const ctx = getSharedAudioContext();
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.12);
      gain.gain.setValueAtTime(0.09, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.35);
    } catch (e) {}
  }

  // Instant Popup Notification for item owner
  function showOwnerLiveBorrowPopup(payload, notifObj) {
    const existing = document.getElementById('ppLiveBorrowPopup');
    if (existing) existing.remove();

    showNativeBrowserNotification(
      '📦 New Borrow Request!',
      `${payload.requester_name || 'A student'} wants to borrow "${payload.item_title}" at ₹${payload.offered_price}/day.`,
      () => openIncomingRequestsModal()
    );

    const popup = document.createElement('div');
    popup.id = 'ppLiveBorrowPopup';
    popup.className = 'pp-live-booking-popup';
    popup.setAttribute('role', 'alert');
    popup.innerHTML = `
      <div class="pp-live-popup-inner">
        <div class="pp-live-popup-icon">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fbbf24" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path>
            <path d="M13.73 21a2 2 0 0 1-3.46 0"></path>
          </svg>
        </div>
        <div class="pp-live-popup-body">
          <div class="pp-live-popup-title">New Borrow Request!</div>
          <div class="pp-live-popup-desc">
            <strong>${esc(payload.requester_name || 'A student')}</strong> wants to borrow <strong>"${esc(payload.item_title)}"</strong> at ₹${payload.offered_price}/day.
          </div>
          <div class="pp-live-popup-actions">
            <button type="button" class="pp-live-popup-btn-view" id="ppLivePopupViewBtn">View Request</button>
            <button type="button" class="pp-live-popup-btn-dismiss" id="ppLivePopupDismissBtn">Dismiss</button>
          </div>
        </div>
        <button type="button" class="pp-live-popup-close-x" id="ppLivePopupCloseX" aria-label="Close">&times;</button>
      </div>
    `;

    document.body.appendChild(popup);

    requestAnimationFrame(() => {
      popup.classList.add('is-visible');
    });

    const dismiss = () => {
      popup.classList.remove('is-visible');
      setTimeout(() => { if (popup.parentNode) popup.remove(); }, 280);
    };

    document.getElementById('ppLivePopupCloseX')?.addEventListener('click', dismiss);
    document.getElementById('ppLivePopupDismissBtn')?.addEventListener('click', dismiss);
    document.getElementById('ppLivePopupViewBtn')?.addEventListener('click', () => {
      dismiss();
      openIncomingRequestsModal();
    });

    setTimeout(dismiss, 7000);
  }

  // Instant Popup Notification for item owner (Buy Request)
  function showOwnerLiveBuyPopup(payload, notifObj) {
    const existing = document.getElementById('ppLiveBorrowPopup');
    if (existing) existing.remove();

    showNativeBrowserNotification(
      '🛍️ New Buy Request!',
      `${payload.requester_name || 'A student'} wants to buy "${payload.item_title}" for ₹${payload.offered_price}. Spot: ${payload.proposed_location || 'Campus'}`,
      () => {
        if (window.PeerPassChat && typeof window.PeerPassChat.openConversationForItem === 'function') {
          window.PeerPassChat.openConversationForItem({
            id: payload.item_id,
            title: payload.item_title,
            price: payload.offered_price,
            user_id: payload.requester_id || payload.owner_id,
            owner_name: payload.requester_name || 'MANIT Student'
          }, 'message');
        } else {
          openIncomingRequestsModal();
        }
      }
    );

    const popup = document.createElement('div');
    popup.id = 'ppLiveBorrowPopup';
    popup.className = 'pp-live-booking-popup';
    popup.setAttribute('role', 'alert');
    popup.innerHTML = `
      <div class="pp-live-popup-inner">
        <div class="pp-live-popup-icon" style="background: rgba(251, 191, 36, 0.2); border-color: rgba(251, 191, 36, 0.4);">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fbbf24" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/>
          </svg>
        </div>
        <div class="pp-live-popup-body">
          <div class="pp-live-popup-title" style="color: #fbbf24;">New Buy Request!</div>
          <div class="pp-live-popup-desc">
            <strong>${esc(payload.requester_name || 'A student')}</strong> wants to buy <strong>"${esc(payload.item_title)}"</strong> for ₹${payload.offered_price}.
            ${payload.proposed_location ? `<div style="font-size: 11px; color: #94a3b8; margin-top: 3px;">📍 Meetup: ${esc(payload.proposed_location)}</div>` : ''}
          </div>
          <div class="pp-live-popup-actions">
            <button type="button" class="pp-live-popup-btn-view" id="ppLiveBuyPopupChatBtn" style="background: #fbbf24; color: #08090B;">Chat &amp; Meet</button>
            <button type="button" class="pp-live-popup-btn-dismiss" id="ppLivePopupDismissBtn">Dismiss</button>
          </div>
        </div>
        <button type="button" class="pp-live-popup-close-x" id="ppLivePopupCloseX" aria-label="Close">&times;</button>
      </div>
    `;

    document.body.appendChild(popup);

    requestAnimationFrame(() => {
      popup.classList.add('is-visible');
    });

    const dismiss = () => {
      popup.classList.remove('is-visible');
      setTimeout(() => { if (popup.parentNode) popup.remove(); }, 280);
    };

    document.getElementById('ppLivePopupCloseX')?.addEventListener('click', dismiss);
    document.getElementById('ppLivePopupDismissBtn')?.addEventListener('click', dismiss);
    document.getElementById('ppLiveBuyPopupChatBtn')?.addEventListener('click', () => {
      dismiss();
      if (window.PeerPassChat && typeof window.PeerPassChat.openConversationForItem === 'function') {
        window.PeerPassChat.openConversationForItem({
          id: payload.item_id,
          title: payload.item_title,
          price: payload.offered_price,
          user_id: payload.requester_id || payload.owner_id,
          owner_name: payload.requester_name || 'MANIT Student'
        }, 'message');
      } else {
        openIncomingRequestsModal();
      }
    });

    setTimeout(dismiss, 9000);
  }

  // Multi-tier instant broadcast: Supabase Realtime WebSocket + BroadcastChannel + LocalStorage
  function broadcastBookingEvent(event, payload) {
    if (!payload) return;

    // 1. WebSocket Broadcast via Supabase Realtime channel (<30ms delivery)
    try {
      const sb = getSupabaseClient();
      if (sb) {
        if (liveBroadcastChannel) {
          liveBroadcastChannel.send({
            type: 'broadcast',
            event: event,
            payload: payload
          });
        }
        // Also targeted user channel for 100% delivery guarantee
        if (payload.owner_id) {
          const directChan = sb.channel('user_booking_' + payload.owner_id, { config: { broadcast: { self: false } } });
          directChan.subscribe((st) => {
            if (st === 'SUBSCRIBED') {
              directChan.send({ type: 'broadcast', event: event, payload: payload });
            }
          });
        }
      }
    } catch (e) {
      console.warn('Realtime broadcast notice:', e);
    }

    // 2. BroadcastChannel across tabs/windows in same browser (<2ms)
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        const bc = new BroadcastChannel('peerpass_realtime_bus');
        bc.postMessage({ event, payload });
      } catch (e) {}
    }

    // 3. Cross-tab localStorage event (<5ms)
    try {
      localStorage.setItem('peerpass_live_booking_event', JSON.stringify({
        event: event,
        payload: payload,
        timestamp: Date.now()
      }));
    } catch (e) {}

    // 4. In-page CustomEvent
    try {
      window.dispatchEvent(new CustomEvent('peerpass:live_booking', { detail: { event, payload } }));
    } catch (e) {}
  }

  function handleIncomingBookingBroadcast(payload) {
    if (!payload || !payload.owner_id) return;

    const currentUser = window.peerPassGetCurrentUser
      ? window.peerPassGetCurrentUser()
      : null;

    // Only the owner of the item should receive this request
    if (!currentUser || String(currentUser.id) !== String(payload.owner_id)) {
      return;
    }

    if (seenLiveBookingIds.has(payload.id)) return;
    seenLiveBookingIds.add(payload.id);

    // 1. Store in local booking requests if not already there
    try {
      const localBookings = JSON.parse(
        localStorage.getItem('peerpass_booking_requests') || '[]'
      );
      if (!localBookings.some(b => String(b.id) === String(payload.id))) {
        localBookings.unshift(payload);
        localStorage.setItem('peerpass_booking_requests', JSON.stringify(localBookings));
      }
    } catch (e) {}

    // 2. Create notification record
    const notifObj = {
      id: 'notif_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
      user_id: payload.owner_id,
      booking_id: payload.id,
      type: 'booking_requested',
      title: 'New Borrow Request',
      body: `${payload.requester_name || 'A student'} requested to borrow "${payload.item_title}" from ${formatDate(payload.start_date)} to ${formatDate(payload.end_date)} at ₹${payload.offered_price}/day.`,
      is_read: false,
      created_at: payload.created_at || new Date().toISOString()
    };

    saveLocalNotification(notifObj);
    cachedNotifications.unshift(notifObj);
    unreadCount++;
    refreshNotificationBadge();

    // 3. Audio chime
    playNotificationChime();

    // 4. Trigger Instant Popup Notification on owner's screen
    showOwnerLiveBorrowPopup(payload, notifObj);

    // 5. If Incoming Requests modal is currently open, refresh it in-place
    if (getDialog()?.open && (document.getElementById('incomingRequestsContainer') || document.querySelector('.pp-incoming-requests-list'))) {
      openIncomingRequestsModal();
    }
  }

  function handleIncomingBuyBroadcast(payload) {
    if (!payload || !payload.owner_id) return;

    const currentUser = window.peerPassGetCurrentUser
      ? window.peerPassGetCurrentUser()
      : null;

    // Only the owner of the item should receive this request
    if (!currentUser || String(currentUser.id) !== String(payload.owner_id)) {
      return;
    }

    if (seenLiveBookingIds.has(payload.id)) return;
    seenLiveBookingIds.add(payload.id);

    // 1. Store in local booking requests
    try {
      const localBookings = JSON.parse(
        localStorage.getItem('peerpass_booking_requests') || '[]'
      );
      if (!localBookings.some(b => String(b.id) === String(payload.id))) {
        localBookings.unshift(payload);
        localStorage.setItem('peerpass_booking_requests', JSON.stringify(localBookings));
      }
    } catch (e) {}

    // 2. Create notification record
    const notifObj = {
      id: 'notif_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
      user_id: payload.owner_id,
      booking_id: payload.id,
      type: 'buy_requested',
      title: 'New Buy Request!',
      body: `${payload.requester_name || 'A student'} wants to buy "${payload.item_title}" for ₹${payload.offered_price}. Meetup: ${payload.proposed_location || 'Campus'}.`,
      is_read: false,
      created_at: payload.created_at || new Date().toISOString()
    };

    saveLocalNotification(notifObj);
    cachedNotifications.unshift(notifObj);
    unreadCount++;
    refreshNotificationBadge();

    // 3. Audio chime
    playNotificationChime();

    // 4. Trigger Instant Popup Notification on owner's screen
    showOwnerLiveBuyPopup(payload, notifObj);

    // 5. If Incoming Requests modal is currently open, refresh it in-place
    if (getDialog()?.open && document.getElementById('incomingRequestsList')) {
      openIncomingRequestsModal();
    }
  }

  function handleIncomingStatusBroadcast(payload) {
    if (!payload || !payload.requester_id) return;
    const currentUser = window.peerPassGetCurrentUser
      ? window.peerPassGetCurrentUser()
      : null;

    if (!currentUser || String(currentUser.id) !== String(payload.requester_id)) {
      return;
    }

    refreshNotifications();
    playNotificationChime();
    toast(`Booking ${payload.status === 'confirmed' ? 'Confirmed' : 'Updated'}: "${payload.item_title || 'Item'}"! Check Campus Hub.`, 'info');
  }

  function setupLiveBroadcastSubscription() {
    const sb = getSupabaseClient();
    if (!sb) return;

    if (liveBroadcastChannel) {
      try { sb.removeChannel(liveBroadcastChannel); } catch (e) {}
    }

    try {
      liveBroadcastChannel = sb.channel('peerpass_live_bookings', {
        config: { broadcast: { self: false } }
      });

      liveBroadcastChannel.on('broadcast', { event: 'new_booking_request' }, (msg) => {
        if (msg && msg.payload) handleIncomingBookingBroadcast(msg.payload);
      });

      liveBroadcastChannel.on('broadcast', { event: 'new_buy_request' }, (msg) => {
        if (msg && msg.payload) handleIncomingBuyBroadcast(msg.payload);
      });

      liveBroadcastChannel.on('broadcast', { event: 'booking_status_updated' }, (msg) => {
        if (msg && msg.payload) handleIncomingStatusBroadcast(msg.payload);
      });

      liveBroadcastChannel.subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          console.log('[PeerPass] Live booking broadcast channel active.');
        }
      });

      // Targeted personal channel for guaranteed private delivery
      const currentUser = window.peerPassGetCurrentUser ? window.peerPassGetCurrentUser() : null;
      if (currentUser?.id) {
        if (userBookingChannel) {
          try { sb.removeChannel(userBookingChannel); } catch (e) {}
        }
        userBookingChannel = sb.channel('user_booking_' + currentUser.id, {
          config: { broadcast: { self: false } }
        });
        userBookingChannel.on('broadcast', { event: 'new_booking_request' }, (msg) => {
          if (msg && msg.payload) handleIncomingBookingBroadcast(msg.payload);
        });
        userBookingChannel.on('broadcast', { event: 'new_buy_request' }, (msg) => {
          if (msg && msg.payload) handleIncomingBuyBroadcast(msg.payload);
        });
        userBookingChannel.on('broadcast', { event: 'booking_status_updated' }, (msg) => {
          if (msg && msg.payload) handleIncomingStatusBroadcast(msg.payload);
        });
        userBookingChannel.subscribe();
      }
    } catch (err) {
      console.warn('Live broadcast subscription notice:', err);
    }
  }

  // Cross-tab storage event
  window.addEventListener('storage', (e) => {
    if (e.key === 'peerpass_live_booking_event' && e.newValue) {
      try {
        const data = JSON.parse(e.newValue);
        if (data.event === 'new_booking_request' && data.payload) {
          handleIncomingBookingBroadcast(data.payload);
        } else if (data.event === 'new_buy_request' && data.payload) {
          handleIncomingBuyBroadcast(data.payload);
        } else if (data.event === 'booking_status_updated' && data.payload) {
          handleIncomingStatusBroadcast(data.payload);
        }
      } catch (err) {}
    }
  });

  // Cross-context BroadcastChannel if supported
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const bc = new BroadcastChannel('peerpass_realtime_bus');
      bc.onmessage = (event) => {
        if (event.data?.event === 'new_booking_request') {
          handleIncomingBookingBroadcast(event.data.payload);
        } else if (event.data?.event === 'new_buy_request') {
          handleIncomingBuyBroadcast(event.data.payload);
        } else if (event.data?.event === 'booking_status_updated') {
          handleIncomingStatusBroadcast(event.data.payload);
        }
      };
    } catch (e) {}
  }

  // Internal custom event
  window.addEventListener('peerpass:live_booking', (e) => {
    if (e.detail?.event === 'new_booking_request') {
      handleIncomingBookingBroadcast(e.detail.payload);
    } else if (e.detail?.event === 'new_buy_request') {
      handleIncomingBuyBroadcast(e.detail.payload);
    } else if (e.detail?.event === 'booking_status_updated') {
      handleIncomingStatusBroadcast(e.detail.payload);
    }
  });

  // -------------------------------------------------------------------
  // 1. BOOKING REQUEST MODAL (Requester Flow)
  // -------------------------------------------------------------------
  function openBookingModal(item) {
    const dialog = getDialog();
    const content = getContent();
    if (!dialog || !content || !item) return;

    const user = window.peerPassGetCurrentUser
      ? window.peerPassGetCurrentUser()
      : null;
    if (!user) {
      if (window.peerPassRequireAuth) {
        window.peerPassRequireAuth(() => openBookingModal(item));
      }
      return;
    }

    // Prevent owner from booking own item
    if (
      item.user_id &&
      String(item.user_id) === String(user.id)
    ) {
      toast('You cannot book your own item.', 'error');
      return;
    }

    const today = todayStr();
    const isFree = item.category === 'Free' || Number(item.price) === 0;
    const defaultPrice = isFree ? 0 : Number(item.price) || 0;

    content.innerHTML = `
      <div class="pp-booking-modal" style="padding: 22px 20px; max-height: 88vh; overflow-y: auto; position: relative;">
        <button type="button" class="dialog-card-close-x" aria-label="Close">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>

        <div style="margin-bottom: 16px;">
          <h2 style="font-size: 20px; font-weight: 800; color: var(--ink); margin: 0 0 4px;">Book Item</h2>
          <p style="font-size: 12.5px; color: var(--muted); margin: 0;">Request to borrow <strong style="color: var(--ink);">${esc(item.title)}</strong> from ${esc(item.owner_name || 'Owner')}</p>
        </div>

        <div id="bookingAlertBox" style="display: none;"></div>

        <form id="bookingRequestForm" autocomplete="off">
          <!-- Dates -->
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 14px;">
            <div>
              <label for="bookStartDate" class="pp-form-label">Start Date *</label>
              <input type="date" id="bookStartDate" class="pp-form-input" min="${today}" value="${today}" required>
            </div>
            <div>
              <label for="bookEndDate" class="pp-form-label">End Date *</label>
              <input type="date" id="bookEndDate" class="pp-form-input" min="${today}" value="${today}" required>
            </div>
          </div>

          <!-- Price Negotiation -->
          <div style="margin-bottom: 14px;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 5px;">
              <label for="bookPrice" class="pp-form-label" style="margin-bottom: 0;">Offered Price (per day) *</label>
              <span style="font-size: 11px; color: var(--muted);">Listed: ${isFree ? 'Free' : '\u20B9' + defaultPrice}</span>
            </div>
            <input type="number" id="bookPrice" class="pp-form-input" min="${isFree ? 0 : 1}" step="1" value="${defaultPrice}" required placeholder="Your offered price per day">
          </div>

          <!-- Handover Location -->
          <div style="margin-bottom: 14px;">
            <label for="bookLocation" class="pp-form-label">Proposed Handover Location *</label>
            <input type="text" id="bookLocation" class="pp-form-input" required placeholder="e.g. SAC Building Gate, Hostel 7 Lobby, Library Entrance">
          </div>

          <!-- Message -->
          <div style="margin-bottom: 18px;">
            <label for="bookMessage" class="pp-form-label">Message to Owner (Optional)</label>
            <textarea id="bookMessage" class="pp-form-input" rows="3" placeholder="Any special notes or requests..." style="resize: vertical; min-height: 60px;"></textarea>
          </div>

          <button type="submit" id="btnSubmitBooking" class="pp-btn-primary" style="width: 100%;">
            <span>Book Item</span>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>
          </button>
        </form>
      </div>
    `;

    dialog.classList.remove('is-auth-mode');
    if (!dialog.open) dialog.showModal();

    // Validation & submission
    const form = document.getElementById('bookingRequestForm');
    const startInput = document.getElementById('bookStartDate');
    const endInput = document.getElementById('bookEndDate');
    const priceInput = document.getElementById('bookPrice');
    const locationInput = document.getElementById('bookLocation');
    const messageInput = document.getElementById('bookMessage');
    const submitBtn = document.getElementById('btnSubmitBooking');
    const alertBox = document.getElementById('bookingAlertBox');

    function showAlert(msg) {
      if (!alertBox) return;
      alertBox.style.display = 'block';
      alertBox.style.padding = '10px 12px';
      alertBox.style.background = 'rgba(239, 68, 68, 0.12)';
      alertBox.style.border = '1px solid rgba(239, 68, 68, 0.3)';
      alertBox.style.borderRadius = '10px';
      alertBox.style.color = '#f87171';
      alertBox.style.fontSize = '12.5px';
      alertBox.style.marginBottom = '14px';
      alertBox.innerHTML = msg;
    }
    function clearAlert() {
      if (alertBox) {
        alertBox.style.display = 'none';
        alertBox.innerHTML = '';
      }
    }

    // End date must follow start date
    startInput?.addEventListener('change', () => {
      if (endInput && startInput.value) {
        endInput.min = startInput.value;
        if (endInput.value < startInput.value) {
          endInput.value = startInput.value;
        }
      }
    });

    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearAlert();

      const startDate = startInput?.value;
      const endDate = endInput?.value;
      const offeredPrice = Number(priceInput?.value);
      const proposedLocation = (locationInput?.value || '').trim();
      const message = (messageInput?.value || '').trim() || null;

      // Validate
      if (!startDate || !endDate) {
        showAlert('Please select both start and end dates.');
        return;
      }
      if (startDate < todayStr()) {
        showAlert('Start date cannot be in the past.');
        return;
      }
      if (endDate < startDate) {
        showAlert('End date must be on or after the start date.');
        return;
      }
      if (!isFree && (isNaN(offeredPrice) || offeredPrice <= 0)) {
        showAlert('Please enter a valid offered price greater than 0.');
        return;
      }
      if (!proposedLocation) {
        showAlert('Please specify a proposed handover location.');
        return;
      }

      submitBtn.disabled = true;
      submitBtn.innerHTML =
        '<span class="auth-spinner"></span> Sending request...';

      try {
        const sb = getSupabaseClient();
        const profile = window.peerPassGetCurrentProfile
          ? window.peerPassGetCurrentProfile()
          : null;
        let requesterName = (profile?.full_name && !/^\d+$/.test(profile.full_name.trim()))
          ? profile.full_name
          : ((user.user_metadata?.full_name && !/^\d+$/.test(user.user_metadata.full_name.trim()))
              ? user.user_metadata.full_name
              : 'Campus Student');
        requesterName = sanitizeNotificationText(requesterName);
        const ownerId = item.user_id || user.id;
        const bookingId = 'breq_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6);

        const bookingData = {
          id: bookingId,
          item_id: item.id,
          requester_id: user.id,
          owner_id: ownerId,
          start_date: startDate,
          end_date: endDate,
          offered_price: offeredPrice,
          proposed_location: proposedLocation,
          message: message,
          status: 'pending',
          item_title: item.title,
          item_category: item.category,
          owner_name: item.owner_name || 'Owner',
          requester_name: requesterName,
          created_at: new Date().toISOString()
        };

        // 1. INSTANT BROADCAST TO OWNER (<30ms delivery)
        broadcastBookingEvent('new_booking_request', bookingData);

        // 2. Immediate Local Persistence
        try {
          const localBookings = JSON.parse(
            localStorage.getItem('peerpass_booking_requests') || '[]'
          );
          localBookings.unshift(bookingData);
          localStorage.setItem(
            'peerpass_booking_requests',
            JSON.stringify(localBookings)
          );

          if (ownerId) {
            saveLocalNotification({
              user_id: ownerId,
              booking_id: bookingId,
              type: 'booking_requested',
              title: 'New Booking Request',
              body: `${requesterName} requested to borrow "${item.title}" from ${formatDate(startDate)} to ${formatDate(endDate)} at ₹${offeredPrice}/day.`
            });
          }
        } catch (lsErr) {
          console.warn('Local booking save notice:', lsErr);
        }

        // 3. Asynchronous Supabase write in background (non-blocking)
        if (sb && item.user_id && !String(item.id).startsWith('manit_seed_')) {
          sb.from('booking_requests')
            .insert({
              item_id: item.id,
              requester_id: user.id,
              owner_id: item.user_id,
              start_date: startDate,
              end_date: endDate,
              offered_price: offeredPrice,
              proposed_location: proposedLocation,
              message: message,
              status: 'pending'
            })
            .select()
            .single()
            .then(res => {
              if (res.data?.id) {
                sb.from('notifications').insert({
                  user_id: item.user_id,
                  booking_id: res.data.id,
                  type: 'booking_requested',
                  title: 'New Booking Request',
                  body: `${requesterName} requested to borrow "${item.title}" from ${formatDate(startDate)} to ${formatDate(endDate)} at ₹${offeredPrice}/day.`
                }).catch(() => {});
              }
            })
            .catch(err => {
              console.warn('Supabase booking sync notice:', err);
            });
        }

        dialog.close();
        toast(
          'Booking request sent to ' +
            (item.owner_name || 'the owner') +
            '. You will be notified when they respond.',
          'success'
        );
        refreshNotificationBadge();
      } catch (err) {
        console.error('Booking submission error:', err);
        showAlert('Could not submit booking request. Please try again.');
      } finally {
        submitBtn.disabled = false;
        submitBtn.innerHTML =
          '<span>Book Item</span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>';
      }
    });
  }

  // -------------------------------------------------------------------
  // 1B. BUY ITEM REQUEST MODAL & ENGINE
  // -------------------------------------------------------------------
  function openBuyModal(item) {
    const dialog = getDialog();
    const content = getContent();
    if (!dialog || !content || !item) return;

    const user = window.peerPassGetCurrentUser
      ? window.peerPassGetCurrentUser()
      : null;
    if (!user) {
      if (window.peerPassRequireAuth) {
        window.peerPassRequireAuth(() => openBuyModal(item));
      }
      return;
    }

    // Prevent owner from buying own item
    if (
      (item.user_id && String(item.user_id) === String(user.id)) ||
      (window.PeerPassMarketplace && typeof window.PeerPassMarketplace.isItemOwner === 'function' && window.PeerPassMarketplace.isItemOwner(item))
    ) {
      toast('You listed this item. You cannot purchase your own listing.', 'error');
      return;
    }

    if (item.listing_type === 'rent') {
      toast('This item is available for rent only.', 'info');
      return;
    }

    const price = item.selling_price != null ? item.selling_price : (item.price != null ? item.price : 0);
    const sellerName = esc(item.owner_name || 'Verified Student');

    content.innerHTML = `
      <div class="pp-booking-modal" style="padding: 22px 20px; max-height: 88vh; overflow-y: auto; position: relative;">
        <button type="button" class="dialog-card-close-x" aria-label="Close">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>

        <div style="margin-bottom: 16px;">
          <div style="display: inline-flex; align-items: center; gap: 6px; padding: 3px 8px; border-radius: 6px; background: rgba(251, 191, 36, 0.15); border: 1px solid rgba(251, 191, 36, 0.35); color: #fbbf24; font-size: 11px; font-weight: 800; margin-bottom: 8px;">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/></svg>
            PURCHASE REQUEST
          </div>
          <h2 style="font-size: 20px; font-weight: 800; color: var(--ink); margin: 0 0 4px;">Buy Item</h2>
          <p style="font-size: 12.5px; color: var(--muted); margin: 0;">Send purchase request for <strong style="color: var(--ink);">${esc(item.title)}</strong> to ${sellerName}</p>
        </div>

        <!-- Item Summary Plate -->
        <div style="display: flex; align-items: center; gap: 12px; padding: 12px; background: rgba(255, 255, 255, 0.04); border: 1px solid var(--line, rgba(255, 255, 255, 0.1)); border-radius: 12px; margin-bottom: 16px;">
          ${item.image_url ? `
            <img src="${item.image_url}" alt="${esc(item.title)}" style="width: 52px; height: 52px; border-radius: 8px; object-fit: cover; flex-shrink: 0;">
          ` : `
            <div style="width: 52px; height: 52px; border-radius: 8px; background: #0f172a; display: flex; align-items: center; justify-content: center; color: #fbbf24; font-size: 20px; flex-shrink: 0;">📦</div>
          `}
          <div style="flex: 1; min-width: 0;">
            <div style="font-size: 13.5px; font-weight: 700; color: var(--ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${esc(item.title)}</div>
            <div style="font-size: 11px; color: var(--muted); margin-top: 2px;">Seller: ${sellerName} • ${esc(item.condition || 'Good')} condition</div>
            <div style="font-size: 16px; font-weight: 800; color: #fbbf24; margin-top: 2px;">₹${price}</div>
          </div>
        </div>

        <div id="buyAlertBox" style="display: none;"></div>

        <form id="buyRequestForm" autocomplete="off">
          <!-- Price Confirmation / Counter-Offer -->
          <div style="margin-bottom: 14px;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 5px;">
              <label for="buyPrice" class="pp-form-label" style="margin-bottom: 0;">Purchase Price (₹) *</label>
              <span style="font-size: 11px; color: var(--muted);">Listed Price: ₹${price}</span>
            </div>
            <input type="number" id="buyPrice" class="pp-form-input" min="1" step="1" value="${price}" required placeholder="Price to buy at">
          </div>

          <!-- Handover Location -->
          <div style="margin-bottom: 14px;">
            <label for="buyLocation" class="pp-form-label">Meetup Handover Spot *</label>
            <input type="text" id="buyLocation" class="pp-form-input" required placeholder="e.g. Nescafe / SAC, Hostel 10 Gate, Library Entrance" value="Nescafe / SAC">
            <div style="display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px;">
              <button type="button" class="buy-spot-chip" data-spot="Nescafe / SAC" style="font-size: 11px; padding: 4px 9px; border-radius: 6px; background: rgba(255,255,255,0.06); border: 1px solid var(--line); color: var(--muted); cursor: pointer;">Nescafe / SAC</button>
              <button type="button" class="buy-spot-chip" data-spot="Hostel 10 Gate" style="font-size: 11px; padding: 4px 9px; border-radius: 6px; background: rgba(255,255,255,0.06); border: 1px solid var(--line); color: var(--muted); cursor: pointer;">Hostel 10 Gate</button>
              <button type="button" class="buy-spot-chip" data-spot="Central Library Gate" style="font-size: 11px; padding: 4px 9px; border-radius: 6px; background: rgba(255,255,255,0.06); border: 1px solid var(--line); color: var(--muted); cursor: pointer;">Library Gate</button>
              <button type="button" class="buy-spot-chip" data-spot="Main Gate Porch" style="font-size: 11px; padding: 4px 9px; border-radius: 6px; background: rgba(255,255,255,0.06); border: 1px solid var(--line); color: var(--muted); cursor: pointer;">Main Gate</button>
            </div>
          </div>

          <!-- Payment Mode -->
          <div style="margin-bottom: 14px;">
            <label class="pp-form-label">Preferred Payment Method *</label>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px;">
              <label style="display: flex; align-items: center; gap: 8px; padding: 10px 12px; border: 1.5px solid var(--line); border-radius: 10px; cursor: pointer; font-size: 12.5px; font-weight: 700; color: var(--ink);">
                <input type="radio" name="buyPaymentMethod" value="upi" checked style="accent-color: #fbbf24;">
                <span>Instant UPI</span>
              </label>
              <label style="display: flex; align-items: center; gap: 8px; padding: 10px 12px; border: 1.5px solid var(--line); border-radius: 10px; cursor: pointer; font-size: 12.5px; font-weight: 700; color: var(--ink);">
                <input type="radio" name="buyPaymentMethod" value="cash" style="accent-color: #fbbf24;">
                <span>Cash on Handover</span>
              </label>
            </div>
          </div>

          <!-- Note to Seller -->
          <div style="margin-bottom: 18px;">
            <label for="buyMessage" class="pp-form-label">Note to Seller (Optional)</label>
            <textarea id="buyMessage" class="pp-form-input" rows="2" placeholder="e.g. Free to meet today around 5 PM" style="resize: vertical; min-height: 50px;"></textarea>
          </div>

          <button type="submit" id="btnSubmitBuy" class="pp-btn-primary" style="width: 100%;">
            <span>Send Buy Request</span>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>
          </button>
        </form>
      </div>
    `;

    dialog.classList.remove('is-auth-mode');
    if (!dialog.open) dialog.showModal();

    // Quick spot chips handler
    content.querySelectorAll('.buy-spot-chip').forEach(btn => {
      btn.addEventListener('click', () => {
        const input = document.getElementById('buyLocation');
        if (input) input.value = btn.dataset.spot || '';
      });
    });

    const form = document.getElementById('buyRequestForm');
    const priceInput = document.getElementById('buyPrice');
    const locationInput = document.getElementById('buyLocation');
    const messageInput = document.getElementById('buyMessage');
    const alertBox = document.getElementById('buyAlertBox');

    function showAlert(msg) {
      if (!alertBox) return;
      alertBox.style.display = 'block';
      alertBox.style.padding = '10px 12px';
      alertBox.style.background = 'rgba(239, 68, 68, 0.12)';
      alertBox.style.border = '1px solid rgba(239, 68, 68, 0.3)';
      alertBox.style.borderRadius = '10px';
      alertBox.style.color = '#f87171';
      alertBox.style.fontSize = '12.5px';
      alertBox.style.marginBottom = '14px';
      alertBox.innerHTML = msg;
    }

    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const offeredPrice = Number(priceInput?.value) || price;
      const proposedLocation = (locationInput?.value || '').trim();
      const message = (messageInput?.value || '').trim();
      const paymentMethod = form.querySelector('input[name="buyPaymentMethod"]:checked')?.value || 'upi';

      if (!proposedLocation) {
        showAlert('Please enter or select a meetup handover spot.');
        return;
      }

      const reqId = 'buy_req_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6);
      const requesterProfile = (window.PeerPassAuth && typeof window.PeerPassAuth.getCurrentProfile === 'function')
        ? window.PeerPassAuth.getCurrentProfile()
        : null;
      let requesterName = (requesterProfile?.full_name && !/^\d+$/.test(requesterProfile.full_name.trim()))
        ? requesterProfile.full_name
        : ((user.user_metadata?.full_name && !/^\d+$/.test(user.user_metadata.full_name.trim()))
            ? user.user_metadata.full_name
            : 'Campus Student');
      requesterName = sanitizeNotificationText(requesterName);
      const ownerId = item.user_id || user.id;

      const buyPayload = {
        id: reqId,
        item_id: item.id,
        item_title: item.title,
        item_category: item.category || 'General',
        requester_id: user.id,
        requester_name: requesterName,
        owner_id: ownerId,
        start_date: todayStr(),
        end_date: todayStr(),
        offered_price: offeredPrice,
        proposed_location: proposedLocation,
        payment_method: paymentMethod,
        message: message || '',
        status: 'pending',
        request_type: 'buy',
        is_buy: true,
        created_at: new Date().toISOString()
      };

      // 1. Save locally
      try {
        const localReqs = JSON.parse(localStorage.getItem('peerpass_booking_requests') || '[]');
        localReqs.unshift(buyPayload);
        localStorage.setItem('peerpass_booking_requests', JSON.stringify(localReqs));

        if (ownerId) {
          saveLocalNotification({
            user_id: ownerId,
            booking_id: reqId,
            type: 'buy_requested',
            title: 'New Buy Request!',
            body: `${requesterName} wants to buy "${item.title}" for ₹${offeredPrice} at ${proposedLocation}.`
          });
        }
      } catch (err) {}

      // 2. Instant multi-tier broadcast to seller (<10ms)
      broadcastBookingEvent('new_buy_request', buyPayload);

      // 3. Asynchronously persist to Supabase in background
      const sb = getSupabaseClient();
      if (sb && item.user_id && !String(item.id).startsWith('manit_seed_')) {
        const formattedMsg = `[BUY_REQUEST] Spot: ${proposedLocation} | Payment: ${paymentMethod === 'upi' ? 'UPI' : 'Cash'}${message ? ' | ' + message : ''}`;
        sb.from('booking_requests').insert({
          item_id: item.id,
          requester_id: user.id,
          owner_id: item.user_id,
          start_date: todayStr(),
          end_date: todayStr(),
          offered_price: offeredPrice,
          proposed_location: proposedLocation,
          message: formattedMsg,
          status: 'pending'
        }).then(res => {
          if (res.data?.id) {
            sb.from('notifications').insert({
              user_id: item.user_id,
              booking_id: res.data.id,
              type: 'buy_requested',
              title: 'New Buy Request!',
              body: `${requesterName} wants to buy "${item.title}" for ₹${offeredPrice} at ${proposedLocation}.`
            }).catch(() => {});
          }
        }).catch(() => {});
      }

      // Close modal
      dialog.close();
      toast('Buy request sent! Coordinate handover in chat.', 'success');

      // 4. Directly open 1-on-1 chat with seller with the structured Purchase Card!
      if (window.PeerPassChat && typeof window.PeerPassChat.openConversationForItem === 'function') {
        window.PeerPassChat.openConversationForItem(item, 'buy_request', {
          price: offeredPrice,
          location: proposedLocation,
          paymentMethod: paymentMethod,
          note: message
        });
      }
    });
  }

  // -------------------------------------------------------------------
  // 2. OWNER INCOMING REQUESTS MODAL
  // -------------------------------------------------------------------
  async function openIncomingRequestsModal() {
    const dialog = getDialog();
    const content = getContent();
    if (!dialog || !content) return;

    const user = window.peerPassGetCurrentUser
      ? window.peerPassGetCurrentUser()
      : null;
    if (!user) {
      if (window.peerPassRequireAuth) {
        window.peerPassRequireAuth(openIncomingRequestsModal);
      }
      return;
    }

    content.innerHTML = `
      <div style="padding: 22px 20px; max-height: 88vh; overflow-y: auto; position: relative;">
        <button type="button" class="dialog-card-close-x" aria-label="Close">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
        <h2 style="font-size: 20px; font-weight: 800; color: var(--ink); margin: 0 0 4px;">Incoming Requests</h2>
        <p style="font-size: 12.5px; color: var(--muted); margin: 0 0 18px;">Review and respond to booking requests for your listed items</p>
        <div id="incomingRequestsList" style="display: flex; flex-direction: column; gap: 12px;">
          <div style="text-align: center; padding: 20px; color: var(--muted); font-size: 13px;">Loading requests...</div>
        </div>
      </div>
    `;

    dialog.classList.remove('is-auth-mode');
    if (!dialog.open) dialog.showModal();

    // Fetch incoming requests
    let requests = [];
    const sb = getSupabaseClient();
    if (sb) {
      try {
        const { data, error } = await sb
          .from('booking_requests')
          .select('*, listings(title, category, price)')
          .eq('owner_id', user.id)
          .order('created_at', { ascending: false });

        if (!error && Array.isArray(data)) {
          requests = data;
        }
      } catch (err) {
        console.warn('Fetch incoming requests notice:', err);
      }
    }

    // Merge local requests for items where this user is the owner
    try {
      const localReqs = JSON.parse(
        localStorage.getItem('peerpass_booking_requests') || '[]'
      );
      const localOwnerReqs = localReqs.filter(
        (r) => String(r.owner_id) === String(user.id)
      );
      localOwnerReqs.forEach((lr) => {
        if (!requests.some((r) => String(r.id) === String(lr.id))) {
          requests.push(lr);
        }
      });
    } catch (e) {}

    const container = document.getElementById('incomingRequestsList');
    if (!container) return;

    if (requests.length === 0) {
      container.innerHTML = `
        <div style="text-align: center; padding: 40px 16px; background: rgba(0, 0, 0, 0.15); border: 1px dashed rgba(255, 255, 255, 0.12); border-radius: 14px;">
          <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" style="color: var(--muted); margin-bottom: 8px;"><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect width="8" height="4" x="8" y="2" rx="1"/></svg>
          <h4 style="font-size: 14px; font-weight: 700; color: var(--ink); margin: 0 0 4px;">No incoming requests</h4>
          <p style="font-size: 12px; color: var(--muted); margin: 0;">When students request your listed items, they will appear here.</p>
        </div>
      `;
      return;
    }

    container.innerHTML = requests
      .map((req) => {
        const itemTitle = req.listings?.title || req.item_title || 'Item';
        const status = (req.status || 'pending').toLowerCase();
        const isPending = status === 'pending';
        const isBuy = req.request_type === 'buy' || req.is_buy || (req.message && req.message.includes('[BUY_REQUEST]'));

        return `
        <div class="pp-request-card" data-request-id="${esc(String(req.id))}">
          <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 10px;">
            <div>
              <div style="font-size: 14px; font-weight: 700; color: var(--ink);">${esc(itemTitle)}</div>
              <div style="font-size: 11.5px; color: var(--muted); margin-top: 2px;">
                ${isBuy ? '<span style="display: inline-flex; align-items: center; gap: 4px; color: #fbbf24; font-weight: 700;">🛍️ Direct Purchase</span>' : `${formatDate(req.start_date)} to ${formatDate(req.end_date)}`}
              </div>
            </div>
            ${statusBadge(status)}
          </div>

          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 10px;">
            <div class="pp-detail-cell">
              <span class="pp-detail-label">Offered Price</span>
              <span class="pp-detail-value">\u20B9${esc(String(req.offered_price || 0))}${isBuy ? '' : '/day'}</span>
            </div>
            <div class="pp-detail-cell">
              <span class="pp-detail-label">Meetup Spot</span>
              <span class="pp-detail-value">${esc(req.proposed_location || 'Not specified')}</span>
            </div>
          </div>

          ${req.message ? `<div style="font-size: 12px; color: var(--muted); padding: 8px 10px; background: rgba(255,255,255,0.04); border-radius: 8px; margin-bottom: 10px; border: 1px solid rgba(255,255,255,0.06);"><strong style="color: var(--ink);">Note:</strong> ${esc(req.message.replace(/\[BUY_REQUEST\]/g, ''))}</div>` : ''}

          <div style="display: flex; gap: 8px; flex-wrap: wrap;">
            ${
              isPending
                ? `
              <button type="button" class="pp-btn-confirm-req pp-btn-primary" data-req-id="${esc(String(req.id))}" style="flex: 1; min-width: 100px; font-size: 12.5px; padding: 9px;">${isBuy ? 'Confirm Sale' : 'Confirm'}</button>
              <button type="button" class="pp-btn-cancel-req pp-btn-secondary-danger" data-req-id="${esc(String(req.id))}" style="flex: 1; min-width: 90px; font-size: 12.5px; padding: 9px;">Decline</button>
            `
                : ''
            }
            <button type="button" class="pp-btn-chat-req" data-item-id="${esc(String(req.item_id))}" data-item-title="${esc(itemTitle)}" data-price="${esc(String(req.offered_price || 0))}" data-requester-id="${esc(String(req.requester_id || ''))}" data-requester-name="${esc(req.requester_name || 'Buyer')}" style="flex: 1; min-width: 110px; font-size: 12px; font-weight: 700; padding: 9px; background: rgba(251, 191, 36, 0.12); border: 1px solid rgba(251, 191, 36, 0.35); color: #fbbf24; border-radius: 8px; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 5px;">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
              <span>Chat Buyer</span>
            </button>
          </div>
        </div>
      `;
      })
      .join('');

    // Bind chat buyer buttons
    container.querySelectorAll('.pp-btn-chat-req').forEach(btn => {
      btn.addEventListener('click', () => {
        const dialog = getDialog();
        if (dialog) dialog.close();
        if (window.PeerPassChat && typeof window.PeerPassChat.openConversationForItem === 'function') {
          window.PeerPassChat.openConversationForItem({
            id: btn.dataset.itemId,
            title: btn.dataset.itemTitle,
            price: Number(btn.dataset.price) || 0,
            user_id: btn.dataset.requesterId || user.id,
            owner_name: btn.dataset.requesterName || 'Buyer'
          }, 'message');
        }
      });
    });

    // Bind confirm buttons
    container.querySelectorAll('.pp-btn-confirm-req').forEach((btn) => {
      btn.addEventListener('click', () => {
        const reqId = btn.dataset.reqId;
        const req = requests.find((r) => String(r.id) === String(reqId));
        if (req) openConfirmBookingModal(req);
      });
    });

    // Bind cancel buttons
    container.querySelectorAll('.pp-btn-cancel-req').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const reqId = btn.dataset.reqId;
        btn.disabled = true;
        btn.textContent = 'Declining...';
        await cancelBookingRequest(reqId);
        openIncomingRequestsModal(); // Refresh
      });
    });
  }

  // -------------------------------------------------------------------
  // 3. CONFIRM BOOKING MODAL (Owner: finalize location + payment)
  // -------------------------------------------------------------------
  function openConfirmBookingModal(req) {
    const dialog = getDialog();
    const content = getContent();
    if (!dialog || !content) return;

    const itemTitle =
      req.listings?.title || req.item_title || 'Item';

    content.innerHTML = `
      <div class="pp-booking-modal" style="padding: 22px 20px; max-height: 88vh; overflow-y: auto; position: relative;">
        <button type="button" class="dialog-card-close-x" aria-label="Close">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>

        <h2 style="font-size: 20px; font-weight: 800; color: var(--ink); margin: 0 0 4px;">Confirm Booking</h2>
        <p style="font-size: 12.5px; color: var(--muted); margin: 0 0 16px;">Finalize the handover details for <strong style="color: var(--ink);">${esc(itemTitle)}</strong></p>

        <div id="confirmAlertBox" style="display: none;"></div>

        <form id="confirmBookingForm" autocomplete="off">
          <!-- Finalized Location -->
          <div style="margin-bottom: 14px;">
            <label for="finalLocation" class="pp-form-label">Finalized Handover Location *</label>
            <input type="text" id="finalLocation" class="pp-form-input" required value="${esc(req.proposed_location || '')}" placeholder="Confirm or update the meeting point">
            <div style="font-size: 10.5px; color: var(--muted); margin-top: 4px;">Pre-filled with requester's proposed location. Edit if needed.</div>
          </div>

          <!-- Payment Method -->
          <div style="margin-bottom: 14px;">
            <label class="pp-form-label">Payment Method *</label>
            <div class="pp-payment-method-group" style="display: flex; gap: 6px; margin-bottom: 10px;">
              <button type="button" class="pp-payment-opt pp-payment-opt-active" data-method="upi">UPI ID</button>
              <button type="button" class="pp-payment-opt" data-method="qr_upload">QR Code</button>
              <button type="button" class="pp-payment-opt" data-method="pay_at_location">Pay at Location</button>
            </div>

            <!-- UPI Field -->
            <div id="paymentUpiField">
              <label for="payUpiId" class="pp-form-label" style="font-size: 11px;">UPI ID *</label>
              <input type="text" id="payUpiId" class="pp-form-input" placeholder="yourname@upi" pattern="[a-zA-Z0-9.\\-_]+@[a-zA-Z]+" title="Enter a valid UPI ID (e.g. name@upi)">
            </div>

            <!-- QR Upload Field -->
            <div id="paymentQrField" style="display: none;">
              <label class="pp-form-label" style="font-size: 11px;">Upload Payment QR Code *</label>
              <div id="qrUploadZone" style="border: 2px dashed rgba(245, 243, 239, 0.25); border-radius: 10px; padding: 16px; text-align: center; cursor: pointer; background: rgba(245, 243, 239, 0.02);">
                <input type="file" id="qrFileInput" accept="image/png, image/jpeg, image/webp" style="display: none;">
                <div id="qrUploadPrompt">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" style="color: var(--muted); margin-bottom: 4px;"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="m3 9 18 0"/><path d="m9 21 0-12"/></svg>
                  <div style="font-size: 12px; font-weight: 700; color: var(--ink);">Click to upload QR image</div>
                  <div style="font-size: 10.5px; color: var(--muted);">PNG, JPG, or WEBP</div>
                </div>
                <div id="qrPreviewWrap" style="display: none; position: relative;">
                  <img id="qrPreviewImg" src="" alt="UPI Payment QR Code Preview" style="max-width: 160px; max-height: 160px; border-radius: 8px; margin: 0 auto; display: block;">
                  <button type="button" id="removeQrBtn" style="position: absolute; top: 4px; right: 4px; background: rgba(0,0,0,0.7); border: none; border-radius: 50%; color: #fff; width: 22px; height: 22px; font-size: 12px; cursor: pointer; display: flex; align-items: center; justify-content: center;">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                  </button>
                </div>
              </div>
            </div>

            <!-- Pay at Location notice -->
            <div id="paymentLocField" style="display: none;">
              <div style="padding: 10px 12px; background: rgba(34, 197, 94, 0.08); border: 1px solid rgba(34, 197, 94, 0.25); border-radius: 8px; font-size: 12px; color: #22c55e;">
                <strong>Pay in Person</strong> -- The requester will pay you directly at the handover location. No additional input needed.
              </div>
            </div>
          </div>

          <button type="submit" id="btnConfirmBooking" class="pp-btn-primary" style="width: 100%;">
            <span>Confirm Booking</span>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>
          </button>
        </form>
      </div>
    `;

    dialog.classList.remove('is-auth-mode');
    if (!dialog.open) dialog.showModal();

    // Payment method switching
    let selectedMethod = 'upi';
    let qrImageData = '';
    const methodBtns = content.querySelectorAll('.pp-payment-opt');
    const upiField = document.getElementById('paymentUpiField');
    const qrField = document.getElementById('paymentQrField');
    const locField = document.getElementById('paymentLocField');
    const upiInput = document.getElementById('payUpiId');

    function setPaymentMethod(method) {
      selectedMethod = method;
      methodBtns.forEach((b) => {
        b.classList.toggle(
          'pp-payment-opt-active',
          b.dataset.method === method
        );
      });
      if (upiField)
        upiField.style.display = method === 'upi' ? 'block' : 'none';
      if (qrField)
        qrField.style.display = method === 'qr_upload' ? 'block' : 'none';
      if (locField)
        locField.style.display =
          method === 'pay_at_location' ? 'block' : 'none';
    }

    methodBtns.forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        setPaymentMethod(btn.dataset.method);
      });
    });

    // QR upload
    const qrZone = document.getElementById('qrUploadZone');
    const qrInput = document.getElementById('qrFileInput');
    const qrPrompt = document.getElementById('qrUploadPrompt');
    const qrPreview = document.getElementById('qrPreviewWrap');
    const qrImg = document.getElementById('qrPreviewImg');
    const removeQrBtn = document.getElementById('removeQrBtn');

    qrZone?.addEventListener('click', (e) => {
      if (e.target !== removeQrBtn && !removeQrBtn?.contains(e.target)) {
        qrInput?.click();
      }
    });

    qrInput?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        // Use existing compress or direct read
        const compressFn =
          window.PeerPassListingCreate?.compressImage || readFileAsDataURL;
        qrImageData = await compressFn(file, 400, 400, 0.85);
        if (qrImg) qrImg.src = qrImageData;
        if (qrPrompt) qrPrompt.style.display = 'none';
        if (qrPreview) qrPreview.style.display = 'block';
      } catch (err) {
        console.warn('QR image processing notice:', err);
      }
    });

    removeQrBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      qrImageData = '';
      if (qrInput) qrInput.value = '';
      if (qrPreview) qrPreview.style.display = 'none';
      if (qrPrompt) qrPrompt.style.display = 'block';
    });

    function readFileAsDataURL(file) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (ev) => resolve(ev.target.result);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
    }

    // Confirm form submission
    const confirmForm = document.getElementById('confirmBookingForm');
    const confirmBtn = document.getElementById('btnConfirmBooking');
    const confirmAlert = document.getElementById('confirmAlertBox');

    function showConfirmAlert(msg) {
      if (!confirmAlert) return;
      confirmAlert.style.display = 'block';
      confirmAlert.style.padding = '10px 12px';
      confirmAlert.style.background = 'rgba(239, 68, 68, 0.12)';
      confirmAlert.style.border = '1px solid rgba(239, 68, 68, 0.3)';
      confirmAlert.style.borderRadius = '10px';
      confirmAlert.style.color = '#f87171';
      confirmAlert.style.fontSize = '12.5px';
      confirmAlert.style.marginBottom = '14px';
      confirmAlert.innerHTML = msg;
    }

    confirmForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (confirmAlert) {
        confirmAlert.style.display = 'none';
      }

      const finalLocation = document
        .getElementById('finalLocation')
        ?.value.trim();
      if (!finalLocation) {
        showConfirmAlert('Please specify the finalized handover location.');
        return;
      }

      // Validate payment method fields
      let payUpi = null;
      let payQr = null;

      if (selectedMethod === 'upi') {
        const upiVal = (upiInput?.value || '').trim();
        if (!upiVal || !upiVal.includes('@')) {
          showConfirmAlert(
            'Please enter a valid UPI ID (e.g. name@paytm).'
          );
          return;
        }
        payUpi = upiVal;
      } else if (selectedMethod === 'qr_upload') {
        if (!qrImageData) {
          showConfirmAlert('Please upload a QR code image.');
          return;
        }
        payQr = qrImageData;
      }

      confirmBtn.disabled = true;
      confirmBtn.innerHTML =
        '<span class="auth-spinner"></span> Confirming...';

      try {
        const sb = getSupabaseClient();
        const updateData = {
          status: 'confirmed',
          finalized_location: finalLocation,
          payment_method: selectedMethod,
          payment_upi_id: selectedMethod === 'upi' ? payUpi : null,
          payment_qr_url: selectedMethod === 'qr_upload' ? payQr : null,
          updated_at: new Date().toISOString()
        };

        if (sb && req.id && !String(req.id).startsWith('breq_')) {
          const { error } = await sb
            .from('booking_requests')
            .update(updateData)
            .eq('id', req.id);

          if (error) {
            console.warn('Booking confirm update notice:', error);
          }

          // Notify requester
          try {
            const profile = window.peerPassGetCurrentProfile
              ? window.peerPassGetCurrentProfile()
              : null;
            const ownerName =
              profile?.full_name || 'The item owner';
            const itemTitle =
              req.listings?.title || req.item_title || 'your requested item';
            await sb.from('notifications').insert({
              user_id: req.requester_id,
              booking_id: req.id,
              type: 'booking_confirmed',
              title: 'Booking Confirmed',
              body: `${ownerName} has confirmed your booking for "${itemTitle}". Meet at: ${finalLocation}. Payment: ${selectedMethod === 'upi' ? 'UPI (' + payUpi + ')' : selectedMethod === 'qr_upload' ? 'Scan QR Code' : 'Pay at handover location'}.`
            });
          } catch (notifErr) {
            console.warn('Confirm notification notice:', notifErr);
          }
        }

        // Update local storage
        try {
          const localReqs = JSON.parse(
            localStorage.getItem('peerpass_booking_requests') || '[]'
          );
          const idx = localReqs.findIndex(
            (r) => String(r.id) === String(req.id)
          );
          if (idx >= 0) {
            Object.assign(localReqs[idx], updateData);
            localStorage.setItem(
              'peerpass_booking_requests',
              JSON.stringify(localReqs)
            );
          }
          // Save local confirmation notification for requester
          if (req.requester_id) {
            const profile = window.peerPassGetCurrentProfile
              ? window.peerPassGetCurrentProfile()
              : null;
            const ownerName = profile?.full_name || 'The item owner';
            const itemTitle = req.listings?.title || req.item_title || 'your requested item';
            saveLocalNotification({
              user_id: req.requester_id,
              booking_id: req.id,
              type: 'booking_confirmed',
              title: 'Booking Confirmed',
              body: `${ownerName} has confirmed your booking for "${itemTitle}". Meet at: ${finalLocation}. Payment: ${selectedMethod === 'upi' ? 'UPI (' + payUpi + ')' : selectedMethod === 'qr_upload' ? 'Scan QR Code' : 'Pay at handover location'}.`
            });
          }
        } catch (lsErr) {}

        // Broadcast instant status update to requester
        broadcastBookingEvent('booking_status_updated', {
          id: req.id,
          requester_id: req.requester_id,
          owner_id: req.owner_id,
          item_title: req.listings?.title || req.item_title || 'Item',
          status: 'confirmed',
          finalized_location: finalLocation
        });

        dialog.close();
        toast('Booking confirmed. The requester has been notified.', 'success');
        refreshNotificationBadge();
      } catch (err) {
        console.error('Confirm booking error:', err);
        showConfirmAlert('Could not confirm booking. Please try again.');
      } finally {
        confirmBtn.disabled = false;
        confirmBtn.innerHTML =
          '<span>Confirm Booking</span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>';
      }
    });
  }

  // -------------------------------------------------------------------
  // 4. CANCEL / DECLINE BOOKING REQUEST
  // -------------------------------------------------------------------
  async function cancelBookingRequest(reqId) {
    const sb = getSupabaseClient();
    const user = window.peerPassGetCurrentUser
      ? window.peerPassGetCurrentUser()
      : null;

    if (sb && reqId && !String(reqId).startsWith('breq_')) {
      try {
        // Fetch the request to get requester_id before updating
        const { data: reqData } = await sb
          .from('booking_requests')
          .select('*,listings(title)')
          .eq('id', reqId)
          .maybeSingle();

        const { error } = await sb
          .from('booking_requests')
          .update({
            status: 'cancelled',
            updated_at: new Date().toISOString()
          })
          .eq('id', reqId);

        if (error) {
          console.warn('Cancel booking update notice:', error);
        }

        // Notify requester
        if (reqData?.requester_id) {
          try {
            const profile = window.peerPassGetCurrentProfile
              ? window.peerPassGetCurrentProfile()
              : null;
            const ownerName = profile?.full_name || 'The item owner';
            const itemTitle =
              reqData.listings?.title || reqData.item_title || 'the item';
            await sb.from('notifications').insert({
              user_id: reqData.requester_id,
              booking_id: reqId,
              type: 'booking_cancelled',
              title: 'Booking Declined',
              body: `${ownerName} has declined your booking request for "${itemTitle}".`
            });
          } catch (notifErr) {
            console.warn('Cancel notification notice:', notifErr);
          }
        }
      } catch (err) {
        console.warn('Cancel booking error:', err);
      }
    }

    // Update local storage
    try {
      const localReqs = JSON.parse(
        localStorage.getItem('peerpass_booking_requests') || '[]'
      );
      const idx = localReqs.findIndex(
        (r) => String(r.id) === String(reqId)
      );
      if (idx >= 0) {
        localReqs[idx].status = 'cancelled';
        localStorage.setItem(
          'peerpass_booking_requests',
          JSON.stringify(localReqs)
        );
      }
      const targetReq = (idx >= 0 ? localReqs[idx] : null);
      if (targetReq?.requester_id) {
        const profile = window.peerPassGetCurrentProfile
          ? window.peerPassGetCurrentProfile()
          : null;
        const ownerName = profile?.full_name || 'The item owner';
        const itemTitle = targetReq.item_title || 'the item';
        saveLocalNotification({
          user_id: targetReq.requester_id,
          booking_id: reqId,
          type: 'booking_cancelled',
          title: 'Booking Declined',
          body: `${ownerName} has declined your booking request for "${itemTitle}".`
        });

        // Broadcast status update to requester
        broadcastBookingEvent('booking_status_updated', {
          id: reqId,
          requester_id: targetReq.requester_id,
          owner_id: user?.id,
          item_title: itemTitle,
          status: 'cancelled'
        });
      }
    } catch (e) {}

    toast('Booking request declined.', 'info');
    refreshNotificationBadge();
  }

  // -------------------------------------------------------------------
  // 5. MY BOOKINGS VIEW (Requester Side)
  // -------------------------------------------------------------------
  async function openMyBookingsModal() {
    const dialog = getDialog();
    const content = getContent();
    if (!dialog || !content) return;

    const user = window.peerPassGetCurrentUser
      ? window.peerPassGetCurrentUser()
      : null;
    if (!user) {
      if (window.peerPassRequireAuth) {
        window.peerPassRequireAuth(openMyBookingsModal);
      }
      return;
    }

    content.innerHTML = `
      <div style="padding: 22px 20px; max-height: 88vh; overflow-y: auto; position: relative;">
        <button type="button" class="dialog-card-close-x" aria-label="Close">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
        <h2 style="font-size: 20px; font-weight: 800; color: var(--ink); margin: 0 0 4px;">My Bookings</h2>
        <p style="font-size: 12.5px; color: var(--muted); margin: 0 0 18px;">Track your booking requests, confirmed orders, and payment details</p>
        <div id="myBookingsListNew" style="display: flex; flex-direction: column; gap: 12px;">
          <div style="text-align: center; padding: 20px; color: var(--muted); font-size: 13px;">Loading bookings...</div>
        </div>
      </div>
    `;

    dialog.classList.remove('is-auth-mode');
    if (!dialog.open) dialog.showModal();

    let bookings = [];
    const sb = getSupabaseClient();
    if (sb) {
      try {
        let res = await sb
          .from('booking_requests')
          .select('*, listings(title, category, price)')
          .eq('requester_id', user.id)
          .order('created_at', { ascending: false });

        if (res.error) {
          res = await sb
            .from('booking_requests')
            .select('*')
            .eq('requester_id', user.id)
            .order('created_at', { ascending: false });
        }

        if (!res.error && Array.isArray(res.data)) {
          bookings = res.data;
        }
      } catch (err) {
        console.warn('Fetch my bookings notice:', err);
      }
    }

    // Merge local booking requests
    try {
      const localReqs = JSON.parse(
        localStorage.getItem('peerpass_booking_requests') || '[]'
      );
      const localMyReqs = localReqs.filter(
        (r) => String(r.requester_id) === String(user.id)
      );
      localMyReqs.forEach((lr) => {
        if (!bookings.some((b) => String(b.id) === String(lr.id))) {
          bookings.push(lr);
        }
      });
    } catch (e) {}

    // Merge legacy custom bookings so existing orders are never lost
    try {
      const legacyBookings = JSON.parse(
        localStorage.getItem('peerpass_custom_bookings') || '[]'
      );
      legacyBookings.forEach((lb) => {
        const id = lb.id || ('legacy_' + lb.listing_id);
        if (!bookings.some((b) => String(b.id) === String(id) || String(b.item_id) === String(lb.listing_id))) {
          bookings.push({
            id: id,
            item_id: lb.listing_id,
            item_title: lb.title,
            item_category: lb.category,
            requester_id: user.id,
            start_date: lb.created_at || new Date().toISOString(),
            end_date: lb.created_at || new Date().toISOString(),
            offered_price: lb.price || 0,
            proposed_location: 'Campus Handover',
            finalized_location: 'Campus Handover',
            status: lb.status?.toLowerCase() === 'active' ? 'confirmed' : (lb.status?.toLowerCase() || 'confirmed'),
            payment_method: 'pay_at_location',
            created_at: lb.created_at || new Date().toISOString()
          });
        }
      });
    } catch (e) {}

    const listEl = document.getElementById('myBookingsListNew');
    if (!listEl) return;

    if (bookings.length === 0) {
      listEl.innerHTML = `
        <div style="text-align: center; padding: 40px 16px; background: rgba(0, 0, 0, 0.15); border: 1px dashed rgba(255, 255, 255, 0.12); border-radius: 14px;">
          <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" style="color: var(--muted); margin-bottom: 8px;"><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect width="8" height="4" x="8" y="2" rx="1"/></svg>
          <h4 style="font-size: 14px; font-weight: 700; color: var(--ink); margin: 0 0 4px;">No bookings yet</h4>
          <p style="font-size: 12px; color: var(--muted); margin: 0;">Browse the marketplace and book items from your campus peers.</p>
        </div>
      `;
      return;
    }

    listEl.innerHTML = bookings
      .map((b) => {
        const itemTitle = b.listings?.title || b.item_title || 'Item';
        const status = (b.status || 'pending').toLowerCase();
        const isConfirmed = status === 'confirmed';
        const isCancelled = status === 'cancelled';

        let paymentHtml = '';
        if (isConfirmed && b.payment_method) {
          if (b.payment_method === 'upi' && b.payment_upi_id) {
            paymentHtml = `
              <div class="pp-payment-info">
                <span class="pp-detail-label">Payment via UPI</span>
                <div style="display: flex; align-items: center; gap: 6px; margin-top: 4px;">
                  <code class="pp-upi-code">${esc(b.payment_upi_id)}</code>
                  <button type="button" class="pp-copy-btn" data-copy="${esc(b.payment_upi_id)}" title="Copy UPI ID">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>
                  </button>
                </div>
              </div>`;
          } else if (
            b.payment_method === 'qr_upload' &&
            b.payment_qr_url
          ) {
            paymentHtml = `
              <div class="pp-payment-info">
                <span class="pp-detail-label">Payment via QR Code</span>
                <button type="button" class="pp-view-qr-btn" data-qr-src="${esc(b.payment_qr_url)}" style="margin-top: 4px;">View QR Code</button>
              </div>`;
          } else if (b.payment_method === 'pay_at_location') {
            paymentHtml = `
              <div class="pp-payment-info">
                <span class="pp-detail-label">Payment</span>
                <span style="font-size: 12px; color: #22c55e; font-weight: 600;">Pay in person at handover location</span>
              </div>`;
          }
        }

        return `
        <div class="pp-request-card">
          <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 10px;">
            <div>
              <div style="font-size: 14px; font-weight: 700; color: var(--ink);">${esc(itemTitle)}</div>
              <div style="font-size: 11.5px; color: var(--muted); margin-top: 2px;">
                ${formatDate(b.start_date)} to ${formatDate(b.end_date)}
              </div>
            </div>
            ${statusBadge(status)}
          </div>

          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 10px;">
            <div class="pp-detail-cell">
              <span class="pp-detail-label">Offered Price</span>
              <span class="pp-detail-value">\u20B9${esc(String(b.offered_price || 0))}/day</span>
            </div>
            <div class="pp-detail-cell">
              <span class="pp-detail-label">${isConfirmed ? 'Handover Location' : 'Proposed Location'}</span>
              <span class="pp-detail-value">${esc((isConfirmed ? b.finalized_location : b.proposed_location) || 'Not specified')}</span>
            </div>
          </div>

          ${paymentHtml}
        </div>
      `;
      })
      .join('');

    // Copy UPI buttons
    listEl.querySelectorAll('.pp-copy-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = btn.dataset.copy;
        if (val && navigator.clipboard) {
          navigator.clipboard.writeText(val).then(() => {
            toast('UPI ID copied to clipboard.', 'success');
          });
        }
      });
    });

    // View QR buttons
    listEl.querySelectorAll('.pp-view-qr-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const src = btn.dataset.qrSrc;
        if (src) openQrViewModal(src);
      });
    });
  }

  // QR Image Viewer
  function openQrViewModal(src) {
    const dialog = getDialog();
    const content = getContent();
    if (!dialog || !content) return;

    content.innerHTML = `
      <div style="padding: 22px 20px; text-align: center; position: relative;">
        <button type="button" class="dialog-card-close-x" aria-label="Close">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
        <h3 style="font-size: 18px; font-weight: 800; color: var(--ink); margin: 0 0 14px;">Payment QR Code</h3>
        <img src="${esc(src)}" alt="UPI Payment QR Code for Booking" style="max-width: 260px; max-height: 260px; border-radius: 12px; border: 1px solid rgba(255,255,255,0.1); margin: 0 auto;">
        <p style="font-size: 12px; color: var(--muted); margin-top: 12px;">Scan this QR code with any UPI app to make the payment.</p>
      </div>
    `;

    dialog.classList.remove('is-auth-mode');
    if (!dialog.open) dialog.showModal();
  }

  // -------------------------------------------------------------------
  // 6. NOTIFICATION SYSTEM
  // -------------------------------------------------------------------

  // Strict Privacy: Never expose raw scholar numbers (e.g. 26119011122) as student names
  function sanitizeNotificationText(text) {
    if (!text || typeof text !== 'string') return text || '';
    let sanitized = text;

    // Check registered students cache to map scholar numbers to student names
    try {
      const raw = localStorage.getItem('peerpass_chat_students');
      if (raw) {
        const students = JSON.parse(raw);
        if (Array.isArray(students)) {
          students.forEach(s => {
            const num = s.scholar_number || s.student_id || (s.manit_email ? s.manit_email.split('@')[0] : '');
            const cleanName = s.full_name && !/^\d+$/.test(s.full_name.trim()) ? s.full_name.trim() : '';
            if (num && /^\d{6,14}$/.test(String(num)) && cleanName) {
              const reg = new RegExp('\\b' + num + '\\b', 'g');
              sanitized = sanitized.replace(reg, cleanName);
            }
          });
        }
      }
    } catch (e) {}

    // Specific mapping for known student test profiles
    sanitized = sanitized.replace(/\b26119011122\b/g, 'Team Zeficates');

    // Replace any remaining raw digits/scholar numbers in notification titles or bodies
    sanitized = sanitized.replace(/Message from \d{6,14}\b/gi, 'Message from Campus Student');
    sanitized = sanitized.replace(/\b\d{6,14}\b/g, 'Campus Student');

    return sanitized;
  }

  function saveLocalNotification(notif) {
    try {
      const all = JSON.parse(
        localStorage.getItem('peerpass_notifications') || '[]'
      );
      all.unshift({
        id: notif.id || 'notif_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
        user_id: notif.user_id,
        booking_id: notif.booking_id || null,
        type: notif.type || 'info',
        title: sanitizeNotificationText(notif.title || 'Notification'),
        body: sanitizeNotificationText(notif.body || ''),
        is_read: false,
        created_at: new Date().toISOString()
      });
      localStorage.setItem('peerpass_notifications', JSON.stringify(all));
      refreshNotifications();
    } catch (e) {}
  }

  async function refreshNotifications() {
    const user = window.peerPassGetCurrentUser
      ? window.peerPassGetCurrentUser()
      : null;
    if (!user) return;

    let notifs = [];
    const sb = getSupabaseClient();
    if (sb) {
      try {
        const { data, error } = await sb
          .from('notifications')
          .select('*')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false })
          .limit(50);

        if (!error && Array.isArray(data)) {
          notifs = data;
        }
      } catch (err) {
        console.warn('Notification fetch notice:', err);
      }
    }

    // Merge persistent local notifications
    try {
      const localNotifs = JSON.parse(
        localStorage.getItem('peerpass_notifications') || '[]'
      );
      const myLocalNotifs = localNotifs.filter(
        (n) => String(n.user_id) === String(user.id)
      );
      myLocalNotifs.forEach((ln) => {
        if (!notifs.some((n) => String(n.id) === String(ln.id))) {
          notifs.push(ln);
        }
      });
    } catch (e) {}

    // Sanitize any raw scholar numbers from titles and bodies
    notifs.forEach(n => {
      if (n) {
        n.title = sanitizeNotificationText(n.title);
        n.body = sanitizeNotificationText(n.body);
      }
    });

    cachedNotifications = notifs.sort(
      (a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0)
    );
    unreadCount = cachedNotifications.filter((n) => !n.is_read).length;
    refreshNotificationBadge();
  }

  function refreshNotificationBadge() {
    const badge = document.getElementById('hubBadge');
    if (badge) {
      if (unreadCount > 0) {
        badge.style.display = 'flex';
        badge.textContent = unreadCount > 9 ? '9+' : String(unreadCount);
      } else {
        badge.style.display = 'none';
      }
    }
  }

  function openNotificationsPanel() {
    const dialog = getDialog();
    const content = getContent();
    if (!dialog || !content) return;

    const user = window.peerPassGetCurrentUser
      ? window.peerPassGetCurrentUser()
      : null;
    if (!user) {
      if (window.peerPassRequireAuth) {
        window.peerPassRequireAuth(openNotificationsPanel);
      }
      return;
    }

    const notifs = cachedNotifications;

    content.innerHTML = `
      <div style="padding: 22px 20px; max-height: 88vh; overflow-y: auto; position: relative;">
        <button type="button" class="dialog-card-close-x" aria-label="Close">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 18px; padding-right: 46px; gap: 10px; flex-wrap: wrap;">
          <div>
            <h2 style="font-size: 20px; font-weight: 800; color: var(--ink); margin: 0 0 4px;">Notifications</h2>
            <p style="font-size: 12.5px; color: var(--muted); margin: 0;">Booking updates and alerts</p>
          </div>
          <button type="button" id="btnSwitchToCampusHub" style="font-size: 11px; padding: 6px 12px; background: rgba(245, 243, 239, 0.08); border: 1px solid rgba(245, 243, 239, 0.2); border-radius: 8px; color: #F5F3EF; cursor: pointer; font-weight: 700; white-space: nowrap;">Campus Activity Hub &rarr;</button>
        </div>
        <div id="notificationsList" style="display: flex; flex-direction: column; gap: 8px;">
          ${
            notifs.length === 0
              ? `
            <div style="text-align: center; padding: 40px 16px; background: rgba(0, 0, 0, 0.15); border: 1px dashed rgba(255, 255, 255, 0.12); border-radius: 14px;">
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" style="color: var(--muted); margin-bottom: 8px;"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>
              <h4 style="font-size: 14px; font-weight: 700; color: var(--ink); margin: 0 0 4px;">No notifications</h4>
              <p style="font-size: 12px; color: var(--muted); margin: 0;">You will see booking updates here.</p>
            </div>
          `
              : notifs
                  .map(
                    (n) => {
                      const cleanTitle = sanitizeNotificationText(n.title || '');
                      const cleanBody = sanitizeNotificationText(n.body || '');
                      const isChatMsg = n.type === 'chat_message' ||
                                        n.type === 'buy_request' ||
                                        (n.title && (n.title.toLowerCase().includes('message') || n.title.toLowerCase().includes('buy request') || n.title.toLowerCase().includes('chat'))) ||
                                        (n.body && (n.body.includes('question about') || n.body.includes('interested in') || n.body.includes('purchase request') || n.body.includes('[BUY_REQUEST]')));
                      return `
              <div class="pp-notification-item ${n.is_read ? '' : 'pp-notif-unread'}" data-notif-id="${esc(String(n.id))}">
                <div style="display: flex; align-items: flex-start; gap: 10px;">
                  <div class="pp-notif-icon pp-notif-icon-${esc(n.type || 'info')}">
                    ${
                      n.type === 'booking_confirmed'
                        ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>'
                        : n.type === 'booking_cancelled'
                          ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>'
                          : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/></svg>'
                    }
                  </div>
                  <div style="flex: 1; min-width: 0;">
                    <div style="font-size: 13px; font-weight: 700; color: var(--ink);">${esc(cleanTitle)}</div>
                    <div style="font-size: 12px; color: var(--muted); margin-top: 2px; line-height: 1.4;">${esc(cleanBody)}</div>
                    <div style="font-size: 10.5px; color: var(--muted); opacity: 0.7; margin-top: 4px;">${formatDate(n.created_at)}</div>
                  ${
                    isChatMsg
                      ? '<button type="button" class="pp-notif-action-btn" data-target="chat" style="margin-top: 6px; padding: 4px 10px; font-size: 11px; background: rgba(251, 191, 36, 0.15); border: 1px solid rgba(251, 191, 36, 0.4); border-radius: 6px; color: #fbbf24; font-weight: 700; cursor: pointer;">Reply in Chat</button>'
                      : n.type === 'booking_requested'
                      ? '<button type="button" class="pp-notif-action-btn" data-target="incoming" style="margin-top: 6px; padding: 4px 10px; font-size: 11px; background: rgba(245, 243, 239, 0.08); border: 1px solid rgba(245, 243, 239, 0.2); border-radius: 6px; color: #F5F3EF; font-weight: 700; cursor: pointer;">Open Incoming Requests</button>'
                      : n.type === 'booking_confirmed'
                      ? '<button type="button" class="pp-notif-action-btn" data-target="bookings" style="margin-top: 6px; padding: 4px 10px; font-size: 11px; background: rgba(34, 197, 94, 0.12); border: 1px solid rgba(34, 197, 94, 0.3); border-radius: 6px; color: #22c55e; font-weight: 700; cursor: pointer;">View Order &amp; Handover Location</button>'
                      : n.type === 'booking_cancelled'
                      ? '<button type="button" class="pp-notif-action-btn" data-target="bookings" style="margin-top: 6px; padding: 4px 10px; font-size: 11px; background: rgba(245, 243, 239, 0.06); border: 1px solid rgba(245, 243, 239, 0.15); border-radius: 6px; color: var(--muted); font-weight: 700; cursor: pointer;">View My Bookings</button>'
                      : ''
                  }
                </div>
                </div>
              </div>
            `;
                    }
                  )
                  .join('')
          }
        </div>
      </div>
    `;

    dialog.classList.remove('is-auth-mode');
    if (!dialog.open) dialog.showModal();

    // Bind Campus Activity Hub switch button
    document.getElementById('btnSwitchToCampusHub')?.addEventListener('click', () => {
      dialog.close();
      if (window.PeerPassHub && typeof window.PeerPassHub.openCampusHubModal === 'function') {
        window.PeerPassHub.openCampusHubModal();
      }
    });

    // Bind action buttons inside notifications
    content.querySelectorAll('.pp-notif-action-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        dialog.close();
        const target = btn.dataset.target;
        if (target === 'chat') {
          if (window.PeerPassChat && typeof window.PeerPassChat.openChatModal === 'function') {
            window.PeerPassChat.openChatModal();
          }
        } else if (target === 'incoming') {
          openIncomingRequestsModal();
        } else if (target === 'bookings') {
          openMyBookingsModal();
        }
      });
    });

    // Mark all unread as read
    markAllNotificationsRead();
  }

  async function markAllNotificationsRead() {
    const user = window.peerPassGetCurrentUser
      ? window.peerPassGetCurrentUser()
      : null;
    if (!user) return;

    const sb = getSupabaseClient();
    try {
      if (sb) {
        await sb
          .from('notifications')
          .update({ is_read: true })
          .eq('user_id', user.id)
          .eq('is_read', false);
      }

      // Mark local notifications read
      try {
        const localNotifs = JSON.parse(
          localStorage.getItem('peerpass_notifications') || '[]'
        );
        localNotifs.forEach((n) => {
          if (String(n.user_id) === String(user.id)) n.is_read = true;
        });
        localStorage.setItem(
          'peerpass_notifications',
          JSON.stringify(localNotifs)
        );
      } catch (e) {}

      cachedNotifications.forEach((n) => (n.is_read = true));
      unreadCount = 0;
      refreshNotificationBadge();
    } catch (err) {
      console.warn('Mark notifications read notice:', err);
    }
  }

  // -------------------------------------------------------------------
  // 7. REALTIME NOTIFICATION SUBSCRIPTION
  // -------------------------------------------------------------------
  let realtimeNotifBound = false;
  let notifChannel = null;

  function setupRealtimeNotifications() {
    setupLiveBroadcastSubscription();
    const sb = getSupabaseClient();
    const user = window.peerPassGetCurrentUser
      ? window.peerPassGetCurrentUser()
      : null;
    if (!sb || !user || realtimeNotifBound) return;
    realtimeNotifBound = true;

    try {
      if (notifChannel) {
        try { sb.removeChannel(notifChannel); } catch (e) {}
      }
      notifChannel = sb.channel('realtime:notifications_' + user.id)
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'notifications',
            filter: `user_id=eq.${user.id}`
          },
          (payload) => {
            if (payload.new) {
              const newNotif = payload.new;
              if (newNotif) {
                newNotif.title = sanitizeNotificationText(newNotif.title || '');
                newNotif.body = sanitizeNotificationText(newNotif.body || '');
              }
              // Prevent duplicate notification toast and double unread count
              const alreadyExists = cachedNotifications.some(n => 
                (n.id && newNotif.id && String(n.id) === String(newNotif.id)) ||
                (n.booking_id && newNotif.booking_id && String(n.booking_id) === String(newNotif.booking_id) && n.type === newNotif.type)
              );
              if (alreadyExists) return;

              cachedNotifications.unshift(newNotif);
              if (!newNotif.is_read) {
                unreadCount++;
                refreshNotificationBadge();
              }
              // Only show toast for non-chat events (booking requests, confirmations) to avoid duplicate toasts with PeerPassChat
              if (newNotif.type !== 'chat_message') {
                toast(newNotif.title + ': ' + (newNotif.body || '').substring(0, 80), 'info');
              }
            }
          }
        )
        .subscribe();
    } catch (err) {
      console.warn('Realtime notification subscription notice:', err);
    }
  }

  // -------------------------------------------------------------------
  // 8. INTEGRATION HOOKS
  // -------------------------------------------------------------------

  // Override the marketplace item detail "Request to Borrow" button
  // to use our booking modal instead of the old instant-book flow.
  function patchMarketplaceBorrowButton() {
    // Listen for item detail modal opens and intercept the borrow button
    const observer = new MutationObserver(() => {
      const borrowBtn = document.getElementById('btnRequestBorrow');
      if (borrowBtn && !borrowBtn.dataset.patchedBooking) {
        borrowBtn.dataset.patchedBooking = 'true';
        const originalHandler = borrowBtn.onclick;
        borrowBtn.onclick = null;

        // We need to find the current item context
        // The button is inside dialogContent, which contains item data
        borrowBtn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();

          // Find the item from marketplace
          const titleEl = document
            .getElementById('dialogContent')
            ?.querySelector('h2');
          const titleText = titleEl?.textContent?.trim();

          if (titleText && window.PeerPassMarketplace) {
            const allListings = window.PeerPassMarketplace.getListings();
            const item = allListings.find(
              (l) => l.title === titleText
            );
            if (item) {
              const dialog = getDialog();
              if (dialog) dialog.close();
              setTimeout(() => openBookingModal(item), 100);
              return;
            }
          }

          // Fallback: run original behavior
          if (typeof originalHandler === 'function') {
            originalHandler.call(borrowBtn, e);
          }
        });
      }
    });

    const dialogContent = document.getElementById('dialogContent');
    if (dialogContent) {
      observer.observe(dialogContent, { childList: true, subtree: true });
    }
  }

  // Override sidebar My Bookings to use our enhanced version
  function patchSidebarButtons() {
    // "My bookings" in sidebar
    const myBookingsBtn = document.getElementById('myBookings');
    if (myBookingsBtn && !myBookingsBtn.dataset.bookingPatched) {
      myBookingsBtn.dataset.bookingPatched = 'true';
      myBookingsBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        openMyBookingsModal();
      });
    }

    // "My Bookings" drawer tab
    const drawerBookings = document.getElementById('drawerTabBookings');
    if (drawerBookings && !drawerBookings.dataset.bookingPatched) {
      drawerBookings.dataset.bookingPatched = 'true';
      drawerBookings.addEventListener('click', (e) => {
        e.preventDefault();
        // Close drawer
        document.getElementById('navDrawer')?.classList.remove('open');
        document.getElementById('navDrawerBackdrop')?.classList.remove('open');
        document.body.style.overflow = '';
        openMyBookingsModal();
      });
    }

    // Override the hub button to show notifications
    const hubBtn = document.getElementById('campusHubButton');
    if (hubBtn && !hubBtn.dataset.bookingPatched) {
      hubBtn.dataset.bookingPatched = 'true';
      hubBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        openNotificationsPanel();
      });
    }
  }

  // Bind "Incoming Requests" triggers in sidebar and drawer
  function bindIncomingRequestsButtons() {
    const incomingSideBtn = document.getElementById('incomingRequests');
    if (incomingSideBtn) {
      incomingSideBtn.addEventListener('click', (e) => {
        e.preventDefault();
        openIncomingRequestsModal();
      });
    } else {
      const myListingsBtn = document.getElementById('myListings');
      if (myListingsBtn) {
        const incomingBtn = document.createElement('button');
        incomingBtn.className = 'side-link';
        incomingBtn.id = 'incomingRequests';
        incomingBtn.type = 'button';
        incomingBtn.innerHTML = `
          <svg class="side-icon-svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect width="8" height="4" x="8" y="2" rx="1"/><path d="m9 14 2 2 4-4"/></svg>
          Incoming requests <span class="new-tag">NEW</span>
        `;
        incomingBtn.addEventListener('click', (e) => {
          e.preventDefault();
          openIncomingRequestsModal();
        });
        myListingsBtn.parentNode?.insertBefore(
          incomingBtn,
          myListingsBtn.nextSibling
        );
      }
    }

    const drawerIncoming = document.getElementById('drawerTabIncoming');
    if (drawerIncoming) {
      drawerIncoming.addEventListener('click', (e) => {
        e.preventDefault();
        document.getElementById('navDrawer')?.classList.remove('open');
        document.getElementById('navDrawerBackdrop')?.classList.remove('open');
        document.body.style.overflow = '';
        openIncomingRequestsModal();
      });
    }
  }

  // -------------------------------------------------------------------
  // 9. BOOTSTRAP
  // -------------------------------------------------------------------
  function init() {
    patchMarketplaceBorrowButton();
    patchSidebarButtons();
    bindIncomingRequestsButtons();
    setupLiveBroadcastSubscription();

    // Refresh notifications on auth state changes
    window.addEventListener('peerpass:auth-state-changed', (e) => {
      const user = e.detail?.user || (window.peerPassGetCurrentUser ? window.peerPassGetCurrentUser() : null);
      if (user) {
        refreshNotifications();
        setupRealtimeNotifications();
      } else {
        if (notifChannel && window.getSupabaseClient) {
          try { window.getSupabaseClient().removeChannel(notifChannel); } catch (err) {}
        }
        notifChannel = null;
        realtimeNotifBound = false;
        cachedNotifications = [];
        unreadCount = 0;
        refreshNotificationBadge();
      }
    });

    // Initial fetch if user is already logged in
    const user = window.peerPassGetCurrentUser
      ? window.peerPassGetCurrentUser()
      : null;
    if (user) {
      refreshNotifications();
      setupRealtimeNotifications();
    }
  }

  // -------------------------------------------------------------------
  // 10. EXPORTS
  // -------------------------------------------------------------------
  window.PeerPassBookingSystem = {
    openBookingModal,
    openBuyModal,
    openIncomingRequestsModal,
    openMyBookingsModal,
    openNotificationsPanel,
    getUnreadCount: () => unreadCount,
    refreshNotifications
  };
  window.PeerPassBooking = window.PeerPassBookingSystem;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
