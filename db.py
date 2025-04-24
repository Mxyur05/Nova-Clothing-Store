import json
import os
import sqlite3
from datetime import datetime
from werkzeug.security import generate_password_hash

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
INSTANCE_DIR = os.path.join(BASE_DIR, "instance")
DB_PATH = os.path.join(INSTANCE_DIR, "nova.db")

SEED_PRODUCTS = [
    # Men (7)
    ("nv-01", "Heavyweight Boxy Tee", "Men", "tee", 899, 1299, 4.8, "BESTSELLER", "240 GSM Combed Cotton",
     "Dropped shoulder boxy fit pre-shrunk for daily rotation.", ["#1e1e22", "#d8d3c8", "#4d6052"], ["S", "M", "L", "XL", "XXL"], 34, 1),
    ("nv-02", "Relaxed Linen Camp Shirt", "Men", "shirt", 1499, 1999, 4.7, "NEW", "55% Linen / 45% Cotton",
     "Breathable open-collar weave built for humid Indian summers.", ["#eae3d5", "#5f7a8a", "#3a3f38"], ["M", "L", "XL", "XXL"], 22, 2),
    ("nv-03", "Tapered Cargo Chinos", "Men", "trouser", 1599, 2299, 4.6, "", "Stretch Cotton Twill",
     "Six-pocket utility cut with subtle taper below the knee.", ["#635b4c", "#23262b", "#404f42"], ["S", "M", "L", "XL", "XXL"], 18, 3),
    ("nv-04", "Structured Utility Overshirt", "Men", "jacket", 2499, 3299, 4.9, "LIMITED", "290 GSM Brushed Twill",
     "Matte snap hardware and dual chest pockets for clean layering.", ["#465041", "#20242c", "#96795e"], ["M", "L", "XL"], 11, 4),
    ("nv-17", "Garment-Dyed Henley Tee", "Men", "tee", 949, 1399, 4.7, "", "230 GSM Slub Cotton",
     "Three-button placket henley washed for soft lived-in texture.", ["#38423b", "#1e1f23", "#c8bfae"], ["S", "M", "L", "XL", "XXL"], 25, 17),
    ("nv-18", "Oxford Button-Down Shirt", "Men", "shirt", 1649, 2299, 4.8, "BESTSELLER", "100% Cotton Oxford",
     "Midweight weave with locker loop and neat button-down collar.", ["#cfdbe6", "#f4f2ee", "#2c3440"], ["S", "M", "L", "XL", "XXL"], 21, 18),
    ("nv-19", "Corduroy Coach Jacket", "Men", "jacket", 2899, 4199, 4.9, "NEW", "8-Wale Cotton Corduroy",
     "Relaxed snap-front coach shell lined for breezy evening rides.", ["#4b3f35", "#1f2226", "#586255"], ["M", "L", "XL", "XXL"], 10, 19),

    # Women (7)
    ("nv-05", "Ribbed Mock-Neck Top", "Women", "tee", 799, 1199, 4.7, "BESTSELLER", "220 GSM Cotton Rib",
     "Soft sculpted neckline that pairs effortlessly with wide-leg bottoms.", ["#8b4a3c", "#1f1f24", "#e6dfd5"], ["XS", "S", "M", "L"], 29, 5),
    ("nv-06", "Crisp Poplin Boyfriend Shirt", "Women", "shirt", 1399, 1899, 4.6, "", "Organic Cotton Poplin",
     "Relaxed menswear-inspired drape with curved hem.", ["#dbe4ee", "#f3f1ec", "#2e3d4f"], ["XS", "S", "M", "L", "XL"], 20, 6),
    ("nv-07", "Pleated Wide-Leg Trousers", "Women", "trouser", 1699, 2399, 4.8, "NEW", "Fluid Poly-Viscose",
     "High-waist front pleats with crisp drape and side zip.", ["#262528", "#b9ab97", "#48515c"], ["XS", "S", "M", "L", "XL"], 17, 7),
    ("nv-08", "Relaxed Midi Shirt Dress", "Women", "dress", 2199, 2999, 4.9, "LIMITED", "Washed Cotton Slub",
     "Belted waist tie, side pockets, and ankle-skimming silhouette.", ["#7c4c3e", "#2b323b", "#dfd4c3"], ["XS", "S", "M", "L"], 14, 8),
    ("nv-20", "Tailored Linen Blazer", "Women", "jacket", 2999, 4499, 4.9, "LIMITED", "Linen-Cotton Blend",
     "Single-breasted relaxed lapel built for office-to-evening layering.", ["#d9cfc0", "#222429", "#5c645a"], ["XS", "S", "M", "L"], 9, 20),
    ("nv-21", "Tiered Poplin Wrap Dress", "Women", "dress", 2299, 3499, 4.8, "NEW", "Crisp Cotton Poplin",
     "Adjustable waist tie with full movement skirt and deep side pockets.", ["#6e4b45", "#252b34", "#eae4da"], ["XS", "S", "M", "L", "XL"], 13, 21),
    ("nv-22", "High-Rise Utility Joggers", "Women", "trouser", 1449, 2199, 4.6, "", "Brushed Stretch Twill",
     "Elasticated cuffs with cargo pockets and soft interior drawstring.", ["#3b4148", "#6d6557", "#1e2024"], ["XS", "S", "M", "L", "XL"], 24, 22),

    # Unisex (7)
    ("nv-09", "Essential Oversized Hoodie", "Unisex", "hoodie", 1899, 2699, 4.9, "BESTSELLER", "360 GSM Brushed Fleece",
     "Double-lined hood, zero-twist drawstrings, and kangaroo pocket.", ["#2f3640", "#8c5a44", "#cbd0d6"], ["S", "M", "L", "XL", "XXL"], 26, 9),
    ("nv-10", "Zip-Through Terry Hoodie", "Unisex", "hoodie", 2099, 2899, 4.7, "", "340 GSM Loopback Terry",
     "Two-way metal zipper designed for effortless travel layering.", ["#32363e", "#6d747e", "#6b3c35"], ["S", "M", "L", "XL"], 19, 10),
    ("nv-11", "Matte Nylon Bomber Jacket", "Unisex", "jacket", 2799, 3799, 4.8, "NEW", "Water-Repellent Nylon",
     "Lightweight shell with ribbed cuffs and internal welt pocket.", ["#272b33", "#536154", "#734137"], ["S", "M", "L", "XL"], 12, 11),
    ("nv-12", "Studio Graphic Boxy Tee", "Unisex", "tee", 999, 1499, 4.5, "", "230 GSM Bio-Washed Cotton",
     "Minimal tonal chest print on heavyweight unisex jersey.", ["#f0ece3", "#1c1f24", "#556473"], ["S", "M", "L", "XL"], 31, 12),
    ("nv-23", "Brushed Flannel Check Shirt", "Unisex", "shirt", 1549, 2299, 4.8, "BESTSELLER", "210 GSM Brushed Flannel",
     "Oversized layering shirt with dual flap pockets and matte buttons.", ["#4f3d38", "#2d3b46", "#3d463e"], ["S", "M", "L", "XL", "XXL"], 20, 23),
    ("nv-24", "Relaxed Parachute Trousers", "Unisex", "trouser", 1749, 2699, 4.7, "NEW", "Crisp Cotton-Nylon",
     "Knee darts and toggle hems switch effortlessly from wide to tapered.", ["#202328", "#666052", "#9da4aa"], ["XS", "S", "M", "L", "XL"], 16, 24),
    ("nv-25", "Garment-Washed Zip Hoodie", "Unisex", "hoodie", 2199, 3399, 4.9, "LIMITED", "380 GSM French Terry",
     "Boxy vintage-fade silhouette with antique brushed zipper.", ["#393c42", "#5d4c43", "#49564e"], ["S", "M", "L", "XL", "XXL"], 14, 25),

    # Accessories (7)
    ("nv-13", "Twill 6-Panel Studio Cap", "Accessories", "cap", 549, 799, 4.7, "BESTSELLER", "Washed Cotton Twill",
     "Unstructured curved brim with brushed metal adjuster clasp.", ["#2b2d31", "#9b4d34", "#d6cdb8"], ["OS"], 45, 13),
    ("nv-14", "Heavy Canvas Daily Tote", "Accessories", "tote", 699, 1099, 4.8, "NEW", "14 oz Cotton Canvas",
     "Fits a 16-inch laptop with reinforced straps and inner sleeve.", ["#e2dac9", "#242428", "#4d6052"], ["OS"], 38, 14),
    ("nv-15", "Merino Ribbed Watch Beanie", "Accessories", "beanie", 649, 999, 4.6, "", "Fine Cotton-Merino Knit",
     "Breathable cuff knit engineered for mild winters and late rides.", ["#23262d", "#7b4336", "#5e6a5e"], ["OS"], 28, 15),
    ("nv-16", "Braided Webbing Utility Belt", "Accessories", "belt", 599, 899, 4.5, "", "High-Tensile Cotton Web",
     "Anodized matte buckle with infinite micro-adjustable fit.", ["#222225", "#5a5343", "#3e4b40"], ["OS"], 40, 16),
    ("nv-26", "Structured Waxed Dad Cap", "Accessories", "cap", 699, 1099, 4.8, "NEW", "Waxed Cotton Canvas",
     "Weather-resistant low-profile cap with tonal embroidered vent eyelets.", ["#22252a", "#4e564a", "#6e5642"], ["OS"], 32, 26),
    ("nv-27", "Zippered Crossbody Tote", "Accessories", "tote", 899, 1399, 4.9, "BESTSELLER", "16 oz Heavy Canvas",
     "Top zip closure, padded sleeve, and detachable shoulder strap.", ["#1f2126", "#cfc5b2", "#475049"], ["OS"], 27, 27),
    ("nv-28", "Ribbed Fisherman Beanie", "Accessories", "beanie", 599, 949, 4.6, "", "Recycled Cotton Knit",
     "Short cuff silhouette with tight double-rib stitch that holds shape.", ["#26282e", "#5b5f66", "#71453a"], ["OS"], 35, 28),
]

