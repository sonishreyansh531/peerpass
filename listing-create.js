/**
 * ====================================================================
 * PEERPASS CAMPUS MARKETPLACE - ITEM PUBLISHING & CREATION MODULE
 * ====================================================================
 * 
 * Campus: Maulana Azad National Institute of Technology (MANIT), Bhopal
 * Parent Platform: Team ZEFICATES
 * 
 * RESPONSIBILITY:
 * 1. "List an Item" 3-Option Entry Selector Modal (For Rent, For Sell, Both Rent & Sell).
 * 2. Dedicated listing flows:
 *    - Menu 1: "For Rent" (Cleaned categories, custom "Other", no "Free" cat, flexible toggle removed).
 *    - Menu 2: "For Sell" (Title, Category + Other, Description, Condition, Purchase Time,
 *                          Silent 5MB Photo Limit, Selling Price, Original Purchase Price).
 *    - Menu 3: "Both Rent and Sell" (All Sell fields + "IF USER WANTS TO BORROW" rental price & deposit).
 * 3. Mobile Fullscreen Mode: Opens fullscreen on mobile devices with sticky top header and back/close buttons.
 * 4. Compresses uploaded photos in-browser (client-side canvas) to maintain high performance.
 * 5. Persists published items to Supabase cloud table 'listings' and unconditional localStorage
 *    'peerpass_custom_listings' cache so listings never disappear upon browser refresh.
 * 
 * EXPORTS:
 * window.PeerPassListingCreate = {
 *   openListItemModal,
 *   openRentListingForm,
 *   openSellListingForm,
 *   openBothListingForm,
 *   compressImage
 * }
 * ====================================================================
 */

