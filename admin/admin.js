"use strict";

const API_BASE_URL =
  window.ISPHERE_API_BASE ||
  (window.location.hostname.includes("localhost")
    ? "http://localhost:5080/api"
    : "https://ispherehub-api.onrender.com/api");
const API_ORIGIN = API_BASE_URL.replace(/\/api\/?$/, "");
const TOKEN_STORAGE_KEY = "isphere_admin_token";

const state = {
  token: localStorage.getItem(TOKEN_STORAGE_KEY) || null,
  username: null,
  role: null,
  inventory: { page: 1, pageSize: 10, search: "", brand: "" },
  orders: { page: 1, pageSize: 10, search: "", status: "", channel: "" },
  posCart: [], // [{ productId, name, price, stockQuantity, quantity }]
  posProducts: [],
  editingProductId: null,
  stockAdjustProductId: null,
  charts: { revenue: null, channel: null, status: null },
};

// Utilities
function formatCurrency(amount) {
  const value = Number(amount) || 0;
  return "KES " + value.toLocaleString("en-KE", { maximumFractionDigits: 0 });
}

function formatDate(dateStr) {
  const d = new Date(dateStr);
  return d.toLocaleString("en-KE", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str ?? "";
  return div.innerHTML;
}

function showToast(message, type = "") {
  const toast = document.getElementById("toast");
  toast.textContent = message;
  toast.className = "toast is-visible" + (type ? " toast--" + type : "");
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(
    () => toast.classList.remove("is-visible"),
    3200,
  );
}

function showBadge(elId, message, type = "error") {
  const el = document.getElementById(elId);
  if (!message) {
    el.classList.remove("is-visible");
    return;
  }
  el.textContent = message;
  el.className = `badge-msg badge-msg--${type} is-visible`;
}

function placeholderImage() {
  return (
    "data:image/svg+xml;utf8," +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100%" height="100%" fill="#e6e8ec"/><text x="50%" y="50%" font-size="10" text-anchor="middle" fill="#8a8f98">No Image</text></svg>',
    )
  );
}

function buildQueryString(params) {
  const usp = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== "" && value !== null && value !== undefined)
      usp.append(key, value);
  });
  return usp.toString();
}

async function apiFetch(path, options = {}) {
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {}),
  };
  if (state.token) headers["Authorization"] = `Bearer ${state.token}`;

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });

  if (response.status === 401) {
    logout();
    throw new Error("Session expired. Please log in again.");
  }

  let body = null;
  try {
    body = await response.json();
  } catch (_) {
    /* no body, e.g. 204 */
  }

  if (!response.ok) {
    throw new Error(body?.message || `Request failed (${response.status})`);
  }

  return body;
}

