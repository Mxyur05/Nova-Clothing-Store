# Nova: Clothing Store

![Python](https://img.shields.io/badge/Python-3.10+-111214?style=flat&logo=python&logoColor=white)
![Flask](https://img.shields.io/badge/Flask-3.x-111214?style=flat&logo=flask&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-3-374151?style=flat&logo=sqlite&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-ES6+-555c68?style=flat&logo=javascript&logoColor=white)

A Semester 4 full-stack apparel storefront built with Python (Flask), SQLite, Jinja2 templates, mobile-first responsive CSS, and Vanilla JavaScript. Features 28 seeded products across 4 sections, inline card quantity steppers (`− qty +` and `Remove`), a strict **4-unit per-product per-user cap**, hashed session authentication, login-gated transactional Cash on Delivery (COD) checkout, atomic inventory checks, a live season sale showcase, newsletter persistence, and graceful HTTP `503` payment-gateway outage handling.

> **Showcase Note:** No live merchant gateway is attached. **Cash on Delivery (COD)** completes end-to-end SQLite transactions with stock decrement and receipts. Online options (**UPI, Card, Net Banking, Wallets**) intentionally return **HTTP `503 Service Unavailable`** to demonstrate resilient failure UX with zero bag loss and one-click fallback to COD.

---

## Key Features

| Area | Details |
| --- | --- |
| **User Auth & Cart Sync** | Dedicated `/login`, `/register`, and `POST /logout` flows using Werkzeug password hashing (`scrypt`/`pbkdf2`), `HttpOnly` signed sessions, and safe `next` redirects. Guest bags and wishlists automatically merge into the user account on sign-in. |
| **Login-Gated Checkout** | Guests can browse, filter, and manage their bag freely, but checking out opens a Sign In Required gate (and `POST /api/checkout` enforces `401 Unauthorized` server-side). After signing in via `?checkout=1`, checkout opens automatically. |
| **4-Per-Product Cap & Inline Controls** | Clicking **Add to Bag** flips directly into `− qty +` and `Remove` controls on product cards, sale cards, and Quick View. Users can shop across any number of products, capped at **4 units per product per user** (enforced in `POST /api/cart`, `PATCH /api/cart/<id>`, `POST /api/checkout`, and guest-to-account merge). |
| **Sectioned Catalog (28 Items)** | **Men (7)**, **Women (7)**, **Unisex (7)**, and **Accessories (7)** shelves with section tiles, inline SVG garment renders, swatch switching, Quick View modal, live search, max-price slider, and 6 sort modes. |
| **Handset-Friendly Mobile UX** | 2-column shopping grid on phones (`<= 640px`), swipeable category pills, stacked touch-friendly stepper/Remove buttons, bottom-sheet modals, `100dvh` drawers with safe-area padding, and `16px` mobile inputs to avoid auto-zoom. |
| **Sale Section, Promos & Trust Bar** | Top-markdown showcase pulled dynamically from SQLite (up to 37% off), one-click Copy promo cards (`NOVA10` for 10% off; `FIRST200` for Rs. 200 off orders >= Rs. 1,499), and shipping/quality/exchange policy cards. |
| **Atomic Checkout & Hardening** | Validates Indian 10-digit mobile numbers and 6-digit pincodes, computes all totals strictly server-side from DB prices, performs atomic `stock >= qty` updates (rolling back with `409 Conflict` if short), sanitizes integer inputs, and sends `nosniff` / `DENY` security headers. |
| **Full Footer & Newsletter** | Multi-column black footer with section jumps, live policy/size-guide modals, and SQLite-backed email drop alerts (`POST /api/newsletter`). |

---

## Demo Showcase Account

Auto-seeded on first startup inside local `instance/nova.db`:

| Field | Value |
| --- | --- |
| **Email** | `demo@novastore.in` |
| **Password** | `NovaDemo123` |

---

## Quick Start (Local)

    git clone https://github.com/Mxyur05/Nova-Clothing-Store.git
    cd Nova-Clothing-Store
    python -m venv .venv
    # Windows PowerShell:
    .\.venv\Scripts\Activate.ps1
    pip install -r requirements.txt
    python app.py

Open `http://127.0.0.1:5050` in your browser. Database tables, 28 products, promo codes, and the demo account initialize automatically on import.

---

## Routes & REST API

### Web Routes
- `GET /` — Storefront, 28-item catalog, sale band, and footer
- `GET / POST /login` — Sign-in page (supports `?next=/?checkout=1`)
- `GET / POST /register` — Registration page (supports `?next=/?checkout=1`)
- `POST /logout` — Clears user session and starts a fresh guest session

### JSON Endpoints
- `GET /api/health` — Database, auth, per-product cap, and simulated gateway status
- `GET /api/me` — Active user session state and `max_per_product`
- `GET /api/sections` — Section item counts and starting prices
- `GET /api/products?section=&search=&max_price=&sort=` — Filtered & sorted catalog
- `GET /api/products/<id>` — Single product detail
- `GET /api/cart` · `POST /api/cart` · `PATCH /api/cart/<id>` · `DELETE /api/cart/<id>` · `DELETE /api/cart/product/<id>` — Persistent bag (max 4 units per product)
- `POST /api/cart/promo` — Server-side validation for `NOVA10` / `FIRST200`
- `GET /api/wishlist` · `POST /api/wishlist/toggle` — Saved items sync
- `POST /api/newsletter` — Saves drop-alert email subscribers to SQLite
- `POST /api/checkout` — Requires auth (`401`), processes COD atomically (`201`), checks stock (`409`), simulates online outage (`503`)
- `GET /api/orders` — Authenticated user order history

---

## Project Structure

    Nova-Clothing-Store/
    ├── app.py                  # Flask routes, auth, per-product cap, atomic checkout & API
    ├── db.py                   # SQLite schema, safe migrations & 28-product seed data
    ├── requirements.txt
    ├── LICENSE
    ├── README.md
    ├── templates/
    │   ├── index.html          # Storefront, sale band, footer & bottom-sheet modals
    │   ├── login.html          # Sign-in page
    │   └── register.html       # Account creation page
    └── static/
        ├── img/
        │   └── favicon.svg     # Monochrome N favicon
        ├── css/
        │   ├── styles.css      # Light grey + black desktop & handset-first theme
        │   └── auth.css        # Login & registration styling
        └── js/
            ├── svg.js          # Inline SVG garment renderer
            └── app.js          # API client, inline stepper/remove, checkout gate & filters

---

## Author

**Mayur Bipin Mishra** (`@Mxyur05`) — Semester 4 Full-Stack Web Engineering Showcase.  
Licensed under the MIT License.