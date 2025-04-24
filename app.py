import json
import os
import re
import secrets
import sqlite3
import uuid
from datetime import datetime, timedelta
from flask import Flask, jsonify, redirect, render_template, request, session, url_for
from werkzeug.security import check_password_hash, generate_password_hash
from db import INSTANCE_DIR, get_conn, init_db

app = Flask(__name__)


def load_secret_key():
    env_key = os.environ.get("NOVA_SECRET_KEY")
    if env_key:
        return env_key
    os.makedirs(INSTANCE_DIR, exist_ok=True)
    key_file = os.path.join(INSTANCE_DIR, ".secret_key")
    if os.path.exists(key_file):
        with open(key_file, "r", encoding="utf-8") as fh:
            return fh.read().strip()
    key = secrets.token_hex(24)
    with open(key_file, "w", encoding="utf-8") as fh:
        fh.write(key)
    return key


app.secret_key = load_secret_key()
app.config["PERMANENT_SESSION_LIFETIME"] = timedelta(days=14)
app.config["SESSION_COOKIE_SAMESITE"] = "Lax"
app.config["SESSION_COOKIE_HTTPONLY"] = True

# Ensure DB schema and seed rows exist for both `python app.py` and WSGI hosts
init_db()

SECTIONS = ("Men", "Women", "Unisex", "Accessories")
SORT_MAP = {
    "featured": "created_order ASC",
    "price_asc": "price ASC, created_order ASC",
    "price_desc": "price DESC, created_order ASC",
    "rating": "rating DESC, created_order ASC",
    "discount": "(CAST(mrp - price AS REAL) / mrp) DESC, created_order ASC",
    "newest": "created_order DESC",
}
FREE_SHIP_THRESHOLD = 1999
SHIPPING_FEE = 99
MAX_QTY_PER_PRODUCT = 4
ONLINE_METHODS = {"UPI", "Card", "NetBanking", "Wallet"}
VALID_ADDR_LABELS = {"Home", "Work", "Other"}
VALID_SIZES = {"XS", "S", "M", "L", "XL", "XXL"}
VALID_TICKET_TOPICS = {"Order Status", "Size Exchange", "Address Change", "Payment / COD", "Other"}
DEMO_EMAIL = "demo@novastore.in"


class OutOfStockError(Exception):
    def __init__(self, product_name):
        super().__init__(product_name)
        self.product_name = product_name


@app.after_request
def add_security_headers(response):
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return response


def safe_int(value, default=None):
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def get_current_user():
    uid = session.get("user_id")
    if not uid:
        return None
    name = session.get("user_name", "Shopper")
    return {
        "id": uid,
        "name": name,
        "first_name": name.split()[0],
        "email": session.get("user_email", ""),
        "phone": session.get("user_phone", ""),
    }


def require_auth_json():
    uid = session.get("user_id")
    if not uid:
        return None, (jsonify({"ok": False, "code": "AUTH_REQUIRED", "message": "Please sign in first."}), 401)
    return uid, None


def get_owner_key():
    uid = session.get("user_id")
    if uid:
        return f"user:{uid}"
    if "nova_sid" not in session:
        session["nova_sid"] = str(uuid.uuid4())
        session.permanent = True
    return session["nova_sid"]


def safe_next_url(target):
    if target and target.startswith("/") and not target.startswith("//"):
        return target
    return url_for("index")


def validate_address_fields(data):
    label = str(data.get("label", "Home")).strip()
    if label not in VALID_ADDR_LABELS:
        label = "Home"
    full_name = str(data.get("full_name") or data.get("name") or "").strip()
    phone = str(data.get("phone", "")).strip()
    pincode = str(data.get("pincode", "")).strip()
    address = str(data.get("address", "")).strip()
    city = str(data.get("city", "")).strip()
    state = str(data.get("state", "")).strip()

    if len(full_name) < 2:
        return None, "Enter a valid full name."
    if not re.fullmatch(r"[6-9]\d{9}", phone):
        return None, "Enter a valid 10-digit Indian mobile number."
    if not re.fullmatch(r"\d{6}", pincode):
        return None, "Enter a valid 6-digit Indian pincode."
    if len(address) < 6 or len(city) < 2 or len(state) < 2:
        return None, "Please complete your full delivery address."

    return {
        "label": label,
        "full_name": full_name,
        "phone": phone,
        "pincode": pincode,
        "address": address,
        "city": city,
        "state": state,
    }, None


def get_user_settings_row(conn, user_id):
    row = conn.execute(
        "SELECT email_order_updates, drop_alerts, default_payment, preferred_size, updated_at FROM user_settings WHERE user_id = ?",
        (user_id,),
    ).fetchone()
    if row:
        return {
            "email_order_updates": bool(row["email_order_updates"]),
            "drop_alerts": bool(row["drop_alerts"]),
            "default_payment": row["default_payment"],
            "preferred_size": row["preferred_size"],
            "updated_at": row["updated_at"],
        }
    return {
        "email_order_updates": True,
        "drop_alerts": True,
        "default_payment": "COD",
        "preferred_size": "M",
        "updated_at": "",
    }


def get_product_qty_in_cart(conn, owner_key, product_id):
    row = conn.execute(
        "SELECT COALESCE(SUM(qty), 0) AS total_qty FROM cart_items WHERE session_id = ? AND product_id = ?",
        (owner_key, product_id),
    ).fetchone()
    return int(row["total_qty"])