// Auth
async function handleLogin(e) {
  e.preventDefault();
  showBadge("loginError", "");

  const username = document.getElementById("loginUsername").value.trim();
  const password = document.getElementById("loginPassword").value;
  const btn = document.getElementById("loginBtn");

  btn.disabled = true;
  btn.textContent = "Signing in…";

  try {
    const data = await apiFetch("/admin/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    });
    state.token = data.token;
    state.username = data.username;
    state.role = data.role;
    localStorage.setItem(TOKEN_STORAGE_KEY, data.token);
    enterAdminShell();
  } catch (err) {
    showBadge("loginError", err.message, "error");
  } finally {
    btn.disabled = false;
    btn.textContent = "Sign In";
  }
}

function logout() {
  state.token = null;
  localStorage.removeItem(TOKEN_STORAGE_KEY);
  document.getElementById("adminShell").classList.remove("is-active");
  document.getElementById("loginScreen").style.display = "flex";
}

async function tryResumeSession() {
  if (!state.token) return;
  try {
    const me = await apiFetch("/admin/me");
    state.username = me.username;
    state.role = me.role;
    enterAdminShell();
  } catch (_) {
    logout();
  }
}

function enterAdminShell() {
  document.getElementById("loginScreen").style.display = "none";
  document.getElementById("adminShell").classList.add("is-active");
  document.getElementById("adminUsernameLabel").textContent =
    state.username || "Admin";
  loadDashboard();
}

// Navigation between views
function initNavigation() {
  document.querySelectorAll(".admin-nav-item").forEach((btn) => {
    btn.addEventListener("click", () => {
      document
        .querySelectorAll(".admin-nav-item")
        .forEach((b) => b.classList.remove("is-active"));
      document
        .querySelectorAll(".admin-view")
        .forEach((v) => v.classList.remove("is-active"));
      btn.classList.add("is-active");
      document
        .getElementById(`view-${btn.dataset.view}`)
        .classList.add("is-active");

      if (btn.dataset.view === "dashboard") loadDashboard();
      if (btn.dataset.view === "inventory") loadInventory();
      if (btn.dataset.view === "orders") loadOrders();
      if (btn.dataset.view === "pos") loadPosProducts();
    });
  });

  document.getElementById("logoutBtn").addEventListener("click", logout);
}

// Dashboard
async function loadDashboard() {
  try {
    const fromDate = document.getElementById("statsFrom").value;
    const toDate = document.getElementById("statsTo").value;

    const [stats, ordersData, inventorySnapshot] = await Promise.all([
      apiFetch(`/orders/stats?${buildQueryString({ fromDate, toDate })}`),
      apiFetch(
        `/orders?${buildQueryString({ fromDate, toDate, page: 1, pageSize: 100 })}`,
      ),
      apiFetch(`/inventory?${buildQueryString({ page: 1, pageSize: 1 })}`),
    ]);

    document.getElementById("statTotalRevenue").textContent = formatCurrency(
      stats.totalRevenue,
    );
    document.getElementById("statTotalOrders").textContent =
      `${stats.totalOrders} orders`;
    document.getElementById("statOnlineRevenue").textContent = formatCurrency(
      stats.onlineRevenue,
    );
    document.getElementById("statOnlineOrders").textContent =
      `${stats.onlineOrders} orders`;
    document.getElementById("statInStoreRevenue").textContent = formatCurrency(
      stats.inStoreRevenue,
    );
    document.getElementById("statInStoreOrders").textContent =
      `${stats.inStoreOrders} orders`;
    document.getElementById("statProductCount").textContent =
      inventorySnapshot.totalCount ?? 0;

    const lowStockData = await apiFetch(
      `/inventory?${buildQueryString({ page: 1, pageSize: 100 })}`,
    );
    const lowStockCount = (lowStockData.items || []).filter(
      (p) => p.stockQuantity > 0 && p.stockQuantity <= 3,
    ).length;
    document.getElementById("statLowStock").textContent =
      `${lowStockCount} low on stock`;

    const orders = ordersData.items || [];

    renderRevenueTrendChart(orders);
    renderChannelChart(stats);
    renderStatusChart(orders);

    const tbody = document.getElementById("recentOrdersBody");
    tbody.innerHTML =
      orders.slice(0, 8).map(orderRowHtml).join("") ||
      `<tr class="empty-row"><td colspan="6">No orders yet.</td></tr>`;
  } catch (err) {
    showToast(err.message, "error");
  }
}

const CHART_COLORS = {
  accent: "#3b82f6",
  success: "#22c55e",
  warning: "#f59e0b",
  danger: "#ef4444",
  muted: "#8a8f98",
};

function groupOrdersByDay(orders) {
  // orders arrive newest-first from the API, so reverse to get chronological order
  const chronological = orders.slice().reverse();
  const map = {};
  const order = [];

  chronological.forEach((o) => {
    const day = new Date(o.createdAt).toLocaleDateString("en-KE", {
      day: "2-digit",
      month: "short",
    });
    if (!map[day]) {
      map[day] = { online: 0, inStore: 0 };
      order.push(day);
    }
    if (o.channel === "InStore") map[day].inStore += o.totalAmount;
    else map[day].online += o.totalAmount;
  });

  return order.map((day) => ({ day, ...map[day] }));
}

function chartAxisOptions() {
  return {
    x: { ticks: { color: CHART_COLORS.muted }, grid: { display: false } },
    y: {
      ticks: { color: CHART_COLORS.muted, callback: (v) => formatCurrency(v) },
      grid: { color: "rgba(255,255,255,0.06)" },
    },
  };
}

function renderRevenueTrendChart(orders) {
  const grouped = groupOrdersByDay(orders);
  const ctx = document.getElementById("revenueTrendChart");
  if (state.charts.revenue) state.charts.revenue.destroy();

  state.charts.revenue = new Chart(ctx, {
    type: "line",
    data: {
      labels: grouped.map((g) => g.day),
      datasets: [
        {
          label: "Online",
          data: grouped.map((g) => g.online),
          borderColor: CHART_COLORS.accent,
          backgroundColor: "rgba(59,130,246,0.15)",
          tension: 0.35,
          fill: true,
          pointRadius: 3,
        },
        {
          label: "In-Store",
          data: grouped.map((g) => g.inStore),
          borderColor: CHART_COLORS.success,
          backgroundColor: "rgba(34,197,94,0.15)",
          tension: 0.35,
          fill: true,
          pointRadius: 3,
        },
      ],
    },
    options: {
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: {
          position: "bottom",
          labels: { color: CHART_COLORS.muted, font: { size: 11 } },
        },
        tooltip: {
          callbacks: {
            label: (ctx) =>
              `${ctx.dataset.label}: ${formatCurrency(ctx.parsed.y)}`,
          },
        },
      },
      scales: chartAxisOptions(),
    },
  });
}

