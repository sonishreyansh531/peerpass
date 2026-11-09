// PeerPass Campus Auth Module (Local, fast & resilient)
const getCreateClient = () => window.supabase?.createClient || (typeof createClient !== 'undefined' ? createClient : null);

// Safe configuration loaded from supabase-config.js
const DOMAIN = 'stu.manit.ac.in';
const URL = window.PEERPASS_SUPABASE_URL || '';
const KEY = window.PEERPASS_SUPABASE_PUBLISHABLE_KEY || '';
const createClientFn = getCreateClient();
const configured = Boolean(URL && KEY && !KEY.includes('PASTE_') && typeof createClientFn === 'function');
let supabase = null;
if (configured) {
  try {
    supabase = createClientFn(URL, KEY);
  } catch (err) {
    console.warn('Supabase client init warning:', err);
  }
}

// Global PeerPass Auth Bridge — Always defined early so app.js and buttons never stall
window.peerPassSupabase = supabase;
window.peerPassGetCurrentUser = () => currentUser;
window.peerPassGetCurrentProfile = () => currentProfile;
window.peerPassOpenAuth = (mode = 'signin') => {
  if (currentUser) {
    openAccountModal();
  } else {
    renderAuthScreen(mode);
  }
};
window.peerPassRequireAuth = callback => {
  if (currentUser) return callback();
  afterLoginCallback = callback;
  renderAuthScreen('signin');
};

// DOM Elements
const dialog = document.getElementById('appDialog');
const content = document.getElementById('dialogContent');
const accountButton = document.getElementById('accountButton');

// State
let currentUser = null;
let currentProfile = null;
let currentMode = 'signin'; // 'signin' | 'signup' | 'otp' | 'forgot' | 'profile' | 'account'
let signinMethod = 'password'; // 'password' | 'otp'
let pendingEmail = '';
let pendingOtpType = 'email';
let pendingProfile = null;
let selectedYear = 1;
let afterLoginCallback = null;

// Helpers
function esc(value = '') {
  return String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function isCollegeEmail(value) {
  const email = String(value || '').trim().toLowerCase();
  // Strongly recommend MANIT college email, while also allowing test accounts
  return /^[^@\s]+@stu\.manit\.ac\.in$/.test(email);
}

function showModal(html) {
  dialog.classList.add('is-auth-mode');
  content.innerHTML = html;
  if (!dialog.open) dialog.showModal();
  bindInteractiveEffects();
}

function closeModal() {
  dialog.close();
  dialog.classList.remove('is-auth-mode');
}

// Interactive 3D tilt & soundless animations
function bindInteractiveEffects() {
  const card = content.querySelector('.auth-card');
  if (!card) return;

  // Add 3D card tilt on mousemove (desktop)
  if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
    card.addEventListener('mousemove', e => {
      const rect = card.getBoundingClientRect();
      const x = e.clientX - rect.left - rect.width / 2;
      const y = e.clientY - rect.top - rect.height / 2;
      const rotateX = (-y / rect.height) * 6;
      const rotateY = (x / rect.width) * 6;
      card.style.transform = `perspective(1000px) rotateX(${rotateX.toFixed(2)}deg) rotateY(${rotateY.toFixed(2)}deg) translateY(-2px)`;
    });
    card.addEventListener('mouseleave', () => {
      card.style.transform = 'perspective(1000px) rotateX(0deg) rotateY(0deg) translateY(0)';
    });
  }

  // Bind close buttons
  card.querySelectorAll('[data-auth-close]').forEach(btn => {
    btn.addEventListener('click', closeModal);
  });
}

// Particle Confetti Burst on Success
function triggerConfetti() {
  let canvas = document.getElementById('authConfettiCanvas');
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.id = 'authConfettiCanvas';
    document.body.appendChild(canvas);
  }
  const ctx = canvas.getContext('2d');
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  canvas.style.position = 'fixed';
  canvas.style.top = '0';
  canvas.style.left = '0';
  canvas.style.pointerEvents = 'none';
  canvas.style.zIndex = '99999';

  const particles = [];
  const colors = ['#10b981', '#059669', '#f59e0b', '#3b82f6', '#ec4899', '#ffffff'];
  for (let i = 0; i < 75; i++) {
    particles.push({
      x: window.innerWidth / 2,
      y: window.innerHeight / 2 - 40,
      vx: (Math.random() - 0.5) * 16,
      vy: (Math.random() - 0.7) * 18,
      size: Math.random() * 8 + 4,
      color: colors[Math.floor(Math.random() * colors.length)],
      alpha: 1,
      rotation: Math.random() * 360,
      vRot: (Math.random() - 0.5) * 10
    });
  }

  let animationFrame;
  function render() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    let alive = false;
    particles.forEach(p => {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.45; // gravity
      p.vx *= 0.98;
      p.rotation += p.vRot;
      p.alpha -= 0.015;
      if (p.alpha > 0) {
        alive = true;
        ctx.save();
        ctx.globalAlpha = Math.max(p.alpha, 0);
        ctx.translate(p.x, p.y);
        ctx.rotate((p.rotation * Math.PI) / 180);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.7);
        ctx.restore();
      }
    });

    if (alive) {
      animationFrame = requestAnimationFrame(render);
    } else {
      cancelAnimationFrame(animationFrame);
      canvas.remove();
    }
  }
  render();
}

// Toast Notifications
function toast(message, type = 'info') {
  let container = document.querySelector('.pp-toast-container');
  if (!container) {
    container = document.createElement('div');
    container.className = 'pp-toast-container';
    document.body.appendChild(container);
  }
  const el = document.createElement('div');
  el.className = `pp-toast ${type}`;
  el.innerHTML = `<span>${type === 'success' ? '✓' : type === 'error' ? '✕' : '✦'}</span><span>${esc(message)}</span>`;
  container.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateY(10px) scale(0.95)';
    el.style.transition = 'all 0.25s ease';
    setTimeout(() => el.remove(), 250);
  }, 3200);
}

// Error alert helper
function displayAlert(message, type = 'error') {
  const container = content.querySelector('.auth-alert-placeholder');
  if (!container) return;
  if (!message) {
    container.innerHTML = '';
    return;
  }
  container.innerHTML = `
    <div class="auth-alert ${type}">
      <svg class="auth-alert-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        ${type === 'error'
          ? '<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>'
          : '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>'}
      </svg>
      <div>${esc(message)}</div>
    </div>
  `;
}