def merge_guest_into_user(conn, guest_sid, user_id):
    if not guest_sid or guest_sid.startswith("user:"):
        return
    user_key = f"user:{user_id}"
    dropped = 0

    guest_cart = conn.execute(
        "SELECT product_id, size, color, qty FROM cart_items WHERE session_id = ? ORDER BY id ASC",
        (guest_sid,),
    ).fetchall()
    for row in guest_cart:
        prod = conn.execute("SELECT stock FROM products WHERE id = ?", (row["product_id"],)).fetchone()
        if not prod or prod["stock"] <= 0:
            dropped += row["qty"]
            continue

        user_prod_qty = get_product_qty_in_cart(conn, user_key, row["product_id"])
        remaining_for_product = max(0, MAX_QTY_PER_PRODUCT - user_prod_qty)
        if remaining_for_product <= 0:
            dropped += row["qty"]
            continue

        existing = conn.execute(
            "SELECT id, qty FROM cart_items WHERE session_id = ? AND product_id = ? AND size = ? AND color = ?",
            (user_key, row["product_id"], row["size"], row["color"]),
        ).fetchone()
        can_take = min(row["qty"], remaining_for_product)
        if existing:
            room_stock = max(0, prod["stock"] - existing["qty"])
            take = min(can_take, room_stock)
            if take > 0:
                conn.execute("UPDATE cart_items SET qty = ? WHERE id = ?", (existing["qty"] + take, existing["id"]))
            dropped += max(0, row["qty"] - take)
        else:
            take = min(can_take, prod["stock"])
            if take > 0:
                conn.execute(
                    "INSERT INTO cart_items (session_id, product_id, size, color, qty) VALUES (?, ?, ?, ?, ?)",
                    (user_key, row["product_id"], row["size"], row["color"], take),
                )
            dropped += max(0, row["qty"] - take)
    conn.execute("DELETE FROM cart_items WHERE session_id = ?", (guest_sid,))

    if dropped > 0:
        session["nova_notice"] = (
            f"Limit is {MAX_QTY_PER_PRODUCT} units per product — {dropped} extra unit(s) could not be merged."
        )

    guest_wish = conn.execute(
        "SELECT product_id FROM wishlist WHERE session_id = ?", (guest_sid,)
    ).fetchall()
    for row in guest_wish:
        conn.execute(
            "INSERT OR IGNORE INTO wishlist (session_id, product_id) VALUES (?, ?)",
            (user_key, row["product_id"]),
        )
    conn.execute("DELETE FROM wishlist WHERE session_id = ?", (guest_sid,))


def row_to_product(row):
    discount_pct = round(((row["mrp"] - row["price"]) / row["mrp"]) * 100) if row["mrp"] > row["price"] else 0
    return {
        "id": row["id"],
        "name": row["name"],
        "section": row["section"],
        "type": row["garment_type"],
        "price": row["price"],
        "mrp": row["mrp"],
        "discount_pct": discount_pct,
        "rating": row["rating"],
        "tag": row["tag"],
        "fabric": row["fabric"],
        "description": row["description"],
        "colors": json.loads(row["colors_json"]),
        "sizes": json.loads(row["sizes_json"]),
        "stock": row["stock"],
    }


def build_cart_payload(conn, owner_key, consume_notice=False):
    rows = conn.execute("""
        SELECT c.id, c.product_id, c.size, c.color, c.qty,
               p.name, p.section, p.garment_type, p.price, p.mrp, p.stock
        FROM cart_items c
        JOIN products p ON p.id = c.product_id
        WHERE c.session_id = ?
        ORDER BY c.id DESC
    """, (owner_key,)).fetchall()

    product_totals = {}
    for r in rows:
        pid = r["product_id"]
        product_totals[pid] = product_totals.get(pid, 0) + int(r["qty"])

    items = []
    subtotal = 0
    count = 0
    for r in rows:
        line_total = r["price"] * r["qty"]
        subtotal += line_total
        count += r["qty"]
        items.append({
            "id": r["id"],
            "product_id": r["product_id"],
            "name": r["name"],
            "section": r["section"],
            "type": r["garment_type"],
            "size": r["size"],
            "color": r["color"],
            "price": r["price"],
            "mrp": r["mrp"],
            "qty": r["qty"],
            "product_total_qty": product_totals[r["product_id"]],
            "line_total": line_total,
            "stock": r["stock"],
        })

    if subtotal == 0 and session.get("nova_promo"):
        session.pop("nova_promo", None)

    promo_code = session.get("nova_promo", "")
    discount = 0
    promo_note = ""
    if promo_code and subtotal > 0:
        promo = conn.execute(
            "SELECT code, discount_type, value, min_subtotal FROM promos WHERE code = ? AND active = 1",
            (promo_code,),
        ).fetchone()
        if promo and subtotal >= promo["min_subtotal"]:
            if promo["discount_type"] == "percent":
                discount = round(subtotal * (promo["value"] / 100.0))
                promo_note = f"{promo['code']} applied ({promo['value']}% off)."
            else:
                discount = min(subtotal, promo["value"])
                promo_note = f"{promo['code']} applied (Rs. {promo['value']} off)."
        elif promo:
            promo_note = f"Add Rs. {promo['min_subtotal'] - subtotal:,} more to activate {promo_code}."
            promo_code = ""
        else:
            session.pop("nova_promo", None)
            promo_code = ""

    net = max(0, subtotal - discount)
    shipping = 0 if (net == 0 or net >= FREE_SHIP_THRESHOLD) else SHIPPING_FEE
    notice = session.pop("nova_notice", "") if consume_notice else ""
    return {
        "items": items,
        "count": count,
        "max_per_product": MAX_QTY_PER_PRODUCT,
        "product_totals": product_totals,
        "subtotal": subtotal,
        "promo_code": promo_code,
        "promo_note": promo_note,
        "discount": discount,
        "shipping": shipping,
        "free_ship_threshold": FREE_SHIP_THRESHOLD,
        "total": net + shipping,
        "notice": notice,
    }


@app.route("/favicon.ico")
def favicon():
    return ("", 204)


@app.route("/")
def index():
    get_owner_key()
    return render_template("index.html", user=get_current_user(), max_per_product=MAX_QTY_PER_PRODUCT)


@app.route("/account")
def account():
    user = get_current_user()
    if not user:
        return redirect(url_for("login", next="/account"))
    return render_template("account.html", user=user, max_per_product=MAX_QTY_PER_PRODUCT, demo_email=DEMO_EMAIL)


