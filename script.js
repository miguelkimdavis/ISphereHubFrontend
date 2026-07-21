"use strict";

// Configuration
const API_BASE_URL =
  window.ISPHERE_API_BASE ||
  (window.location.hostname.includes("localhost")
    ? "http://localhost:5080/api"
    : "https://ispherehub-api.onrender.com/api");
const WHATSAPP_NUMBER = "254768151506";
const CART_STORAGE_KEY = "isphere_cart_v1";
const ADMIN_TOKEN_STORAGE_KEY = "isphere_admin_token"; // must match admin.js's TOKEN_STORAGE_KEY

// App State
const state = {
  page: 1,
  pageSize: 12,
  totalPages: 1,
  filters: {
    brand: "",
    condition: "",
    minPrice: "",
    maxPrice: "",
    sort: "latest",
    search: "",
  },
  products: [],
  cart: loadCart(),
  lastOrder: null,
};

// Utilities

function formatCurrency(amount) {
  const value = Number(amount) || 0;
  return "KES " + value.toLocaleString("en-KE", { maximumFractionDigits: 0 });
}

function debounce(fn, delay) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
}

function showToast(message, type = "") {
  const toast = document.getElementById("toast");
  if (!toast) return;
  toast.textContent = message;
  toast.className = "toast is-visible" + (type ? " toast--" + type : "");
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => {
    toast.classList.remove("is-visible");
  }, 3200);
}

async function apiFetch(path, options = {}) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });

  let body = null;
  try {
    body = await response.json();
  } catch (_) {
    /* no body */
  }

  if (!response.ok) {
    const message =
      body?.message || `Request failed with status ${response.status}`;
    throw new Error(message);
  }

  return body;
}

function buildQueryString(params) {
  const usp = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== "" && value !== null && value !== undefined)
      usp.append(key, value);
  });
  return usp.toString();
}

// Cart (persisted to localStorage)

function loadCart() {
  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (_) {
    return [];
  }
}

function saveCart() {
  localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(state.cart));
  renderCart();
}

function addToCart(product, quantity = 1) {
  if (product.stockQuantity <= 0) {
    showToast("This item is currently out of stock.", "error");
    return;
  }

  const existing = state.cart.find((item) => item.productId === product.id);
  const currentQty = existing ? existing.quantity : 0;

  if (currentQty + quantity > product.stockQuantity) {
    showToast(
      `Only ${product.stockQuantity} unit(s) of ${product.name} available.`,
      "error",
    );
    return;
  }

  if (existing) {
    existing.quantity += quantity;
  } else {
    state.cart.push({
      productId: product.id,
      name: product.name,
      price: product.price,
      image: product.images?.[0] || "",
      stockQuantity: product.stockQuantity,
      quantity,
    });
  }

  saveCart();
  showToast(`${product.name} added to cart`, "success");
}

function updateCartQuantity(productId, quantity) {
  const item = state.cart.find((i) => i.productId === productId);
  if (!item) return;

  if (quantity > item.stockQuantity) {
    showToast(`Only ${item.stockQuantity} unit(s) available.`, "error");
    quantity = item.stockQuantity;
  }

  if (quantity <= 0) {
    state.cart = state.cart.filter((i) => i.productId !== productId);
  } else {
    item.quantity = quantity;
  }
  saveCart();
}

function removeFromCart(productId) {
  state.cart = state.cart.filter((i) => i.productId !== productId);
  saveCart();
}

function cartTotal() {
  return state.cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
}

function cartCount() {
  return state.cart.reduce((sum, item) => sum + item.quantity, 0);
}

