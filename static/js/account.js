const VALID_TABS = ["orders", "addresses", "help", "settings", "about"];

const accState = {
  profile: null,
  stats: { orders: 0, addresses: 0, tickets: 0, wishlist: 0 },
  settings: null,
  orders: [],
  addresses: [],
  tickets: [],
};

let toastTimer = null;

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
  toastTimer = setTimeout(() => el.classList.add("hidden"), 2600);
}

function setInlineMsg(el, text, isErr = false) {
  el.textContent = text;
  el.classList.toggle("err", isErr);
  el.classList.remove("hidden");
}

async function api(url, opts = {}) {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json", ...(opts.headers || {}) },
    credentials: "same-origin",
    ...opts,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) {
    window.location.href = "/login?next=/account";
    return { ok: false, status: 401, data };
  }
  return { ok: res.ok, status: res.status, data };
}

function switchTab(tab, updateHash = true) {
  const target = VALID_TABS.includes(tab) ? tab : "orders";
  document.querySelectorAll(".acc-tab").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.tab === target);
  });
  VALID_TABS.forEach(t => {
    document.getElementById(`panel-${t}`).classList.toggle("hidden", t !== target);
  });
  if (updateHash && window.location.hash !== `#${target}`) {
    window.history.replaceState({}, "", `#${target}`);
  }
}

function renderStatsAndAbout() {
  const p = accState.profile;
  const s = accState.stats;
  document.getElementById("statOrdersBadge").textContent = accState.orders.length;
  document.getElementById("statAddressesBadge").textContent = accState.addresses.length;
  document.getElementById("statTicketsBadge").textContent = accState.tickets.length;

  document.getElementById("aboutStatOrders").textContent = accState.orders.length;
  document.getElementById("aboutStatAddresses").textContent = accState.addresses.length;
  document.getElementById("aboutStatWishlist").textContent = s.wishlist ?? 0;

  if (p) {
    document.getElementById("accSideName").textContent = p.full_name;
    document.getElementById("accAvatar").textContent = (p.full_name[0] || "U").toUpperCase();
    document.getElementById("aboutStatMember").textContent = (p.created_at || "").slice(0, 10) || "2025";
    document.getElementById("profName").value = p.full_name || "";
    document.getElementById("profPhone").value = p.phone || "";
    document.getElementById("profEmail").value = p.email || "";

    const isDemo = Boolean(p.is_demo);
    document.getElementById("demoPwNote").classList.toggle("hidden", !isDemo);
    document.getElementById("savePwBtn").disabled = isDemo;
    ["pwCurrent", "pwNew", "pwConfirm"].forEach(id => {
      document.getElementById(id).disabled = isDemo;
    });
  }

  if (accState.settings) {
    document.getElementById("prefSize").value = accState.settings.preferred_size || "M";
    document.getElementById("prefOrderUpdates").checked = Boolean(accState.settings.email_order_updates);
    document.getElementById("prefDropAlerts").checked = Boolean(accState.settings.drop_alerts);
  }
}