SEED_PROMOS = [
    ("NOVA10", "percent", 10, 0, 1),
    ("FIRST200", "flat", 200, 1499, 1),
]


def get_conn():
    os.makedirs(INSTANCE_DIR, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def init_db():
    with get_conn() as conn:
        conn.executescript("""
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                full_name TEXT NOT NULL,
                email TEXT UNIQUE NOT NULL,
                phone TEXT DEFAULT '',
                password_hash TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS products (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                section TEXT NOT NULL,
                garment_type TEXT NOT NULL,
                price INTEGER NOT NULL,
                mrp INTEGER NOT NULL,
                rating REAL NOT NULL,
                tag TEXT DEFAULT '',
                fabric TEXT NOT NULL,
                description TEXT NOT NULL,
                colors_json TEXT NOT NULL,
                sizes_json TEXT NOT NULL,
                stock INTEGER NOT NULL DEFAULT 20,
                created_order INTEGER NOT NULL DEFAULT 0
            );

            CREATE TABLE IF NOT EXISTS promos (
                code TEXT PRIMARY KEY,
                discount_type TEXT NOT NULL,
                value INTEGER NOT NULL,
                min_subtotal INTEGER NOT NULL DEFAULT 0,
                active INTEGER NOT NULL DEFAULT 1
            );

            CREATE TABLE IF NOT EXISTS cart_items (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                session_id TEXT NOT NULL,
                product_id TEXT NOT NULL,
                size TEXT NOT NULL,
                color TEXT NOT NULL,
                qty INTEGER NOT NULL DEFAULT 1,
                UNIQUE(session_id, product_id, size, color),
                FOREIGN KEY(product_id) REFERENCES products(id)
            );

            CREATE TABLE IF NOT EXISTS wishlist (
                session_id TEXT NOT NULL,
                product_id TEXT NOT NULL,
                PRIMARY KEY(session_id, product_id),
                FOREIGN KEY(product_id) REFERENCES products(id)
            );

            CREATE TABLE IF NOT EXISTS orders (
                order_id TEXT PRIMARY KEY,
                session_id TEXT NOT NULL,
                user_id INTEGER,
                customer_name TEXT NOT NULL,
                phone TEXT NOT NULL,
                pincode TEXT NOT NULL,
                address TEXT NOT NULL,
                city TEXT NOT NULL,
                state TEXT NOT NULL,
                payment_method TEXT NOT NULL,
                payment_status TEXT NOT NULL,
                promo_code TEXT DEFAULT '',
                subtotal INTEGER NOT NULL,
                discount INTEGER NOT NULL,
                shipping INTEGER NOT NULL,
                total INTEGER NOT NULL,
                status TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS order_items (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                order_id TEXT NOT NULL,
                product_id TEXT NOT NULL,
                product_name TEXT NOT NULL,
                size TEXT NOT NULL,
                color TEXT NOT NULL,
                unit_price INTEGER NOT NULL,
                qty INTEGER NOT NULL,
                FOREIGN KEY(order_id) REFERENCES orders(order_id)
            );

            CREATE TABLE IF NOT EXISTS newsletter_subscribers (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                email TEXT UNIQUE NOT NULL,
                subscribed_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS addresses (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                label TEXT NOT NULL DEFAULT 'Home',
                full_name TEXT NOT NULL,
                phone TEXT NOT NULL,
                pincode TEXT NOT NULL,
                address TEXT NOT NULL,
                city TEXT NOT NULL,
                state TEXT NOT NULL,
                is_default INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                FOREIGN KEY(user_id) REFERENCES users(id)
            );

            CREATE TABLE IF NOT EXISTS support_tickets (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                ticket_id TEXT UNIQUE NOT NULL,
                user_id INTEGER NOT NULL,
                order_id TEXT DEFAULT '',
                topic TEXT NOT NULL,
                message TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'Open',
                created_at TEXT NOT NULL,
                FOREIGN KEY(user_id) REFERENCES users(id)
            );

            CREATE TABLE IF NOT EXISTS user_settings (
                user_id INTEGER PRIMARY KEY,
                email_order_updates INTEGER NOT NULL DEFAULT 1,
                drop_alerts INTEGER NOT NULL DEFAULT 1,
                default_payment TEXT NOT NULL DEFAULT 'COD',
                preferred_size TEXT NOT NULL DEFAULT 'M',
                updated_at TEXT NOT NULL,
                FOREIGN KEY(user_id) REFERENCES users(id)
            );
        """)

        order_cols = {r["name"] for r in conn.execute("PRAGMA table_info(orders)").fetchall()}
        if "user_id" not in order_cols:
            conn.execute("ALTER TABLE orders ADD COLUMN user_id INTEGER;")

        for p in SEED_PRODUCTS:
            conn.execute("""
                INSERT OR IGNORE INTO products
                (id, name, section, garment_type, price, mrp, rating, tag, fabric, description, colors_json, sizes_json, stock, created_order)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                p[0], p[1], p[2], p[3], p[4], p[5], p[6], p[7], p[8], p[9],
                json.dumps(p[10]), json.dumps(p[11]), p[12], p[13]
            ))

        for pr in SEED_PROMOS:
            conn.execute("""
                INSERT OR IGNORE INTO promos (code, discount_type, value, min_subtotal, active)
                VALUES (?, ?, ?, ?, ?)
            """, pr)

        conn.execute("""
            INSERT OR IGNORE INTO users (full_name, email, phone, password_hash, created_at)
            VALUES (?, ?, ?, ?, ?)
        """, (
            "Demo Shopper",
            "demo@novastore.in",
            "9876543210",
            generate_password_hash("NovaDemo123"),
            datetime.now().strftime("%Y-%m-%d %H:%M"),
        ))
        conn.commit()