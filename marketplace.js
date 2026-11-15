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
  const STORAGE_DELETED_LISTINGS = 'peerpass_deleted_listings';
  const STORAGE_CLOUD_CACHE = 'peerpass_cloud_cache_v1';

  let listings = [];
  let activeCategory = 'All';
  let currentSortMode = 'recommended';
  let searchTerm = '';
  let favorites = new Set();

  /**
   * Reads persistent set of permanently deleted listing IDs (Tombstone Cache).
   * Ensures deleted items NEVER resurrect upon refresh, cloud sync, or WebSocket broadcasts.
   */
  function getDeletedListingIds() {
    try {
      const raw = localStorage.getItem(STORAGE_DELETED_LISTINGS);
      if (!raw) return new Set();
      const parsed = JSON.parse(raw);
      return new Set(Array.isArray(parsed) ? parsed.map(String) : []);
    } catch (e) {
      return new Set();
    }
  }

  /**
   * Permanently marks a listing ID as deleted in the client tombstone cache.
   */
  function markListingAsDeleted(itemId) {
    if (!itemId) return;
    const idStr = String(itemId);
    try {
      const deletedSet = getDeletedListingIds();
      deletedSet.add(idStr);
      localStorage.setItem(STORAGE_DELETED_LISTINGS, JSON.stringify([...deletedSet]));
    } catch (e) {
      console.warn('Error saving deleted listings tombstone:', e);
    }
  }

  // Load saved favorites
  try {
    const savedFavs = JSON.parse(localStorage.getItem(STORAGE_FAVORITES) || '[]');
    favorites = new Set(savedFavs);
  } catch (e) {}

  // -------------------------------------------------------------
  // 2. VERIFIED MANIT CAMPUS SEED GEAR (Academic & Hostel Essentials)
  // -------------------------------------------------------------
  const DEFAULT_CAMPUS_ITEMS = [
    {
      id: 'seed-casio-cw',
      title: 'Casio fx-991CW ClassWiz Scientific Calculator',
      description: 'Ideal for semester end-term exams, engineering maths, and electrical engineering calculations at MANIT Bhopal.',
      category: 'Study',
      listing_type: 'rent',
      price: 30,
      daily_price: 30,
      deposit: 200,
      tag: 'FOR RENT',
      emoji: '📐',
      condition: 'Like New',
      location: 'Hostel 8, MANIT Bhopal',
      campus: 'MANIT Bhopal',
      owner_name: 'MANIT Student',
      owner_initial: 'M',
      rating: 4.9,
      status: 'available',
      created_at: '2026-11-14T10:00:00Z',
      images: []
    },
    {
      id: 'seed-hero-cycle',
      title: 'Hero Sprint 26T Campus Mountain Bicycle',
      description: 'Smooth campus commute between MANIT hostels and teaching blocks. Front suspension, working bell, and lock included.',
      category: 'Cycles',
      listing_type: 'both',
      price: 40,
      daily_price: 40,
      selling_price: 2400,
      deposit: 400,
      tag: 'RENT & BUY',
      emoji: '🚲',
      condition: 'Good',
      location: 'Hostel 10, MANIT Bhopal',
      campus: 'MANIT Bhopal',
      owner_name: 'MANIT Student',
      owner_initial: 'S',
      rating: 4.8,
      status: 'available',
      created_at: '2026-11-14T10:30:00Z',
      images: []
    },
    {
      id: 'seed-omega-drafter',
      title: 'Omega Engineering Mini Drafter with Sheet Holder',
      description: 'Unbreakable scale, stainless steel clamp. Perfect for first-year Engineering Graphics & Design lab submissions at NIT Bhopal.',
      category: 'Study',
      listing_type: 'rent',
      price: 25,
      daily_price: 25,
      deposit: 150,
      tag: 'FOR RENT',
      emoji: '📏',
      condition: 'Like New',
      location: 'Hostel 4, MANIT Bhopal',
      campus: 'MANIT Bhopal',
      owner_name: 'MANIT Student',
      owner_initial: 'A',
      rating: 5.0,
      status: 'available',
      created_at: '2026-11-14T11:00:00Z',
      images: []
    },
    {
      id: 'seed-lab-coat',
      title: 'White Cotton Chemistry & Physics Lab Coat',
      description: 'Full sleeve pure cotton white apron (Size L) with deep front pockets. Sanitized and compliant with MANIT laboratory requirements.',
      category: 'Study',
      listing_type: 'sell',
      price: 220,
      selling_price: 220,
      original_price: 450,
      deposit: 0,
      tag: 'FOR SALE',
      emoji: '🥼',
      condition: 'Like New',
      location: 'Hostel 7, MANIT Bhopal',
      campus: 'MANIT Bhopal',
      owner_name: 'MANIT Student',
      owner_initial: 'R',
      rating: 4.9,
      status: 'available',
      created_at: '2026-11-14T11:30:00Z',
      images: []
    },
    {
      id: 'seed-grewal-book',
      title: 'Higher Engineering Mathematics – B.S. Grewal (44th Ed.)',
      description: 'Complete syllabus coverage for B.Tech Semesters 1, 2 & 3 at MANIT Bhopal. Clean pages with zero tears.',
      category: 'Study',
      listing_type: 'rent',
      price: 15,
      daily_price: 15,
      deposit: 250,
      tag: 'FOR RENT',
      emoji: '📚',
      condition: 'Good',
      location: 'Central Library, MANIT Bhopal',
      campus: 'MANIT Bhopal',
      owner_name: 'MANIT Student',
      owner_initial: 'K',
      rating: 5.0,
      status: 'available',
      created_at: '2026-11-14T12:00:00Z',
      images: []
    },
    {
      id: 'seed-kettle',
      title: 'Prestige 1.5L Stainless Steel Electric Kettle',
      description: 'Fast boiling 1500W electric kettle for Maggi, coffee, and hot water during late night study sessions in MANIT hostels.',
      category: 'Hostel',
      listing_type: 'both',
      price: 25,
      daily_price: 25,
      selling_price: 480,
      deposit: 200,
      tag: 'RENT & BUY',
      emoji: '⚡',
      condition: 'Good',
      location: 'Hostel 6, MANIT Bhopal',
      campus: 'MANIT Bhopal',
      owner_name: 'MANIT Student',
      owner_initial: 'V',
      rating: 4.9,
      status: 'available',
      created_at: '2026-11-14T12:30:00Z',
      images: []
    }
  ];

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

    // Robust listing_type resolution across Supabase schema variants
    let listingType = row.listing_type;
    const tagUpper = String(row.tag || '').toUpperCase().trim();
    if (!listingType) {
      if (tagUpper === 'FOR SALE' || tagUpper.includes('SALE') || tagUpper.includes('SELL')) {
        listingType = 'sell';
      } else if (tagUpper === 'RENT & BUY' || tagUpper.includes('BOTH') || (tagUpper.includes('RENT') && tagUpper.includes('BUY'))) {
        listingType = 'both';
      } else if (tagUpper === 'FOR RENT' || tagUpper.includes('RENT') || tagUpper.includes('BORROW')) {
        listingType = 'rent';
      } else if (row.selling_price && !row.price) {
        listingType = 'sell';
      } else {
        listingType = 'rent';
      }
    }

    // Resolve prices correctly based on listing_type
    let sellingPrice = row.selling_price != null ? Number(row.selling_price) : null;
    let rentPrice = priceNum;
    if (listingType === 'sell') {
      if (sellingPrice == null || sellingPrice === 0) {
        sellingPrice = priceNum;
      }
      rentPrice = 0;
    }

    let defaultTag = `${row.category?.toUpperCase() || 'GEAR'}`;
    if (listingType === 'sell') defaultTag = 'FOR SALE';
    else if (listingType === 'both') defaultTag = 'RENT & BUY';
    else if (row.category === 'Free') defaultTag = 'FREE TO BORROW';

    return {
      id: String(row.id),
      user_id: row.user_id ? String(row.user_id) : null,
      title: row.title || 'Campus Item',
      category: row.category || 'Study',
      listing_type: listingType,
      tag: row.tag || defaultTag,
      emoji: row.emoji || getCategoryEmoji(row.category),
      price: rentPrice,
      daily_price: row.daily_price != null ? Number(row.daily_price) : (listingType === 'sell' ? 0 : rentPrice),
      deposit: Number(row.deposit) || 0,
      security_deposit: row.security_deposit != null ? Number(row.security_deposit) : (Number(row.deposit) || 0),
      original_price: Number(row.original_price) || 0,
      selling_price: sellingPrice,
      condition: row.condition || 'Good condition',
      purchase_time: row.purchase_time || null,
      description: row.description || '',
      image_url: primaryImage,
      images: images.length > 0 ? images : (primaryImage ? [primaryImage] : []),
      owner_name: cleanOwner,
      owner_initial: (cleanOwner[0] || 'S').toUpperCase(),
      rating: row.rating ? Number(row.rating).toFixed(1) : '5.0',
      bg: row.bg || '#fff7ed',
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
   * NEVER CLEARS OFF ON BROWSER REFRESH, while strictly ensuring deleted
   * items NEVER reappear.
   */
  async function loadRealListings() {
    if (window.PeerPassProgress && typeof window.PeerPassProgress.start === 'function') {
      window.PeerPassProgress.start();
    }
    let cloudListings = [];
    let localListings = [];
    let cachedCloudListings = [];
    const deletedIds = getDeletedListingIds();

    // 1. Read persistent local listings from localStorage and scrub any deleted items
    try {
      const rawLocal = localStorage.getItem(STORAGE_CUSTOM_LISTINGS);
      if (rawLocal) {
        const parsed = JSON.parse(rawLocal);
        if (Array.isArray(parsed)) {
          localListings = parsed
            .map(normalizeListing)
            .filter(x => x && !deletedIds.has(String(x.id)) && x.status !== 'archived');

          if (localListings.length !== parsed.length) {
            localStorage.setItem(STORAGE_CUSTOM_LISTINGS, JSON.stringify(localListings));
          }
        }
      }
    } catch (e) {
      console.warn('Local listings read notice:', e);
    }

    // 2. Read cached Supabase cloud listings for instant 0ms startup
    try {
      const rawCloudCache = localStorage.getItem(STORAGE_CLOUD_CACHE);
      if (rawCloudCache) {
        const parsedCloud = JSON.parse(rawCloudCache);
        if (Array.isArray(parsedCloud)) {
          cachedCloudListings = parsedCloud
            .map(normalizeListing)
            .filter(x => x && !deletedIds.has(String(x.id)) && x.status === 'available');
        }
      }
    } catch (e) {
      console.warn('Cloud cache read notice:', e);
    }

    // 3. Immediate zero-latency render: Combine local + cached cloud + default seeds right away
    const initialCombined = [];
    const initialSeen = new Set();
    localListings.forEach(item => {
      const sId = String(item.id);
      if (!initialSeen.has(sId) && !deletedIds.has(sId) && item.status !== 'archived') {
        initialSeen.add(sId);
        initialCombined.push(item);
      }
    });
    cachedCloudListings.forEach(item => {
      const sId = String(item.id);
      if (!initialSeen.has(sId) && !deletedIds.has(sId) && item.status !== 'archived') {
        initialSeen.add(sId);
        initialCombined.push(item);
      }
    });
    DEFAULT_CAMPUS_ITEMS.forEach(item => {
      const sId = String(item.id);
      if (!initialSeen.has(sId) && !deletedIds.has(sId) && item.status !== 'archived') {
        initialSeen.add(sId);
        initialCombined.push(item);
      }
    });
    listings = initialCombined;
    setupSortButton();

    if (initialCombined.length === 0) {
      if (window.PeerPassProgress && typeof window.PeerPassProgress.start === 'function') {
        window.PeerPassProgress.start();
      }
      renderSkeletonGrid();
    } else {
      renderListings();
      updateCategoryCounts();
      updateRealHeroStats();
      if (window.PeerPassProgress && typeof window.PeerPassProgress.done === 'function') {
        window.PeerPassProgress.done();
      }
    }

    // 4. Background revalidation: Fetch latest from Supabase cloud database with timeout protection
    const sb = window.getSupabaseClient ? window.getSupabaseClient() : null;
    if (sb) {
      try {
        const queryPromise = sb
          .from('listings')
          .select('*')
          .eq('status', 'available')
          .order('created_at', { ascending: false });

        const timeoutPromise = new Promise((_, reject) =>
          setTimeout(() => reject(new Error('Supabase fetch timeout')), 4000)
        );

        const res = await Promise.race([queryPromise, timeoutPromise]).catch(err => {
          console.warn('Supabase fetch notice:', err);
          return { data: null, error: err };
        });

        const data = res ? res.data : null;
        const error = res ? res.error : null;

        if (!error && Array.isArray(data) && data.length > 0) {
          // Persist fresh cache for next visit
          try {
            localStorage.setItem(STORAGE_CLOUD_CACHE, JSON.stringify(data));
          } catch (e) {}

          cloudListings = data
            .map(normalizeListing)
            .filter(x => x && !deletedIds.has(String(x.id)) && x.status === 'available');

          const combined = [];
          const seenIds = new Set();
          localListings.forEach(item => {
            const sId = String(item.id);
            if (!seenIds.has(sId) && !deletedIds.has(sId)) {
              seenIds.add(sId);
              combined.push(item);
            }
          });
          cloudListings.forEach(item => {
            const sId = String(item.id);
            if (!seenIds.has(sId) && !deletedIds.has(sId)) {
              seenIds.add(sId);
              combined.push(item);
            }
          });
          DEFAULT_CAMPUS_ITEMS.forEach(item => {
            const sId = String(item.id);
            if (!seenIds.has(sId) && !deletedIds.has(sId)) {
              seenIds.add(sId);
              combined.push(item);
            }
          });

          // Check if data actually changed to avoid redundant layout repaints
          const prevSignature = listings.map(x => `${x.id}-${x.status}-${x.price}`).join('|');
          const nextSignature = combined.map(x => `${x.id}-${x.status}-${x.price}`).join('|');

          if (prevSignature !== nextSignature || listings.length === 0) {
            listings = combined;
            renderListings();
            updateCategoryCounts();
            updateRealHeroStats();
          }
        } else if (initialCombined.length === 0) {
          renderListings();
        }
      } catch (err) {
        console.warn('Supabase query notice:', err);
        if (initialCombined.length === 0) renderListings();
      } finally {
        if (window.PeerPassProgress && typeof window.PeerPassProgress.done === 'function') {
          window.PeerPassProgress.done();
        }
      }
    } else if (initialCombined.length === 0) {
      renderListings();
      if (window.PeerPassProgress && typeof window.PeerPassProgress.done === 'function') {
        window.PeerPassProgress.done();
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
          const currentDeleted = getDeletedListingIds();
          if (payload.eventType === 'INSERT' && payload.new) {
            const newItem = normalizeListing(payload.new);
            const nId = newItem ? String(newItem.id) : '';
            if (newItem && !currentDeleted.has(nId) && newItem.status === 'available' && !listings.some(x => String(x.id) === nId)) {
              listings.unshift(newItem);
              renderListings();
              updateCategoryCounts();
              updateRealHeroStats();
            }
          } else if (payload.eventType === 'DELETE' && payload.old) {
            const oId = String(payload.old.id);
            markListingAsDeleted(oId);
            listings = listings.filter(x => String(x.id) !== oId);
            renderListings();
            updateCategoryCounts();
            updateRealHeroStats();
          } else if (payload.eventType === 'UPDATE' && payload.new) {
            const uId = String(payload.new.id);
            if (payload.new.status === 'archived' || currentDeleted.has(uId)) {
              markListingAsDeleted(uId);
              listings = listings.filter(x => String(x.id) !== uId);
              renderListings();
              updateCategoryCounts();
              updateRealHeroStats();
            }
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

    return `<div class="item-placeholder-ui" role="img" aria-label="${label} placeholder">${iconSvg}<span class="item-placeholder-label">${label}</span></div>`;
  }

  /**
   * Renders lightweight pulse skeleton cards during initial listings fetch.
   */
  function renderSkeletonGrid() {
    const grid = document.getElementById('listingGrid') || document.getElementById('listingsGrid') || document.querySelector('.listing-grid') || document.querySelector('.listings-grid');
    if (!grid) return;
    grid.innerHTML = Array.from({ length: 6 }).map(() => `
      <div class="item-card skeleton-card">
        <div class="skeleton-shimmer skeleton-image"></div>
        <div class="skeleton-body">
          <div class="skeleton-shimmer skeleton-line" style="width: 35%;"></div>
          <div class="skeleton-shimmer skeleton-line" style="width: 80%; height: 16px;"></div>
          <div class="skeleton-shimmer skeleton-line" style="width: 50%;"></div>
          <div style="margin-top: auto; display: flex; justify-content: space-between; align-items: center; padding-top: 10px;">
            <div class="skeleton-shimmer skeleton-line" style="width: 30%; height: 18px;"></div>
            <div class="skeleton-shimmer skeleton-line" style="width: 45%; height: 28px; border-radius: 6px;"></div>
          </div>
        </div>
      </div>
    `).join('');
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
      const isOwner = isItemOwner(item);
      const isFree = item.category === 'Free' || item.price === 0;
      const canBorrow = item.listing_type === 'rent' || item.listing_type === 'both';
      const canBuy = item.listing_type === 'sell' || item.listing_type === 'both';

      let priceText = '';
      let depositText = '';

      if (item.listing_type === 'sell') {
        const saleAmt = item.selling_price || item.price || 0;
        priceText = `₹${saleAmt}`;
        depositText = item.original_price ? `<span style="text-decoration: line-through; opacity: 0.65;">₹${item.original_price}</span>` : 'One-time';
      } else if (item.listing_type === 'both') {
        priceText = `₹${item.price}<span style="font-size: 11px; font-weight: 500; opacity: 0.7;">/day</span>`;
        depositText = `₹${item.selling_price || item.price} to Buy`;
      } else {
        priceText = isFree ? 'Free' : `₹${item.price}<span style="font-size: 11px; font-weight: 500; opacity: 0.7;">/day</span>`;
        depositText = item.deposit > 0 ? `₹${item.deposit} deposit` : 'No deposit';
      }

      // Listing Type Top Badge
      let typeBadgeHtml = '';
      if (item.listing_type === 'sell') {
        typeBadgeHtml = `<span class="listing-type-badge sell-badge" style="position: absolute; top: 10px; left: 10px; background: #fbbf24; color: #08090B; font-size: 10px; font-weight: 800; padding: 3px 8px; border-radius: 6px; box-shadow: 0 2px 6px rgba(0,0,0,0.3); z-index: 2;">FOR SALE</span>`;
      } else if (item.listing_type === 'both') {
        typeBadgeHtml = `<span class="listing-type-badge both-badge" style="position: absolute; top: 10px; left: 10px; background: #fbbf24; color: #08090B; font-size: 10px; font-weight: 800; padding: 3px 8px; border-radius: 6px; box-shadow: 0 2px 6px rgba(0,0,0,0.3); z-index: 2;">RENT &amp; BUY</span>`;
      } else {
        typeBadgeHtml = `<span class="listing-type-badge rent-badge" style="position: absolute; top: 10px; left: 10px; background: rgba(15,23,42,0.9); color: #fff; font-size: 10px; font-weight: 800; padding: 3px 8px; border-radius: 6px; z-index: 2;">FOR RENT</span>`;
      }

      return `
        <article class="item-card card-3d-tilt" data-id="${item.id}" tabindex="0" role="button" aria-label="${item.title}">
          <div class="item-visual-wrap" style="position: relative; overflow: hidden; border-radius: 14px 14px 0 0;">
            ${typeBadgeHtml}

            ${item.image_url ? `
              <img src="${item.image_url}" alt="${item.title}" class="item-card-photo" loading="lazy" decoding="async" style="width: 100%; height: 180px; object-fit: cover;" onerror="this.onerror=null; this.src='assets/peerpass-icon.jpg';">
            ` : getItemPlaceholderSvg(item.category)}

            ${item.images && item.images.length > 1 ? `
              <div style="position: absolute; bottom: 10px; right: 10px; background: rgba(8, 9, 11, 0.88); color: #F5F3EF; font-size: 10.5px; font-weight: 700; padding: 2.5px 7.5px; border-radius: 6px; display: flex; align-items: center; gap: 4px; border: 1px solid rgba(245, 243, 239, 0.2); box-shadow: 0 2px 6px rgba(0,0,0,0.35); z-index: 2;">
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></svg>
                ${item.images.length}
              </div>
            ` : ''}

            <!-- Favourite Toggle (top-right corner of each item card) -->
            <button class="fav-heart-btn ${isFav ? 'is-fav' : ''}" data-fav-id="${item.id}" type="button" aria-label="Save to favorites" style="position: absolute; top: 10px; right: 10px; background: rgba(0,0,0,0.65); border: none; border-radius: 50%; width: 34px; height: 34px; display: flex; align-items: center; justify-content: center; cursor: pointer; color: ${isFav ? '#ef4444' : '#fff'}; transition: transform 0.15s; z-index: 3;">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="${isFav ? '#ef4444' : 'none'}" stroke="currentColor" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>
            </button>

            <span class="category-pill-tag" style="position: absolute; bottom: 10px; left: 10px; background: rgba(0,0,0,0.78); padding: 3px 8px; border-radius: 6px; font-size: 10.5px; font-weight: 700; color: #F5F3EF; z-index: 2;">
              ${item.category}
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

            <!-- SIDE-BY-SIDE ACTION BUTTONS OR SELF-LISTING BADGE -->
            ${isOwner ? `
              <div class="card-action-buttons" style="margin-top: 10px;">
                <div class="btn-your-listing" style="width: 100%; text-align: center; padding: 9px 12px; background: rgba(15, 23, 42, 0.06); border: 1.5px solid var(--line, #e2e8f0); border-radius: 9px; color: var(--muted, #64748b); font-size: 12.5px; font-weight: 700; cursor: default; user-select: none; display: flex; align-items: center; justify-content: center; gap: 6px;">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
                  <span>Your Listing</span>
                </div>
              </div>
            ` : `
              <!-- Option for Messaging ABOVE Buy/Borrow buttons -->
              <div class="card-message-row" style="margin-top: 10px;">
                <button type="button" class="btn-message-card" data-card-id="${item.id}" style="width: 100%; padding: 7px 10px; border-radius: 9px; font-size: 12.5px; font-weight: 700; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 6px;" title="Message Lister">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
                  <span>Message</span>
                </button>
              </div>

              <!-- Side-by-side Borrow and Buy Buttons -->
              <div class="card-action-buttons" style="display: flex; gap: 8px; margin-top: 8px;">
                ${canBorrow ? `
                  <button type="button" class="btn-borrow-card" data-card-id="${item.id}" style="flex: 1; padding: 9px 10px; font-size: 13px; font-weight: 700; border-radius: 9px;">
                    Borrow <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="margin-left: 3px; vertical-align: middle;"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>
                  </button>
                ` : `
                  <button type="button" class="btn-borrow-card is-disabled" disabled aria-disabled="true" title="Item is for sale only" style="flex: 1; padding: 9px 10px; font-size: 13px; font-weight: 600; border-radius: 9px; opacity: 0.4; cursor: not-allowed; pointer-events: none; border: 1px solid var(--line);">
                    Borrow
                  </button>
                `}

                ${canBuy ? `
                  <button type="button" class="btn-buy-card" data-card-id="${item.id}" style="flex: 1; padding: 9px 10px; font-size: 13px; font-weight: 700; border-radius: 9px;" title="Buy Item">
                    Buy <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/></svg>
                  </button>
                ` : `
                  <button type="button" class="btn-buy-card is-disabled" disabled aria-disabled="true" title="Item is for rent only" style="flex: 1; padding: 9px 10px; font-size: 13px; font-weight: 700; border-radius: 9px;">
                    Buy
                  </button>
                `}
              </div>
            `}
          </div>
        </article>
      `;
    }).join('');

    // Attach 3D Plate physics to newly rendered cards
    if (window.PeerPassTheme && typeof window.PeerPassTheme.attachCard3dTiltEffects === 'function') {
      window.PeerPassTheme.attachCard3dTiltEffects();
    }

    // Bind card clicks, borrow buttons, buy buttons, message buttons, and favorite hearts
    grid.querySelectorAll('.item-card').forEach(card => {
      card.addEventListener('click', e => {
        if (e.target.closest('.fav-heart-btn')) return;
        const id = card.dataset.id;
        const item = listings.find(x => String(x.id) === String(id));
        if (!item) return;

        // If clicking "Your Listing" badge, open item detail view directly
        if (e.target.closest('.btn-your-listing')) {
          e.stopPropagation();
          openItemDetailsModal(item);
          return;
        }

        // Borrow Button Click
        if (e.target.closest('.btn-borrow-card')) {
          e.stopPropagation();
          if (isItemOwner(item)) {
            if (typeof window.toast === 'function') {
              window.toast('You listed this item. You cannot borrow your own listing.', 'info');
            }
            return;
          }
          if (item.listing_type === 'sell') return;
          if (window.PeerPassBookingSystem && typeof window.PeerPassBookingSystem.openBookingModal === 'function') {
            window.PeerPassBookingSystem.openBookingModal(item);
            return;
          }
        }

        // Message Button Click -> Real-Time Chat
        if (e.target.closest('.btn-message-card')) {
          e.stopPropagation();
          if (isItemOwner(item)) {
            if (typeof window.toast === 'function') {
              window.toast('You listed this item. You cannot chat with yourself.', 'info');
            }
            return;
          }
          handleMessageItemClick(item);
          return;
        }

        // Buy Button Click -> Buy / Purchase flow
        if (e.target.closest('.btn-buy-card')) {
          e.stopPropagation();
          if (isItemOwner(item)) {
            if (typeof window.toast === 'function') {
              window.toast('You listed this item. You cannot purchase your own listing.', 'info');
            }
            return;
          }
          if (item.listing_type === 'rent') {
            if (typeof window.toast === 'function') {
              window.toast('This item is available for rent only.', 'info');
            }
            return;
          }
          handleBuyItemClick(item);
          return;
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
  // 6. MESSAGE LISTER CLICK HANDLER (INITIATES REAL-TIME CHAT)
  // -------------------------------------------------------------
  function handleMessageItemClick(item) {
    if (!item) return;
    const user = window.peerPassGetCurrentUser ? window.peerPassGetCurrentUser() : null;

    if (!user) {
      if (typeof window.toast === 'function') {
        window.toast('Please sign in to message the lister.', 'info');
      }
      if (window.peerPassRequireAuth) {
        window.peerPassRequireAuth(() => handleMessageItemClick(item));
      }
      return;
    }

    // Self-Chat Prevention Guard
    if (isItemOwner(item) || (user?.id && item.user_id && String(user.id) === String(item.user_id))) {
      if (typeof window.toast === 'function') {
        window.toast('You listed this item. You cannot chat with yourself.', 'info');
      }
      return;
    }

    if (window.PeerPassChat && typeof window.PeerPassChat.openConversationForItem === 'function') {
      window.PeerPassChat.openConversationForItem(item, 'message');
    }
  }

  // -------------------------------------------------------------
  // 6B. BUY ITEM CLICK HANDLER (PURCHASE INQUIRY / CHAT)
  // -------------------------------------------------------------
  function handleBuyItemClick(item) {
    if (!item) return;
    const user = window.peerPassGetCurrentUser ? window.peerPassGetCurrentUser() : null;

    if (!user) {
      if (typeof window.toast === 'function') {
        window.toast('Please sign in to buy items and chat with the seller.', 'info');
      }
      if (window.peerPassRequireAuth) {
        window.peerPassRequireAuth(() => handleBuyItemClick(item));
      }
      return;
    }

    // Self-Buy Prevention Guard
    if (isItemOwner(item) || (user?.id && item.user_id && String(user.id) === String(item.user_id))) {
      if (typeof window.toast === 'function') {
        window.toast('You listed this item. You cannot purchase your own listing.', 'info');
      }
      return;
    }

    if (item.listing_type === 'rent') {
      if (typeof window.toast === 'function') {
        window.toast('This item is available for rent only.', 'info');
      }
      return;
    }

    if (window.PeerPassBookingSystem && typeof window.PeerPassBookingSystem.openBuyModal === 'function') {
      window.PeerPassBookingSystem.openBuyModal(item);
    } else if (window.PeerPassChat && typeof window.PeerPassChat.openConversationForItem === 'function') {
      window.PeerPassChat.openConversationForItem(item, 'buy');
    }
  }

  // -------------------------------------------------------------
  // 6B. FAVORITES TOGGLE & SUPABASE PERSISTENCE
  // -------------------------------------------------------------
  function toggleFavorite(id, btn) {
    const isNowFav = !favorites.has(id);
    if (!isNowFav) {
      favorites.delete(id);
      if (btn) {
        btn.classList.remove('is-fav');
        btn.style.color = '#fff';
        const svg = btn.querySelector('svg');
        if (svg) svg.setAttribute('fill', 'none');
      }
    } else {
      favorites.add(id);
      if (btn) {
        btn.classList.add('is-fav');
        btn.style.color = '#ef4444';
        const svg = btn.querySelector('svg');
        if (svg) svg.setAttribute('fill', '#ef4444');
      }
    }

    try {
      localStorage.setItem(STORAGE_FAVORITES, JSON.stringify([...favorites]));
    } catch (e) {}

    // Synchronize with Supabase favorites table
    const user = window.peerPassGetCurrentUser ? window.peerPassGetCurrentUser() : null;
    const sb = window.getSupabaseClient ? window.getSupabaseClient() : null;
    if (sb && user?.id) {
      try {
        if (!isNowFav) {
          sb.from('favorites').delete().eq('user_id', user.id).eq('item_id', id).then().catch(() => {});
        } else {
          sb.from('favorites').insert({ user_id: user.id, item_id: id }).then().catch(() => {});
        }
      } catch (err) {}
    }

    window.dispatchEvent(new CustomEvent('peerpass:favorites-changed', {
      detail: { itemId: id, isFav: isNowFav }
    }));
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
   * Employs multi-layer deletion (hard delete, dependent cleanup, soft archival fallback,
   * and persistent tombstone) so deleted items NEVER resurface.
   */
  async function deleteListing(itemId) {
    const idStr = String(itemId || '');
    const item = listings.find(x => String(x.id) === idStr);

    if (!item) {
      // Even if not in memory, ensure it's recorded in tombstone and cleaned from local storage
      markListingAsDeleted(idStr);
      try {
        const raw = localStorage.getItem(STORAGE_CUSTOM_LISTINGS);
        if (raw) {
          const list = JSON.parse(raw);
          if (Array.isArray(list)) {
            localStorage.setItem(STORAGE_CUSTOM_LISTINGS, JSON.stringify(list.filter(x => String(x.id) !== idStr)));
          }
        }
      } catch (e) {}
      if (typeof window.toast === 'function') window.toast('Item removed from listings.', 'info');
      return true;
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

    // 1. Immediately register tombstone so it NEVER reappears in this browser
    markListingAsDeleted(idStr);

    // 2. Delete from localStorage persistent caches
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

    // Also remove from favorites if saved
    if (favorites.has(idStr)) {
      favorites.delete(idStr);
      try {
        localStorage.setItem(STORAGE_FAVORITES, JSON.stringify([...favorites]));
      } catch (e) {}
    }

    // 3. Remove immediately from in-memory marketplace array & re-render
    listings = listings.filter(x => String(x.id) !== idStr);
    renderListings();
    updateCategoryCounts();
    updateRealHeroStats();

    // 4. Close any open dialog
    const dialog = document.getElementById('appDialog');
    if (dialog && dialog.open) {
      dialog.close();
    }

    // 5. Broadcast global deletion event so Activity Hub & My Listings sync immediately
    window.dispatchEvent(new CustomEvent('peerpass:listing-deleted', {
      detail: { id: idStr, listing: item }
    }));

    // 6. Multi-Tier Server Deletion & Archival on Supabase
    const sb = window.getSupabaseClient ? window.getSupabaseClient() : null;
    if (sb) {
      try {
        const targetId = item.id;

        // Step A: Immediate server soft-delete (status = 'archived')
        // Guarantees item disappears from all student feeds even before foreign keys or hard delete finalize
        await sb.from('listings').update({ status: 'archived' }).eq('id', targetId);

        // Step B: Trigger stored procedure if present
        try {
          await sb.rpc('delete_or_archive_listing', { p_listing_id: targetId });
        } catch (rpcErr) {
          // Fall through to manual cascading cleanup
        }

        // Step C: Delete foreign key dependent records in conversations, favorites, and bookings
        try {
          await Promise.allSettled([
            sb.from('favorites').delete().or(`item_id.eq.${targetId},listing_id.eq.${targetId}`),
            sb.from('conversations').delete().eq('item_id', targetId),
            sb.from('booking_requests').delete().eq('item_id', targetId),
            sb.from('bookings').delete().eq('listing_id', targetId)
          ]);
        } catch (fkErr) {
          console.warn('[PeerPass] Dependent records cleanup notice:', fkErr);
        }

        // Step D: Hard delete from listings table
        const { error: hardDelErr } = await sb.from('listings').delete().eq('id', targetId);
        if (!hardDelErr) {
          console.log('[PeerPass] Listing permanently deleted from Supabase server:', targetId);
        } else {
          console.warn('[PeerPass] Supabase server hard delete note (item safely archived):', hardDelErr.message);
        }

        // Step E: Clean up corresponding photos from Supabase Storage 'item-photos' bucket
        // Automatically deletes files so unused storage does not waste the 1 GB quota
        await cleanupItemPhotosFromStorage(item);
      } catch (dbErr) {
        console.warn('[PeerPass] Supabase server delete network exception:', dbErr);
      }
    }

    if (typeof window.toast === 'function') {
      window.toast('Item Removed', 'info');
    }

    return true;
  }

  /**
   * Automatically deletes corresponding image file(s) from the 'item-photos'
   * Supabase storage bucket when an item listing is deleted.
   * Prevents unused files from wasting the 1 GB file storage quota.
   */
  async function cleanupItemPhotosFromStorage(item) {
    if (!item) return;
    const sb = window.getSupabaseClient ? window.getSupabaseClient() : null;
    if (!sb || !sb.storage) return;

    try {
      const urls = [];
      if (item.image_url) urls.push(String(item.image_url));
      if (Array.isArray(item.images)) {
        item.images.forEach(img => {
          if (img) urls.push(String(img));
        });
      }

      const filePathsToDelete = [];
      const BUCKET_NAME = 'item-photos';

      urls.forEach(rawUrl => {
        if (!rawUrl || typeof rawUrl !== 'string') return;
        const marker = `/${BUCKET_NAME}/`;
        const idx = rawUrl.indexOf(marker);
        if (idx !== -1) {
          let path = rawUrl.substring(idx + marker.length);
          path = path.split('?')[0].split('#')[0];
          path = decodeURIComponent(path);
          if (path && !filePathsToDelete.includes(path)) {
            filePathsToDelete.push(path);
          }
        }
      });

      if (filePathsToDelete.length > 0) {
        console.log('[PeerPass Storage] Cleaning up storage files from item-photos:', filePathsToDelete);
        const { data, error } = await sb.storage
          .from(BUCKET_NAME)
          .remove(filePathsToDelete);

        if (error) {
          console.warn('[PeerPass Storage] Storage photo removal notice:', error.message);
        } else {
          console.log('[PeerPass Storage] Successfully removed storage photos:', data);
        }
      }
    } catch (err) {
      console.warn('[PeerPass Storage] Storage cleanup exception:', err);
    }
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
        <img id="lbMainImg" src="${photoList[currIdx]}" alt="PeerPass MANIT listing photo view ${currIdx + 1}" style="max-width: 92vw; max-height: 82vh; object-fit: contain; border-radius: 12px; box-shadow: 0 16px 50px rgba(0,0,0,0.85); transition: opacity 0.15s ease;">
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

    // Clean campus location for student privacy & neat UI
    let displayCampus = item.campus || 'MANIT Bhopal';
    displayCampus = displayCampus.replace(/,\s*Room\s*[\w@.-]+/i, '').replace(/@[\w.-]+/g, '').trim();
    if (!displayCampus || displayCampus === 'MANIT') displayCampus = 'MANIT Bhopal';

    content.innerHTML = `
      <div class="item-detail-modal-body">
        <!-- Close button if no photo header -->
        ${photos.length === 0 ? `
          <button type="button" class="dialog-card-close-x item-detail-close-btn" id="itemDetailCloseBtn" aria-label="Close modal">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#08090B" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        ` : ''}

        ${photos.length > 0 ? `
          <div class="item-gallery-wrap">
            <!-- Main Photo Viewport -->
            <div class="gallery-viewport">
              <img id="galleryMainPhoto" src="${photos[0]}" alt="${item.title}" style="width: 100%; height: 100%; object-fit: cover; transition: opacity 0.18s ease; cursor: zoom-in;" title="Click to view full-size photo" onerror="this.onerror=null; this.src='assets/peerpass-icon.jpg';">

              <!-- Golden Yellow Close button over photo -->
              <button type="button" class="dialog-card-close-x item-detail-close-btn" id="itemDetailCloseBtn" aria-label="Close modal">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#08090B" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </button>

              ${hasMultiplePhotos ? `
                <!-- Left Nav Arrow -->
                <button type="button" id="btnGalleryPrev" class="gallery-nav-btn gallery-nav-prev" aria-label="Previous photo">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"></polyline></svg>
                </button>

                <!-- Right Nav Arrow -->
                <button type="button" id="btnGalleryNext" class="gallery-nav-btn gallery-nav-next" aria-label="Next photo">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg>
                </button>

                <!-- Photo Counter Badge -->
                <div id="galleryCounterBadge" class="gallery-counter-badge">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></svg>
                  <span id="galleryCounterText">1 / ${photos.length}</span>
                </div>
              ` : ''}
            </div>

            <!-- Thumbnail Strip -->
            ${hasMultiplePhotos ? `
              <div id="galleryThumbnailsBar" class="gallery-thumbnails-bar">
                ${photos.map((src, idx) => `
                  <button type="button" class="gallery-thumb-item" data-idx="${idx}" style="position: relative; width: 54px; height: 54px; border-radius: 9px; overflow: hidden; padding: 0; cursor: pointer; flex-shrink: 0; border: 2px solid ${idx === 0 ? '#FFC900' : 'rgba(245, 243, 239, 0.18)'}; opacity: ${idx === 0 ? '1' : '0.55'}; background: #000; transition: all 0.18s; transform: ${idx === 0 ? 'scale(1.04)' : 'scale(1)'};" aria-label="Select photo ${idx + 1}">
                    <img src="${src}" alt="${item.title} photo thumbnail ${idx + 1}" style="width: 100%; height: 100%; object-fit: cover; display: block;">
                  </button>
                `).join('')}
              </div>
            ` : ''}
          </div>
        ` : ''}

        <div class="item-detail-content-body">
          <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; margin-bottom: 12px;">
            <span class="item-detail-tag-pill">
              ${item.tag}
            </span>
            <span class="item-detail-location-text">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>
              ${displayCampus}
            </span>
          </div>

          <h2 class="item-detail-title">
            ${item.title}
          </h2>

          <!-- Owner Profile Card with Scaled User Name & Badges -->
          <div class="item-detail-owner-card">
            <div style="display: flex; align-items: center; gap: 12px; min-width: 0;">
              <div class="item-detail-owner-avatar">
                ${item.owner_initial}
              </div>
              <div style="min-width: 0;">
                <div class="item-detail-owner-name">
                  ${item.owner_name}
                </div>
                <div class="item-detail-owner-verified">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#10b981" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>
                  Verified MANIT Student
                </div>
              </div>
            </div>

            <div style="display: flex; flex-direction: column; align-items: flex-end; gap: 4px; flex-shrink: 0;">
              <div class="item-detail-rating-pill">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="#FFC900" stroke="#FFC900" stroke-width="1"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
                ${item.rating}
              </div>
              <div class="item-detail-rating-subtext">100% On-Time</div>
            </div>
          </div>

          <!-- Pricing Breakdown Cards -->
          <div class="item-detail-price-grid">
            ${item.listing_type === 'sell' ? `
              <div class="item-detail-stat-card">
                <div class="stat-card-label">Selling Price</div>
                <div class="stat-card-value">₹${item.selling_price || item.price}</div>
              </div>
              <div class="item-detail-stat-card">
                <div class="stat-card-label">Original Price</div>
                <div class="stat-card-value">${item.original_price ? '₹' + item.original_price : 'N/A'}</div>
              </div>
            ` : (item.listing_type === 'both' ? `
              <div class="item-detail-stat-card">
                <div class="stat-card-label">Rental Price</div>
                <div class="stat-card-value">₹${item.price} / day</div>
              </div>
              <div class="item-detail-stat-card">
                <div class="stat-card-label">Selling Price</div>
                <div class="stat-card-value">₹${item.selling_price || item.price}</div>
              </div>
            ` : `
              <div class="item-detail-stat-card">
                <div class="stat-card-label">Rental Price</div>
                <div class="stat-card-value">${priceDisplay}</div>
              </div>
              <div class="item-detail-stat-card">
                <div class="stat-card-label">Refundable Deposit</div>
                <div class="stat-card-value">₹${item.deposit}</div>
              </div>
            `)}
          </div>

          <!-- Description if provided -->
          ${item.description ? `
            <div style="margin-bottom: 12px; padding: 12px 14px; background: var(--mint); border: 1px solid var(--line); border-radius: 10px; font-size: 13px; color: var(--ink); line-height: 1.5;">
              <strong style="display: block; font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; color: var(--muted); margin-bottom: 4px;">Item Description</strong>
              ${item.description}
            </div>
          ` : ''}

          <!-- Condition & Guarantee -->
          <div class="item-detail-guarantee-box">
            <p style="margin: 0 0 4px;"><strong>Condition:</strong> ${item.condition}</p>
            ${item.purchase_time ? `<p style="margin: 0 0 6px;"><strong>Time of Purchase:</strong> ${item.purchase_time}</p>` : ''}
            <p style="margin: 0; font-size: 11.5px; opacity: 0.88; line-height: 1.5;">
              <span style="display:inline-flex; align-items:center; vertical-align:middle; margin-right:4px;"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg></span>
              <strong>PeerPass Guarantee:</strong> Verified campus student item with safe in-person handover.
            </p>
            <p style="margin: 6px 0 0; font-size: 11px; color: var(--muted); line-height: 1.45; border-top: 1px dashed var(--line); padding-top: 6px;">
              Listed as-is between students for sale or rent/borrow. Inspect in person before making any payment or taking possession.
            </p>
          </div>

          <!-- Action Buttons: Self-Listing Neutral Badge & Owner Controls -->
          ${isOwner ? `
            <div style="display: flex; flex-direction: column; gap: 10px; margin-top: 14px;">
              <div class="btn-your-listing" style="width: 100%; text-align: center; padding: 13px 16px; background: rgba(15, 23, 42, 0.06); border: 1.5px solid var(--line, #e2e8f0); border-radius: 11px; color: var(--muted, #64748b); font-size: 13.5px; font-weight: 800; cursor: default; user-select: none; display: flex; align-items: center; justify-content: center; gap: 7px;">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
                <span>Your Listing</span>
              </div>
              <button type="button" id="btnDeleteThisListing" style="width: 100%; padding: 12px; background: #fee2e2; border: 1px solid #fca5a5; border-radius: 11px; color: #b91c1c; font-size: 13.5px; font-weight: 800; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 6px; transition: all 0.2s; box-shadow: 0 2px 8px rgba(185, 28, 28, 0.15);">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>
                Delete Listing
              </button>
            </div>
          ` : `
            <div style="display: flex; flex-direction: column; gap: 10px; margin-top: 14px;">
              <!-- Option for Messaging ABOVE the Buy/Borrow options -->
              <button type="button" id="btnDetailMessage" style="width: 100%; padding: 12px; background: rgba(251, 191, 36, 0.1); border: 1.5px solid #fbbf24; border-radius: 12px; color: #fbbf24; font-size: 14px; font-weight: 700; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 8px; transition: all 0.2s;" title="Message Lister">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
                <span>Message</span>
              </button>

              <!-- Side-by-side Borrow and Buy Options -->
              <div style="display: flex; gap: 10px;">
                ${item.listing_type !== 'sell' ? `
                  <button type="button" id="btnRequestBorrow" style="flex: 1; padding: 14px; background: #0F172A; border: 1px solid #0F172A; border-radius: 12px; color: #FFFFFF; font-size: 14px; font-weight: 800; cursor: pointer; box-shadow: 0 4px 18px rgba(15, 23, 42, 0.25);">
                    Request to Borrow
                  </button>
                ` : `
                  <button type="button" disabled class="btn-borrow-card is-disabled" style="flex: 1; padding: 14px; background: rgba(255,255,255,0.06); border: 1px solid var(--line); border-radius: 12px; color: var(--muted); font-size: 14px; font-weight: 700; opacity: 0.4; cursor: not-allowed; pointer-events: none;" title="Item is for sale only">
                    Borrow
                  </button>
                `}

                ${item.listing_type !== 'rent' ? `
                  <button type="button" id="btnDetailBuy" style="flex: 1; padding: 14px; background: #fbbf24; border: 1px solid #f59e0b; border-radius: 12px; color: #08090B; font-size: 14px; font-weight: 800; cursor: pointer; box-shadow: 0 4px 18px rgba(251, 191, 36, 0.35); display: flex; align-items: center; justify-content: center; gap: 6px;" title="Buy Item">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/></svg>
                    <span>Buy</span>
                  </button>
                ` : `
                  <button type="button" disabled class="btn-buy-card is-disabled" style="flex: 1; padding: 14px; background: rgba(251, 191, 36, 0.35); border: 1px solid rgba(245, 158, 11, 0.35); border-radius: 12px; color: #08090B; font-size: 14px; font-weight: 700; opacity: 0.4; cursor: not-allowed; pointer-events: none; display: flex; align-items: center; justify-content: center; gap: 6px;" title="Item is for rent only">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/></svg>
                    <span>Buy</span>
                  </button>
                `}
              </div>
            </div>
          `}
        </div>
      </div>
    `;

    dialog.classList.remove('is-auth-mode');
    dialog.classList.add('is-item-detail-mode');
    if (!dialog.open) dialog.showModal();

    // Modal Close Button
    const closeDetailModal = () => {
      dialog.close();
      dialog.classList.remove('is-item-detail-mode');
    };
    document.getElementById('itemDetailCloseBtn')?.addEventListener('click', closeDetailModal);
    dialog.addEventListener('close', () => {
      dialog.classList.remove('is-item-detail-mode');
    }, { once: true });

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

    // Message (Chat with lister) Handler
    document.getElementById('btnDetailMessage')?.addEventListener('click', () => {
      dialog.close();
      dialog.classList.remove('is-item-detail-mode');
      handleMessageItemClick(item);
    });

    // Buy (Purchase item) Handler
    document.getElementById('btnDetailBuy')?.addEventListener('click', () => {
      dialog.close();
      dialog.classList.remove('is-item-detail-mode');
      handleBuyItemClick(item);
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

      // Self-borrow and listing_type guards
      if (isItemOwner(item) || (user?.id && item.user_id && String(user.id) === String(item.user_id))) {
        if (typeof window.toast === 'function') {
          window.toast('You listed this item. You cannot borrow your own listing.', 'info');
        }
        return;
      }
      if (item.listing_type === 'sell') {
        if (typeof window.toast === 'function') {
          window.toast('This item is available for purchase only.', 'info');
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

    // Update dynamic document title for single-page SEO & browser history
    try {
      if (activeCategory === 'Study') {
        document.title = 'Study Essentials & Scientific Calculators – MANIT Bhopal | PeerPass Shop';
      } else if (activeCategory === 'Cycles') {
        document.title = 'Campus Cycles & Student Commute – MANIT Bhopal | PeerPass Shop';
      } else if (activeCategory === 'Hostel') {
        document.title = 'Hostel Life Essentials & Appliances – MANIT Bhopal | PeerPass Shop';
      } else if (activeCategory === 'Fest') {
        document.title = 'Fest Attire & Ethnic Wear – MANIT Bhopal | PeerPass Shop';
      } else if (activeCategory === 'Free') {
        document.title = 'Free to Borrow Student Essentials – MANIT Bhopal | PeerPass Shop';
      } else {
        document.title = 'PeerPass Shop – MANIT Bhopal Campus Rental & Buying Marketplace';
      }
    } catch (e) {}

    renderListings();
  }

  function setSearchTerm(query) {
    searchTerm = String(query || '').trim();
    renderListings();
  }

  // -------------------------------------------------------------
  // 8B. FAVORITES MODAL (FAVOURITES TAB SCREEN)
  // -------------------------------------------------------------
  function openFavoritesModal() {
    const dialog = document.getElementById('appDialog');
    const content = document.getElementById('dialogContent');
    if (!dialog || !content) return;

    dialog.classList.remove('is-auth-mode');
    dialog.classList.remove('is-item-detail-mode');
    dialog.classList.remove('is-listing-form-mode');
    dialog.classList.remove('is-chat-mode');
    dialog.classList.add('is-favorites-mode');

    function renderFavContent() {
      const favItems = listings.filter(it => favorites.has(it.id));

      content.innerHTML = `
        <div style="padding: 24px 20px; max-height: 88vh; overflow-y: auto; position: relative;">
          <!-- Close button -->
          <button type="button" class="dialog-card-close-x" id="favModalCloseBtn" aria-label="Close favourites">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>

          <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 20px; padding-top: 4px; gap: 10px;">
            <div>
              <div style="display: flex; align-items: center; gap: 8px;">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="#ef4444" stroke="#ef4444" stroke-width="1"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>
                <h2 style="font-size: 21px; font-weight: 800; color: var(--ink); margin: 0;">My Favourites</h2>
                <span style="font-size: 11px; padding: 2px 8px; background: rgba(239, 68, 68, 0.12); color: #ef4444; font-weight: 800; border-radius: 999px;">${favItems.length}</span>
              </div>
              <p style="font-size: 12.5px; color: var(--muted); margin: 4px 0 0;">Gear and items you've saved to borrow or buy</p>
            </div>
          </div>

          ${favItems.length === 0 ? `
            <div style="text-align: center; padding: 48px 16px; background: var(--mint, #F1F5F9); border: 1.5px dashed var(--line, #CBD5E1); border-radius: 16px;">
              <div style="width: 52px; height: 52px; border-radius: 50%; background: rgba(239, 68, 68, 0.1); color: #ef4444; display: inline-flex; align-items: center; justify-content: center; margin-bottom: 12px;">
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>
              </div>
              <h3 style="font-size: 16px; font-weight: 800; color: var(--ink); margin: 0 0 6px;">No favourites saved yet</h3>
              <p style="font-size: 12.5px; color: var(--muted); margin: 0 0 16px; max-width: 320px; margin-left: auto; margin-right: auto; line-height: 1.45;">Tap the heart icon on any campus gear in the marketplace to save it here for fast access.</p>
              <button type="button" id="btnExploreFromFav" style="padding: 10px 18px; background: #fbbf24; border: 1px solid #f59e0b; border-radius: 9px; color: #08090B; font-weight: 800; font-size: 13px; cursor: pointer; box-shadow: 0 2px 8px rgba(251, 191, 36, 0.3);">
                Explore Marketplace
              </button>
            </div>
          ` : `
            <div class="fav-items-grid" style="display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 14px;">
              ${favItems.map(item => {
                const isOwner = isItemOwner(item);
                const canBorrow = item.listing_type === 'rent' || item.listing_type === 'both';
                const canBuy = item.listing_type === 'sell' || item.listing_type === 'both';
                const priceDisplay = item.listing_type === 'sell' 
                  ? `₹${item.selling_price || item.price}` 
                  : (item.listing_type === 'both' ? `₹${item.price}/d · Buy ₹${item.selling_price}` : `₹${item.price}/day`);

                return `
                  <article class="fav-card" data-fav-item-id="${item.id}" style="background: var(--surface); border: 1px solid var(--line); border-radius: 14px; overflow: hidden; display: flex; flex-direction: column; position: relative;">
                    <div style="position: relative; height: 130px; background: #000;">
                      ${item.image_url ? `
                        <img src="${item.image_url}" alt="${item.title}" style="width: 100%; height: 100%; object-fit: cover;">
                      ` : getItemPlaceholderSvg(item.category)}
                      <button type="button" class="btn-remove-fav" data-remove-id="${item.id}" title="Remove from favourites" style="position: absolute; top: 8px; right: 8px; width: 30px; height: 30px; border-radius: 50%; background: rgba(0,0,0,0.65); border: none; color: #ef4444; display: flex; align-items: center; justify-content: center; cursor: pointer;">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="#ef4444" stroke="#ef4444" stroke-width="1"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>
                      </button>
                    </div>
                    <div style="padding: 12px; flex: 1; display: flex; flex-direction: column; justify-content: space-between;">
                      <div>
                        <strong style="display: block; font-size: 13.5px; font-weight: 700; color: var(--ink); margin-bottom: 4px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${item.title}</strong>
                        <span style="font-size: 13px; font-weight: 800; color: var(--ink);">${priceDisplay}</span>
                      </div>
                      <div style="display: flex; gap: 6px; margin-top: 10px;">
                        ${isOwner ? `
                          <div class="btn-your-listing" style="width: 100%; text-align: center; padding: 7px 8px; font-size: 11px; font-weight: 700; border-radius: 7px;">
                            Your Listing
                          </div>
                        ` : `
                          ${canBorrow ? `
                            <button type="button" class="btn-fav-borrow" data-item-id="${item.id}" style="flex: 1; padding: 7px 8px; font-size: 11.5px; font-weight: 700; border-radius: 7px; background: #0f172a; border: 1px solid #0f172a; color: #fff; cursor: pointer;">
                              Borrow
                            </button>
                          ` : `
                            <button type="button" disabled class="btn-fav-borrow is-disabled" style="flex: 1; padding: 7px 8px; font-size: 11.5px; font-weight: 600; border-radius: 7px; opacity: 0.4; cursor: not-allowed; pointer-events: none; border: 1px solid var(--line);">
                              Borrow
                            </button>
                          `}
                          ${canBuy ? `
                            <button type="button" class="btn-fav-buy" data-item-id="${item.id}" style="flex: 1; padding: 7px 8px; font-size: 11.5px; font-weight: 800; border-radius: 7px; background: #fbbf24; border: 1px solid #f59e0b; color: #08090B; cursor: pointer;">
                              Buy
                            </button>
                          ` : `
                            <button type="button" disabled class="btn-fav-buy is-disabled" style="flex: 1; padding: 7px 8px; font-size: 11.5px; font-weight: 700; border-radius: 7px; opacity: 0.4; cursor: not-allowed; pointer-events: none; background: rgba(251, 191, 36, 0.35); border: 1px solid rgba(245, 158, 11, 0.35); color: #08090B;">
                              Buy
                            </button>
                          `}
                        `}
                      </div>
                    </div>
                  </article>
                `;
              }).join('')}
            </div>
          `}
        </div>
      `;

      document.getElementById('favModalCloseBtn')?.addEventListener('click', () => {
        dialog.close();
        dialog.classList.remove('is-favorites-mode');
      });

      document.getElementById('btnExploreFromFav')?.addEventListener('click', () => {
        dialog.close();
        dialog.classList.remove('is-favorites-mode');
      });

      content.querySelectorAll('.btn-remove-fav').forEach(btn => {
        btn.addEventListener('click', e => {
          e.stopPropagation();
          const id = btn.getAttribute('data-remove-id');
          if (id) {
            toggleFavorite(id);
            renderFavContent();
            renderListings();
          }
        });
      });

      content.querySelectorAll('.btn-fav-borrow').forEach(btn => {
        btn.addEventListener('click', e => {
          e.stopPropagation();
          const id = btn.getAttribute('data-item-id');
          const item = listings.find(x => String(x.id) === String(id));
          if (item) {
            dialog.close();
            dialog.classList.remove('is-favorites-mode');
            if (window.PeerPassBookingSystem && typeof window.PeerPassBookingSystem.openBookingModal === 'function') {
              window.PeerPassBookingSystem.openBookingModal(item);
            }
          }
        });
      });

      content.querySelectorAll('.btn-fav-buy').forEach(btn => {
        btn.addEventListener('click', e => {
          e.stopPropagation();
          const id = btn.getAttribute('data-item-id');
          const item = listings.find(x => String(x.id) === String(id));
          if (item) {
            dialog.close();
            dialog.classList.remove('is-favorites-mode');
            handleBuyItemClick(item);
          }
        });
      });
    }

    renderFavContent();
    if (!dialog.open) dialog.showModal();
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
    cleanupItemPhotosFromStorage,
    getDeletedListingIds,
    markListingAsDeleted,
    openItemDetailsModal,
    openFavoritesModal,
    handleBuyItemClick,
    handleMessageItemClick,
    toggleFavorite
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