@app.route("/login", methods=["GET", "POST"])
def login():
    if get_current_user():
        return redirect(url_for("index"))

    error = ""
    email_val = ""
    next_url = request.args.get("next", "") or request.form.get("next", "")
    notice = "You have been logged out." if request.args.get("logged_out") == "1" else ""

    if request.method == "POST":
        email_val = request.form.get("email", "").strip().lower()
        password = request.form.get("password", "")
        with get_conn() as conn:
            user = conn.execute(
                "SELECT id, full_name, email, phone, password_hash FROM users WHERE email = ?",
                (email_val,),
            ).fetchone()
            if not user or not check_password_hash(user["password_hash"], password):
                error = "Invalid email or password."
            else:
                guest_sid = session.get("nova_sid")
                merge_guest_into_user(conn, guest_sid, user["id"])
                conn.commit()
                session["user_id"] = user["id"]
                session["user_name"] = user["full_name"]
                session["user_email"] = user["email"]
                session["user_phone"] = user["phone"] or ""
                session.permanent = True
                return redirect(safe_next_url(next_url))

    return render_template("login.html", error=error, notice=notice, email=email_val, next_url=next_url)


@app.route("/register", methods=["GET", "POST"])
def register():
    if get_current_user():
        return redirect(url_for("index"))

    error = ""
    next_url = request.args.get("next", "") or request.form.get("next", "")
    form_data = {"full_name": "", "email": "", "phone": ""}

    if request.method == "POST":
        full_name = request.form.get("full_name", "").strip()
        email = request.form.get("email", "").strip().lower()
        phone = request.form.get("phone", "").strip()
        password = request.form.get("password", "")
        confirm = request.form.get("confirm_password", "")
        form_data = {"full_name": full_name, "email": email, "phone": phone}

        if len(full_name) < 2:
            error = "Enter your full name."
        elif not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
            error = "Enter a valid email address."
        elif phone and not re.fullmatch(r"[6-9]\d{9}", phone):
            error = "Mobile number must be 10 digits (or leave blank)."
        elif len(password) < 6:
            error = "Password must be at least 6 characters."
        elif password != confirm:
            error = "Passwords do not match."
        else:
            try:
                with get_conn() as conn:
                    cur = conn.execute(
                        "INSERT INTO users (full_name, email, phone, password_hash, created_at) VALUES (?, ?, ?, ?, ?)",
                        (full_name, email, phone, generate_password_hash(password), datetime.now().strftime("%Y-%m-%d %H:%M")),
                    )
                    user_id = cur.lastrowid
                    guest_sid = session.get("nova_sid")
                    merge_guest_into_user(conn, guest_sid, user_id)
                    conn.commit()
                session["user_id"] = user_id
                session["user_name"] = full_name
                session["user_email"] = email
                session["user_phone"] = phone
                session.permanent = True
                return redirect(safe_next_url(next_url))
            except sqlite3.IntegrityError:
                error = "An account with that email already exists. Try signing in."

    return render_template("register.html", error=error, form=form_data, next_url=next_url)


@app.route("/logout", methods=["POST"])
def logout():
    for key in ("user_id", "user_name", "user_email", "user_phone", "nova_promo", "nova_notice"):
        session.pop(key, None)
    session["nova_sid"] = str(uuid.uuid4())
    return redirect(url_for("login", logged_out=1))


@app.route("/api/me")
def api_me():
    user = get_current_user()
    return jsonify({"authenticated": bool(user), "user": user, "max_per_product": MAX_QTY_PER_PRODUCT})


@app.route("/api/health")
def health():
    return jsonify({
        "status": "ok",
        "database": "sqlite",
        "auth": "session-hashed",
        "max_per_product": MAX_QTY_PER_PRODUCT,
        "cod_service": "operational",
        "online_payment_gateway": "down",
        "gateway_message": "Online payment servers are currently experiencing an outage (HTTP 503). COD remains live.",
    })


@app.route("/api/sections")
def sections_summary():
    with get_conn() as conn:
        rows = conn.execute("""
            SELECT section, COUNT(*) AS item_count, MIN(price) AS starting_price
            FROM products
            GROUP BY section
        """).fetchall()
    by_sec = {r["section"]: {"section": r["section"], "count": r["item_count"], "starting_price": r["starting_price"]} for r in rows}
    ordered = [by_sec[s] for s in SECTIONS if s in by_sec]
    return jsonify({"sections": ordered})


@app.route("/api/products")
def list_products():
    section = request.args.get("section", "All").strip()
    search = request.args.get("search", "").strip()
    sort_key = request.args.get("sort", "featured").strip()
    min_price = request.args.get("min_price", type=int)
    max_price = request.args.get("max_price", type=int)

    clauses = []
    params = []
    if section and section != "All":
        clauses.append("section = ?")
        params.append(section)
    if search:
        like = f"%{search}%"
        clauses.append("(name LIKE ? OR section LIKE ? OR fabric LIKE ? OR description LIKE ?)")
        params.extend([like, like, like, like])
    if min_price is not None:
        clauses.append("price >= ?")
        params.append(min_price)
    if max_price is not None:
        clauses.append("price <= ?")
        params.append(max_price)

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    order_sql = SORT_MAP.get(sort_key, SORT_MAP["featured"])

    with get_conn() as conn:
        rows = conn.execute(f"SELECT * FROM products {where_sql} ORDER BY {order_sql}", params).fetchall()
        bounds = conn.execute("SELECT MIN(price) AS min_p, MAX(price) AS max_p FROM products").fetchone()
    return jsonify({
        "products": [row_to_product(r) for r in rows],
        "count": len(rows),
        "price_bounds": {"min": bounds["min_p"] or 0, "max": bounds["max_p"] or 3000},
    })


@app.route("/api/products/<product_id>")
def product_detail(product_id):
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM products WHERE id = ?", (product_id,)).fetchone()
    if not row:
        return jsonify({"ok": False, "message": "Product not found."}), 404
    return jsonify({"ok": True, "product": row_to_product(row)})


@app.route("/api/cart", methods=["GET"])
def get_cart():
    owner = get_owner_key()
    with get_conn() as conn:
        return jsonify(build_cart_payload(conn, owner, consume_notice=True))


