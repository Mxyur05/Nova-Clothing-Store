const SECTION_LIST = ["All", "Men", "Women", "Unisex", "Accessories"];
const INFO_PAGES = {
  shipping: {
    title: "Shipping & Cash on Delivery Policy",
    html: `<p class="muted" style="margin-top:8px;">Orders ship across all serviceable 6-digit Indian pincodes within 24–48 hours.</p>
      <ul style="margin:12px 0 0 18px;font-size:0.92rem;display:grid;gap:6px;">
        <li><strong>Free Shipping:</strong> Orders with net value of ₹1,999 or more (after promo discounts).</li>
        <li><strong>Standard Fee:</strong> Flat ₹99 below ₹1,999.</li>
        <li><strong>Fair-Use Cap:</strong> Maximum 4 units per product per user so every drop stays available for more shoppers.</li>
        <li><strong>Account Required:</strong> Sign in or register before checkout so receipts and limits tie to your account.</li>
      </ul>`
  },
  returns: {
    title: "7-Day Returns & Exchanges",
    html: `<p class="muted" style="margin-top:8px;">Changed your mind on fit? Swap sizes easily within 7 days of delivery.</p>
      <ul style="margin:12px 0 0 18px;font-size:0.92rem;display:grid;gap:6px;">
        <li>Garments must be unworn, unwashed, and include original tags.</li>
        <li>Accessories (caps, beanies, totes, belts) are eligible if unused in original packaging.</li>
        <li>Store exchanges dispatch within 48 hours of pickup verification.</li>
      </ul>`
  },
  sizing: {
    title: "Unisex & Apparel Size Guide (Inches)",
    html: `<p class="muted" style="margin-top:8px;">Relaxed / boxy cuts drape slightly wider at the chest. Size down for a closer fit.</p>
      <table class="info-table">
        <thead><tr><th>Size</th><th>Chest</th><th>Length</th><th>Shoulder</th></tr></thead>
        <tbody>
          <tr><td>XS</td><td>36–38</td><td>25.5</td><td>17.0</td></tr>
          <tr><td>S</td><td>38–40</td><td>26.5</td><td>18.0</td></tr>
          <tr><td>M</td><td>40–42</td><td>27.5</td><td>19.0</td></tr>
          <tr><td>L</td><td>42–44</td><td>28.5</td><td>20.0</td></tr>
          <tr><td>XL</td><td>44–46</td><td>29.5</td><td>21.0</td></tr>
          <tr><td>XXL</td><td>46–48</td><td>30.5</td><td>22.0</td></tr>
        </tbody>
      </table>`
  },
  gateway: {
    title: "Simulated Payment Gateway Outage (HTTP 503)",
    html: `<p style="margin-top:8px;font-size:0.92rem;">This portfolio project intentionally runs without live merchant keys. <strong>Cash on Delivery (COD)</strong> completes real SQLite transactions with atomic stock updates and receipt generation.</p>
      <p style="margin-top:10px;font-size:0.92rem;">Online methods (<strong>UPI, Card, Net Banking, Wallets</strong>) intentionally return <strong>HTTP 503 Service Unavailable</strong> from <code>POST /api/checkout</code> to demonstrate resilient error handling, preserved user bags, and one-click fallback to COD.</p>`
  }
};

const state = {
  section: "All",
  search: "",
  sort: "featured",
  maxPrice: 3000,
  priceMaxBound: 3000,
  maxPerProduct: 4,
  user: null,
  savedAddresses: [],
  allProducts: [],
  products: [],
  sectionsMeta: [],
  cart: {
    items: [],
    count: 0,
    max_per_product: 4,
    product_totals: {},
    subtotal: 0,
    discount: 0,
    shipping: 0,
    total: 0,
    free_ship_threshold: 1999,
  },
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
  toastTimer = setTimeout(() => el.classList.add("hidden"), 2500);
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
  ["overlay", "cartDrawer", "wishDrawer", "quickModal", "checkoutModal", "ordersModal", "infoModal"].forEach(id => {
    document.getElementById(id).classList.add("hidden");
  });
}

function openLayer(id) {
  closeAll();
  document.getElementById("overlay").classList.remove("hidden");
  document.getElementById(id).classList.remove("hidden");
}

function getProductById(id) {
  return state.products.find(p => p.id === id) || state.allProducts.find(p => p.id === id);
}

function getProductCartItems(productId) {
  return state.cart.items.filter(it => it.product_id === productId);
}

