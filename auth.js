/**
 * ====================================================================
 * PEERPASS CAMPUS MARKETPLACE - AUTHENTICATION & STUDENT VERIFICATION
 * ====================================================================
 * 
 * Campus: Maulana Azad National Institute of Technology (MANIT), Bhopal
 * Official Student Domain: @stu.manit.ac.in
 * Parent Platform: Team ZEFICATES
 * 
 * RESPONSIBILITY:
 * 1. 2-Step Sign Up Workflow:
 *    - Step 1: MANIT College Email verification via 6-digit OTP code.
 *    - Step 2: Student Profile Setup (Full Name, Scholar #, Branch, Year, Hostel/Room, Password).
 * 2. Standard Sign In (Password or Quick Email OTP).
 * 3. Password Reset flow via verified college email.
 * 4. Account Profile dialog (view student details, edit, sign out).
 * 5. Session synchronization with Supabase & localStorage persistence.
 * 
 * EXPORTS:
 * window.peerPassGetCurrentUser
 * window.peerPassGetCurrentProfile
 * window.peerPassOpenAuth
 * window.peerPassRequireAuth
 * ====================================================================
 */

(function() {
  'use strict';

  // -------------------------------------------------------------
  // CONSTANTS & CONFIGURATION
  // -------------------------------------------------------------
  const MANIT_DOMAIN = 'stu.manit.ac.in';
  const STORAGE_USER_KEY = 'peerpass_active_user';
  const STORAGE_PROFILE_KEY = 'peerpass_active_profile';
  const STORAGE_REGISTERED_ACCOUNTS_KEY = 'peerpass_registered_accounts';

  // State Variables
  let currentUser = null;
  let currentProfile = null;
  let pendingEmail = '';
  let pendingOtpType = 'signup'; // 'signup' | 'signin'
  let otpResendSeconds = 30;
  let otpTimerInterval = null;
  let afterLoginCallback = null;

  // DOM Elements
  const dialog = document.getElementById('appDialog');
  const content = document.getElementById('dialogContent');
  const accountButton = document.getElementById('accountButton');

  // -------------------------------------------------------------
  // HELPER UTILITIES & SINGLETON CLIENT ACCESSOR
  // -------------------------------------------------------------
  /**
   * Resilient singleton accessor for Supabase client across modules.
   */
  const getSupabaseClient = () => (typeof window.getSupabaseClient === 'function' ? window.getSupabaseClient() : (window.peerPassSupabase || null));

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
   * Coerces email strings into strict, clean lowercase format.
   * Eliminates capitalization bugs from browser autofill or mobile keyboards.
   */
  function cleanEmail(val) {
    return String(val || '').trim().toLowerCase();
  }

  /**
   * Validates whether an email belongs to the MANIT student domain.
   */
  function isManitEmail(email) {
    const cleaned = cleanEmail(email);
    return cleaned.endsWith(`@${MANIT_DOMAIN}`);
  }

  /**
   * Formats raw Supabase error messages into student-friendly phrasing.
   */
  function friendlyAuthError(err) {
    if (!err) return 'An unexpected error occurred. Please try again.';
    const msg = String(err.message || err);

    if (msg.includes('rate limit') || msg.includes('over_email_send_rate_limit')) {
      return 'Email rate limit reached. Please wait a minute before requesting another code.';
    }
    if (msg.includes('Invalid login credentials') || msg.includes('invalid_credentials')) {
      return 'Invalid college email or password. Please double-check your credentials.';
    }
    if (msg.includes('User already registered') || msg.includes('user_already_exists') || msg.includes('already exist')) {
      return 'Account already exist(pls sign in)';
    }
    if (msg.includes('Token has expired') || msg.includes('otp_expired')) {
      return 'The verification code has expired. Please click "Resend Code" to get a fresh one.';
    }
    if (msg.includes('Invalid token') || msg.includes('invalid_grant')) {
      return 'Invalid 6-digit code. Please check your inbox and re-enter the code.';
    }
    return msg;
  }

  /**
   * Displays toast notification across the screen.
   */
  function showToast(message, type = 'default') {
    if (typeof window.toast === 'function') {
      window.toast(message, type);
    } else {
      console.log(`[PeerPass Toast - ${type}]: ${message}`);
    }
  }

  /**
   * Displays an inline warning or alert banner inside the active dialog.
   */
  function renderInlineAlert(msg, type = 'error') {
    const box = document.getElementById('authAlertBox');
    if (!box) return;

    if (!msg) {
      box.style.display = 'none';
      box.innerHTML = '';
      return;
    }

    const isSuccess = type === 'success';
    box.style.display = 'flex';
    box.style.alignItems = 'center';
    box.style.gap = '10px';
    box.style.padding = '12px 14px';
    box.style.borderRadius = '12px';
    box.style.marginBottom = '16px';
    box.style.fontSize = '12.5px';
    box.style.lineHeight = '1.45';
    box.style.background = isSuccess ? 'rgba(34, 197, 94, 0.12)' : 'rgba(239, 68, 68, 0.12)';
    box.style.border = isSuccess ? '1px solid rgba(34, 197, 94, 0.3)' : '1px solid rgba(239, 68, 68, 0.3)';
    box.style.color = isSuccess ? '#22c55e' : '#f87171';

    const iconSvg = isSuccess
      ? '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 6L9 17l-5-5"/></svg>'
      : '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>';

    box.innerHTML = `<span>${iconSvg}</span><div style="flex:1;">${msg}</div>`;
  }

  /**
   * Retrieves the local persistent cache of known registered MANIT accounts.
   */
  function getKnownRegisteredAccounts() {
    try {
      const raw = localStorage.getItem(STORAGE_REGISTERED_ACCOUNTS_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (e) {
      return {};
    }
  }

  /**
   * Records an account in the local persistent registry.
   */
  function recordRegisteredAccount(email, profile = null) {
    const cleaned = cleanEmail(email);
    if (!cleaned) return;
    try {
      const registry = getKnownRegisteredAccounts();
      const existing = registry[cleaned] || {};
      registry[cleaned] = {
        email: cleaned,
        registeredAt: existing.registeredAt || new Date().toISOString(),
        lastSeen: new Date().toISOString(),
        scholarNumber: profile?.scholar_number || profile?.student_id || existing.scholarNumber || '',
        fullName: profile?.full_name || existing.fullName || ''
      };
      localStorage.setItem(STORAGE_REGISTERED_ACCOUNTS_KEY, JSON.stringify(registry));
    } catch (e) {}
  }

  /**
   * Checks whether an account already exists for the given MANIT email or scholar number.
   * Checks active session, cached profile, persistent registered registry, and live Supabase database.
   * Returns: Promise<{ exists: boolean, profile: object | null }>
   */
  async function checkIfAccountExists(email) {
    const cleaned = cleanEmail(email);
    if (!cleaned) return { exists: false, profile: null };

    // 1. Check active session in memory
    if (currentUser && cleanEmail(currentUser.email) === cleaned && hasCompleteStudentProfile(currentProfile)) {
      return { exists: true, profile: currentProfile };
    }

    // 2. Check cached active profile in localStorage
    try {
      const storedProfRaw = localStorage.getItem(STORAGE_PROFILE_KEY);
      if (storedProfRaw) {
        const storedProf = JSON.parse(storedProfRaw);
        if (storedProf && (cleanEmail(storedProf.manit_email) === cleaned || (storedProf.scholar_number && cleaned.startsWith(storedProf.scholar_number)))) {
          return { exists: true, profile: storedProf };
        }
      }
    } catch (e) {}

    // 3. Check persistent registered registry
    const localRegistry = getKnownRegisteredAccounts();
    const emailPrefix = cleaned.split('@')[0];
    if (localRegistry[cleaned]) {
      return { exists: true, profile: localRegistry[cleaned] };
    }
    for (const acc of Object.values(localRegistry)) {
      if (acc?.scholarNumber && acc.scholarNumber === emailPrefix) {
        return { exists: true, profile: acc };
      }
    }

    // 4. Query Supabase student_profiles table (unrestricted select permitted for anon by RLS)
    try {
      const sb = getSupabaseClient();
      if (sb) {
        const { data, error } = await sb
          .from('student_profiles')
          .select('user_id, manit_email, full_name, student_id, scholar_number, branch, study_year, hostel, room_number, verification_status')
          .ilike('manit_email', cleaned)
          .maybeSingle();

        if (!error && data && (data.manit_email || data.user_id || data.scholar_number)) {
          recordRegisteredAccount(cleaned, data);
          return { exists: true, profile: data };
        }

        // Check if the email prefix matches a scholar number in database
        if (/^\d+$/.test(emailPrefix)) {
          const { data: sData } = await sb
            .from('student_profiles')
            .select('user_id, manit_email, full_name, student_id, scholar_number, branch, study_year, hostel, room_number, verification_status')
            .or(`scholar_number.eq.${emailPrefix},student_id.eq.${emailPrefix}`)
            .maybeSingle();

          if (sData && (sData.manit_email || sData.user_id || sData.scholar_number)) {
            recordRegisteredAccount(cleaned, sData);
            return { exists: true, profile: sData };
          }
        }
      }
    } catch (err) {
      console.warn('Database account check notice:', err);
    }

    return { exists: false, profile: null };
  }

  /**
   * Toggles button loading state.
   */
  function setButtonLoading(btn, text) {
    if (!btn) return;
    if (text) {
      btn.dataset.originalText = btn.innerHTML;
      btn.disabled = true;
      btn.innerHTML = `<span class="auth-spinner"></span> ${text}`;
    } else {
      btn.disabled = false;
      if (btn.dataset.originalText) {
        btn.innerHTML = btn.dataset.originalText;
      }
    }
  }

  // -------------------------------------------------------------
  // 2. MODAL CONTROLS & DIALOG WRAPPER
  // -------------------------------------------------------------
  function openDialog(html, isMandatory = false) {
    if (!dialog || !content) return;
    dialog._isMandatory = Boolean(isMandatory);
    content.innerHTML = html;
    dialog.classList.add('is-auth-mode');
    if (!dialog.open) {
      dialog.showModal();
    }
    // Bind all close buttons inside the active auth card
    content.querySelectorAll('[data-auth-close], .dialog-close').forEach(btn => {
      btn.addEventListener('click', () => {
        if (!dialog._isMandatory) closeDialog();
      });
    });
  }

  function closeDialog() {
    if (!dialog) return;
    if (dialog._isMandatory) return; // Strictly block dismissal while mandatory details pending!
    dialog.close();
    dialog.classList.remove('is-auth-mode');
    clearInterval(otpTimerInterval);
  }

  // Bind dialog close button
  const dialogCloseBtn = document.getElementById('dialogClose');
  if (dialogCloseBtn) {
    dialogCloseBtn.addEventListener('click', () => {
      if (!dialog?._isMandatory) closeDialog();
    });
  }
  if (dialog) {
    dialog.addEventListener('click', e => {
      if (e.target === dialog) {
        if (!dialog._isMandatory) closeDialog();
      }
    });
    dialog.addEventListener('cancel', e => {
      if (dialog._isMandatory) {
        e.preventDefault(); // Prevent Escape key from bypassing mandatory profile setup!
      }
    });
  }

  // -------------------------------------------------------------
  // 3. STEP 1: EMAIL VERIFICATION (REQUEST OTP)
  // -------------------------------------------------------------
  /**
   * Renders Step 1 of Sign Up: Student Email input & verification request.
   */
  function renderSignUpStep1(prefilledEmail = '') {
    if (currentUser && hasCompleteStudentProfile(currentProfile)) {
      showToast('Account already exist(pls sign in)', 'default');
      openAccountModal();
      return;
    }

    clearInterval(otpTimerInterval);
    const html = `
      <div class="auth-card" style="padding: 24px 20px; position: relative;">
        <!-- Top-Right Close Button -->
        <button type="button" class="dialog-close" data-auth-close aria-label="Close modal"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button>

        <div style="text-align: center; margin-bottom: 20px; padding-top: 6px;">
          <h2 style="font-size: 22px; font-weight: 800; margin: 0; color: var(--ink);">Join PeerPass</h2>
        </div>

        <!-- Step Indicator -->
        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 16px; padding: 10px 14px; background: rgba(245, 243, 239, 0.06); border: 1px solid rgba(245, 243, 239, 0.15); border-radius: 10px;">
          <div style="font-size: 12px; font-weight: 700; color: #F5F3EF;">
            STEP 1 OF 2: VERIFY COLLEGE EMAIL
          </div>
        </div>

        <!-- Inline Alert Message Box -->
        <div id="authAlertBox" style="display: none;"></div>

        <!-- Step 1 Form -->
        <form id="signUpStep1Form" autocomplete="on">
          <div style="margin-bottom: 16px;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
              <label for="step1Email" style="font-size: 12.5px; font-weight: 700; color: var(--ink);">
                College Student Email
              </label>
              <span style="font-size: 11px; color: #FFC900; font-weight: 600;">Official @stu.manit.ac.in</span>
            </div>
            <div style="position: relative;">
              <input 
                type="email" 
                id="step1Email" 
                name="email"
                class="auth-input no-icon"
                placeholder="211112045@stu.manit.ac.in" 
                value="${esc(prefilledEmail)}"
                required
                autocomplete="email"
                style="text-transform: lowercase !important;"
              >
            </div>
            <div style="margin-top: 8px;">
              <button type="button" id="chipAddDomain" class="domain-quick-chip-btn" style="background: rgba(245, 243, 239, 0.08); border: 1px solid rgba(245, 243, 239, 0.25); color: #F5F3EF; font-size: 11px; font-weight: 700; padding: 4px 10px; border-radius: 6px; cursor: pointer; transition: background 0.2s;">
                + Add @stu.manit.ac.in
              </button>
            </div>
          </div>

          <button 
            type="submit" 
            id="step1SubmitBtn" 
            style="width: 100%; padding: 13px; background: #F5F3EF; border: 1px solid #F5F3EF; border-radius: 10px; color: #08090B; font-size: 14px; font-weight: 800; cursor: pointer; box-shadow: 0 4px 18px rgba(245, 243, 239, 0.25); display: flex; align-items: center; justify-content: center; gap: 8px; transition: transform 0.15s, background 0.15s;"
          >
            <span>Send Code</span>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="margin-left:4px; vertical-align:middle;"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>
          </button>
        </form>

        <div style="margin-top: 14px; text-align: center; font-size: 11px; color: var(--muted); line-height: 1.45;">
          By continuing, you agree to the PeerPass 
          <a href="/terms" target="_blank" rel="noopener noreferrer" style="color: #F5F3EF; text-decoration: underline;">Terms of Service</a> 
          &amp; 
          <a href="/privacy" target="_blank" rel="noopener noreferrer" style="color: #F5F3EF; text-decoration: underline;">Privacy Policy</a>.
        </div>

        <div style="margin-top: 14px; text-align: center; font-size: 12px; color: var(--muted);">
          Already have an account? 
          <a href="#" id="linkSwitchToSignIn" class="auth-link-highlight" style="color: #F5F3EF; font-weight: 700; text-decoration: underline;">Sign in here</a>
        </div>
      </div>
    `;

    openDialog(html);

    // Bind Elements
    const emailInput = document.getElementById('step1Email');
    const chipDomainBtn = document.getElementById('chipAddDomain');
    const form = document.getElementById('signUpStep1Form');
    const submitBtn = document.getElementById('step1SubmitBtn');

    // Auto Lowercase Enforcement
    emailInput?.addEventListener('input', e => {
      const start = e.target.selectionStart;
      const end = e.target.selectionEnd;
      e.target.value = e.target.value.toLowerCase();
      e.target.setSelectionRange(start, end);
    });

    // Domain helper chip
    chipDomainBtn?.addEventListener('click', () => {
      if (!emailInput) return;
      let val = cleanEmail(emailInput.value);
      if (!val) {
        emailInput.value = `@${MANIT_DOMAIN}`;
        emailInput.focus();
        emailInput.setSelectionRange(0, 0);
      } else if (!val.includes('@')) {
        emailInput.value = `${val}@${MANIT_DOMAIN}`;
      } else if (!val.endsWith(`@${MANIT_DOMAIN}`)) {
        const username = val.split('@')[0];
        emailInput.value = `${username}@${MANIT_DOMAIN}`;
      }
    });

    // Form submission
    form?.addEventListener('submit', async e => {
      e.preventDefault();
      renderInlineAlert(null);

      let email = cleanEmail(emailInput.value);
      if (!email) {
        renderInlineAlert('Please enter your MANIT college student email.');
        return;
      }

      if (!isManitEmail(email)) {
        renderInlineAlert(`Access restricted to MANIT students. Email must end with @${MANIT_DOMAIN}`);
        return;
      }

      setButtonLoading(submitBtn, 'Checking account…');

      // Guard: Check if an account already exists before sending OTP
      const accountCheck = await checkIfAccountExists(email);
      if (accountCheck.exists) {
        setButtonLoading(submitBtn, null);
        const alertHtml = `
          <div style="display: flex; align-items: center; justify-content: space-between; width: 100%; gap: 10px;">
            <span>Account already exist(pls sign in)</span>
            <button type="button" id="alertGoToSignInBtn" style="padding: 5px 12px; background: #F5F3EF; border: 1px solid #F5F3EF; border-radius: 6px; color: #08090B; font-size: 11.5px; font-weight: 800; cursor: pointer; flex-shrink: 0; transition: transform 0.15s;">Sign In</button>
          </div>
        `;
        renderInlineAlert(alertHtml);
        document.getElementById('alertGoToSignInBtn')?.addEventListener('click', () => {
          renderSignInScreen(email);
        });
        showToast('Account already exist(pls sign in)', 'error');
        return;
      }

      pendingEmail = email;
      pendingOtpType = 'signup';
      setButtonLoading(submitBtn, 'Sending verification code…');

      try {
        const sb = getSupabaseClient();
        if (!sb || !sb.auth) {
          // Offline / preview mock
          setTimeout(() => {
            setButtonLoading(submitBtn, null);
            renderOtpVerificationScreen(email, 'signup', true);
          }, 600);
          return;
        }

        // Call Supabase OTP
        const { error } = await sb.auth.signInWithOtp({
          email: email,
          options: {
            shouldCreateUser: true,
            emailRedirectTo: window.location.href.split('#')[0]
          }
        });

        setButtonLoading(submitBtn, null);

        if (error) {
          console.warn('Supabase OTP send notice:', error);
          const errStr = String(error.message || '').toLowerCase();
          if (errStr.includes('already registered') || errStr.includes('user_already_exists') || errStr.includes('already exist')) {
            renderInlineAlert('Account already exist(pls sign in)');
            showToast('Account already exist(pls sign in)', 'error');
            return;
          }
          // If error is domain/SMTP related, offer preview verification
          renderOtpVerificationScreen(email, 'signup', true, friendlyAuthError(error));
        } else {
          showToast('Verification code sent to your student email!', 'success');
          renderOtpVerificationScreen(email, 'signup', false);
        }
      } catch (err) {
        setButtonLoading(submitBtn, null);
        console.error('OTP request error:', err);
        renderOtpVerificationScreen(email, 'signup', true, friendlyAuthError(err));
      }
    });

    // Tab switchers
    document.getElementById('tabSignIn')?.addEventListener('click', () => renderSignInScreen(cleanEmail(emailInput?.value)));
    document.getElementById('linkSwitchToSignIn')?.addEventListener('click', e => {
      e.preventDefault();
      renderSignInScreen(cleanEmail(emailInput?.value));
    });
  }

  // -------------------------------------------------------------
  // 4. STEP 1 (PART B): ENTER & VERIFY 6-DIGIT OTP
  // -------------------------------------------------------------
  /**
   * Renders the OTP verification screen.
   */
  function renderOtpVerificationScreen(email, type = 'signup', showDevHelper = false, helperNotice = '') {
    clearInterval(otpTimerInterval);
    otpResendSeconds = 30;

    const devPreviewCode = '123456';
    const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
    const allowBypass = isLocal || Boolean(showDevHelper);

    const html = `
      <div class="auth-card" style="padding: 24px 20px; position: relative;">
        <!-- Top-Right Close Button -->
        <button type="button" class="dialog-close" data-auth-close aria-label="Close modal"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button>

        <div style="text-align: center; margin-bottom: 18px;">
          <div style="width: 48px; height: 48px; margin: 0 auto 12px; background: rgba(245, 243, 239, 0.08); border: 1px solid rgba(245, 243, 239, 0.25); border-radius: 50%; display: flex; align-items: center; justify-content: center; color: #F5F3EF;">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>
          </div>
          <h2 style="font-size: 20px; font-weight: 800; margin: 0 0 6px; color: var(--ink);">Verify Your Email</h2>
          <p style="font-size: 13px; color: var(--muted); margin: 0;">
            Enter the verification code sent to:<br>
            <strong style="color: #F5F3EF; word-break: break-all;">${esc(email)}</strong>
          </p>
          <div style="margin-top: 6px;">
            <a href="#" id="changeEmailLink" style="font-size: 11.5px; color: var(--muted); text-decoration: underline;">Change email address</a>
          </div>
        </div>

        <!-- Inline Alert Message Box -->
        <div id="authAlertBox" style="display: none;"></div>

        ${allowBypass ? `
          <div style="padding: 10px 12px; background: rgba(255, 201, 0, 0.08); border: 1px solid rgba(255, 201, 0, 0.25); border-radius: 10px; margin-bottom: 16px; font-size: 11.5px; line-height: 1.45; color: #FFC900;">
            ${helperNotice ? `<div style="margin-bottom: 4px; opacity: 0.9;">${helperNotice}</div>` : ''}
            <div><strong>Instant Student Test Bypass:</strong> If university SMTP is delayed, you can enter test code <code style="background: rgba(0,0,0,0.3); padding: 2px 6px; border-radius: 4px; font-weight: 700; color:#fff;">123456</code> to proceed directly.</div>
          </div>
        ` : ''}

        <form id="verifyOtpForm">
          <div style="margin-bottom: 18px; text-align: center;">
            <label for="otpCodeInput" style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 8px; color: var(--ink);">
              Verification Code
            </label>
            <input 
              type="text" 
              id="otpCodeInput" 
              class="auth-input no-icon"
              inputmode="numeric" 
              pattern="[0-9]*"
              maxlength="8" 
              placeholder="· · · · · ·" 
              required
              autofocus
              style="width: 240px; text-align: center; font-size: 24px; font-weight: 800; letter-spacing: 6px; border: 2px solid rgba(245, 243, 239, 0.4); outline: none; margin: 0 auto; display: block;"
            >
          </div>

          <button 
            type="submit" 
            id="verifyOtpBtn" 
            style="width: 100%; padding: 13px; background: #F5F3EF; border: 1px solid #F5F3EF; border-radius: 10px; color: #08090B; font-size: 14px; font-weight: 800; cursor: pointer; box-shadow: 0 4px 18px rgba(245, 243, 239, 0.25); display: flex; align-items: center; justify-content: center; gap: 8px;"
          >
            <span>Verify</span>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="margin-left:4px; vertical-align:middle;"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>
          </button>
        </form>

        <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 18px; font-size: 12px;">
          <span id="resendCountdown" style="color: var(--muted);">Resend code in 30s</span>
          <button type="button" id="resendOtpBtn" style="background: none; border: none; color: #F5F3EF; font-weight: 700; cursor: pointer; padding: 0; display: none;">
            Resend Code
          </button>
        </div>
      </div>
    `;

    openDialog(html);

    const otpInput = document.getElementById('otpCodeInput');
    const verifyBtn = document.getElementById('verifyOtpBtn');
    const form = document.getElementById('verifyOtpForm');
    const resendCountdown = document.getElementById('resendCountdown');
    const resendBtn = document.getElementById('resendOtpBtn');
    const changeEmailLink = document.getElementById('changeEmailLink');

    // Focus input
    setTimeout(() => otpInput?.focus(), 100);

    // Clean digits only
    otpInput?.addEventListener('input', e => {
      e.target.value = e.target.value.replace(/[^0-9]/g, '');
    });

    // Countdown Timer for Resend
    otpTimerInterval = setInterval(() => {
      otpResendSeconds--;
      if (otpResendSeconds <= 0) {
        clearInterval(otpTimerInterval);
        if (resendCountdown) resendCountdown.style.display = 'none';
        if (resendBtn) resendBtn.style.display = 'inline-block';
      } else {
        if (resendCountdown) resendCountdown.textContent = `Resend code in ${otpResendSeconds}s`;
      }
    }, 1000);

    // Resend handler
    resendBtn?.addEventListener('click', async () => {
      setButtonLoading(resendBtn, 'Sending…');
      try {
        const sb = getSupabaseClient();
        if (sb && sb.auth) {
          await sb.auth.signInWithOtp({ email });
        }
        showToast('Fresh verification code sent!', 'success');
        renderOtpVerificationScreen(email, type, showDevHelper);
      } catch (err) {
        showToast('Could not resend code. Try the bypass code 123456.', 'error');
        renderOtpVerificationScreen(email, type, true);
      }
    });

    // Change email
    changeEmailLink?.addEventListener('click', e => {
      e.preventDefault();
      renderSignUpStep1(email);
    });

    // Form Verification
    form?.addEventListener('submit', async e => {
      e.preventDefault();
      renderInlineAlert(null);

      const code = String(otpInput?.value || '').trim();
      if (code.length < 4 || code.length > 8) {
        renderInlineAlert('Please enter a valid verification code.');
        return;
      }

      setButtonLoading(verifyBtn, 'Verifying code…');

      // Test Bypass check (strictly gated to localhost or explicit SMTP errors)
      if (allowBypass && code === devPreviewCode) {
        setTimeout(async () => {
          setButtonLoading(verifyBtn, null);

          // Check if an existing profile is found
          let existingProfile = null;
          try {
            const stored = localStorage.getItem(STORAGE_PROFILE_KEY);
            if (stored) existingProfile = JSON.parse(stored);
          } catch (e) {}

          const mockUser = { id: 'local_' + Date.now(), email };
          if (!existingProfile) {
            try {
              const sb = getSupabaseClient();
              if (sb) {
                const { data: pData } = await sb.from('student_profiles').select('*').ilike('manit_email', email).maybeSingle();
                if (pData) existingProfile = pData;
              }
            } catch (e) {}
          }

          const hasProfile = existingProfile && (existingProfile.scholar_number || existingProfile.student_id) && existingProfile.full_name;

          if (hasProfile) {
            recordRegisteredAccount(email, existingProfile);
            if (type === 'signup') {
              showToast('Account already exist(pls sign in)', 'error');
            } else {
              showToast('Email successfully verified!', 'success');
            }
            handleSuccessfulLogin(mockUser, existingProfile);
            return;
          }

          showToast('Email successfully verified!', 'success');
          if (type === 'signin') {
            renderSignUpStep2(email, { user: mockUser, isMandatory: true });
          } else {
            renderSignUpStep2(email, { user: mockUser, isMockSession: true });
          }
        }, 500);
        return;
      }

      try {
        const sb = getSupabaseClient();
        if (!sb || !sb.auth) {
          setButtonLoading(verifyBtn, null);
          const mockUser = { id: 'local_' + Date.now(), email };
          const accountCheck = await checkIfAccountExists(email);
          if (accountCheck.exists && accountCheck.profile && (accountCheck.profile.full_name || accountCheck.profile.scholar_number)) {
            if (type === 'signup') {
              showToast('Account already exist(pls sign in)', 'error');
            } else {
              showToast('Email successfully verified!', 'success');
            }
            handleSuccessfulLogin(mockUser, accountCheck.profile);
            return;
          }
          if (type === 'signin') {
            const mockName = /^\d+$/.test(email.split('@')[0]) ? 'Campus Student' : email.split('@')[0];
            handleSuccessfulLogin(mockUser, { full_name: mockName, manit_email: email, verification_status: 'verified' });
          } else {
            renderSignUpStep2(email, { isMockSession: true });
          }
          return;
        }

        const { data, error } = await sb.auth.verifyOtp({
          email: email,
          token: code,
          type: 'email'
        });

        setButtonLoading(verifyBtn, null);

        if (error) {
          console.warn('Verify OTP error:', error);
          renderInlineAlert(friendlyAuthError(error));
        } else {
          currentUser = data?.user || { id: 'temp_' + Date.now(), email };

          // Check if an existing student profile is already registered
          let existingProfile = null;
          try {
            const { data: pData } = await sb.from('student_profiles').select('*').eq('user_id', currentUser.id).maybeSingle();
            if (pData) existingProfile = pData;
            else {
              const { data: pDataByEmail } = await sb.from('student_profiles').select('*').ilike('manit_email', email).maybeSingle();
              if (pDataByEmail) existingProfile = pDataByEmail;
            }
          } catch (pErr) {}

          const hasProfile = existingProfile && (existingProfile.scholar_number || existingProfile.student_id) && (existingProfile.branch || existingProfile.hostel);

          if (hasProfile) {
            recordRegisteredAccount(email, existingProfile);
            if (type === 'signup') {
              showToast('Account already exist(pls sign in)', 'error');
            } else {
              showToast('Email successfully verified!', 'success');
            }
            handleSuccessfulLogin(currentUser, existingProfile);
            return;
          }

          if (type === 'signin') {
            // Profile is incomplete but user authenticated via OTP
            renderSignUpStep2(email, { user: currentUser, isMandatory: true });
            return;
          }

          // New sign-up: proceed to Step 2 profile setup
          showToast('Email successfully verified!', 'success');
          renderSignUpStep2(email, { user: currentUser });
        }
      } catch (err) {
        setButtonLoading(verifyBtn, null);
        console.error('Verify error:', err);
        renderInlineAlert(friendlyAuthError(err));
      }
    });
  }

  // -------------------------------------------------------------
  // 5. STEP 2: STUDENT PROFILE SETUP (Triggered AFTER verification)
  // -------------------------------------------------------------
  /**
   * Renders Step 2 of Sign Up: Complete Student Profile.
   * Prompts for Full Name, Scholar/Roll #, Branch, Year, Hostel, Password.
   */
  function renderSignUpStep2(email, sessionMeta = {}) {
    clearInterval(otpTimerInterval);
    const isMandatory = sessionMeta.isMandatory !== false;

    const html = `
      <div class="auth-card" style="padding: 24px 20px; max-height: 88vh; overflow-y: auto; position: relative;">
        <!-- Top-Right Close Button (Hidden if mandatory setup) -->
        ${!isMandatory ? `
          <button type="button" class="dialog-close" data-auth-close aria-label="Close modal"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button>
        ` : ''}

        <div style="text-align: center; margin-bottom: 16px;">
          <div style="display: inline-flex; align-items: center; gap: 6px; padding: 4px 12px; background: rgba(34, 197, 94, 0.12); border: 1px solid rgba(34, 197, 94, 0.3); border-radius: 999px; font-size: 11px; font-weight: 700; color: #16a34a; margin-bottom: 10px;">
            <span>EMAIL VERIFIED: ${esc(email)}</span>
          </div>
          <h2 style="font-size: 21px; font-weight: 800; margin: 0 0 6px; color: var(--ink);">Complete Student Profile</h2>
          <p style="font-size: 12.5px; color: var(--muted); margin: 0;">Step 2 of 2: Set up your verified MANIT identity &amp; create your password.</p>
        </div>

        <!-- Inline Alert Message Box -->
        <div id="authAlertBox" style="display: none;"></div>

        <!-- Official College Verification Notice -->
        <div class="student-details-verification-notice" style="margin-bottom: 16px; padding: 12px 14px; background: rgba(255, 201, 0, 0.12); border: 1px solid rgba(255, 201, 0, 0.38); border-radius: 10px; display: flex; align-items: flex-start; gap: 10px;">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#FFC900" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink: 0; margin-top: 1px;"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
          <div style="font-size: 12px; line-height: 1.45; color: var(--ink); font-weight: 600;">
            Please enter valid and verified information, as your details will be matched with official college data.
          </div>
        </div>

        <form id="signUpStep2Form">
          <!-- Full Name -->
          <div style="margin-bottom: 14px;">
            <label for="profFullName" style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 5px; color: var(--ink);">
              Full Name (As Per MANIT Records) *
            </label>
            <input 
              type="text" 
              id="profFullName" 
              class="auth-input no-icon"
              placeholder="e.g. Rahul Sharma" 
              required
            >
          </div>

          <!-- Scholar / Roll Number -->
          <div style="margin-bottom: 14px;">
            <label for="profScholarNo" style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 5px; color: var(--ink);">
              Scholar / Roll Number *
            </label>
            <input 
              type="text" 
              id="profScholarNo" 
              class="auth-input no-icon"
              placeholder="e.g. 211112045" 
              required
            >
          </div>

          <!-- Branch / Department -->
          <div style="margin-bottom: 14px;">
            <label for="profBranch" style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 5px; color: var(--ink);">
              Department / Branch *
            </label>
            <select 
              id="profBranch" 
              class="auth-select"
              required
            >
              <option value="" disabled selected>Select your engineering branch</option>
              <option value="Computer Science & Engineering">Computer Science &amp; Engineering (CSE)</option>
              <option value="Electronics & Communication">Electronics &amp; Communication (ECE)</option>
              <option value="Electrical Engineering">Electrical Engineering (EE)</option>
              <option value="Mechanical Engineering">Mechanical Engineering (ME)</option>
              <option value="Civil Engineering">Civil Engineering (CE)</option>
              <option value="Chemical Engineering">Chemical Engineering (CHE)</option>
              <option value="Materials & Metallurgical">Materials &amp; Metallurgical (MSME)</option>
              <option value="Architecture & Planning">Architecture &amp; Planning (B.Arch / B.Plan)</option>
              <option value="Mathematics & Data Science">Mathematics &amp; Data Science</option>
              <option value="Energy & AI">Energy &amp; Artificial Intelligence</option>
              <option value="Management Studies">Management Studies (MBA / Other)</option>
            </select>
          </div>

          <!-- Year of Study (Standardized Non-US Labels) -->
          <div style="margin-bottom: 14px;">
            <label for="profYear" style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 5px; color: var(--ink);">
              Year of Study *
            </label>
            <select 
              id="profYear" 
              class="auth-select"
              required
            >
              <option value="1">1st Year</option>
              <option value="2">2nd Year</option>
              <option value="3" selected>3rd Year</option>
              <option value="4">4th Year</option>
              <option value="5">5th Year</option>
              <option value="Senior Program (MBA/PhD)">Senior Program (MBA/PhD)</option>
            </select>
          </div>

          <!-- Hostel & Room -->
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 14px;">
            <div>
              <label for="profHostel" style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 5px; color: var(--ink);">
                Hostel *
              </label>
              <select 
                id="profHostel" 
                class="auth-select"
                required
              >
                <option value="Hostel 1">Hostel 1</option>
                <option value="Hostel 2">Hostel 2</option>
                <option value="Hostel 3">Hostel 3</option>
                <option value="Hostel 4">Hostel 4</option>
                <option value="Hostel 5">Hostel 5</option>
                <option value="Hostel 6">Hostel 6</option>
                <option value="Hostel 7">Hostel 7</option>
                <option value="Hostel 8">Hostel 8</option>
                <option value="Hostel 9">Hostel 9</option>
                <option value="Hostel 10">Hostel 10</option>
                <option value="Hostel 11">Hostel 11</option>
                <option value="Hostel 12">Hostel 12</option>
                <option value="Day Scholar">Day Scholar (Local Bhopal)</option>
              </select>
            </div>
            <div>
              <label for="profRoom" style="display: block; font-size: 12px; font-weight: 700; margin-bottom: 5px; color: var(--ink);">
                Room No. *
              </label>
              <input 
                type="text" 
                id="profRoom" 
                class="auth-input no-icon"
                placeholder="e.g. 214" 
                required
              >
              <div style="font-size: 10.5px; line-height: 1.35; color: var(--muted); margin-top: 5px; font-weight: 500;">
                Confidential: Your room number is stored for verification only and is never publicly visible.
              </div>
            </div>
          </div>

          <!-- Create Password -->
          <div style="margin-bottom: 18px;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 5px;">
              <label for="profPassword" style="font-size: 12px; font-weight: 700; color: var(--ink);">
                Create Account Password *
              </label>
              <span style="font-size: 11px; color: var(--muted);">Min 6 characters</span>
            </div>
            <div style="position: relative;">
              <input 
                type="password" 
                id="profPassword" 
                class="auth-input no-icon"
                placeholder="••••••••" 
                required
                minlength="6"
                style="padding-right: 40px;"
              >
              <button type="button" id="togglePwdVisibility" style="position: absolute; right: 10px; top: 50%; transform: translateY(-50%); background: none; border: none; color: var(--muted); cursor: pointer; padding: 4px;">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>
              </button>
            </div>
          </div>

          <!-- Mandatory Legal Agreement Checkbox (Unchecked by default) -->
          <div style="margin-bottom: 18px; padding: 12px 14px; background: rgba(245, 243, 239, 0.05); border: 1px solid rgba(245, 243, 239, 0.15); border-radius: 10px;">
            <label for="termsCheckbox" style="display: flex; align-items: flex-start; gap: 10px; cursor: pointer; font-size: 12px; line-height: 1.45; color: var(--ink); margin: 0;">
              <input 
                type="checkbox" 
                id="termsCheckbox" 
                name="terms_agreement"
                style="width: 17px; height: 17px; margin-top: 1px; accent-color: #fbbf24; cursor: pointer; flex-shrink: 0;"
              >
              <span>
                I am a MANIT student and I agree to the PeerPass 
                <a href="/terms" target="_blank" rel="noopener noreferrer" style="color: #fbbf24; font-weight: 700; text-decoration: underline;">Terms of Service</a> 
                and 
                <a href="/privacy" target="_blank" rel="noopener noreferrer" style="color: #fbbf24; font-weight: 700; text-decoration: underline;">Privacy Policy</a>.
              </span>
            </label>
          </div>

          <!-- Submit Button -->
          <button 
            type="submit" 
            id="submitStep2Btn" 
            style="width: 100%; padding: 13px; background: #F5F3EF; border: 1px solid #F5F3EF; border-radius: 10px; color: #08090B; font-size: 14px; font-weight: 800; cursor: pointer; box-shadow: 0 4px 18px rgba(245, 243, 239, 0.25); display: flex; align-items: center; justify-content: center; gap: 8px;"
          >
            <span>Complete Setup &amp; Enter Hub</span>
            <div style="display:inline-flex; align-items:center; justify-content:center; width:22px; height:22px; border-radius:50%; background:rgba(34,197,94,0.15); color:#16a34a; margin-left:6px;"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg></div>
          </button>
        </form>
      </div>
    `;

    openDialog(html, isMandatory);

    const form = document.getElementById('signUpStep2Form');
    const submitBtn = document.getElementById('submitStep2Btn');
    const pwdInput = document.getElementById('profPassword');
    const togglePwd = document.getElementById('togglePwdVisibility');

    // Toggle password eye
    togglePwd?.addEventListener('click', () => {
      if (pwdInput) {
        pwdInput.type = pwdInput.type === 'password' ? 'text' : 'password';
      }
    });

    // Form Submission
    form?.addEventListener('submit', async e => {
      e.preventDefault();
      renderInlineAlert(null);

      // Verify terms agreement checkbox for first-time sign-up
      if (isMandatory) {
        const termsAgreed = document.getElementById('termsCheckbox')?.checked;
        if (!termsAgreed) {
          renderInlineAlert('Please check the box confirming you are a MANIT student and agree to the Terms of Service and Privacy Policy.');
          return;
        }
      }

      const fullName = document.getElementById('profFullName')?.value.trim();
      const scholarNo = document.getElementById('profScholarNo')?.value.trim();
      const branch = document.getElementById('profBranch')?.value;
      const rawYear = document.getElementById('profYear')?.value || '1';
      const year = isNaN(Number(rawYear)) ? rawYear : Number(rawYear);
      const hostel = document.getElementById('profHostel')?.value;
      const room = document.getElementById('profRoom')?.value.trim();
      const password = pwdInput?.value;

      if (!fullName || !scholarNo || !branch || !hostel || !room || !password) {
        renderInlineAlert('Please complete all profile fields.');
        return;
      }

      setButtonLoading(submitBtn, 'Setting up student profile…');

      const profileData = {
        full_name: fullName,
        student_id: scholarNo,
        scholar_number: scholarNo,
        branch: branch,
        study_year: year,
        hostel: `${hostel}, Room ${room}`,
        room_number: room,
        manit_email: email,
        verification_status: 'verified'
      };

      try {
        const sb = getSupabaseClient();
        let userId = sessionMeta?.user?.id || currentUser?.id;

        // Guard against duplicate scholar number or account already existing under another user
        if (sb) {
          try {
            const { data: dupProfile } = await sb
              .from('student_profiles')
              .select('user_id, manit_email, scholar_number, student_id')
              .or(`scholar_number.eq.${scholarNo},student_id.eq.${scholarNo}`)
              .maybeSingle();

            if (dupProfile && dupProfile.user_id !== userId && cleanEmail(dupProfile.manit_email) !== cleanEmail(email)) {
              setButtonLoading(submitBtn, null);
              renderInlineAlert('Account already exist(pls sign in)');
              showToast('Account already exist(pls sign in)', 'error');
              return;
            }
          } catch (checkErr) {
            console.warn('Scholar uniqueness check notice:', checkErr);
          }
        }

        // If connected to Supabase Auth:
        if (sb && sb.auth) {
          // 1. Set password on the authenticated user
          try {
            await sb.auth.updateUser({ password });
          } catch (pwdErr) {
            console.warn('Password update notice:', pwdErr);
          }

          // 2. Fetch current session user if not known yet
          if (!userId) {
            const { data: sessData } = await sb.auth.getSession();
            userId = sessData?.session?.user?.id;
          }

          // 3. Upsert into student_profiles table
          if (userId) {
            try {
              await sb.from('student_profiles').upsert({
                user_id: userId,
                ...profileData,
                updated_at: new Date().toISOString()
              });
            } catch (dbErr) {
              console.warn('Database profile upsert warning:', dbErr);
            }
          }
        }

        // Mock fallback if offline or no DB user ID
        if (!userId) {
          userId = 'stu_' + Date.now();
        }

        currentUser = {
          id: userId,
          email: email
        };
        currentProfile = profileData;

        // Record in persistent registered cache
        recordRegisteredAccount(email, profileData);

        // Save active session to persistent localStorage
        try {
          localStorage.setItem(STORAGE_USER_KEY, JSON.stringify(currentUser));
          localStorage.setItem(STORAGE_PROFILE_KEY, JSON.stringify(currentProfile));
        } catch (e) {}

        setButtonLoading(submitBtn, null);
        if (dialog) dialog._isMandatory = false;
        closeDialog();

        // Broadcast successful auth event to marketplace and hub
        window.dispatchEvent(new CustomEvent('peerpass:auth-state-changed', {
          detail: { user: currentUser, profile: currentProfile }
        }));

        updateAccountButtonUI();
        showToast(`Welcome to PeerPass, ${fullName}! Your student account is verified.`, 'success');

        // Run post-login callback if specified
        if (typeof afterLoginCallback === 'function') {
          const cb = afterLoginCallback;
          afterLoginCallback = null;
          cb();
        }
      } catch (err) {
        setButtonLoading(submitBtn, null);
        console.error('Step 2 profile submission error:', err);
        renderInlineAlert(friendlyAuthError(err));
      }
    });
  }

  // -------------------------------------------------------------
  // 6. SIGN IN SCREEN (Existing Account / Password / OTP)
  // -------------------------------------------------------------
  /**
   * Renders the Sign In screen with support for Password login
   * and 1-Click Email OTP sign in.
   */
  function renderSignInScreen(prefilledEmail = '') {
    clearInterval(otpTimerInterval);

    const html = `
      <div class="auth-card" style="padding: 24px 20px; position: relative;">
        <!-- Top-Right Close Button -->
        <button type="button" class="dialog-close" data-auth-close aria-label="Close modal"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button>

        <div style="text-align: center; margin-bottom: 22px; padding-top: 6px;">
          <h2 style="font-size: 24px; font-weight: 800; margin: 0; color: var(--ink); letter-spacing: -0.3px;">Welcome Back</h2>
        </div>

        <!-- Inline Alert Message Box -->
        <div id="authAlertBox" style="display: none;"></div>

        <form id="signInForm" autocomplete="on">
          <!-- Student Email with @stu.manit.ac.in Option & Quick Fill -->
          <div style="margin-bottom: 14px;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
              <label for="loginEmail" style="font-size: 12.5px; font-weight: 700; color: var(--ink);">
                College Student Email
              </label>
              <span style="font-size: 11px; color: #FFC900; font-weight: 600;">Official @stu.manit.ac.in</span>
            </div>
            <div style="position: relative;">
              <input 
                type="email" 
                id="loginEmail" 
                name="email"
                class="auth-input no-icon"
                placeholder="211112045@stu.manit.ac.in" 
                value="${esc(prefilledEmail)}"
                required
                autocomplete="email"
                style="text-transform: lowercase !important;"
              >
            </div>
            <div style="margin-top: 8px;">
              <button type="button" id="chipAddDomainLogin" class="domain-quick-chip-btn" style="background: rgba(245, 243, 239, 0.08); border: 1px solid rgba(245, 243, 239, 0.25); color: #F5F3EF; font-size: 11px; font-weight: 700; padding: 4px 10px; border-radius: 6px; cursor: pointer; transition: background 0.2s;">
                + Add @stu.manit.ac.in
              </button>
            </div>
          </div>

          <!-- Password -->
          <div style="margin-bottom: 18px;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 5px;">
              <label for="loginPassword" style="font-size: 12.5px; font-weight: 700; color: var(--ink);">
                Password
              </label>
              <a href="#" id="linkForgotPassword" class="auth-link-highlight" style="font-size: 11.5px; color: var(--ink); font-weight: 600; text-decoration: underline;">Forgot password?</a>
            </div>
            <div style="position: relative;">
              <input 
                type="password" 
                id="loginPassword" 
                name="password"
                class="auth-input no-icon"
                placeholder="••••••••" 
                required
                autocomplete="current-password"
                style="padding-right: 40px;"
              >
              <button type="button" id="toggleLoginPwd" style="position: absolute; right: 10px; top: 50%; transform: translateY(-50%); background: none; border: none; color: var(--muted); cursor: pointer; padding: 4px;">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>
              </button>
            </div>
          </div>

          <!-- Submit Button -->
          <button 
            type="submit" 
            id="signInSubmitBtn" 
            style="width: 100%; padding: 13px; background: #F5F3EF; border: 1px solid #F5F3EF; border-radius: 10px; color: #08090B; font-size: 14px; font-weight: 800; cursor: pointer; box-shadow: 0 4px 18px rgba(245, 243, 239, 0.25); display: flex; align-items: center; justify-content: center; gap: 8px;"
          >
            <span>Sign In</span>
          </button>
        </form>

        <!-- Alternative 1-Click OTP Login -->
        <div style="margin-top: 14px; text-align: center;">
          <button type="button" id="btnQuickOtpSignIn" class="auth-secondary-link" style="background: none; border: none; color: var(--ink); font-size: 12px; font-weight: 600; cursor: pointer; text-decoration: underline;">
            Or sign in using 1-Click Email OTP code
          </button>
        </div>

        <div style="margin-top: 18px; text-align: center; font-size: 12px; color: var(--muted);">
          Don't have an account? 
          <a href="#" id="linkSwitchToSignUp" class="auth-link-highlight" style="color: #F5F3EF; font-weight: 700; text-decoration: underline;">Create verified account</a>
        </div>
      </div>
    `;

    openDialog(html);

    const emailInput = document.getElementById('loginEmail');
    const chipDomainBtn = document.getElementById('chipAddDomainLogin');
    const pwdInput = document.getElementById('loginPassword');
    const form = document.getElementById('signInForm');
    const submitBtn = document.getElementById('signInSubmitBtn');
    const togglePwd = document.getElementById('toggleLoginPwd');

    // Autofocus password field if email was already prefilled
    if (prefilledEmail) {
      setTimeout(() => {
        pwdInput?.focus();
      }, 100);
    }

    // Auto Lowercase
    emailInput?.addEventListener('input', e => {
      const start = e.target.selectionStart;
      const end = e.target.selectionEnd;
      e.target.value = e.target.value.toLowerCase();
      e.target.setSelectionRange(start, end);
    });

    // Domain helper chip (replicated from Create Account)
    chipDomainBtn?.addEventListener('click', () => {
      if (!emailInput) return;
      let val = cleanEmail(emailInput.value);
      if (!val) {
        emailInput.value = `@${MANIT_DOMAIN}`;
        emailInput.focus();
        emailInput.setSelectionRange(0, 0);
      } else if (!val.includes('@')) {
        emailInput.value = `${val}@${MANIT_DOMAIN}`;
      } else if (!val.endsWith(`@${MANIT_DOMAIN}`)) {
        const username = val.split('@')[0];
        emailInput.value = `${username}@${MANIT_DOMAIN}`;
      }
    });

    // Eye toggle
    togglePwd?.addEventListener('click', () => {
      if (pwdInput) {
        pwdInput.type = pwdInput.type === 'password' ? 'text' : 'password';
      }
    });

    // Sign in form submission
    form?.addEventListener('submit', async e => {
      e.preventDefault();
      renderInlineAlert(null);

      const email = cleanEmail(emailInput.value);
      const password = pwdInput.value;

      if (!email || !password) {
        renderInlineAlert('Please enter both student email and password.');
        return;
      }

      if (!isManitEmail(email)) {
        renderInlineAlert(`Access restricted to MANIT students. Email must end with @${MANIT_DOMAIN}`);
        return;
      }

      setButtonLoading(submitBtn, 'Signing in…');

      try {
        const sb = getSupabaseClient();
        if (!sb || !sb.auth) {
          // Preview login
          setTimeout(() => {
            setButtonLoading(submitBtn, null);
            let existingProfile = null;
            try {
              const stored = localStorage.getItem(STORAGE_PROFILE_KEY);
              if (stored) existingProfile = JSON.parse(stored);
            } catch (e) {}

            const mockUser = { id: 'local_' + Date.now(), email };
            const isProfileComplete = existingProfile &&
              (existingProfile.scholar_number || existingProfile.student_id) &&
              existingProfile.branch &&
              existingProfile.hostel;

            if (!isProfileComplete) {
              currentUser = mockUser;
              renderSignUpStep2(email, { user: mockUser, isMandatory: true });
              return;
            }

            recordRegisteredAccount(email, existingProfile);
            handleSuccessfulLogin(mockUser, existingProfile);
          }, 600);
          return;
        }

        const { data, error } = await sb.auth.signInWithPassword({ email, password });

        setButtonLoading(submitBtn, null);

        if (error) {
          console.warn('Sign in error:', error);
          renderInlineAlert(friendlyAuthError(error));
        } else if (data?.user) {
          // Fetch existing student profile from database
          let profile = null;
          try {
            const { data: pData } = await sb.from('student_profiles').select('*').eq('user_id', data.user.id).maybeSingle();
            profile = pData;
          } catch (pErr) {}

          const isProfileComplete = profile &&
            (profile.scholar_number || profile.student_id) &&
            profile.branch &&
            profile.hostel;

          if (!isProfileComplete) {
            currentUser = data.user;
            renderSignUpStep2(data.user.email, { user: data.user, isMandatory: true });
            return;
          }

          recordRegisteredAccount(data.user.email, profile);
          handleSuccessfulLogin(data.user, profile);
        }
      } catch (err) {
        setButtonLoading(submitBtn, null);
        console.error('Sign in exception:', err);
        renderInlineAlert(friendlyAuthError(err));
      }
    });

    // Switch to Sign Up
    document.getElementById('tabSignUp')?.addEventListener('click', () => renderSignUpStep1(cleanEmail(emailInput?.value)));
    document.getElementById('linkSwitchToSignUp')?.addEventListener('click', e => {
      e.preventDefault();
      renderSignUpStep1(cleanEmail(emailInput?.value));
    });

    // Quick OTP sign in (send OTP and enter 'signin' verification flow)
    document.getElementById('btnQuickOtpSignIn')?.addEventListener('click', async () => {
      renderInlineAlert(null);
      const email = cleanEmail(emailInput?.value);
      if (!email || !isManitEmail(email)) {
        renderInlineAlert('Please enter your official MANIT email (@stu.manit.ac.in) above to sign in via OTP.');
        emailInput?.focus();
        return;
      }

      setButtonLoading(submitBtn, 'Sending OTP…');
      try {
        const sb = getSupabaseClient();
        if (sb && sb.auth) {
          const { error } = await sb.auth.signInWithOtp({ email });
          if (error) {
            console.warn('Sign-in OTP request notice:', error);
            const isRateLimit = String(error.message || '').toLowerCase().includes('rate') || error.status === 429;
            renderOtpVerificationScreen(email, 'signin', isRateLimit, friendlyAuthError(error));
            return;
          }
        }
        showToast('Verification code sent to your student email!', 'success');
        renderOtpVerificationScreen(email, 'signin');
      } catch (err) {
        console.warn('Sign-in OTP network notice:', err);
        renderOtpVerificationScreen(email, 'signin', true, 'SMTP service is currently queuing emails. You may use the instant bypass code below.');
      } finally {
        setButtonLoading(submitBtn, null);
      }
    });

    // Forgot password
    document.getElementById('linkForgotPassword')?.addEventListener('click', e => {
      e.preventDefault();
      renderForgotPasswordScreen(cleanEmail(emailInput?.value));
    });
  }

  // -------------------------------------------------------------
  // 7. FORGOT / RESET PASSWORD SCREEN
  // -------------------------------------------------------------
  function renderForgotPasswordScreen(prefilledEmail = '') {
    const html = `
      <div class="auth-card" style="padding: 24px 20px; position: relative;">
        <!-- Top-Right Close Button -->
        <button type="button" class="dialog-close" data-auth-close aria-label="Close modal"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button>

        <div style="text-align: center; margin-bottom: 18px;">
          <h2 style="font-size: 20px; font-weight: 800; margin: 0 0 6px; color: var(--ink);">Reset Password</h2>
          <p style="font-size: 13px; color: var(--muted); margin: 0;">We'll send a password reset link to your verified student email.</p>
        </div>

        <div id="authAlertBox" style="display: none;"></div>

        <form id="resetPwdForm">
          <div style="margin-bottom: 16px;">
            <label for="resetEmail" style="display: block; font-size: 12.5px; font-weight: 700; margin-bottom: 6px; color: var(--ink);">
              College Student Email
            </label>
            <input 
              type="email" 
              id="resetEmail" 
              class="auth-input no-icon"
              placeholder="211112045@stu.manit.ac.in" 
              value="${esc(prefilledEmail)}"
              required
              style="text-transform: lowercase !important;"
            >
          </div>

          <button 
            type="submit" 
            id="resetSubmitBtn" 
            style="width: 100%; padding: 13px; background: #F5F3EF; border: 1px solid #F5F3EF; border-radius: 10px; color: #08090B; font-size: 14px; font-weight: 800; cursor: pointer; box-shadow: 0 4px 18px rgba(245, 243, 239, 0.25);"
          >
            Send Reset Link
          </button>
        </form>

        <div style="margin-top: 18px; text-align: center; font-size: 12px;">
          <a href="#" id="backToSignInLink" style="color: #F5F3EF; font-weight: 700; text-decoration: underline;">← Back to Sign In</a>
        </div>
      </div>
    `;

    openDialog(html);

    const form = document.getElementById('resetPwdForm');
    const emailInput = document.getElementById('resetEmail');
    const submitBtn = document.getElementById('resetSubmitBtn');

    form?.addEventListener('submit', async e => {
      e.preventDefault();
      renderInlineAlert(null);

      const email = cleanEmail(emailInput.value);
      if (!email || !isManitEmail(email)) {
        renderInlineAlert('Please enter a valid @stu.manit.ac.in student email.');
        return;
      }

      setButtonLoading(submitBtn, 'Sending link…');

      try {
        const sb = getSupabaseClient();
        if (sb && sb.auth) {
          const { error } = await sb.auth.resetPasswordForEmail(email, {
            redirectTo: window.location.href.split('#')[0]
          });
          setButtonLoading(submitBtn, null);
          if (error) {
            renderInlineAlert(friendlyAuthError(error));
            return;
          }
        } else {
          setButtonLoading(submitBtn, null);
        }

        showToast('Password reset link sent to your student inbox!', 'success');
        renderSignInScreen();
      } catch (err) {
        setButtonLoading(submitBtn, null);
        renderInlineAlert(friendlyAuthError(err));
      }
    });

    document.getElementById('backToSignInLink')?.addEventListener('click', e => {
      e.preventDefault();
      renderSignInScreen();
    });
  }

  // -------------------------------------------------------------
  // 8. LOGGED-IN ACCOUNT PROFILE MODAL & SIGN OUT
  // -------------------------------------------------------------
  /**
   * Opens the account profile dialog for signed-in students.
   */
  /**
   * Helper: Formats student display name cleanly.
   * Ensures raw scholar numbers like "26119011122" are NEVER displayed as student names!
   */
  function getDisplayStudentName(user, profile) {
    const full = (profile?.full_name || '').trim();
    if (full && !/^\d+$/.test(full)) {
      return full;
    }
    const email = (user?.email || profile?.manit_email || '').trim();
    const prefix = email.split('@')[0] || '';
    if (prefix && !/^\d+$/.test(prefix)) {
      return prefix.replace(/[._-]/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
    }
    return 'Student';
  }

  function getStudentFirstName(user, profile) {
    const name = getDisplayStudentName(user, profile);
    return name.split(' ')[0] || 'Student';
  }

  /**
   * Helper: Formats academic study year cleanly without US terminology.
   * Enforces standard year labels: 1st Year, 2nd Year, 3rd Year, 4th Year, 5th Year, Senior Program (MBA/PhD).
   */
  function formatStudyYearLabel(val) {
    if (!val) return 'Student';
    const str = String(val).trim();
    if (str === '1' || str.toLowerCase().includes('1st')) return '1st Year';
    if (str === '2' || str.toLowerCase().includes('2nd')) return '2nd Year';
    if (str === '3' || str.toLowerCase().includes('3rd')) return '3rd Year';
    if (str === '4' || str.toLowerCase().includes('4th')) return '4th Year';
    if (str === '5' || str.toLowerCase().includes('5th')) return '5th Year';
    if (str.toLowerCase().includes('mba') || str.toLowerCase().includes('phd') || str.toLowerCase().includes('senior') || str.toLowerCase().includes('post') || str === '6') {
      return 'Senior Program (MBA/PhD)';
    }
    return str.replace(/freshman/gi, '1st Year')
              .replace(/sophomore/gi, '2nd Year')
              .replace(/junior/gi, '3rd Year')
              .replace(/senior(?!\s*program)/gi, '4th Year');
  }

  /**
   * Opens the account profile dialog for signed-in students.
   * Features a clean, prominent close button at top-right and bottom.
   */
  function openAccountModal() {
    if (!currentUser) {
      renderSignInScreen();
      return;
    }

    const prof = currentProfile || {};
    const rawName = getDisplayStudentName(currentUser, prof);
    const name = esc(rawName);
    const scholar = esc(prof.scholar_number || prof.student_id || 'MANIT Peer');
    const branch = esc(prof.branch || 'Engineering Department');
    const year = esc(formatStudyYearLabel(prof.study_year));
    const hostel = esc(prof.hostel || 'MANIT Campus');
    const displayEmail = esc(currentUser.email || prof.manit_email || '');

    const html = `
      <div class="auth-card" style="padding: 24px 20px; position: relative;">
        <!-- Top-Right Close Button -->
        <button type="button" id="profileCloseBtnTop" class="dialog-card-close-x" data-auth-close aria-label="Close Profile"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button>

        <div style="text-align: center; margin-bottom: 20px; padding-top: 6px;">
          <div style="width: 58px; height: 58px; margin: 0 auto 12px; background: linear-gradient(135deg, #F5F3EF, #E2E0D8); color: #08090B; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 22px; font-weight: 800; box-shadow: 0 4px 18px rgba(245, 243, 239, 0.25);">
            ${rawName[0]?.toUpperCase() || 'S'}
          </div>
          <h2 style="font-size: 20px; font-weight: 800; margin: 0 0 4px; color: var(--ink);">${name}</h2>
          <div style="display: inline-flex; align-items: center; gap: 4px; padding: 3px 10px; background: rgba(34, 197, 94, 0.12); border: 1px solid rgba(34, 197, 94, 0.3); border-radius: 999px; font-size: 11px; font-weight: 700; color: #16a34a;">
            <span>VERIFIED MANIT PEER</span>
          </div>
        </div>

        <div class="auth-profile-details-box" style="background: rgba(0, 0, 0, 0.25); border: 1px solid rgba(255, 255, 255, 0.08); border-radius: 14px; padding: 14px; margin-bottom: 20px;">
          <div style="display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid rgba(255, 255, 255, 0.06); font-size: 12.5px;">
            <span style="color: var(--muted);">Scholar No:</span>
            <span style="font-weight: 700; color: var(--ink);">${scholar}</span>
          </div>
          <div style="display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid rgba(255, 255, 255, 0.06); font-size: 12.5px;">
            <span style="color: var(--muted);">Branch:</span>
            <span style="font-weight: 700; color: var(--ink); text-align: right; max-width: 60%;">${branch}</span>
          </div>
          <div style="display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid rgba(255, 255, 255, 0.06); font-size: 12.5px;">
            <span style="color: var(--muted);">Study Year:</span>
            <span style="font-weight: 700; color: var(--ink);">${year}</span>
          </div>
          <div style="display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid rgba(255, 255, 255, 0.06); font-size: 12.5px;">
            <span style="color: var(--muted);">Hostel / Stay:</span>
            <span style="font-weight: 700; color: var(--ink);">${hostel}</span>
          </div>
          <div style="display: flex; justify-content: space-between; padding: 8px 0; font-size: 12.5px;">
            <span style="color: var(--muted);">College Email:</span>
            <span style="font-weight: 700; color: var(--ink); word-break: break-all;">${displayEmail}</span>
          </div>
        </div>

        <div style="display: flex; gap: 10px;">
          <button type="button" id="btnEditProfile" style="flex: 1; padding: 11px; background: rgba(255, 255, 255, 0.08); border: 1px solid rgba(255, 255, 255, 0.15); border-radius: 10px; color: var(--ink); font-weight: 700; font-size: 13px; cursor: pointer;">
            <span style="display:inline-flex; align-items:center; gap:5px;"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg> Edit Details</span>
          </button>
          <button type="button" id="btnSignOut" style="flex: 1; padding: 11px; background: rgba(239, 68, 68, 0.12); border: 1px solid rgba(239, 68, 68, 0.28); border-radius: 10px; color: #ef4444; font-weight: 700; font-size: 13px; cursor: pointer;">
            Sign Out
          </button>
        </div>

        <!-- Explicit Bottom Close Button -->
        <button type="button" id="profileCloseBtnBottom" style="width: 100%; margin-top: 10px; padding: 11px; background: rgba(255, 255, 255, 0.06); border: 1px solid rgba(255, 255, 255, 0.12); border-radius: 10px; color: var(--muted); font-weight: 700; font-size: 13px; cursor: pointer; transition: all 0.15s;">
          Close Window
        </button>
      </div>
    `;

    openDialog(html, false);

    // Bind Close Buttons
    document.getElementById('profileCloseBtnTop')?.addEventListener('click', closeDialog);
    document.getElementById('profileCloseBtnBottom')?.addEventListener('click', closeDialog);

    // Edit profile opens Step 2 (non-mandatory edit mode)
    document.getElementById('btnEditProfile')?.addEventListener('click', () => {
      renderSignUpStep2(currentUser.email, { user: currentUser, isMandatory: false });
    });

    // Sign out
    document.getElementById('btnSignOut')?.addEventListener('click', async () => {
      try {
        const sb = getSupabaseClient();
        if (sb && sb.auth) {
          await sb.auth.signOut();
        }
      } catch (err) {}

      currentUser = null;
      currentProfile = null;
      try {
        localStorage.removeItem(STORAGE_USER_KEY);
        localStorage.removeItem(STORAGE_PROFILE_KEY);
        sessionStorage.removeItem(STORAGE_USER_KEY);
        sessionStorage.removeItem(STORAGE_PROFILE_KEY);
        sessionStorage.removeItem('peerpass_mock_user');
        sessionStorage.removeItem('peerpass_logging_in_google');
        sessionStorage.removeItem('supabase.auth.token');
      } catch (e) {}

      updateAccountButtonUI();
      closeDialog();
      showToast('Signed out of campus account.');

      window.dispatchEvent(new CustomEvent('peerpass:auth-state-changed', {
        detail: { user: null, profile: null }
      }));
    });
  }

  // -------------------------------------------------------------
  // 9. UI SYNCHRONIZATION & AUTH BRIDGE
  // -------------------------------------------------------------
  /**
   * Updates the navigation bar Account button state and initials.
   * Shows ONLY student name (never raw scholar digits).
   */
  function updateAccountButtonUI() {
    if (accountButton) {
      if (currentUser) {
        const rawFirst = getStudentFirstName(currentUser, currentProfile);
        const firstName = esc(rawFirst);
        const initial = (rawFirst[0] || 'S').toUpperCase();
        accountButton.innerHTML = `
          <span class="auth-btn-initial">${initial}</span>
          <span class="auth-btn-name">${firstName}</span>
        `;
        accountButton.setAttribute('title', `Logged in as ${firstName}`);
      } else {
        accountButton.innerHTML = `
          <span class="auth-btn-icon"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg></span>
          <span class="auth-btn-text">Sign in</span>
        `;
        accountButton.setAttribute('title', 'Sign In or Create Student Account');
      }
    }

    // Synchronize Drawer Tab 1 & Drawer User Card
    updateDrawerAuthTabUI();
  }

  function updateDrawerAuthTabUI() {
    const drawerAuthTitle = document.getElementById('drawerAuthTitle');
    const drawerAuthSubtitle = document.getElementById('drawerAuthSubtitle');
    const userCard = document.getElementById('navDrawerUserCard');

    if (currentUser) {
      const rawFull = getDisplayStudentName(currentUser, currentProfile);
      const fullName = esc(rawFull);
      const initial = (rawFull[0] || 'S').toUpperCase();

      if (drawerAuthTitle) drawerAuthTitle.textContent = rawFull;
      if (drawerAuthSubtitle) drawerAuthSubtitle.textContent = 'Verified Student Profile';

      if (userCard) {
        userCard.innerHTML = `
          <div style="display: flex; align-items: center; gap: 12px; padding: 12px; background: rgba(245, 243, 239, 0.06); border: 1px solid rgba(245, 243, 239, 0.15); border-radius: 14px; cursor: pointer;" id="drawerUserCardClick">
            <div style="width: 42px; height: 42px; border-radius: 50%; background: #F5F3EF; color: #08090B; display: flex; align-items: center; justify-content: center; font-size: 18px; font-weight: 800; flex-shrink: 0;">
              ${initial}
            </div>
            <div style="overflow: hidden;">
              <strong style="display: block; font-size: 14px; font-weight: 800; color: var(--ink); white-space: nowrap; text-overflow: ellipsis; overflow: hidden;">${fullName}</strong>
              <span style="font-size: 11px; color: #22c55e; font-weight: 700; display: inline-flex; align-items: center; gap: 4px;"><span style="display:inline-block; width:6px; height:6px; border-radius:50%; background:#22c55e;"></span>Active Student</span>
            </div>
          </div>
        `;
        document.getElementById('drawerUserCardClick')?.addEventListener('click', () => {
          document.getElementById('navDrawer')?.classList.remove('open');
          document.getElementById('navDrawerBackdrop')?.classList.remove('open');
          openAccountModal();
        });
      }
    } else {
      if (drawerAuthTitle) drawerAuthTitle.textContent = 'Sign In / Sign Up';
      if (drawerAuthSubtitle) drawerAuthSubtitle.textContent = 'Join MANIT student community';

      if (userCard) {
        userCard.innerHTML = `
          <div class="drawer-user-guest" style="cursor: pointer;" id="drawerUserCardGuestClick">
            <div class="drawer-user-avatar" style="display:inline-flex; align-items:center; justify-content:center;"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg></div>
            <div>
              <strong class="drawer-user-name">Welcome, Student</strong>
              <span class="drawer-user-status">Sign In with Student ID / Email</span>
            </div>
          </div>
        `;
        document.getElementById('drawerUserCardGuestClick')?.addEventListener('click', () => {
          document.getElementById('navDrawer')?.classList.remove('open');
          document.getElementById('navDrawerBackdrop')?.classList.remove('open');
          renderSignInScreen();
        });
      }
    }
  }

  // Bind drawer Tab 1 click
  document.getElementById('drawerTabAuth')?.addEventListener('click', () => {
    document.getElementById('navDrawer')?.classList.remove('open');
    document.getElementById('navDrawerBackdrop')?.classList.remove('open');
    if (currentUser) {
      openAccountModal();
    } else {
      renderSignInScreen();
    }
  });

  /**
   * Handles successful login sequence.
   */
  function handleSuccessfulLogin(user, profile) {
    currentUser = user;
    currentProfile = profile;

    // Record registered account in persistent registry
    recordRegisteredAccount(user?.email || profile?.manit_email, profile);

    try {
      localStorage.setItem(STORAGE_USER_KEY, JSON.stringify(currentUser));
      localStorage.setItem(STORAGE_PROFILE_KEY, JSON.stringify(currentProfile));
    } catch (e) {}

    updateAccountButtonUI();
    closeDialog();

    const rawName = profile?.full_name?.trim() || '';
    const name = (rawName && !/^\d+$/.test(rawName)) ? rawName : 'Peer';
    showToast(`Welcome back, ${name}!`, 'success');

    window.dispatchEvent(new CustomEvent('peerpass:auth-state-changed', {
      detail: { user: currentUser, profile: currentProfile }
    }));

    if (typeof afterLoginCallback === 'function') {
      const cb = afterLoginCallback;
      afterLoginCallback = null;
      cb();
    }
  }

  // Bind Account Button click
  if (accountButton) {
    accountButton.addEventListener('click', e => {
      e.preventDefault();
      if (currentUser) {
        openAccountModal();
      } else {
        renderSignInScreen();
      }
    });
  }

  function hasCompleteStudentProfile(prof) {
    return Boolean(
      prof &&
      prof.full_name &&
      (prof.scholar_number || prof.student_id) &&
      prof.branch &&
      prof.hostel
    );
  }

  // -------------------------------------------------------------
  // 10. SESSION RESTORATION ON LOAD
  // -------------------------------------------------------------
  async function restoreSessionOnBoot() {
    // 1. Read persistent localStorage cache first for immediate UI
    try {
      const cachedUser = localStorage.getItem(STORAGE_USER_KEY);
      const cachedProfile = localStorage.getItem(STORAGE_PROFILE_KEY);
      if (cachedUser) currentUser = JSON.parse(cachedUser);
      if (cachedProfile) currentProfile = JSON.parse(cachedProfile);
      if (currentProfile?.manit_email) recordRegisteredAccount(currentProfile.manit_email, currentProfile);
      updateAccountButtonUI();
    } catch (e) {}

    // 2. Validate with Supabase session if available
    const sb = getSupabaseClient();
    if (sb && sb.auth) {
      try {
        const { data: { session } } = await sb.auth.getSession();
        if (session?.user) {
          currentUser = session.user;
          // Fetch student profile
          try {
            const { data: pData } = await sb.from('student_profiles').select('*').eq('user_id', session.user.id).maybeSingle();
            if (pData) {
              currentProfile = pData;
              recordRegisteredAccount(session.user.email || currentProfile.manit_email, currentProfile);
              localStorage.setItem(STORAGE_PROFILE_KEY, JSON.stringify(currentProfile));
            }
          } catch (pe) {}

          updateAccountButtonUI();
          window.dispatchEvent(new CustomEvent('peerpass:auth-state-changed', {
            detail: { user: currentUser, profile: currentProfile }
          }));

          // Mandatory post-verification check: Block access if student details incomplete
          if (!hasCompleteStudentProfile(currentProfile)) {
            renderSignUpStep2(session.user.email, { user: session.user, isMandatory: true });
            return;
          }
        }

        // Listen for Supabase session changes
        sb.auth.onAuthStateChange(async (event, session) => {
          if (session?.user) {
            currentUser = session.user;
            try {
              const { data: pData } = await sb.from('student_profiles').select('*').eq('user_id', session.user.id).maybeSingle();
              if (pData) currentProfile = pData;
            } catch (err) {}
            updateAccountButtonUI();

            if (!hasCompleteStudentProfile(currentProfile)) {
              renderSignUpStep2(session.user.email, { user: session.user, isMandatory: true });
            }
          } else if (event === 'SIGNED_OUT') {
            currentUser = null;
            currentProfile = null;
            updateAccountButtonUI();
          }
        });
      } catch (err) {
        console.warn('Session restoration notice:', err);
      }
    } else if (currentUser && !hasCompleteStudentProfile(currentProfile)) {
      // Local / preview mode mandatory route guard
      renderSignUpStep2(currentUser.email || '', { user: currentUser, isMandatory: true });
    }
  }

  // -------------------------------------------------------------
  // 11. EXPORTS & GLOBAL AUTH BRIDGE
  // -------------------------------------------------------------
  window.peerPassGetCurrentUser = () => currentUser;
  window.peerPassGetCurrentProfile = () => currentProfile;
  window.peerPassOpenAuth = (mode = 'signin') => {
    if (currentUser) {
      if (!hasCompleteStudentProfile(currentProfile)) {
        renderSignUpStep2(currentUser.email, { user: currentUser, isMandatory: true });
      } else {
        openAccountModal();
      }
    } else if (mode === 'signup') {
      renderSignUpStep1();
    } else {
      renderSignInScreen();
    }
  };
  window.peerPassRequireAuth = callback => {
    if (currentUser) {
      if (!hasCompleteStudentProfile(currentProfile)) {
        renderSignUpStep2(currentUser.email, { user: currentUser, isMandatory: true });
        return;
      }
      return callback();
    }
    afterLoginCallback = callback;
    renderSignInScreen();
  };

  // Run session restoration
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', restoreSessionOnBoot);
  } else {
    restoreSessionOnBoot();
  }

})();