function renderChannelChart(stats) {
  const ctx = document.getElementById("channelChart");
  if (state.charts.channel) state.charts.channel.destroy();

  state.charts.channel = new Chart(ctx, {
    type: "doughnut",
    data: {
      labels: ["Online", "In-Store"],
      datasets: [
        {
          data: [stats.onlineRevenue, stats.inStoreRevenue],
          backgroundColor: [CHART_COLORS.accent, CHART_COLORS.success],
          borderWidth: 0,
        },
      ],
    },
    options: {
      cutout: "68%",
      plugins: {
        legend: {
          position: "bottom",
          labels: { color: CHART_COLORS.muted, font: { size: 11 } },
        },
        tooltip: {
          callbacks: {
            label: (ctx) => `${ctx.label}: ${formatCurrency(ctx.parsed)}`,
          },
        },
      },
    },
  });
}

function renderStatusChart(orders) {
  const counts = { Pending: 0, Confirmed: 0, Delivered: 0, Cancelled: 0 };
  orders.forEach((o) => {
    if (counts[o.status] !== undefined) counts[o.status]++;
  });

  const ctx = document.getElementById("statusChart");
  if (state.charts.status) state.charts.status.destroy();

  state.charts.status = new Chart(ctx, {
    type: "bar",
    data: {
      labels: Object.keys(counts),
      datasets: [
        {
          data: Object.values(counts),
          backgroundColor: [
            CHART_COLORS.warning,
            CHART_COLORS.accent,
            CHART_COLORS.success,
            CHART_COLORS.danger,
          ],
          borderRadius: 6,
          maxBarThickness: 40,
        },
      ],
    },
    options: {
      plugins: { legend: { display: false } },
      scales: {
        x: { ticks: { color: CHART_COLORS.muted }, grid: { display: false } },
        y: {
          ticks: { color: CHART_COLORS.muted, precision: 0 },
          grid: { color: "rgba(255,255,255,0.06)" },
        },
      },
    },
  });
}

function orderRowHtml(o) {
  const channelPill =
    o.channel === "InStore" ? "pill--instore" : "pill--online";
  const statusPill = `pill--${o.status.toLowerCase()}`;
  return `
    <tr>
      <td>${escapeHtml(o.orderNumber)}</td>
      <td>${escapeHtml(o.customerName)}</td>
      <td><span class="pill ${channelPill}">${o.channel === "InStore" ? "In-Store" : "Online"}</span></td>
      <td>${formatCurrency(o.totalAmount)}</td>
      <td><span class="pill ${statusPill}">${o.status}</span></td>
      <td>${formatDate(o.createdAt)}</td>
    </tr>
  `;
}

// Inventory (CRUD)
async function loadInventory() {
  const tbody = document.getElementById("inventoryBody");
  tbody.innerHTML = `<tr class="empty-row"><td colspan="8">Loading…</td></tr>`;

  try {
    const query = buildQueryString({
      page: state.inventory.page,
      pageSize: state.inventory.pageSize,
      search: state.inventory.search,
      brand: state.inventory.brand,
    });
    const data = await apiFetch(`/inventory?${query}`);

    if (!data.items?.length) {
      tbody.innerHTML = `<tr class="empty-row"><td colspan="8">No products found.</td></tr>`;
    } else {
      tbody.innerHTML = data.items.map(inventoryRowHtml).join("");
      wireInventoryRowActions(data.items);
    }

    renderInventoryPagination(data);
  } catch (err) {
    tbody.innerHTML = `<tr class="empty-row"><td colspan="8">${escapeHtml(err.message)}</td></tr>`;
  }
}