function getProductQtyInCart(productId) {
  if (state.cart.product_totals && typeof state.cart.product_totals[productId] === "number") {
    return state.cart.product_totals[productId];
  }
  return getProductCartItems(productId).reduce((sum, it) => sum + Number(it.qty || 0), 0);
}

function getPreferredCartItem(product) {
  const lines = getProductCartItems(product.id);
  if (!lines.length) return null;
  const activeColor = state.selectedColors[product.id] || product.colors[0];
  const defaultSize = product.sizes.includes("M") ? "M" : product.sizes[0];
  return (
    lines.find(it => it.color === activeColor && it.size === defaultSize) ||
    lines.find(it => it.color === activeColor) ||
    lines[0]
  );
}

function cardActionInnerHTML(p) {
  if (!p || p.stock <= 0) {
    return `<button type="button" class="card-add limit-hit" disabled>Out of Stock</button>`;
  }
  const qty = getProductQtyInCart(p.id);
  if (qty <= 0) {
    return `<button type="button" class="card-add" data-add="${esc(p.id)}">Add to Bag</button>`;
  }
  const atCap = qty >= state.maxPerProduct || qty >= p.stock;
  const capTitle = qty >= state.maxPerProduct
    ? `Max ${state.maxPerProduct} units per product`
    : `Only ${p.stock} left in stock`;
  return `
    <div class="card-qty-bar">
      <div class="card-stepper" role="group" aria-label="Quantity for ${esc(p.name)}">
        <button type="button" class="qty-step" data-card-dec="${esc(p.id)}" aria-label="Decrease quantity">−</button>
        <span class="qty-val" aria-live="polite">${qty}</span>
        <button type="button" class="qty-step" data-card-inc="${esc(p.id)}" ${atCap ? `disabled title="${esc(capTitle)}"` : ""} aria-label="Increase quantity">+</button>
      </div>
      <button type="button" class="card-remove-btn" data-card-rm="${esc(p.id)}" aria-label="Remove ${esc(p.name)}">Remove</button>
    </div>
    ${qty >= state.maxPerProduct ? `<div class="cap-note">Max ${state.maxPerProduct}/product reached</div>` : ""}`;
}

function setSlotBusy(productId, busy) {
  document.querySelectorAll(`.card-action[data-action-for="${productId}"] button`).forEach(b => {
    if (busy) b.disabled = true;
  });
}

function bindCardActionSlot(slot) {
  slot.addEventListener("click", e => e.stopPropagation());

  const addBtn = slot.querySelector("[data-add]");
  if (addBtn) {
    addBtn.addEventListener("click", async e => {
      e.stopPropagation();
      const p = getProductById(addBtn.dataset.add);
      if (!p) return;
      setSlotBusy(p.id, true);
      addBtn.textContent = "Adding...";
      const ok = await addCartItem(
        p.id,
        p.sizes.includes("M") ? "M" : p.sizes[0],
        state.selectedColors[p.id] || p.colors[0],
        1
      );
      if (!ok) syncProductControls();
    });
  }

  const decBtn = slot.querySelector("[data-card-dec]");
  if (decBtn) {
    decBtn.addEventListener("click", async e => {
      e.stopPropagation();
      const p = getProductById(decBtn.dataset.cardDec);
      if (!p) return;
      const target = getPreferredCartItem(p);
      if (!target) return;
      setSlotBusy(p.id, true);
      const { ok, data } = await api(`/api/cart/${target.id}`, {
        method: "PATCH",
        body: JSON.stringify({ delta: -1 }),
      });
      if (ok) {
        state.cart = data;
        renderCartUI();
      } else {
        showToast(data.message || "Could not update quantity.");
        syncProductControls();
      }
    });
  }

  const incBtn = slot.querySelector("[data-card-inc]");
  if (incBtn) {
    incBtn.addEventListener("click", async e => {
      e.stopPropagation();
      const p = getProductById(incBtn.dataset.cardInc);
      if (!p) return;
      if (getProductQtyInCart(p.id) >= state.maxPerProduct) {
        showToast(`Limit reached: max ${state.maxPerProduct} units of ${p.name} per user.`);
        return;
      }
      setSlotBusy(p.id, true);
      const target = getPreferredCartItem(p);
      if (target) {
        const { ok, data } = await api(`/api/cart/${target.id}`, {
          method: "PATCH",
          body: JSON.stringify({ delta: 1 }),
        });
        if (ok) {
          state.cart = data;
          renderCartUI();
        } else {
          showToast(data.message || `Max ${state.maxPerProduct} units per product.`);
          syncProductControls();
        }
      } else {
        await addCartItem(
          p.id,
          p.sizes.includes("M") ? "M" : p.sizes[0],
          state.selectedColors[p.id] || p.colors[0],
          1
        );
      }
    });
  }

  const rmBtn = slot.querySelector("[data-card-rm]");
  if (rmBtn) {
    rmBtn.addEventListener("click", async e => {
      e.stopPropagation();
      const pid = rmBtn.dataset.cardRm;
      setSlotBusy(pid, true);
      const { ok, data } = await api(`/api/cart/product/${encodeURIComponent(pid)}`, {
        method: "DELETE",
      });
      if (ok) {
        state.cart = data;
        renderCartUI();
        showToast(data.message || "Removed from bag.");
      } else {
        showToast(data.message || "Could not remove item.");
        syncProductControls();
      }
    });
  }
}

