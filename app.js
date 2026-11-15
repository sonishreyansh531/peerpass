/**
 * ====================================================================
 * PEERPASS CAMPUS MARKETPLACE - MASTER APPLICATION BOOTSTRAPPER
 * ====================================================================
 * 
 * Campus: Maulana Azad National Institute of Technology (MANIT), Bhopal
 * Parent Platform: Team ZEFICATES
 * 
 * ARCHITECTURE OVERVIEW:
 * The application has been segregated into clean, modular, documented subsystems:
 * 1. supabase-config.js  -> Public client config, singleton accessor, health check.
 * 2. supabase.js         -> Official standalone UMD Supabase JS library.
 * 3. theme.js            -> Dark/Light theme manager + 3D Plate Tilt animations.
 * 4. auth.js             -> 2-Step Sign Up (Email OTP Verify -> Student Profile Setup),
 *                           Sign In (Password or OTP), Password Reset, Profile Modal.
 * 5. marketplace.js      -> Listings state, Supabase + localStorage persistence,
 *                           search filters, category pills, card rendering, borrowing.
 * 6. listing-create.js   -> "List an item" modal, client-side canvas photo compression,
 *                           Supabase insertion + unconditional localStorage persistence.
 * 7. hub.js              -> Activity Hub, "settind" Settings modal, How It Works, Zeficates.
 * 8. app.js (THIS FILE)  -> Master event coordinator, search bar, navigation drawer.
 * ====================================================================
 */