@app.route("/api/cart", methods=["POST"])
def add_to_cart():
    owner = get_owner_key()
    data = request.get_json(silent=True) or {}
    product_id = str(data.get("product_id", "")).strip()
    qty = safe_int(data.get("qty", 1), default=None)
    if qty is None or qty < 1 or qty > MAX_QTY_PER_PRODUCT:
        return jsonify({"ok": False, "message": f"Quantity must be between 1 and {MAX_QTY_PER_PRODUCT}."}), 400

    with get_conn() as conn:
        prod = conn.execute("SELECT * FROM products WHERE id = ?", (product_id,)).fetchone()
        if not prod:
            return jsonify({"ok": False, "message": "Product not found."}), 404
        if prod["stock"] <= 0:
            return jsonify({"ok": False, "message": "This item is currently out of stock."}), 409

        current_prod_qty = get_product_qty_in_cart(conn, owner, product_id)
        if current_prod_qty + qty > MAX_QTY_PER_PRODUCT:
            payload = build_cart_payload(conn, owner)
            payload.update({
                "ok": False,
                "code": "PRODUCT_LIMIT_REACHED",
                "message": f"Limit reached: max {MAX_QTY_PER_PRODUCT} units of {prod['name']} per user.",
            })
            return jsonify(payload), 400

        colors = json.loads(prod["colors_json"])
        sizes = json.loads(prod["sizes_json"])
        color = data.get("color") if data.get("color") in colors else colors[0]
        size = data.get("size") if data.get("size") in sizes else ("M" if "M" in sizes else sizes[0])

        existing = conn.execute(
            "SELECT id, qty FROM cart_items WHERE session_id = ? AND product_id = ? AND size = ? AND color = ?",
            (owner, product_id, size, color),
        ).fetchone()
        if existing:
            if existing["qty"] + qty > prod["stock"]:
                return jsonify({"ok": False, "message": f"Only {prod['stock']} unit(s) left in stock."}), 409
            conn.execute("UPDATE cart_items SET qty = ? WHERE id = ?", (existing["qty"] + qty, existing["id"]))
        else:
            if qty > prod["stock"]:
                return jsonify({"ok": False, "message": f"Only {prod['stock']} unit(s) left in stock."}), 409
            conn.execute(
                "INSERT INTO cart_items (session_id, product_id, size, color, qty) VALUES (?, ?, ?, ?, ?)",
                (owner, product_id, size, color, qty),
            )
        conn.commit()
        payload = build_cart_payload(conn, owner)
    new_prod_qty = payload["product_totals"].get(product_id, qty)
    payload["ok"] = True
    payload["message"] = f"Added {prod['name']} ({size}) — {new_prod_qty}/{MAX_QTY_PER_PRODUCT} for this item."
    return jsonify(payload), 201


@app.route("/api/cart/<int:item_id>", methods=["PATCH"])
def update_cart_item(item_id):
    owner = get_owner_key()
    data = request.get_json(silent=True) or {}

    with get_conn() as conn:
        row = conn.execute("""
            SELECT c.id, c.product_id, c.qty, p.stock, p.name FROM cart_items c
            JOIN products p ON p.id = c.product_id
            WHERE c.id = ? AND c.session_id = ?
        """, (item_id, owner)).fetchone()
        if not row:
            return jsonify({"ok": False, "message": "Cart item not found."}), 404

        if "delta" in data:
            delta = safe_int(data.get("delta"), default=None)
            if delta is None:
                return jsonify({"ok": False, "message": "Invalid quantity change."}), 400
            new_qty = row["qty"] + delta
        else:
            new_qty = safe_int(data.get("qty"), default=None)
            if new_qty is None:
                return jsonify({"ok": False, "message": "Invalid quantity."}), 400

        if new_qty <= 0:
            conn.execute("DELETE FROM cart_items WHERE id = ? AND session_id = ?", (item_id, owner))
        else:
            current_prod_qty = get_product_qty_in_cart(conn, owner, row["product_id"])
            other_prod_qty = current_prod_qty - row["qty"]
            if other_prod_qty + new_qty > MAX_QTY_PER_PRODUCT:
                payload = build_cart_payload(conn, owner)
                payload.update({
                    "ok": False,
                    "code": "PRODUCT_LIMIT_REACHED",
                    "message": f"Limit reached: max {MAX_QTY_PER_PRODUCT} units of {row['name']} per user.",
                })
                return jsonify(payload), 400
            if new_qty > row["stock"]:
                payload = build_cart_payload(conn, owner)
                payload.update({
                    "ok": False,
                    "message": f"Only {row['stock']} unit(s) of {row['name']} left in stock.",
                })
                return jsonify(payload), 409
            conn.execute(
                "UPDATE cart_items SET qty = ? WHERE id = ? AND session_id = ?",
                (new_qty, item_id, owner),
            )
        conn.commit()
        payload = build_cart_payload(conn, owner)
        payload["ok"] = True
        return jsonify(payload)


@app.route("/api/cart/<int:item_id>", methods=["DELETE"])
def delete_cart_item(item_id):
    owner = get_owner_key()
    with get_conn() as conn:
        conn.execute("DELETE FROM cart_items WHERE id = ? AND session_id = ?", (item_id, owner))
        conn.commit()
        payload = build_cart_payload(conn, owner)
        payload["ok"] = True
        return jsonify(payload)


@app.route("/api/cart/product/<product_id>", methods=["DELETE"])
def delete_product_from_cart(product_id):
    owner = get_owner_key()
    with get_conn() as conn:
        prod = conn.execute("SELECT name FROM products WHERE id = ?", (product_id,)).fetchone()
        conn.execute("DELETE FROM cart_items WHERE session_id = ? AND product_id = ?", (owner, product_id))
        conn.commit()
        payload = build_cart_payload(conn, owner)
        payload["ok"] = True
        payload["message"] = f"Removed {prod['name']} from your bag." if prod else "Item removed from bag."
        return jsonify(payload)