// Header with animated logo and badges
function renderAuthHeader(title, subtitle) {
  return `
    <div class="auth-header">
      <div class="auth-brand-badge">
        <div class="auth-logo-symbol">
          <svg viewBox="0 0 32 32" fill="none" style="width:32px; height:32px;">
            <defs>
              <linearGradient id="ppAuthLogoGrad" x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
                <stop stop-color="#ff7828"/>
                <stop offset="1" stop-color="#e55300"/>
              </linearGradient>
            </defs>
            <rect width="32" height="32" rx="9" fill="url(#ppAuthLogoGrad)"/>
            <path d="M9.5 22.5V9.5H16.8C19.5 9.5 21.8 11.5 21.8 14.2C21.8 16.9 19.5 18.9 16.8 18.9H13.8" stroke="white" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
            <circle cx="16.5" cy="14.2" r="2.2" fill="#ffd8bf"/>
            <path d="M9.5 16.2H15.5" stroke="white" stroke-width="2.1" stroke-linecap="round"/>
            <path d="M19 19.5L22.2 22.7L19 25.9" stroke="#ffd8bf" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </div>
        <div class="auth-brand-text-col">
          <span class="auth-brand-name">peerpass</span>
          <span class="auth-brand-by">made by team <strong>Zeficates</strong></span>
        </div>
      </div>
      <div class="auth-campus-pill">
        <span class="pulse-beacon"></span>
        MANIT BHOPAL CAMPUS · SECURE ACCESS
      </div>

      <div class="auth-zeficates-badge-row">
        <div class="auth-zef-brand-left">
          <img src="assets/zeficates-logo.jpg" alt="Zeficates" class="auth-zef-eagle-mini">
          <div class="auth-zef-text-block">
            <span class="auth-zef-parent-kicker">PARENT COMPANY PLATFORM</span>
            <span class="auth-zef-parent-title">Z E F I C A T E S</span>
          </div>
        </div>
        <span class="auth-zef-status-pill">🛡️ Verified Trust</span>
      </div>

      <h2 class="auth-title">${title}</h2>
      <p class="auth-subtitle">${subtitle}</p>
    </div>
  `;
}

// Google OAuth Button
function renderGoogleButton(isSignup = false) {
  return `
    <button class="google-auth-btn-lux" type="button" id="googleAuthBtn">
      <svg class="google-icon-svg" viewBox="0 0 24 24">
        <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
        <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
        <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
        <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
      </svg>
      <span>${isSignup ? 'Sign up with Google' : 'Continue with Google'}</span>
    </button>
  `;
}

// Segmented tab control
function renderTabs(active = 'signin') {
  return `
    <div class="auth-tabs-segmented" data-active="${active}">
      <div class="auth-tab-indicator"></div>
      <button type="button" class="auth-tab-btn ${active === 'signin' ? 'active' : ''}" data-tab="signin">
        <span>✦</span> Sign In
      </button>
      <button type="button" class="auth-tab-btn ${active === 'signup' ? 'active' : ''}" data-tab="signup">
        <span>✳</span> Create Account
      </button>
    </div>
  `;
}

// -------------------------------------------------------------
// Screen: Sign In & Sign Up
// -------------------------------------------------------------
function renderAuthScreen(mode = 'signin', errorMessage = '') {
  currentMode = mode;
  const isSignup = mode === 'signup';

  const html = `
    <div class="auth-card">
      <div class="auth-glow-orb auth-glow-orb-1"></div>
      <div class="auth-glow-orb auth-glow-orb-2"></div>
      <button class="dialog-close" type="button" data-auth-close aria-label="Close modal">✕</button>

      <div class="auth-inner">
        ${renderAuthHeader(
          isSignup ? 'Join Your Campus Hub.' : 'Welcome Back, Peer.',
          isSignup
            ? 'Sign up to borrow semester essentials, share gear, and connect with verified MANIT peers.'
            : 'Access your campus listings, borrowings, and trusted PeerPass student community.'
        )}

        ${renderTabs(mode)}

        <div class="auth-alert-placeholder"></div>

        ${renderGoogleButton(isSignup)}

        <div class="auth-divider-lux">
          <span>or continue with email</span>
        </div>

        <form class="auth-form-lux" id="authForm" novalidate>
          ${isSignup ? renderSignupFields() : renderSigninFields()}
        </form>

        <div class="auth-parent-modal-footer">
          <img src="assets/zeficates-logo.jpg" alt="Zeficates" class="auth-parent-footer-logo">
          <div class="auth-parent-footer-text">
            PeerPass is an official campus initiative by team <strong>Zeficates</strong>. Student credentials &amp; handovers are safeguarded by the Zeficates Trust Shield protocol.
          </div>
        </div>
      </div>
    </div>
  `;

  showModal(html);
  if (errorMessage) displayAlert(errorMessage, 'error');

  // Bind Tab Switching
  content.querySelectorAll('[data-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      renderAuthScreen(btn.dataset.tab);
    });
  });

  // Bind Google OAuth
  const googleBtn = document.getElementById('googleAuthBtn');
  if (googleBtn) {
    googleBtn.addEventListener('click', handleGoogleAuth);
  }

  // Bind Form Submission
  const form = document.getElementById('authForm');
  if (form) {
    form.addEventListener('submit', isSignup ? handleSignupSubmit : handleSigninSubmit);
  }

  // Bind interactive elements (domain autofill, password toggle, year pills, password strength)
  bindFormInteractions(isSignup);
}

// Sign In Fields
function renderSigninFields() {
  if (signinMethod === 'otp') {
    return `
      <div class="auth-field">
        <label class="auth-label" for="signinEmail">
          <span>MANIT Student Email</span>
          <span class="auth-label-hint">@stu.manit.ac.in</span>
        </label>
        <div class="auth-input-wrap">
          <svg class="auth-input-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>
          </svg>
          <input class="auth-input" id="signinEmail" name="email" type="email" autocomplete="email" required placeholder="scholar@stu.manit.ac.in" value="${esc(pendingEmail)}">
        </div>
        <button type="button" class="domain-quick-chip" id="autoAppendDomain">
          <span>＋</span> Add @stu.manit.ac.in
        </button>
      </div>

      <button class="auth-btn-primary" type="submit" id="submitBtn">
        <span>Email Me a One-Time Code</span>
        <span class="auth-btn-arrow">→</span>
      </button>

      <div class="auth-switch-row" style="justify-content: center; margin-top: 10px;">
        <button type="button" class="auth-switch-link" id="toggleSigninMethod">
          Prefer password? Sign in with password instead
        </button>
      </div>
    `;
  }

  return `
    <div class="auth-field">
      <label class="auth-label" for="signinEmail">
        <span>MANIT Student Email</span>
        <span class="auth-label-hint">@stu.manit.ac.in</span>
      </label>
      <div class="auth-input-wrap">
        <svg class="auth-input-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>
        </svg>
        <input class="auth-input" id="signinEmail" name="email" type="email" autocomplete="email" required placeholder="scholar@stu.manit.ac.in" value="${esc(pendingEmail)}">
      </div>
      <button type="button" class="domain-quick-chip" id="autoAppendDomain">
        <span>＋</span> Add @stu.manit.ac.in
      </button>
    </div>

    <div class="auth-field">
      <div class="auth-label">
        <label for="signinPassword">Password</label>
        <button type="button" class="auth-switch-link" id="forgotPwdLink">Forgot password?</button>
      </div>
      <div class="auth-input-wrap">
        <svg class="auth-input-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>
        </svg>
        <input class="auth-input" id="signinPassword" name="password" type="password" autocomplete="current-password" required placeholder="Enter your password">
        <button type="button" class="auth-pwd-toggle" data-target="signinPassword" aria-label="Toggle password view">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>
          </svg>
        </button>
      </div>
    </div>

    <button class="auth-btn-primary" type="submit" id="submitBtn">
      <span>Sign In to PeerPass</span>
      <span class="auth-btn-arrow">→</span>
    </button>

    <div class="auth-switch-row" style="justify-content: center; margin-top: 10px;">
      <button type="button" class="auth-switch-link" id="toggleSigninMethod">
        Prefer passwordless? Send a one-time email code
      </button>
    </div>
  `;
}

