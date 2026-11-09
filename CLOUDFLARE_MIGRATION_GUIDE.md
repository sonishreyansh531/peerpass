# PeerPass: Netlify to Cloudflare Migration Guide

This guide details how to transition **peerpass.shop** (Team Zeficates / MANIT Campus Hub) from Netlify to **Cloudflare Pages**.

---

## 1. What Has Been Prepared in the Codebase

The following configuration and deployment files have been generated:

1. **`_headers`**: Native Cloudflare Pages HTTP header configuration (Security headers: `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `HSTS`; Cache rules: zero-cache for `*.html` so updates appear instantly, immutable 1-year cache for `/assets/*`, and fast caching with `stale-while-revalidate` for `*.css` and `*.js`).
2. **`_redirects`**: Native SPA fallback routing (`/* /index.html 200`) ensuring all routes resolve cleanly.
3. **`wrangler.toml`**: Official Cloudflare Wrangler configuration for CLI deployments.
4. **`deploy_cloudflare.py`**: Zero-dependency Python script that packages all 17 production files into a clean `dist/` folder and generates `peerpass_cloudflare_build.zip`.
5. **`dist/` & `peerpass_cloudflare_build.zip`**: Pre-built production package ready for 1-click deployment.

---

## 2. Step-by-Step Migration Instructions

### Step 1: Deploy to Cloudflare Pages (Choose Method A or Method B)

#### Method A: Direct Upload via Cloudflare Dashboard (Fastest — 2 Minutes)
1. Go to the [Cloudflare Dashboard](https://dash.cloudflare.com/) and sign in.
2. In the left sidebar, click **Compute (Workers) & Pages** (or **Workers & Pages**).
3. Click **Create application** > Select the **Pages** tab.
4. Click **Upload assets**.
5. Set **Project name** to: `peerpass`
6. Drag and drop the generated `dist` folder (or `peerpass_cloudflare_build.zip`) into the upload dropzone.
7. Click **Deploy site**.
8. Cloudflare will deploy the site in ~10 seconds and give you a live preview URL:
   `https://peerpass.pages.dev`

#### Method B: Git Integration (Recommended for Continuous Auto-Deploy)
1. Commit and push this repository to GitHub or GitLab.
2. In the Cloudflare Dashboard, go to **Workers & Pages** > **Create application** > **Pages** > **Connect to Git**.
3. Select your repository (`peerpass`).
4. Set build settings:
   - **Framework preset:** `None`
   - **Build command:** *(leave completely blank)*
   - **Build output directory:** `dist` *(or `.` if deploying from root)*
5. Click **Save and Deploy**. Every future `git push` will automatically trigger a new deployment.

---

### Step 2: Switch the Custom Domain (`peerpass.shop`)

1. In your Cloudflare Pages project dashboard for `peerpass`, click the **Custom domains** tab.
2. Click **Set up a custom domain**.
3. Enter your domain: `peerpass.shop` and click **Continue**.
4. Configure DNS based on your current setup:
   - **If your domain's DNS is already on Cloudflare:** Cloudflare will automatically add the `CNAME` record pointing `peerpass.shop` to `peerpass.pages.dev`.
   - **If your domain is at an external registrar (GoDaddy, Namecheap, Hostinger, etc.):**
     Add the following DNS record in your registrar's DNS management:
     - **Type:** `CNAME` (or `ALIAS`/`ANAME` if supported on root)
     - **Name:** `@` (or `peerpass.shop`)
     - **Value / Target:** `peerpass.pages.dev`
     - **TTL:** `Auto` or `300`
     *(Also add a CNAME for `www` pointing to `peerpass.pages.dev`)*
5. Cloudflare will automatically issue and provision a free, universal SSL/TLS certificate.
6. Once active on Cloudflare, go to your **Netlify Dashboard** > `Domain management` > Options > **Remove domain** from Netlify to avoid any routing or certificate conflicts.

---

### Step 3: Update Supabase Authentication Allowlist

To ensure student OTP login, magic links, and auth redirects work on both your Cloudflare preview domain and `peerpass.shop`:

1. Open your [Supabase Dashboard](https://supabase.com/dashboard/project/spambtycfsinmwgkiavz).
2. Go to **Authentication** > **URL Configuration**.
3. Verify **Site URL**: `https://peerpass.shop`
4. In **Redirect URLs**, add:
   - `https://peerpass.shop/**`
   - `https://peerpass.pages.dev/**`
   - `https://*.pages.dev/**`
5. Click **Save**.

---

## 3. How to Deploy Future Updates

Whenever you make changes to HTML, CSS, or JS files:

* **With Python Script:**
  ```powershell
  python deploy_cloudflare.py
  ```
  This immediately updates `dist/` and `peerpass_cloudflare_build.zip`. You can drag `dist` into the Cloudflare Pages dashboard.

* **With Git (if configured):**
  Simply `git commit` and `git push`. Cloudflare Pages will build and deploy automatically within seconds.

* **With Wrangler CLI (if Node.js is installed):**
  ```powershell
  npx wrangler pages deploy dist --project-name=peerpass
  ```
