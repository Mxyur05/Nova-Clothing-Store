# NOVA — Full-Stack Clothing Storefront

Full-stack e-commerce web app built with Python Flask, SQLite, HTML5, CSS3, and Vanilla JavaScript as a Semester 4 project.

## Features
- **Sectioned Catalog (16 products):** Men, Women, Unisex, and Accessories with homepage section tiles, section-grouped Featured view, live search, max-price slider, and multi-mode sorting (Featured, Price Low/High, Top Rated, Biggest Discount, Newest).
- **Color Swatches & Quick View:** Switch colorways on cards or open quick-view for fabric specs, stock count, and size selection.
- **SQLite-Backed Cart & Wishlist:** Persistent session-scoped bag and wishlist stored in SQLite, quantity controls, free shipping above Rs. 1,999, and server-validated promo codes (NOVA10 for 10% off, FIRST200 for Rs. 200 off orders >= Rs. 1,499).
- **Checkout & Simulated Gateway Downtime:** Cash on Delivery (COD) validates Indian 10-digit mobile and 6-digit pincode, writes the order transactionally to SQLite, decrements stock, and generates a receipt + Order History. Online methods (UPI, Card, Net Banking, Wallet) intentionally hit a simulated gateway outage returning HTTP 503 while preserving the user's bag.

## Tech Stack
- Backend: Python 3, Flask, SQLite3 (parameterized queries)
- Frontend: HTML5 (Jinja2), CSS3 (Grid / Flexbox), Vanilla JS (ES6+, Fetch API)

## Run Locally

    python -m venv .venv
    .\.venv\Scripts\Activate.ps1
    pip install -r requirements.txt
    python app.py

Open http://127.0.0.1:5050 in your browser.

## API Endpoints
- GET  /api/health
- GET  /api/products?section=&search=&max_price=&sort=
- GET  /api/products/<id>
- GET  /api/cart
- POST /api/cart
- PATCH /api/cart/<item_id>
- DELETE /api/cart/<item_id>
- POST /api/cart/promo
- GET  /api/wishlist
- POST /api/wishlist/toggle
- POST /api/checkout
- GET  /api/orders