# NOVA — Full-Stack Clothing Storefront

![Python](https://img.shields.io/badge/Python-3.10+-3776AB?style=flat&logo=python&logoColor=white)
![Flask](https://img.shields.io/badge/Flask-3.x-000000?style=flat&logo=flask&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-3-003B57?style=flat&logo=sqlite&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-ES6+-F7DF1E?style=flat&logo=javascript&logoColor=black)

A Semester 4 full-stack apparel storefront showcase built with Python (Flask), SQLite, Jinja2 templates, responsive CSS Grid/Flexbox, and Vanilla JavaScript. Designed to demonstrate end-to-end e-commerce flows — user authentication, sectioned catalog filtering, persistent cart/wishlist merging, promo validation, transactional Cash on Delivery orders, and graceful HTTP `503` payment-gateway outage handling.

> **Showcase Note:** No external payment processor or live merchant keys are connected. Cash on Delivery (COD) runs end-to-end against SQLite, while online payment options (UPI, Card, Net Banking, Wallets) intentionally return **HTTP `503 Service Unavailable`** to demonstrate resilient fallback UX without losing the customer's bag.

---

## Key Features

| Area | What it does |
| --- | --- |
| **User Accounts** | Dedicated `/login`, `/register`, and `POST /logout` flows using Werkzeug password hashing (`scrypt`/`pbkdf2`) and signed Flask sessions. |
| **Cart & Wishlist Sync** | Guest items added before login automatically merge into the user's SQLite-backed cart and wishlist upon sign-in or registration, and persist across sessions. |
| **Sectioned Catalog (16 Items)** | **Men**, **Women**, **Unisex**, and **Accessories** shelves with homepage section tiles, inline SVG garment renders, live search, max-price slider, and 6 sort modes (Featured, Price Low/High, Biggest Discount, Top Rated, Newest). |
| **Quick View & Variants** | Colorway swatches directly on product cards plus a quick-view modal with fabric notes, stock count, and size selection. |
| **Promos & Shipping** | Server-validated promo codes (`NOVA10` for 10% off; `FIRST200` for Rs. 200 off orders >= Rs. 1,499) and a live free-shipping progress bar above Rs. 1,999. |
| **Checkout & Outage Fallback** | Validates 10-digit Indian mobile numbers and 6-digit pincodes. **COD** writes the order transactionally to SQLite, decrements stock, and displays a receipt + Order History. **UPI / Card / Net Banking / Wallets** trigger a simulated HTTP `503` error banner with a one-click **Switch to COD** action. |

---

## Demo Showcase Account

A seeded account is created automatically on first run (local SQLite only):

| Field | Value |
| --- | --- |
| **Email** | `demo@novastore.in` |
| **Password** | `NovaDemo123` |

You can also register any new account from `/register` or browse and check out as a guest.

---

## Tech Stack

- **Backend:** Python 3, Flask 3.x, Werkzeug security utilities, SQLite3 (parameterized SQL queries)
- **Frontend:** HTML5 (Jinja2), CSS3 (Grid / Flexbox, custom properties), Vanilla JavaScript (Fetch API)
- **Graphics:** Zero-dependency inline SVG garment silhouettes (works completely offline)

---

## Quick Start (Local)

    git clone https://github.com/Mxyur05/Nova-Clothing-Store.git
    cd Nova-Clothing-Store
    python -m venv .venv
    # Windows PowerShell:
    .\.venv\Scripts\Activate.ps1
    pip install -r requirements.txt
    python app.py

Open `http://127.0.0.1:5050` in your browser. The SQLite database (`instance/nova.db`), seeded 16-item catalog, promos, and demo account initialize automatically.

---

## Pages & REST API

### Web Routes
- `GET /` — Sectioned storefront
- `GET / POST /login` — User sign-in page
- `GET / POST /register` — Account creation page
- `POST /logout` — Clears user session and resets guest bag

### JSON Endpoints
- `GET /api/health` — Database, auth, COD, and simulated gateway health status
- `GET /api/me` — Current authenticated user state
- `GET /api/sections` — Section item counts and starting prices
- `GET /api/products?section=&search=&max_price=&sort=` — Filtered and sorted catalog
- `GET /api/products/<id>` — Single product detail
- `GET /api/cart` · `POST /api/cart` · `PATCH /api/cart/<item_id>` · `DELETE /api/cart/<item_id>`
- `POST /api/cart/promo` — Validates `NOVA10` / `FIRST200` server-side
- `GET /api/wishlist` · `POST /api/wishlist/toggle`
- `POST /api/checkout` — Processes COD (`201`) or returns gateway outage (`503`) for online modes
- `GET /api/orders` — User-scoped (or guest session-scoped) order history

---

## Project Structure

    Nova-Clothing-Store/
    ├── app.py                  # Flask routes, auth, cart merge & checkout API
    ├── db.py                   # SQLite schema, migration & seed data
    ├── requirements.txt
    ├── LICENSE
    ├── README.md
    ├── templates/
    │   ├── index.html          # Main storefront
    │   ├── login.html          # Sign-in page
    │   └── register.html       # Registration page
    └── static/
        ├── css/
        │   ├── styles.css      # Storefront layout & components
        │   └── auth.css        # Login & registration card styling
        └── js/
            ├── svg.js          # Inline SVG garment renderer
            └── app.js          # Storefront API client & UI state

---

## Author

**Mayur Bipin Mishra** (`@Mxyur05`) — Semester 4 Full-Stack Web Engineering Showcase.  
Licensed under the MIT License.