function syncProductControls() {
  document.querySelectorAll(".card-action[data-action-for]").forEach(slot => {
    const p = getProductById(slot.dataset.actionFor);
    if (!p) return;
    slot.innerHTML = cardActionInnerHTML(p);
    bindCardActionSlot(slot);
  });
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
        <div class="card-action" data-action-for="${esc(p.id)}">${cardActionInnerHTML(p)}</div>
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
        renderSalePicks();
        showToast(data.saved ? "Saved to wishlist." : "Removed from wishlist.");
      }
    });
  });
  root.querySelectorAll("[data-swatch]").forEach(btn => {
    btn.addEventListener("click", e => {
      e.stopPropagation();
      state.selectedColors[btn.dataset.swatch] = btn.dataset.color;
      renderCatalog();
      renderSalePicks();
    });
  });
  root.querySelectorAll(".card-action[data-action-for]").forEach(slot => bindCardActionSlot(slot));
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
            <h3>${sec} (${items.length})</h3>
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

function renderSalePicks() {
  const saleGrid = document.getElementById("saleGrid");
  if (!saleGrid || !state.allProducts.length) return;
  const picks = [...state.allProducts]
    .sort((a, b) => b.discount_pct - a.discount_pct || a.price - b.price)
    .slice(0, 4);
  saleGrid.innerHTML = picks.map(cardHTML).join("");
  bindCardEvents(saleGrid);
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

async function refreshAllProducts() {
  const { ok, data } = await api("/api/products");
  if (ok) {
    state.allProducts = data.products;
    renderSalePicks();
  }
}

async function loadSavedAddresses() {
  if (!state.user) {
    state.savedAddresses = [];
    return;
  }
  const { ok, data } = await api("/api/addresses");
  if (ok) state.savedAddresses = data.addresses || [];
}

function applyAddressToForm(addr) {
  if (!addr) return;
  document.getElementById("coName").value = addr.full_name || "";
  document.getElementById("coPhone").value = addr.phone || "";
  document.getElementById("coPin").value = addr.pincode || "";
  document.getElementById("coAddress").value = addr.address || "";
  document.getElementById("coCity").value = addr.city || "";
  document.getElementById("coState").value = addr.state || "";
}

function renderSavedAddressPicker() {
  const wrap = document.getElementById("savedAddrPickerWrap");
  const select = document.getElementById("savedAddrSelect");
  if (!state.savedAddresses.length) {
    wrap.classList.add("hidden");
    return;
  }
  wrap.classList.remove("hidden");
  select.innerHTML = state.savedAddresses.map(a =>
    `<option value="${a.id}">${esc(a.label)}${a.is_default ? " (Default)" : ""} — ${esc(a.full_name)}, ${esc(a.city)} (${esc(a.pincode)})</option>`
  ).join("") + `<option value="new">+ Enter a different address</option>`;

  const def = state.savedAddresses.find(a => a.is_default) || state.savedAddresses[0];
  select.value = String(def.id);
  if (!document.getElementById("coAddress").value) {
    applyAddressToForm(def);
  }
}

async function addCartItem(productId, size, color, qty = 1) {
  const { ok, data } = await api("/api/cart", {
    method: "POST",
    body: JSON.stringify({ product_id: productId, size, color, qty }),
  });
  if (!ok) {
    if (data.items) {
      state.cart = data;
      renderCartUI();
    }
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
  state.maxPerProduct = c.max_per_product || state.maxPerProduct || 4;
  document.getElementById("cartBadge").textContent = c.count;
  document.getElementById("bagCountPill").textContent = `${c.count} item${c.count === 1 ? "" : "s"}`;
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
  if (c.promo_note) {
    document.getElementById("promoMsg").textContent = c.promo_note;
  } else if (c.count === 0) {
    document.getElementById("promoMsg").textContent = "";
  }

  const net = Math.max(0, c.subtotal - c.discount);
  const pct = Math.min(100, Math.round((net / c.free_ship_threshold) * 100));
  const rem = Math.max(0, c.free_ship_threshold - net);
  document.getElementById("shipBarWrap").innerHTML = `
    <div>${rem === 0 && c.count > 0 ? "<strong>Free shipping unlocked!</strong>" : `Add <strong>${inr(rem)}</strong> more for free shipping`} · <span class="muted">Max ${state.maxPerProduct}/product</span></div>
    <div class="ship-track"><div class="ship-fill" style="width:${pct}%"></div></div>`;

  const checkoutBtn = document.getElementById("checkoutBtn");
  checkoutBtn.textContent = state.user ? "Proceed to Checkout" : "Sign In to Checkout";

  const body = document.getElementById("cartItems");
  if (!c.items.length) {
    body.innerHTML = `<p class="muted">Your bag is empty. Add up to ${state.maxPerProduct} units per product across any section.</p>`;
    syncProductControls();
    return;
  }

  body.innerHTML = c.items.map(it => {
    const prodTotal = Number(it.product_total_qty || getProductQtyInCart(it.product_id));
    const atCap = prodTotal >= state.maxPerProduct || it.qty >= it.stock;
    return `
      <div class="line-item">
        <div class="line-thumb">${renderGarmentSVG(it.type, it.color, it.name)}</div>
        <div>
          <div class="card-title">${esc(it.name)}</div>
          <div class="card-meta">Size ${esc(it.size)} · ${inr(it.price)} · ${prodTotal}/${state.maxPerProduct} of item</div>
          <div class="qty-row">
            <button type="button" class="qty-btn" data-dec="${it.id}" aria-label="Decrease quantity">−</button>
            <strong>${it.qty}</strong>
            <button type="button" class="qty-btn" data-inc="${it.id}" ${atCap ? `disabled title="Max ${state.maxPerProduct} units per product"` : ""} aria-label="Increase quantity">+</button>
            <span class="muted">${inr(it.line_total)}</span>
            <button type="button" class="remove-link" data-rm="${it.id}">Remove</button>
          </div>
        </div>
      </div>`;
  }).join("");

  body.querySelectorAll("[data-dec]").forEach(b => b.addEventListener("click", async () => {
    const { ok, data } = await api(`/api/cart/${b.dataset.dec}`, { method: "PATCH", body: JSON.stringify({ delta: -1 }) });
    if (ok) { state.cart = data; renderCartUI(); }
    else showToast(data.message || "Could not update quantity.");
  }));
  body.querySelectorAll("[data-inc]").forEach(b => b.addEventListener("click", async () => {
    const { ok, data } = await api(`/api/cart/${b.dataset.inc}`, { method: "PATCH", body: JSON.stringify({ delta: 1 }) });
    if (ok) { state.cart = data; renderCartUI(); }
    else showToast(data.message || `Max ${state.maxPerProduct} units per product.`);
  }));
  body.querySelectorAll("[data-rm]").forEach(b => b.addEventListener("click", async () => {
    const { ok, data } = await api(`/api/cart/${b.dataset.rm}`, { method: "DELETE" });
    if (ok) { state.cart = data; renderCartUI(); }
  }));

  syncProductControls();
  renderWishlistUI();
}

function renderWishlistUI() {
  document.getElementById("wishBadge").textContent = state.wishIds.length;
  const body = document.getElementById("wishItems");
  if (!state.wishItems.length) {
    body.innerHTML = `<p class="muted">No saved items yet. Tap ♥ on any item card.</p>`;
    return;
  }
  body.innerHTML = state.wishItems.map(p => {
    const atCap = getProductQtyInCart(p.id) >= state.maxPerProduct;
    return `
      <div class="line-item">
        <div class="line-thumb">${renderGarmentSVG(p.type, state.selectedColors[p.id] || p.colors[0], p.name)}</div>
        <div>
          <div class="card-title">${esc(p.name)}</div>
          <div class="card-meta">${esc(p.section)} · ${inr(p.price)}</div>
          <div class="qty-row">
            <button type="button" class="ghost-btn" style="padding:5px 12px;font-size:0.8rem;" data-move="${esc(p.id)}" ${atCap ? "disabled" : ""}>${atCap ? `Max ${state.maxPerProduct}/item` : "Move to Bag"}</button>
            <button type="button" class="remove-link" data-unwish="${esc(p.id)}">Remove</button>
          </div>
        </div>
      </div>`;
  }).join("");

  body.querySelectorAll("[data-move]").forEach(b => b.addEventListener("click", async () => {
    const p = state.wishItems.find(x => x.id === b.dataset.move);
    if (!p) return;
    const added = await addCartItem(p.id, p.sizes.includes("M") ? "M" : p.sizes[0], state.selectedColors[p.id] || p.colors[0]);
    if (added) {
      const { ok, data } = await api("/api/wishlist/toggle", { method: "POST", body: JSON.stringify({ product_id: p.id }) });
      if (ok) { state.wishIds = data.ids; state.wishItems = data.items; renderWishlistUI(); renderCatalog(); renderSalePicks(); }
    }
  }));
  body.querySelectorAll("[data-unwish]").forEach(b => b.addEventListener("click", async () => {
    const { ok, data } = await api("/api/wishlist/toggle", { method: "POST", body: JSON.stringify({ product_id: b.dataset.unwish }) });
    if (ok) { state.wishIds = data.ids; state.wishItems = data.items; renderWishlistUI(); renderCatalog(); renderSalePicks(); }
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
    const totalProdQty = getProductQtyInCart(p.id);
    const matchedLine = state.cart.items.find(
      it => it.product_id === p.id && it.size === chosenSize && it.color === chosenColor
    );
    const atCap = totalProdQty >= state.maxPerProduct || (matchedLine && matchedLine.qty >= p.stock);

    let actionHTML = "";
    if (p.stock <= 0) {
      actionHTML = `<button type="button" class="cta-btn full" disabled>Out of Stock</button>`;
    } else if (matchedLine) {
      actionHTML = `
        <div class="qv-action-row">
          <div class="card-qty-bar">
            <div class="card-stepper">
              <button type="button" class="qty-step" id="qvDecBtn" aria-label="Decrease">−</button>
              <span class="qty-val">${matchedLine.qty}</span>
              <button type="button" class="qty-step" id="qvIncBtn" ${atCap ? "disabled" : ""} aria-label="Increase">+</button>
            </div>
            <button type="button" class="card-remove-btn" id="qvRmBtn">Remove</button>
          </div>
          <span class="muted" style="font-size:0.8rem;">${totalProdQty}/${state.maxPerProduct} units of this product in bag (across all sizes/colors)</span>
        </div>`;
    } else if (totalProdQty >= state.maxPerProduct) {
      actionHTML = `
        <div class="qv-action-row">
          <button type="button" class="cta-btn full" disabled>Limit Reached (${state.maxPerProduct}/${state.maxPerProduct} for this product)</button>
        </div>`;
    } else {
      actionHTML = `
        <div class="qv-action-row">
          <button id="qvAddBtn" type="button" class="cta-btn full">Add to Bag — ${inr(p.price)}</button>
          ${totalProdQty > 0 ? `<span class="muted" style="font-size:0.8rem;">${totalProdQty}/${state.maxPerProduct} of this product already in bag</span>` : ""}
        </div>`;
    }

    body.innerHTML = `
      <div class="qv-grid">
        <div class="qv-art">${renderGarmentSVG(p.type, chosenColor, p.name)}</div>
        <div>
          <p class="eyebrow">${esc(p.section)}</p>
          <h2>${esc(p.name)}</h2>
          <p class="muted" style="margin:6px 0 8px;">${esc(p.fabric)} · ★ ${p.rating} · ${p.stock} in stock</p>
          <p style="font-size:0.92rem;margin-bottom:12px;">${esc(p.description)}</p>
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
          ${actionHTML}
        </div>
      </div>`;

    body.querySelectorAll("[data-qc]").forEach(el => el.addEventListener("click", () => { chosenColor = el.dataset.qc; paint(); }));
    body.querySelectorAll("[data-qs]").forEach(el => el.addEventListener("click", () => { chosenSize = el.dataset.qs; paint(); }));

    const addBtn = document.getElementById("qvAddBtn");
    if (addBtn) {
      addBtn.addEventListener("click", async () => {
        state.selectedColors[p.id] = chosenColor;
        const added = await addCartItem(p.id, chosenSize, chosenColor, 1);
        if (added) paint();
      });
    }
    const decBtn = document.getElementById("qvDecBtn");
    if (decBtn && matchedLine) {
      decBtn.addEventListener("click", async () => {
        const { ok, data } = await api(`/api/cart/${matchedLine.id}`, { method: "PATCH", body: JSON.stringify({ delta: -1 }) });
        if (ok) { state.cart = data; renderCartUI(); paint(); }
        else showToast(data.message || "Could not update quantity.");
      });
    }
    const incBtn = document.getElementById("qvIncBtn");
    if (incBtn && matchedLine) {
      incBtn.addEventListener("click", async () => {
        const { ok, data } = await api(`/api/cart/${matchedLine.id}`, { method: "PATCH", body: JSON.stringify({ delta: 1 }) });
        if (ok) { state.cart = data; renderCartUI(); paint(); }
        else showToast(data.message || `Max ${state.maxPerProduct} units per product.`);
      });
    }
    const rmBtn = document.getElementById("qvRmBtn");
    if (rmBtn && matchedLine) {
      rmBtn.addEventListener("click", async () => {
        const { ok, data } = await api(`/api/cart/${matchedLine.id}`, { method: "DELETE" });
        if (ok) { state.cart = data; renderCartUI(); showToast("Removed from bag."); paint(); }
      });
    }
  }
  paint();
  openLayer("quickModal");
}

function openCheckout() {
  if (state.cart.count === 0) {
    showToast("Add at least one item to checkout.");
    return;
  }

  document.getElementById("orderReceipt").classList.add("hidden");
  document.getElementById("gatewayDownBox").classList.add("hidden");
  document.getElementById("coError").classList.add("hidden");

  if (!state.user) {
    document.getElementById("checkoutFormWrap").classList.add("hidden");
    document.getElementById("checkoutAuthGate").classList.remove("hidden");
    openLayer("checkoutModal");
    return;
  }

  document.getElementById("checkoutAuthGate").classList.add("hidden");
  document.getElementById("checkoutFormWrap").classList.remove("hidden");

  const nEl = document.getElementById("coName");
  const pEl = document.getElementById("coPhone");
  if (!nEl.value) nEl.value = state.user.name || "";
  if (!pEl.value && state.user.phone) pEl.value = state.user.phone;

  renderSavedAddressPicker();

  document.getElementById("checkoutSummary").innerHTML =
    `<strong>${state.cart.count} item(s)</strong> · Subtotal ${inr(state.cart.subtotal)}` +
    (state.cart.discount ? ` · Discount -${inr(state.cart.discount)}` : "") +
    ` · Shipping ${state.cart.shipping === 0 ? "FREE" : inr(state.cart.shipping)}` +
    `<br/><strong>Total Payable: ${inr(state.cart.total)}</strong>`;
  updateOnlineHint();
  openLayer("checkoutModal");
}

function updateOnlineHint() {
  const payMethod = document.querySelector('input[name="payMethod"]:checked')?.value || "COD";
  document.getElementById("onlineHint").classList.toggle("hidden", payMethod === "COD");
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
      save_address: Boolean(document.getElementById("coSaveAddress")?.checked),
      payment_method: payMethod,
    }),
  });

  btn.disabled = false;
  btn.textContent = "Place Order";

  if (status === 401 || data.code === "AUTH_REQUIRED") {
    state.user = null;
    openCheckout();
    return;
  }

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
  await Promise.all([refreshCart(), refreshOrdersBadge(), loadProducts(), refreshAllProducts(), loadSavedAddresses()]);

  document.getElementById("checkoutFormWrap").classList.add("hidden");
  const receipt = document.getElementById("orderReceipt");
  receipt.classList.remove("hidden");
  receipt.innerHTML = `
    <p class="eyebrow">Order Confirmed · Cash on Delivery</p>
    <h2>Thank you, ${esc(o.customer_name)}!</h2>
    <p class="muted" style="margin:6px 0 14px;">Order <strong>${esc(o.order_id)}</strong> placed on ${esc(o.created_at)} · Status: <strong>${esc(o.status)}</strong></p>
    <div class="order-card">
      ${o.items.map(it => `<div>${esc(it.name)} (${esc(it.size)}) × ${it.qty} — <strong>${inr(it.line_total)}</strong></div>`).join("")}
      <div style="margin-top:10px;border-top:1px solid #d5d9e0;padding-top:8px;"><strong>Pay on Delivery: ${inr(o.total)}</strong></div>
      <div class="muted" style="margin-top:6px;">Ship to: ${esc(o.address)}, ${esc(o.city)}, ${esc(o.state)} - ${esc(o.pincode)} · Ph: ${esc(o.phone)}</div>
      ${o.saved_address ? `<div class="accent-text" style="margin-top:6px;font-size:0.82rem;font-weight:700;">✓ Address saved to your account for faster checkout.</div>` : ""}
    </div>
    <div class="receipt-actions">
      <a href="${esc(o.account_url || "/account#orders")}" class="cta-btn">View Order in My Account</a>
      <button type="button" class="ghost-btn" data-close="all">Continue Shopping</button>
    </div>`;
  receipt.querySelector("[data-close]").addEventListener("click", closeAll);
}