function renderOrders() {
  const list = document.getElementById("accOrdersList");
  const orderSelect = document.getElementById("ticketOrderId");
  orderSelect.innerHTML = `<option value="">No specific order</option>` +
    accState.orders.map(o => `<option value="${esc(o.order_id)}">${esc(o.order_id)} (${esc(o.status)} · ${inr(o.total)})</option>`).join("");

  if (!accState.orders.length) {
    list.innerHTML = `
      <div class="acc-card">
        <p class="muted" style="margin-bottom:12px;">You have not placed any orders yet.</p>
        <a href="/#catalog" class="cta-btn">Explore Catalog</a>
      </div>`;
    return;
  }

  list.innerHTML = accState.orders.map(o => {
    const isCancelled = o.status === "Cancelled";
    const pillCls = isCancelled ? "cancelled" : "ok";
    return `
      <article class="acc-order-card">
        <div class="acc-order-top">
          <div>
            <span class="acc-order-id">${esc(o.order_id)}</span>
            <span class="muted" style="margin-left:8px;">${esc(o.created_at)}</span>
          </div>
          <span class="acc-pill ${pillCls}">${esc(o.status)}</span>
        </div>
        <div class="acc-order-items">
          ${o.items.map(it => `
            <div class="acc-order-row">
              <span>${esc(it.product_name)} (${esc(it.size)}) × ${it.qty}</span>
              <strong>${inr(it.unit_price * it.qty)}</strong>
            </div>`).join("")}
        </div>
        <div class="muted" style="font-size:0.84rem;">
          Deliver to: <strong>${esc(o.customer_name)}</strong> · ${esc(o.address)}, ${esc(o.city)}, ${esc(o.state)} - ${esc(o.pincode)} · Ph: ${esc(o.phone)}
        </div>
        <div class="acc-order-foot">
          <div>
            <div class="acc-order-total">${inr(o.total)} <span class="muted" style="font-weight:500;">(${esc(o.payment_method)} · ${esc(o.payment_status)})</span></div>
            ${o.promo_code ? `<div class="accent-text" style="font-size:0.8rem;font-weight:700;">Promo ${esc(o.promo_code)}: -${inr(o.discount)}</div>` : ""}
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            ${!isCancelled ? `<button type="button" class="card-remove-btn" data-cancel-order="${esc(o.order_id)}" style="padding:0 14px;">Cancel Order</button>` : ""}
            <button type="button" class="ghost-btn" style="padding:7px 14px;font-size:0.82rem;" data-need-help="${esc(o.order_id)}">Need Help?</button>
          </div>
        </div>
      </article>`;
  }).join("");

  list.querySelectorAll("[data-cancel-order]").forEach(btn => {
    btn.addEventListener("click", async () => {
      const orderId = btn.dataset.cancelOrder;
      if (!confirm(`Cancel order ${orderId}? Reserved stock will be restored automatically.`)) return;
      btn.disabled = true;
      btn.textContent = "Cancelling...";
      const { ok, data } = await api(`/api/orders/${encodeURIComponent(orderId)}/cancel`, { method: "POST" });
      if (ok) {
        showToast(data.message || "Order cancelled.");
        await reloadOrders();
      } else {
        showToast(data.message || "Could not cancel order.");
        btn.disabled = false;
        btn.textContent = "Cancel Order";
      }
    });
  });

  list.querySelectorAll("[data-need-help]").forEach(btn => {
    btn.addEventListener("click", () => {
      document.getElementById("ticketOrderId").value = btn.dataset.needHelp;
      document.getElementById("ticketTopic").value = "Order Status";
      switchTab("help");
      document.getElementById("ticketMessage").focus();
    });
  });
}

