

https://github.com/user-attachments/assets/8310b0dc-8f8c-4f8c-9285-89aa64f7a023

# Nova: Clothing Store

![Python](https://img.shields.io/badge/Python-3.10+-111214?style=flat&logo=python&logoColor=white)
![Flask](https://img.shields.io/badge/Flask-3.x-111214?style=flat&logo=flask&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-3-374151?style=flat&logo=sqlite&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-ES6+-555c68?style=flat&logo=javascript&logoColor=white)

A Semester 4 full-stack apparel storefront built with Python (Flask), SQLite, Jinja2 templates, mobile-first responsive CSS, and Vanilla JavaScript. Features 28 seeded products across 4 sections, inline card quantity steppers (`− qty +` and `Remove`), a strict **4-unit per-product per-user cap**, hashed session authentication, a full **`/account` User Portal** (**Orders, Addresses, Help & Support, Settings, About**), login-gated transactional Cash on Delivery (COD) checkout, atomic inventory checks + cancellation restocking, a live season sale showcase, newsletter persistence, and graceful HTTP `503` payment-gateway outage handling.

> **Showcase Note:** No live merchant gateway is attached. **Cash on Delivery (COD)** completes end-to-end SQLite transactions with stock decrement and receipts. Online options (**UPI, Card, Net Banking, Wallets**) intentionally return **HTTP `503 Service Unavailable`** to demonstrate resilient failure UX with zero bag loss and one-click fallback to COD.

---

## Key Features

| Area | Details |
| --- | --- |
| **User Account Portal (`/account`)** | Five dedicated tabs with hash deep-linking (`#orders`, `#addresses`, `#help`, `#settings`, `#about`): track or cancel `Confirmed` orders (with atomic stock restoration), manage saved delivery addresses (CRUD + default), raise SQLite-backed support tickets linked to orders, edit profile/preferences/password (demo password safely locked), and inspect live account stats + architecture details. |
| **User Auth & Cart Sync** | Dedicated `/login`, `/register`, and `POST /logout` flows using Werkzeug password hashing (`scrypt`/`pbkdf2`), `HttpOnly` signed sessions, and safe `next` redirects. Guest bags and wishlists automatically merge into the user account on sign-in. |
| **Login-Gated Checkout** | Guests can browse, filter, and manage their bag freely, while checkout opens a Sign In Required gate (`401 Unauthorized` server-side). Signed-in users get saved-address auto-fill and an optional "Save address" checkbox on checkout. |
| **4-Per-Product Cap & Inline Controls** | Clicking **Add to Bag** flips directly into `− qty +` and `Remove` controls on product cards, sale cards, and Quick View. Users can shop across any number of products, capped at **4 units per product per user** across backend APIs and guest merge. |
| **Sectioned Catalog (28 Items)** | **Men (7)**, **Women (7)**, **Unisex (7)**, and **Accessories (7)** shelves with section tiles, inline SVG garment renders, swatch switching, Quick View modal, live search, max-price slider, and 6 sort modes. |
| **Handset-Friendly Mobile UX** | 2-column shopping grid on phones (`<= 640px`), swipeable category pills & account tabs, stacked stepper/Remove buttons, bottom-sheet modals, `100dvh` drawers with safe-area padding, and `16px` mobile inputs. |
| **Sale Section, Promos & Footer** | Top-markdown showcase pulled dynamically from SQLite (up to 37% off), Copy promo cards (`NOVA10` for 10% off; `FIRST200` for Rs. 200 off orders >= Rs. 1,499), trust strip, and multi-column black footer with SQLite newsletter signups. |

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
- `GET /account` — Authenticated user portal (`#orders`, `#addresses`, `#help`, `#settings`, `#about`)
- `GET / POST /login` · `GET / POST /register` · `POST /logout` — Session authentication

### JSON Endpoints
- `GET /api/health` · `GET /api/me` · `GET /api/sections`
- `GET /api/products?section=&search=&max_price=&sort=` · `GET /api/products/<id>`
- `GET / POST /api/cart` · `PATCH / DELETE /api/cart/<id>` · `DELETE /api/cart/product/<id>`
- `POST /api/cart/promo` — Server-side validation for `NOVA10` / `FIRST200`
- `GET /api/wishlist` · `POST /api/wishlist/toggle` · `POST /api/wishlist/clear`
- `POST /api/newsletter` — Drop-alert email signup
- `GET / PATCH /api/account/profile` · `PATCH /api/account/settings` · `POST /api/account/password`
- `GET / POST /api/addresses` · `PATCH / DELETE /api/addresses/<id>` · `POST /api/addresses/<id>/default`
- `GET / POST /api/support/tickets` — Order-linked customer help tickets
- `POST /api/checkout` — Requires auth (`401`), processes COD atomically (`201`), checks stock (`409`), simulates online outage (`503`)
- `GET /api/orders` · `POST /api/orders/<order_id>/cancel` — User order history & atomic stock-restoring cancellation

---

## Project Structure

    Nova-Clothing-Store/
    ├── app.py                  # Flask routes, auth, account APIs, atomic checkout & cancel
    ├── db.py                   # SQLite schema (11 tables) & 28-product seed data
    ├── requirements.txt
    ├── LICENSE
    ├── README.md
    ├── templates/
    │   ├── index.html          # Storefront, sale band, footer & modals
    │   ├── account.html        # User portal (Orders, Addresses, Help, Settings, About)
    │   ├── login.html          # Sign-in page
    │   └── register.html       # Account creation page
    └── static/
        ├── img/
        │   └── favicon.svg
        ├── css/
        │   ├── styles.css      # Light grey + black desktop & handset-first theme
        │   ├── account.css     # User portal layout & mobile swipeable tabs
        │   └── auth.css        # Login & registration styling
        └── js/
            ├── svg.js          # Inline SVG garment renderer
            ├── app.js          # Catalog, inline stepper/remove, checkout saved-address picker
            └── account.js      # User portal client (CRUD, tickets, settings & cancel)

---

## Author

**Mayur Bipin Mishra** (`@Mxyur05`) — Semester 4 Full-Stack Web Engineering Showcase.  
Licensed under the MIT License.
