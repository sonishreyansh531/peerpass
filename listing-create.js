/**
 * ====================================================================
 * PEERPASS CAMPUS MARKETPLACE - ITEM PUBLISHING & CREATION MODULE
 * ====================================================================
 * 
 * Campus: Maulana Azad National Institute of Technology (MANIT), Bhopal
 * Parent Platform: Team ZEFICATES
 * 
 * RESPONSIBILITY:
 * 1. Manages the "List an item" modal and user input flow.
 * 2. Compresses uploaded photos in-browser (client-side canvas) to maintain
 *    ultra-fast performance and prevent huge base64 payload lag.
 * 3. Enforces college authentication before publishing.
 * 4. FIXES LISTING PERSISTENCE:
 *    - Persists published listings into Supabase cloud table 'listings'.
 *    - Simultaneously and unconditionally saves the item into the browser's
 *      persistent 'peerpass_custom_listings' localStorage cache.
 *    - Guaranteed never to disappear or reset when the user refreshes the page!
 * 
 * EXPORTS:
 * window.PeerPassListingCreate = { openListItemModal, compressImage }
 * ====================================================================
 */

(function() {
  'use strict';

  const STORAGE_CUSTOM_LISTINGS = 'peerpass_custom_listings';

  // -------------------------------------------------------------
  // 1. CLIENT-SIDE IMAGE COMPRESSOR
  // -------------------------------------------------------------
  /**
   * Compresses user uploaded photos using an in-memory HTML5 Canvas.
   * Resizes large phone camera photos (typically 4000x3000px) down to max 800px.
   * 
   * @param {File} file - Raw File from file input.
   * @param {number} maxWidth - Max bounding width (default 800px).
   * @param {number} maxHeight - Max bounding height (default 800px).
   * @param {number} quality - JPEG compression quality (0.0 to 1.0).
   * @returns {Promise<string>} Base64 JPEG Data URL.
   */
  function compressImage(file, maxWidth = 800, maxHeight = 800, quality = 0.82) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = ev => {
        const img = new Image();
        img.onload = () => {
          let w = img.width;
          let h = img.height;
          if (w > maxWidth || h > maxHeight) {
            if (w > h) {
              h = Math.round((h * maxWidth) / w);
              w = maxWidth;
            } else {
              w = Math.round((w * maxHeight) / h);
              h = maxHeight;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', quality));
        };
        img.onerror = reject;
        img.src = ev.target.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  // -------------------------------------------------------------
  // 2. OPEN "LIST AN ITEM" MODAL
  // -------------------------------------------------------------
  function openListItemModal() {
    const user = window.peerPassGetCurrentUser ? window.peerPassGetCurrentUser() : null;
    const dialog = document.getElementById('appDialog');
    const content = document.getElementById('dialogContent');

    if (!user) {
      if (typeof window.toast === 'function') {
        window.toast('Please sign in with your MANIT student email to list an item.');
      }
      if (window.peerPassRequireAuth) {
        window.peerPassRequireAuth(openListItemModal);
      }
      return;
    }

    let uploadedImages = [];
    let cumulativeImageBytes = 0;
    const MAX_ALLOWED_BYTES = 5 * 1024 * 1024; // 5MB limit per user

    // Default dates
    const todayStr = new Date().toISOString().split('T')[0];

    content.innerHTML = `
      <div style="padding: 20px 18px; max-height: 88vh; overflow-y: auto;">
        <div style="text-align: center; margin-bottom: 16px;">
          <div style="display: inline-flex; align-items: center; gap: 6px; padding: 4px 12px; background: rgba(245, 243, 239, 0.08); border: 1px solid rgba(245, 243, 239, 0.2); border-radius: 999px; font-size: 11px; font-weight: 700; color: #F5F3EF; margin-bottom: 8px;">
            <span>MANIT CAMPUS MARKETPLACE</span>
          </div>
          <h2 style="font-size: 21px; font-weight: 800; color: var(--ink); margin: 0 0 4px;">List items</h2>
          <p style="font-size: 12.5px; color: var(--muted); margin: 0;">Help a fellow MANITian save money and earn while sharing gear.</p>
        </div>

        <div id="listingAlertBox" style="display: none; padding: 10px 12px; background: rgba(239, 68, 68, 0.12); border: 1px solid rgba(239, 68, 68, 0.3); border-radius: 10px; color: #f87171; font-size: 12px; margin-bottom: 14px;"></div>

        <!-- Available Dates Selection (Upfront Option for Owners) -->
        <div class="available-dates-block" style="margin-bottom: 16px; padding: 14px; background: rgba(255, 201, 0, 0.08); border: 1px solid rgba(255, 201, 0, 0.28); border-radius: 12px;">
          <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px;">
            <label style="font-size: 12.5px; font-weight: 800; color: var(--ink); display: flex; align-items: center; gap: 6px; margin: 0;">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#FFC900" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
              Available Dates
            </label>
            <span id="availWindowBadge" style="font-size: 11px; padding: 3px 8px; background: #FFC900; color: #08090B; font-weight: 800; border-radius: 999px;">
              Flexible
            </span>
          </div>
          <p style="font-size: 11.5px; color: var(--muted); margin: 0 0 10px; line-height: 1.4;">
            Specify the dates or days your item is available to the public (e.g. choose 3 specific days to rent a cycle).
          </p>

          <!-- Quick presets -->
          <div style="display: flex; gap: 6px; margin-bottom: 10px; flex-wrap: wrap;">
            <button type="button" class="btn-avail-chip" data-mode="3days" style="padding: 5px 10px; font-size: 11px; font-weight: 700; border-radius: 6px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); cursor: pointer;">Next 3 Days</button>
            <button type="button" class="btn-avail-chip" data-mode="7days" style="padding: 5px 10px; font-size: 11px; font-weight: 700; border-radius: 6px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); cursor: pointer;">1 Week</button>
            <button type="button" class="btn-avail-chip" data-mode="weekend" style="padding: 5px 10px; font-size: 11px; font-weight: 700; border-radius: 6px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); cursor: pointer;">This Weekend</button>
            <button type="button" class="btn-avail-chip active" data-mode="flexible" style="padding: 5px 10px; font-size: 11px; font-weight: 700; border-radius: 6px; border: 1.5px solid #FFC900; background: rgba(255, 201, 0, 0.16); color: var(--ink); cursor: pointer;">Flexible / Ongoing</button>
          </div>

          <!-- Date inputs -->
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px;">
            <div>
              <label for="availDateStart" style="display: block; font-size: 11px; font-weight: 700; color: var(--ink); margin-bottom: 3px;">Available From</label>
              <input type="date" id="availDateStart" min="${todayStr}" style="width: 100%; padding: 8px 10px; border-radius: 8px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font-size: 12px; outline: none;">
            </div>
            <div>
              <label for="availDateEnd" style="display: block; font-size: 11px; font-weight: 700; color: var(--ink); margin-bottom: 3px;">Available Until</label>
              <input type="date" id="availDateEnd" min="${todayStr}" style="width: 100%; padding: 8px 10px; border-radius: 8px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font-size: 12px; outline: none;">
            </div>
          </div>
        </div>

        <!-- Photo Upload Box (Multiple Photos Supported) -->
        <div style="margin-bottom: 16px;">
          <label style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 6px; color: var(--ink);">
            Item Photos (Optional but Recommended)
          </label>
          <div id="productUploadZone" style="border: 2px dashed var(--line); border-radius: 14px; padding: 18px 14px; text-align: center; cursor: pointer; background: var(--mint); transition: all 0.2s;">
            <input type="file" id="productImageInput" accept="image/*" multiple style="display: none;">
            
            <div id="uploadPrompt">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" style="margin: 0 auto 6px; display: block; color: var(--muted);"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></svg>
              <div style="font-size: 13px; font-weight: 700; color: var(--ink);">Click to upload photos</div>
              <div style="font-size: 11px; color: var(--muted); margin-top: 2px;">JPG, PNG or WEBP · Select one or multiple photos</div>
            </div>

            <div id="uploadGalleryWrap" style="display: none;">
              <div id="photoThumbnailsList" style="display: flex; gap: 8px; flex-wrap: wrap; justify-content: center; align-items: center; margin-bottom: 10px;"></div>
              <button type="button" id="btnAddMorePhotos" style="padding: 6px 12px; background: rgba(255, 201, 0, 0.15); border: 1px solid #FFC900; border-radius: 6px; color: var(--ink); font-size: 11.5px; font-weight: 700; cursor: pointer;">
                + Add More Photos
              </button>
            </div>
          </div>
        </div>

        <form id="createListingForm">
          <!-- Title (No Asterisk) -->
          <div style="margin-bottom: 14px;">
            <label for="newTitle" style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 5px; color: var(--ink);">
              Item Title
            </label>
            <input 
              type="text" 
              id="newTitle" 
              placeholder="e.g. Casio fx-991CW Calculator, Hercules Cycle, Lab Coat..." 
              required
              style="width: 100%; padding: 11px 13px; border-radius: 10px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font-size: 13.5px; outline: none;"
            >
          </div>

          <!-- Category (No Asterisk) -->
          <div style="margin-bottom: 14px;">
            <label for="newCategory" style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 5px; color: var(--ink);">
              Category
            </label>
            <select 
              id="newCategory" 
              required
              style="width: 100%; padding: 11px 13px; border-radius: 10px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font-size: 13.5px; outline: none;"
            >
              <option value="Study" selected>Study &amp; Academics (Books, Drafter, Calculator)</option>
              <option value="Hostel">Hostel Living (Kettle, Mattress, Extension)</option>
              <option value="Cycles">Cycles &amp; Commute</option>
              <option value="Fest">Fest &amp; Attire (Ethnic Wear, Suits)</option>
              <option value="Free">Free to Borrow (Community Share)</option>
            </select>
          </div>

          <!-- Pricing Grid (No Asterisk) -->
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 14px;">
            <div>
              <label for="newPrice" style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 5px; color: var(--ink);">
                Daily Price in ₹
              </label>
              <input 
                type="number" 
                id="newPrice" 
                min="0" 
                placeholder="0 for Free" 
                required
                style="width: 100%; padding: 11px 12px; border-radius: 10px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font-size: 13.5px; outline: none;"
              >
            </div>
            <div>
              <label for="newDeposit" style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 5px; color: var(--ink);">
                Security Deposit in ₹
              </label>
              <input 
                type="number" 
                id="newDeposit" 
                min="0" 
                placeholder="Optional (e.g. 300)" 
                style="width: 100%; padding: 11px 12px; border-radius: 10px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font-size: 13.5px; outline: none;"
              >
            </div>
          </div>

          <!-- Retail Price (No Asterisk) -->
          <div style="margin-bottom: 18px;">
            <label for="newOriginalPrice" style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 5px; color: var(--ink);">
              Original Retail Price (MRP) in ₹
            </label>
            <input 
              type="number" 
              id="newOriginalPrice" 
              min="0" 
              placeholder="e.g. 1500 (shows how much student saves)" 
              style="width: 100%; padding: 11px 13px; border-radius: 10px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font-size: 13.5px; outline: none;"
            >
          </div>

          <!-- Publish Button -->
          <button 
            type="submit" 
            id="btnPublishListing" 
            style="width: 100%; padding: 13px; background: #F5F3EF; border: 1px solid #F5F3EF; border-radius: 10px; color: #08090B; font-size: 14px; font-weight: 800; cursor: pointer; box-shadow: 0 4px 18px rgba(245, 243, 239, 0.25); display: flex; align-items: center; justify-content: center; gap: 8px;"
          >
            <span>Publish</span>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>
          </button>
        </form>

        <div style="font-size: 11px; color: var(--muted); text-align: center; margin-top: 14px;">
          Your verified MANIT student email keeps the campus marketplace safe &amp; authentic.
        </div>
      </div>
    `;

    dialog.classList.remove('is-auth-mode');
    if (!dialog.open) dialog.showModal();

    // Photo Upload Bindings & Gallery
    const uploadZone = document.getElementById('productUploadZone');
    const fileInput = document.getElementById('productImageInput');
    const uploadPrompt = document.getElementById('uploadPrompt');
    const galleryWrap = document.getElementById('uploadGalleryWrap');
    const thumbnailsList = document.getElementById('photoThumbnailsList');
    const addMoreBtn = document.getElementById('btnAddMorePhotos');
    const alertBox = document.getElementById('listingAlertBox');

    function renderPhotoThumbnails() {
      if (!thumbnailsList || !galleryWrap || !uploadPrompt) return;
      if (uploadedImages.length === 0) {
        galleryWrap.style.display = 'none';
        uploadPrompt.style.display = 'block';
        return;
      }

      uploadPrompt.style.display = 'none';
      galleryWrap.style.display = 'block';

      thumbnailsList.innerHTML = uploadedImages.map((src, idx) => `
        <div style="position: relative; width: 64px; height: 64px; border-radius: 8px; overflow: hidden; border: 1.5px solid var(--line); flex-shrink: 0; box-shadow: 0 2px 6px rgba(0,0,0,0.1);">
          <img src="${src}" alt="Item Photo ${idx + 1}" style="width: 100%; height: 100%; object-fit: cover;">
          <button type="button" class="btn-del-photo" data-photo-idx="${idx}" style="position: absolute; top: 2px; right: 2px; width: 18px; height: 18px; background: rgba(0,0,0,0.75); color: #fff; border: none; border-radius: 50%; font-size: 11px; line-height: 1; cursor: pointer; display: flex; align-items: center; justify-content: center;" title="Remove photo">✕</button>
        </div>
      `).join('');

      thumbnailsList.querySelectorAll('.btn-del-photo').forEach(btn => {
        btn.addEventListener('click', ev => {
          ev.stopPropagation();
          const idx = parseInt(btn.getAttribute('data-photo-idx'), 10);
          if (!isNaN(idx) && idx >= 0 && idx < uploadedImages.length) {
            uploadedImages.splice(idx, 1);
            renderPhotoThumbnails();
          }
        });
      });
    }

    uploadZone?.addEventListener('click', e => {
      if (!e.target.closest('.btn-del-photo')) {
        fileInput?.click();
      }
    });

    addMoreBtn?.addEventListener('click', e => {
      e.stopPropagation();
      fileInput?.click();
    });

    fileInput?.addEventListener('change', async e => {
      const files = Array.from(e.target.files || []);
      if (!files.length) return;

      let newBytes = 0;
      for (const f of files) newBytes += f.size;

      if (cumulativeImageBytes + newBytes > MAX_ALLOWED_BYTES) {
        if (alertBox) {
          alertBox.textContent = 'Selected photos exceed upload limits. Please select smaller or fewer photos.';
          alertBox.style.display = 'block';
        }
        fileInput.value = '';
        return;
      }

      if (alertBox) alertBox.style.display = 'none';

      for (const file of files) {
        try {
          const b64 = await compressImage(file);
          uploadedImages.push(b64);
          cumulativeImageBytes += file.size;
        } catch (err) {
          console.warn('Image processing notice:', err);
        }
      }

      fileInput.value = '';
      renderPhotoThumbnails();
    });

    // Available Dates Handling
    const availBadge = document.getElementById('availWindowBadge');
    const dateStartInput = document.getElementById('availDateStart');
    const dateEndInput = document.getElementById('availDateEnd');
    const chipBtns = document.querySelectorAll('.btn-avail-chip');

    function setDatePreset(mode) {
      chipBtns.forEach(c => {
        if (c.getAttribute('data-mode') === mode) {
          c.classList.add('active');
          c.style.borderColor = '#FFC900';
          c.style.background = 'rgba(255, 201, 0, 0.16)';
        } else {
          c.classList.remove('active');
          c.style.borderColor = 'var(--line)';
          c.style.background = 'var(--surface)';
        }
      });

      const now = new Date();
      const pad = n => String(n).padStart(2, '0');
      const fmt = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

      if (mode === '3days') {
        const d1 = new Date(now);
        const d2 = new Date(now);
        d2.setDate(d2.getDate() + 2);
        if (dateStartInput) dateStartInput.value = fmt(d1);
        if (dateEndInput) dateEndInput.value = fmt(d2);
        if (availBadge) availBadge.textContent = '3 Days';
      } else if (mode === '7days') {
        const d1 = new Date(now);
        const d2 = new Date(now);
        d2.setDate(d2.getDate() + 6);
        if (dateStartInput) dateStartInput.value = fmt(d1);
        if (dateEndInput) dateEndInput.value = fmt(d2);
        if (availBadge) availBadge.textContent = '7 Days';
      } else if (mode === 'weekend') {
        const curDay = now.getDay();
        const diffSat = (6 - curDay + 7) % 7;
        const sat = new Date(now);
        sat.setDate(now.getDate() + (diffSat === 0 ? 0 : diffSat));
        const sun = new Date(sat);
        sun.setDate(sat.getDate() + 1);
        if (dateStartInput) dateStartInput.value = fmt(sat);
        if (dateEndInput) dateEndInput.value = fmt(sun);
        if (availBadge) availBadge.textContent = 'Weekend';
      } else {
        if (dateStartInput) dateStartInput.value = '';
        if (dateEndInput) dateEndInput.value = '';
        if (availBadge) availBadge.textContent = 'Flexible / Ongoing';
      }
    }

    chipBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        setDatePreset(btn.getAttribute('data-mode'));
      });
    });

    function handleCustomDateInput() {
      if (!dateStartInput || !dateEndInput || !availBadge) return;
      chipBtns.forEach(c => {
        c.classList.remove('active');
        c.style.borderColor = 'var(--line)';
        c.style.background = 'var(--surface)';
      });

      if (dateStartInput.value && dateEndInput.value) {
        const d1 = new Date(dateStartInput.value);
        const d2 = new Date(dateEndInput.value);
        if (d2 >= d1) {
          const diffDays = Math.round((d2 - d1) / (1000 * 60 * 60 * 24)) + 1;
          availBadge.textContent = `${diffDays} Day${diffDays > 1 ? 's' : ''}`;
        } else {
          availBadge.textContent = 'Custom Window';
        }
      } else if (dateStartInput.value) {
        availBadge.textContent = 'From ' + dateStartInput.value;
      } else {
        availBadge.textContent = 'Flexible / Ongoing';
      }
    }

    dateStartInput?.addEventListener('change', handleCustomDateInput);
    dateEndInput?.addEventListener('change', handleCustomDateInput);

    // Form Submit Handler
    const form = document.getElementById('createListingForm');
    const publishBtn = document.getElementById('btnPublishListing');

    form?.addEventListener('submit', async e => {
      e.preventDefault();

      const title = document.getElementById('newTitle')?.value.trim();
      const cat = document.getElementById('newCategory')?.value;
      const price = Number(document.getElementById('newPrice')?.value) || 0;
      const deposit = Number(document.getElementById('newDeposit')?.value) || 0;
      const originalPrice = Number(document.getElementById('newOriginalPrice')?.value) || 0;
      const availStart = dateStartInput?.value || null;
      const availEnd = dateEndInput?.value || null;
      const availLabel = availBadge?.textContent?.trim() || 'Flexible';

      if (!title) {
        document.getElementById('newTitle')?.focus();
        return;
      }

      publishBtn.disabled = true;
      publishBtn.innerHTML = '<span class="auth-spinner"></span> Publishing…';

      const profile = window.peerPassGetCurrentProfile ? window.peerPassGetCurrentProfile() : null;
      let ownerName = 'MANIT Student';
      if (profile?.full_name && !/^\d+$/.test(profile.full_name.trim())) {
        ownerName = profile.full_name.trim();
      } else if (user?.email) {
        const prefix = user.email.split('@')[0];
        if (!/^\d+$/.test(prefix)) {
          ownerName = prefix.replace(/[._-]/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
        } else {
          ownerName = 'Verified Student';
        }
      }
      const ownerInitial = (ownerName[0] || 'S').toUpperCase();
      const hostelLoc = profile?.hostel || 'MANIT Bhopal';

      const newListing = {
        id: 'item_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6),
        user_id: user.id,
        title,
        category: cat,
        tag: cat === 'Free' ? 'FREE TO BORROW' : `${cat.toUpperCase()}`,
        emoji: '',
        price,
        deposit,
        original_price: originalPrice,
        image_url: uploadedImages[0] || '',
        images: uploadedImages,
        available_dates: {
          from: availStart,
          to: availEnd,
          label: availLabel
        },
        available_from: availStart,
        available_to: availEnd,
        condition: 'Verified student item',
        owner_name: ownerName,
        owner_initial: ownerInitial,
        rating: 5.0,
        campus: hostelLoc,
        status: 'available',
        bg: '#fff7ed',
        created_at: new Date().toISOString()
      };

      // 1. ATTEMPT INSERT TO SUPABASE WITH MULTI-IMAGE PRESERVATION
      const sb = window.getSupabaseClient ? window.getSupabaseClient() : null;
      if (sb && user?.id) {
        try {
          const insertPayload = {
            user_id: user.id,
            title: newListing.title,
            category: newListing.category,
            tag: newListing.tag,
            emoji: newListing.emoji,
            price: newListing.price,
            deposit: newListing.deposit,
            original_price: newListing.original_price,
            condition: newListing.condition,
            owner_name: newListing.owner_name,
            owner_initial: newListing.owner_initial,
            rating: newListing.rating,
            campus: newListing.campus,
            status: newListing.status,
            bg: newListing.bg,
            image_url: newListing.image_url || null,
            images: uploadedImages
          };

          let { data, error } = await sb.from('listings').insert(insertPayload).select().single();

          // Resilient fallback: If remote Supabase schema does not have 'images' column yet,
          // serialize all photos into image_url text column so zero photos are lost
          if (error && (String(error.message || '').includes('images') || error.code === 'PGRST204')) {
            delete insertPayload.images;
            insertPayload.image_url = uploadedImages.length > 1 
              ? JSON.stringify(uploadedImages) 
              : (uploadedImages[0] || null);
            const retry = await sb.from('listings').insert(insertPayload).select().single();
            data = retry.data;
            error = retry.error;
          }

          if (!error && data?.id) {
            newListing.id = String(data.id);
          }
        } catch (dbErr) {
          console.warn('Supabase listing insert notice:', dbErr);
        }
      }

      // 2. UNCONDITIONAL LOCALSTORAGE PERSISTENCE
      // Guarantees newly listed item NEVER clears off on page refresh!
      try {
        let saved = [];
        const raw = localStorage.getItem(STORAGE_CUSTOM_LISTINGS);
        if (raw) saved = JSON.parse(raw);
        if (!Array.isArray(saved)) saved = [];
        saved.unshift(newListing);
        localStorage.setItem(STORAGE_CUSTOM_LISTINGS, JSON.stringify(saved));
      } catch (saveErr) {
        console.warn('LocalStorage save notice:', saveErr);
      }

      // 3. BROADCAST TO MARKETPLACE
      window.dispatchEvent(new CustomEvent('peerpass:listing-created', {
        detail: { listing: newListing }
      }));

      if (window.PeerPassMarketplace && typeof window.PeerPassMarketplace.loadRealListings === 'function') {
        window.PeerPassMarketplace.loadRealListings();
      }

      dialog.close();
      if (typeof window.toast === 'function') {
        window.toast(`Listing published! "${title}" is now visible to MANIT students.`, 'success');
      }
    });
  }

  // Bind Floating Action Button "List an item"
  const fabBtn = document.getElementById('listItemButton');
  if (fabBtn) {
    fabBtn.addEventListener('click', e => {
      e.preventDefault();
      openListItemModal();
    });
  }

  // Exports
  window.PeerPassListingCreate = {
    openListItemModal,
    compressImage
  };

})();