(function() {
  'use strict';

  console.log('[PeerPass] MANIT Campus Hub initializing...');

  // -------------------------------------------------------------
  // 1. SEARCH BAR CONTROLLER (Desktop & Mobile)
  // -------------------------------------------------------------
  function setupSearchInteraction() {
    const searchInputs = document.querySelectorAll('#searchInput, .search-bar input, .mobile-search input');
    let searchDebounceTimer = null;

    searchInputs.forEach(input => {
      input.addEventListener('input', e => {
        const query = e.target.value;
        clearTimeout(searchDebounceTimer);
        searchDebounceTimer = setTimeout(() => {
          if (window.PeerPassMarketplace) {
            window.PeerPassMarketplace.setSearchTerm(query);
          }
        }, 150);
      });

      // Clear search on Escape key
      input.addEventListener('keydown', e => {
        if (e.key === 'Escape') {
          clearTimeout(searchDebounceTimer);
          input.value = '';
          if (window.PeerPassMarketplace) {
            window.PeerPassMarketplace.setSearchTerm('');
          }
        }
      });
    });

    // Prevent search form submit from reloading the page
    const searchForm = document.getElementById('searchForm');
    if (searchForm) {
      searchForm.addEventListener('submit', e => {
        e.preventDefault();
        clearTimeout(searchDebounceTimer);
        const input = document.getElementById('searchInput');
        if (window.PeerPassMarketplace && input) {
          window.PeerPassMarketplace.setSearchTerm(input.value);
        }
      });
    }
  }

  // -------------------------------------------------------------
  // 2. CATEGORY FILTER & SEO ROUTE CONTROLLER
  // -------------------------------------------------------------
  function setupCategoryFilters() {
    const filterButtons = document.querySelectorAll('.filter-pill, .filter-chip, .side-link[data-category]');

    filterButtons.forEach(btn => {
      btn.addEventListener('click', e => {
        e.preventDefault();
        const cat = btn.dataset.filter || btn.dataset.category || 'All';
        if (window.PeerPassMarketplace) {
          window.PeerPassMarketplace.setCategory(cat);
        }

        // Close mobile drawer if clicked from drawer
        closeMobileDrawer();
      });
    });

    // Also bind View All button
    document.getElementById('viewAll')?.addEventListener('click', e => {
      e.preventDefault();
      if (window.PeerPassMarketplace) {
        window.PeerPassMarketplace.setCategory('All');
        window.PeerPassMarketplace.setSearchTerm('');
      }
    });

    // Handle clicks on SEO Category Strip
    document.querySelectorAll('.cat-strip-link[data-category-link]').forEach(link => {
      link.addEventListener('click', e => {
        if (e.metaKey || e.ctrlKey || e.button === 1) return; // Allow opening static landing page in new tab
        e.preventDefault();
        const cat = link.dataset.categoryLink || 'All';
        const title = (link.getAttribute('title') || '').toLowerCase();
        let query = '';
        if (title.includes('calculator')) query = 'calculator';
        else if (title.includes('drafter')) query = 'drafter';
        else if (title.includes('lab coat')) query = 'lab coat';
        else if (title.includes('textbook')) query = 'book';

        if (window.PeerPassMarketplace) {
          window.PeerPassMarketplace.setCategory(cat);
          if (query) {
            const searchInput = document.getElementById('searchInput');
            if (searchInput) searchInput.value = query;
            window.PeerPassMarketplace.setSearchTerm(query);
          } else {
            window.PeerPassMarketplace.setSearchTerm('');
          }
          const marketEl = document.getElementById('marketplace');
          if (marketEl) marketEl.scrollIntoView({ behavior: 'smooth' });
        }
      });
    });
  }

  // -------------------------------------------------------------
  // 2B. SEO URL QUERY & HASH ROUTE PARSER
  // -------------------------------------------------------------
  function handleUrlRoutes() {
    try {
      const url = new URL(window.location.href);
      const categoryParam = url.searchParams.get('category') || url.searchParams.get('cat');
      const queryParam = url.searchParams.get('q') || url.searchParams.get('search');
      const hash = (window.location.hash || '').replace('#', '').toLowerCase();

      let activeCat = null;
      if (categoryParam) {
        activeCat = categoryParam;
      } else if (hash === 'study' || hash === 'calculators' || hash === 'drafters') {
        activeCat = 'Study';
      } else if (hash === 'cycles' || hash === 'commute') {
        activeCat = 'Cycles';
      } else if (hash === 'hostel') {
        activeCat = 'Hostel';
      } else if (hash === 'fest') {
        activeCat = 'Fest';
      } else if (hash === 'free') {
        activeCat = 'Free';
      }

      if (window.PeerPassMarketplace) {
        if (activeCat) {
          window.PeerPassMarketplace.setCategory(activeCat);
        }
        if (queryParam) {
          const searchInput = document.getElementById('searchInput');
          if (searchInput) searchInput.value = queryParam;
          window.PeerPassMarketplace.setSearchTerm(queryParam);
        }
      }
    } catch (e) {
      console.warn('URL route parse notice:', e);
    }
  }

  // -------------------------------------------------------------
  // 3. MOBILE NAVIGATION DRAWER
  // -------------------------------------------------------------
  function setupMobileDrawer() {
    const menuBtn = document.getElementById('navMenuBtn') || document.querySelector('.nav-menu-btn') || document.getElementById('menuButton');
    const drawer = document.getElementById('navDrawer') || document.querySelector('.nav-drawer');
    const backdrop = document.getElementById('navDrawerBackdrop') || document.querySelector('.nav-drawer-backdrop');
    const closeBtn = document.getElementById('navDrawerClose') || document.querySelector('.nav-drawer-close');

    if (!menuBtn || !drawer) return;

    function openDrawer() {
      drawer.classList.add('open');
      if (backdrop) backdrop.classList.add('open');
      document.body.style.overflow = 'hidden';
    }

    function closeDrawer() {
      drawer.classList.remove('open');
      if (backdrop) backdrop.classList.remove('open');
      document.body.style.overflow = '';
    }

    menuBtn.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      openDrawer();
    });

    // Delegated click handler on document to guarantee hamburger menu button always opens
    document.addEventListener('click', e => {
      const clickedMenuBtn = e.target.closest('#navMenuBtn, .nav-menu-btn, #menuButton');
      if (clickedMenuBtn) {
        e.preventDefault();
        e.stopPropagation();
        openDrawer();
      }
    });

    if (backdrop) backdrop.addEventListener('click', closeDrawer);
    if (closeBtn) closeBtn.addEventListener('click', closeDrawer);

    // Auto-close drawer when clicking on any drawer button/link
    drawer.querySelectorAll('.nav-drawer-item').forEach(btn => {
      btn.addEventListener('click', () => {
        closeDrawer();
      });
    });

    // Close on Escape key
    window.addEventListener('keydown', e => {
      if (e.key === 'Escape' && drawer.classList.contains('open')) {
        closeDrawer();
      }
    });

    // Global dialog close listener for all .dialog-card-close-x buttons
    const appDialog = document.getElementById('appDialog');
    if (appDialog) {
      appDialog.addEventListener('click', e => {
        if (e.target.closest('.dialog-card-close-x, .dialog-close, [data-auth-close]')) {
          e.preventDefault();
          appDialog.close();
          appDialog.classList.remove('is-auth-mode');
          appDialog.classList.remove('is-item-detail-mode');
        }
      });
      appDialog.addEventListener('close', () => {
        appDialog.classList.remove('is-auth-mode');
        appDialog.classList.remove('is-item-detail-mode');
      });
    }

    // Expose open and close helpers globally for seamless cross-component interoperability
    window.openPeerPassDrawer = openDrawer;
    window.closePeerPassDrawer = closeDrawer;
  }

  function closeMobileDrawer() {
    const drawer = document.getElementById('navDrawer') || document.querySelector('.nav-drawer');
    const backdrop = document.getElementById('navDrawerBackdrop') || document.querySelector('.nav-drawer-backdrop');
    if (drawer) drawer.classList.remove('open');
    if (backdrop) backdrop.classList.remove('open');
    document.body.style.overflow = '';
  }

  // -------------------------------------------------------------
  // 4. GLOBAL ERROR BOUNDARY & LOGGING
  // -------------------------------------------------------------
  window.addEventListener('error', e => {
    console.error('PeerPass Uncaught Error:', e.error || e.message);
    if (Array.isArray(window.__errors)) {
      window.__errors.push(String(e.message || e.error));
    }
  });

  // -------------------------------------------------------------
  // 5. BOOTSTRAP INITIALIZATION
  // -------------------------------------------------------------
  function initApp() {
    setupSearchInteraction();
    setupCategoryFilters();
    setupMobileDrawer();
    handleUrlRoutes();
    window.addEventListener('popstate', handleUrlRoutes);
    window.addEventListener('hashchange', handleUrlRoutes);
    console.log('[PeerPass] MANIT Campus Hub ready.');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
  } else {
    initApp();
  }

})();