async function refreshCart() {
  const { ok, data } = await api("/api/cart");
  if (ok) {
    state.cart = data;
    renderCartUI();
    if (data.notice) showToast(data.notice);
  }
}

async function refreshOrdersBadge() {
  const { ok, data } = await api("/api/orders");
  if (ok) document.getElementById("orderBadge").textContent = data.orders.length;
}

async function openOrders() {
  const { ok, data } = await api("/api/orders");
  const listEl = document.getElementById("ordersList");
  if (!state.user || (ok && data.auth_required)) {
    listEl.innerHTML = `
      <div class="order-card">
        <p style="margin-bottom:12px;">Sign in to view your past COD orders, saved addresses, help tickets, and settings.</p>
        <a href="/login?next=/account" class="cta-btn">Sign In</a>
      </div>`;
  } else {
    const topBar = `
      <div class="orders-account-bar">
        <span>Need addresses, order cancellation, help, or settings?</span>
        <a href="/account#orders" class="ghost-btn" style="padding:6px 14px;font-size:0.82rem;">Open My Account →</a>
      </div>`;
    if (!ok || !data.orders.length) {
      listEl.innerHTML = topBar + `<p class="muted">No orders yet. Add items to your bag and check out via COD.</p>`;
    } else {
      document.getElementById("orderBadge").textContent = data.orders.length;
      listEl.innerHTML = topBar + data.orders.map(o => `
        <div class="order-card">
          <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;"><strong>${esc(o.order_id)}</strong><span>${esc(o.created_at)}</span></div>
          <div class="muted" style="margin:3px 0 8px;">${esc(o.payment_method)} · ${esc(o.payment_status)} · <strong>${esc(o.status)}</strong></div>
          ${o.items.map(it => `<div>${esc(it.product_name)} (${esc(it.size)}) × ${it.qty}</div>`).join("")}
          <div style="margin-top:8px;"><strong>${inr(o.total)}</strong> — ${esc(o.city)} (${esc(o.pincode)})</div>
        </div>`).join("");
    }
  }
  openLayer("ordersModal");
}