function renderCart() {
  const countEl = document.getElementById("cartCount");
  const itemsEl = document.getElementById("cartItems");
  const totalEl = document.getElementById("cartTotal");
  const checkoutBtn = document.getElementById("checkoutBtn");

  countEl.textContent = cartCount();
  totalEl.textContent = formatCurrency(cartTotal());
  checkoutBtn.disabled = state.cart.length === 0;

  if (state.cart.length === 0) {
    itemsEl.innerHTML =
      '<div class="cart-empty">Your cart is empty.<br>Start shopping to add items.</div>';
    return;
  }

  itemsEl.innerHTML = state.cart
    .map(
      (item) => `
    <div class="cart-item" data-id="${item.productId}">
      <img src="${item.image || placeholderImage()}" alt="${escapeHtml(item.name)}" />
      <div class="cart-item__info">
        <div class="cart-item__name">${escapeHtml(item.name)}</div>
        <div class="cart-item__price">${formatCurrency(item.price)}</div>
        <div class="cart-item__controls">
          <div class="qty-control">
            <button type="button" class="cart-qty-dec">−</button>
            <input type="text" value="${item.quantity}" readonly />
            <button type="button" class="cart-qty-inc">+</button>
          </div>
          <button type="button" class="cart-item__remove">Remove</button>
        </div>
      </div>
    </div>
  `,
    )
    .join("");

  itemsEl.querySelectorAll(".cart-item").forEach((row) => {
    const id = row.dataset.id;
    row.querySelector(".cart-qty-inc").addEventListener("click", () => {
      const item = state.cart.find((i) => i.productId === id);
      updateCartQuantity(id, item.quantity + 1);
    });
    row.querySelector(".cart-qty-dec").addEventListener("click", () => {
      const item = state.cart.find((i) => i.productId === id);
      updateCartQuantity(id, item.quantity - 1);
    });
    row
      .querySelector(".cart-item__remove")
      .addEventListener("click", () => removeFromCart(id));
  });
}

function placeholderImage() {
  return (
    "data:image/svg+xml;utf8," +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="100%" height="100%" fill="#e6e8ec"/><text x="50%" y="50%" font-size="14" text-anchor="middle" fill="#8a8f98">No Image</text></svg>',
    )
  );
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str ?? "";
  return div.innerHTML;
}

// Product Catalog

async function loadProducts() {
  const grid = document.getElementById("productGrid");
  grid.innerHTML = Array.from({ length: 8 })
    .map(() => '<div class="skeleton-card"></div>')
    .join("");

  const query = buildQueryString({
    brand: state.filters.brand,
    condition: state.filters.condition,
    minPrice: state.filters.minPrice,
    maxPrice: state.filters.maxPrice,
    sort: state.filters.sort,
    search: state.filters.search,
    category: "Phone",
    page: state.page,
    pageSize: state.pageSize,
  });

  try {
    const data = await apiFetch(`/products?${query}`);
    state.products = data.items || [];
    state.totalPages = data.totalPages || 1;
    renderProductGrid(state.products, grid);
    renderPagination(data);
    document.getElementById("resultCount").textContent =
      `${data.totalCount || 0} phone${(data.totalCount || 0) === 1 ? "" : "s"} found`;
  } catch (err) {
    grid.innerHTML = `<div class="empty-state"><h3>Couldn't load products</h3><p>${escapeHtml(err.message)}</p></div>`;
    document.getElementById("resultCount").textContent =
      "Error loading products";
  }
}

async function loadAccessories() {
  const grid = document.getElementById("accessoryGrid");
  const query = buildQueryString({
    category: "Accessory",
    pageSize: 8,
    sort: "latest",
  });
  try {
    const data = await apiFetch(`/products?${query}`);
    renderProductGrid(data.items || [], grid, true);
  } catch (_) {
    grid.innerHTML = "";
  }
}

function renderProductGrid(products, container, compact = false) {
  if (!products.length) {
    container.innerHTML =
      '<div class="empty-state"><h3>No products found</h3><p>Try adjusting your filters or search term.</p></div>';
    return;
  }

  container.innerHTML = products.map((p) => productCardHtml(p)).join("");

  container.querySelectorAll(".product-card").forEach((card) => {
    const id = card.dataset.id;
    card.addEventListener("click", (e) => {
      if (e.target.closest(".product-card__add")) return;
      openProductModal(id);
    });
  });

  container.querySelectorAll(".product-card__add").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const id = btn.dataset.id;
      const product = products.find((p) => p.id === id);
      if (product) addToCart(product, 1);
    });
  });
}

function productCardHtml(p) {
  const outOfStock = p.stockQuantity <= 0;
  const specsLine = [p.specs?.storage, p.specs?.ram]
    .filter(Boolean)
    .join(" • ");

  return `
    <div class="product-card" data-id="${p.id}">
      <div class="product-card__image">
        <img src="${p.images?.[0] || placeholderImage()}" alt="${escapeHtml(p.name)}" loading="lazy" />
        <span class="product-card__badge ${outOfStock ? "product-card__badge--out" : ""}">${outOfStock ? "Out of Stock" : p.condition}</span>
      </div>
      <div class="product-card__body">
        <span class="product-card__brand">${p.brand}</span>
        <span class="product-card__name">${escapeHtml(p.name)}</span>
        ${specsLine ? `<span class="product-card__specs">${escapeHtml(specsLine)}</span>` : ""}
        <div class="product-card__price-row">
          <span class="product-card__price">${formatCurrency(p.price)}</span>
          ${p.compareAtPrice ? `<span class="product-card__compare">${formatCurrency(p.compareAtPrice)}</span>` : ""}
        </div>
      </div>
      <button class="product-card__add" data-id="${p.id}" ${outOfStock ? "disabled" : ""}>
        ${outOfStock ? "Unavailable" : "+ Add to Cart"}
      </button>
    </div>
  `;
}