@app.route("/api/cart/promo", methods=["POST"])
def apply_promo():
    owner = get_owner_key()
    data = request.get_json(silent=True) or {}
    code = str(data.get("code", "")).strip().upper()
    with get_conn() as conn:
        if not code:
            session.pop("nova_promo", None)
            payload = build_cart_payload(conn, owner)
            payload.update({"ok": True, "promo_msg": "Promo code cleared."})
            return jsonify(payload)

        promo = conn.execute(
            "SELECT * FROM promos WHERE code = ? AND active = 1", (code,)
        ).fetchone()
        cart = build_cart_payload(conn, owner)
        if not promo:
            return jsonify({"ok": False, "promo_msg": "Invalid code. Try NOVA10 or FIRST200."}), 400
        if cart["subtotal"] < promo["min_subtotal"]:
            return jsonify({
                "ok": False,
                "promo_msg": f"{code} needs a minimum bag value of Rs. {promo['min_subtotal']:,}.",
            }), 400
        session["nova_promo"] = code
        payload = build_cart_payload(conn, owner)
        payload.update({"ok": True, "promo_msg": payload["promo_note"]})
        return jsonify(payload)


@app.route("/api/wishlist", methods=["GET"])
def get_wishlist():
    owner = get_owner_key()
    with get_conn() as conn:
        rows = conn.execute("""
            SELECT p.* FROM wishlist w
            JOIN products p ON p.id = w.product_id
            WHERE w.session_id = ?
            ORDER BY p.created_order ASC
        """, (owner,)).fetchall()
    items = [row_to_product(r) for r in rows]
    return jsonify({"ids": [i["id"] for i in items], "items": items})


@app.route("/api/wishlist/toggle", methods=["POST"])
def toggle_wishlist():
    owner = get_owner_key()
    data = request.get_json(silent=True) or {}
    product_id = str(data.get("product_id", "")).strip()
    with get_conn() as conn:
        prod = conn.execute("SELECT id, name FROM products WHERE id = ?", (product_id,)).fetchone()
        if not prod:
            return jsonify({"ok": False, "message": "Product not found."}), 404
        exists = conn.execute(
            "SELECT 1 FROM wishlist WHERE session_id = ? AND product_id = ?", (owner, product_id)
        ).fetchone()
        if exists:
            conn.execute("DELETE FROM wishlist WHERE session_id = ? AND product_id = ?", (owner, product_id))
            saved = False
        else:
            conn.execute("INSERT INTO wishlist (session_id, product_id) VALUES (?, ?)", (owner, product_id))
            saved = True
        conn.commit()
        rows = conn.execute("""
            SELECT p.* FROM wishlist w
            JOIN products p ON p.id = w.product_id
            WHERE w.session_id = ?
            ORDER BY p.created_order ASC
        """, (owner,)).fetchall()
    items = [row_to_product(r) for r in rows]
    return jsonify({"ok": True, "saved": saved, "ids": [i["id"] for i in items], "items": items})


@app.route("/api/wishlist/clear", methods=["POST"])
def clear_wishlist():
    owner = get_owner_key()
    with get_conn() as conn:
        conn.execute("DELETE FROM wishlist WHERE session_id = ?", (owner,))
        conn.commit()
    return jsonify({"ok": True, "ids": [], "items": [], "message": "Saved wishlist cleared."})


@app.route("/api/newsletter", methods=["POST"])
def subscribe_newsletter():
    data = request.get_json(silent=True) or {}
    email = str(data.get("email", "")).strip().lower()
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        return jsonify({"ok": False, "message": "Enter a valid email address."}), 400
    with get_conn() as conn:
        exists = conn.execute(
            "SELECT 1 FROM newsletter_subscribers WHERE email = ?", (email,)
        ).fetchone()
        if exists:
            return jsonify({"ok": True, "message": "You are already subscribed to drop alerts."})
        conn.execute(
            "INSERT INTO newsletter_subscribers (email, subscribed_at) VALUES (?, ?)",
            (email, datetime.now().strftime("%Y-%m-%d %H:%M")),
        )
        conn.commit()
    return jsonify({"ok": True, "message": "Subscribed! Early drop alerts will hit your inbox."}), 201


@app.route("/api/account/profile", methods=["GET"])
def get_account_profile():
    uid, err = require_auth_json()
    if err:
        return err
    owner = get_owner_key()
    with get_conn() as conn:
        user_row = conn.execute(
            "SELECT id, full_name, email, phone, created_at FROM users WHERE id = ?", (uid,)
        ).fetchone()
        if not user_row:
            for k in ("user_id", "user_name", "user_email", "user_phone"):
                session.pop(k, None)
            return jsonify({"ok": False, "code": "AUTH_REQUIRED", "message": "Session expired."}), 401
        orders_count = conn.execute(
            "SELECT COUNT(*) AS c FROM orders WHERE user_id = ? OR session_id = ?", (uid, owner)
        ).fetchone()["c"]
        addresses_count = conn.execute(
            "SELECT COUNT(*) AS c FROM addresses WHERE user_id = ?", (uid,)
        ).fetchone()["c"]
        tickets_count = conn.execute(
            "SELECT COUNT(*) AS c FROM support_tickets WHERE user_id = ?", (uid,)
        ).fetchone()["c"]
        wishlist_count = conn.execute(
            "SELECT COUNT(*) AS c FROM wishlist WHERE session_id = ?", (owner,)
        ).fetchone()["c"]
        settings = get_user_settings_row(conn, uid)
    return jsonify({
        "ok": True,
        "profile": {
            "id": user_row["id"],
            "full_name": user_row["full_name"],
            "email": user_row["email"],
            "phone": user_row["phone"] or "",
            "created_at": user_row["created_at"],
            "is_demo": user_row["email"].lower() == DEMO_EMAIL,
        },
        "stats": {
            "orders": orders_count,
            "addresses": addresses_count,
            "tickets": tickets_count,
            "wishlist": wishlist_count,
        },
        "settings": settings,
    })