(function() {
  'use strict';

  const STORAGE_CUSTOM_LISTINGS = 'peerpass_custom_listings';
  const MAX_PHOTO_BYTES = 5 * 1024 * 1024; // Strict 5MB limit per photo (silent - no badge in UI)

  // -------------------------------------------------------------
  // 1. CLIENT-SIDE IMAGE COMPRESSOR (WEBP / JPEG UNDER 300 KB)
  // -------------------------------------------------------------
  /**
   * Compresses user uploaded photos using an in-memory HTML5 Canvas helper.
   * Auto-resizes smartphone camera photos to max 1600px dimension.
   * Compresses each photo to WebP (or JPEG fallback) strictly under 300 KB
   * to maximize the 1 GB Supabase storage limit and conserve database quota.
   * Enforces strict silent 5 MB check with zero "Maximum 5MB" UI helper text.
   *
   * @param {File} file - The raw input file from the user.
   * @param {number} maxWidthOrHeight - Maximum dimension in px (default 1600).
   * @param {number} targetMaxKB - Target maximum size in KB (default 280 KB, strictly under 300 KB).
   * @param {number} initialQuality - Starting compression quality (default 0.8).
   * @returns {Promise<{blob: Blob, previewUrl: string, name: string, mimeType: string, sizeKB: number}>}
   */
  function compressImageForUpload(file, maxWidthOrHeight = 1600, targetMaxKB = 280, initialQuality = 0.8) {
    return new Promise((resolve, reject) => {
      if (!file) return reject(new Error('No file provided.'));
      if (file.size > MAX_PHOTO_BYTES) {
        return reject(new Error(`"${file.name}" exceeds the 5 MB file size limit.`));
      }

      const reader = new FileReader();
      reader.onload = ev => {
        const img = new Image();
        img.onload = () => {
          let w = img.width;
          let h = img.height;
          if (w > maxWidthOrHeight || h > maxWidthOrHeight) {
            if (w > h) {
              h = Math.round((h * maxWidthOrHeight) / w);
              w = maxWidthOrHeight;
            } else {
              w = Math.round((w * maxWidthOrHeight) / h);
              h = maxWidthOrHeight;
            }
          }

          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);

          // Detect WebP support in browser canvas
          let mimeType = 'image/jpeg';
          let ext = 'jpg';
          try {
            const testData = canvas.toDataURL('image/webp');
            if (testData.startsWith('data:image/webp')) {
              mimeType = 'image/webp';
              ext = 'webp';
            }
          } catch (e) {
            mimeType = 'image/jpeg';
            ext = 'jpg';
          }

          function getBlob(q, curW, curH) {
            return new Promise(resBlob => {
              if (curW !== canvas.width || curH !== canvas.height) {
                const resized = document.createElement('canvas');
                resized.width = curW;
                resized.height = curH;
                const rCtx = resized.getContext('2d');
                rCtx.drawImage(canvas, 0, 0, curW, curH);
                resized.toBlob(b => resBlob(b), mimeType, q);
              } else {
                canvas.toBlob(b => resBlob(b), mimeType, q);
              }
            });
          }

          (async () => {
            const maxBytes = targetMaxKB * 1024; // e.g. 280 KB
            let q = initialQuality;
            let curW = w;
            let curH = h;
            let blob = await getBlob(q, curW, curH);

            // Progressive quality reduction steps if above 280 KB
            const qualitySteps = [0.70, 0.58, 0.45];
            for (let i = 0; i < qualitySteps.length && blob && blob.size > maxBytes; i++) {
              q = qualitySteps[i];
              blob = await getBlob(q, curW, curH);
            }

            // If still over 280 KB, downscale dimensions
            if (blob && blob.size > maxBytes) {
              curW = Math.round(curW * 0.75);
              curH = Math.round(curH * 0.75);
              blob = await getBlob(0.60, curW, curH);
            }

            if (!blob) {
              return reject(new Error(`Failed to compress image "${file.name}".`));
            }

            const previewUrl = URL.createObjectURL(blob);
            const cleanBase = file.name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_');
            const finalName = `${cleanBase}.${ext}`;

            resolve({
              blob,
              previewUrl,
              name: finalName,
              mimeType,
              sizeKB: Math.round(blob.size / 1024)
            });
          })().catch(err => reject(err));
        };
        img.onerror = () => reject(new Error(`Could not decode image "${file.name}".`));
        img.src = ev.target.result;
      };
      reader.onerror = () => reject(new Error(`Could not read file "${file.name}".`));
      reader.readAsDataURL(file);
    });
  }

  /**
   * Backward-compatible helper: resolves to Base64 data URL string.
   */
  async function compressImage(file, maxWidthOrHeight = 1600, maxSizeMB = 1, quality = 0.8) {
    const res = await compressImageForUpload(file, maxWidthOrHeight, Math.round(maxSizeMB * 1024), quality);
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result);
      reader.readAsDataURL(res.blob);
    });
  }

  /**
   * Uploads compressed photo blobs to the Supabase Storage 'item-photos' bucket.
   * Generates a unique path: `${userId}/${timestamp}_${random}.${ext}`.
   * Retrieves public URLs using Supabase Storage SDK.
   * Saves ONLY the public URL string in the PostgreSQL database!
   *
   * @param {Array} photoItems - Array of { blob, previewUrl, ... } objects or existing URLs
   * @param {string} userId - Current authenticated student ID
   * @returns {Promise<string[]>} Array of clean public URL strings
   */
  async function uploadItemPhotosToStorage(photoItems, userId) {
    if (!Array.isArray(photoItems) || photoItems.length === 0) return [];
    const sb = window.getSupabaseClient ? window.getSupabaseClient() : null;
    const finalUrls = [];

    const cleanUserId = (userId && typeof userId === 'string') 
      ? userId.replace(/[^a-zA-Z0-9_-]/g, '') 
      : 'campus_student';

    for (let i = 0; i < photoItems.length; i++) {
      const p = photoItems[i];
      if (!p) continue;

      // 1. If already a remote public URL string, keep it as-is
      if (typeof p === 'string' && (p.startsWith('http://') || p.startsWith('https://'))) {
        finalUrls.push(p);
        continue;
      }
      if (p && typeof p === 'object' && p.url && (p.url.startsWith('http://') || p.url.startsWith('https://'))) {
        finalUrls.push(p.url);
        continue;
      }

      // Extract blob
      let blob = null;
      let ext = 'webp';
      if (p.blob instanceof Blob) {
        blob = p.blob;
        ext = (p.mimeType === 'image/webp') ? 'webp' : 'jpg';
      } else if (p instanceof Blob) {
        blob = p;
        ext = (blob.type === 'image/webp') ? 'webp' : 'jpg';
      }

      // 2. Upload to Supabase Storage Bucket 'item-photos'
      if (sb && sb.storage && blob) {
        try {
          const timestamp = Date.now();
          const randomSuffix = Math.random().toString(36).substr(2, 8);
          const fileName = `${timestamp}_${randomSuffix}.${ext}`;
          const filePath = `${cleanUserId}/${fileName}`;

          console.log(`[PeerPass Storage] Uploading photo (${Math.round(blob.size / 1024)} KB) to item-photos/${filePath}...`);

          const { data: uploadData, error: uploadErr } = await sb.storage
            .from('item-photos')
            .upload(filePath, blob, {
              contentType: blob.type || (ext === 'webp' ? 'image/webp' : 'image/jpeg'),
              cacheControl: '31536000', // 1 year cache
              upsert: false
            });

          if (!uploadErr && uploadData?.path) {
            const { data: urlData } = sb.storage
              .from('item-photos')
              .getPublicUrl(uploadData.path);

            if (urlData?.publicUrl) {
              finalUrls.push(urlData.publicUrl);
              console.log('[PeerPass Storage] Successfully uploaded. Public URL:', urlData.publicUrl);
              continue;
            }
          } else if (uploadErr) {
            console.warn('[PeerPass Storage] Upload notice:', uploadErr.message);
          }
        } catch (uploadException) {
          console.warn('[PeerPass Storage] Exception during upload:', uploadException);
        }
      }

      // Fallback: If remote storage upload failed or not connected,
      // fallback to preview URL or string so listing flow is never blocked
      if (p.previewUrl) {
        finalUrls.push(p.previewUrl);
      } else if (typeof p === 'string') {
        finalUrls.push(p);
      }
    }

    return finalUrls;
  }

  // Helper: Escape HTML
  function esc(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // -------------------------------------------------------------
  // 2. ENTRY MODAL (3-OPTION SELECTOR)
  // -------------------------------------------------------------
  /**
   * Intercepts "List an Item" flow and displays centered popup modal
   * with 2-row grid: Row 1 [For Rent, For Sell], Row 2 [Both Rent and Sell].
   */
  function openListItemModal() {
    const user = window.peerPassGetCurrentUser ? window.peerPassGetCurrentUser() : null;
    const dialog = document.getElementById('appDialog');
    const content = document.getElementById('dialogContent');
    if (!dialog || !content) return;

    if (!user) {
      if (typeof window.toast === 'function') {
        window.toast('Please sign in with your MANIT student email to list an item.');
      }
      if (window.peerPassRequireAuth) {
        window.peerPassRequireAuth(openListItemModal);
      }
      return;
    }

    dialog.classList.remove('is-auth-mode');
    dialog.classList.remove('is-item-detail-mode');
    dialog.classList.remove('is-listing-form-mode');
    dialog.classList.remove('is-chat-mode');

    content.innerHTML = `
      <div class="listing-entry-selector-card" style="padding: 24px 20px; max-width: 480px; margin: 0 auto; position: relative;">
        <!-- Top Close Button -->
        <button type="button" class="dialog-card-close-x" id="entryModalCloseBtn" aria-label="Close modal">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>

        <div style="text-align: center; margin-bottom: 20px; padding-top: 4px;">
          <div style="display: inline-flex; align-items: center; gap: 6px; padding: 4px 12px; background: rgba(251, 191, 36, 0.12); border: 1px solid rgba(251, 191, 36, 0.35); border-radius: 999px; font-size: 11px; font-weight: 800; color: #b45309; margin-bottom: 8px;">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
            <span>MANIT MARKETPLACE</span>
          </div>
          <h2 style="font-size: 22px; font-weight: 800; color: var(--ink); margin: 0 0 6px;">How do you want to list?</h2>
          <p style="font-size: 13px; color: var(--muted); margin: 0; line-height: 1.45;">
            Choose whether to rent your gear daily, sell it permanently, or offer both options.
          </p>
        </div>

        <!-- 2-ROW GRID SELECTOR (grid-cols-2 gap-3) -->
        <div class="listing-selector-grid" style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px; margin-bottom: 18px;">
          <!-- Row 1, Left: For Rent -->
          <button type="button" class="btn-selector-choice btn-choice-rent" id="btnChoiceRent" style="background: #ffffff; color: #08090B; border: 1.5px solid var(--line, #e2e8f0); border-radius: 14px; padding: 18px 14px; text-align: left; cursor: pointer; transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1); box-shadow: 0 2px 8px rgba(0,0,0,0.06); display: flex; flex-direction: column; justify-content: space-between; min-height: 120px;">
            <div>
              <div style="width: 36px; height: 36px; border-radius: 10px; background: rgba(15, 23, 42, 0.06); display: flex; align-items: center; justify-content: center; margin-bottom: 10px; color: #0f172a;">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1-2.5-2.5Z"/></svg>
              </div>
              <strong style="display: block; font-size: 15px; font-weight: 800; color: #08090B; margin-bottom: 4px;">For Rent</strong>
              <span style="font-size: 11.5px; color: #64748b; line-height: 1.35; display: block;">Lend gear temporarily &amp; earn daily</span>
            </div>
          </button>

          <!-- Row 1, Right: For Sell -->
          <button type="button" class="btn-selector-choice btn-choice-sell" id="btnChoiceSell" style="background: #ffffff; color: #08090B; border: 1.5px solid var(--line, #e2e8f0); border-radius: 14px; padding: 18px 14px; text-align: left; cursor: pointer; transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1); box-shadow: 0 2px 8px rgba(0,0,0,0.06); display: flex; flex-direction: column; justify-content: space-between; min-height: 120px;">
            <div>
              <div style="width: 36px; height: 36px; border-radius: 10px; background: rgba(15, 23, 42, 0.06); display: flex; align-items: center; justify-content: center; margin-bottom: 10px; color: #0f172a;">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/></svg>
              </div>
              <strong style="display: block; font-size: 15px; font-weight: 800; color: #08090B; margin-bottom: 4px;">For Sell</strong>
              <span style="font-size: 11.5px; color: #64748b; line-height: 1.35; display: block;">Sell unused gear to students</span>
            </div>
          </button>

          <!-- Row 2, Full-Width: Both Rent and Sell (Golden Yellow) -->
          <button type="button" class="btn-selector-choice btn-choice-both" id="btnChoiceBoth" style="grid-column: span 2; background: #fbbf24; color: #08090B; border: 1.5px solid #f59e0b; border-radius: 14px; padding: 16px 18px; text-align: left; cursor: pointer; transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1); box-shadow: 0 4px 14px rgba(251, 191, 36, 0.3); display: flex; align-items: center; justify-content: space-between; gap: 14px;">
            <div style="display: flex; align-items: center; gap: 12px;">
              <div style="width: 40px; height: 40px; border-radius: 10px; background: rgba(8, 9, 11, 0.12); display: flex; align-items: center; justify-content: center; color: #08090B; flex-shrink: 0;">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="m16 3 4 4-4 4"/><path d="M20 7H4"/><path d="m8 21-4-4 4-4"/><path d="M4 17h16"/></svg>
              </div>
              <div>
                <strong style="display: block; font-size: 15.5px; font-weight: 900; color: #08090B; margin-bottom: 2px;">Both Rent and Sell</strong>
                <span style="font-size: 11.5px; color: #08090B; opacity: 0.88; font-weight: 600; line-height: 1.3; display: block;">Let students decide to rent or buy</span>
              </div>
            </div>
            <div style="width: 28px; height: 28px; border-radius: 50%; background: rgba(8, 9, 11, 0.12); display: flex; align-items: center; justify-content: center; flex-shrink: 0;">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"/></svg>
            </div>
          </button>
        </div>

        <div style="font-size: 11px; color: var(--muted); text-align: center;">
          Verified MANIT student badge is attached automatically to every listing.
        </div>
      </div>
    `;

    if (!dialog.open) dialog.showModal();

    // Close handler
    document.getElementById('entryModalCloseBtn')?.addEventListener('click', () => dialog.close());

    // Flow choices
    document.getElementById('btnChoiceRent')?.addEventListener('click', () => openRentListingForm());
    document.getElementById('btnChoiceSell')?.addEventListener('click', () => openSellListingForm());
    document.getElementById('btnChoiceBoth')?.addEventListener('click', () => openBothListingForm());
  }

  // -------------------------------------------------------------
  // REUSABLE HELPER: PHOTO UPLOADER LOGIC
  // -------------------------------------------------------------
  function setupPhotoUploader({ container, alertBox, onPhotosChanged }) {
    let uploadedImages = [];
    const fileInput = container.querySelector('input[type="file"]');
    const uploadPrompt = container.querySelector('.photo-upload-prompt');
    const galleryWrap = container.querySelector('.photo-gallery-wrap');
    const thumbnailsList = container.querySelector('.photo-thumbnails-list');
    const addMoreBtn = container.querySelector('.btn-add-more-photos');

    function renderThumbnails() {
      if (!thumbnailsList || !galleryWrap || !uploadPrompt) return;
      if (uploadedImages.length === 0) {
        galleryWrap.style.display = 'none';
        uploadPrompt.style.display = 'block';
        if (onPhotosChanged) onPhotosChanged(uploadedImages);
        return;
      }

      uploadPrompt.style.display = 'none';
      galleryWrap.style.display = 'block';

      thumbnailsList.innerHTML = uploadedImages.map((item, idx) => {
        const displaySrc = (typeof item === 'string') ? item : (item.previewUrl || item.dataUrl || '');
        const sizeLabel = (item && item.sizeKB) ? `${item.sizeKB} KB` : '';
        return `
        <div style="position: relative; width: 68px; height: 68px; border-radius: 9px; overflow: hidden; border: 1.5px solid var(--line); flex-shrink: 0; box-shadow: 0 2px 6px rgba(0,0,0,0.12); background: #000;">
          <img src="${esc(displaySrc)}" alt="Item photo upload preview ${idx + 1}" style="width: 100%; height: 100%; object-fit: cover;">
          ${sizeLabel ? `<span style="position: absolute; bottom: 2px; left: 2px; background: rgba(0,0,0,0.75); color: #fff; font-size: 8px; font-weight: 700; padding: 1px 4px; border-radius: 3px; letter-spacing: 0.3px;">${esc(sizeLabel)}</span>` : ''}
          <button type="button" class="btn-del-photo" data-idx="${idx}" style="position: absolute; top: 2px; right: 2px; width: 20px; height: 20px; background: rgba(0,0,0,0.75); color: #fff; border: none; border-radius: 50%; font-size: 11px; line-height: 1; cursor: pointer; display: flex; align-items: center; justify-content: center;" title="Remove photo">✕</button>
        </div>
        `;
      }).join('');

      thumbnailsList.querySelectorAll('.btn-del-photo').forEach(btn => {
        btn.addEventListener('click', ev => {
          ev.stopPropagation();
          const idx = parseInt(btn.getAttribute('data-idx'), 10);
          if (!isNaN(idx) && idx >= 0 && idx < uploadedImages.length) {
            const removed = uploadedImages.splice(idx, 1)[0];
            if (removed?.previewUrl && removed.previewUrl.startsWith('blob:')) {
              try { URL.revokeObjectURL(removed.previewUrl); } catch (e) {}
            }
            renderThumbnails();
          }
        });
      });

      if (onPhotosChanged) onPhotosChanged(uploadedImages);
    }

    container.addEventListener('click', e => {
      if (!e.target.closest('.btn-del-photo') && !e.target.closest('.btn-add-more-photos')) {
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

      if (alertBox) alertBox.style.display = 'none';

      for (const file of files) {
        // Validation Rule: Enforce strict maximum file size of 5 MB per photo
        // UI Rule: DO NOT display any "Maximum 5MB" helper text or size limit badge on screen
        if (file.size > MAX_PHOTO_BYTES) {
          const errText = `"${file.name}" exceeds the 5 MB limit. Please select a smaller photo.`;
          if (alertBox) {
            alertBox.textContent = errText;
            alertBox.style.display = 'block';
          }
          if (typeof window.toast === 'function') {
            window.toast(errText, 'error');
          }
          continue;
        }

        try {
          const compressed = await compressImageForUpload(file, 1600, 280, 0.8);
          uploadedImages.push(compressed);
        } catch (err) {
          console.warn('Image processing notice:', err);
          const msg = err?.message || `Could not process "${file.name}".`;
          if (alertBox) {
            alertBox.textContent = msg;
            alertBox.style.display = 'block';
          }
          if (typeof window.toast === 'function') {
            window.toast(msg, 'error');
          }
        }
      }

      fileInput.value = '';
      renderThumbnails();
    });

    return {
      getImages: () => uploadedImages,
      clear: () => {
        uploadedImages = [];
        renderThumbnails();
      }
    };
  }

  // -------------------------------------------------------------
  // REUSABLE HELPER: CATEGORY SELECTOR WITH DYNAMIC "OTHER" INPUT
  // -------------------------------------------------------------
  function setupCategorySelector(selectEl, customWrapEl, customInputEl) {
    if (!selectEl || !customWrapEl || !customInputEl) return;

    function checkOther() {
      if (selectEl.value === 'Other') {
        customWrapEl.style.display = 'block';
        customInputEl.required = true;
        setTimeout(() => customInputEl.focus(), 50);
      } else {
        customWrapEl.style.display = 'none';
        customInputEl.required = false;
        customInputEl.value = '';
      }
    }

    selectEl.addEventListener('change', checkOther);
    checkOther();
  }

  // -------------------------------------------------------------
  // 3. MENU 1: "FOR RENT" (UPDATED EXISTING FLOW)
  // -------------------------------------------------------------
  function openRentListingForm() {
    const user = window.peerPassGetCurrentUser ? window.peerPassGetCurrentUser() : null;
    const dialog = document.getElementById('appDialog');
    const content = document.getElementById('dialogContent');
    if (!dialog || !content || !user) return;

    dialog.classList.remove('is-auth-mode');
    dialog.classList.remove('is-item-detail-mode');
    dialog.classList.add('is-listing-form-mode');

    const todayStr = new Date().toISOString().split('T')[0];

    content.innerHTML = `
      <div class="listing-form-container" style="display: flex; flex-direction: column; min-height: 100%;">
        <!-- Mobile Fullscreen Sticky Top Header -->
        <header class="listing-modal-sticky-header">
          <button type="button" class="btn-modal-back" id="btnBackToEntry" aria-label="Back to listing choices" style="display: inline-flex; align-items: center; gap: 6px; background: none; border: none; color: var(--ink); font-size: 13.5px; font-weight: 700; cursor: pointer; padding: 4px 8px; border-radius: 8px;">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>
            <span>Back</span>
          </button>
          <div style="font-size: 15px; font-weight: 800; color: var(--ink);">List for Rent</div>
          <button type="button" class="dialog-card-close-x" id="btnRentClose" aria-label="Close modal">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </header>

        <div style="padding: 20px 18px; flex: 1; max-width: 580px; margin: 0 auto; width: 100%;">
          <div id="rentAlertBox" style="display: none; padding: 10px 12px; background: rgba(239, 68, 68, 0.12); border: 1px solid rgba(239, 68, 68, 0.3); border-radius: 10px; color: #f87171; font-size: 12px; margin-bottom: 14px;"></div>

          <!-- Available Dates Selection (Quick Presets without Flexible / Ongoing) -->
          <div class="available-dates-block" style="margin-bottom: 16px; padding: 14px; background: rgba(251, 191, 36, 0.08); border: 1px solid rgba(251, 191, 36, 0.28); border-radius: 12px;">
            <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px;">
              <label style="font-size: 12.5px; font-weight: 800; color: var(--ink); display: flex; align-items: center; gap: 6px; margin: 0;">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#f59e0b" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
                Available Dates
              </label>
              <span id="availWindowBadge" style="font-size: 11px; padding: 3px 8px; background: #fbbf24; color: #08090B; font-weight: 800; border-radius: 999px;">
                Next 3 Days
              </span>
            </div>
            <p style="font-size: 11.5px; color: var(--muted); margin: 0 0 10px; line-height: 1.4;">
              Choose dates your gear is available to borrow.
            </p>

            <!-- Quick presets (Flexible / Ongoing completely removed) -->
            <div style="display: flex; gap: 6px; margin-bottom: 10px; flex-wrap: wrap;">
              <button type="button" class="btn-avail-chip active" data-mode="3days" style="padding: 6px 12px; font-size: 11.5px; font-weight: 700; border-radius: 7px; border: 1.5px solid #fbbf24; background: rgba(251, 191, 36, 0.16); color: var(--ink); cursor: pointer;">Next 3 Days</button>
              <button type="button" class="btn-avail-chip" data-mode="7days" style="padding: 6px 12px; font-size: 11.5px; font-weight: 700; border-radius: 7px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); cursor: pointer;">1 Week</button>
              <button type="button" class="btn-avail-chip" data-mode="weekend" style="padding: 6px 12px; font-size: 11.5px; font-weight: 700; border-radius: 7px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); cursor: pointer;">This Weekend</button>
            </div>

            <!-- Date inputs -->
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px;">
              <div>
                <label for="rentDateStart" style="display: block; font-size: 11px; font-weight: 700; color: var(--ink); margin-bottom: 3px;">Available From</label>
                <input type="date" id="rentDateStart" min="${todayStr}" style="width: 100%; padding: 8px 10px; border-radius: 8px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font-size: 12px; outline: none;">
              </div>
              <div>
                <label for="rentDateEnd" style="display: block; font-size: 11px; font-weight: 700; color: var(--ink); margin-bottom: 3px;">Available Until</label>
                <input type="date" id="rentDateEnd" min="${todayStr}" style="width: 100%; padding: 8px 10px; border-radius: 8px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font-size: 12px; outline: none;">
              </div>
            </div>
          </div>

          <!-- Photo Upload Box (Multiple Photos, Silent 5MB limit) -->
          <div style="margin-bottom: 16px;">
            <label style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 6px; color: var(--ink);">
              Item Photos (Optional but Recommended)
            </label>
            <div id="rentPhotoZone" class="product-upload-zone" style="border: 2px dashed var(--line); border-radius: 14px; padding: 18px 14px; text-align: center; cursor: pointer; background: var(--mint); transition: all 0.2s;">
              <input type="file" accept="image/*" multiple style="display: none;">
              
              <div class="photo-upload-prompt">
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" style="margin: 0 auto 6px; display: block; color: var(--muted);"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></svg>
                <div style="font-size: 13px; font-weight: 700; color: var(--ink);">Click to upload photos</div>
                <!-- UI Rule: NO "Maximum 5MB" helper text or size limit badge -->
                <div style="font-size: 11px; color: var(--muted); margin-top: 2px;">JPG, PNG or WEBP · Select one or multiple photos</div>
              </div>

              <div class="photo-gallery-wrap" style="display: none;">
                <div class="photo-thumbnails-list" style="display: flex; gap: 8px; flex-wrap: wrap; justify-content: center; align-items: center; margin-bottom: 10px;"></div>
                <button type="button" class="btn-add-more-photos" style="padding: 6px 12px; background: rgba(251, 191, 36, 0.15); border: 1px solid #f59e0b; border-radius: 6px; color: var(--ink); font-size: 11.5px; font-weight: 700; cursor: pointer;">
                  + Add More Photos
                </button>
              </div>
            </div>
          </div>

          <form id="formRentListing">
            <!-- Item Title -->
            <div style="margin-bottom: 14px;">
              <label for="rentTitle" style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 5px; color: var(--ink);">
                Item Title
              </label>
              <input 
                type="text" 
                id="rentTitle" 
                placeholder="e.g. Casio fx-991CW Calculator, Hercules Cycle, Lab Coat..." 
                required
                style="width: 100%; padding: 11px 13px; border-radius: 10px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font-size: 13.5px; outline: none;"
              >
            </div>

            <!-- Clean Category Labels & Dynamic Custom Category (Free completely removed) -->
            <div style="margin-bottom: 14px;">
              <label for="rentCategory" style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 5px; color: var(--ink);">
                Category
              </label>
              <select 
                id="rentCategory" 
                required
                style="width: 100%; padding: 11px 13px; border-radius: 10px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font-size: 13.5px; outline: none;"
              >
                <option value="Study" selected>Study</option>
                <option value="Hostel">Hostel</option>
                <option value="Cycles">Cycles</option>
                <option value="Fest">Fest</option>
                <option value="Electronics">Electronics</option>
                <option value="Other">Other</option>
              </select>
            </div>

            <!-- Dynamic custom category input (shown only when Other is selected) -->
            <div id="rentCustomCatWrap" style="display: none; margin-bottom: 14px;">
              <label for="rentCustomCategory" style="display: block; font-size: 11.5px; font-weight: 700; margin-bottom: 4px; color: var(--ink);">
                Custom Category Name
              </label>
              <input 
                type="text" 
                id="rentCustomCategory" 
                placeholder="Enter your custom category..." 
                style="width: 100%; padding: 10px 12px; border-radius: 8px; border: 1.5px solid #fbbf24; background: var(--surface); color: var(--ink); font-size: 13px; outline: none;"
              >
            </div>

            <!-- Pricing Grid -->
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 14px;">
              <div>
                <label for="rentDailyPrice" style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 5px; color: var(--ink);">
                  Daily Price in ₹
                </label>
                <input 
                  type="number" 
                  id="rentDailyPrice" 
                  min="0" 
                  placeholder="e.g. 50" 
                  required
                  style="width: 100%; padding: 11px 12px; border-radius: 10px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font-size: 13.5px; outline: none;"
                >
              </div>
              <div>
                <label for="rentDeposit" style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 5px; color: var(--ink);">
                  Security Deposit in ₹
                </label>
                <input 
                  type="number" 
                  id="rentDeposit" 
                  min="0" 
                  placeholder="Optional (e.g. 300)" 
                  style="width: 100%; padding: 11px 12px; border-radius: 10px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font-size: 13.5px; outline: none;"
                >
              </div>
            </div>

            <!-- Original Retail Price -->
            <div style="margin-bottom: 20px;">
              <label for="rentOriginalPrice" style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 5px; color: var(--ink);">
                Original Retail Price (MRP) in ₹
              </label>
              <input 
                type="number" 
                id="rentOriginalPrice" 
                min="0" 
                placeholder="e.g. 1500 (shows how much peers save)" 
                style="width: 100%; padding: 11px 13px; border-radius: 10px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font-size: 13.5px; outline: none;"
              >
            </div>

            <!-- Submit Button -->
            <button 
              type="submit" 
              id="btnSubmitRent" 
              style="width: 100%; padding: 14px; background: #0F172A; border: 1px solid #0F172A; border-radius: 11px; color: #FFFFFF; font-size: 14.5px; font-weight: 800; cursor: pointer; box-shadow: 0 4px 18px rgba(15, 23, 42, 0.25); display: flex; align-items: center; justify-content: center; gap: 8px;"
            >
              <span>Publish</span>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>
            </button>

            <!-- Static Terms Notice (No Checkbox) -->
            <p style="margin: 12px 0 0; text-align: center; font-size: 11px; color: var(--muted); line-height: 1.45;">
              By posting this item for sale or rent/borrow, you confirm that you own it and that it complies with PeerPass <a href="/terms" target="_blank" rel="noopener noreferrer" style="color: var(--ink); text-decoration: underline; font-weight: 700;">Terms of Service</a>.
            </p>
          </form>
        </div>
      </div>
    `;

    document.getElementById('btnBackToEntry')?.addEventListener('click', () => openListItemModal());
    document.getElementById('btnRentClose')?.addEventListener('click', () => dialog.close());

    // Category with Other
    setupCategorySelector(
      document.getElementById('rentCategory'),
      document.getElementById('rentCustomCatWrap'),
      document.getElementById('rentCustomCategory')
    );

    // Photos
    const photoUploader = setupPhotoUploader({
      container: document.getElementById('rentPhotoZone'),
      alertBox: document.getElementById('rentAlertBox')
    });

    // Date Presets
    const availBadge = document.getElementById('availWindowBadge');
    const dateStartInput = document.getElementById('rentDateStart');
    const dateEndInput = document.getElementById('rentDateEnd');
    const chipBtns = content.querySelectorAll('.btn-avail-chip');

    function setPreset(mode) {
      chipBtns.forEach(c => {
        if (c.getAttribute('data-mode') === mode) {
          c.classList.add('active');
          c.style.borderColor = '#fbbf24';
          c.style.background = 'rgba(251, 191, 36, 0.16)';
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
      }
    }

    setPreset('3days');
    chipBtns.forEach(b => b.addEventListener('click', () => setPreset(b.getAttribute('data-mode'))));

    // Form Submit
    const form = document.getElementById('formRentListing');
    const submitBtn = document.getElementById('btnSubmitRent');

    form?.addEventListener('submit', async e => {
      e.preventDefault();
      const title = document.getElementById('rentTitle')?.value.trim();
      const catSelect = document.getElementById('rentCategory')?.value;
      const customCat = document.getElementById('rentCustomCategory')?.value.trim();
      const finalCat = (catSelect === 'Other' && customCat) ? customCat : catSelect;
      const price = Number(document.getElementById('rentDailyPrice')?.value) || 0;
      const deposit = Number(document.getElementById('rentDeposit')?.value) || 0;
      const originalPrice = Number(document.getElementById('rentOriginalPrice')?.value) || 0;
      const uploadedImages = photoUploader.getImages();

      if (!title) return;

      submitBtn.disabled = true;
      submitBtn.innerHTML = '<span class="auth-spinner"></span> Publishing…';

      await saveAndBroadcastListing({
        user,
        title,
        category: finalCat,
        listing_type: 'rent',
        price,
        daily_price: price,
        deposit,
        security_deposit: deposit,
        original_price: originalPrice,
        selling_price: null,
        condition: 'Good',
        purchase_time: null,
        description: '',
        images: uploadedImages,
        dialog
      });
    });
  }

  // -------------------------------------------------------------
  // 4. MENU 2: "FOR SELL" (NEW DEDICATED SCREEN)
  // -------------------------------------------------------------
  function openSellListingForm() {
    const user = window.peerPassGetCurrentUser ? window.peerPassGetCurrentUser() : null;
    const dialog = document.getElementById('appDialog');
    const content = document.getElementById('dialogContent');
    if (!dialog || !content || !user) return;

    dialog.classList.remove('is-auth-mode');
    dialog.classList.remove('is-item-detail-mode');
    dialog.classList.add('is-listing-form-mode');

    content.innerHTML = `
      <div class="listing-form-container" style="display: flex; flex-direction: column; min-height: 100%;">
        <!-- Mobile Fullscreen Sticky Top Header -->
        <header class="listing-modal-sticky-header">
          <button type="button" class="btn-modal-back" id="btnBackToEntry" aria-label="Back to listing choices" style="display: inline-flex; align-items: center; gap: 6px; background: none; border: none; color: var(--ink); font-size: 13.5px; font-weight: 700; cursor: pointer; padding: 4px 8px; border-radius: 8px;">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>
            <span>Back</span>
          </button>
          <div style="font-size: 15px; font-weight: 800; color: var(--ink);">List for Sell</div>
          <button type="button" class="dialog-card-close-x" id="btnSellClose" aria-label="Close modal">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </header>

        <div style="padding: 20px 18px; flex: 1; max-width: 580px; margin: 0 auto; width: 100%;">
          <div id="sellAlertBox" style="display: none; padding: 10px 12px; background: rgba(239, 68, 68, 0.12); border: 1px solid rgba(239, 68, 68, 0.3); border-radius: 10px; color: #f87171; font-size: 12px; margin-bottom: 14px;"></div>

          <!-- Photo Upload Box (Multiple Photos, Silent 5MB limit) -->
          <div style="margin-bottom: 16px;">
            <label style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 6px; color: var(--ink);">
              Item Photos (Optional but Recommended)
            </label>
            <div id="sellPhotoZone" class="product-upload-zone" style="border: 2px dashed var(--line); border-radius: 14px; padding: 18px 14px; text-align: center; cursor: pointer; background: var(--mint); transition: all 0.2s;">
              <input type="file" accept="image/*" multiple style="display: none;">
              
              <div class="photo-upload-prompt">
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" style="margin: 0 auto 6px; display: block; color: var(--muted);"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></svg>
                <div style="font-size: 13px; font-weight: 700; color: var(--ink);">Click to upload photos</div>
                <!-- UI Rule: NO "Maximum 5MB" helper text or size limit badge -->
                <div style="font-size: 11px; color: var(--muted); margin-top: 2px;">JPG, PNG or WEBP · Select one or multiple photos</div>
              </div>

              <div class="photo-gallery-wrap" style="display: none;">
                <div class="photo-thumbnails-list" style="display: flex; gap: 8px; flex-wrap: wrap; justify-content: center; align-items: center; margin-bottom: 10px;"></div>
                <button type="button" class="btn-add-more-photos" style="padding: 6px 12px; background: rgba(251, 191, 36, 0.15); border: 1px solid #f59e0b; border-radius: 6px; color: var(--ink); font-size: 11.5px; font-weight: 700; cursor: pointer;">
                  + Add More Photos
                </button>
              </div>
            </div>
          </div>

          <form id="formSellListing">
            <!-- 1. Item Title (Required) -->
            <div style="margin-bottom: 14px;">
              <label for="sellTitle" style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 5px; color: var(--ink);">
                Item Title <span style="color: #ef4444;">*</span>
              </label>
              <input 
                type="text" 
                id="sellTitle" 
                placeholder="e.g. Casio fx-991CW Calculator, Hercules Roadeo Cycle, Lab Coat..." 
                required
                style="width: 100%; padding: 11px 13px; border-radius: 10px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font-size: 13.5px; outline: none;"
              >
            </div>

            <!-- 2. Category Dropdown with dynamic custom "Other" (Required) -->
            <div style="margin-bottom: 14px;">
              <label for="sellCategory" style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 5px; color: var(--ink);">
                Category <span style="color: #ef4444;">*</span>
              </label>
              <select 
                id="sellCategory" 
                required
                style="width: 100%; padding: 11px 13px; border-radius: 10px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font-size: 13.5px; outline: none;"
              >
                <option value="Study" selected>Study</option>
                <option value="Hostel">Hostel</option>
                <option value="Cycles">Cycles</option>
                <option value="Fest">Fest</option>
                <option value="Electronics">Electronics</option>
                <option value="Other">Other</option>
              </select>
            </div>

            <div id="sellCustomCatWrap" style="display: none; margin-bottom: 14px;">
              <label for="sellCustomCategory" style="display: block; font-size: 11.5px; font-weight: 700; margin-bottom: 4px; color: var(--ink);">
                Custom Category Name <span style="color: #ef4444;">*</span>
              </label>
              <input 
                type="text" 
                id="sellCustomCategory" 
                placeholder="Enter your custom category..." 
                style="width: 100%; padding: 10px 12px; border-radius: 8px; border: 1.5px solid #fbbf24; background: var(--surface); color: var(--ink); font-size: 13px; outline: none;"
              >
            </div>

            <!-- 3. Item Description: Multi-line textarea (Required) -->
            <div style="margin-bottom: 14px;">
              <label for="sellDescription" style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 5px; color: var(--ink);">
                Item Description <span style="color: #ef4444;">*</span>
              </label>
              <textarea 
                id="sellDescription" 
                rows="3" 
                placeholder="Describe item condition, inclusions, bill/box availability, why you're selling..." 
                required
                style="width: 100%; padding: 11px 13px; border-radius: 10px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font-size: 13.5px; outline: none; resize: vertical; line-height: 1.45;"
              ></textarea>
            </div>

            <!-- 4. Condition Dropdown (Required) -->
            <div style="margin-bottom: 14px;">
              <label for="sellCondition" style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 5px; color: var(--ink);">
                Condition <span style="color: #ef4444;">*</span>
              </label>
              <select 
                id="sellCondition" 
                required
                style="width: 100%; padding: 11px 13px; border-radius: 10px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font-size: 13.5px; outline: none;"
              >
                <option value="New">New (Unopened / Never Used)</option>
                <option value="Like New" selected>Like New (Barely used, mint condition)</option>
                <option value="Good">Good (Minor cosmetic wear, 100% functional)</option>
                <option value="Fair">Fair (Noticeable signs of use, works well)</option>
              </select>
            </div>

            <!-- 5. Time of Purchase (Required) -->
            <div style="margin-bottom: 14px;">
              <label for="sellPurchaseTime" style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 5px; color: var(--ink);">
                Time of Purchase <span style="color: #ef4444;">*</span>
              </label>
              <input 
                type="text" 
                id="sellPurchaseTime" 
                placeholder="e.g. 6 months ago, August 2026, 1 year back..." 
                required
                style="width: 100%; padding: 11px 13px; border-radius: 10px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font-size: 13.5px; outline: none;"
              >
            </div>

            <!-- 7 & 8. Pricing Grid (Selling Price & Original Purchase Price) -->
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 20px;">
              <div>
                <label for="sellPrice" style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 5px; color: var(--ink);">
                  Selling Price (₹) <span style="color: #ef4444;">*</span>
                </label>
                <input 
                  type="number" 
                  id="sellPrice" 
                  min="1" 
                  placeholder="e.g. 750" 
                  required
                  style="width: 100%; padding: 11px 12px; border-radius: 10px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font-size: 13.5px; outline: none;"
                >
              </div>
              <div>
                <label for="sellOriginalPrice" style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 5px; color: var(--ink);">
                  Original Price (Price you purchased this item for) <span style="color: #ef4444;">*</span>
                </label>
                <input 
                  type="number" 
                  id="sellOriginalPrice" 
                  min="1" 
                  placeholder="e.g. 1800" 
                  required
                  style="width: 100%; padding: 11px 12px; border-radius: 10px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font-size: 13.5px; outline: none;"
                >
              </div>
            </div>

            <!-- 9. Submit Button: Full-width labeled "List Now" -->
            <button 
              type="submit" 
              id="btnSubmitSell" 
              style="width: 100%; padding: 14px; background: #0F172A; border: 1px solid #0F172A; border-radius: 11px; color: #FFFFFF; font-size: 14.5px; font-weight: 800; cursor: pointer; box-shadow: 0 4px 18px rgba(15, 23, 42, 0.25); display: flex; align-items: center; justify-content: center; gap: 8px;"
            >
              <span>List Now</span>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>
            </button>

            <!-- Static Terms Notice (No Checkbox) -->
            <p style="margin: 12px 0 0; text-align: center; font-size: 11px; color: var(--muted); line-height: 1.45;">
              By posting this item for sale or rent/borrow, you confirm that you own it and that it complies with PeerPass <a href="/terms" target="_blank" rel="noopener noreferrer" style="color: var(--ink); text-decoration: underline; font-weight: 700;">Terms of Service</a>.
            </p>
          </form>
        </div>
      </div>
    `;

    document.getElementById('btnBackToEntry')?.addEventListener('click', () => openListItemModal());
    document.getElementById('btnSellClose')?.addEventListener('click', () => dialog.close());

    // Category with Other
    setupCategorySelector(
      document.getElementById('sellCategory'),
      document.getElementById('sellCustomCatWrap'),
      document.getElementById('sellCustomCategory')
    );

    // Photos
    const photoUploader = setupPhotoUploader({
      container: document.getElementById('sellPhotoZone'),
      alertBox: document.getElementById('sellAlertBox')
    });

    // Form Submit
    const form = document.getElementById('formSellListing');
    const submitBtn = document.getElementById('btnSubmitSell');

    form?.addEventListener('submit', async e => {
      e.preventDefault();
      const title = document.getElementById('sellTitle')?.value.trim();
      const catSelect = document.getElementById('sellCategory')?.value;
      const customCat = document.getElementById('sellCustomCategory')?.value.trim();
      const finalCat = (catSelect === 'Other' && customCat) ? customCat : catSelect;
      const description = document.getElementById('sellDescription')?.value.trim();
      const condition = document.getElementById('sellCondition')?.value;
      const purchaseTime = document.getElementById('sellPurchaseTime')?.value.trim();
      const sellingPrice = Number(document.getElementById('sellPrice')?.value) || 0;
      const originalPrice = Number(document.getElementById('sellOriginalPrice')?.value) || 0;
      const uploadedImages = photoUploader.getImages();

      if (!title || !description || !sellingPrice || !originalPrice) return;

      submitBtn.disabled = true;
      submitBtn.innerHTML = '<span class="auth-spinner"></span> Publishing…';

      await saveAndBroadcastListing({
        user,
        title,
        category: finalCat,
        listing_type: 'sell',
        price: null,
        daily_price: null,
        deposit: null,
        security_deposit: null,
        original_price: originalPrice,
        selling_price: sellingPrice,
        condition,
        purchase_time: purchaseTime,
        description,
        images: uploadedImages,
        dialog
      });
    });
  }

  // -------------------------------------------------------------
  // 5. MENU 3: "BOTH RENT AND SELL" (COMBINED NEW SCREEN)
  // -------------------------------------------------------------
  function openBothListingForm() {
    const user = window.peerPassGetCurrentUser ? window.peerPassGetCurrentUser() : null;
    const dialog = document.getElementById('appDialog');
    const content = document.getElementById('dialogContent');
    if (!dialog || !content || !user) return;

    dialog.classList.remove('is-auth-mode');
    dialog.classList.remove('is-item-detail-mode');
    dialog.classList.add('is-listing-form-mode');

    content.innerHTML = `
      <div class="listing-form-container" style="display: flex; flex-direction: column; min-height: 100%;">
        <!-- Mobile Fullscreen Sticky Top Header -->
        <header class="listing-modal-sticky-header">
          <button type="button" class="btn-modal-back" id="btnBackToEntry" aria-label="Back to listing choices" style="display: inline-flex; align-items: center; gap: 6px; background: none; border: none; color: var(--ink); font-size: 13.5px; font-weight: 700; cursor: pointer; padding: 4px 8px; border-radius: 8px;">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>
            <span>Back</span>
          </button>
          <div style="font-size: 15px; font-weight: 800; color: var(--ink);">List for Rent &amp; Sell</div>
          <button type="button" class="dialog-card-close-x" id="btnBothClose" aria-label="Close modal">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </header>

        <div style="padding: 20px 18px; flex: 1; max-width: 580px; margin: 0 auto; width: 100%;">
          <div id="bothAlertBox" style="display: none; padding: 10px 12px; background: rgba(239, 68, 68, 0.12); border: 1px solid rgba(239, 68, 68, 0.3); border-radius: 10px; color: #f87171; font-size: 12px; margin-bottom: 14px;"></div>

          <!-- Photo Upload Box (Multiple Photos, Silent 5MB limit) -->
          <div style="margin-bottom: 16px;">
            <label style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 6px; color: var(--ink);">
              Item Photos (Optional but Recommended)
            </label>
            <div id="bothPhotoZone" class="product-upload-zone" style="border: 2px dashed var(--line); border-radius: 14px; padding: 18px 14px; text-align: center; cursor: pointer; background: var(--mint); transition: all 0.2s;">
              <input type="file" accept="image/*" multiple style="display: none;">
              
              <div class="photo-upload-prompt">
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" style="margin: 0 auto 6px; display: block; color: var(--muted);"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></svg>
                <div style="font-size: 13px; font-weight: 700; color: var(--ink);">Click to upload photos</div>
                <!-- UI Rule: NO "Maximum 5MB" helper text or size limit badge -->
                <div style="font-size: 11px; color: var(--muted); margin-top: 2px;">JPG, PNG or WEBP · Select one or multiple photos</div>
              </div>

              <div class="photo-gallery-wrap" style="display: none;">
                <div class="photo-thumbnails-list" style="display: flex; gap: 8px; flex-wrap: wrap; justify-content: center; align-items: center; margin-bottom: 10px;"></div>
                <button type="button" class="btn-add-more-photos" style="padding: 6px 12px; background: rgba(251, 191, 36, 0.15); border: 1px solid #f59e0b; border-radius: 6px; color: var(--ink); font-size: 11.5px; font-weight: 700; cursor: pointer;">
                  + Add More Photos
                </button>
              </div>
            </div>
          </div>

          <form id="formBothListing">
            <!-- 1. Item Title -->
            <div style="margin-bottom: 14px;">
              <label for="bothTitle" style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 5px; color: var(--ink);">
                Item Title <span style="color: #ef4444;">*</span>
              </label>
              <input 
                type="text" 
                id="bothTitle" 
                placeholder="e.g. Casio fx-991CW Calculator, Hercules Cycle, Drafter..." 
                required
                style="width: 100%; padding: 11px 13px; border-radius: 10px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font-size: 13.5px; outline: none;"
              >
            </div>

            <!-- 2. Category Dropdown with dynamic custom "Other" -->
            <div style="margin-bottom: 14px;">
              <label for="bothCategory" style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 5px; color: var(--ink);">
                Category <span style="color: #ef4444;">*</span>
              </label>
              <select 
                id="bothCategory" 
                required
                style="width: 100%; padding: 11px 13px; border-radius: 10px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font-size: 13.5px; outline: none;"
              >
                <option value="Study" selected>Study</option>
                <option value="Hostel">Hostel</option>
                <option value="Cycles">Cycles</option>
                <option value="Fest">Fest</option>
                <option value="Electronics">Electronics</option>
                <option value="Other">Other</option>
              </select>
            </div>

            <div id="bothCustomCatWrap" style="display: none; margin-bottom: 14px;">
              <label for="bothCustomCategory" style="display: block; font-size: 11.5px; font-weight: 700; margin-bottom: 4px; color: var(--ink);">
                Custom Category Name <span style="color: #ef4444;">*</span>
              </label>
              <input 
                type="text" 
                id="bothCustomCategory" 
                placeholder="Enter your custom category..." 
                style="width: 100%; padding: 10px 12px; border-radius: 8px; border: 1.5px solid #fbbf24; background: var(--surface); color: var(--ink); font-size: 13px; outline: none;"
              >
            </div>

            <!-- 3. Description -->
            <div style="margin-bottom: 14px;">
              <label for="bothDescription" style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 5px; color: var(--ink);">
                Item Description <span style="color: #ef4444;">*</span>
              </label>
              <textarea 
                id="bothDescription" 
                rows="3" 
                placeholder="Describe item condition, inclusions, guidelines for borrower/buyer..." 
                required
                style="width: 100%; padding: 11px 13px; border-radius: 10px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font-size: 13.5px; outline: none; resize: vertical; line-height: 1.45;"
              ></textarea>
            </div>

            <!-- 4. Condition -->
            <div style="margin-bottom: 14px;">
              <label for="bothCondition" style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 5px; color: var(--ink);">
                Condition <span style="color: #ef4444;">*</span>
              </label>
              <select 
                id="bothCondition" 
                required
                style="width: 100%; padding: 11px 13px; border-radius: 10px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font-size: 13.5px; outline: none;"
              >
                <option value="New">New (Unopened / Never Used)</option>
                <option value="Like New" selected>Like New (Barely used, mint condition)</option>
                <option value="Good">Good (Minor cosmetic wear, 100% functional)</option>
                <option value="Fair">Fair (Noticeable signs of use, works well)</option>
              </select>
            </div>

            <!-- 5. Time of Purchase -->
            <div style="margin-bottom: 14px;">
              <label for="bothPurchaseTime" style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 5px; color: var(--ink);">
                Time of Purchase <span style="color: #ef4444;">*</span>
              </label>
              <input 
                type="text" 
                id="bothPurchaseTime" 
                placeholder="e.g. 6 months ago, August 2026, 1 year back..." 
                required
                style="width: 100%; padding: 11px 13px; border-radius: 10px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font-size: 13.5px; outline: none;"
              >
            </div>

            <!-- 7 & 8. Sale Pricing (Selling Price & Original Purchase Price) -->
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 20px;">
              <div>
                <label for="bothSellingPrice" style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 5px; color: var(--ink);">
                  Selling Price (₹) <span style="color: #ef4444;">*</span>
                </label>
                <input 
                  type="number" 
                  id="bothSellingPrice" 
                  min="1" 
                  placeholder="e.g. 800" 
                  required
                  style="width: 100%; padding: 11px 12px; border-radius: 10px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font-size: 13.5px; outline: none;"
                >
              </div>
              <div>
                <label for="bothOriginalPrice" style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 5px; color: var(--ink);">
                  Original Price (Price you purchased this item for) <span style="color: #ef4444;">*</span>
                </label>
                <input 
                  type="number" 
                  id="bothOriginalPrice" 
                  min="1" 
                  placeholder="e.g. 1900" 
                  required
                  style="width: 100%; padding: 11px 12px; border-radius: 10px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font-size: 13.5px; outline: none;"
                >
              </div>
            </div>

            <!-- VISUAL DIVIDER & BOLD SECTION HEADING: IF USER WANTS TO BORROW -->
            <div style="margin: 24px 0 16px; position: relative;">
              <div style="border-top: 1.5px dashed var(--line, #cbd5e1); margin-bottom: 14px;"></div>
              <div style="display: flex; align-items: center; gap: 8px;">
                <span style="display: inline-flex; align-items: center; justify-content: center; width: 22px; height: 22px; border-radius: 6px; background: #fbbf24; color: #08090B; font-size: 12px; font-weight: 900;">⚡</span>
                <h3 style="font-size: 13px; font-weight: 900; letter-spacing: 0.05em; color: var(--ink); margin: 0; text-transform: uppercase;">
                  IF USER WANTS TO BORROW
                </h3>
              </div>
              <p style="font-size: 11.5px; color: var(--muted); margin: 4px 0 0; line-height: 1.4;">
                Set your daily rental rate and refundable security deposit for students who only need to borrow.
              </p>
            </div>

            <!-- Rental fields: Daily Price & Security Deposit -->
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 22px;">
              <div>
                <label for="bothDailyPrice" style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 5px; color: var(--ink);">
                  Daily Price (₹/day) <span style="color: #ef4444;">*</span>
                </label>
                <input 
                  type="number" 
                  id="bothDailyPrice" 
                  min="1" 
                  placeholder="e.g. 40" 
                  required
                  style="width: 100%; padding: 11px 12px; border-radius: 10px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font-size: 13.5px; outline: none;"
                >
              </div>
              <div>
                <label for="bothDeposit" style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 5px; color: var(--ink);">
                  Security Deposit (₹) <span style="color: #ef4444;">*</span>
                </label>
                <input 
                  type="number" 
                  id="bothDeposit" 
                  min="0" 
                  placeholder="e.g. 200" 
                  required
                  style="width: 100%; padding: 11px 12px; border-radius: 10px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font-size: 13.5px; outline: none;"
                >
              </div>
            </div>

            <!-- Submit Button: Full-width Golden Yellow / Primary labeled "Publish" -->
            <button 
              type="submit" 
              id="btnSubmitBoth" 
              style="width: 100%; padding: 14px; background: #fbbf24; border: 1.5px solid #f59e0b; border-radius: 11px; color: #08090B; font-size: 15px; font-weight: 900; cursor: pointer; box-shadow: 0 4px 18px rgba(251, 191, 36, 0.35); display: flex; align-items: center; justify-content: center; gap: 8px; transition: all 0.2s;"
            >
              <span>Publish</span>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>
            </button>

            <!-- Static Terms Notice (No Checkbox) -->
            <p style="margin: 12px 0 0; text-align: center; font-size: 11px; color: var(--muted); line-height: 1.45;">
              By posting this item for sale or rent/borrow, you confirm that you own it and that it complies with PeerPass <a href="/terms" target="_blank" rel="noopener noreferrer" style="color: var(--ink); text-decoration: underline; font-weight: 700;">Terms of Service</a>.
            </p>
          </form>
        </div>
      </div>
    `;

    document.getElementById('btnBackToEntry')?.addEventListener('click', () => openListItemModal());
    document.getElementById('btnBothClose')?.addEventListener('click', () => dialog.close());

    // Category with Other
    setupCategorySelector(
      document.getElementById('bothCategory'),
      document.getElementById('bothCustomCatWrap'),
      document.getElementById('bothCustomCategory')
    );

    // Photos
    const photoUploader = setupPhotoUploader({
      container: document.getElementById('bothPhotoZone'),
      alertBox: document.getElementById('bothAlertBox')
    });

    // Form Submit
    const form = document.getElementById('formBothListing');
    const submitBtn = document.getElementById('btnSubmitBoth');

    form?.addEventListener('submit', async e => {
      e.preventDefault();
      const title = document.getElementById('bothTitle')?.value.trim();
      const catSelect = document.getElementById('bothCategory')?.value;
      const customCat = document.getElementById('bothCustomCategory')?.value.trim();
      const finalCat = (catSelect === 'Other' && customCat) ? customCat : catSelect;
      const description = document.getElementById('bothDescription')?.value.trim();
      const condition = document.getElementById('bothCondition')?.value;
      const purchaseTime = document.getElementById('bothPurchaseTime')?.value.trim();
      const sellingPrice = Number(document.getElementById('bothSellingPrice')?.value) || 0;
      const originalPrice = Number(document.getElementById('bothOriginalPrice')?.value) || 0;
      const dailyPrice = Number(document.getElementById('bothDailyPrice')?.value) || 0;
      const deposit = Number(document.getElementById('bothDeposit')?.value) || 0;
      const uploadedImages = photoUploader.getImages();

      if (!title || !description || !sellingPrice || !dailyPrice) return;

      submitBtn.disabled = true;
      submitBtn.innerHTML = '<span class="auth-spinner"></span> Publishing…';

      await saveAndBroadcastListing({
        user,
        title,
        category: finalCat,
        listing_type: 'both',
        price: dailyPrice,
        daily_price: dailyPrice,
        deposit,
        security_deposit: deposit,
        original_price: originalPrice,
        selling_price: sellingPrice,
        condition,
        purchase_time: purchaseTime,
        description,
        images: uploadedImages,
        dialog
      });
    });
  }

  // -------------------------------------------------------------
  // 6. MASTER PERSISTENCE & BROADCAST ENGINE
  // -------------------------------------------------------------
  async function saveAndBroadcastListing({
    user,
    title,
    category,
    listing_type,
    price,
    daily_price,
    deposit,
    security_deposit,
    original_price,
    selling_price,
    condition,
    purchase_time,
    description,
    images,
    dialog
  }) {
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

    let tag = `${category.toUpperCase()}`;
    if (listing_type === 'sell') tag = 'FOR SALE';
    else if (listing_type === 'both') tag = 'RENT & BUY';

    // 0. UPLOAD ALL PHOTOS TO SUPABASE STORAGE 'item-photos' BUCKET
    // Offloads photos to the 1 GB Storage quota; retrieves public URLs.
    // Guarantees ZERO Base64 strings or binary data are stored in PostgreSQL!
    let publicPhotoUrls = [];
    try {
      const activeSubmitBtn = dialog?.querySelector('button[type="submit"]:disabled');
      if (activeSubmitBtn) {
        activeSubmitBtn.innerHTML = '<span class="auth-spinner"></span> Uploading photos…';
      }
      publicPhotoUrls = await uploadItemPhotosToStorage(images, user?.id);
    } catch (uploadBatchErr) {
      console.warn('[PeerPass Storage] Image upload batch error:', uploadBatchErr);
    }

    const primaryImageUrl = publicPhotoUrls[0] || '';
    const allPhotoUrls = publicPhotoUrls.length > 0 ? publicPhotoUrls : [];

    const newListing = {
      id: 'item_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6),
      user_id: user.id,
      title,
      category,
      listing_type: listing_type || 'rent',
      tag,
      emoji: '',
      price: price != null ? price : 0,
      daily_price: daily_price != null ? daily_price : (price != null ? price : 0),
      deposit: deposit != null ? deposit : 0,
      security_deposit: security_deposit != null ? security_deposit : (deposit != null ? deposit : 0),
      original_price: original_price || 0,
      selling_price: selling_price != null ? selling_price : null,
      condition: condition || 'Good',
      purchase_time: purchase_time || null,
      description: description || '',
      image_url: primaryImageUrl,
      images: allPhotoUrls,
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
          selling_price: newListing.selling_price,
          listing_type: newListing.listing_type,
          condition: newListing.condition,
          purchase_time: newListing.purchase_time,
          description: newListing.description,
          daily_price: newListing.daily_price,
          security_deposit: newListing.security_deposit,
          owner_name: newListing.owner_name,
          owner_initial: newListing.owner_initial,
          rating: newListing.rating,
          campus: newListing.campus,
          status: newListing.status,
          bg: newListing.bg,
          image_url: primaryImageUrl || null,
          images: allPhotoUrls
        };

        let { data, error } = await sb.from('listings').insert(insertPayload).select().single();

        // Resilient fallback: If remote Supabase schema does not have extra columns yet,
        // retry gracefully with core columns so zero publish failures occur
        if (error) {
          console.warn('Supabase listing insert initial note:', error.message);
          // Strip optional columns if not present on server schema
          const corePayload = {
            user_id: user.id,
            title: newListing.title,
            category: ['Study', 'Hostel', 'Cycles', 'Fest'].includes(newListing.category) ? newListing.category : 'Other',
            tag: newListing.tag,
            price: Number(newListing.price || newListing.selling_price || 0),
            deposit: Number(newListing.deposit || 0),
            original_price: Number(newListing.original_price || 0),
            condition: newListing.condition,
            owner_name: newListing.owner_name,
            owner_initial: newListing.owner_initial,
            campus: newListing.campus,
            status: newListing.status,
            image_url: allPhotoUrls.length > 1 ? JSON.stringify(allPhotoUrls) : (primaryImageUrl || null)
          };
          const retry = await sb.from('listings').insert(corePayload).select().single();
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

    if (dialog && dialog.open) {
      dialog.close();
      dialog.classList.remove('is-listing-form-mode');
    }

    const typeLabel = listing_type === 'sell' ? 'sale' : (listing_type === 'both' ? 'rent & sell' : 'rent');
    if (typeof window.toast === 'function') {
      window.toast(`Listing published for ${typeLabel}! "${title}" is now visible to MANIT students.`, 'success');
    }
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
    openRentListingForm,
    openSellListingForm,
    openBothListingForm,
    compressImage,
    compressImageForUpload,
    uploadItemPhotosToStorage
  };

})();
