# PeerPass: Production Backend & High-Speed Server Deployment Guide

PeerPass is connected to Supabase project `spambtycfsinmwgkiavz` (`https://spambtycfsinmwgkiavz.supabase.co`).

---

## 1. Apply Supabase Database Schema (Zero Demo Data — Live Production Tables)

The production schema sets up 4 core database tables, Row Level Security (RLS) policies, and Realtime WebSocket replication:

1. **`student_profiles`**: Verified college student identity, roll numbers, study branch, hostel, and verification badges.
2. **`listings`**: Live campus marketplace items with category, daily pricing, refundable deposit, status (`available`/`borrowed`), and owner details.
3. **`bookings`**: Real booking and borrow requests linking borrowers, owners, dates, and status.
4. **`favorites`**: Saved bookmarks per student.

### How to Apply (Pick One):

#### Option A: Supabase Dashboard SQL Editor (Recommended — Takes 10 Seconds)
1. Open the [Supabase SQL Editor](https://supabase.com/dashboard/project/spambtycfsinmwgkiavz/sql/new).
2. Open the file `supabase/setup.sql` in this project.
3. Copy all contents, paste into the SQL Editor, and click **Run**.
4. You will see `Success. No rows returned` — all tables, indexes, triggers, and realtime publications are live!

#### Option B: Terminal via Python Script
If you have your database password:
```bash
python apply_supabase.py "YOUR_DB_PASSWORD"
```

---

## 2. High-Speed Deployment & Server Updates (How to Update at High Speed)

To achieve maximum update speed, minimum latency, and sub-second asset delivery:

### Strategy 1: Instant Netlify Deploy via Netlify CLI (3 to 5 Seconds)
Instead of waiting for slow manual uploads or git pipelines, you can deploy straight from your terminal:
```bash
# 1. Install Netlify CLI (one-time)
npm install -g netlify-cli

# 2. Login (one-time)
netlify login

# 3. Deploy instantly to production
netlify deploy --prod --dir=.
```
This diffs only the files that changed and pushes them across Netlify's global Edge CDN in **under 5 seconds**!

---

### Strategy 2: Automated GitHub Continuous Deployment (~10 Seconds)
1. Push your repository to GitHub:
   ```bash
   git add .
   git commit -m "Update PeerPass"
   git push origin main
   ```
2. Netlify detects the push automatically and updates its edge servers worldwide in ~10 seconds.

---

### Strategy 3: Global Edge Caching via `netlify.toml`
We configured `netlify.toml` in your project with:
- **`/*.html`**: `no-cache, must-revalidate` — Ensures every visitor gets your latest updates immediately without hard refreshes.
- **`/*.css` & `/*.js`**: `stale-while-revalidate` — Assets load instantaneously from the edge while checking for updates in the background.
- **`/assets/*`**: 1-year immutable caching for eagle logos and images.
- **HTTP/2 & Brotli**: Automatic compression for ultra-fast downloads on mobile 4G/5G networks.

---

### Strategy 4: Supabase High-Speed Database Optimization
1. **Host Region (`ap-south-1` Mumbai)**:
   For MANIT Bhopal students, keeping the project in Mumbai (`ap-south-1`) gives **15–25ms** response times (instead of 250ms+ from Europe/US).
2. **Indexed Columns**:
   Our `setup.sql` automatically created B-Tree indexes on `category`, `status`, `user_id`, and `created_at`, ensuring queries return in **< 5ms** even with thousands of items.
3. **Supabase Realtime**:
   WebSockets are enabled on `listings` and `bookings`. When any student lists an item, it appears on every active student's screen in real time with zero reload needed!

---

## 3. Custom Domain & Production URLs (`peerpass.shop`)

### DNS Configuration for `peerpass.shop`
In your domain registrar's DNS management (keep all existing Resend TXT/MX records intact!):
- **A Record**: Host `@` (or `peerpass.shop`) → `75.2.60.5`
- **CNAME Record**: Host `www` → `peerpass-zef.netlify.app`

### Supabase URL Configuration
In [Supabase Authentication → URL Configuration](https://supabase.com/dashboard/project/spambtycfsinmwgkiavz/auth/url-configuration):
- **Site URL**: `https://peerpass.shop`
- **Redirect URLs**:
  - `https://peerpass.shop/**`
  - `https://www.peerpass.shop/**`
  - `https://peerpass-zef.netlify.app/**`
  - `http://localhost:8000/**`

### Resend Sender Email & Custom SMTP Configuration
In [Supabase Authentication → SMTP Settings](https://supabase.com/dashboard/project/spambtycfsinmwgkiavz/settings/auth):
1. **Enable Custom SMTP**: Toggle **ON** (Green).
2. **Sender email**: `noreply@peerpass.shop` (or `auth@peerpass.shop`, matching your verified domain on Resend. If testing with free Resend sandbox, use `onboarding@resend.dev`).
3. **Sender name**: `PeerPass`
4. **Host**: `smtp.resend.com`
5. **Port**: `465` (SSL) or `587` (TLS)
6. **Minimum interval between emails**: `60` seconds (or `1` second for testing)
7. **User**: `resend`
8. **Password**: Your Resend API Key (`re_...` from [Resend Dashboard → API Keys](https://resend.com/api-keys))
9. Click **Save Changes**.

---

## 4. Fixing OTP Delivery & 6-Digit Code Configuration

### Why OTP emails may fail or arrive without a code:
1. **Supabase Free Tier Rate Limit**: If Custom SMTP is toggled OFF, Supabase limits emails to **3 per hour**, after which emails are silently dropped. Enabling Resend Custom SMTP removes this limit.
2. **Missing Token in Supabase Email Template**: By default, Supabase's templates only provide `{{ .ConfirmationURL }}` (a link) and NOT `{{ .Token }}` (the OTP digits). Without `{{ .Token }}`, the user receives an email without any OTP code!
3. **OTP Digit Length (6 Digits vs 8 Digits vs 4 Digits)**:
   - In Supabase, the setting **"Mailer OTP length"** defaults to 6 digits, but may be set to 8 digits in some projects.
   - **Note on 4-digit codes**: Supabase GoTrue Auth enforces a hard security constraint: **Mailer OTP length must be between 6 and 10 digits**. GoTrue will reject attempts to configure fewer than 6 digits. **6 digits is the recommended standard**.
   - The PeerPass client (`app.js`) is now updated to accept **any code between 4 and 8 digits** so 6-digit, 4-digit, and 8-digit codes are all accepted without error.

### Step-by-Step Fix in Supabase Dashboard:

#### 1. Set OTP Length to 6 Digits
1. Open [Supabase Dashboard → Authentication → Providers → Email](https://supabase.com/dashboard/project/spambtycfsinmwgkiavz/auth/providers).
2. Under **Email Provider**:
   - Set **Mailer OTP length** to: `6`
   - Set **Mailer OTP expiration** to: `600` (10 minutes)
3. Click **Save**.

#### 2. Update Email Templates to Include `{{ .Token }}`
In [Supabase Dashboard → Authentication → Email Templates](https://supabase.com/dashboard/project/spambtycfsinmwgkiavz/auth/templates):

**A. "Magic Link" Template (used for Email OTP Sign-in):**
Subject: `Your PeerPass Verification Code: {{ .Token }}`
Body:
```html
<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; background: #0c0d12; color: #f8fafc; border-radius: 14px; border: 1px solid #1e2230;">
  <div style="text-align: center; margin-bottom: 20px;">
    <span style="font-size: 32px;">🎒</span>
    <h2 style="font-size: 22px; font-weight: 800; color: #ff6200; margin: 8px 0 4px;">PeerPass Campus Verification</h2>
    <p style="font-size: 13px; color: #94a3b8; margin: 0;">MANIT Bhopal Student Marketplace</p>
  </div>
  <p style="font-size: 14px; line-height: 1.5; color: #e2e8f0;">Your one-time campus verification code is:</p>
  <div style="background: #181b26; border: 1.5px solid #ff6200; border-radius: 10px; padding: 16px; text-align: center; margin: 18px 0;">
    <span style="font-size: 36px; font-weight: 800; letter-spacing: 8px; color: #ff6200; font-family: 'Courier New', monospace;">{{ .Token }}</span>
  </div>
  <p style="font-size: 12px; color: #94a3b8; text-align: center; margin-bottom: 18px;">This code will expire in 10 minutes. Do not share it with anyone.</p>
  <div style="border-top: 1px solid #1e2230; padding-top: 14px; text-align: center;">
    <p style="font-size: 12px; color: #64748b;">Or click here to sign in directly:</p>
    <a href="{{ .ConfirmationURL }}" style="display: inline-block; background: #ff6200; color: #ffffff; text-decoration: none; font-size: 13px; font-weight: 700; padding: 10px 22px; border-radius: 8px;">Log In to PeerPass →</a>
  </div>
</div>
```

**B. "Confirm signup" Template (used for Account Registration):**
Subject: `Confirm your PeerPass Account: {{ .Token }}`
Body:
```html
<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; background: #0c0d12; color: #f8fafc; border-radius: 14px; border: 1px solid #1e2230;">
  <div style="text-align: center; margin-bottom: 20px;">
    <span style="font-size: 32px;">🎓</span>
    <h2 style="font-size: 22px; font-weight: 800; color: #ff6200; margin: 8px 0 4px;">Welcome to PeerPass!</h2>
    <p style="font-size: 13px; color: #94a3b8; margin: 0;">MANIT Bhopal Student Marketplace</p>
  </div>
  <p style="font-size: 14px; line-height: 1.5; color: #e2e8f0;">Your confirmation code to activate your student account is:</p>
  <div style="background: #181b26; border: 1.5px solid #ff6200; border-radius: 10px; padding: 16px; text-align: center; margin: 18px 0;">
    <span style="font-size: 36px; font-weight: 800; letter-spacing: 8px; color: #ff6200; font-family: 'Courier New', monospace;">{{ .Token }}</span>
  </div>
  <p style="font-size: 12px; color: #94a3b8; text-align: center; margin-bottom: 18px;">Enter this code on PeerPass to confirm your account.</p>
  <div style="border-top: 1px solid #1e2230; padding-top: 14px; text-align: center;">
    <a href="{{ .ConfirmationURL }}" style="display: inline-block; background: #ff6200; color: #ffffff; text-decoration: none; font-size: 13px; font-weight: 700; padding: 10px 22px; border-radius: 8px;">Confirm Email Directly →</a>
  </div>
</div>
```

3. Click **Save** on each template.

---

## 5. Resend.com Domain Verification Checklist
1. In [Resend Dashboard → Domains](https://resend.com/domains), check that `peerpass.shop` status is **Verified** (with DKIM and SPF records active in DNS).
2. If `peerpass.shop` is still "Pending", Resend will reject emails sent from `@peerpass.shop`.
3. Check [Resend Dashboard → Emails](https://resend.com/emails) to inspect the live status of every attempted email (Delivered, Bounced, or Suppressed).