function openInfoModal(key) {
  const page = INFO_PAGES[key];
  if (!page) return;
  document.getElementById("infoModalBody").innerHTML = `<h2>${esc(page.title)}</h2>${page.html}`;
  openLayer("infoModal");
}

async function init() {
  const [healthRes, secRes, prodRes, cartRes, wishRes, ordRes, meRes] = await Promise.all([
    api("/api/health"),
    api("/api/sections"),
    api("/api/products"),
    api("/api/cart"),
    api("/api/wishlist"),
    api("/api/orders"),
    api("/api/me"),
  ]);

  if (meRes.ok) {
    state.user = meRes.data.user;
    state.maxPerProduct = meRes.data.max_per_product || 4;
    if (state.user) await loadSavedAddresses();
  }

  if (healthRes.ok) {
    document.getElementById("tickerStatus").textContent =
      healthRes.data.online_payment_gateway === "down"
        ? "COD Live · Online Payments Down (503)"
        : "All Payment Modes Live";
  }

  if (secRes.ok) state.sectionsMeta = secRes.data.sections;
  if (prodRes.ok) {
    state.products = prodRes.data.products;
    state.allProducts = prodRes.data.products;
    state.priceMaxBound = Math.ceil(prodRes.data.price_bounds.max / 100) * 100;
    state.maxPrice = state.priceMaxBound;
    const range = document.getElementById("maxPriceRange");
    range.max = String(state.priceMaxBound);
    range.value = String(state.maxPrice);
    document.getElementById("maxPriceLabel").textContent = inr(state.maxPrice);

    const heroProd = state.allProducts.find(p => p.id === "nv-09") || state.allProducts[0];
    if (heroProd) {
      const heroEl = document.getElementById("heroShowcase");
      heroEl.innerHTML = `${renderGarmentSVG(heroProd.type, heroProd.colors[0], heroProd.name)}<strong>${esc(heroProd.name)}</strong><span class="muted">${inr(heroProd.price)} · ${esc(heroProd.fabric)}</span>`;
      heroEl.addEventListener("click", () => openQuickView(heroProd.id));
    }
  }
  if (cartRes.ok) {
    state.cart = cartRes.data;
    state.maxPerProduct = cartRes.data.max_per_product || state.maxPerProduct;
    if (cartRes.data.notice) showToast(cartRes.data.notice);
  }
  if (wishRes.ok) { state.wishIds = wishRes.data.ids; state.wishItems = wishRes.data.items; }
  if (ordRes.ok) document.getElementById("orderBadge").textContent = ordRes.data.orders.length;

  renderSectionTiles();
  renderCategoryPills();
  renderCatalog();
  renderSalePicks();
  renderCartUI();

  document.getElementById("savedAddrSelect").addEventListener("change", e => {
    const val = e.target.value;
    if (val === "new") {
      document.getElementById("coAddress").value = "";
      document.getElementById("coPin").value = "";
      document.getElementById("coCity").value = "";
      document.getElementById("coState").value = "";
      document.getElementById("coPin").focus();
      return;
    }
    const found = state.savedAddresses.find(a => a.id === Number(val));
    if (found) applyAddressToForm(found);
  });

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

  document.getElementById("viewAllDiscountsBtn").addEventListener("click", () => {
    state.section = "All";
    state.search = "";
    state.sort = "discount";
    document.getElementById("searchInput").value = "";
    document.getElementById("sortSelect").value = "discount";
    renderCategoryPills();
    renderSectionTiles();
    loadProducts();
    document.getElementById("catalog").scrollIntoView({ behavior: "smooth" });
  });

  document.querySelectorAll("[data-copy]").forEach(btn => {
    btn.addEventListener("click", async () => {
      const code = btn.dataset.copy;
      try { await navigator.clipboard.writeText(code); } catch (_) {}
      document.getElementById("promoInput").value = code;
      showToast(`Copied ${code} — ready in your bag!`);
    });
  });

  document.querySelectorAll("[data-footer-sec]").forEach(btn => {
    btn.addEventListener("click", () => {
      state.section = btn.dataset.footerSec;
      renderCategoryPills();
      renderSectionTiles();
      loadProducts();
      document.getElementById("catalog").scrollIntoView({ behavior: "smooth" });
    });
  });

  document.querySelectorAll("[data-info]").forEach(btn => {
    btn.addEventListener("click", () => openInfoModal(btn.dataset.info));
  });

  document.getElementById("newsletterForm").addEventListener("submit", async e => {
    e.preventDefault();
    const input = document.getElementById("newsletterEmail");
    const msgEl = document.getElementById("newsletterMsg");
    const { ok, data } = await api("/api/newsletter", {
      method: "POST",
      body: JSON.stringify({ email: input.value.trim() }),
    });
    msgEl.textContent = data.message || (ok ? "Subscribed!" : "Could not subscribe.");
    msgEl.classList.toggle("err", !ok);
    if (ok) input.value = "";
  });

  document.getElementById("cartOpenBtn").addEventListener("click", () => openLayer("cartDrawer"));
  document.getElementById("wishOpenBtn").addEventListener("click", () => openLayer("wishDrawer"));
  document.getElementById("ordersOpenBtn").addEventListener("click", openOrders);
  document.getElementById("checkoutBtn").addEventListener("click", openCheckout);
  document.getElementById("checkoutForm").addEventListener("submit", submitCheckout);
  document.getElementById("switchCodBtn").addEventListener("click", () => {
    document.querySelector('input[name="payMethod"][value="COD"]').checked = true;
    document.getElementById("gatewayDownBox").classList.add("hidden");
    updateOnlineHint();
    showToast("Switched to Cash on Delivery (COD).");
  });
  document.querySelectorAll('input[name="payMethod"]').forEach(r => {
    r.addEventListener("change", () => {
      document.getElementById("gatewayDownBox").classList.add("hidden");
      updateOnlineHint();
    });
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

  const params = new URLSearchParams(window.location.search);
  if (params.get("checkout") === "1") {
    window.history.replaceState({}, "", window.location.pathname);
    if (state.user && state.cart.count > 0) {
      openCheckout();
    }
  }
}

document.addEventListener("DOMContentLoaded", init);