// Sign Up Fields
function renderSignupFields() {
  return `
    <div class="auth-field">
      <label class="auth-label" for="signupName">Full Name (as per MANIT records)</label>
      <div class="auth-input-wrap">
        <svg class="auth-input-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>
        </svg>
        <input class="auth-input" id="signupName" name="full_name" type="text" autocomplete="name" required placeholder="e.g. Aarav Sharma">
      </div>
    </div>

    <div class="auth-field">
      <label class="auth-label" for="signupEmail">
        <span>College Student Email</span>
        <span class="auth-label-hint">Official @stu.manit.ac.in</span>
      </label>
      <div class="auth-input-wrap">
        <svg class="auth-input-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>
        </svg>
        <input class="auth-input" id="signupEmail" name="email" type="email" autocomplete="email" required placeholder="scholar@stu.manit.ac.in" value="${esc(pendingEmail)}">
      </div>
      <button type="button" class="domain-quick-chip" id="autoAppendDomain">
        <span>＋</span> Add @stu.manit.ac.in
      </button>
    </div>

    <div class="auth-field">
      <label class="auth-label" for="signupPassword">Create Password</label>
      <div class="auth-input-wrap">
        <svg class="auth-input-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>
        </svg>
        <input class="auth-input" id="signupPassword" name="password" type="password" autocomplete="new-password" required placeholder="At least 6 characters">
        <button type="button" class="auth-pwd-toggle" data-target="signupPassword" aria-label="Toggle password view">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>
          </svg>
        </button>
      </div>
      <div class="pwd-strength-container" id="pwdStrengthBox">
        <div class="pwd-strength-bars">
          <div class="pwd-bar" id="bar1"></div>
          <div class="pwd-bar" id="bar2"></div>
          <div class="pwd-bar" id="bar3"></div>
          <div class="pwd-bar" id="bar4"></div>
        </div>
        <div class="pwd-strength-hints">
          <span class="pwd-strength-text" id="pwdStrengthText">Enter a secure password</span>
          <span id="pwdLengthHint">6+ chars required</span>
        </div>
      </div>
    </div>

    <div class="auth-field-row">
      <div class="auth-field">
        <label class="auth-label" for="signupId">College ID / Roll No</label>
        <div class="auth-input-wrap">
          <input class="auth-input no-icon" id="signupId" name="student_id" required placeholder="e.g. 211112045">
        </div>
      </div>
      <div class="auth-field">
        <label class="auth-label" for="signupBranch">Department / Branch</label>
        <select class="auth-select" id="signupBranch" name="branch" required>
          <option value="">Select branch</option>
          <option value="Computer Science">Computer Science & Engg</option>
          <option value="Electronics & Comm">Electronics & Comm</option>
          <option value="Electrical">Electrical Engg</option>
          <option value="Mechanical">Mechanical Engg</option>
          <option value="Civil">Civil Engg</option>
          <option value="Chemical">Chemical Engg</option>
          <option value="Architecture">Architecture & Planning</option>
          <option value="Materials Sci">Materials & Met. Engg</option>
          <option value="MBA / MCA">Management / MCA</option>
          <option value="Other">Other Department</option>
        </select>
      </div>
    </div>

    <div class="auth-field">
      <label class="auth-label">Year of Study</label>
      <div class="year-pills-grid" id="yearPills">
        <button type="button" class="year-pill-btn active" data-year="1">1st Yr</button>
        <button type="button" class="year-pill-btn" data-year="2">2nd Yr</button>
        <button type="button" class="year-pill-btn" data-year="3">3rd Yr</button>
        <button type="button" class="year-pill-btn" data-year="4">4th Yr</button>
        <button type="button" class="year-pill-btn" data-year="5">5th+</button>
      </div>
      <input type="hidden" name="study_year" id="studyYearInput" value="1">
    </div>

    <div class="auth-field">
      <label class="auth-label" for="signupHostel">
        <span>Hostel or Residence</span>
        <span class="auth-label-hint">Optional</span>
      </label>
      <div class="auth-input-wrap">
        <input class="auth-input no-icon" id="signupHostel" name="hostel" placeholder="e.g. Hostel 7, Hostel 10, Day Scholar">
      </div>
    </div>

    <button class="auth-btn-primary" type="submit" id="submitBtn">
      <span>Create Student Account</span>
      <span class="auth-btn-arrow">→</span>
    </button>
  `;
}