function inventoryRowHtml(p) {
  const conditionPill =
    p.condition === "Ex-UK"
      ? "pill--exuk"
      : `pill--${p.condition.toLowerCase()}`;
  const stockPill =
    p.stockQuantity <= 0
      ? '<span class="pill pill--out">Out of Stock</span>'
      : p.stockQuantity <= 3
        ? '<span class="pill pill--pending">Low Stock</span>'
        : '<span class="pill pill--delivered">In Stock</span>';

  return `
    <tr data-id="${p.id}">
      <td><img class="thumb" src="${p.images?.[0] || placeholderImage()}" alt="" /></td>
      <td>${escapeHtml(p.name)}<br><small style="color:var(--color-text-muted)">${escapeHtml(p.model)}</small></td>
      <td>${p.brand}</td>
      <td><span class="pill ${conditionPill}">${p.condition}</span></td>
      <td>${formatCurrency(p.price)}</td>
      <td>${p.stockQuantity} ${stockPill}</td>
      <td>${p.isActive ? '<span class="pill pill--delivered">Active</span>' : '<span class="pill pill--cancelled">Hidden</span>'}</td>
      <td>
        <div class="row-actions">
          <button class="icon-action inv-edit" title="Edit">✏️</button>
          <button class="icon-action inv-stock" title="Adjust stock">📦</button>
          <button class="icon-action icon-action--danger inv-delete" title="Delete">🗑️</button>
        </div>
      </td>
    </tr>
  `;
}

function wireInventoryRowActions(items) {
  document.querySelectorAll("#inventoryBody tr").forEach((row) => {
    const id = row.dataset.id;
    const product = items.find((p) => p.id === id);
    row
      .querySelector(".inv-edit")
      ?.addEventListener("click", () => openProductForm(product));
    row
      .querySelector(".inv-stock")
      ?.addEventListener("click", () => openStockAdjustModal(product));
    row
      .querySelector(".inv-delete")
      ?.addEventListener("click", () => deleteProduct(product));
  });
}

function renderInventoryPagination(data) {
  const el = document.getElementById("inventoryPagination");
  const totalPages = data.totalPages || 1;
  if (totalPages <= 1) {
    el.innerHTML = "";
    return;
  }

  let html = `<button ${state.inventory.page === 1 ? "disabled" : ""} data-page="${state.inventory.page - 1}">‹</button>`;
  for (let i = 1; i <= totalPages; i++) {
    html += `<button class="${i === state.inventory.page ? "is-active" : ""}" data-page="${i}">${i}</button>`;
  }
  html += `<button ${state.inventory.page === totalPages ? "disabled" : ""} data-page="${state.inventory.page + 1}">›</button>`;
  el.innerHTML = html;

  el.querySelectorAll("button[data-page]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.inventory.page = Number(btn.dataset.page);
      loadInventory();
    });
  });
}

async function deleteProduct(product) {
  if (!confirm(`Delete "${product.name}"? This cannot be undone.`)) return;
  try {
    await apiFetch(`/inventory/${product.id}`, { method: "DELETE" });
    showToast("Product deleted", "success");
    loadInventory();
  } catch (err) {
    showToast(err.message, "error");
  }
}

// ---- Product Form (Add/Edit) ----

function openProductForm(product = null) {
  state.editingProductId = product?.id || null;
  document.getElementById("productFormTitle").textContent = product
    ? "Edit Product"
    : "Add Product";
  showBadge("productFormError", "");

  document.getElementById("pfName").value = product?.name || "";
  document.getElementById("pfModel").value = product?.model || "";
  document.getElementById("pfBrand").value = product?.brand || "Apple";
  document.getElementById("pfCondition").value = product
    ? conditionToEnumValue(product.condition)
    : "New";
  document.getElementById("pfCategory").value = product?.category || "Phone";
  document.getElementById("pfStock").value = product?.stockQuantity ?? "";
  document.getElementById("pfPrice").value = product?.price ?? "";
  document.getElementById("pfCompareAt").value = product?.compareAtPrice ?? "";
  document.getElementById("pfRam").value = product?.specs?.ram || "";
  document.getElementById("pfStorage").value = product?.specs?.storage || "";
  document.getElementById("pfBattery").value = product?.specs?.battery || "";
  document.getElementById("pfCamera").value = product?.specs?.camera || "";
  document.getElementById("pfDisplay").value = product?.specs?.display || "";
  document.getElementById("pfChipset").value = product?.specs?.chipset || "";
  document.getElementById("pfOs").value = product?.specs?.os || "";
  document.getElementById("pfColor").value = product?.specs?.color || "";
  document.getElementById("pfDescription").value = product?.description || "";
  document.getElementById("pfFeatured").checked = !!product?.isFeatured;
  document.getElementById("pfActive").checked = product
    ? !!product.isActive
    : true;

  const imageList = document.getElementById("pfImageList");
  const images = product?.images?.length ? product.images : [""];
  imageList.innerHTML = images.map(imageUrlRowHtml).join("");
  //wireImageRemoveButtons();
  wireImageRemoveButtons();
  wireImageUploadInputs();

  document.getElementById("productFormOverlay").classList.add("is-open");
}

function conditionToEnumValue(displayCondition) {
  return displayCondition === "Ex-UK" ? "ExUk" : displayCondition;
}

