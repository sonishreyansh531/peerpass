# PeerPass | MANIT Bhopal Campus Sharing & Booking Hub

> **Official Campus Item Sharing & Rental Platform for Maulana Azad National Institute of Technology (MANIT), Bhopal.**  
> Built by **Team ZEFICATES** • [https://peerpass.shop](https://peerpass.shop)

---

## Overview

**PeerPass** is a student-to-student marketplace and borrowing platform designed to make college essentials accessible, reduce waste, and save students money. From exam calculators (Casio fx-991CW) and engineering drafters to hostel electric kettles, campus commute bicycles, and traditional fest wear—students can easily list, negotiate, borrow, and return campus gear safely.

---

## Key Features

* **Verified Student Authentication:** Authentication gated to verified campus emails (`@stu.manit.ac.in`) with automated session persistence and student profile handling.
* **Dynamic Campus Marketplace:** Real-time catalog with category filtering (`Study`, `Hostel`, `Cycles`, `Fest`, `Free to Borrow`), instant search, and favorite bookmarks.
* **Interactive 3D Plate Physics:** Utilitarian item cards with reactive mouse-tracking 3D tilt and elevation physics (`card-3d-tilt`).
* **End-to-End Booking & Price Negotiation:**
  * Strict date range selection (`start_date` and `end_date`).
  * In-app price negotiation allowing borrowers to propose custom daily rates.
  * Specified handover meeting locations (e.g. *Hostel 7 Lobby*, *Library Steps*).
  * Optional borrower notes.
* **Owner Review & Payment Setup:**
  * Pending request dashboard with one-click **Confirm** or **Decline**.
  * Handover location confirmation or update.
  * Multi-method payment choice:
    1. **UPI ID** with regex validation and one-click clipboard copying.
    2. **QR Code Upload** with client-side image compression and modal viewer.
    3. **Pay at Location** for in-person cash settlement.
* **Notification System:**
  * Real-time WebSocket notifications + persistent storage fallback.
  * Unread badge counter on top navigation bell icon.
  * Direct action links (e.g. *Open Incoming Requests*, *View Order & Handover Location*).
* **My Bookings / Orders Dashboard:**
  * Tracks active, confirmed, and cancelled bookings.
  * Color-coded status badges: `Pending` (amber), `Confirmed` (emerald), `Cancelled` (slate).
  * Direct display of payment details, agreed price, and handover location.

---

## Tech Stack

* **Frontend:** Vanilla JavaScript (modular architecture, zero heavy frontend framework bloat), HTML5, responsive CSS3 with CSS variables and system-aware dark mode.
* **Backend & Database:** [Supabase](https://supabase.com/) (PostgreSQL with Row Level Security, Supabase Auth, and Realtime WebSocket subscriptions).
* **Hosting & Edge Delivery:** [Cloudflare Pages](https://pages.cloudflare.com/) and [Netlify](https://www.netlify.com/) with native SPA routing (`_redirects`) and custom security & caching headers (`_headers`, `netlify.toml`).

---

## Project Structure

```text
├── index.html                   # Main single-page web app entry point
├── styles.css                   # Complete design system & responsive styling
├── auth.css                     # Authentication modal styles
├── app.js                       # Core application bootstrap & search/filter controller
├── auth.js                      # MANIT student authentication & profile management
├── booking-system.js            # Booking requests, negotiation, owner approval & notifications
├── hub.js                       # Campus activity hub, quick actions & modal drawers
├── listing-create.js            # Item creation modal with client-side photo compression
├── marketplace.js               # Catalog loading, merging, search & 3D card rendering
├── theme.js                     # Dark/light theme engine & 3D tilt animation physics
├── supabase-config.js           # Supabase client singleton & credentials
├── supabase.js                  # Supabase SDK wrapper
├── _headers                     # Cloudflare Pages security & caching headers
├── _redirects                   # Cloudflare Pages & Netlify SPA routing rules
├── wrangler.toml                # Cloudflare Pages Wrangler CLI configuration
├── netlify.toml                 # Netlify deployment & header configuration
├── deploy_cloudflare.py         # Automated production packager for Cloudflare Pages
├── deploy.py                    # Netlify production deployment script
├── assets/                      # Static logos and graphic assets
└── supabase/
    ├── setup.sql                # Complete database schema, RLS policies & tables
    └── booking_system.sql       # Booking requests & notifications schema
```

---

## Local Development

You can run PeerPass locally using Python's built-in HTTP server:

```powershell
python -m http.server 8000
```

Then open your browser at `http://localhost:8000`.

---

## Deployment

### Deploy to Cloudflare Pages (Recommended)

1. Package the production build:
   ```powershell
   python deploy_cloudflare.py
   ```
2. In the [Cloudflare Dashboard](https://dash.cloudflare.com/), go to **Workers & Pages** > **Create application** > **Pages** > **Upload assets**.
3. Upload the generated `dist/` directory or `peerpass_cloudflare_build.zip`.
4. Connect your custom domain `peerpass.shop` under **Custom domains**.

---

## License

Developed by **Team ZEFICATES** for the MANIT Bhopal student community.
