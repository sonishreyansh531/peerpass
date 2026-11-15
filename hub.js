/**
 * ====================================================================
 * PEERPASS CAMPUS MARKETPLACE - ACTIVITY HUB, SETTINGS & DRAWER
 * ====================================================================
 * 
 * Campus: Maulana Azad National Institute of Technology (MANIT), Bhopal
 * Parent Platform: Team ZEFICATES
 * 
 * RESPONSIBILITY:
 * 1. Global Toast Notification System (window.toast).
 * 2. Campus Activity Hub modal & slide-out navigation drawer.
 * 3. Settings Modal ("settind" menu requested in user tasks).
 * 4. Parent company Team ZEFICATES Showcase dialog.
 * 5. "How it Works" 4-step borrowing walkthrough modal.
 * 
 * EXPORTS:
 * window.PeerPassHub = { openHubModal, openSettingsModal, openHowItWorksModal, openZeficatesModal }
 * ====================================================================
 */

(function() {
  'use strict';

  // -------------------------------------------------------------
  // 1. GLOBAL TOAST NOTIFICATION ENGINE & ESCAPING HELPER
  // -------------------------------------------------------------
  /**
   * HTML escape helper to prevent XSS in dynamic rendering.
   */
  function esc(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /**
   * Displays temporary toast notification on the bottom center of the viewport.
   * Matches .pp-toast-container defined in auth.css.
   * 
   * @param {string} message - Message text or simple HTML.
   * @param {string} type - 'info' | 'success' | 'error'
   */
  function toast(message, type = 'info') {
    let container = document.querySelector('.pp-toast-container');
    if (!container) {
      container = document.createElement('div');
      container.className = 'pp-toast-container';
      document.body.appendChild(container);
    }

    const existing = container.querySelector('.pp-toast');
    if (existing) existing.remove();

    const el = document.createElement('div');
    el.className = `pp-toast ${type}`;
    el.setAttribute('role', 'alert');
    el.innerHTML = message;
    container.appendChild(el);

    requestAnimationFrame(() => el.classList.add('visible'));

    setTimeout(() => {
      el.classList.remove('visible');
      setTimeout(() => el.remove(), 250);
    }, 3200);
  }
  window.toast = toast;

  // -------------------------------------------------------------
  // 2. SETTINGS MODAL ("settind")
  // -------------------------------------------------------------
  /**
   * Opens the Settings modal (menu item: "settind")
   * Prepared for campus configuration, preferences, and account controls.
   */
  function openSettingsModal() {
    const dialog = document.getElementById('appDialog');
    const content = document.getElementById('dialogContent');
    if (!dialog || !content) return;

    const user = window.peerPassGetCurrentUser ? window.peerPassGetCurrentUser() : null;
    const profile = window.peerPassGetCurrentProfile ? window.peerPassGetCurrentProfile() : null;
    const isDark = window.PeerPassTheme ? window.PeerPassTheme.isDarkMode() : true;

    content.innerHTML = `
      <div class="settings-modal-wrap">
        <button type="button" id="settingsCloseBtn" class="dialog-card-close-x" aria-label="Close Settings"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button>

        <div style="text-align: center; margin-bottom: 20px; padding-top: 4px;">
          <div class="settings-icon-bubble" style="width: 48px; height: 48px; margin: 0 auto 10px; background: var(--mint); border: 1px solid var(--line); border-radius: 50%; display: flex; align-items: center; justify-content: center; color: var(--ink);"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg></div>
          <h2 style="font-size: 21px; font-weight: 800; color: var(--ink); margin: 0 0 4px;">Settings</h2>
          <p style="font-size: 12.5px; color: var(--muted); margin: 0;">Campus preferences, notifications, and security</p>
        </div>

        <!-- Campus Configuration -->
        <div class="settings-section-card">
          <div class="settings-section-title">
            Active Campus
          </div>
          <div style="display: flex; justify-content: space-between; align-items: center;">
            <div>
              <div class="settings-item-title" style="font-size: 14px; font-weight: 700; color: var(--ink);">MANIT Bhopal</div>
              <div class="settings-item-desc" style="font-size: 11.5px; color: var(--muted);">Maulana Azad National Institute of Technology</div>
            </div>
            <span style="font-size: 11px; padding: 3px 8px; background: rgba(34, 197, 94, 0.12); border: 1px solid rgba(34, 197, 94, 0.3); border-radius: 6px; color: #16a34a; font-weight: 700;">
              Active Hub
            </span>
          </div>
        </div>

        <!-- Appearance -->
        <div class="settings-section-card">
          <div class="settings-section-title">
            Appearance &amp; Animations
          </div>
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
            <div>
              <div class="settings-item-title" style="font-size: 13.5px; font-weight: 700; color: var(--ink);">Dark Theme</div>
              <div class="settings-item-desc" style="font-size: 11.5px; color: var(--muted);">Midnight campus mode</div>
            </div>
            <button type="button" id="btnToggleSettingsTheme" class="settings-theme-btn">
              ${isDark ? 'Switch to Light' : 'Switch to Dark'}
            </button>
          </div>
          <div style="display: flex; justify-content: space-between; align-items: center;">
            <div>
              <div class="settings-item-title" style="font-size: 13.5px; font-weight: 700; color: var(--ink);">3D Plate Tilt Physics</div>
              <div class="settings-item-desc" style="font-size: 11.5px; color: var(--muted);">Tactile card animations on hover</div>
            </div>
            <span style="font-size: 11.5px; color: #16a34a; font-weight: 700;">Enabled</span>
          </div>
        </div>

        <!-- Notifications -->
        <div class="settings-section-card">
          <div class="settings-section-title">
            Notification Alerts
          </div>
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;">
            <div>
              <div class="settings-item-title" style="font-size: 13.5px; font-weight: 700; color: var(--ink);">Device Chat Notifications</div>
              <div class="settings-item-desc" style="font-size: 11.5px; color: var(--muted);">Alerts when peers message you even if tab is closed</div>
            </div>
            ${typeof Notification !== 'undefined' && Notification.permission === 'granted' ? `
              <div style="display: flex; align-items: center; gap: 6px;">
                <span style="font-size: 11px; padding: 3px 8px; background: rgba(34, 197, 94, 0.12); border: 1px solid rgba(34, 197, 94, 0.3); border-radius: 6px; color: #16a34a; font-weight: 700;">Active</span>
                <button type="button" id="btnSettingsTestPush" style="padding: 4px 10px; background: rgba(255, 255, 255, 0.08); border: 1px solid var(--line); border-radius: 6px; color: var(--ink); font-size: 11px; font-weight: 700; cursor: pointer;">Test</button>
              </div>
            ` : `
              <button type="button" id="btnSettingsEnablePush" style="padding: 6px 14px; background: #FFC900; border: 1px solid #E5B500; border-radius: 8px; color: #08090B; font-weight: 800; font-size: 12px; cursor: pointer;">Enable Chat Notifications</button>
            `}
          </div>
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
            <span class="settings-item-title" style="font-size: 13px; color: var(--ink); font-weight: 600;">Booking &amp; Handover Ping</span>
            <input type="checkbox" checked class="settings-checkbox" style="transform: scale(1.15); cursor: pointer;">
          </div>
          <div style="display: flex; justify-content: space-between; align-items: center;">
            <span class="settings-item-title" style="font-size: 13px; color: var(--ink); font-weight: 600;">Return Due Date Reminders</span>
            <input type="checkbox" checked class="settings-checkbox" style="transform: scale(1.15); cursor: pointer;">
          </div>
        </div>

        <!-- Platform Info -->
        <div style="text-align: center; margin-top: 18px; font-size: 11.5px; color: var(--muted);">
          PeerPass · Built by Team Zeficates at MANIT<br>
          <span style="font-weight: 600;">Zeficates Student Innovation</span>
        </div>
      </div>
    `;

    dialog.classList.remove('is-auth-mode');
    if (!dialog.open) dialog.showModal();

    document.getElementById('settingsCloseBtn')?.addEventListener('click', () => dialog.close());

    document.getElementById('btnToggleSettingsTheme')?.addEventListener('click', () => {
      if (window.PeerPassTheme) {
        window.PeerPassTheme.toggleTheme();
        openSettingsModal(); // Refresh view
      }
    });

    document.getElementById('btnSettingsEnablePush')?.addEventListener('click', async () => {
      if (typeof Notification === 'undefined') return;
      try {
        const perm = await Notification.requestPermission();
        if (perm === 'granted') {
          if ('serviceWorker' in navigator) {
            const reg = await navigator.serviceWorker.ready;
            reg?.showNotification('💬 PeerPass Notifications Active', {
              body: 'You will now receive device alerts for new campus messages & bookings!',
              icon: '/assets/icons/icon-192.png',
              badge: '/assets/icons/icon-72.png',
              vibrate: []
            });
          }
          if (typeof window.toast === 'function') {
            window.toast('Chat notifications active! Lock screen alerts enabled.', 'success');
          }
          openSettingsModal();
        }
      } catch (e) {}
    });

    document.getElementById('btnSettingsTestPush')?.addEventListener('click', async () => {
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.ready;
        reg?.showNotification('💬 Test Chat Alert', {
          body: 'Notifications work smoothly on this device!',
          icon: '/assets/icons/icon-192.png',
          badge: '/assets/icons/icon-72.png',
          vibrate: []
        });
        if (typeof window.toast === 'function') {
          window.toast('Test notification sent!', 'success');
        }
      }
    });
  }

  // -------------------------------------------------------------
  // 3. CAMPUS ACTIVITY HUB MODAL
  // -------------------------------------------------------------
  /**
   * Opens the Campus Activity Hub showing borrower status and active requests.
   */
  function openHubModal() {
    const dialog = document.getElementById('appDialog');
    const content = document.getElementById('dialogContent');
    if (!dialog || !content) return;

    const user = window.peerPassGetCurrentUser ? window.peerPassGetCurrentUser() : null;
    const profile = window.peerPassGetCurrentProfile ? window.peerPassGetCurrentProfile() : null;

    if (!user) {
      if (window.peerPassRequireAuth) {
        window.peerPassRequireAuth(openHubModal);
      }
      return;
    }

    // Helper to get deleted IDs tombstone
    const getDeletedIds = () => {
      if (window.PeerPassMarketplace && typeof window.PeerPassMarketplace.getDeletedListingIds === 'function') {
        return window.PeerPassMarketplace.getDeletedListingIds();
      }
      try {
        const raw = localStorage.getItem('peerpass_deleted_listings');
        return raw ? new Set(JSON.parse(raw).map(String)) : new Set();
      } catch (e) {
        return new Set();
      }
    };
    const deletedIds = getDeletedIds();

    // Read real dynamic listings for current student
    let myListings = [];
    try {
      const raw = localStorage.getItem('peerpass_custom_listings');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          myListings = parsed.filter(x => x && !deletedIds.has(String(x.id)) && x.status !== 'archived');
        }
      }
    } catch (e) {}

    if (window.PeerPassMarketplace && typeof window.PeerPassMarketplace.getListings === 'function') {
      try {
        const allListings = window.PeerPassMarketplace.getListings();
        if (Array.isArray(allListings)) {
          const userListings = allListings.filter(l => 
            (l.user_id === user.id || (profile?.full_name && l.owner_name === profile.full_name)) &&
            !deletedIds.has(String(l.id)) &&
            l.status !== 'archived'
          );
          userListings.forEach(ul => {
            if (!myListings.some(ml => String(ml.id) === String(ul.id))) {
              myListings.push(ul);
            }
          });
        }
      } catch (e) {}
    }

    // Read real dynamic bookings for current student
    let myBookings = [];
    try {
      const rawB = localStorage.getItem('peerpass_custom_bookings');
      if (rawB) myBookings = JSON.parse(rawB);
    } catch (e) {}

    const itemsLentCount = myListings.length;
    const activeBorrowsCount = myBookings.length;

    content.innerHTML = `
      <div style="padding: 22px 20px; max-height: 88vh; overflow-y: auto; position: relative;">
        <button type="button" id="hubCloseBtn" class="dialog-card-close-x" aria-label="Close Campus Hub"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button>

        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 16px; padding-top: 4px;">
          <div>
            <h2 style="font-size: 21px; font-weight: 800; color: var(--ink); margin: 0 0 2px;">Campus Activity Hub</h2>
            <p style="font-size: 12px; color: var(--muted); margin: 0;">Track your borrowings, returns, and listed items</p>
          </div>
          <button type="button" id="btnHubListNew" style="padding: 8px 14px; background: #F5F3EF; border: 1px solid #F5F3EF; border-radius: 8px; color: #08090B; font-size: 12px; font-weight: 800; cursor: pointer;">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="margin-right:4px; vertical-align:middle;"><path d="M5 12h14M12 5v14"/></svg>List Item
          </button>
        </div>

        <!-- Activity Stats -->
        <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 8px; margin-bottom: 18px;">
          <div style="padding: 12px 8px; text-align: center; background: rgba(0, 0, 0, 0.22); border-radius: 10px; border: 1px solid rgba(255, 255, 255, 0.06);">
            <div style="font-size: 18px; font-weight: 800; color: #F5F3EF;">${activeBorrowsCount}</div>
            <div style="font-size: 10.5px; color: var(--muted); margin-top: 2px;">Active Borrows</div>
          </div>
          <div style="padding: 12px 8px; text-align: center; background: rgba(0, 0, 0, 0.22); border-radius: 10px; border: 1px solid rgba(255, 255, 255, 0.06);">
            <div style="font-size: 18px; font-weight: 800; color: #22c55e;">${itemsLentCount}</div>
            <div style="font-size: 10.5px; color: var(--muted); margin-top: 2px;">Items Lent</div>
          </div>
          <div style="padding: 12px 8px; text-align: center; background: rgba(0, 0, 0, 0.22); border-radius: 10px; border: 1px solid rgba(255, 255, 255, 0.06);">
            <div style="font-size: 18px; font-weight: 800; color: #38bdf8;">100%</div>
            <div style="font-size: 10.5px; color: var(--muted); margin-top: 2px;">Trust Score</div>
          </div>
        </div>

        <!-- Active Borrowings or Empty State -->
        ${activeBorrowsCount > 0 ? `
          <div style="margin-bottom: 18px;">
            <div style="font-size: 12px; font-weight: 800; color: #F5F3EF; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 8px;">Active Borrowings (${activeBorrowsCount})</div>
            <div style="display: flex; flex-direction: column; gap: 8px;">
              ${myBookings.map(b => `
                <div style="display: flex; align-items: center; justify-content: space-between; padding: 10px 12px; background: rgba(0, 0, 0, 0.22); border: 1px solid rgba(255, 255, 255, 0.08); border-radius: 10px;">
                  <div>
                    <strong style="display: block; font-size: 13px; color: var(--ink);">${esc(b.title)}</strong>
                    <span style="font-size: 11px; color: #F5F3EF; font-weight: 700;">₹${esc(b.price)} • ${esc(b.category || 'Gear')}</span>
                  </div>
                  <span style="padding: 2px 7px; background: rgba(56, 189, 248, 0.12); border: 1px solid rgba(56, 189, 248, 0.3); border-radius: 6px; font-size: 10px; font-weight: 700; color: #38bdf8;">
                    ${esc(b.status || 'Active')}
                  </span>
                </div>
              `).join('')}
            </div>
          </div>
        ` : `
          <div style="text-align: center; padding: 36px 16px; background: rgba(0, 0, 0, 0.15); border: 1px dashed rgba(255, 255, 255, 0.12); border-radius: 12px;">
            <div style="display:inline-flex; align-items:center; justify-content:center; width:48px; height:48px; border-radius:50%; background:var(--mint); color:var(--muted); margin:0 auto 10px;"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg></div>
            <h4 style="font-size: 14px; font-weight: 700; color: var(--ink); margin: 0 0 4px;">No active borrowings right now</h4>
            <p style="font-size: 12px; color: var(--muted); margin: 0 0 14px;">Browse campus listings to borrow drafters, cycles, books, and lab gear from peers.</p>
            <button type="button" id="btnHubBrowse" style="padding: 9px 16px; background: rgba(245, 243, 239, 0.08); border: 1px solid rgba(245, 243, 239, 0.25); border-radius: 8px; color: #F5F3EF; font-weight: 800; font-size: 12px; cursor: pointer;">
              Explore Campus Marketplace
            </button>
          </div>
        `}
      </div>
    `;

    dialog.classList.remove('is-auth-mode');
    if (!dialog.open) dialog.showModal();

    document.getElementById('hubCloseBtn')?.addEventListener('click', () => dialog.close());

    document.getElementById('btnHubListNew')?.addEventListener('click', () => {
      dialog.close();
      if (window.PeerPassListingCreate) {
        window.PeerPassListingCreate.openListItemModal();
      }
    });

    document.getElementById('btnHubBrowse')?.addEventListener('click', () => {
      dialog.close();
    });
  }

  // -------------------------------------------------------------
  // 4. "HOW IT WORKS" WALKTHROUGH MODAL
  // -------------------------------------------------------------
  function openHowItWorksModal() {
    const dialog = document.getElementById('appDialog');
    const content = document.getElementById('dialogContent');
    if (!dialog || !content) return;

    content.innerHTML = `
      <div style="padding: 22px 20px; max-height: 88vh; overflow-y: auto; position: relative;">
        <button type="button" id="howItWorksCloseBtn" class="dialog-card-close-x" aria-label="Close How It Works"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button>

        <div style="text-align: center; margin-bottom: 20px; padding-top: 4px;">
          <div style="display: inline-flex; align-items: center; gap: 6px; padding: 4px 12px; background: rgba(245, 243, 239, 0.08); border: 1px solid rgba(245, 243, 239, 0.2); border-radius: 999px; font-size: 11px; font-weight: 700; color: #F5F3EF; margin-bottom: 8px;">
            <span>HOW IT WORKS · 4 SIMPLE STEPS</span>
          </div>
          <h2 style="font-size: 21px; font-weight: 800; color: var(--ink); margin: 0 0 4px;">How PeerPass Works</h2>
          <p style="font-size: 12.5px; color: var(--muted); margin: 0;">Borrowing and lending gear safely within MANIT Bhopal</p>
        </div>

        <div style="display: flex; flex-direction: column; gap: 14px; margin-bottom: 20px;">
          <div style="display: flex; gap: 12px; align-items: flex-start; padding: 12px; background: rgba(0, 0, 0, 0.22); border-radius: 12px; border: 1px solid rgba(255, 255, 255, 0.06);">
            <div style="width: 28px; height: 28px; border-radius: 50%; background: #F5F3EF; color: #08090B; font-weight: 800; font-size: 13px; display: flex; align-items: center; justify-content: center; flex-shrink: 0;">1</div>
            <div>
              <div style="font-size: 13.5px; font-weight: 700; color: var(--ink);">Find What You Need</div>
              <div style="font-size: 12px; color: var(--muted); margin-top: 2px;">Search for calculators, cycles, kettles, or ethnic wear listed by verified MANIT hostellers.</div>
            </div>
          </div>

          <div style="display: flex; gap: 12px; align-items: flex-start; padding: 12px; background: rgba(0, 0, 0, 0.22); border-radius: 12px; border: 1px solid rgba(255, 255, 255, 0.06);">
            <div style="width: 28px; height: 28px; border-radius: 50%; background: #F5F3EF; color: #08090B; font-weight: 800; font-size: 13px; display: flex; align-items: center; justify-content: center; flex-shrink: 0;">2</div>
            <div>
              <div style="font-size: 13.5px; font-weight: 700; color: var(--ink);">Connect with Owner</div>
              <div style="font-size: 12px; color: var(--muted); margin-top: 2px;">Send an instant request. Coordinate quick campus handover at SAC, hostel porch, or library.</div>
            </div>
          </div>

          <div style="display: flex; gap: 12px; align-items: flex-start; padding: 12px; background: rgba(0, 0, 0, 0.22); border-radius: 12px; border: 1px solid rgba(255, 255, 255, 0.06);">
            <div style="width: 28px; height: 28px; border-radius: 50%; background: #F5F3EF; color: #08090B; font-weight: 800; font-size: 13px; display: flex; align-items: center; justify-content: center; flex-shrink: 0;">3</div>
            <div>
              <div style="font-size: 13.5px; font-weight: 700; color: var(--ink);">Use During Your Exam or Event</div>
              <div style="font-size: 12px; color: var(--muted); margin-top: 2px;">Enjoy verified equipment at 90% less than store cost without having to purchase bulky gear.</div>
            </div>
          </div>

          <div style="display: flex; gap: 12px; align-items: flex-start; padding: 12px; background: rgba(0, 0, 0, 0.22); border-radius: 12px; border: 1px solid rgba(255, 255, 255, 0.06);">
            <div style="width: 28px; height: 28px; border-radius: 50%; background: #F5F3EF; color: #08090B; font-weight: 800; font-size: 13px; display: flex; align-items: center; justify-content: center; flex-shrink: 0;">4</div>
            <div>
              <div style="font-size: 13.5px; font-weight: 700; color: var(--ink);">Return & Instant Deposit Refund</div>
              <div style="font-size: 12px; color: var(--muted); margin-top: 2px;">Hand back the item, get your security deposit refunded, and leave a friendly peer rating!</div>
            </div>
          </div>
        </div>

        <button type="button" id="btnCloseHowItWorks" style="width: 100%; padding: 12px; background: #F5F3EF; border: 1px solid #F5F3EF; border-radius: 10px; color: #08090B; font-weight: 800; font-size: 13.5px; cursor: pointer; box-shadow: 0 4px 16px rgba(245, 243, 239, 0.25);">
          Got It, Thanks!
        </button>
      </div>
    `;

    dialog.classList.remove('is-auth-mode');
    if (!dialog.open) dialog.showModal();

    document.getElementById('howItWorksCloseBtn')?.addEventListener('click', () => dialog.close());
    document.getElementById('btnCloseHowItWorks')?.addEventListener('click', () => {
      dialog.close();
    });
  }

  // -------------------------------------------------------------
  // 5. ABOUT TEAM ZEFICATES MODAL
  // -------------------------------------------------------------
  function openZeficatesModal() {
    const dialog = document.getElementById('appDialog');
    const content = document.getElementById('dialogContent');
    if (!dialog || !content) return;

    content.innerHTML = `
      <div style="text-align: center; padding: 24px 16px; position: relative;">
        <button type="button" id="zefCloseBtn" class="dialog-card-close-x" aria-label="Close Team Zeficates"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button>

        <div style="width: 72px; height: 72px; margin: 4px auto 12px; border-radius: 50%; overflow: hidden; background: #fff; display: flex; align-items: center; justify-content: center; border: 2px solid #F5F3EF;">
          <img src="assets/zeficates-logo.jpg" alt="Team Zeficates Student Innovation Logo" style="width: 100%; height: 100%; object-fit: contain;">
        </div>
        <div style="color: #FFC900; font-weight: 800; font-size: 10.5px; letter-spacing: 1.5px; margin-bottom: 4px;">STUDENT INNOVATION TEAM</div>
        <h2 style="font-size: 22px; font-weight: 800; letter-spacing: 2px; margin: 0 0 6px; color: var(--ink);">Z E F I C A T E S</h2>
        <div style="font-size: 12.5px; font-weight: 700; color: var(--muted); margin-bottom: 12px;">Student Innovation &amp; Campus Technology</div>
        <p style="font-size: 13px; color: var(--muted); line-height: 1.6; margin: 0 0 18px;">
          Building student-first micro-economies and peer sharing networks across premier Indian engineering universities.
        </p>
        <button type="button" id="btnCloseZefModal" style="padding: 10px 24px; background: #F5F3EF; border: 1px solid #F5F3EF; border-radius: 8px; color: #08090B; font-weight: 800; font-size: 13px; cursor: pointer;">
          Close
        </button>
      </div>
    `;

    dialog.classList.remove('is-auth-mode');
    if (!dialog.open) dialog.showModal();

    document.getElementById('zefCloseBtn')?.addEventListener('click', () => dialog.close());
    document.getElementById('btnCloseZefModal')?.addEventListener('click', () => {
      dialog.close();
    });
  }

  // -------------------------------------------------------------
  // 5A-2. CAMPUS CREDITS: COMING SOON DISPLAY / POPUP
  // -------------------------------------------------------------
  function openCreditsComingSoonModal() {
    const dialog = document.getElementById('appDialog');
    const content = document.getElementById('dialogContent');
    if (!dialog || !content) return;

    content.innerHTML = `
      <div style="text-align: center; padding: 26px 20px 22px; position: relative; max-width: 360px; margin: 0 auto;">
        <button type="button" id="creditsCloseBtn" class="dialog-card-close-x" aria-label="Close" style="position: absolute; top: 12px; right: 12px; background: transparent; border: none; color: var(--muted); cursor: pointer; padding: 6px;">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>

        <div style="width: 62px; height: 62px; margin: 6px auto 14px; border-radius: 50%; background: rgba(251, 191, 36, 0.12); border: 1.5px solid rgba(251, 191, 36, 0.35); display: flex; align-items: center; justify-content: center; color: #fbbf24;">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="9"/>
            <path d="M12 6v12M9 9h6"/>
          </svg>
        </div>

        <div style="color: #fbbf24; font-weight: 800; font-size: 11px; letter-spacing: 1.5px; text-transform: uppercase; margin-bottom: 6px;">
          CAMPUS CREDITS
        </div>
        <h2 style="font-size: 22px; font-weight: 800; margin: 0 0 8px; color: var(--ink);">
          Coming Soon
        </h2>
        <p style="font-size: 13.5px; color: var(--muted); line-height: 1.55; margin: 0 0 20px;">
          Campus Trust &amp; Rental Credits are currently in development. You will soon be able to earn and redeem credits for verified peer handovers!
        </p>

        <button type="button" id="btnCloseCreditsModal" style="width: 100%; padding: 11px 20px; background: #fbbf24; border: 1px solid #f59e0b; border-radius: 10px; color: #08090B; font-weight: 800; font-size: 13.5px; cursor: pointer; transition: transform 0.15s ease;">
          Got It
        </button>
      </div>
    `;

    dialog.classList.remove('is-auth-mode', 'is-listing-form-mode', 'is-chat-mode', 'is-favorites-mode');
    if (!dialog.open) dialog.showModal();

    document.getElementById('creditsCloseBtn')?.addEventListener('click', () => dialog.close());
    document.getElementById('btnCloseCreditsModal')?.addEventListener('click', () => dialog.close());
  }

  // -------------------------------------------------------------
  // 5B. CAMPUS SELECTOR MODAL ("Campus")
  // -------------------------------------------------------------
  /**
   * Opens the Campus Selection modal for students to choose their university.
   * Currently active: MANIT Bhopal.
   */
  function openCampusSelectModal() {
    const dialog = document.getElementById('appDialog');
    const content = document.getElementById('dialogContent');
    if (!dialog || !content) return;

    content.innerHTML = `
      <div style="padding: 22px 20px; max-height: 88vh; overflow-y: auto; position: relative;">
        <button type="button" id="campusModalCloseBtn" class="dialog-card-close-x" aria-label="Close"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button>

        <div style="text-align: center; margin-bottom: 20px; padding-top: 6px;">
          <div style="width: 48px; height: 48px; margin: 0 auto 10px; background: var(--mint); border: 1px solid var(--line); border-radius: 50%; display: flex; align-items: center; justify-content: center; color: var(--ink);"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 20h20"/><path d="m12 2-9 4.5V9h18V6.5Z"/><path d="M5 9v11"/><path d="M19 9v11"/><path d="M9 9v11"/><path d="M15 9v11"/></svg></div>
          <h2 style="font-size: 21px; font-weight: 800; color: var(--ink); margin: 0 0 4px;">Select Campus</h2>
          <p style="font-size: 12.5px; color: var(--muted); margin: 0;">PeerPass connects verified student peer networks</p>
        </div>

        <div style="display: flex; flex-direction: column; gap: 10px; margin-bottom: 20px;">
          <!-- Active Campus: MANIT Bhopal -->
          <div class="campus-option-card active" style="display: flex; align-items: center; justify-content: space-between; padding: 14px 16px; border-radius: 14px; background: rgba(245, 243, 239, 0.08); border: 2px solid #F5F3EF; cursor: pointer; transition: all 0.2s;">
            <div style="display: flex; align-items: center; gap: 12px;">
              <span style="display:inline-flex; align-items:center; justify-content:center; width:36px; height:36px; border-radius:8px; background:var(--mint); color:var(--ink);"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/></svg></span>
              <div>
                <div style="font-size: 14px; font-weight: 800; color: var(--ink); display: flex; align-items: center; gap: 6px;">
                  <span>MANIT Bhopal</span>
                  <span style="font-size: 9.5px; padding: 2px 7px; border-radius: 999px; background: rgba(34, 197, 94, 0.15); color: #22c55e; border: 1px solid rgba(34, 197, 94, 0.3); font-weight: 800;">ACTIVE</span>
                </div>
                <div style="font-size: 11.5px; color: var(--muted); margin-top: 2px;">Maulana Azad National Institute of Technology</div>
              </div>
            </div>
            <div style="width: 24px; height: 24px; border-radius: 50%; background: var(--ink); color: var(--surface); display: flex; align-items: center; justify-content: center;"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg></div>
          </div>

          <!-- Upcoming Campuses -->
          <div style="opacity: 0.55; display: flex; align-items: center; justify-content: space-between; padding: 13px 16px; border-radius: 14px; background: rgba(0, 0, 0, 0.15); border: 1px solid rgba(255, 255, 255, 0.08); cursor: not-allowed;">
            <div style="display: flex; align-items: center; gap: 12px;">
              <span style="display:inline-flex; align-items:center; justify-content:center; width:34px; height:34px; border-radius:8px; background:var(--mint); color:var(--muted);"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 20h20"/><path d="m12 2-9 4.5V9h18V6.5Z"/><path d="M5 9v11"/><path d="M19 9v11"/><path d="M9 9v11"/><path d="M15 9v11"/></svg></span>
              <div>
                <div style="font-size: 13.5px; font-weight: 700; color: var(--ink);">IIT Bombay</div>
                <div style="font-size: 11px; color: var(--muted);">Powai, Mumbai</div>
              </div>
            </div>
            <span style="font-size: 10px; font-weight: 700; color: #FFC900; background: rgba(255, 201, 0, 0.1); border: 1px solid rgba(255, 201, 0, 0.25); padding: 3px 8px; border-radius: 6px;">Coming Soon</span>
          </div>

          <div style="opacity: 0.55; display: flex; align-items: center; justify-content: space-between; padding: 13px 16px; border-radius: 14px; background: rgba(0, 0, 0, 0.15); border: 1px solid rgba(255, 255, 255, 0.08); cursor: not-allowed;">
            <div style="display: flex; align-items: center; gap: 12px;">
              <span style="display:inline-flex; align-items:center; justify-content:center; width:34px; height:34px; border-radius:8px; background:var(--mint); color:var(--muted);"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 22v-4a2 2 0 0 0-2-2v0a2 2 0 0 0-2 2v4"/><path d="M18 22V5l-6-3-6 3v17"/><path d="M6 10h12"/><path d="M6 14h12"/><path d="M6 18h12"/></svg></span>
              <div>
                <div style="font-size: 13.5px; font-weight: 700; color: var(--ink);">BITS Pilani</div>
                <div style="font-size: 11px; color: var(--muted);">Pilani Campus, Rajasthan</div>
              </div>
            </div>
            <span style="font-size: 10px; font-weight: 700; color: #FFC900; background: rgba(255, 201, 0, 0.1); border: 1px solid rgba(255, 201, 0, 0.25); padding: 3px 8px; border-radius: 6px;">Coming Soon</span>
          </div>

          <div style="opacity: 0.55; display: flex; align-items: center; justify-content: space-between; padding: 13px 16px; border-radius: 14px; background: rgba(0, 0, 0, 0.15); border: 1px solid rgba(255, 255, 255, 0.08); cursor: not-allowed;">
            <div style="display: flex; align-items: center; gap: 12px;">
              <span style="display:inline-flex; align-items:center; justify-content:center; width:34px; height:34px; border-radius:8px; background:var(--mint); color:var(--muted);"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect width="16" height="20" x="4" y="2" rx="2" ry="2"/><path d="M9 22v-4h6v4"/><path d="M8 6h.01"/><path d="M16 6h.01"/><path d="M8 10h.01"/><path d="M16 10h.01"/><path d="M8 14h.01"/><path d="M16 14h.01"/></svg></span>
              <div>
                <div style="font-size: 13.5px; font-weight: 700; color: var(--ink);">NIT Trichy</div>
                <div style="font-size: 11px; color: var(--muted);">National Institute of Technology, Trichy</div>
              </div>
            </div>
            <span style="font-size: 10px; font-weight: 700; color: #FFC900; background: rgba(255, 201, 0, 0.1); border: 1px solid rgba(255, 201, 0, 0.25); padding: 3px 8px; border-radius: 6px;">Coming Soon</span>
          </div>
        </div>

        <button type="button" id="btnConfirmCampus" style="width: 100%; padding: 12px; background: #F5F3EF; border: 1px solid #F5F3EF; border-radius: 10px; color: #08090B; font-size: 13.5px; font-weight: 800; cursor: pointer; box-shadow: 0 4px 16px rgba(245, 243, 239, 0.25);">
          Continue with MANIT Bhopal
        </button>
      </div>
    `;

    dialog.classList.remove('is-auth-mode');
    if (!dialog.open) dialog.showModal();

    document.getElementById('campusModalCloseBtn')?.addEventListener('click', () => dialog.close());
    document.getElementById('btnConfirmCampus')?.addEventListener('click', () => {
      dialog.close();
      toast('Connected to MANIT Bhopal Campus Hub.', 'success');
    });
  }

  // -------------------------------------------------------------
  // 5C. MY LISTINGS MODAL (Drawer Tab 2)
  // -------------------------------------------------------------
  function openMyListingsModal() {
    const dialog = document.getElementById('appDialog');
    const content = document.getElementById('dialogContent');
    if (!dialog || !content) return;

    const getDeletedIds = () => {
      if (window.PeerPassMarketplace && typeof window.PeerPassMarketplace.getDeletedListingIds === 'function') {
        return window.PeerPassMarketplace.getDeletedListingIds();
      }
      try {
        const raw = localStorage.getItem('peerpass_deleted_listings');
        return raw ? new Set(JSON.parse(raw).map(String)) : new Set();
      } catch (e) {
        return new Set();
      }
    };
    const deletedIds = getDeletedIds();

    let myListings = [];
    try {
      const raw = localStorage.getItem('peerpass_custom_listings');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          myListings = parsed.filter(x => x && !deletedIds.has(String(x.id)) && x.status !== 'archived');
        }
      }
    } catch (e) {}

    // Synchronize with active marketplace listings owned by current user
    if (window.PeerPassMarketplace && typeof window.PeerPassMarketplace.isItemOwner === 'function') {
      const allMarketListings = window.PeerPassMarketplace.getListings() || [];
      allMarketListings.forEach(it => {
        const sId = String(it.id);
        if (window.PeerPassMarketplace.isItemOwner(it) && !deletedIds.has(sId) && it.status !== 'archived' && !myListings.some(x => String(x.id) === sId)) {
          myListings.push(it);
        }
      });
    }

    const hasItems = Array.isArray(myListings) && myListings.length > 0;

    content.innerHTML = `
      <div style="padding: 22px 20px; max-height: 88vh; overflow-y: auto; position: relative;">
        <button type="button" id="myListingsCloseBtn" class="dialog-card-close-x" aria-label="Close"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button>

        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 18px; padding-top: 4px; gap: 10px;">
          <div>
            <h2 style="font-size: 21px; font-weight: 800; color: var(--ink); margin: 0 0 2px;">My Listings</h2>
            <p style="font-size: 12px; color: var(--muted); margin: 0;">Gear and items you have published to campus</p>
          </div>
          <button type="button" id="btnListNewFromModal" style="padding: 8px 14px; background: #FFC900; border: 1px solid #E5B500; border-radius: 8px; color: #08090B; font-size: 12px; font-weight: 800; cursor: pointer; box-shadow: 0 2px 8px rgba(255, 201, 0, 0.3); flex-shrink: 0;">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="margin-right:4px; vertical-align:middle;"><path d="M5 12h14M12 5v14"/></svg>List items
          </button>
        </div>

        ${hasItems ? `
          <div style="display: flex; flex-direction: column; gap: 10px; margin-bottom: 16px;">
            ${myListings.map(item => `
              <div class="my-listing-row" data-listing-id="${esc(item.id)}" style="display: flex; align-items: center; justify-content: space-between; padding: 12px 14px; background: var(--mint, #F1F5F9); border: 1px solid var(--line, #E2E8F0); border-radius: 12px; gap: 10px; cursor: pointer; transition: all 0.2s;">
                <div style="display: flex; align-items: center; gap: 10px; overflow: hidden; flex: 1;">
                  ${item.image_url ? `
                    <div style="position: relative; width: 44px; height: 44px; border-radius: 8px; overflow: hidden; flex-shrink: 0; border: 1px solid var(--line, #E2E8F0); background: #000;">
                      <img src="${esc(item.image_url)}" alt="${esc(item.title)}" style="width: 100%; height: 100%; object-fit: cover;">
                      ${item.images && item.images.length > 1 ? `
                        <span style="position: absolute; bottom: 2px; right: 2px; background: rgba(0,0,0,0.75); color: #fff; font-size: 8.5px; font-weight: 800; padding: 1px 3px; border-radius: 3px;">+${item.images.length - 1}</span>
                      ` : ''}
                    </div>
                  ` : ''}
                  <div style="overflow: hidden; flex: 1;">
                    <strong style="display: block; font-size: 13.5px; color: var(--ink); margin-bottom: 2px; text-overflow: ellipsis; overflow: hidden; white-space: nowrap;">${esc(item.title)}</strong>
                    <span style="font-size: 11px; color: var(--muted); font-weight: 700;">${item.listing_type === 'sell' ? `₹${esc(item.selling_price || item.price)} (For Sale)` : (item.listing_type === 'both' ? `₹${esc(item.price)}/day • Buy ₹${esc(item.selling_price || item.price)}` : `₹${esc(item.price)}/day`)} • ${esc(item.category)} ${item.images && item.images.length > 1 ? `• ${item.images.length} photos` : ''}</span>
                  </div>
                </div>
                <div style="display: flex; align-items: center; gap: 8px; flex-shrink: 0;">
                  <span style="padding: 3px 8px; background: rgba(34, 197, 94, 0.12); border: 1px solid rgba(34, 197, 94, 0.3); border-radius: 6px; font-size: 10.5px; font-weight: 700; color: #22c55e;">
                    Active
                  </span>
                  <button type="button" class="btn-delete-listing" data-delete-id="${esc(item.id)}" title="Delete" style="display: inline-flex; align-items: center; gap: 4px; padding: 6px 11px; background: #fee2e2; border: 1px solid #fca5a5; border-radius: 6px; color: #b91c1c; font-size: 11.5px; font-weight: 700; cursor: pointer; transition: all 0.15s;">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>
                    Delete
                  </button>
                </div>
              </div>
            `).join('')}
          </div>
        ` : `
          <div style="text-align: center; padding: 40px 16px; background: var(--mint, #F1F5F9); border: 1px dashed var(--line, #CBD5E1); border-radius: 14px; margin-bottom: 16px;">
            <div style="display:inline-flex; align-items:center; justify-content:center; width:48px; height:48px; border-radius:50%; background:var(--mint); color:var(--muted); margin:0 auto 10px;"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m7.5 4.27 9 5.15"/><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/></svg></div>
            <h4 style="font-size: 15px; font-weight: 700; color: var(--ink); margin: 0 0 4px;">No gear listed yet</h4>
            <p style="font-size: 12px; color: var(--muted); margin: 0 0 16px;">Have a calculator, lab coat, cycle, or drafter? List it to help batchmates save money!</p>
            <button type="button" id="btnListFirstItem" style="padding: 10px 20px; background: #FFC900; border: 1px solid #E5B500; border-radius: 10px; color: #08090B; font-size: 13px; font-weight: 800; cursor: pointer; box-shadow: 0 4px 16px rgba(255, 201, 0, 0.35);">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="margin-right:4px; vertical-align:middle;"><path d="M5 12h14M12 5v14"/></svg>List items
            </button>
          </div>
        `}
      </div>
    `;

    dialog.classList.remove('is-auth-mode');
    if (!dialog.open) dialog.showModal();

    document.getElementById('myListingsCloseBtn')?.addEventListener('click', () => dialog.close());

    // Bind Delete buttons on listed items
    content.querySelectorAll('.btn-delete-listing').forEach(btn => {
      btn.addEventListener('click', async e => {
        e.stopPropagation();
        const id = btn.dataset.deleteId;
        if (window.PeerPassMarketplace && typeof window.PeerPassMarketplace.deleteListing === 'function') {
          const success = await window.PeerPassMarketplace.deleteListing(id);
          if (success) {
            openMyListingsModal(); // Re-render My Listings modal immediately
          }
        }
      });
    });

    // Clicking a listing row opens its full details and photo gallery
    content.querySelectorAll('.my-listing-row').forEach(row => {
      row.addEventListener('click', e => {
        if (e.target.closest('.btn-delete-listing')) return;
        const id = row.dataset.listingId;
        const item = myListings.find(x => String(x.id) === String(id));
        if (item && window.PeerPassMarketplace?.openItemDetailsModal) {
          window.PeerPassMarketplace.openItemDetailsModal(item);
        }
      });
    });

    const openCreate = () => {
      dialog.close();
      if (window.PeerPassListingCreate) {
        window.PeerPassListingCreate.openListItemModal();
      }
    };
    document.getElementById('btnListNewFromModal')?.addEventListener('click', openCreate);
    document.getElementById('btnListFirstItem')?.addEventListener('click', openCreate);
  }

  // -------------------------------------------------------------
  // 5D. MY BOOKINGS MODAL (Drawer Tab 3)
  // -------------------------------------------------------------
  function openMyBookingsModal() {
    if (window.PeerPassBookingSystem && typeof window.PeerPassBookingSystem.openMyBookingsModal === 'function') {
      window.PeerPassBookingSystem.openMyBookingsModal();
      return;
    }
    const dialog = document.getElementById('appDialog');
    const content = document.getElementById('dialogContent');
    if (!dialog || !content) return;

    let myBookings = [];
    try {
      const raw = localStorage.getItem('peerpass_custom_bookings');
      if (raw) myBookings = JSON.parse(raw);
    } catch (e) {}

    const hasBookings = Array.isArray(myBookings) && myBookings.length > 0;

    content.innerHTML = `
      <div style="padding: 22px 20px; max-height: 88vh; overflow-y: auto; position: relative;">
        <button type="button" id="myBookingsCloseBtn" class="dialog-card-close-x" aria-label="Close"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button>

        <div style="text-align: center; margin-bottom: 20px; padding-top: 4px;">
          <div style="width: 48px; height: 48px; margin: 0 auto 10px; background: var(--mint); border: 1px solid var(--line); border-radius: 50%; display: flex; align-items: center; justify-content: center; color: var(--ink);"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect width="18" height="18" x="3" y="4" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg></div>
          <h2 style="font-size: 21px; font-weight: 800; color: var(--ink); margin: 0 0 4px;">My Bookings</h2>
          <p style="font-size: 12.5px; color: var(--muted); margin: 0;">Track borrowed items, returns, and security deposits</p>
        </div>

        ${hasBookings ? `
          <div style="display: flex; flex-direction: column; gap: 10px; margin-bottom: 16px;">
            ${myBookings.map(item => `
              <div style="display: flex; align-items: center; justify-content: space-between; padding: 12px 14px; background: rgba(0, 0, 0, 0.22); border: 1px solid rgba(255, 255, 255, 0.08); border-radius: 12px;">
                <div>
                  <strong style="display: block; font-size: 13.5px; color: var(--ink); margin-bottom: 2px;">${esc(item.title)}</strong>
                  <span style="font-size: 11px; color: #F5F3EF; font-weight: 700;">₹${esc(item.price)} • ${esc(item.category || 'Gear')}</span>
                  ${item.owner_name ? `<div style="font-size: 11px; color: var(--muted); margin-top: 2px;">Owner: ${esc(item.owner_name)}</div>` : ''}
                </div>
                <span style="padding: 3px 8px; background: rgba(56, 189, 248, 0.12); border: 1px solid rgba(56, 189, 248, 0.3); border-radius: 6px; font-size: 10.5px; font-weight: 700; color: #38bdf8;">
                  ${esc(item.status || 'Active')}
                </span>
              </div>
            `).join('')}
          </div>
        ` : `
          <div style="text-align: center; padding: 40px 16px; background: rgba(0, 0, 0, 0.15); border: 1px dashed rgba(255, 255, 255, 0.12); border-radius: 14px; margin-bottom: 16px;">
            <div style="display:inline-flex; align-items:center; justify-content:center; width:48px; height:48px; border-radius:50%; background:var(--mint); color:var(--muted); margin:0 auto 10px;"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="18.5" cy="17.5" r="3.5"/><circle cx="5.5" cy="17.5" r="3.5"/><path d="M12 17.5V14l-3-3 4-3 2 3h2"/></svg></div>
            <h4 style="font-size: 14.5px; font-weight: 700; color: var(--ink); margin: 0 0 4px;">No active borrowings</h4>
            <p style="font-size: 12px; color: var(--muted); margin: 0 0 16px;">Need drafters, calculators, or event gear? Browse items listed by verified MANIT peers.</p>
            <button type="button" id="btnExploreMarketFromBookings" style="padding: 10px 20px; background: #F5F3EF; border: 1px solid #F5F3EF; border-radius: 10px; color: #08090B; font-size: 13px; font-weight: 800; cursor: pointer;">
              Explore Campus Marketplace
            </button>
          </div>
        `}
      </div>
    `;

    dialog.classList.remove('is-auth-mode');
    if (!dialog.open) dialog.showModal();

    document.getElementById('myBookingsCloseBtn')?.addEventListener('click', () => dialog.close());
    document.getElementById('btnExploreMarketFromBookings')?.addEventListener('click', () => {
      dialog.close();
    });
  }
  // -------------------------------------------------------------
  // 6. GLOBAL EVENT BINDINGS & SIDEBAR TAB CONTROLLER
  // -------------------------------------------------------------
  function setActiveDrawerTab(activeId) {
    const allTabs = document.querySelectorAll('.nav-drawer-item');
    allTabs.forEach(t => {
      if (activeId && (t.id === activeId || t.getAttribute('data-tab') === activeId)) {
        t.classList.add('active');
      } else {
        t.classList.remove('active');
      }
    });
  }

  function bindHubTriggers() {
    // Campus Selector ("Campus" button)
    document.querySelectorAll('#campusSelect, .campus-select').forEach(btn => {
      btn.addEventListener('click', e => {
        e.preventDefault();
        openCampusSelectModal();
      });
    });

    // Drawer Tab: Messages (Real-Time Chat)
    document.getElementById('drawerTabMessages')?.addEventListener('click', e => {
      e.preventDefault();
      setActiveDrawerTab('drawerTabMessages');
      if (window.PeerPassChat && typeof window.PeerPassChat.openChatModal === 'function') {
        window.PeerPassChat.openChatModal();
      }
    });

    // Drawer Tab: Favourites
    document.querySelectorAll('#drawerTabFavorites, #topLinkFavorites').forEach(btn => {
      btn.addEventListener('click', e => {
        e.preventDefault();
        setActiveDrawerTab('drawerTabFavorites');
        if (window.PeerPassMarketplace && typeof window.PeerPassMarketplace.openFavoritesModal === 'function') {
          window.PeerPassMarketplace.openFavoritesModal();
        }
      });
    });

    // Drawer Tab: My Listings (Fixed highlight bug: only active when activeTab === 'my-listings')
    document.querySelectorAll('#drawerTabListings, #topLinkListings, #myListings').forEach(btn => {
      btn.addEventListener('click', e => {
        e.preventDefault();
        setActiveDrawerTab('drawerTabListings');
        openMyListingsModal();
      });
    });

    // Drawer Tab: Incoming Requests
    document.querySelectorAll('#drawerTabIncoming').forEach(btn => {
      btn.addEventListener('click', () => {
        setActiveDrawerTab('drawerTabIncoming');
      });
    });

    // Drawer Tab: My Bookings
    document.querySelectorAll('#drawerTabBookings, #topLinkBookings, #myBookings').forEach(btn => {
      btn.addEventListener('click', e => {
        e.preventDefault();
        setActiveDrawerTab('drawerTabBookings');
        if (window.PeerPassBookingSystem && typeof window.PeerPassBookingSystem.openMyBookingsModal === 'function') {
          window.PeerPassBookingSystem.openMyBookingsModal();
        } else {
          openMyBookingsModal();
        }
      });
    });

    // Drawer Tab: Credits -> Coming Soon Popup
    document.querySelectorAll('#drawerTabCredits, #creditsButton').forEach(btn => {
      btn.addEventListener('click', e => {
        e.preventDefault();
        setActiveDrawerTab('drawerTabCredits');
        openCreditsComingSoonModal();
      });
    });

    // Drawer Tab & Navbar: Settings ("settind")
    document.querySelectorAll('#navSettings, #footerNavSettings, #drawerTabSettings, [data-menu="settind"], .top-settings-link, #navSettingsLink, [data-action="settings"]').forEach(btn => {
      btn.addEventListener('click', e => {
        e.preventDefault();
        setActiveDrawerTab('drawerTabSettings');
        openSettingsModal();
      });
    });

    // Reset active sidebar tabs when appDialog closes
    const appDialog = document.getElementById('appDialog');
    if (appDialog) {
      appDialog.addEventListener('close', () => {
        setActiveDrawerTab(null);
      });
    }

    // Campus Hub trigger
    document.querySelectorAll('#campusHubButton, .campus-hub-link, [data-action="hub"]').forEach(btn => {
      btn.addEventListener('click', e => {
        e.preventDefault();
        if (window.PeerPassBookingSystem && typeof window.PeerPassBookingSystem.openNotificationsPanel === 'function') {
          window.PeerPassBookingSystem.openNotificationsPanel();
        } else {
          openHubModal();
        }
      });
    });

    // How it works trigger
    document.querySelectorAll('a[href="#how-it-works"], #howItWorksLink, .how-it-works-link, [data-action="how-it-works"]').forEach(btn => {
      btn.addEventListener('click', e => {
        e.preventDefault();
        openHowItWorksModal();
      });
    });

    // Zeficates showcase trigger
    document.querySelectorAll('#zeficatesModalLink, .parent-company-pill, .zef-showcase-link').forEach(btn => {
      btn.addEventListener('click', e => {
        e.preventDefault();
        openZeficatesModal();
      });
    });
  }

  // Exports
  window.PeerPassHub = {
    openHubModal,
    openSettingsModal,
    openHowItWorksModal,
    openZeficatesModal,
    openCreditsComingSoonModal,
    openCampusSelectModal,
    openMyListingsModal,
    openMyBookingsModal,
    setActiveDrawerTab
  };
  window.openCreditsComingSoonModal = openCreditsComingSoonModal;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindHubTriggers);
  } else {
    bindHubTriggers();
  }

})();