function imageUrlRowHtml(url) {
  return `
    <div class="image-url-row">
      <input type="url" placeholder="https://... or upload a photo" value="${escapeHtml(url)}" />
      <label class="icon-action upload-image-btn" title="Upload from device">
        📁
        <input type="file" accept="image/*" hidden class="image-file-input" />
      </label>
      <button type="button" class="icon-action icon-action--danger img-remove">✕</button>
    </div>
  `;
}

async function uploadImageFile(file) {
  const formData = new FormData();
  formData.append("file", file);

  // Note: don't use apiFetch() here — it always sets Content-Type: application/json.
  // The browser needs to set its own multipart boundary for FormData.
  const response = await fetch(`${API_BASE_URL}/inventory/images`, {
    method: "POST",
    headers: state.token ? { Authorization: `Bearer ${state.token}` } : {},
    body: formData,
  });

  let body = null;
  try {
    body = await response.json();
  } catch (_) {
    /* no body */
  }

  if (!response.ok) {
    throw new Error(body?.message || `Upload failed (${response.status})`);
  }

  return body.url;
}

function wireImageUploadInputs() {
  document.querySelectorAll(".image-file-input").forEach((input) => {
    if (input.dataset.wired) return;
    input.dataset.wired = "true";

    input.addEventListener("change", async (e) => {
      const file = e.target.files[0];
      if (!file) return;

      const row = input.closest(".image-url-row");
      const urlInput = row.querySelector('input[type="url"]');
      const label = input.closest(".upload-image-btn");

      label.classList.add("is-uploading");
      try {
        const imageUrl = await uploadImageFile(file);
        urlInput.value = imageUrl;
        showToast("Image uploaded", "success");
      } catch (err) {
        showToast(err.message, "error");
      } finally {
        label.classList.remove("is-uploading");
        input.value = ""; // allow re-selecting the same file later
      }
    });
  });
}

function wireImageRemoveButtons() {
  document.querySelectorAll(".img-remove").forEach((btn) => {
    btn.addEventListener("click", () => btn.parentElement.remove());
  });
}

function closeProductForm() {
  document.getElementById("productFormOverlay").classList.remove("is-open");
  document.getElementById("productForm").reset();
  state.editingProductId = null;
}