function renderPagination(data) {
  const el = document.getElementById("pagination");
  const totalPages = data.totalPages || 1;
  if (totalPages <= 1) {
    el.innerHTML = "";
    return;
  }

  let html = `<button ${state.page === 1 ? "disabled" : ""} data-page="${state.page - 1}">‹</button>`;
  for (let i = 1; i <= totalPages; i++) {
    if (i === 1 || i === totalPages || Math.abs(i - state.page) <= 1) {
      html += `<button class="${i === state.page ? "is-active" : ""}" data-page="${i}">${i}</button>`;
    } else if (Math.abs(i - state.page) === 2) {
      html += `<span style="align-self:center;color:var(--color-text-muted)">…</span>`;
    }
  }
  html += `<button ${state.page === totalPages ? "disabled" : ""} data-page="${state.page + 1}">›</button>`;
  el.innerHTML = html;

  el.querySelectorAll("button[data-page]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.page = Number(btn.dataset.page);
      loadProducts();
      document.getElementById("shop").scrollIntoView({ behavior: "smooth" });
    });
  });
}

// Product Details Modal

async function openProductModal(id) {
  const overlay = document.getElementById("productModalOverlay");
  const content = document.getElementById("productModalContent");
  content.innerHTML =
    '<div class="skeleton-card" style="aspect-ratio:16/9;"></div>';
  overlay.classList.add("is-open");

  try {
    const p = await apiFetch(`/products/${id}`);
    const outOfStock = p.stockQuantity <= 0;
    const specs = p.specs || {};
    const specRows = [
      ["RAM", specs.ram],
      ["Storage", specs.storage],
      ["Battery", specs.battery],
      ["Camera", specs.camera],
      ["Display", specs.display],
      ["Chipset", specs.chipset],
      ["OS", specs.os],
      ["Color", specs.color],
    ].filter(([, v]) => v);

    content.innerHTML = `
      <div class="pm-layout">
        <div class="pm-gallery">
          <img src="${p.images?.[0] || placeholderImage()}" alt="${escapeHtml(p.name)}" id="pmMainImage" />
        </div>
        <div>
          <span class="product-card__brand">${p.brand} • ${p.condition}</span>
          <h2 class="pm-title">${escapeHtml(p.name)}</h2>
          <div><span class="pm-price">${formatCurrency(p.price)}</span>${p.compareAtPrice ? `<span class="pm-compare">${formatCurrency(p.compareAtPrice)}</span>` : ""}</div>
          <div class="pm-stock ${outOfStock ? "pm-stock--out" : "pm-stock--in"}">${outOfStock ? "Out of stock" : `In stock — ${p.stockQuantity} available`}</div>
          ${p.description ? `<p class="pm-desc">${escapeHtml(p.description)}</p>` : ""}

          <div class="pm-specs">
            ${specRows.map(([label, val]) => `<div class="pm-spec"><span>${label}</span><span>${escapeHtml(val)}</span></div>`).join("")}
          </div>

          <div class="pm-qty">
            <div class="qty-control">
              <button type="button" id="pmQtyDec">−</button>
              <input type="text" id="pmQtyInput" value="1" readonly />
              <button type="button" id="pmQtyInc">+</button>
            </div>
          </div>

          <button class="btn btn--accent btn--block" id="pmAddToCart" ${outOfStock ? "disabled" : ""}>
            ${outOfStock ? "Unavailable" : "Add to Cart"}
          </button>
        </div>
      </div>
    `;

    let qty = 1;
    const qtyInput = content.querySelector("#pmQtyInput");
    content.querySelector("#pmQtyInc").addEventListener("click", () => {
      if (qty < p.stockQuantity) {
        qty++;
        qtyInput.value = qty;
      }
    });
    content.querySelector("#pmQtyDec").addEventListener("click", () => {
      if (qty > 1) {
        qty--;
        qtyInput.value = qty;
      }
    });
    const addBtn = content.querySelector("#pmAddToCart");
    if (addBtn) {
      addBtn.addEventListener("click", () => {
        addToCart(p, qty);
        closeProductModal();
      });
    }
  } catch (err) {
    content.innerHTML = `<p class="form-error">${escapeHtml(err.message)}</p>`;
  }
}

