# PeerPass — Master Engineering Blueprint (10 Phases)
**Platform:** `peerpass.shop` | **Initiative by:** Team Zeficates  
**Campus Community:** MANIT Bhopal  
**Editable Document:** [`PeerPass_Master_Plan_10_Phases.docx`](file:///c:/Users/sonis/OneDrive/Desktop/project%202/PeerPass_Master_Plan_10_Phases.docx)

---

### How to Use This Plan
This blueprint is broken down into **10 manageable phases**. You can open the `.docx` file in Microsoft Word or edit this `.md` file directly. Review, add notes, or check off features, and whenever you're ready, give me **1 or 2 phases a day** to implement and test locally on this computer.

---

## Phase 1: Campus Identity, Authentication & Profile System
*Target Objective: Establish a 100% verified student base with institutional email gating and secure credentials.*

- [ ] **1.1 Institutional Email Verification**: Sign up and sign in using college email (`@stu.manit.ac.in`) with 6-digit OTP codes sent via Resend SMTP.
- [ ] **1.2 Student Profile Architecture**: Full name, official Roll Number, Scholar Number, Department/Branch, and Year of Study (1st to 5th+).
- [ ] **1.3 Hostel & Room Residence Proof**: Specific hostel allocation (Hostel 1 to 12, Kalpana Chawla Bhawan, or Day Scholar) with room number confidential to confirmed borrowers only.
- [ ] **1.4 Student ID Card Upload & Verification**: Upload front and back photo of college ID card to earn the blue/green "Verified Scholar" badge across listings and chat.
- [ ] **1.5 Flexible Sign-In Options**: One-time email code, student password credentials, and Google OAuth bridge for rapid campus access.

---

## Phase 2: Campus Marketplace Inventory & Academic Categories
*Target Objective: Build a specialized college inventory taxonomy tailored to engineering students and hostel life.*

- [ ] **2.1 Engineering & Academic Essentials**: Mini-drafters, drawing boards, scientific calculators (Casio 991ES/EX), workshop lab coats/aprons, surveying kits, reference textbooks.
- [ ] **2.2 Hostel & Daily Living Appliances**: Electric kettles, study lamps, garment steamers/irons, room coolers, table fans, extension cords, mattresses.
- [ ] **2.3 Tech, Gadgets & Hardware Kits**: Laptop chargers (Type-C, Magsafe, Dell), monitors, power banks, Arduino / Raspberry Pi kits, breadboards, gaming controllers.
- [ ] **2.4 Sports Gear & Interview Attire**: Badminton racquets, cricket kits, gym weights, placement interview blazers, formal ties, college fest attire.
- [ ] **2.5 Listing Creation Flow**: Multi-photo upload (up to 4 images), title, description, daily rental rate, refundable deposit amount, and condition rating (Like New, Good, Usable).
- [ ] **2.6 "Borrow for Free" Sharing Mode**: Special toggle for ₹0/day community lending with only a refundable security deposit.

---

## Phase 3: Search, Filters & Hyper-Local Discovery Engine
*Target Objective: Enable students to find required equipment within seconds across departments and hostel blocks.*

- [ ] **3.1 Real-Time Instant Search**: Sub-second keyword search across item titles, course names, and equipment models.
- [ ] **3.2 Category Pill Bar & Badges**: One-tap category filtering with active live item count badges.
- [ ] **3.3 Hostel Wing & Proximity Filter**: Filter items located specifically in your hostel (e.g., "Items in Hostel 7") for zero-travel handovers.
- [ ] **3.4 Price & Deposit Range Sliders**: Filter by daily rate (₹0 to ₹500/day) and security deposit requirements.
- [ ] **3.5 Availability Filter**: Filter by "Available Now" (ready for immediate campus pickup within 1 hour).

---

## Phase 4: Borrow Request, Duration Picker & Booking Workflow
*Target Objective: Provide an intuitive booking pipeline with automatic cost and deposit calculations.*

- [ ] **4.1 Interactive Date Range Picker**: Calendar selector for pickup date and planned return date.
- [ ] **4.2 Automatic Cost Breakdown**: Live formula: `Total Due = (Daily Rate × Total Days) + Refundable Security Deposit`.
- [ ] **4.3 Borrower Purpose Note**: Short note field to explain requirement (e.g., "Need for tomorrow 9 AM Engineering Drawing lab").
- [ ] **4.4 Full Booking Lifecycle**: State machine: `Requested` → `Accepted by Owner` → `Active / In Possession` → `Returned / Completed` → `Cancelled`.
- [ ] **4.5 Automated Expiry on Unanswered Requests**: Requests automatically expire after 12 hours if unaccepted to keep listings available to others.

---

## Phase 5: Secure Handover Engine (The Dual-PIN Protocol)
*Target Objective: Eliminate disputes, theft, and misunderstandings through a cryptographic two-way handshake.*

- [ ] **5.1 Pickup PIN (4 Digits)**: Generated for the borrower. At physical meetup, owner enters borrower's Pickup PIN to verify receipt and activate booking.
- [ ] **5.2 Return PIN (4 Digits)**: Generated for the owner. When borrower returns the item, borrower enters owner's Return PIN to close booking and trigger deposit release.
- [ ] **5.3 Pre-Handover Condition Checklist**: Quick 3-point condition inspection (Powers on, cables intact, no physical damage). Optional pickup photo proof.
- [ ] **5.4 Active Borrowing Live Countdown Timer**: Prominent countdown clock on student dashboard showing hours/days remaining until return due date.
- [ ] **5.5 Automated Overdue Reminders**: Automated reminders sent 24 hours and 2 hours before the due return time.

---

## Phase 6: Campus Coordination, WhatsApp Direct & Safe Meetup Spots
*Target Objective: Fast, effortless coordination between hostel wings and safe campus meeting spots.*

- [ ] **6.1 One-Click WhatsApp Quick Connect**: Generates an encrypted link opening WhatsApp with a pre-filled message including Booking ID and item name.
- [ ] **6.2 Safe Campus Meetup Spot Presets**: Dropdown selector for recognized meeting hubs: MANIT SAC, Nescafe Point, Amul Parlour, Central Library Gate, Hostel Security Desks.
- [ ] **6.3 In-App Realtime Messaging**: Private in-app chat powered by Supabase Realtime for students who prefer not to share their phone numbers.
- [ ] **6.4 Push & In-App Notification Center**: Instant badges and alerts when a borrow request is submitted, accepted, or due.

---

## Phase 7: Student Wallet, UPI Settlement & Refundable Deposits
*Target Objective: Frictionless financial settlements with zero transaction fees and clear deposit ledgers.*

- [ ] **7.1 Direct UPI QR Code Generation**: Renders dynamic UPI QR code (GPay, PhonePe, Paytm) for instant peer-to-peer deposit and rent settlement.
- [ ] **7.2 Refundable Deposit Protection Ledger**: Tracks deposit status (`Held by Owner` → `Confirmed Returned in Full` / `Deductions if any`).
- [ ] **7.3 Grace Period & Overdue Delay Surcharge**: Configurable 2-hour free grace period, followed by transparent daily delay surcharge.
- [ ] **7.4 Digital Zeficates Handover Receipt**: Generates downloadable/screenshot-ready official digital receipt confirming timely return and deposit refund.

---

## Phase 8: Reverse Marketplace ("Wanted / Ask Campus Board")
*Target Objective: Allow students who need gear urgently to broadcast requests to the whole campus.*

- [ ] **8.1 "Ask Campus / Wanted" Board**: Students post urgent requests: *"Need scientific calculator FX-991EX for mid-sem exam tomorrow in Hostel 8"*.
- [ ] **8.2 One-Tap Peer Fulfillment**: Peers who own the item can tap "I can lend this" to initiate an instant borrow request.
- [ ] **8.3 Smart Match Notification**: Automatically alerts a student when someone lists an item that matches their open request.
- [ ] **8.4 Auto-Archive on Exam Completion**: Requests automatically close after the specified date passes.

---

## Phase 9: Unified Campus Hub & Student Dashboard
*Target Objective: Consolidate all student borrowings, lendings, requests, and verification into one command center.*

- [ ] **9.1 Tab 1: Active Borrowings**: Items currently in your possession, countdown timers, owner contact link, and Return PIN button.
- [ ] **9.2 Tab 2: My Listed Items & Incoming Offers**: Manage listings (pause/edit/delete), incoming borrower requests with 1-click Accept / Decline.
- [ ] **9.3 Tab 3: Past Borrowing History**: Archive of past completed bookings with peer ratings and receipts.
- [ ] **9.4 Tab 4: Scholar Passport & Trust Score**: Trust Score (0–100), verified student badge, review history, and lifetime student savings metric.

---

## Phase 10: Admin Moderation, Gamification & Mobile PWA Launch
*Target Objective: Provide campus moderation tools, sustainability metrics, and 1-tap mobile installation.*

- [ ] **10.1 Campus Admin Moderation Console**: Review student ID card verification queue, resolve deposit disputes, and moderate flagged listings.
- [ ] **10.2 Campus Sustainability & Savings Metric**: Real-time campus ticker: *"₹1,48,500 Saved by Scholars • 420 kg E-Waste Prevented • 850 Shared Items"*.
- [ ] **10.3 Scholar Badges & Reputation Leaderboard**: Badges for "Campus Lifesaver" (lent 10+ items during exams) and "Punctual Peer" (100% on-time returns).
- [ ] **10.4 Progressive Web App (PWA) Mobile Install**: Installable to Android & iOS home screen with app icon, splash screen, and offline PIN storage.
- [ ] **10.5 Final Production Deployment**: Comprehensive launch checklist for `peerpass.shop` with edge caching and zero downtime.