async function handleProductFormSubmit(e) {
  e.preventDefault();
  showBadge("productFormError", "");

  const images = Array.from(document.querySelectorAll("#pfImageList input"))
    .map((i) => i.value.trim())
    .filter(Boolean);

  const payload = {
    name: document.getElementById("pfName").value.trim(),
    model: document.getElementById("pfModel").value.trim(),
    brand: document.getElementById("pfBrand").value,
    condition: document.getElementById("pfCondition").value,
    category: document.getElementById("pfCategory").value,
    price: Number(document.getElementById("pfPrice").value),
    compareAtPrice: document.getElementById("pfCompareAt").value
      ? Number(document.getElementById("pfCompareAt").value)
      : null,
    //stockQuantity: Number(document.getElementById("pfStock").value),
    stockQuantity: Number(document.getElementById('pfStock').value) || 0,
    images,
    specs: {
      ram: document.getElementById("pfRam").value.trim() || null,
      storage: document.getElementById("pfStorage").value.trim() || null,
      battery: document.getElementById("pfBattery").value.trim() || null,
      camera: document.getElementById("pfCamera").value.trim() || null,
      display: document.getElementById("pfDisplay").value.trim() || null,
      chipset: document.getElementById("pfChipset").value.trim() || null,
      os: document.getElementById("pfOs").value.trim() || null,
      color: document.getElementById("pfColor").value.trim() || null,
    },
    description: document.getElementById("pfDescription").value.trim() || null,
    isFeatured: document.getElementById("pfFeatured").checked,
    isActive: document.getElementById("pfActive").checked,
  };

  const btn = document.getElementById("saveProductBtn");
  btn.disabled = true;
  btn.textContent = "Saving…";

  try {
    if (state.editingProductId) {
      await apiFetch(`/inventory/${state.editingProductId}`, {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      showToast("Product updated", "success");
    } else {
      await apiFetch("/inventory", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      showToast("Product created", "success");
    }
    closeProductForm();
    loadInventory();
  } catch (err) {
    showBadge("productFormError", err.message, "error");
  } finally {
    btn.disabled = false;
    btn.textContent = "Save Product";
  }
}

// Stock Adjustment
function openStockAdjustModal(product) {
  state.stockAdjustProductId = product.id;
  document.getElementById("stockAdjustProductName").textContent =
    `${product.name} — currently ${product.stockQuantity} in stock`;
  document.getElementById("stockDelta").value = "";
  document.getElementById("stockReason").value = "";
  document.getElementById("stockAdjustOverlay").classList.add("is-open");
}

async function handleStockAdjustSubmit(e) {
  e.preventDefault();
  const delta = Number(document.getElementById("stockDelta").value);
  const reason = document.getElementById("stockReason").value.trim();

  if (!delta) {
    showToast("Enter a non-zero adjustment amount.", "error");
    return;
  }

  try {
    await apiFetch(`/inventory/${state.stockAdjustProductId}/stock`, {
      method: "PATCH",
      body: JSON.stringify({ delta, reason }),
    });
    showToast("Stock updated", "success");
    document.getElementById("stockAdjustOverlay").classList.remove("is-open");
    loadInventory();
  } catch (err) {
    showToast(err.message, "error");
  }
}

// Orders
async function loadOrders() {
  const tbody = document.getElementById("ordersBody");
  tbody.innerHTML = `<tr class="empty-row"><td colspan="7">Loading…</td></tr>`;

  try {
    const query = buildQueryString({
      page: state.orders.page,
      pageSize: state.orders.pageSize,
      search: state.orders.search,
      status: state.orders.status,
      channel: state.orders.channel,
    });
    const data = await apiFetch(`/orders?${query}`);

    if (!data.items?.length) {
      tbody.innerHTML = `<tr class="empty-row"><td colspan="7">No orders found.</td></tr>`;
    } else {
      tbody.innerHTML = data.items.map(fullOrderRowHtml).join("");
      wireOrderRowActions(data.items);
    }
    renderOrdersPagination(data);
  } catch (err) {
    tbody.innerHTML = `<tr class="empty-row"><td colspan="7">${escapeHtml(err.message)}</td></tr>`;
  }
}

function fullOrderRowHtml(o) {
  const channelPill =
    o.channel === "InStore" ? "pill--instore" : "pill--online";
  const itemsSummary = o.items
    .map((i) => `${i.productName} x${i.quantity}`)
    .join(", ");

  return `
    <tr data-id="${o.id}">
      <td>${escapeHtml(o.orderNumber)}</td>
      <td>${escapeHtml(o.customerName)}<br><small style="color:var(--color-text-muted)">${escapeHtml(o.phoneNumber)}</small></td>
      <td style="max-width:220px;">${escapeHtml(itemsSummary)}</td>
      <td>${formatCurrency(o.totalAmount)}</td>
      <td><span class="pill ${channelPill}">${o.channel === "InStore" ? "In-Store" : "Online"}</span></td>
      <td>
        <select class="status-select order-status-select" ${o.channel === "InStore" ? 'disabled title="In-store sales are settled immediately"' : ""}>
          ${["Pending", "Confirmed", "Delivered", "Cancelled"].map((s) => `<option value="${s}" ${s === o.status ? "selected" : ""}>${s}</option>`).join("")}
        </select>
      </td>
      <td>${formatDate(o.createdAt)}</td>
    </tr>
  `;
}

function wireOrderRowActions(items) {
  document.querySelectorAll("#ordersBody tr").forEach((row) => {
    const id = row.dataset.id;
    const select = row.querySelector(".order-status-select");
    select?.addEventListener("change", async () => {
      try {
        await apiFetch(`/orders/${id}/status`, {
          method: "PATCH",
          body: JSON.stringify({ status: select.value }),
        });
        showToast("Order status updated", "success");
        loadOrders();
      } catch (err) {
        showToast(err.message, "error");
        loadOrders();
      }
    });
  });
}

function renderOrdersPagination(data) {
  const el = document.getElementById("ordersPagination");
  const totalPages = data.totalPages || 1;
  if (totalPages <= 1) {
    el.innerHTML = "";
    return;
  }

  let html = `<button ${state.orders.page === 1 ? "disabled" : ""} data-page="${state.orders.page - 1}">‹</button>`;
  for (let i = 1; i <= totalPages; i++) {
    html += `<button class="${i === state.orders.page ? "is-active" : ""}" data-page="${i}">${i}</button>`;
  }
  html += `<button ${state.orders.page === totalPages ? "disabled" : ""} data-page="${state.orders.page + 1}">›</button>`;
  el.innerHTML = html;

  el.querySelectorAll("button[data-page]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.orders.page = Number(btn.dataset.page);
      loadOrders();
    });
  });
}

// Point of Sale (walk-in customers)
async function loadPosProducts(search = "") {
  const grid = document.getElementById("posProductGrid");
  grid.innerHTML =
    '<p style="color:var(--color-text-muted);">Loading products…</p>';

  try {
    const query = buildQueryString({ page: 1, pageSize: 60, search });
    const data = await apiFetch(`/inventory?${query}`);
    state.posProducts = data.items || [];
    renderPosProductGrid();
  } catch (err) {
    grid.innerHTML = `<p class="form-error">${escapeHtml(err.message)}</p>`;
  }
}