function closeProductModal() {
  document.getElementById("productModalOverlay").classList.remove("is-open");
}

// Checkout & WhatsApp handoff

function renderCheckoutSummary() {
  const el = document.getElementById("checkoutSummary");
  el.innerHTML =
    state.cart
      .map(
        (item) => `
    <div class="checkout-summary__row"><span>${escapeHtml(item.name)} x${item.quantity}</span><span>${formatCurrency(item.price * item.quantity)}</span></div>
  `,
      )
      .join("") +
    `<div class="checkout-summary__total"><span>Total</span><span>${formatCurrency(cartTotal())}</span></div>`;
}

async function submitOrder(e) {
  e.preventDefault();
  const errorEl = document.getElementById("checkoutError");
  errorEl.textContent = "";

  const payload = {
    customerName: document.getElementById("custName").value.trim(),
    phoneNumber: document.getElementById("custPhone").value.trim(),
    location: document.getElementById("custLocation").value.trim(),
    address: document.getElementById("custAddress").value.trim(),
    notes: document.getElementById("custNotes").value.trim(),
    items: state.cart.map((item) => ({
      productId: item.productId,
      quantity: item.quantity,
    })),
  };

  if (state.cart.length === 0) {
    errorEl.textContent = "Your cart is empty.";
    return;
  }

  const btn = document.getElementById("placeOrderBtn");
  btn.disabled = true;
  btn.textContent = "Placing order…";

  try {
    const order = await apiFetch("/orders", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    state.lastOrder = order;
    state.cart = [];
    saveCart();

    document.getElementById("checkoutOverlay").classList.remove("is-open");
    document.getElementById("checkoutForm").reset();

    redirectToWhatsApp(order);
  } catch (err) {
    errorEl.textContent = err.message;
  } finally {
    btn.disabled = false;
    btn.textContent = "Place Order";
  }
}

function redirectToWhatsApp(order) {
  const lines = order.items
    .map(
      (i) =>
        `- ${i.productName} x${i.quantity} (${formatCurrency(i.lineTotal)})`,
    )
    .join("\n");
  const message =
    `Hello ISphere Hub, I placed an order:\n\n` +
    `Order #: ${order.orderNumber}\n` +
    `${lines}\n\n` +
    `Total: ${formatCurrency(order.totalAmount)}\n` +
    `Name: ${order.customerName}\n` +
    `Phone: ${order.phoneNumber}\n` +
    `Location: ${order.location}\n` +
    `Address: ${order.address}`;

  const url = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
  showToast(
    `Order ${order.orderNumber} placed! Redirecting to WhatsApp…`,
    "success",
  );
  setTimeout(() => window.open(url, "_blank"), 900);
}

// Track Order

async function trackOrder(e) {
  e.preventDefault();
  const input = document.getElementById("trackInput").value.trim();
  const resultEl = document.getElementById("trackResult");

  if (!input) return;

  resultEl.classList.add("is-visible");
  resultEl.innerHTML = "<p>Searching…</p>";

  try {
    resultEl.innerHTML = `
      <h4>Looking up ${escapeHtml(input)}</h4>
      <p style="color:var(--color-text-muted); margin-top:8px;">
        For real-time order status, please message us on WhatsApp with your order number
        and we'll update you immediately.
      </p>
      <a href="https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent("Hello ISphere Hub, please give me an update on order " + input)}"
         target="_blank" rel="noopener" class="btn btn--accent btn--sm" style="margin-top:14px;">Check on WhatsApp</a>
    `;
  } catch (err) {
    resultEl.innerHTML = `<p class="form-error">${escapeHtml(err.message)}</p>`;
  }
}

// Filters

function applyFiltersFromForm() {
  const brand =
    document.querySelector('input[name="brand"]:checked')?.value || "";
  const condition =
    document.querySelector('input[name="condition"]:checked')?.value || "";
  const minPrice = document.getElementById("minPrice").value;
  const maxPrice = document.getElementById("maxPrice").value;
  const sort = document.getElementById("sortSelect").value;

  state.filters = {
    ...state.filters,
    brand,
    condition,
    minPrice,
    maxPrice,
    sort,
  };
  state.page = 1;
  loadProducts();
}

function clearFilters() {
  document.querySelectorAll('input[name="brand"]')[0].checked = true;
  document.querySelectorAll('input[name="condition"]')[0].checked = true;
  document.getElementById("minPrice").value = "";
  document.getElementById("maxPrice").value = "";
  document.getElementById("sortSelect").value = "latest";
  state.filters = {
    brand: "",
    condition: "",
    minPrice: "",
    maxPrice: "",
    sort: "latest",
    search: state.filters.search,
  };
  state.page = 1;
  loadProducts();
}

// Event Wiring

function initNav() {
  document.getElementById("menuToggle").addEventListener("click", () => {
    document.getElementById("navLinks").classList.toggle("is-open");
  });
  document.getElementById("searchToggle").addEventListener("click", () => {
    document.getElementById("searchBar").classList.toggle("is-open");
    document.getElementById("searchInput").focus();
  });

  const debouncedSearch = debounce((value) => {
    state.filters.search = value;
    state.page = 1;
    loadProducts();
    document.getElementById("shop").scrollIntoView({ behavior: "smooth" });
  }, 400);

  document
    .getElementById("searchInput")
    .addEventListener("input", (e) => debouncedSearch(e.target.value));
}

function initCart() {
  document.getElementById("cartToggle").addEventListener("click", () => {
    document.getElementById("cartDrawer").classList.add("is-open");
    document.getElementById("cartOverlay").classList.add("is-open");
  });
  const close = () => {
    document.getElementById("cartDrawer").classList.remove("is-open");
    document.getElementById("cartOverlay").classList.remove("is-open");
  };
  document.getElementById("closeCart").addEventListener("click", close);
  document.getElementById("cartOverlay").addEventListener("click", close);

  document.getElementById("checkoutBtn").addEventListener("click", () => {
    if (state.cart.length === 0) return;
    close();
    renderCheckoutSummary();
    document.getElementById("checkoutOverlay").classList.add("is-open");
  });
}

function initCheckoutModal() {
  document.getElementById("closeCheckout").addEventListener("click", () => {
    document.getElementById("checkoutOverlay").classList.remove("is-open");
  });
  document
    .getElementById("checkoutForm")
    .addEventListener("submit", submitOrder);
}

function initProductModal() {
  document
    .getElementById("closeProductModal")
    .addEventListener("click", closeProductModal);
  document
    .getElementById("productModalOverlay")
    .addEventListener("click", (e) => {
      if (e.target.id === "productModalOverlay") closeProductModal();
    });
}

function initFilters() {
  document
    .getElementById("applyFilters")
    .addEventListener("click", applyFiltersFromForm);
  document
    .getElementById("clearFilters")
    .addEventListener("click", clearFilters);
  document
    .getElementById("filterToggleMobile")
    .addEventListener("click", () => {
      document.getElementById("filters").classList.toggle("is-open");
    });
}

function initTrackOrder() {
  document.getElementById("trackForm").addEventListener("submit", trackOrder);
}

function initStaffLogin() {
  const overlay = document.getElementById("staffLoginOverlay");
  const link = document.getElementById("staffLoginLink");
  const closeBtn = document.getElementById("closeStaffLogin");
  const form = document.getElementById("staffLoginForm");
  const errorEl = document.getElementById("staffLoginError");

  link.addEventListener("click", (e) => {
    e.preventDefault();
    errorEl.textContent = "";
    form.reset();
    overlay.classList.add("is-open");
  });

  closeBtn.addEventListener("click", () => overlay.classList.remove("is-open"));
  overlay.addEventListener("click", (e) => {
    if (e.target.id === "staffLoginOverlay")
      overlay.classList.remove("is-open");
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    errorEl.textContent = "";

    const username = document.getElementById("staffUsername").value.trim();
    const password = document.getElementById("staffPassword").value;
    const btn = document.getElementById("staffLoginBtn");

    btn.disabled = true;
    btn.textContent = "Signing in…";

    try {
      const data = await apiFetch("/admin/login", {
        method: "POST",
        body: JSON.stringify({ username, password }),
      });

      // Stored under the same key admin.js reads on load, so the admin
      // console picks up the session automatically on redirect.
      localStorage.setItem(ADMIN_TOKEN_STORAGE_KEY, data.token);
      window.location.href = "admin/index.html";
    } catch (err) {
      errorEl.textContent = err.message;
      btn.disabled = false;
      btn.textContent = "Sign In";
    }
  });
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
  document.getElementById("year").textContent = new Date().getFullYear();

  initNav();
  initCart();
  initCheckoutModal();
  initProductModal();
  initFilters();
  initTrackOrder();
  initStaffLogin();
  initPasswordToggles();

  renderCart();
  loadProducts();
  loadAccessories();
});