@app.route("/api/account/profile", methods=["PATCH"])
def update_account_profile():
    uid, err = require_auth_json()
    if err:
        return err
    data = request.get_json(silent=True) or {}
    full_name = str(data.get("full_name", "")).strip()
    phone = str(data.get("phone", "")).strip()
    if len(full_name) < 2:
        return jsonify({"ok": False, "message": "Full name must be at least 2 characters."}), 400
    if phone and not re.fullmatch(r"[6-9]\d{9}", phone):
        return jsonify({"ok": False, "message": "Enter a valid 10-digit Indian mobile number (or leave blank)."}), 400
    with get_conn() as conn:
        conn.execute("UPDATE users SET full_name = ?, phone = ? WHERE id = ?", (full_name, phone, uid))
        conn.commit()
    session["user_name"] = full_name
    session["user_phone"] = phone
    return jsonify({
        "ok": True,
        "message": "Profile updated.",
        "profile": {"full_name": full_name, "phone": phone, "first_name": full_name.split()[0]},
    })


@app.route("/api/account/settings", methods=["PATCH"])
def update_account_settings():
    uid, err = require_auth_json()
    if err:
        return err
    data = request.get_json(silent=True) or {}
    email_updates = 1 if data.get("email_order_updates", True) else 0
    drop_alerts = 1 if data.get("drop_alerts", True) else 0
    preferred_size = str(data.get("preferred_size", "M")).strip().upper()
    if preferred_size not in VALID_SIZES:
        preferred_size = "M"
    now_str = datetime.now().strftime("%Y-%m-%d %H:%M")
    with get_conn() as conn:
        conn.execute("""
            INSERT INTO user_settings (user_id, email_order_updates, drop_alerts, default_payment, preferred_size, updated_at)
            VALUES (?, ?, ?, 'COD', ?, ?)
            ON CONFLICT(user_id) DO UPDATE SET
                email_order_updates = excluded.email_order_updates,
                drop_alerts = excluded.drop_alerts,
                default_payment = 'COD',
                preferred_size = excluded.preferred_size,
                updated_at = excluded.updated_at
        """, (uid, email_updates, drop_alerts, preferred_size, now_str))
        conn.commit()
        settings = get_user_settings_row(conn, uid)
    return jsonify({"ok": True, "message": "Preferences saved.", "settings": settings})


@app.route("/api/account/password", methods=["POST"])
def update_account_password():
    uid, err = require_auth_json()
    if err:
        return err
    data = request.get_json(silent=True) or {}
    current_pw = str(data.get("current_password", ""))
    new_pw = str(data.get("new_password", ""))
    confirm_pw = str(data.get("confirm_password", ""))

    with get_conn() as conn:
        user_row = conn.execute("SELECT email, password_hash FROM users WHERE id = ?", (uid,)).fetchone()
        if not user_row:
            return jsonify({"ok": False, "message": "Account not found."}), 404
        if user_row["email"].lower() == DEMO_EMAIL:
            return jsonify({
                "ok": False,
                "message": "Password changes are disabled on the shared demo account. Register your own account to test this.",
            }), 403
        if not check_password_hash(user_row["password_hash"], current_pw):
            return jsonify({"ok": False, "message": "Current password is incorrect."}), 400
        if len(new_pw) < 6:
            return jsonify({"ok": False, "message": "New password must be at least 6 characters."}), 400
        if new_pw != confirm_pw:
            return jsonify({"ok": False, "message": "New passwords do not match."}), 400
        conn.execute("UPDATE users SET password_hash = ? WHERE id = ?", (generate_password_hash(new_pw), uid))
        conn.commit()
    return jsonify({"ok": True, "message": "Password updated successfully."})


@app.route("/api/addresses", methods=["GET"])
def list_addresses():
    uid, err = require_auth_json()
    if err:
        return err
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, id DESC",
            (uid,),
        ).fetchall()
    return jsonify({"ok": True, "addresses": [dict(r) for r in rows]})