function renderPosProductGrid() {
  const grid = document.getElementById("posProductGrid");
  if (!state.posProducts.length) {
    grid.innerHTML =
      '<p style="color:var(--color-text-muted);">No products found.</p>';
    return;
  }

  grid.innerHTML = state.posProducts
    .map((p) => {
      const disabled = p.stockQuantity <= 0 || !p.isActive;
      return `
      <div class="pos-product-card ${disabled ? "pos-product-card--disabled" : ""}" data-id="${p.id}">
        <img src="${p.images?.[0] || placeholderImage()}" alt="" />
        <div class="pos-product-card__name">${escapeHtml(p.name)}</div>
        <div class="pos-product-card__price">${formatCurrency(p.price)}</div>
        <div class="pos-product-card__stock">${disabled ? "Unavailable" : p.stockQuantity + " in stock"}</div>
      </div>
    `;
    })
    .join("");

  grid
    .querySelectorAll(".pos-product-card:not(.pos-product-card--disabled)")
    .forEach((card) => {
      card.addEventListener("click", () => {
        const product = state.posProducts.find((p) => p.id === card.dataset.id);
        addToPosCart(product);
      });
    });
}

function addToPosCart(product) {
  const existing = state.posCart.find((i) => i.productId === product.id);
  const currentQty = existing ? existing.quantity : 0;

  if (currentQty + 1 > product.stockQuantity) {
    showBadge(
      "posError",
      `Only ${product.stockQuantity} unit(s) of "${product.name}" in stock.`,
      "error",
    );
    return;
  }
  showBadge("posError", "");

  if (existing) {
    existing.quantity += 1;
  } else {
    state.posCart.push({
      productId: product.id,
      name: product.name,
      price: product.price,
      stockQuantity: product.stockQuantity,
      quantity: 1,
    });
  }
  renderPosCart();
}

function updatePosCartQuantity(productId, quantity) {
  const item = state.posCart.find((i) => i.productId === productId);
  if (!item) return;

  if (quantity > item.stockQuantity) {
    showBadge(
      "posError",
      `Only ${item.stockQuantity} unit(s) available.`,
      "error",
    );
    quantity = item.stockQuantity;
  } else {
    showBadge("posError", "");
  }

  if (quantity <= 0) {
    state.posCart = state.posCart.filter((i) => i.productId !== productId);
  } else {
    item.quantity = quantity;
  }
  renderPosCart();
}

function renderPosCart() {
  const list = document.getElementById("posCartList");
  const total = state.posCart.reduce((sum, i) => sum + i.price * i.quantity, 0);
  document.getElementById("posTotal").textContent = formatCurrency(total);

  if (!state.posCart.length) {
    list.innerHTML =
      '<p style="color:var(--color-text-muted); text-align:center; padding:20px;">No items added yet.</p>';
    return;
  }

  list.innerHTML = state.posCart
    .map(
      (item) => `
    <div class="pos-cart-item" data-id="${item.productId}">
      <div>
        <div class="pos-cart-item__name">${escapeHtml(item.name)}</div>
        <div class="pos-cart-item__meta">${formatCurrency(item.price)} each</div>
      </div>
      <div class="pos-cart-item__controls">
        <button type="button" class="pos-qty-dec">−</button>
        <span>${item.quantity}</span>
        <button type="button" class="pos-qty-inc">+</button>
      </div>
    </div>
  `,
    )
    .join("");

  list.querySelectorAll(".pos-cart-item").forEach((row) => {
    const id = row.dataset.id;
    row.querySelector(".pos-qty-inc").addEventListener("click", () => {
      const item = state.posCart.find((i) => i.productId === id);
      updatePosCartQuantity(id, item.quantity + 1);
    });
    row.querySelector(".pos-qty-dec").addEventListener("click", () => {
      const item = state.posCart.find((i) => i.productId === id);
      updatePosCartQuantity(id, item.quantity - 1);
    });
  });
}

