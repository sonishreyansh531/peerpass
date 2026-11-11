/**
 * ====================================================================
 * PEERPASS CAMPUS MARKETPLACE - LISTINGS & CATALOG MODULE
 * ====================================================================
 * 
 * Campus: Maulana Azad National Institute of Technology (MANIT), Bhopal
 * Parent Platform: Team ZEFICATES
 * 
 * RESPONSIBILITY:
 * 1. Manages campus marketplace items (listings state, favorites, filters).
 * 2. Loads listings from Supabase 'listings' table AND persistent browser
 *    storage ('peerpass_custom_listings') to guarantee items never disappear
 *    upon page refresh.
 * 3. Real-time synchronization via Supabase Realtime subscriptions.
 * 4. Renders responsive item cards with 3D tilt plate animation physics.
 * 5. Handles search query filtering, category pill toggles, and price sorting.
 * 6. Item details dialog with cost calculation and borrow request booking.
 * 
 * EXPORTS:
 * window.PeerPassMarketplace = {
 *   loadRealListings,
 *   renderListings,
 *   setCategory,
 *   setSearchTerm,
 *   getListings: () => listings
 * }
 * ====================================================================
 */

(function() {
  'use strict';

  // -------------------------------------------------------------
  // 1. STATE & STORAGE KEYS
  // -------------------------------------------------------------
  const STORAGE_CUSTOM_LISTINGS = 'peerpass_custom_listings';
  const STORAGE_FAVORITES = 'peerpass_favorites';

  let listings = [];
  let activeCategory = 'All';
  let currentSortMode = 'recommended';
  let searchTerm = '';
  let favorites = new Set();

  // Load saved favorites
  try {
    const savedFavs = JSON.parse(localStorage.getItem(STORAGE_FAVORITES) || '[]');
    favorites = new Set(savedFavs);
  } catch (e) {}

  // -------------------------------------------------------------
  // 2. VERIFIED MANIT CAMPUS SEED GEAR (Academic & Hostel Essentials)
  // -------------------------------------------------------------
  const DEFAULT_CAMPUS_ITEMS = [];

  // -------------------------------------------------------------
  // 3. PERSISTENT LISTINGS LOADING (Supabase + localStorage)
  // -------------------------------------------------------------
  /**
   * Normalizes a raw database or local object into consistent UI structure.
   */
  function normalizeListing(row) {
    if (!row) return null;
    const priceNum = Number(row.price) || 0;
    let cleanOwner = row.owner_name || 'Verified Student';
    if (/^\d+$/.test(String(cleanOwner).trim())) {
      cleanOwner = 'Verified Student';
    }

    // Robust multi-photo extraction (supports array, JSON string, or single image_url)
    let images = [];
    if (Array.isArray(row.images) && row.images.length > 0) {
      images = row.images.filter(Boolean);
    } else if (typeof row.images === 'string' && row.images.trim().startsWith('[')) {
      try {
        const parsed = JSON.parse(row.images);
        if (Array.isArray(parsed)) images = parsed.filter(Boolean);
      } catch (e) {}
    }

    if (images.length === 0 && row.image_url) {
      const rawUrl = String(row.image_url).trim();
      if (rawUrl.startsWith('[') && rawUrl.endsWith(']')) {
        try {
          const parsed = JSON.parse(rawUrl);
          if (Array.isArray(parsed)) images = parsed.filter(Boolean);
        } catch (e) {}
      } else if (rawUrl) {
        images = [rawUrl];
      }
    }

    const primaryImage = images[0] || (typeof row.image_url === 'string' ? row.image_url : '');

    return {
      id: String(row.id),
      user_id: row.user_id ? String(row.user_id) : null,
      title: row.title || 'Campus Item',
      category: row.category || 'Study',
      tag: row.tag || (row.category === 'Free' ? 'FREE TO BORROW' : `${row.category?.toUpperCase() || 'GEAR'}`),
      emoji: row.emoji || getCategoryEmoji(row.category),
      price: priceNum,
      deposit: Number(row.deposit) || 0,
      original_price: Number(row.original_price) || 0,
      image_url: primaryImage,
      images: images.length > 0 ? images : (primaryImage ? [primaryImage] : []),
      owner_name: cleanOwner,
      owner_initial: (cleanOwner[0] || 'S').toUpperCase(),
      rating: row.rating ? Number(row.rating).toFixed(1) : '5.0',
      bg: row.bg || '#fff7ed',
      condition: row.condition || 'Verified student item',
      campus: row.campus || 'MANIT Bhopal',
      status: row.status || 'available',
      created_at: row.created_at || new Date().toISOString()
    };
  }

  function getCategoryEmoji(cat) {
    switch (cat) {
      case 'Study':
        return '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1-2.5-2.5Z"/></svg>';
      case 'Hostel':
        return '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>';
      case 'Cycles':
        return '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="18.5" cy="17.5" r="3.5"/><circle cx="5.5" cy="17.5" r="3.5"/><path d="M12 17.5V14l-3-3 4-3 2 3h2"/></svg>';
      case 'Fest':
        return '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/></svg>';
      case 'Free':
        return '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect width="20" height="14" x="2" y="5" rx="2"/><line x1="2" x2="22" y1="10" y2="10"/></svg>';
      default:
        return '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m7.5 4.27 9 5.15"/><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/></svg>';
    }
  }

  /**
   * Loads listings from Supabase and persistently merges with localStorage.
   * This guarantees that when a user lists an item, it REFLECTS BACK AND
   * NEVER CLEARS OFF ON BROWSER REFRESH!
   */
  async function loadRealListings() {
    let cloudListings = [];
    let localListings = [];

    // 1. Read persistent local listings from localStorage
    try {
      const rawLocal = localStorage.getItem(STORAGE_CUSTOM_LISTINGS);
      if (rawLocal) {
        const parsed = JSON.parse(rawLocal);
        if (Array.isArray(parsed)) {
          localListings = parsed.map(normalizeListing).filter(Boolean);
        }
      }
    } catch (e) {
      console.warn('Local listings read notice:', e);
    }

    // Immediate initial display: Render local + default seeds right away with zero network latency
    const initialCombined = [];
    const initialSeen = new Set();
    localListings.forEach(item => {
      if (!initialSeen.has(item.id)) {
        initialSeen.add(item.id);
        initialCombined.push(item);
      }
    });
    DEFAULT_CAMPUS_ITEMS.forEach(item => {
      if (!initialSeen.has(item.id)) {
        initialSeen.add(item.id);
        initialCombined.push(item);
      }
    });
    listings = initialCombined;
    setupSortButton();
    renderListings();
    updateCategoryCounts();
    updateRealHeroStats();

    // 2. Fetch from Supabase cloud database with timeout protection
    const sb = window.getSupabaseClient ? window.getSupabaseClient() : null;
    if (sb) {
      try {
        const queryPromise = sb
          .from('listings')
          .select('*')
          .eq('status', 'available')
          .order('created_at', { ascending: false });

        const timeoutPromise = new Promise((_, reject) =>
          setTimeout(() => reject(new Error('Supabase fetch timeout')), 3500)
        );

        const res = await Promise.race([queryPromise, timeoutPromise]).catch(err => {
          console.warn('Supabase fetch notice:', err);
          return { data: null, error: err };
        });

        const data = res ? res.data : null;
        const error = res ? res.error : null;

        if (!error && Array.isArray(data) && data.length > 0) {
          cloudListings = data.map(normalizeListing).filter(Boolean);

          const combined = [];
          const seenIds = new Set();
          localListings.forEach(item => {
            if (!seenIds.has(item.id)) {
              seenIds.add(item.id);
              combined.push(item);
            }
          });
          cloudListings.forEach(item => {
            if (!seenIds.has(item.id)) {
              seenIds.add(item.id);
              combined.push(item);
            }
          });
          DEFAULT_CAMPUS_ITEMS.forEach(item => {
            if (!seenIds.has(item.id)) {
              seenIds.add(item.id);
              combined.push(item);
            }
          });
          listings = combined;
          renderListings();
          updateCategoryCounts();
          updateRealHeroStats();
        }
      } catch (err) {
        console.warn('Supabase query notice:', err);
      }
    }

    // 5. Connect real-time WebSocket listener if not already bound
    setupRealtimeListings();
  }

  // -------------------------------------------------------------
  // 4. REALTIME SUPABASE WEBSOCKET SUBSCRIPTION
  // -------------------------------------------------------------
  let realtimeBound = false;
  function setupRealtimeListings() {
    const sb = window.getSupabaseClient ? window.getSupabaseClient() : null;
    if (!sb || realtimeBound) return;
    realtimeBound = true;

    try {
      sb.channel('realtime:listings')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'listings' }, payload => {
          if (payload.eventType === 'INSERT' && payload.new) {
            const newItem = normalizeListing(payload.new);
            if (newItem && !listings.some(x => String(x.id) === String(newItem.id))) {
              listings.unshift(newItem);
              renderListings();
              updateCategoryCounts();
              updateRealHeroStats();
            }
          } else if (payload.eventType === 'DELETE' && payload.old) {
            listings = listings.filter(x => String(x.id) !== String(payload.old.id));
            renderListings();
            updateCategoryCounts();
            updateRealHeroStats();
          }
        })
        .subscribe();
    } catch (err) {
      console.warn('Realtime subscription notice:', err);
    }
  }


  // -------------------------------------------------------------
  // SORT CONTROLLER
  // -------------------------------------------------------------
  function setupSortButton() {
    const btn = document.getElementById('sortButton');
    if (!btn || btn._sortBound) return;
    btn._sortBound = true;

    btn.addEventListener('click', () => {
      if (currentSortMode === 'recommended') {
        currentSortMode = 'price-asc';
        btn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="margin-right:4px;"><path d="m3 16 4 4 4-4M7 20V4M21 8l-4-4-4 4M17 4v16"/></svg> Price: Low to High <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="margin-left:4px;"><path d="m6 9 6 6 6-6"/></svg>`;
      } else if (currentSortMode === 'price-asc') {
        currentSortMode = 'price-desc';
        btn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="margin-right:4px;"><path d="m3 16 4 4 4-4M7 20V4M21 8l-4-4-4 4M17 4v16"/></svg> Price: High to Low <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="margin-left:4px;"><path d="m6 9 6 6 6-6"/></svg>`;
      } else {
        currentSortMode = 'recommended';
        btn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="margin-right:4px;"><path d="m3 16 4 4 4-4M7 20V4M21 8l-4-4-4 4M17 4v16"/></svg> Recommended <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="margin-left:4px;"><path d="m6 9 6 6 6-6"/></svg>`;
      }
      renderListings();
    });
  }

  // -------------------------------------------------------------
  // 5. ITEM CARDS RENDERING & 3D TILT INTEGRATION
  // -------------------------------------------------------------
  function getItemPlaceholderSvg(category) {
    const cat = String(category || '').trim();
    let iconSvg = '';
    let label = 'Campus Gear';

    if (cat === 'Study') {
      label = 'Academic Gear';
      iconSvg = '<svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1-2.5-2.5Z"/><path d="M6 6h10"/><path d="M6 10h10"/></svg>';
    } else if (cat === 'Hostel') {
      label = 'Hostel Gear';
      iconSvg = '<svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75"><path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/></svg>';
    } else if (cat === 'Cycles') {
      label = 'Campus Ride';
      iconSvg = '<svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75"><circle cx="18.5" cy="17.5" r="3.5"/><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="15" cy="5" r="1"/><path d="M12 17.5V14l-3-3 4-3 2 3h2"/></svg>';
    } else if (cat === 'Fest') {
      label = 'Fest Attire';
      iconSvg = '<svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>';
    } else if (cat === 'Free') {
      label = 'Community Share';
      iconSvg = '<svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75"><path d="M20 12V8H6a2 2 0 0 1-2-2c0-1.1.9-2 2-2h12v4"/><path d="M4 6v12c0 1.1.9 2 2 2h14v-4"/><path d="M18 12a2 2 0 0 0-2 2c0 1.1.9 2 2 2h4v-4h-4z"/></svg>';
    } else {
      iconSvg = '<svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="m3 9 18 0"/><path d="m9 21 0-12"/></svg>';
    }

    return `<div class="item-placeholder-ui">${iconSvg}<span class="item-placeholder-label">${label}</span></div>`;
  }

  /**
   * Renders the listings grid based on active category and search filter.
   */
  function renderListings() {
    const grid = document.getElementById('listingGrid') || document.getElementById('listingsGrid') || document.querySelector('.listing-grid') || document.querySelector('.listings-grid');
    if (!grid) return;

    let filtered = listings.filter(item => {
      // Category filter
      if (activeCategory !== 'All' && item.category !== activeCategory) {
        return false;
      }
      // Search filter
      if (searchTerm) {
        const query = searchTerm.toLowerCase();
        const matchesTitle = (item.title || '').toLowerCase().includes(query);
        const matchesCat = (item.category || '').toLowerCase().includes(query);
        const matchesOwner = (item.owner_name || '').toLowerCase().includes(query);
        const matchesCampus = (item.campus || '').toLowerCase().includes(query);
        return matchesTitle || matchesCat || matchesOwner || matchesCampus;
      }
      return true;
    });

    if (currentSortMode === 'price-asc') {
      filtered.sort((a, b) => (Number(a.price) || 0) - (Number(b.price) || 0));
    } else if (currentSortMode === 'price-desc') {
      filtered.sort((a, b) => (Number(b.price) || 0) - (Number(a.price) || 0));
    }

    if (filtered.length === 0) {
      const isZeroListings = listings.length === 0;
      grid.innerHTML = `
        <div style="grid-column: 1 / -1; text-align: center; padding: 60px 20px; color: var(--muted);">
          <div style="display: inline-flex; align-items: center; justify-content: center; width: 48px; height: 48px; border-radius: 50%; background: var(--mint); color: var(--muted); margin-bottom: 12px;"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg></div>
          <h3 style="font-size: 18px; font-weight: 800; color: var(--ink); margin: 0 0 6px;">${isZeroListings ? 'No campus gear listed yet' : 'No matching gear found'}</h3>
          <p style="font-size: 13px; margin: 0 0 16px;">${isZeroListings ? 'Have a calculator, lab coat, cycle, or drafter? Be the first to list it!' : 'Try adjusting your search query or switch categories.'}</p>
          <div style="display: flex; gap: 10px; justify-content: center; align-items: center; flex-wrap: wrap;">
            <button type="button" id="btnListEmptyState" style="padding: 10px 18px; background: #FFC900; border: 1px solid #E5B500; border-radius: 8px; color: #08090B; font-weight: 800; font-size: 13px; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; box-shadow: 0 2px 8px rgba(255, 201, 0, 0.3);">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg> List items
            </button>
            ${!isZeroListings ? `
              <button type="button" id="btnResetFilters" style="padding: 10px 18px; background: var(--surface, #FFFFFF); border: 1px solid var(--line, #CBD5E1); border-radius: 8px; color: var(--ink, #08090B); font-weight: 700; font-size: 13px; cursor: pointer;">
                Reset All Filters
              </button>
            ` : ''}
          </div>
        </div>
      `;
      document.getElementById('btnListEmptyState')?.addEventListener('click', () => {
        if (window.PeerPassListingCreate && typeof window.PeerPassListingCreate.openListItemModal === 'function') {
          window.PeerPassListingCreate.openListItemModal();
        } else {
          document.querySelector('.list-fab')?.click();
        }
      });
      document.getElementById('btnResetFilters')?.addEventListener('click', () => {
        searchTerm = '';
        activeCategory = 'All';
        const searchInput = document.getElementById('searchInput');
        if (searchInput) searchInput.value = '';
        renderListings();
        updateCategoryCounts();
      });
      return;
    }

    grid.innerHTML = filtered.map(item => {
      const isFav = favorites.has(item.id);
      const isFree = item.category === 'Free' || item.price === 0;
      const priceText = isFree ? 'Free' : `₹${item.price}<span style="font-size: 11px; font-weight: 500; opacity: 0.7;">/day</span>`;
      const depositText = item.deposit > 0 ? `₹${item.deposit} deposit` : 'No deposit';

      return `
        <article class="item-card card-3d-tilt" data-id="${item.id}" tabindex="0" role="button" aria-label="${item.title}">
          <div class="item-visual-wrap" style="position: relative; overflow: hidden; border-radius: 14px 14px 0 0;">
            ${item.image_url ? `
              <img src="${item.image_url}" alt="${item.title}" class="item-card-photo" loading="lazy" style="width: 100%; height: 180px; object-fit: cover;">
            ` : getItemPlaceholderSvg(item.category)}

            ${item.images && item.images.length > 1 ? `
              <div style="position: absolute; bottom: 10px; right: 10px; background: rgba(8, 9, 11, 0.78); backdrop-filter: blur(6px); color: #F5F3EF; font-size: 10.5px; font-weight: 700; padding: 2.5px 7.5px; border-radius: 6px; display: flex; align-items: center; gap: 4px; border: 1px solid rgba(245, 243, 239, 0.2); box-shadow: 0 2px 6px rgba(0,0,0,0.35);">
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></svg>
                ${item.images.length}
              </div>
            ` : ''}

            <button class="fav-heart-btn ${isFav ? 'is-fav' : ''}" data-fav-id="${item.id}" type="button" aria-label="Save to favorites" style="position: absolute; top: 10px; right: 10px; background: rgba(0,0,0,0.5); border: none; border-radius: 50%; width: 34px; height: 34px; display: flex; align-items: center; justify-content: center; cursor: pointer; color: ${isFav ? '#ef4444' : '#fff'}; transition: transform 0.15s;">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="${isFav ? '#ef4444' : 'none'}" stroke="currentColor" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>
            </button>

            <span class="category-pill-tag" style="position: absolute; bottom: 10px; left: 10px; background: rgba(0,0,0,0.7); backdrop-filter: blur(4px); padding: 3px 8px; border-radius: 6px; font-size: 10.5px; font-weight: 700; color: #F5F3EF;">
              ${item.tag}
            </span>
          </div>

          <div class="item-card-body" style="padding: 14px;">
            <div style="display: flex; align-items: center; gap: 6px; margin-bottom: 6px;">
              <span class="owner-avatar-mini">
                ${item.owner_initial}
              </span>
              <span style="font-size: 11.5px; font-weight: 600; color: var(--muted);">${item.owner_name}</span>
              <span style="font-size: 10.5px; color: #eab308; font-weight: 700; margin-left: auto; display: inline-flex; align-items: center; gap: 3px;"><svg width="11" height="11" viewBox="0 0 24 24" fill="#eab308" stroke="#eab308" stroke-width="1"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>${item.rating}</span>
            </div>

            <h3 class="item-card-title" style="font-size: 14px; font-weight: 700; line-height: 1.35; margin: 0 0 8px; color: var(--ink); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; height: 38px;">
              ${item.title}
            </h3>

            <div style="display: flex; justify-content: space-between; align-items: baseline; margin-top: 10px; padding-top: 8px; border-top: 1px solid var(--line);">
              <div>
                <span class="item-card-price" style="font-size: 17px; font-weight: 800; color: var(--ink);">${priceText}</span>
              </div>
              <span style="font-size: 11px; color: var(--muted); font-weight: 600;">${depositText}</span>
            </div>

            <div style="margin-top: 10px;">
              <button type="button" class="btn-borrow-card" data-card-id="${item.id}">
                Borrow <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="margin-left:4px; vertical-align:middle;"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>
              </button>
            </div>
          </div>
        </article>
      `;
    }).join('');

    // Attach 3D Plate physics to newly rendered cards
    if (window.PeerPassTheme && typeof window.PeerPassTheme.attachCard3dTiltEffects === 'function') {
      window.PeerPassTheme.attachCard3dTiltEffects();
    }

    // Bind card clicks and favorite hearts
    grid.querySelectorAll('.item-card').forEach(card => {
      card.addEventListener('click', e => {
        if (e.target.closest('.fav-heart-btn')) return;
        const id = card.dataset.id;
        const item = listings.find(x => String(x.id) === String(id));
        if (!item) return;

        if (e.target.closest('.btn-borrow-card')) {
          e.stopPropagation();
          if (window.PeerPassBookingSystem && typeof window.PeerPassBookingSystem.openBookingModal === 'function') {
            window.PeerPassBookingSystem.openBookingModal(item);
            return;
          }
        }
        openItemDetailsModal(item);
      });
    });

    grid.querySelectorAll('.fav-heart-btn').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        const id = btn.dataset.favId;
        toggleFavorite(id, btn);
      });
    });
  }

  // -------------------------------------------------------------
  // 6. FAVORITES TOGGLE
  // -------------------------------------------------------------
  function toggleFavorite(id, btn) {
    if (favorites.has(id)) {
      favorites.delete(id);
      btn.classList.remove('is-fav');
      btn.style.color = '#fff';
      const svg = btn.querySelector('svg');
      if (svg) svg.setAttribute('fill', 'none');
    } else {
      favorites.add(id);
      btn.classList.add('is-fav');
      btn.style.color = '#ef4444';
      const svg = btn.querySelector('svg');
      if (svg) svg.setAttribute('fill', '#ef4444');
    }

    try {
      localStorage.setItem(STORAGE_FAVORITES, JSON.stringify([...favorites]));
    } catch (e) {}
  }

  // -------------------------------------------------------------
  // 6B. ITEM OWNERSHIP & PERMANENT SERVER/DATABASE DELETION
  // -------------------------------------------------------------
  /**
   * Strictly determines whether the current student is the owner / creator of an item.
   * Prevents deleting default demo seeds or items listed by other campus peers.
   */
  function isItemOwner(item) {
    if (!item) return false;
    const itemId = String(item.id || '');

    // Default demo seeds belong to the platform demo community and cannot be deleted
    if (itemId.startsWith('manit_seed_')) return false;

    let currentUser = null;
    let currentProfile = null;
    try {
      if (typeof window.peerPassGetCurrentUser === 'function') {
        currentUser = window.peerPassGetCurrentUser();
      }
      if (!currentUser) {
        const rawUser = localStorage.getItem('peerpass_active_user');
        if (rawUser) currentUser = JSON.parse(rawUser);
      }
      const rawProfile = localStorage.getItem('peerpass_active_profile');
      if (rawProfile) currentProfile = JSON.parse(rawProfile);
    } catch (e) {}

    // Check 1: Explicit Supabase User ID match
    if (currentUser?.id && item.user_id && String(item.user_id) === String(currentUser.id)) {
      return true;
    }

    // Check 2: Item exists in local user's custom listings storage
    try {
      const raw = localStorage.getItem(STORAGE_CUSTOM_LISTINGS);
      if (raw) {
        const customList = JSON.parse(raw);
        if (Array.isArray(customList) && customList.some(x => String(x.id) === itemId)) {
          return true;
        }
      }
    } catch (e) {}

    // Check 3: Student full name match against active verified student profile
    const studentName = currentProfile?.full_name || currentUser?.user_metadata?.full_name;
    if (studentName && item.owner_name && String(item.owner_name).trim().toLowerCase() === String(studentName).trim().toLowerCase()) {
      return true;
    }

    return false;
  }

  /**
   * Permanently deletes a listing from the Supabase database / server,
   * localStorage cache, and the active marketplace view.
   * Strictly restricted to the person who listed the item.
   */
  async function deleteListing(itemId) {
    const idStr = String(itemId || '');
    const item = listings.find(x => String(x.id) === idStr);

    if (!item) {
      if (typeof window.toast === 'function') window.toast('Item not found in listings.', 'error');
      return false;
    }

    // Strict ownership verification
    if (!isItemOwner(item)) {
      if (typeof window.toast === 'function') {
        window.toast('Permission denied: Only the student who listed this item can delete it.', 'error');
      } else {
        alert('Permission denied: Only the student who listed this item can delete it.');
      }
      return false;
    }

    const confirmed = window.confirm(`Permanently delete "${item.title}"?\n\nThis will remove the item from the server, database, and campus marketplace immediately. This action cannot be undone.`);
    if (!confirmed) return false;

    // 1. Delete from Supabase Database / Server
    const sb = window.getSupabaseClient ? window.getSupabaseClient() : null;
    let serverSuccess = false;
    if (sb) {
      try {
        const numericOrStrId = (!isNaN(Number(item.id)) && !String(item.id).startsWith('item_')) ? Number(item.id) : item.id;
        const { error } = await sb.from('listings').delete().eq('id', numericOrStrId);
        if (!error) {
          serverSuccess = true;
          console.log('[PeerPass] Listing permanently deleted from Supabase server:', item.id);
        } else {
          console.warn('[PeerPass] Supabase server delete response:', error);
        }
      } catch (dbErr) {
        console.warn('[PeerPass] Supabase server delete network exception:', dbErr);
      }
    }

    // 2. Delete from localStorage persistent cache
    try {
      const raw = localStorage.getItem(STORAGE_CUSTOM_LISTINGS);
      if (raw) {
        let localList = JSON.parse(raw);
        if (Array.isArray(localList)) {
          localList = localList.filter(x => String(x.id) !== idStr);
          localStorage.setItem(STORAGE_CUSTOM_LISTINGS, JSON.stringify(localList));
        }
      }
    } catch (e) {
      console.warn('LocalStorage remove notice:', e);
    }

    // 3. Remove from in-memory marketplace array
    listings = listings.filter(x => String(x.id) !== idStr);

    // 4. Update UI displays
    renderListings();
    updateCategoryCounts();
    updateRealHeroStats();

    // 5. Close any open dialog
    const dialog = document.getElementById('appDialog');
    if (dialog && dialog.open) {
      dialog.close();
    }

    // 6. Broadcast global deletion event so Activity Hub & My Listings sync immediately
    window.dispatchEvent(new CustomEvent('peerpass:listing-deleted', {
      detail: { id: idStr, listing: item }
    }));

    if (typeof window.toast === 'function') {
      window.toast('Item Removed', 'info');
    }

    return true;
  }

  // -------------------------------------------------------------
  // 6B. FULL PHOTO LIGHTBOX
  // -------------------------------------------------------------
  function openPhotoLightbox(photoList, startIdx = 0) {
    if (!photoList || !photoList.length) return;
    let currIdx = Math.max(0, Math.min(startIdx, photoList.length - 1));

    const existing = document.getElementById('peerPassPhotoLightbox');
    if (existing) existing.remove();

    const overlay = document.createElement('div');
    overlay.id = 'peerPassPhotoLightbox';
    overlay.style.cssText = 'position: fixed; inset: 0; background: rgba(0, 0, 0, 0.94); z-index: 100000; display: flex; flex-direction: column; align-items: center; justify-content: center; backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px); padding: 16px; user-select: none;';
    overlay.innerHTML = `
      <button type="button" id="lbCloseBtn" aria-label="Close" style="position: absolute; top: 16px; right: 18px; width: 42px; height: 42px; border-radius: 50%; background: rgba(255,255,255,0.15); border: 1px solid rgba(255,255,255,0.25); color: #fff; cursor: pointer; display: flex; align-items: center; justify-content: center; z-index: 100002; transition: all 0.2s;">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
      </button>

      ${photoList.length > 1 ? `
        <button type="button" id="lbPrevBtn" aria-label="Previous photo" style="position: absolute; left: 16px; top: 50%; transform: translateY(-50%); width: 46px; height: 46px; border-radius: 50%; background: rgba(255,255,255,0.15); border: 1px solid rgba(255,255,255,0.25); color: #fff; cursor: pointer; display: flex; align-items: center; justify-content: center; z-index: 100002; transition: all 0.2s;">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><polyline points="15 18 9 12 15 6"/></svg>
        </button>
        <button type="button" id="lbNextBtn" aria-label="Next photo" style="position: absolute; right: 16px; top: 50%; transform: translateY(-50%); width: 46px; height: 46px; border-radius: 50%; background: rgba(255,255,255,0.15); border: 1px solid rgba(255,255,255,0.25); color: #fff; cursor: pointer; display: flex; align-items: center; justify-content: center; z-index: 100002; transition: all 0.2s;">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><polyline points="9 18 15 12 9 6"/></svg>
        </button>
      ` : ''}

      <div style="max-width: 92vw; max-height: 82vh; display: flex; align-items: center; justify-content: center; overflow: hidden;">
        <img id="lbMainImg" src="${photoList[currIdx]}" alt="Full photo view" style="max-width: 92vw; max-height: 82vh; object-fit: contain; border-radius: 12px; box-shadow: 0 16px 50px rgba(0,0,0,0.85); transition: opacity 0.15s ease;">
      </div>

      ${photoList.length > 1 ? `
        <div id="lbCounter" style="margin-top: 14px; font-size: 13px; font-weight: 700; color: #fff; background: rgba(255,255,255,0.15); border: 1px solid rgba(255,255,255,0.25); padding: 4px 14px; border-radius: 999px;">
          ${currIdx + 1} / ${photoList.length}
        </div>
      ` : ''}
    `;

    document.body.appendChild(overlay);

    function updateLb(newIdx) {
      if (newIdx < 0) newIdx = photoList.length - 1;
      if (newIdx >= photoList.length) newIdx = 0;
      currIdx = newIdx;
      const img = overlay.querySelector('#lbMainImg');
      if (img) {
        img.style.opacity = '0.35';
        setTimeout(() => {
          img.src = photoList[currIdx];
          img.style.opacity = '1';
        }, 80);
      }
      const counter = overlay.querySelector('#lbCounter');
      if (counter) counter.textContent = `${currIdx + 1} / ${photoList.length}`;
    }

    const cleanup = () => {
      overlay.remove();
      window.removeEventListener('keydown', keyListener);
    };

    const keyListener = e => {
      if (e.key === 'Escape') cleanup();
      else if (e.key === 'ArrowLeft') updateLb(currIdx - 1);
      else if (e.key === 'ArrowRight') updateLb(currIdx + 1);
    };
    window.addEventListener('keydown', keyListener);

    overlay.querySelector('#lbCloseBtn')?.addEventListener('click', cleanup);
    overlay.querySelector('#lbPrevBtn')?.addEventListener('click', e => { e.stopPropagation(); updateLb(currIdx - 1); });
    overlay.querySelector('#lbNextBtn')?.addEventListener('click', e => { e.stopPropagation(); updateLb(currIdx + 1); });
    overlay.addEventListener('click', e => {
      if (e.target === overlay || e.target.id === 'peerPassPhotoLightbox') cleanup();
    });
  }

  // -------------------------------------------------------------
  // 7. ITEM DETAILS MODAL & BORROW REQUEST
  // -------------------------------------------------------------
  function openItemDetailsModal(item) {
    const dialog = document.getElementById('appDialog');
    const content = document.getElementById('dialogContent');
    if (!dialog || !content) return;

    const isOwner = isItemOwner(item);
    const isFree = item.category === 'Free' || item.price === 0;
    const priceDisplay = isFree ? 'Free to Borrow' : `₹${item.price} / day`;

    // Extract all photos
    const photos = Array.isArray(item.images) && item.images.length > 0
      ? item.images
      : (item.image_url ? [item.image_url] : []);
    const hasMultiplePhotos = photos.length > 1;

    content.innerHTML = `
      <div style="padding: 20px 18px; max-height: 88vh; overflow-y: auto; position: relative;">
        <!-- Close button if no photo header -->
        ${photos.length === 0 ? `
          <button type="button" class="dialog-card-close-x" id="itemDetailCloseBtn" aria-label="Close modal"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button>
        ` : ''}

        ${photos.length > 0 ? `
          <div class="item-gallery-wrap" style="margin: -20px -18px 16px; position: relative; border-radius: 20px 20px 0 0; overflow: hidden; background: #08090B;">
            <!-- Main Photo Viewport -->
            <div style="position: relative; width: 100%; height: 270px; background: #000000; display: flex; align-items: center; justify-content: center; overflow: hidden;">
              <img id="galleryMainPhoto" src="${photos[0]}" alt="${item.title}" style="width: 100%; height: 100%; object-fit: cover; transition: opacity 0.18s ease; cursor: zoom-in;" title="Click to view full-size photo">

              <!-- Close button over photo -->
              <button type="button" class="dialog-card-close-x" id="itemDetailCloseBtn" aria-label="Close modal" style="position: absolute; top: 12px; right: 12px; z-index: 10; background: rgba(8, 9, 11, 0.72); backdrop-filter: blur(8px); border: 1px solid rgba(245, 243, 239, 0.25); color: #F5F3EF; width: 34px; height: 34px; border-radius: 50%; display: flex; align-items: center; justify-content: center; cursor: pointer; transition: all 0.2s;">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </button>

              ${hasMultiplePhotos ? `
                <!-- Left Nav Arrow -->
                <button type="button" id="btnGalleryPrev" aria-label="Previous photo" style="position: absolute; left: 10px; top: 50%; transform: translateY(-50%); width: 36px; height: 36px; border-radius: 50%; background: rgba(8, 9, 11, 0.72); backdrop-filter: blur(8px); border: 1px solid rgba(245, 243, 239, 0.25); color: #F5F3EF; display: flex; align-items: center; justify-content: center; cursor: pointer; transition: all 0.15s; z-index: 8; box-shadow: 0 4px 14px rgba(0,0,0,0.45);">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"></polyline></svg>
                </button>

                <!-- Right Nav Arrow -->
                <button type="button" id="btnGalleryNext" aria-label="Next photo" style="position: absolute; right: 10px; top: 50%; transform: translateY(-50%); width: 36px; height: 36px; border-radius: 50%; background: rgba(8, 9, 11, 0.72); backdrop-filter: blur(8px); border: 1px solid rgba(245, 243, 239, 0.25); color: #F5F3EF; display: flex; align-items: center; justify-content: center; cursor: pointer; transition: all 0.15s; z-index: 8; box-shadow: 0 4px 14px rgba(0,0,0,0.45);">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg>
                </button>

                <!-- Photo Counter Badge -->
                <div id="galleryCounterBadge" style="position: absolute; bottom: 12px; right: 12px; background: rgba(8, 9, 11, 0.78); backdrop-filter: blur(8px); color: #F5F3EF; font-size: 11px; font-weight: 700; padding: 3px 9px; border-radius: 999px; border: 1px solid rgba(245, 243, 239, 0.2); display: flex; align-items: center; gap: 5px; z-index: 8;">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></svg>
                  <span id="galleryCounterText">1 / ${photos.length}</span>
                </div>
              ` : ''}
            </div>

            <!-- Thumbnail Strip -->
            ${hasMultiplePhotos ? `
              <div id="galleryThumbnailsBar" style="display: flex; gap: 8px; padding: 10px 14px; background: #0c0e12; border-top: 1px solid rgba(245, 243, 239, 0.08); overflow-x: auto; scrollbar-width: thin;">
                ${photos.map((src, idx) => `
                  <button type="button" class="gallery-thumb-item" data-idx="${idx}" style="position: relative; width: 52px; height: 52px; border-radius: 8px; overflow: hidden; padding: 0; cursor: pointer; flex-shrink: 0; border: 2px solid ${idx === 0 ? '#FFC900' : 'rgba(245, 243, 239, 0.18)'}; opacity: ${idx === 0 ? '1' : '0.55'}; background: #000; transition: all 0.18s; transform: ${idx === 0 ? 'scale(1.04)' : 'scale(1)'};" aria-label="Select photo ${idx + 1}">
                    <img src="${src}" alt="Thumbnail ${idx + 1}" style="width: 100%; height: 100%; object-fit: cover; display: block;">
                  </button>
                `).join('')}
              </div>
            ` : ''}
          </div>
        ` : ''}

        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px;">
          <span style="display: inline-block; padding: 4px 10px; background: rgba(245, 243, 239, 0.08); border: 1px solid rgba(245, 243, 239, 0.2); border-radius: 999px; font-size: 11px; font-weight: 700; color: #F5F3EF;">
            ${item.tag}
          </span>
          <span style="font-size: 12px; color: var(--muted); font-weight: 600; display: inline-flex; align-items: center; gap: 4px;"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg> ${item.campus}</span>
        </div>

        <h2 style="font-size: 20px; font-weight: 800; color: var(--ink); margin: 0 0 10px; line-height: 1.35;">
          ${item.title}
        </h2>

        <!-- Owner Card -->
        <div style="display: flex; align-items: center; gap: 10px; padding: 10px 14px; background: var(--mint); border: 1px solid var(--line); border-radius: 12px; margin-bottom: 16px;">
          <div style="width: 38px; height: 38px; border-radius: 50%; background: var(--ink); color: var(--surface); font-size: 16px; font-weight: 800; display: flex; align-items: center; justify-content: center;">
            ${item.owner_initial}
          </div>
          <div>
            <div style="font-size: 13px; font-weight: 700; color: var(--ink);">${item.owner_name}</div>
            <div style="font-size: 11px; color: #22c55e; font-weight: 600; display: inline-flex; align-items: center; gap: 4px;"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#22c55e" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg> Verified MANIT Student</div>
          </div>
          <div style="margin-left: auto; text-align: right;">
            <div style="font-size: 12px; font-weight: 700; color: #eab308; display: inline-flex; align-items: center; gap: 4px;"><svg width="12" height="12" viewBox="0 0 24 24" fill="#eab308" stroke="#eab308" stroke-width="1"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg> ${item.rating} Rating</div>
            <div style="font-size: 10px; color: var(--muted);">100% On-Time Returns</div>
          </div>
        </div>

        <!-- Pricing Breakdown -->
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 16px;">
          <div style="padding: 12px; background: var(--mint); border: 1px solid var(--line); border-radius: 10px; text-align: center;">
            <div style="font-size: 11px; color: var(--muted); font-weight: 600;">Rental Price</div>
            <div style="font-size: 18px; font-weight: 800; color: var(--ink);">${priceDisplay}</div>
          </div>
          <div style="padding: 12px; background: var(--mint); border: 1px solid var(--line); border-radius: 10px; text-align: center;">
            <div style="font-size: 11px; color: var(--muted); font-weight: 600;">Refundable Deposit</div>
            <div style="font-size: 18px; font-weight: 800; color: var(--ink);">₹${item.deposit}</div>
          </div>
        </div>

        <!-- Condition & Guarantee -->
        <div style="font-size: 12.5px; color: var(--muted); line-height: 1.5; margin-bottom: 20px;">
          <p style="margin: 0 0 6px;"><strong>Condition:</strong> ${item.condition}</p>
          <p style="margin: 0; font-size: 11.5px; opacity: 0.85;"><span style="display:inline-flex; align-items:center; vertical-align:middle; margin-right:3px;"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg></span> <strong>PeerPass Guarantee:</strong> Security deposit is held safely and fully refunded upon item return in its original condition.</p>
        </div>

        <!-- Action Buttons -->
        ${isOwner ? `
          <div style="display: flex; flex-direction: column; gap: 8px; margin-top: 10px;">
            <div style="display: flex; align-items: center; justify-content: center; gap: 6px; padding: 7px 12px; background: rgba(234, 88, 12, 0.1); border: 1px solid rgba(234, 88, 12, 0.25); border-radius: 8px; font-size: 11.5px; font-weight: 700; color: #ea580c;">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
              You listed this campus gear
            </div>
            <button type="button" id="btnDeleteThisListing" style="width: 100%; padding: 12px; background: #fee2e2; border: 1px solid #fca5a5; border-radius: 10px; color: #b91c1c; font-size: 13.5px; font-weight: 800; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 6px; transition: all 0.2s; box-shadow: 0 2px 8px rgba(185, 28, 28, 0.15);">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>
              Delete
            </button>
          </div>
        ` : `
          <div style="display: flex; gap: 10px;">
            <button type="button" id="btnRequestBorrow" style="flex: 1; padding: 13px; background: #0F172A; border: 1px solid #0F172A; border-radius: 10px; color: #FFFFFF; font-size: 14px; font-weight: 800; cursor: pointer; box-shadow: 0 4px 18px rgba(15, 23, 42, 0.25);">
              Request to Borrow <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="margin-left:4px; vertical-align:middle;"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>
            </button>
          </div>
        `}
      </div>
    `;

    dialog.classList.remove('is-auth-mode');
    if (!dialog.open) dialog.showModal();

    // Modal Close Button
    document.getElementById('itemDetailCloseBtn')?.addEventListener('click', () => dialog.close());

    // Photo Gallery Controls
    let activePhotoIdx = 0;
    const photoCount = photos.length;
    const mainImg = content.querySelector('#galleryMainPhoto');
    const counterText = content.querySelector('#galleryCounterText');
    const thumbBtns = content.querySelectorAll('.gallery-thumb-item');

    function showPhoto(idx) {
      if (!mainImg || photoCount <= 1) return;
      if (idx < 0) idx = photoCount - 1;
      if (idx >= photoCount) idx = 0;
      activePhotoIdx = idx;

      mainImg.style.opacity = '0.35';
      setTimeout(() => {
        mainImg.src = photos[activePhotoIdx];
        mainImg.style.opacity = '1';
      }, 90);

      if (counterText) {
        counterText.textContent = `${activePhotoIdx + 1} / ${photoCount}`;
      }

      thumbBtns.forEach((btn, i) => {
        if (i === activePhotoIdx) {
          btn.style.borderColor = '#FFC900';
          btn.style.opacity = '1';
          btn.style.transform = 'scale(1.04)';
          btn.style.boxShadow = '0 0 10px rgba(255, 201, 0, 0.4)';
          btn.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
        } else {
          btn.style.borderColor = 'rgba(245, 243, 239, 0.18)';
          btn.style.opacity = '0.55';
          btn.style.transform = 'scale(1)';
          btn.style.boxShadow = 'none';
        }
      });
    }

    if (hasMultiplePhotos) {
      document.getElementById('btnGalleryPrev')?.addEventListener('click', e => {
        e.stopPropagation();
        showPhoto(activePhotoIdx - 1);
      });
      document.getElementById('btnGalleryNext')?.addEventListener('click', e => {
        e.stopPropagation();
        showPhoto(activePhotoIdx + 1);
      });
      thumbBtns.forEach(btn => {
        btn.addEventListener('click', e => {
          e.stopPropagation();
          const i = parseInt(btn.getAttribute('data-idx'), 10);
          if (!isNaN(i)) showPhoto(i);
        });
      });

      // Touch swiping support
      let touchStartX = 0;
      mainImg?.addEventListener('touchstart', e => {
        touchStartX = e.changedTouches[0].screenX;
      }, { passive: true });
      mainImg?.addEventListener('touchend', e => {
        const touchEndX = e.changedTouches[0].screenX;
        if (touchStartX - touchEndX > 40) showPhoto(activePhotoIdx + 1);
        else if (touchEndX - touchStartX > 40) showPhoto(activePhotoIdx - 1);
      }, { passive: true });
    }

    // Lightbox zoom on clicking main image
    if (photos.length > 0) {
      mainImg?.addEventListener('click', () => {
        openPhotoLightbox(photos, activePhotoIdx);
      });
    }

    // Owner Delete Handler
    document.getElementById('btnDeleteThisListing')?.addEventListener('click', async () => {
      await deleteListing(item.id);
    });

    // Borrow Request Handler
    document.getElementById('btnRequestBorrow')?.addEventListener('click', async () => {
      const user = window.peerPassGetCurrentUser ? window.peerPassGetCurrentUser() : null;
      if (!user) {
        dialog.close();
        if (window.peerPassRequireAuth) {
          window.peerPassRequireAuth(() => openItemDetailsModal(item));
        }
        return;
      }

      dialog.close();

      if (window.PeerPassBookingSystem && typeof window.PeerPassBookingSystem.openBookingModal === 'function') {
        window.PeerPassBookingSystem.openBookingModal(item);
        return;
      }

      // Record booking into localStorage so Campus Hub & My Bookings show real active data
      try {
        let bookings = [];
        const raw = localStorage.getItem('peerpass_custom_bookings');
        if (raw) bookings = JSON.parse(raw);
        const bookingEntry = {
          id: 'book_' + Date.now(),
          listing_id: item.id,
          title: item.title,
          category: item.category,
          price: item.price,
          deposit: item.deposit || 0,
          owner_name: item.owner_name || 'Student Peer',
          borrower_id: user.id,
          status: 'Active',
          created_at: new Date().toISOString()
        };
        bookings.unshift(bookingEntry);
        localStorage.setItem('peerpass_custom_bookings', JSON.stringify(bookings));

        // Sync with Supabase bookings table if connected
        const sb = window.getSupabaseClient ? window.getSupabaseClient() : null;
        if (sb && sb.auth && item.id && !String(item.id).startsWith('item_')) {
          const today = new Date().toISOString().split('T')[0];
          await sb.from('bookings').insert([{
            listing_id: item.id,
            borrower_id: user.id,
            owner_id: item.user_id || user.id,
            from_date: today,
            to_date: today,
            status: 'active',
            total_price: Number(item.price) || 0,
            deposit: Number(item.deposit) || 0
          }]).catch(() => {});
        }
      } catch (e) {
        console.warn('Booking record notice:', e);
      }

      if (typeof window.toast === 'function') {
        window.toast(`Borrow request sent to ${item.owner_name}! Check your Campus Hub for updates.`, 'success');
      }
    });
  }

  // -------------------------------------------------------------
  // 8. CATEGORY PILLS & HERO STATS
  // -------------------------------------------------------------
  function updateCategoryCounts() {
    const total = listings.length;
    document.querySelectorAll('[data-filter="All"] .chip-count, [data-filter="All"] span')
      .forEach(el => el.textContent = total);
    
    const liveBadge = document.getElementById('liveItemsCount');
    if (liveBadge) liveBadge.textContent = `${total} items available`;

    ['Study', 'Hostel', 'Cycles', 'Fest', 'Free'].forEach(cat => {
      const count = listings.filter(i => i.category === cat).length;
      document.querySelectorAll(`[data-filter="${cat}"] .chip-count, .side-link[data-category="${cat}"] .side-count`)
        .forEach(el => el.textContent = count);
    });
  }

  function updateRealHeroStats() {
    const total = listings.length;
    const statListingCount = document.getElementById('statTotalListings');
    if (statListingCount) statListingCount.textContent = total;
  }

  function setCategory(cat) {
    activeCategory = cat || 'All';
    document.querySelectorAll('.filter-chip, .filter-pill, .side-link[data-category]').forEach(btn => {
      const isMatch = (btn.dataset.filter === activeCategory || btn.dataset.category === activeCategory);
      if (isMatch) {
        btn.classList.add('active', 'selected');
      } else {
        btn.classList.remove('active', 'selected');
      }
    });
    renderListings();
  }

  function setSearchTerm(query) {
    searchTerm = String(query || '').trim();
    renderListings();
  }

  // -------------------------------------------------------------
  // 9. EXPORTS & BOOTSTRAP
  // -------------------------------------------------------------
  window.PeerPassMarketplace = {
    loadRealListings,
    renderListings,
    setCategory,
    setSearchTerm,
    getListings: () => listings,
    getSeedItems: () => DEFAULT_CAMPUS_ITEMS,
    isItemOwner,
    deleteListing,
    openItemDetailsModal
  };

  // Listen for listing created event to sync immediately
  window.addEventListener('peerpass:listing-created', e => {
    if (e.detail?.listing) {
      const item = normalizeListing(e.detail.listing) || e.detail.listing;
      if (!listings.some(x => String(x.id) === String(item.id))) {
        listings.unshift(item);
      }
      // Clear active search if any so user sees the newly listed item immediately
      if (searchTerm) {
        searchTerm = '';
        const searchInput = document.getElementById('searchInput');
        if (searchInput) searchInput.value = '';
      }
      // If current filter hides the newly listed item, switch to All
      if (activeCategory !== 'All' && activeCategory !== item.category) {
        setCategory('All');
      } else {
        renderListings();
      }
      updateCategoryCounts();
      updateRealHeroStats();
    }
  });

  // Initial load
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', loadRealListings);
  } else {
    loadRealListings();
  }

})();