@app.route("/api/addresses", methods=["POST"])
def create_address():
    uid, err = require_auth_json()
    if err:
        return err
    data = request.get_json(silent=True) or {}
    cleaned, v_err = validate_address_fields(data)
    if v_err:
        return jsonify({"ok": False, "message": v_err}), 400

    want_default = bool(data.get("is_default", False))
    now_str = datetime.now().strftime("%Y-%m-%d %H:%M")
    with get_conn() as conn:
        existing_count = conn.execute("SELECT COUNT(*) AS c FROM addresses WHERE user_id = ?", (uid,)).fetchone()["c"]
        make_default = 1 if (want_default or existing_count == 0) else 0
        if make_default:
            conn.execute("UPDATE addresses SET is_default = 0 WHERE user_id = ?", (uid,))
        conn.execute("""
            INSERT INTO addresses (user_id, label, full_name, phone, pincode, address, city, state, is_default, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            uid, cleaned["label"], cleaned["full_name"], cleaned["phone"],
            cleaned["pincode"], cleaned["address"], cleaned["city"], cleaned["state"],
            make_default, now_str,
        ))
        conn.commit()
        rows = conn.execute(
            "SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, id DESC", (uid,)
        ).fetchall()
    return jsonify({"ok": True, "message": "Address saved.", "addresses": [dict(r) for r in rows]}), 201


@app.route("/api/addresses/<int:addr_id>", methods=["PATCH"])
def update_address(addr_id):
    uid, err = require_auth_json()
    if err:
        return err
    data = request.get_json(silent=True) or {}
    cleaned, v_err = validate_address_fields(data)
    if v_err:
        return jsonify({"ok": False, "message": v_err}), 400

    with get_conn() as conn:
        row = conn.execute("SELECT id, is_default FROM addresses WHERE id = ? AND user_id = ?", (addr_id, uid)).fetchone()
        if not row:
            return jsonify({"ok": False, "message": "Address not found."}), 404
        make_default = 1 if (data.get("is_default") or row["is_default"] == 1) else 0
        if make_default:
            conn.execute("UPDATE addresses SET is_default = 0 WHERE user_id = ?", (uid,))
        conn.execute("""
            UPDATE addresses
            SET label = ?, full_name = ?, phone = ?, pincode = ?, address = ?, city = ?, state = ?, is_default = ?
            WHERE id = ? AND user_id = ?
        """, (
            cleaned["label"], cleaned["full_name"], cleaned["phone"],
            cleaned["pincode"], cleaned["address"], cleaned["city"], cleaned["state"],
            make_default, addr_id, uid,
        ))
        conn.commit()
        rows = conn.execute(
            "SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, id DESC", (uid,)
        ).fetchall()
    return jsonify({"ok": True, "message": "Address updated.", "addresses": [dict(r) for r in rows]})


@app.route("/api/addresses/<int:addr_id>/default", methods=["POST"])
def set_default_address(addr_id):
    uid, err = require_auth_json()
    if err:
        return err
    with get_conn() as conn:
        row = conn.execute("SELECT id FROM addresses WHERE id = ? AND user_id = ?", (addr_id, uid)).fetchone()
        if not row:
            return jsonify({"ok": False, "message": "Address not found."}), 404
        conn.execute("UPDATE addresses SET is_default = 0 WHERE user_id = ?", (uid,))
        conn.execute("UPDATE addresses SET is_default = 1 WHERE id = ? AND user_id = ?", (addr_id, uid))
        conn.commit()
        rows = conn.execute(
            "SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, id DESC", (uid,)
        ).fetchall()
    return jsonify({"ok": True, "message": "Default address updated.", "addresses": [dict(r) for r in rows]})


@app.route("/api/addresses/<int:addr_id>", methods=["DELETE"])
def delete_address(addr_id):
    uid, err = require_auth_json()
    if err:
        return err
    with get_conn() as conn:
        row = conn.execute("SELECT id, is_default FROM addresses WHERE id = ? AND user_id = ?", (addr_id, uid)).fetchone()
        if not row:
            return jsonify({"ok": False, "message": "Address not found."}), 404
        conn.execute("DELETE FROM addresses WHERE id = ? AND user_id = ?", (addr_id, uid))
        if row["is_default"] == 1:
            next_row = conn.execute(
                "SELECT id FROM addresses WHERE user_id = ? ORDER BY id DESC LIMIT 1", (uid,)
            ).fetchone()
            if next_row:
                conn.execute("UPDATE addresses SET is_default = 1 WHERE id = ?", (next_row["id"],))
        conn.commit()
        rows = conn.execute(
            "SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, id DESC", (uid,)
        ).fetchall()
    return jsonify({"ok": True, "message": "Address removed.", "addresses": [dict(r) for r in rows]})


@app.route("/api/support/tickets", methods=["GET"])
def list_support_tickets():
    uid, err = require_auth_json()
    if err:
        return err
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT ticket_id, order_id, topic, message, status, created_at FROM support_tickets WHERE user_id = ? ORDER BY id DESC",
            (uid,),
        ).fetchall()
    return jsonify({"ok": True, "tickets": [dict(r) for r in rows]})


@app.route("/api/support/tickets", methods=["POST"])
def create_support_ticket():
    uid, err = require_auth_json()
    if err:
        return err
    data = request.get_json(silent=True) or {}
    topic = str(data.get("topic", "Order Status")).strip()
    if topic not in VALID_TICKET_TOPICS:
        topic = "Other"
    order_id = str(data.get("order_id", "")).strip()
    message = str(data.get("message", "")).strip()
    if len(message) < 10:
        return jsonify({"ok": False, "message": "Please describe your issue in at least 10 characters."}), 400

    owner = get_owner_key()
    ticket_id = f"SUP-{datetime.now().strftime('%m%d')}-{secrets.token_hex(2).upper()}"
    now_str = datetime.now().strftime("%Y-%m-%d %H:%M")

    with get_conn() as conn:
        if order_id:
            valid_order = conn.execute(
                "SELECT order_id FROM orders WHERE order_id = ? AND (user_id = ? OR session_id = ?)",
                (order_id, uid, owner),
            ).fetchone()
            if not valid_order:
                order_id = ""
        conn.execute("""
            INSERT INTO support_tickets (ticket_id, user_id, order_id, topic, message, status, created_at)
            VALUES (?, ?, ?, ?, ?, 'Open', ?)
        """, (ticket_id, uid, order_id, topic, message, now_str))
        conn.commit()
        rows = conn.execute(
            "SELECT ticket_id, order_id, topic, message, status, created_at FROM support_tickets WHERE user_id = ? ORDER BY id DESC",
            (uid,),
        ).fetchall()
    return jsonify({
        "ok": True,
        "message": f"Ticket {ticket_id} submitted. Support typically responds within 24 hours.",
        "ticket_id": ticket_id,
        "tickets": [dict(r) for r in rows],
    }), 201


@app.route("/api/checkout", methods=["POST"])
def checkout():
    uid = session.get("user_id")
    if not uid:
        return jsonify({
            "ok": False,
            "code": "AUTH_REQUIRED",
            "message": "Please sign in or create an account before checking out.",
            "login_url": "/login?next=/?checkout=1",
        }), 401

    owner = get_owner_key()
    data = request.get_json(silent=True) or {}
    cleaned, v_err = validate_address_fields(data)
    if v_err:
        return jsonify({"ok": False, "message": v_err}), 400

    name = cleaned["full_name"]
    phone = cleaned["phone"]
    pin = cleaned["pincode"]
    address = cleaned["address"]
    city = cleaned["city"]
    state = cleaned["state"]
    save_address = bool(data.get("save_address", False))
    payment_method = str(data.get("payment_method", "COD")).strip()
    saved_new_address = False

    try:
        with get_conn() as conn:
            cart = build_cart_payload(conn, owner)
            if not cart["items"]:
                return jsonify({"ok": False, "message": "Your shopping bag is empty."}), 400

            for pid, pqty in cart["product_totals"].items():
                if pqty > MAX_QTY_PER_PRODUCT:
                    return jsonify({
                        "ok": False,
                        "code": "PRODUCT_LIMIT_REACHED",
                        "message": f"Maximum {MAX_QTY_PER_PRODUCT} units per product allowed per order.",
                    }), 400

            if payment_method in ONLINE_METHODS:
                label_map = {
                    "UPI": "UPI",
                    "Card": "Credit / Debit Card",
                    "NetBanking": "Net Banking",
                    "Wallet": "Wallets",
                }
                label = label_map.get(payment_method, payment_method)
                return jsonify({
                    "ok": False,
                    "code": "PAYMENT_SERVER_DOWN",
                    "payment_method": payment_method,
                    "message": (
                        f"{label} payment servers are currently down (HTTP 503: Gateway Unavailable). "
                        "No amount was deducted and your bag is still saved. "
                        "Please switch to Cash on Delivery (COD) to complete your order."
                    ),
                }), 503

            if payment_method != "COD":
                return jsonify({"ok": False, "message": "Unsupported payment method selected."}), 400

            now_str = datetime.now().strftime("%Y-%m-%d %H:%M")
            order_id = f"NV-{datetime.now().strftime('%m%d')}-{secrets.token_hex(2).upper()}"

            for item in cart["items"]:
                cur = conn.execute(
                    "UPDATE products SET stock = stock - ? WHERE id = ? AND stock >= ?",
                    (item["qty"], item["product_id"], item["qty"]),
                )
                if cur.rowcount == 0:
                    raise OutOfStockError(item["name"])

            conn.execute("""
                INSERT INTO orders
                (order_id, session_id, user_id, customer_name, phone, pincode, address, city, state,
                 payment_method, payment_status, promo_code, subtotal, discount, shipping, total, status, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                order_id, owner, uid, name, phone, pin, address, city, state,
                "COD", "Pay on Delivery", cart["promo_code"],
                cart["subtotal"], cart["discount"], cart["shipping"], cart["total"],
                "Confirmed", now_str,
            ))

            for item in cart["items"]:
                conn.execute("""
                    INSERT INTO order_items
                    (order_id, product_id, product_name, size, color, unit_price, qty)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                """, (order_id, item["product_id"], item["name"], item["size"], item["color"], item["price"], item["qty"]))

            if save_address:
                dup = conn.execute(
                    "SELECT 1 FROM addresses WHERE user_id = ? AND LOWER(address) = LOWER(?) AND pincode = ? AND phone = ?",
                    (uid, address, pin, phone),
                ).fetchone()
                if not dup:
                    cnt = conn.execute("SELECT COUNT(*) AS c FROM addresses WHERE user_id = ?", (uid,)).fetchone()["c"]
                    conn.execute("""
                        INSERT INTO addresses (user_id, label, full_name, phone, pincode, address, city, state, is_default, created_at)
                        VALUES (?, 'Home', ?, ?, ?, ?, ?, ?, ?, ?)
                    """, (uid, name, phone, pin, address, city, state, 1 if cnt == 0 else 0, now_str))
                    saved_new_address = True

            conn.execute("DELETE FROM cart_items WHERE session_id = ?", (owner,))
            conn.commit()
    except OutOfStockError as exc:
        return jsonify({
            "ok": False,
            "code": "OUT_OF_STOCK",
            "message": f"Sorry, {exc.product_name} does not have enough stock left. Please update your bag.",
        }), 409

    session.pop("nova_promo", None)
    order = {
        "order_id": order_id,
        "created_at": now_str,
        "customer_name": name,
        "phone": phone,
        "pincode": pin,
        "address": address,
        "city": city,
        "state": state,
        "payment_method": "COD",
        "payment_status": "Pay on Delivery",
        "status": "Confirmed",
        "subtotal": cart["subtotal"],
        "discount": cart["discount"],
        "shipping": cart["shipping"],
        "total": cart["total"],
        "promo_code": cart["promo_code"],
        "items": cart["items"],
        "saved_address": saved_new_address,
        "account_url": "/account#orders",
    }
    return jsonify({"ok": True, "order": order}), 201