function openAddrForm(addr = null) {
  const form = document.getElementById("addrForm");
  document.getElementById("addrError").classList.add("hidden");
  document.getElementById("addrFormTitle").textContent = addr ? "Edit Address" : "Add New Address";
  document.getElementById("saveAddrBtn").textContent = addr ? "Update Address" : "Save Address";
  document.getElementById("addrId").value = addr ? addr.id : "";
  document.getElementById("addrLabel").value = addr ? addr.label : "Home";
  document.getElementById("addrName").value = addr ? addr.full_name : (accState.profile?.full_name || "");
  document.getElementById("addrPhone").value = addr ? addr.phone : (accState.profile?.phone || "");
  document.getElementById("addrPin").value = addr ? addr.pincode : "";
  document.getElementById("addrLine").value = addr ? addr.address : "";
  document.getElementById("addrCity").value = addr ? addr.city : "";
  document.getElementById("addrState").value = addr ? addr.state : "";
  document.getElementById("addrDefault").checked = addr ? Boolean(addr.is_default) : accState.addresses.length === 0;
  form.classList.remove("hidden");
  form.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function renderAddresses() {
  const list = document.getElementById("accAddressesList");
  if (!accState.addresses.length) {
    list.innerHTML = `
      <div class="acc-card" style="grid-column:1 / -1;">
        <p class="muted">No saved addresses yet. Add one above or tick "Save this address" during checkout.</p>
      </div>`;
    return;
  }

  list.innerHTML = accState.addresses.map(a => `
    <article class="acc-addr-card ${a.is_default ? "is-default" : ""}">
      <div class="acc-addr-badges">
        <span class="acc-pill label">${esc(a.label)}</span>
        ${a.is_default ? `<span class="acc-pill default">Default</span>` : ""}
      </div>
      <strong>${esc(a.full_name)}</strong>
      <p class="muted" style="font-size:0.88rem;">${esc(a.address)}<br/>${esc(a.city)}, ${esc(a.state)} — ${esc(a.pincode)}</p>
      <div style="font-size:0.84rem;font-weight:600;">Mobile: ${esc(a.phone)}</div>
      <div class="acc-addr-actions">
        <button type="button" class="acc-link-btn" data-edit-addr="${a.id}">Edit</button>
        ${!a.is_default ? `<button type="button" class="acc-link-btn" data-default-addr="${a.id}">Set Default</button>` : ""}
        <button type="button" class="acc-link-btn danger" data-del-addr="${a.id}">Delete</button>
      </div>
    </article>`).join("");

  list.querySelectorAll("[data-edit-addr]").forEach(btn => {
    btn.addEventListener("click", () => {
      const target = accState.addresses.find(x => x.id === Number(btn.dataset.editAddr));
      if (target) openAddrForm(target);
    });
  });
  list.querySelectorAll("[data-default-addr]").forEach(btn => {
    btn.addEventListener("click", async () => {
      const { ok, data } = await api(`/api/addresses/${btn.dataset.defaultAddr}/default`, { method: "POST" });
      if (ok) {
        accState.addresses = data.addresses;
        renderAddresses();
        renderStatsAndAbout();
        showToast(data.message || "Default address updated.");
      }
    });
  });
  list.querySelectorAll("[data-del-addr]").forEach(btn => {
    btn.addEventListener("click", async () => {
      if (!confirm("Delete this saved address?")) return;
      const { ok, data } = await api(`/api/addresses/${btn.dataset.delAddr}`, { method: "DELETE" });
      if (ok) {
        accState.addresses = data.addresses;
        renderAddresses();
        renderStatsAndAbout();
        showToast(data.message || "Address deleted.");
      }
    });
  });
}

function renderTickets() {
  const list = document.getElementById("accTicketsList");
  if (!accState.tickets.length) {
    list.innerHTML = `<p class="muted">No support tickets submitted yet.</p>`;
    return;
  }
  list.innerHTML = accState.tickets.map(t => `
    <div class="acc-ticket-card">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
        <strong style="font-family:Consolas,monospace;">${esc(t.ticket_id)}</strong>
        <span class="acc-pill open">${esc(t.status)}</span>
      </div>
      <div class="muted" style="font-size:0.82rem;">${esc(t.topic)}${t.order_id ? ` · Order ${esc(t.order_id)}` : ""} · ${esc(t.created_at)}</div>
      <p style="font-size:0.9rem;">${esc(t.message)}</p>
    </div>`).join("");
}

async function reloadOrders() {
  const res = await api("/api/orders");
  if (res.ok) {
    accState.orders = res.data.orders || [];
    renderOrders();
    renderStatsAndAbout();
  }
}

async function initAccount() {
  const initialTab = (window.location.hash || "#orders").slice(1);
  switchTab(initialTab, false);

  document.querySelectorAll(".acc-tab").forEach(btn => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });
  window.addEventListener("hashchange", () => {
    switchTab((window.location.hash || "#orders").slice(1), false);
  });

  const [profRes, ordRes, addrRes, tktRes] = await Promise.all([
    api("/api/account/profile"),
    api("/api/orders"),
    api("/api/addresses"),
    api("/api/support/tickets"),
  ]);

  if (profRes.ok) {
    accState.profile = profRes.data.profile;
    accState.stats = profRes.data.stats;
    accState.settings = profRes.data.settings;
  }
  if (ordRes.ok) accState.orders = ordRes.data.orders || [];
  if (addrRes.ok) accState.addresses = addrRes.data.addresses || [];
  if (tktRes.ok) accState.tickets = tktRes.data.tickets || [];

  renderOrders();
  renderAddresses();
  renderTickets();
  renderStatsAndAbout();

  document.getElementById("showAddrFormBtn").addEventListener("click", () => openAddrForm(null));
  document.getElementById("cancelAddrEditBtn").addEventListener("click", () => {
    document.getElementById("addrForm").classList.add("hidden");
  });

  document.getElementById("addrForm").addEventListener("submit", async e => {
    e.preventDefault();
    const errEl = document.getElementById("addrError");
    errEl.classList.add("hidden");
    const addrId = document.getElementById("addrId").value.trim();
    const payload = {
      label: document.getElementById("addrLabel").value,
      full_name: document.getElementById("addrName").value.trim(),
      phone: document.getElementById("addrPhone").value.trim(),
      pincode: document.getElementById("addrPin").value.trim(),
      address: document.getElementById("addrLine").value.trim(),
      city: document.getElementById("addrCity").value.trim(),
      state: document.getElementById("addrState").value.trim(),
      is_default: document.getElementById("addrDefault").checked,
    };
    const { ok, data } = await api(addrId ? `/api/addresses/${addrId}` : "/api/addresses", {
      method: addrId ? "PATCH" : "POST",
      body: JSON.stringify(payload),
    });
    if (!ok) {
      errEl.textContent = data.message || "Could not save address.";
      errEl.classList.remove("hidden");
      return;
    }
    accState.addresses = data.addresses;
    document.getElementById("addrForm").classList.add("hidden");
    renderAddresses();
    renderStatsAndAbout();
    showToast(data.message || "Address saved.");
  });

  document.getElementById("ticketForm").addEventListener("submit", async e => {
    e.preventDefault();
    const errEl = document.getElementById("ticketError");
    errEl.classList.add("hidden");
    const { ok, data } = await api("/api/support/tickets", {
      method: "POST",
      body: JSON.stringify({
        topic: document.getElementById("ticketTopic").value,
        order_id: document.getElementById("ticketOrderId").value,
        message: document.getElementById("ticketMessage").value.trim(),
      }),
    });
    if (!ok) {
      errEl.textContent = data.message || "Could not submit ticket.";
      errEl.classList.remove("hidden");
      return;
    }
    accState.tickets = data.tickets;
    document.getElementById("ticketForm").reset();
    renderOrders();
    renderTickets();
    renderStatsAndAbout();
    showToast(data.message || "Support ticket created.");
  });

  document.getElementById("profileForm").addEventListener("submit", async e => {
    e.preventDefault();
    const msgEl = document.getElementById("profMsg");
    const { ok, data } = await api("/api/account/profile", {
      method: "PATCH",
      body: JSON.stringify({
        full_name: document.getElementById("profName").value.trim(),
        phone: document.getElementById("profPhone").value.trim(),
      }),
    });
    if (!ok) {
      setInlineMsg(msgEl, data.message || "Could not update profile.", true);
      return;
    }
    accState.profile.full_name = data.profile.full_name;
    accState.profile.phone = data.profile.phone;
    renderStatsAndAbout();
    setInlineMsg(msgEl, data.message || "Profile updated.");
  });

  document.getElementById("prefsForm").addEventListener("submit", async e => {
    e.preventDefault();
    const msgEl = document.getElementById("prefsMsg");
    const { ok, data } = await api("/api/account/settings", {
      method: "PATCH",
      body: JSON.stringify({
        preferred_size: document.getElementById("prefSize").value,
        email_order_updates: document.getElementById("prefOrderUpdates").checked,
        drop_alerts: document.getElementById("prefDropAlerts").checked,
      }),
    });
    if (!ok) {
      setInlineMsg(msgEl, data.message || "Could not save preferences.", true);
      return;
    }
    accState.settings = data.settings;
    setInlineMsg(msgEl, data.message || "Preferences saved.");
  });

  document.getElementById("passwordForm").addEventListener("submit", async e => {
    e.preventDefault();
    const msgEl = document.getElementById("pwMsg");
    const { ok, data } = await api("/api/account/password", {
      method: "POST",
      body: JSON.stringify({
        current_password: document.getElementById("pwCurrent").value,
        new_password: document.getElementById("pwNew").value,
        confirm_password: document.getElementById("pwConfirm").value,
      }),
    });
    if (!ok) {
      setInlineMsg(msgEl, data.message || "Could not change password.", true);
      return;
    }
    document.getElementById("passwordForm").reset();
    setInlineMsg(msgEl, data.message || "Password updated.");
  });

  document.getElementById("clearWishBtn").addEventListener("click", async () => {
    if (!confirm("Remove all saved wishlist items?")) return;
    const { ok, data } = await api("/api/wishlist/clear", { method: "POST" });
    if (ok) {
      accState.stats.wishlist = 0;
      renderStatsAndAbout();
      showToast(data.message || "Wishlist cleared.");
    }
  });
}

document.addEventListener("DOMContentLoaded", initAccount);