// Bind live interactions for fields
function bindFormInteractions(isSignup) {
  // Domain quick autofill
  const domainChip = document.getElementById('autoAppendDomain');
  if (domainChip) {
    domainChip.addEventListener('click', () => {
      const emailInput = document.querySelector('input[type="email"]');
      if (emailInput) {
        let val = emailInput.value.trim();
        if (!val.includes('@')) {
          emailInput.value = val ? `${val}@${DOMAIN}` : `@${DOMAIN}`;
        } else {
          const userPart = val.split('@')[0];
          emailInput.value = `${userPart}@${DOMAIN}`;
        }
        emailInput.focus();
      }
    });
  }

  // Password toggle
  content.querySelectorAll('.auth-pwd-toggle').forEach(btn => {
    btn.addEventListener('click', () => {
      const input = document.getElementById(btn.dataset.target);
      if (!input) return;
      const isPwd = input.type === 'password';
      input.type = isPwd ? 'text' : 'password';
      btn.innerHTML = isPwd
        ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" y1="2" x2="22" y2="22"/></svg>`
        : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>`;
    });
  });

  // Switch between password / OTP for signin
  const toggleMethodBtn = document.getElementById('toggleSigninMethod');
  if (toggleMethodBtn) {
    toggleMethodBtn.addEventListener('click', () => {
      signinMethod = signinMethod === 'password' ? 'otp' : 'password';
      renderAuthScreen('signin');
    });
  }

  // Forgot password link
  const forgotLink = document.getElementById('forgotPwdLink');
  if (forgotLink) {
    forgotLink.addEventListener('click', renderForgotPasswordScreen);
  }

  // Sign up specifics: Password strength & Year pills
  if (isSignup) {
    const pwdInput = document.getElementById('signupPassword');
    if (pwdInput) {
      pwdInput.addEventListener('input', () => {
        updatePasswordStrength(pwdInput.value);
      });
    }

    const yearPills = document.querySelectorAll('.year-pill-btn');
    const yearInput = document.getElementById('studyYearInput');
    yearPills.forEach(pill => {
      pill.addEventListener('click', () => {
        yearPills.forEach(p => p.classList.remove('active'));
        pill.classList.add('active');
        selectedYear = Number(pill.dataset.year) || 1;
        if (yearInput) yearInput.value = selectedYear;
      });
    });
  }
}

// Password strength calculation
function updatePasswordStrength(val) {
  let score = 0;
  if (!val) {
    resetStrengthBars();
    return;
  }
  if (val.length >= 6) score++;
  if (val.length >= 8) score++;
  if (/[0-9]/.test(val)) score++;
  if (/[A-Z]/.test(val) || /[^A-Za-z0-9]/.test(val)) score++;

  const textEl = document.getElementById('pwdStrengthText');
  const labels = ['Weak', 'Fair', 'Good', 'Strong'];
  const barColors = ['active-1', 'active-2', 'active-3', 'active-4'];

  for (let i = 1; i <= 4; i++) {
    const bar = document.getElementById(`bar${i}`);
    if (bar) {
      bar.className = 'pwd-bar';
      if (i <= score) {
        bar.classList.add(barColors[score - 1] || 'active-1');
      }
    }
  }

  if (textEl) {
    textEl.textContent = score > 0 ? `${labels[score - 1]} password` : 'Enter password';
    textEl.className = `pwd-strength-text strength-${score}`;
  }
}

function resetStrengthBars() {
  for (let i = 1; i <= 4; i++) {
    const bar = document.getElementById(`bar${i}`);
    if (bar) bar.className = 'pwd-bar';
  }
  const textEl = document.getElementById('pwdStrengthText');
  if (textEl) {
    textEl.textContent = 'Enter a secure password';
    textEl.className = 'pwd-strength-text';
  }
}

// -------------------------------------------------------------
// Authentication Actions
// -------------------------------------------------------------

// Sign In Submit Handler
async function handleSigninSubmit(e) {
  e.preventDefault();
  displayAlert('', 'info');
  const form = e.currentTarget;
  const email = String(form.querySelector('input[name="email"]')?.value || '').trim().toLowerCase();

  if (!email) {
    displayAlert('Please enter your student email address.');
    return;
  }

  pendingEmail = email;
  const submitBtn = document.getElementById('submitBtn');

  if (signinMethod === 'otp') {
    // Email OTP Flow
    setButtonLoading(submitBtn, 'Sending code…');
    if (!configured) {
      setTimeout(() => {
        setButtonLoading(submitBtn, null);
        otpScreen('email');
      }, 600);
      return;
    }

    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: true, emailRedirectTo: window.location.href.split('#')[0] }
    });

    setButtonLoading(submitBtn, null);
    if (error) {
      displayAlert(friendlyError(error));
    } else {
      pendingOtpType = 'email';
      otpScreen('email');
    }
    return;
  }

  // Password Sign In Flow
  const password = String(form.querySelector('input[name="password"]')?.value || '');
  if (!password) {
    displayAlert('Please enter your password.');
    return;
  }

  setButtonLoading(submitBtn, 'Signing in…');

  if (!configured) {
    setTimeout(() => {
      setButtonLoading(submitBtn, null);
      mockSuccessfulLogin(email);
    }, 700);
    return;
  }

  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  setButtonLoading(submitBtn, null);

  if (error) {
    displayAlert(friendlyError(error));
    return;
  }

  handleSuccessfulAuth(data.user);
}

// Sign Up Submit Handler
async function handleSignupSubmit(e) {
  e.preventDefault();
  displayAlert('', 'info');
  const form = e.currentTarget;
  const fullName = String(form.querySelector('input[name="full_name"]')?.value || '').trim();
  const email = String(form.querySelector('input[name="email"]')?.value || '').trim().toLowerCase();
  const password = String(form.querySelector('input[name="password"]')?.value || '');
  const studentId = String(form.querySelector('input[name="student_id"]')?.value || '').trim();
  const branch = String(form.querySelector('select[name="branch"]')?.value || '').trim();
  const studyYear = selectedYear;
  const hostel = String(form.querySelector('input[name="hostel"]')?.value || '').trim();

  // Validations
  if (!fullName) return displayAlert('Please enter your full name as recorded by MANIT.');
  if (!email) return displayAlert('Please enter your student email address.');
  if (password.length < 6) return displayAlert('Password must be at least 6 characters long.');
  if (!studentId) return displayAlert('Please provide your official college ID / roll number.');
  if (!branch) return displayAlert('Please select your branch / department.');

  pendingEmail = email;
  pendingProfile = {
    full_name: fullName,
    student_id: studentId,
    branch,
    study_year: studyYear,
    hostel: hostel || null
  };

  const submitBtn = document.getElementById('submitBtn');
  setButtonLoading(submitBtn, 'Creating account…');

  if (!configured) {
    setTimeout(() => {
      setButtonLoading(submitBtn, null);
      mockSuccessfulLogin(email, pendingProfile);
    }, 800);
    return;
  }

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: pendingProfile,
      emailRedirectTo: window.location.href.split('#')[0]
    }
  });

  setButtonLoading(submitBtn, null);

  if (error) {
    displayAlert(friendlyError(error));
    return;
  }

  if (data?.user && !data.session) {
    // Email confirmation required or OTP sent
    pendingOtpType = 'signup';
    otpScreen('signup', 'Account created! Please enter the 6-digit confirmation code sent to your student inbox.');
    return;
  }

  if (data?.user) {
    // User signed up and logged in immediately
    await saveProfileFallback(data.user.id, pendingProfile);
    handleSuccessfulAuth(data.user, pendingProfile);
  }
}

// Google OAuth Handler
async function handleGoogleAuth() {
  displayAlert('', 'info');
  const isSignup = currentMode === 'signup';
  const btn = document.getElementById('googleAuthBtn');

  if (!configured) {
    toast('Supabase publishable key not set. Using preview mode.', 'info');
    sessionStorage.setItem('peerpass_logging_in_google', 'true');
    mockSuccessfulLogin(`student_${Date.now().toString().slice(-4)}@stu.manit.ac.in`, {
      full_name: 'Campus Scholar',
      student_id: '',
      branch: 'Computer Science',
      study_year: 2,
      hostel: ''
    });
    return;
  }

  setButtonLoading(btn, 'Connecting to Google…');
  sessionStorage.setItem('peerpass_logging_in_google', 'true');

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: window.location.origin + window.location.pathname,
      queryParams: {
        prompt: 'select_account'
      }
    }
  });

  if (error) {
    setButtonLoading(btn, null);
    if (error.message && error.message.includes('provider is not enabled')) {
      displayAlert('Google Sign-in is not yet enabled in the Supabase Dashboard. You can enable it in Authentication → Providers → Google or sign in using Email & Password below.');
    } else {
      displayAlert(friendlyError(error));
    }
  }
}

// Button loading state toggle
function setButtonLoading(btn, loadingText) {
  if (!btn) return;
  if (loadingText) {
    btn.dataset.origHtml = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = `<span class="auth-spinner"></span> <span>${loadingText}</span>`;
  } else {
    btn.disabled = false;
    if (btn.dataset.origHtml) btn.innerHTML = btn.dataset.origHtml;
  }
}

// -------------------------------------------------------------
// OTP Screen
// -------------------------------------------------------------
function otpScreen(source = 'email', notice = '') {
  const isGoogle = source === 'google';
  const html = `
    <div class="auth-card">
      <div class="auth-glow-orb auth-glow-orb-1"></div>
      <button class="dialog-close" type="button" data-auth-close aria-label="Close modal">✕</button>

      <div class="auth-inner">
        ${renderAuthHeader(
          'Verify Your Identity.',
          notice || `We sent a 6-digit confirmation code to <strong>${esc(pendingEmail)}</strong>. Enter it below to continue.`
        )}

        <div class="auth-alert-placeholder"></div>

        <form class="auth-form-lux" id="otpForm">
          <div class="otp-input-container">
            <input class="otp-token-input" name="token" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required placeholder="000000" autofocus>
          </div>

          <button class="auth-btn-primary" type="submit" id="submitBtn">
            <span>Verify &amp; Enter Campus</span>
            <span class="auth-btn-arrow">→</span>
          </button>
        </form>

        <div class="auth-switch-row" style="margin-top: 18px; justify-content: space-around;">
          <button type="button" class="auth-switch-link" id="resendCodeBtn">✦ Resend new code</button>
          <button type="button" class="auth-switch-link" id="backToSignInBtn">← Use different email</button>
        </div>
      </div>
    </div>
  `;

  showModal(html);

  const otpForm = document.getElementById('otpForm');
  if (otpForm) {
    otpForm.addEventListener('submit', handleOtpVerify);
  }

  const resendBtn = document.getElementById('resendCodeBtn');
  if (resendBtn) {
    resendBtn.addEventListener('click', async () => {
      if (!configured) {
        toast('Preview mode: fresh code sent!');
        return;
      }
      setButtonLoading(resendBtn, 'Sending…');
      const res = await supabase.auth.resend({ type: pendingOtpType, email: pendingEmail });
      setButtonLoading(resendBtn, null);
      if (res.error) displayAlert(friendlyError(res.error));
      else toast('A fresh code has been sent to your inbox!', 'success');
    });
  }

  const backBtn = document.getElementById('backToSignInBtn');
  if (backBtn) {
    backBtn.addEventListener('click', () => renderAuthScreen('signin'));
  }
}

async function handleOtpVerify(e) {
  e.preventDefault();
  displayAlert('', 'info');
  const token = String(new FormData(e.currentTarget).get('token') || '').trim();
  if (token.length !== 6) {
    displayAlert('Please enter the full 6-digit verification code.');
    return;
  }

  const submitBtn = document.getElementById('submitBtn');
  setButtonLoading(submitBtn, 'Verifying code…');

  if (!configured) {
    setTimeout(() => {
      setButtonLoading(submitBtn, null);
      mockSuccessfulLogin(pendingEmail, pendingProfile);
    }, 600);
    return;
  }

  const { data, error } = await supabase.auth.verifyOtp({
    email: pendingEmail,
    token,
    type: pendingOtpType
  });

  setButtonLoading(submitBtn, null);

  if (error) {
    displayAlert(friendlyError(error));
    return;
  }

  if (data?.user) {
    if (pendingProfile) {
      await saveProfileFallback(data.user.id, pendingProfile);
    }
    handleSuccessfulAuth(data.user, pendingProfile);
  }
}

// -------------------------------------------------------------
// Forgot Password Screen
// -------------------------------------------------------------
function renderForgotPasswordScreen() {
  const html = `
    <div class="auth-card">
      <div class="auth-glow-orb auth-glow-orb-1"></div>
      <button class="dialog-close" type="button" data-auth-close aria-label="Close modal">✕</button>

      <div class="auth-inner">
        ${renderAuthHeader(
          'Reset Your Password.',
          'Enter your registered student email and we will send you a secure link to reset your password.'
        )}

        <div class="auth-alert-placeholder"></div>

        <form class="auth-form-lux" id="resetPwdForm">
          <div class="auth-field">
            <label class="auth-label" for="resetEmail">MANIT Student Email</label>
            <div class="auth-input-wrap">
              <svg class="auth-input-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>
              </svg>
              <input class="auth-input" id="resetEmail" name="email" type="email" required placeholder="scholar@stu.manit.ac.in" value="${esc(pendingEmail)}">
            </div>
          </div>

          <button class="auth-btn-primary" type="submit" id="submitBtn">
            <span>Send Reset Instructions</span>
            <span class="auth-btn-arrow">→</span>
          </button>
        </form>

        <div class="auth-switch-row" style="justify-content: center; margin-top: 14px;">
          <button type="button" class="auth-switch-link" id="backToSignInLink">
            ← Back to Sign In
          </button>
        </div>
      </div>
    </div>
  `;

  showModal(html);

  const form = document.getElementById('resetPwdForm');
  if (form) {
    form.addEventListener('submit', async ev => {
      ev.preventDefault();
      const email = String(form.querySelector('input[name="email"]')?.value || '').trim().toLowerCase();
      if (!email) return displayAlert('Please enter your email.');

      const submitBtn = document.getElementById('submitBtn');
      setButtonLoading(submitBtn, 'Sending reset email…');

      if (!configured) {
        setTimeout(() => {
          setButtonLoading(submitBtn, null);
          toast('Reset email instructions sent!', 'success');
          renderAuthScreen('signin');
        }, 700);
        return;
      }

      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: window.location.href.split('#')[0]
      });

      setButtonLoading(submitBtn, null);
      if (error) {
        displayAlert(friendlyError(error));
      } else {
        toast('Password reset link sent to your student email!', 'success');
        renderAuthScreen('signin');
      }
    });
  }

  const backLink = document.getElementById('backToSignInLink');
  if (backLink) {
    backLink.addEventListener('click', () => renderAuthScreen('signin'));
  }
}

// -------------------------------------------------------------
// Screen: Student Profile / My Account
// -------------------------------------------------------------
async function openAccountModal() {
  if (!currentUser) {
    renderAuthScreen('signin');
    return;
  }

  // Load latest profile
  const profile = currentProfile || (await loadProfile(currentUser.id)) || {};
  const initials = (profile.full_name || currentUser.email || 'P')
    .split(' ')
    .map(p => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const html = `
    <div class="auth-card">
      <div class="auth-glow-orb auth-glow-orb-1"></div>
      <button class="dialog-close" type="button" data-auth-close aria-label="Close modal">✕</button>

      <div class="auth-inner">
        ${renderAuthHeader('Campus Student ID', 'Your verified PeerPass community credential.')}

          <div class="student-id-card">
            <div class="id-card-top">
              <div class="id-card-zef-header">
                <img src="assets/zeficates-logo.jpg" alt="Zeficates" class="id-card-zef-logo">
                <span class="id-card-college">ZEFICATES STUDENT PASS · MANIT BHOPAL</span>
              </div>
              <div class="id-card-chip"></div>
            </div>
          <div class="id-card-body">
            <div class="id-card-avatar">${initials}</div>
            <div class="id-card-info">
              <h3 class="id-card-name">${esc(profile.full_name || 'Campus Student')}</h3>
              <p class="id-card-meta">${esc(currentUser.email)}</p>
              <div class="id-card-tags">
                <span class="id-badge verified">✓ Verified Student</span>
                <span class="id-badge">${esc(profile.branch || 'MANIT')}</span>
                <span class="id-badge">${profile.study_year ? `${profile.study_year}th Year` : 'Student'}</span>
              </div>
            </div>
          </div>
          <div class="id-card-stats">
            <div>
              <div class="id-stat-num">${profile.student_id ? esc(profile.student_id) : '—'}</div>
              <div class="id-stat-label">Scholar ID</div>
            </div>
            <div>
              <div class="id-stat-num">4.9 ★</div>
              <div class="id-stat-label">Trust Score</div>
            </div>
            <div>
              <div class="id-stat-num">120 ✦</div>
              <div class="id-stat-label">Credits</div>
            </div>
          </div>
        </div>

        <div class="account-actions-grid" style="grid-template-columns: 1fr 1fr; gap: 8px;">
          <button type="button" class="account-action-btn" id="actList">
            <span class="account-action-icon">＋</span>
            <span>List an Item</span>
          </button>
          <button type="button" class="account-action-btn" id="actMyListings">
            <span class="account-action-icon">↗</span>
            <span>My Listings</span>
          </button>
          <button type="button" class="account-action-btn" id="actBookings">
            <span class="account-action-icon">▣</span>
            <span>My Bookings</span>
          </button>
          <button type="button" class="account-action-btn" id="actEditProfile">
            <span class="account-action-icon">✏️</span>
            <span>Edit Profile</span>
          </button>
        </div>

        <button type="button" class="auth-btn-signout" id="signOutBtn">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>
          </svg>
          <span>Sign Out of PeerPass</span>
        </button>
      </div>
    </div>
  `;

  showModal(html);

  // Bind actions
  document.getElementById('actList')?.addEventListener('click', () => {
    closeModal();
    document.getElementById('listItemButton')?.click();
  });

  document.getElementById('actMyListings')?.addEventListener('click', () => {
    closeModal();
    document.getElementById('myListings')?.click();
  });

  document.getElementById('actBookings')?.addEventListener('click', () => {
    closeModal();
    document.getElementById('myBookings')?.click();
  });

  document.getElementById('actEditProfile')?.addEventListener('click', () => {
    showProfileCompletionModal();
  });

  document.getElementById('signOutBtn')?.addEventListener('click', handleSignOut);
}

// -------------------------------------------------------------
// Database Sync & Profile Handling
// -------------------------------------------------------------
async function loadProfile(userId) {
  if (!configured || !userId) return null;
  try {
    const { data, error } = await supabase
      .from('student_profiles')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();

    if (!error && data) {
      currentProfile = data;
      window.peerPassProfile = data;
      if (data.full_name) {
        localStorage.setItem('peerpass_entered_name', data.full_name);
      }
      return data;
    }
  } catch (e) {
    console.warn('Profile read fallback:', e);
  }

  // Fallback to user metadata
  if (currentUser?.user_metadata) {
    const meta = currentUser.user_metadata;
    const fallback = {
      full_name: meta.full_name || '',
      student_id: meta.student_id || '',
      branch: meta.branch || '',
      study_year: meta.study_year || 1,
      hostel: meta.hostel || '',
      verification_status: 'verified'
    };
    currentProfile = fallback;
    window.peerPassProfile = fallback;
    return fallback;
  }
  return null;
}

async function saveProfileFallback(userId, profile) {
  if (!configured || !userId || !profile) return;
  try {
    await supabase.from('student_profiles').upsert({
      user_id: userId,
      ...profile,
      verification_status: 'pending'
    });
  } catch (err) {
    console.warn('Could not upsert profile directly:', err);
  }
}

// Successful Authentication Handler
function handleSuccessfulAuth(user, profile = null) {
  currentUser = user;
  currentProfile = profile || user.user_metadata || null;
  window.peerPassProfile = currentProfile;
  updateAccountButtonUI();
  triggerConfetti();
  toast(`Welcome to PeerPass, ${currentProfile?.full_name?.split(' ')[0] || 'Peer'}! ✦`, 'success');
  closeModal();

  if (afterLoginCallback) {
    const cb = afterLoginCallback;
    afterLoginCallback = null;
    cb();
  }

  const justLoggedInGoogle = sessionStorage.getItem('peerpass_logging_in_google') === 'true';
  if (justLoggedInGoogle && (!currentProfile?.student_id || !currentProfile?.hostel)) {
    sessionStorage.removeItem('peerpass_logging_in_google');
    setTimeout(() => {
      showProfileCompletionModal();
    }, 450);
  }
}

// Sign Out Handler
async function handleSignOut() {
  if (configured) {
    await supabase.auth.signOut();
  }
  currentUser = null;
  currentProfile = null;
  window.peerPassProfile = null;
  sessionStorage.removeItem('peerpass_mock_user');
  updateAccountButtonUI();
  closeModal();
  toast('Signed out successfully.');
}

// Mock Login for preview
function mockSuccessfulLogin(email, profile = null) {
  const user = {
    id: 'mock_' + Math.random().toString(36).substring(2, 9),
    email,
    user_metadata: profile || {
      full_name: email.split('@')[0].replace('.', ' '),
      student_id: 'MANIT2024CS',
      branch: 'Computer Science',
      study_year: 2,
      hostel: 'Hostel 7'
    }
  };
  sessionStorage.setItem('peerpass_mock_user', JSON.stringify(user));
  handleSuccessfulAuth(user, user.user_metadata);
}

// Update Topbar Account Button UI
function updateAccountButtonUI() {
  if (!accountButton) return;
  if (currentUser) {
    let displayName = currentProfile?.full_name ||
                      localStorage.getItem('peerpass_entered_name') ||
                      currentUser.user_metadata?.full_name ||
                      currentUser.user_metadata?.name || '';
    displayName = displayName.trim();
    if (!displayName) {
      displayName = 'Student'; // Never display email prefix
    }
    const firstName = displayName.split(' ')[0];
    accountButton.innerHTML = `
      <span style="display:inline-flex; align-items:center; gap:6px;">
        <span style="width:7px; height:7px; background:#ff6200; border-radius:50%;"></span>
        ${esc(firstName)}
      </span>
    `;
    accountButton.classList.add('signed-in');
  } else {
    accountButton.textContent = 'Sign in';
    accountButton.classList.remove('signed-in');
  }
}

// Friendly error mapper
function friendlyError(error) {
  const msg = error?.message || error?.msg || 'An unexpected error occurred. Please try again.';
  if (/over_email_send_rate_limit|email rate limit/i.test(msg)) {
    return 'Supabase email rate limit exceeded (free tier limit: 3 emails/hr). To fix this instantly: Go to Supabase Dashboard → Authentication → Providers → Email, and toggle OFF "Confirm email".';
  }
  if (/email not confirmed/i.test(msg)) {
    return 'Your email is not confirmed yet. To allow instant login without email confirmation: In Supabase Dashboard → Authentication → Providers → Email, toggle OFF "Confirm email".';
  }
  if (/provider is not enabled|unsupported provider/i.test(msg)) {
    return 'Google provider is not enabled yet in your dashboard. Go to Supabase Authentication → Providers → Google and toggle it ON with your Client ID.';
  }
  if (/invalid login credentials|user not found|wrong password/i.test(msg)) {
    return 'Invalid email or password. Please verify your credentials or create a student account.';
  }
  if (/user already registered/i.test(msg)) {
    return 'An account already exists with this student email. Please switch to Sign In.';
  }
  if (/rate limit|too many requests/i.test(msg)) {
    return 'Too many attempts. Please pause for a moment and try again.';
  }
  if (/database error saving new user/i.test(msg)) {
    return 'Database trigger notice: please ensure setup.sql was applied in the Supabase SQL Editor.';
  }
  return msg;
}

// -------------------------------------------------------------
// Global Triggers & Initialization
// -------------------------------------------------------------
accountButton?.addEventListener('click', (e) => {
  e.preventDefault();
  if (currentUser) {
    openAccountModal();
  } else {
    renderAuthScreen('signin');
  }
});

// Document-level delegated click listener to ensure #accountButton ALWAYS responds
document.addEventListener('click', e => {
  const btn = e.target.closest('#accountButton');
  if (btn) {
    e.preventDefault();
    if (currentUser) {
      openAccountModal();
    } else {
      renderAuthScreen('signin');
    }
  }
});

// ── Profile Completion Modal (shown after first Google sign-in or when info is missing) ──────
function showProfileCompletionModal() {
  const user = currentUser;
  if (!user) return;

  const prefillName = currentProfile?.full_name || user.user_metadata?.full_name || user.user_metadata?.name || '';
  const prefillEmail = user.email || '';
  const prefillManitEmail = currentProfile?.manit_email || (prefillEmail.includes('manit') ? prefillEmail : '');
  const prefillRoll = currentProfile?.student_id || '';
  const prefillScholar = currentProfile?.scholar_number || '';
  const prefillHostel = currentProfile?.hostel || '';
  const prefillRoom = currentProfile?.room_number || '';

  const html = `
    <div class="auth-card" style="max-height: 90vh; overflow-y: auto;">
      <div class="auth-glow-orb auth-glow-orb-1"></div>
      <button class="dialog-close" type="button" data-auth-close aria-label="Close modal">✕</button>
      <div class="auth-inner">
        <div style="text-align:center; margin-bottom: 16px;">
          <div style="font-size: 34px; margin-bottom: 6px;">🎓</div>
          <div class="dialog-kicker" style="color: var(--pp-primary, #ff6200); font-weight: 800; font-size: 10px; letter-spacing: 1px;">CAMPUS VERIFICATION</div>
          <h2 class="dialog-title" style="font-size: 21px; font-weight: 800; margin: 5px 0 6px;">Complete Your MANIT Profile</h2>
          <p class="dialog-text" style="font-size: 12px; line-height: 1.5; color: var(--pp-text-muted, #9ca3af); margin-bottom: 12px;">
            Please enter your campus details. Fellow students can verify you, and confidential details (🔒) are never displayed publicly.
          </p>
        </div>

        <form id="profileCompletionForm" style="display: grid; gap: 11px;">
          <label style="font-size: 11px; font-weight: 600; color: var(--pp-text-main, #e2e8f0); display: block;">
            Full Name
            <input class="auth-input" id="pcName" type="text" value="${esc(prefillName)}" placeholder="Your full name" required style="margin-top: 5px; width: 100%;">
          </label>

          <label style="font-size: 11px; font-weight: 600; color: var(--pp-text-main, #e2e8f0); display: block;">
            MANIT Student Email ID
            <input class="auth-input" id="pcManitEmail" type="email" value="${esc(prefillManitEmail)}" placeholder="e.g. yourname@stu.manit.ac.in" style="margin-top: 5px; width: 100%;">
          </label>

          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px;">
            <label style="font-size: 11px; font-weight: 600; color: var(--pp-text-main, #e2e8f0); display: block;">
              Roll Number
              <input class="auth-input" id="pcRollNo" type="text" value="${esc(prefillRoll)}" placeholder="e.g. 2301CS001" required style="margin-top: 5px; width: 100%;">
            </label>

            <label style="font-size: 11px; font-weight: 600; color: var(--pp-text-main, #e2e8f0); display: block;">
              Scholar Number
              <input class="auth-input" id="pcScholarNo" type="text" value="${esc(prefillScholar)}" placeholder="e.g. 23100100" style="margin-top: 5px; width: 100%;">
            </label>
          </div>

          <div style="display: grid; grid-template-columns: 1.2fr 0.8fr; gap: 10px;">
            <label style="font-size: 11px; font-weight: 600; color: var(--pp-text-main, #e2e8f0); display: block;">
              🔒 Hostel <span style="font-weight: 400; font-size: 10px; color: #f97316;">(confidential)</span>
              <select class="auth-select" id="pcHostel" required style="margin-top: 5px; width: 100%;">
                <option value="">Select hostel</option>
                <option ${prefillHostel === 'Hall 1' ? 'selected' : ''}>Hall 1</option>
                <option ${prefillHostel === 'Hall 2' ? 'selected' : ''}>Hall 2</option>
                <option ${prefillHostel === 'Hall 3' ? 'selected' : ''}>Hall 3</option>
                <option ${prefillHostel === 'Hall 4' ? 'selected' : ''}>Hall 4</option>
                <option ${prefillHostel === 'Hall 5' ? 'selected' : ''}>Hall 5</option>
                <option ${prefillHostel === 'Hall 6' ? 'selected' : ''}>Hall 6</option>
                <option ${prefillHostel === 'Hall 7' ? 'selected' : ''}>Hall 7</option>
                <option ${prefillHostel === 'Hall 8' ? 'selected' : ''}>Hall 8</option>
                <option ${prefillHostel === 'Hall 9' ? 'selected' : ''}>Hall 9</option>
                <option ${prefillHostel === 'Hall 10' ? 'selected' : ''}>Hall 10</option>
                <option ${prefillHostel === 'Hall 11' ? 'selected' : ''}>Hall 11</option>
                <option ${prefillHostel === 'Hall 12' ? 'selected' : ''}>Hall 12</option>
                <option ${prefillHostel === 'Girls Hostel 1' ? 'selected' : ''}>Girls Hostel 1</option>
                <option ${prefillHostel === 'Girls Hostel 2' ? 'selected' : ''}>Girls Hostel 2</option>
                <option ${prefillHostel === 'Day Scholar' ? 'selected' : ''}>Day Scholar</option>
              </select>
            </label>

            <label style="font-size: 11px; font-weight: 600; color: var(--pp-text-main, #e2e8f0); display: block;">
              🔒 Room No. <span style="font-weight: 400; font-size: 10px; color: #f97316;">(confidential)</span>
              <input class="auth-input" id="pcRoom" type="text" value="${esc(prefillRoom)}" placeholder="e.g. A-204" style="margin-top: 5px; width: 100%;">
            </label>
          </div>

          <div id="pcAlert" style="display:none; font-size: 11px; padding: 8px 10px; border-radius: 6px; margin-top: 4px;"></div>

          <button type="submit" class="auth-btn-primary" id="pcSubmitBtn" style="margin-top: 8px; height: 44px; font-size: 13px; font-weight: 700; border: 0; border-radius: 10px; cursor: pointer; background: var(--pp-primary, #ff6200); color: #fff;">
            Save & Verify Profile ✦
          </button>
        </form>

        <p style="font-size: 10px; color: #94a3b8; text-align: center; margin-top: 12px; line-height: 1.5;">
          🔒 Hostel & room details are strictly confidential. They are only used for safe campus delivery and verified handover points.
        </p>
      </div>
    </div>
  `;

  showModal(html);

  const form = document.getElementById('profileCompletionForm');
  if (form) {
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const submitBtn = document.getElementById('pcSubmitBtn');
      const alertBox = document.getElementById('pcAlert');
      submitBtn.disabled = true;
      submitBtn.textContent = 'Saving profile...';

      const full_name = document.getElementById('pcName')?.value.trim() || prefillName;
      const student_id = document.getElementById('pcRollNo')?.value.trim() || '';
      const scholar_number = document.getElementById('pcScholarNo')?.value.trim() || '';
      const manit_email = document.getElementById('pcManitEmail')?.value.trim() || '';
      const hostel = document.getElementById('pcHostel')?.value || '';
      const room_number = document.getElementById('pcRoom')?.value.trim() || '';

      const profilePayload = {
        full_name,
        student_id,
        scholar_number,
        manit_email,
        hostel,
        room_number,
        verification_status: 'verified'
      };

      try {
        if (configured && user.id) {
          const { error: upsertErr } = await supabase.from('student_profiles').upsert({
            user_id: user.id,
            ...profilePayload,
            updated_at: new Date().toISOString()
          });

          if (upsertErr) {
            console.warn('Upsert notice with extended fields, attempting fallback:', upsertErr);
            // Fallback for basic schema
            const { error: basicErr } = await supabase.from('student_profiles').upsert({
              user_id: user.id,
              full_name,
              student_id,
              hostel,
              verification_status: 'verified',
              updated_at: new Date().toISOString()
            });
            if (basicErr) throw basicErr;
          }
        }
        currentProfile = { ...(currentProfile || {}), ...profilePayload };
        window.peerPassProfile = currentProfile;
        if (full_name) {
          localStorage.setItem('peerpass_entered_name', full_name);
        }
        sessionStorage.setItem('peerpass_profile_modal_shown', 'true');
        updateAccountButtonUI();
        closeModal();
        triggerConfetti();
        toast('Campus profile saved! Welcome to PeerPass 🎉', 'success');
      } catch (err) {
        console.error('Error saving profile completion:', err);
        submitBtn.disabled = false;
        submitBtn.textContent = 'Save & Verify Profile ✦';
        if (alertBox) {
          alertBox.style.display = 'block';
          alertBox.style.background = '#fef2f2';
          alertBox.style.color = '#991b1b';
          alertBox.textContent = 'Could not save profile: ' + (err.message || 'Please check your inputs.');
        }
      }
    });
  }
}

window.peerPassSupabase = supabase;
window.peerPassGetCurrentUser = () => currentUser;
window.peerPassGetCurrentProfile = () => currentProfile;
window.peerPassShowProfileModal = showProfileCompletionModal;

window.peerPassRequireAuth = callback => {
  if (currentUser) return callback();
  afterLoginCallback = callback;
  renderAuthScreen('signin');
};

// Initial session check & OAuth return handler
(async () => {
  if (configured) {
    supabase.auth.onAuthStateChange(async (event, session) => {
      if (session?.user) {
        currentUser = session.user;
        await loadProfile(session.user.id);
        updateAccountButtonUI();

        // Only prompt for profile completion immediately after explicit Google sign-in
        // NEVER on normal page refresh, standby wake, or session restore!
        const justLoggedInGoogle = sessionStorage.getItem('peerpass_logging_in_google') === 'true';
        if (justLoggedInGoogle && (!currentProfile?.student_id || !currentProfile?.hostel)) {
          sessionStorage.removeItem('peerpass_logging_in_google');
          setTimeout(() => {
            showProfileCompletionModal();
          }, 500);
        }
      } else {
        currentUser = null;
        currentProfile = null;
        updateAccountButtonUI();
      }
      window.dispatchEvent(new CustomEvent('peerpass:auth-state-changed', {
        detail: { user: currentUser, profile: currentProfile }
      }));
    });

    const { data: { session } } = await supabase.auth.getSession();
    if (session?.user) {
      currentUser = session.user;
      await loadProfile(session.user.id);
      updateAccountButtonUI();
      window.dispatchEvent(new CustomEvent('peerpass:auth-state-changed', {
        detail: { user: currentUser, profile: currentProfile }
      }));
    }
  } else {
    // Check preview mock user
    const mock = sessionStorage.getItem('peerpass_mock_user');
    if (mock) {
      try {
        const u = JSON.parse(mock);
        currentUser = u;
        currentProfile = u.user_metadata;
        updateAccountButtonUI();
      } catch (e) {}
    }
  }
})();