async function completePosSale() {
  showBadge("posError", "");

  if (!state.posCart.length) {
    showBadge("posError", "Add at least one item to the sale.", "error");
    return;
  }

  const payload = {
    customerName:
      document.getElementById("posCustomerName").value.trim() ||
      "Walk-in customer",
    phoneNumber:
      document.getElementById("posCustomerPhone").value.trim() || "0000000000",
    paymentMethod: document.getElementById("posPaymentMethod").value,
    items: state.posCart.map((i) => ({
      productId: i.productId,
      quantity: i.quantity,
    })),
  };

  const btn = document.getElementById("posCheckoutBtn");
  btn.disabled = true;
  btn.textContent = "Processing…";

  try {
    const order = await apiFetch("/orders/in-store", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    showToast(`Sale completed — ${order.orderNumber}`, "success");

    state.posCart = [];
    renderPosCart();
    document.getElementById("posCustomerName").value = "";
    document.getElementById("posCustomerPhone").value = "";

    // Inventory just changed — refresh the visible product stock counts immediately.
    loadPosProducts(document.getElementById("posSearch").value.trim());
  } catch (err) {
    showBadge("posError", err.message, "error");
  } finally {
    btn.disabled = false;
    btn.textContent = "Complete Sale";
  }
}

// Event wiring — modals & filters
function initModals() {
  document
    .getElementById("openAddProductBtn")
    .addEventListener("click", () => openProductForm());
  document
    .getElementById("closeProductForm")
    .addEventListener("click", closeProductForm);
  document
    .getElementById("cancelProductForm")
    .addEventListener("click", closeProductForm);
  document
    .getElementById("productForm")
    .addEventListener("submit", handleProductFormSubmit);
  document.getElementById("pfAddImageRow").addEventListener("click", () => {
    document
      .getElementById("pfImageList")
      .insertAdjacentHTML("beforeend", imageUrlRowHtml(""));
    wireImageRemoveButtons();
    wireImageUploadInputs();
  });

  document
    .getElementById("closeStockAdjust")
    .addEventListener("click", () =>
      document.getElementById("stockAdjustOverlay").classList.remove("is-open"),
    );
  document
    .getElementById("cancelStockAdjust")
    .addEventListener("click", () =>
      document.getElementById("stockAdjustOverlay").classList.remove("is-open"),
    );
  document
    .getElementById("stockAdjustForm")
    .addEventListener("submit", handleStockAdjustSubmit);

  document
    .getElementById("closeOrderDetails")
    .addEventListener("click", () =>
      document
        .getElementById("orderDetailsOverlay")
        .classList.remove("is-open"),
    );
}

function debounce(fn, delay) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
}

function initInventoryFilters() {
  const debouncedSearch = debounce((value) => {
    state.inventory.search = value;
    state.inventory.page = 1;
    loadInventory();
  }, 350);
  document
    .getElementById("invSearch")
    .addEventListener("input", (e) => debouncedSearch(e.target.value));
  document.getElementById("invBrandFilter").addEventListener("change", (e) => {
    state.inventory.brand = e.target.value;
    state.inventory.page = 1;
    loadInventory();
  });
}

function initOrderFilters() {
  const debouncedSearch = debounce((value) => {
    state.orders.search = value;
    state.orders.page = 1;
    loadOrders();
  }, 350);
  document
    .getElementById("orderSearch")
    .addEventListener("input", (e) => debouncedSearch(e.target.value));
  document
    .getElementById("orderStatusFilter")
    .addEventListener("change", (e) => {
      state.orders.status = e.target.value;
      state.orders.page = 1;
      loadOrders();
    });
  document
    .getElementById("orderChannelFilter")
    .addEventListener("change", (e) => {
      state.orders.channel = e.target.value;
      state.orders.page = 1;
      loadOrders();
    });
}

function initPos() {
  const debouncedSearch = debounce((value) => loadPosProducts(value), 300);
  document
    .getElementById("posSearch")
    .addEventListener("input", (e) => debouncedSearch(e.target.value));
  document
    .getElementById("posCheckoutBtn")
    .addEventListener("click", completePosSale);
}

function initDashboard() {
  document
    .getElementById("statsRefresh")
    .addEventListener("click", loadDashboard);
}

function initPasswordToggles() {
  document.querySelectorAll(".password-toggle").forEach((btn) => {
    btn.addEventListener("click", () => {
      const input = document.getElementById(btn.dataset.target);
      if (!input) return;

      const isHidden = input.type === "password";
      input.type = isHidden ? "text" : "password";
      btn.textContent = isHidden ? "🙈" : "👁️";
      btn.setAttribute(
        "aria-label",
        isHidden ? "Hide password" : "Show password",
      );
      btn.setAttribute("aria-pressed", String(isHidden));
    });
  });
}

// Bootstrap
document.addEventListener("DOMContentLoaded", () => {
  document.getElementById("loginForm").addEventListener("submit", handleLogin);

  initNavigation();
  initModals();
  initInventoryFilters();
  initOrderFilters();
  initPos();
  initDashboard();
  initPasswordToggles();

  tryResumeSession();
});
