# Online Smart Booking (MERN Stack)

A full-stack **MERN** (MongoDB, Express.js, React, Node.js) railway ticket reservation platform featuring real-time seat locking, instant exit release, email OTP verification, scannable QR e-tickets, live alerts, and an admin console.

## Key Features
- **Login-First Modern Portal**: Aurora midnight-teal/emerald login & registration screen with floating live boarding pass preview. OTPs are sent directly to the user's logged-in email.
- **3-Option Journey Planner + Live Upcoming Trains Board**: Pick **Journey Start → Journey End → Journey Date**, filter by train/class, click any `"X stops (View route)"` button to open the full station timetable modal, and watch live departures on the right sidebar.
- **15 Real IRCTC Trains Dataset**: Rajdhani, Shatabdi, Vande Bharat, Duronto, Garib Rath, Superfast, and Mail/Express routes with intermediate stops, fares, and coaches.
- **Smart 10-Minute Seat Locking + Instant Auto-Release**:
  - Atomic locking via MongoDB conditional `findOneAndUpdate`.
  - Other users see **"Already occupied — please try again in X:XX"** with a live countdown.
  - **Instant Release on Exit**: Clicking Back, navigating away, closing/refreshing the tab (`navigator.sendBeacon`), or dropping Socket.IO connection (>10s grace) automatically releases locked seats for others!
  - **Dev-Only 1-Min Demo Lock Toggle** on the seat page lets presenters demo real auto-expiry without waiting 10 minutes.
- **Authentic Coach Layouts**: 8-berth bays (`SL`/`3A`), 6-berth bays (`2A`), coupe cabins (`1A`), and `3+2` Chair Car (`CC`/`EC`) with washroom & door indicators.
- **Live Toast Alerts + “Notify Me When Free”**: Click any occupied seat to watch it — when it unlocks, you hear a chime and get an instant toast alert!
- **Email OTP Payment Verification**: 6-digit HMAC-SHA256-hashed OTP sent via Nodemailer (with dev console/banner preview when SMTP credentials aren't set).
- **Scannable QR E-Tickets**: Real QR code encoding PNR, route, train, date & seats, plus **Copy PNR** and **Print / Save PDF**.
- **Protected Admin Console (`/admin`)**: Revenue & booking KPIs, live locked-seats monitor with **Force Release**, Recent Bookings table, and Add/Delete Train manager.
- **Security Ready**: `helmet` headers and `express-rate-limit` protecting auth & OTP endpoints.

---

## Local Quick Start

```powershell
cd d:\ritc-train-booking
npm install
npm run install:all
npm run dev
```

- **Frontend**: `http://localhost:5173`
- **Backend API**: `http://localhost:5000`
- **Local Dev Database**: Automatically connects to local MongoDB (`127.0.0.1:27017`) or MongoDB Atlas if configured; if no local MongoDB server is running in dev, it seamlessly falls back to `server/.local-db/` with zero downloads!
- **Dev Admin Account** (seeded in non-production mode only):
  - Email: `admin@onlinesmartbooking.in`
  - Password: `admin123`

---

## Email OTP Setup (Gmail SMTP)
Set in `server/.env`:
```env
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=your-email@gmail.com
SMTP_PASS=your-16-char-google-app-password
SMTP_FROM="Online Smart Booking <your-email@gmail.com>"
```

## Deploying to Render / Netlify
- **Render Blueprint**: `render.yaml` deploys both `online-smart-booking-api` and `online-smart-booking-web`. Add `MONGODB_URI` (MongoDB Atlas), `CLIENT_URL`, `ADMIN_EMAILS`, `SMTP_USER`, `SMTP_PASS`, and `VITE_API_URL`.
- **Netlify Frontend**: `netlify.toml` auto-configures `client/dist` + SPA redirects. Set `VITE_API_URL` to your Render API URL.