@app.route("/api/orders", methods=["GET"])
def list_orders():
    uid = session.get("user_id")
    if not uid:
        return jsonify({"auth_required": True, "orders": []})
    owner = get_owner_key()
    with get_conn() as conn:
        orders = conn.execute(
            "SELECT * FROM orders WHERE user_id = ? OR session_id = ? ORDER BY created_at DESC, rowid DESC",
            (uid, owner),
        ).fetchall()
        result = []
        for o in orders:
            items = conn.execute(
                "SELECT product_id, product_name, size, color, unit_price, qty FROM order_items WHERE order_id = ?",
                (o["order_id"],),
            ).fetchall()
            d = dict(o)
            d["items"] = [dict(it) for it in items]
            result.append(d)
    return jsonify({"auth_required": False, "orders": result})


@app.route("/api/orders/<order_id>/cancel", methods=["POST"])
def cancel_order(order_id):
    uid, err = require_auth_json()
    if err:
        return err
    owner = get_owner_key()
    with get_conn() as conn:
        cur = conn.execute(
            "UPDATE orders SET status = 'Cancelled', payment_status = 'Cancelled' WHERE order_id = ? AND (user_id = ? OR session_id = ?) AND status = 'Confirmed'",
            (order_id, uid, owner),
        )
        if cur.rowcount == 0:
            exists = conn.execute(
                "SELECT status FROM orders WHERE order_id = ? AND (user_id = ? OR session_id = ?)",
                (order_id, uid, owner),
            ).fetchone()
            if not exists:
                return jsonify({"ok": False, "message": "Order not found."}), 404
            return jsonify({"ok": False, "message": f"Order cannot be cancelled (current status: {exists['status']})."}), 409

        items = conn.execute(
            "SELECT product_id, qty FROM order_items WHERE order_id = ?", (order_id,)
        ).fetchall()
        for it in items:
            conn.execute("UPDATE products SET stock = stock + ? WHERE id = ?", (it["qty"], it["product_id"]))
        conn.commit()
    return jsonify({"ok": True, "message": f"Order {order_id} cancelled and stock restored."})


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5050))
    app.run(host="127.0.0.1", port=port, debug=False)