const SECTION_LIST = ["All", "Men", "Women", "Unisex", "Accessories"];
const state = {
  section: "All",
  search: "",
  sort: "featured",
  maxPrice: 3000,
  priceMaxBound: 3000,
  products: [],
  sectionsMeta: [],
  cart: { items: [], count: 0, subtotal: 0, discount: 0, shipping: 0, total: 0, free_ship_threshold: 1999 },
  wishIds: [],
  wishItems: [],
  selectedColors: {},
};

let toastTimer = null;
let searchTimer = null;

function esc(str) {
  return String(str ?? "").replace(/[&<>"']/g, ch => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[ch]));
}

function inr(n) {
  return "₹" + Number(n || 0).toLocaleString("en-IN");
}

function showToast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add("hidden"), 2300);
}

async function api(url, opts = {}) {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json", ...(opts.headers || {}) },
    credentials: "same-origin",
    ...opts,
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

function closeAll() {
  ["overlay", "cartDrawer", "wishDrawer", "quickModal", "checkoutModal", "ordersModal"].forEach(id => {
    document.getElementById(id).classList.add("hidden");
  });
}

function openLayer(id) {
  closeAll();
  document.getElementById("overlay").classList.remove("hidden");
  document.getElementById(id).classList.remove("hidden");
}

function renderSectionTiles() {
  const wrap = document.getElementById("sectionTiles");
  wrap.innerHTML = state.sectionsMeta.map(s => `
    <button type="button" class="sec-tile ${state.section === s.section ? "active" : ""}" data-sec="${esc(s.section)}">
      <div class="sec-name">${esc(s.section)}</div>
      <div class="sec-meta">${s.count} styles · From ${inr(s.starting_price)}</div>
      <span class="sec-arrow">Shop ${esc(s.section)} →</span>
    </button>
  `).join("");
  wrap.querySelectorAll("[data-sec]").forEach(btn => {
    btn.addEventListener("click", () => {
      state.section = btn.dataset.sec;
      renderCategoryPills();
      renderSectionTiles();
      loadProducts();
      document.getElementById("catalog").scrollIntoView({ behavior: "smooth" });
    });
  });
}

function renderCategoryPills() {
  const wrap = document.getElementById("categoryPills");
  wrap.innerHTML = SECTION_LIST.map(cat =>
    `<button type="button" class="pill ${state.section === cat ? "active" : ""}" data-cat="${esc(cat)}">${esc(cat)}</button>`
  ).join("");
  wrap.querySelectorAll("[data-cat]").forEach(btn => {
    btn.addEventListener("click", () => {
      state.section = btn.dataset.cat;
      renderCategoryPills();
      renderSectionTiles();
      loadProducts();
    });
  });
}

function cardHTML(p) {
  const activeColor = state.selectedColors[p.id] || p.colors[0];
  const saved = state.wishIds.includes(p.id);
  return `
    <article class="card" data-id="${esc(p.id)}">
      <div class="card-media">
        ${p.tag ? `<span class="card-tag">${esc(p.tag)}</span>` : ""}
        ${p.discount_pct >= 15 ? `<span class="card-disc">-${p.discount_pct}%</span>` : ""}
        <button type="button" class="card-wish ${saved ? "saved" : ""}" data-wish="${esc(p.id)}" aria-label="Save item">${saved ? "♥" : "♡"}</button>
        ${renderGarmentSVG(p.type, activeColor, p.name)}
      </div>
      <div class="card-body">
        <div class="card-title">${esc(p.name)}</div>
        <div class="card-meta">${esc(p.section)} · ${esc(p.fabric)} · ★ ${p.rating}</div>
        <div class="swatches">
          ${p.colors.map(c => `<button type="button" class="swatch ${c === activeColor ? "active" : ""}" style="background:${esc(c)}" data-swatch="${esc(p.id)}" data-color="${esc(c)}" aria-label="Color ${esc(c)}"></button>`).join("")}
        </div>
        <div class="price-row"><span class="price">${inr(p.price)}</span><span class="mrp">${inr(p.mrp)}</span></div>
        <button type="button" class="card-add" data-add="${esc(p.id)}" ${p.stock <= 0 ? "disabled" : ""}>${p.stock <= 0 ? "Out of Stock" : "Add to Bag"}</button>
      </div>
    </article>`;
}

function bindCardEvents(root) {
  root.querySelectorAll(".card").forEach(card => {
    card.addEventListener("click", () => openQuickView(card.dataset.id));
  });
  root.querySelectorAll("[data-wish]").forEach(btn => {
    btn.addEventListener("click", async e => {
      e.stopPropagation();
      const { ok, data } = await api("/api/wishlist/toggle", {
        method: "POST",
        body: JSON.stringify({ product_id: btn.dataset.wish }),
      });
      if (ok) {
        state.wishIds = data.ids;
        state.wishItems = data.items;
        renderWishlistUI();
        renderCatalog();
        showToast(data.saved ? "Saved to wishlist." : "Removed from wishlist.");
      }
    });
  });
  root.querySelectorAll("[data-swatch]").forEach(btn => {
    btn.addEventListener("click", e => {
      e.stopPropagation();
      state.selectedColors[btn.dataset.swatch] = btn.dataset.color;
      renderCatalog();
    });
  });
  root.querySelectorAll("[data-add]").forEach(btn => {
    btn.addEventListener("click", async e => {
      e.stopPropagation();
      const p = state.products.find(x => x.id === btn.dataset.add);
      if (!p) return;
      await addCartItem(p.id, p.sizes.includes("M") ? "M" : p.sizes[0], state.selectedColors[p.id] || p.colors[0]);
    });
  });
}

function renderCatalog() {
  const mount = document.getElementById("catalogMount");
  const countEl = document.getElementById("resultCount");
  const resetBtn = document.getElementById("resetFiltersBtn");

  const filtered = state.section !== "All" || state.search !== "" || state.sort !== "featured" || state.maxPrice < state.priceMaxBound;
  resetBtn.classList.toggle("hidden", !filtered);
  countEl.textContent = `Showing ${state.products.length} item${state.products.length === 1 ? "" : "s"}`;

  if (!state.products.length) {
    mount.innerHTML = `<p class="muted">No products match your filters. Try raising the max price or clearing your search.</p>`;
    return;
  }

  if (state.section === "All" && state.sort === "featured" && !state.search) {
    const groups = ["Men", "Women", "Unisex", "Accessories"];
    mount.innerHTML = groups.map(sec => {
      const items = state.products.filter(p => p.section === sec);
      if (!items.length) return "";
      return `
        <div class="shelf">
          <div class="shelf-header">
            <h3>${sec}</h3>
            <button type="button" class="link-reset" data-jump="${sec}">View ${sec} only →</button>
          </div>
          <div class="product-grid">${items.map(cardHTML).join("")}</div>
        </div>`;
    }).join("");
    mount.querySelectorAll("[data-jump]").forEach(b => {
      b.addEventListener("click", () => {
        state.section = b.dataset.jump;
        renderCategoryPills();
        renderSectionTiles();
        loadProducts();
      });
    });
  } else {
    mount.innerHTML = `<div class="product-grid">${state.products.map(cardHTML).join("")}</div>`;
  }
  bindCardEvents(mount);
}

async function loadProducts() {
  const qs = new URLSearchParams({
    section: state.section,
    search: state.search,
    sort: state.sort,
    max_price: String(state.maxPrice),
  });
  const { ok, data } = await api(`/api/products?${qs.toString()}`);
  if (!ok) return;
  state.products = data.products;
  renderCatalog();
}

async function addCartItem(productId, size, color, qty = 1) {
  const { ok, data } = await api("/api/cart", {
    method: "POST",
    body: JSON.stringify({ product_id: productId, size, color, qty }),
  });
  if (!ok) {
    showToast(data.message || "Could not add item.");
    return false;
  }
  state.cart = data;
  renderCartUI();
  showToast(data.message || "Added to bag.");
  return true;
}

function renderCartUI() {
  const c = state.cart;
  document.getElementById("cartBadge").textContent = c.count;
  document.getElementById("cartSubtotal").textContent = inr(c.subtotal);
  document.getElementById("cartShipping").textContent = c.shipping === 0 ? "FREE" : inr(c.shipping);
  document.getElementById("cartTotal").textContent = inr(c.total);

  const discRow = document.getElementById("cartDiscountRow");
  if (c.discount > 0) {
    discRow.classList.remove("hidden");
    document.getElementById("cartDiscount").textContent = "-" + inr(c.discount);
  } else {
    discRow.classList.add("hidden");
  }
  if (c.promo_note) document.getElementById("promoMsg").textContent = c.promo_note;

  const net = Math.max(0, c.subtotal - c.discount);
  const pct = Math.min(100, Math.round((net / c.free_ship_threshold) * 100));
  const rem = Math.max(0, c.free_ship_threshold - net);
  document.getElementById("shipBarWrap").innerHTML = `
    <div>${rem === 0 && c.count > 0 ? "<strong>Free shipping unlocked!</strong>" : `Add <strong>${inr(rem)}</strong> more for free shipping`}</div>
    <div class="ship-track"><div class="ship-fill" style="width:${pct}%"></div></div>`;

  const body = document.getElementById("cartItems");
  if (!c.items.length) {
    body.innerHTML = `<p class="muted">Your bag is empty. Pick something from Men, Women, Unisex, or Accessories.</p>`;
    return;
  }
  body.innerHTML = c.items.map(it => `
    <div class="line-item">
      <div class="line-thumb">${renderGarmentSVG(it.type, it.color, it.name)}</div>
      <div>
        <div class="card-title">${esc(it.name)}</div>
        <div class="card-meta">Size ${esc(it.size)} · ${inr(it.price)} each</div>
        <div class="qty-row">
          <button type="button" class="qty-btn" data-dec="${it.id}">-</button>
          <strong>${it.qty}</strong>
          <button type="button" class="qty-btn" data-inc="${it.id}">+</button>
          <span class="muted">${inr(it.line_total)}</span>
          <button type="button" class="remove-link" data-rm="${it.id}">Remove</button>
        </div>
      </div>
    </div>`).join("");

  body.querySelectorAll("[data-dec]").forEach(b => b.addEventListener("click", async () => {
    const { ok, data } = await api(`/api/cart/${b.dataset.dec}`, { method: "PATCH", body: JSON.stringify({ delta: -1 }) });
    if (ok) { state.cart = data; renderCartUI(); }
  }));
  body.querySelectorAll("[data-inc]").forEach(b => b.addEventListener("click", async () => {
    const { ok, data } = await api(`/api/cart/${b.dataset.inc}`, { method: "PATCH", body: JSON.stringify({ delta: 1 }) });
    if (ok) { state.cart = data; renderCartUI(); }
  }));
  body.querySelectorAll("[data-rm]").forEach(b => b.addEventListener("click", async () => {
    const { ok, data } = await api(`/api/cart/${b.dataset.rm}`, { method: "DELETE" });
    if (ok) { state.cart = data; renderCartUI(); }
  }));
}

function renderWishlistUI() {
  document.getElementById("wishBadge").textContent = state.wishIds.length;
  const body = document.getElementById("wishItems");
  if (!state.wishItems.length) {
    body.innerHTML = `<p class="muted">No saved items yet. Tap ♥ on any item card.</p>`;
    return;
  }
  body.innerHTML = state.wishItems.map(p => `
    <div class="line-item">
      <div class="line-thumb">${renderGarmentSVG(p.type, state.selectedColors[p.id] || p.colors[0], p.name)}</div>
      <div>
        <div class="card-title">${esc(p.name)}</div>
        <div class="card-meta">${esc(p.section)} · ${inr(p.price)}</div>
        <div class="qty-row">
          <button type="button" class="ghost-btn" style="padding:5px 12px;font-size:0.8rem;" data-move="${esc(p.id)}">Move to Bag</button>
          <button type="button" class="remove-link" data-unwish="${esc(p.id)}">Remove</button>
        </div>
      </div>
    </div>`).join("");

  body.querySelectorAll("[data-move]").forEach(b => b.addEventListener("click", async () => {
    const p = state.wishItems.find(x => x.id === b.dataset.move);
    if (!p) return;
    await addCartItem(p.id, p.sizes.includes("M") ? "M" : p.sizes[0], state.selectedColors[p.id] || p.colors[0]);
    const { ok, data } = await api("/api/wishlist/toggle", { method: "POST", body: JSON.stringify({ product_id: p.id }) });
    if (ok) { state.wishIds = data.ids; state.wishItems = data.items; renderWishlistUI(); renderCatalog(); }
  }));
  body.querySelectorAll("[data-unwish]").forEach(b => b.addEventListener("click", async () => {
    const { ok, data } = await api("/api/wishlist/toggle", { method: "POST", body: JSON.stringify({ product_id: b.dataset.unwish }) });
    if (ok) { state.wishIds = data.ids; state.wishItems = data.items; renderWishlistUI(); renderCatalog(); }
  }));
}

async function openQuickView(id) {
  const { ok, data } = await api(`/api/products/${encodeURIComponent(id)}`);
  if (!ok) return;
  const p = data.product;
  let chosenColor = state.selectedColors[p.id] || p.colors[0];
  let chosenSize = p.sizes.includes("M") ? "M" : p.sizes[0];
  const body = document.getElementById("quickBody");

  function paint() {
    body.innerHTML = `
      <div class="qv-grid">
        <div class="qv-art">${renderGarmentSVG(p.type, chosenColor, p.name)}</div>
        <div>
          <p class="eyebrow">${esc(p.section)}</p>
          <h2>${esc(p.name)}</h2>
          <p class="muted" style="margin:6px 0 8px;">${esc(p.fabric)} · ★ ${p.rating} · ${p.stock} in stock</p>
          <p style="font-size:0.93rem;margin-bottom:12px;">${esc(p.description)}</p>
          <div class="price-row" style="margin-bottom:12px;">
            <span class="price" style="font-size:1.35rem;">${inr(p.price)}</span>
            <span class="mrp">${inr(p.mrp)}</span>
            <span class="accent-text" style="font-weight:700;font-size:0.86rem;">${p.discount_pct}% OFF</span>
          </div>
          <div class="muted">Color</div>
          <div class="swatches" style="margin:6px 0 12px;">
            ${p.colors.map(c => `<button type="button" class="swatch ${c === chosenColor ? "active" : ""}" style="background:${esc(c)}" data-qc="${esc(c)}"></button>`).join("")}
          </div>
          <div class="muted">Size</div>
          <div class="size-row">
            ${p.sizes.map(s => `<button type="button" class="size-btn ${s === chosenSize ? "active" : ""}" data-qs="${esc(s)}">${esc(s)}</button>`).join("")}
          </div>
          <button id="qvAddBtn" type="button" class="cta-btn full" ${p.stock <= 0 ? "disabled" : ""}>Add to Bag — ${inr(p.price)}</button>
        </div>
      </div>`;
    body.querySelectorAll("[data-qc]").forEach(el => el.addEventListener("click", () => { chosenColor = el.dataset.qc; paint(); }));
    body.querySelectorAll("[data-qs]").forEach(el => el.addEventListener("click", () => { chosenSize = el.dataset.qs; paint(); }));
    document.getElementById("qvAddBtn").addEventListener("click", async () => {
      state.selectedColors[p.id] = chosenColor;
      const added = await addCartItem(p.id, chosenSize, chosenColor, 1);
      if (added) { closeAll(); renderCatalog(); }
    });
  }
  paint();
  openLayer("quickModal");
}

function openCheckout() {
  if (state.cart.count === 0) {
    showToast("Add at least one item to checkout.");
    return;
  }
  document.getElementById("checkoutFormWrap").classList.remove("hidden");
  document.getElementById("orderReceipt").classList.add("hidden");
  document.getElementById("gatewayDownBox").classList.add("hidden");
  document.getElementById("coError").classList.add("hidden");
  document.getElementById("checkoutSummary").innerHTML =
    `<strong>${state.cart.count} item(s)</strong> · Subtotal ${inr(state.cart.subtotal)}` +
    (state.cart.discount ? ` · Discount -${inr(state.cart.discount)}` : "") +
    ` · Shipping ${state.cart.shipping === 0 ? "FREE" : inr(state.cart.shipping)}` +
    `<br/><strong>Total Payable: ${inr(state.cart.total)}</strong>`;
  openLayer("checkoutModal");
}

async function submitCheckout(e) {
  e.preventDefault();
  const btn = document.getElementById("placeOrderBtn");
  const errEl = document.getElementById("coError");
  const downBox = document.getElementById("gatewayDownBox");
  const downMsg = document.getElementById("gatewayDownMsg");
  errEl.classList.add("hidden");
  downBox.classList.add("hidden");

  const payMethod = document.querySelector('input[name="payMethod"]:checked')?.value || "COD";
  btn.disabled = true;
  btn.textContent = payMethod === "COD" ? "Confirming order..." : `Connecting to ${payMethod} gateway...`;

  if (payMethod !== "COD") {
    await new Promise(r => setTimeout(r, 650));
  }

  const { ok, status, data } = await api("/api/checkout", {
    method: "POST",
    body: JSON.stringify({
      name: document.getElementById("coName").value.trim(),
      phone: document.getElementById("coPhone").value.trim(),
      pincode: document.getElementById("coPin").value.trim(),
      address: document.getElementById("coAddress").value.trim(),
      city: document.getElementById("coCity").value.trim(),
      state: document.getElementById("coState").value.trim(),
      payment_method: payMethod,
    }),
  });

  btn.disabled = false;
  btn.textContent = "Place Order";

  if (status === 503 || data.code === "PAYMENT_SERVER_DOWN") {
    downMsg.textContent = data.message || "Payment gateway server is currently down (HTTP 503). Please switch to COD.";
    downBox.classList.remove("hidden");
    downBox.scrollIntoView({ behavior: "smooth", block: "nearest" });
    return;
  }

  if (!ok) {
    errEl.textContent = data.message || "Unable to place order.";
    errEl.classList.remove("hidden");
    return;
  }

  const o = data.order;
  document.getElementById("checkoutForm").reset();
  document.getElementById("promoInput").value = "";
  document.getElementById("promoMsg").textContent = "";
  await Promise.all([refreshCart(), refreshOrdersBadge(), loadProducts()]);

  document.getElementById("checkoutFormWrap").classList.add("hidden");
  const receipt = document.getElementById("orderReceipt");
  receipt.classList.remove("hidden");
  receipt.innerHTML = `
    <p class="eyebrow">Order Confirmed · Cash on Delivery</p>
    <h2>Thank you, ${esc(o.customer_name)}!</h2>
    <p class="muted" style="margin:6px 0 14px;">Order <strong>${esc(o.order_id)}</strong> placed on ${esc(o.created_at)} · Status: <strong>${esc(o.status)}</strong></p>
    <div class="order-card">
      ${o.items.map(it => `<div>${esc(it.name)} (${esc(it.size)}) × ${it.qty} — <strong>${inr(it.line_total)}</strong></div>`).join("")}
      <div style="margin-top:10px;border-top:1px solid #e3dfd7;padding-top:8px;"><strong>Pay on Delivery: ${inr(o.total)}</strong></div>
      <div class="muted" style="margin-top:6px;">Ship to: ${esc(o.address)}, ${esc(o.city)}, ${esc(o.state)} - ${esc(o.pincode)} · Ph: ${esc(o.phone)}</div>
    </div>
    <button type="button" class="cta-btn full" style="margin-top:16px;" data-close="all">Continue Shopping</button>`;
  receipt.querySelector("[data-close]").addEventListener("click", closeAll);
}

async function refreshCart() {
  const { ok, data } = await api("/api/cart");
  if (ok) { state.cart = data; renderCartUI(); }
}

async function refreshOrdersBadge() {
  const { ok, data } = await api("/api/orders");
  if (ok) document.getElementById("orderBadge").textContent = data.orders.length;
}

async function openOrders() {
  const { ok, data } = await api("/api/orders");
  const listEl = document.getElementById("ordersList");
  if (!ok || !data.orders.length) {
    listEl.innerHTML = `<p class="muted">No orders yet. Add items to your bag and check out via COD.</p>`;
  } else {
    document.getElementById("orderBadge").textContent = data.orders.length;
    listEl.innerHTML = data.orders.map(o => `
      <div class="order-card">
        <div style="display:flex;justify-content:space-between;"><strong>${esc(o.order_id)}</strong><span>${esc(o.created_at)}</span></div>
        <div class="muted" style="margin:3px 0 8px;">${esc(o.payment_method)} · ${esc(o.payment_status)} · ${esc(o.status)}</div>
        ${o.items.map(it => `<div>${esc(it.product_name)} (${esc(it.size)}) × ${it.qty}</div>`).join("")}
        <div style="margin-top:8px;"><strong>${inr(o.total)}</strong> — ${esc(o.city)} (${esc(o.pincode)})</div>
      </div>`).join("");
  }
  openLayer("ordersModal");
}

async function init() {
  const [healthRes, secRes, prodRes, cartRes, wishRes, ordRes] = await Promise.all([
    api("/api/health"),
    api("/api/sections"),
    api("/api/products"),
    api("/api/cart"),
    api("/api/wishlist"),
    api("/api/orders"),
  ]);

  if (healthRes.ok) {
    document.getElementById("tickerStatus").textContent =
      healthRes.data.online_payment_gateway === "down"
        ? "COD Live · Online Payments Down (503)"
        : "All Payment Modes Live";
  }

  if (secRes.ok) state.sectionsMeta = secRes.data.sections;
  if (prodRes.ok) {
    state.products = prodRes.data.products;
    state.priceMaxBound = Math.ceil(prodRes.data.price_bounds.max / 100) * 100;
    state.maxPrice = state.priceMaxBound;
    const range = document.getElementById("maxPriceRange");
    range.max = String(state.priceMaxBound);
    range.value = String(state.maxPrice);
    document.getElementById("maxPriceLabel").textContent = inr(state.maxPrice);

    const heroProd = state.products.find(p => p.id === "nv-09") || state.products[0];
    if (heroProd) {
      const heroEl = document.getElementById("heroShowcase");
      heroEl.innerHTML = `${renderGarmentSVG(heroProd.type, heroProd.colors[0], heroProd.name)}<strong>${esc(heroProd.name)}</strong><span class="muted">${inr(heroProd.price)} · ${esc(heroProd.fabric)}</span>`;
      heroEl.addEventListener("click", () => openQuickView(heroProd.id));
    }
  }
  if (cartRes.ok) state.cart = cartRes.data;
  if (wishRes.ok) { state.wishIds = wishRes.data.ids; state.wishItems = wishRes.data.items; }
  if (ordRes.ok) document.getElementById("orderBadge").textContent = ordRes.data.orders.length;

  renderSectionTiles();
  renderCategoryPills();
  renderCatalog();
  renderCartUI();
  renderWishlistUI();

  document.getElementById("searchInput").addEventListener("input", e => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => { state.search = e.target.value.trim(); loadProducts(); }, 180);
  });
  document.getElementById("sortSelect").addEventListener("change", e => {
    state.sort = e.target.value;
    loadProducts();
  });
  document.getElementById("maxPriceRange").addEventListener("input", e => {
    state.maxPrice = Number(e.target.value);
    document.getElementById("maxPriceLabel").textContent = inr(state.maxPrice);
    loadProducts();
  });
  document.getElementById("resetFiltersBtn").addEventListener("click", () => {
    state.section = "All";
    state.search = "";
    state.sort = "featured";
    state.maxPrice = state.priceMaxBound;
    document.getElementById("searchInput").value = "";
    document.getElementById("sortSelect").value = "featured";
    document.getElementById("maxPriceRange").value = String(state.maxPrice);
    document.getElementById("maxPriceLabel").textContent = inr(state.maxPrice);
    renderCategoryPills();
    renderSectionTiles();
    loadProducts();
  });

  document.getElementById("cartOpenBtn").addEventListener("click", () => openLayer("cartDrawer"));
  document.getElementById("wishOpenBtn").addEventListener("click", () => openLayer("wishDrawer"));
  document.getElementById("ordersOpenBtn").addEventListener("click", openOrders);
  document.getElementById("checkoutBtn").addEventListener("click", openCheckout);
  document.getElementById("checkoutForm").addEventListener("submit", submitCheckout);
  document.getElementById("switchCodBtn").addEventListener("click", () => {
    document.querySelector('input[name="payMethod"][value="COD"]').checked = true;
    document.getElementById("gatewayDownBox").classList.add("hidden");
    showToast("Switched to Cash on Delivery (COD).");
  });
  document.querySelectorAll('input[name="payMethod"]').forEach(r => {
    r.addEventListener("change", () => document.getElementById("gatewayDownBox").classList.add("hidden"));
  });
  document.getElementById("overlay").addEventListener("click", closeAll);
  document.querySelectorAll("[data-close]").forEach(b => b.addEventListener("click", closeAll));
  document.getElementById("promoBtn").addEventListener("click", async () => {
    const code = document.getElementById("promoInput").value.trim();
    const { ok, data } = await api("/api/cart/promo", { method: "POST", body: JSON.stringify({ code }) });
    document.getElementById("promoMsg").textContent = data.promo_msg || "";
    if (ok) { state.cart = data; renderCartUI(); }
  });
  document.addEventListener("keydown", e => { if (e.key === "Escape") closeAll(); });
}

document.addEventListener("DOMContentLoaded", init);