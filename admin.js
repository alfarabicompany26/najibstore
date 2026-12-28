import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = "https://jnlkcjezfdhfnmcyleou.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_z36aTkYPs4cFMqFKHvhFHg_Ab36sQlU";
const PRODUCT_IMAGE_BUCKET = "najibstore-product-images";
const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

const STATUS_OPTIONS = [
  ["menunggu_konfirmasi", "Menunggu konfirmasi"],
  ["diproses", "Diproses"],
  ["siap_dikirim", "Siap dikirim"],
  ["dikirim", "Dikirim"],
  ["selesai", "Selesai"],
  ["dibatalkan", "Dibatalkan"],
];

const PAYMENT_LABELS = {
  LEGACY: "Riwayat lama", UNPAID: "Belum dibayar", WAITING_VERIFICATION: "Belum dikonfirmasi",
  PAID: "Lunas", FAILED: "Gagal", EXPIRED: "Kedaluwarsa",
};

function statusLabel(value, type = "order") {
  return type === "payment" ? (PAYMENT_LABELS[value] || value || "—")
    : (STATUS_OPTIONS.find(([key]) => key === value)?.[1] || value || "—");
}

const loginPanel = document.getElementById("loginPanel");
const loginForm = document.getElementById("loginForm");
const loginMessage = document.getElementById("loginMessage");
const dashboard = document.getElementById("dashboard");
const dashboardMessage = document.getElementById("dashboardMessage");
const ordersList = document.getElementById("ordersList");
const adminIdentity = document.getElementById("adminIdentity");
const productList = document.getElementById("productList");
const productForm = document.getElementById("productForm");
const catalogMessage = document.getElementById("catalogMessage");
let productCache = [];
let productPreviewUrl = null;
const ORDER_PAGE_SIZE = 20;
let orderFilter = "all";
let orderPage = 0;
let orderRequest = 0;

function applyOrderFilters(query) {
  if (orderFilter === "unpaid") query = query.in("payment_status", ["UNPAID", "WAITING_VERIFICATION"]).neq("status", "dibatalkan");
  else if (orderFilter !== "all") query = query.eq("status", orderFilter);
  const search = document.getElementById("orderSearch").value.trim().replace(/[^\p{L}\p{N} -]/gu, "").slice(0, 80);
  if (search) query = query.or(`order_code.ilike.%${search}%,customer_name.ilike.%${search}%`);
  return query;
}

async function loadOrderSummary(request) {
  const counts = await Promise.all([
    supabase.from("orders").select("id", { count: "exact", head: true }),
    supabase.from("orders").select("id", { count: "exact", head: true }).in("payment_status", ["UNPAID", "WAITING_VERIFICATION"]).neq("status", "dibatalkan"),
    supabase.from("orders").select("id", { count: "exact", head: true }).eq("status", "diproses"),
    supabase.from("orders").select("id", { count: "exact", head: true }).eq("status", "selesai"),
  ]);
  if (request !== orderRequest) return;
  ["countAll", "countUnpaid", "countProcessing", "countDone"].forEach((id, index) => {
    const result = counts[index];
    document.getElementById(id).textContent = result.error || result.count == null ? "—" : new Intl.NumberFormat("id-ID").format(result.count);
  });
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
}

function formatRupiah(value) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency", currency: "IDR", maximumFractionDigits: 0,
  }).format(Number(value) || 0);
}

function formatDate(value) {
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium", timeStyle: "short",
  }).format(new Date(value));
}

function setAdminVisible(user) {
  loginPanel.hidden = true;
  dashboard.hidden = false;
  adminIdentity.textContent = user.email || "Admin NajibStore";
}

async function verifyAdmin() {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) {
    loginPanel.hidden = false;
    dashboard.hidden = true;
    return false;
  }

  // Pemeriksaan ini untuk pengalaman pengguna. RLS tetap menjadi penjaga utama API.
  if (data.user.app_metadata?.role !== "admin") {
    await supabase.auth.signOut();
    loginPanel.hidden = false;
    dashboard.hidden = true;
    loginMessage.textContent = "Akun ini belum memiliki akses admin.";
    return false;
  }

  setAdminVisible(data.user);
  await loadOrders();
  return true;
}

function setAdminTab(tab) {
  const showCatalog = tab === "catalog";
  document.getElementById("ordersTab").classList.toggle("is-active", !showCatalog);
  document.getElementById("catalogTab").classList.toggle("is-active", showCatalog);
  document.getElementById("ordersTab").setAttribute("aria-selected", String(!showCatalog));
  document.getElementById("catalogTab").setAttribute("aria-selected", String(showCatalog));
  document.getElementById("ordersPanel").hidden = showCatalog;
  document.getElementById("catalogPanel").hidden = !showCatalog;
  if (showCatalog) loadProducts();
}

async function loadOrders() {
  const request = ++orderRequest;
  dashboardMessage.textContent = "Memuat pesanan…";
  ordersList.replaceChildren();
  document.getElementById("orderPagination").hidden = true;
  loadOrderSummary(request).catch(() => {});

  let query = supabase
    .from("orders")
    .select("id, order_code, customer_name, customer_address, courier, payment_method, payment_status, status, status_history, subtotal_rupiah, discount_rupiah, voucher_code, total_rupiah, created_at, order_items(product_name, price_each_rupiah, quantity)", { count: "exact" });
  query = applyOrderFilters(query).order("created_at", { ascending: false }).order("id", { ascending: false });
  const { data, error, count } = await query.range(orderPage * ORDER_PAGE_SIZE, (orderPage + 1) * ORDER_PAGE_SIZE - 1);
  if (request !== orderRequest) return;

  if (error) {
    dashboardMessage.textContent = `Pesanan gagal dimuat: ${error.message}`;
    return;
  }

  const pages = Math.max(1, Math.ceil((count || 0) / ORDER_PAGE_SIZE));
  if (orderPage >= pages) { orderPage = pages - 1; await loadOrders(); return; }
  dashboardMessage.textContent = `${count ?? data.length} pesanan ditemukan.`;
  const pagination = document.getElementById("orderPagination");
  pagination.hidden = pages <= 1;
  document.getElementById("orderPageLabel").textContent = `Halaman ${orderPage + 1} dari ${pages}`;
  document.getElementById("previousOrders").disabled = orderPage === 0;
  document.getElementById("nextOrders").disabled = orderPage >= pages - 1;
  if (data.length === 0) {
    ordersList.innerHTML = '<div class="empty-state">Belum ada pesanan.</div>';
    return;
  }

  ordersList.innerHTML = data.map((order) => {
    const options = STATUS_OPTIONS.map(([value, label]) =>
      `<option value="${value}" ${order.status === value ? "selected" : ""}>${label}</option>`
    ).join("");
    const items = (order.order_items || []).map((item) =>
      `<li>${escapeHtml(item.product_name)} — ${item.quantity} × ${formatRupiah(item.price_each_rupiah)}</li>`
    ).join("");
    const discount = Number(order.discount_rupiah) > 0
      ? `<div><p class="detail-label">Diskon${order.voucher_code ? ` (${escapeHtml(order.voucher_code)})` : ""}</p><p class="detail-value">-${formatRupiah(order.discount_rupiah)}</p></div>`
      : "";
    const paymentOptions = ["UNPAID", "PAID", "FAILED", "EXPIRED"].map((value) =>
      `<option value="${value}" ${order.payment_status === value ? "selected" : ""}>${PAYMENT_LABELS[value]}</option>`
    ).join("");
    const history = Array.isArray(order.status_history) ? [...order.status_history].reverse() : [];
    const historyItems = history.map((entry) => `<li>${escapeHtml(formatDate(entry.at))} · ${entry.type === "payment" ? "Pembayaran" : "Pesanan"}: ${escapeHtml(statusLabel(entry.from, entry.type))} → ${escapeHtml(statusLabel(entry.to, entry.type))}</li>`).join("");

    return `
      <article class="order-card">
        <details class="order-expand">
          <summary class="order-overview">
            <div><p class="order-code">${escapeHtml(order.order_code)}</p><p class="order-customer">${escapeHtml(order.customer_name)} · ${escapeHtml(order.payment_method || "—")}</p><p class="order-amount">${formatRupiah(order.total_rupiah)}</p></div>
            <span class="order-badge ${order.payment_status === "PAID" ? "is-paid" : ""}">${escapeHtml(statusLabel(order.status))} · ${escapeHtml(statusLabel(order.payment_status, "payment"))}</span>
          </summary>
        <div class="order-top">
          <div>
            <p class="order-code">${escapeHtml(order.order_code)}</p>
            <p class="order-date">${escapeHtml(formatDate(order.created_at))}</p>
          </div>
          <form class="status-form" data-status-form="${escapeHtml(order.id)}">
            <label class="sr-only" for="status-${escapeHtml(order.id)}">Status pesanan ${escapeHtml(order.order_code)}</label>
            <select id="status-${escapeHtml(order.id)}" name="status">${options}</select>
            <button type="submit">Simpan status</button>
          </form>
        </div>
        <div class="order-details">
          <div><p class="detail-label">Pelanggan</p><p class="detail-value">${escapeHtml(order.customer_name)}</p></div>
          <div><p class="detail-label">Alamat</p><p class="detail-value">${escapeHtml(order.customer_address)}</p></div>
          <div><p class="detail-label">Pengiriman</p><p class="detail-value">${escapeHtml(order.courier || "—")}</p></div>
          <div><p class="detail-label">Pembayaran</p><p class="detail-value">${escapeHtml(order.payment_method || "—")}</p></div>
          <div><p class="detail-label">Status pembayaran</p><p class="detail-value">${escapeHtml(statusLabel(order.payment_status, "payment"))}</p>
          <form class="status-form payment-status-form" data-payment-form="${escapeHtml(order.id)}" data-current="${escapeHtml(order.payment_status)}">
            <label class="sr-only" for="payment-${escapeHtml(order.id)}">Status pembayaran</label>
            <select id="payment-${escapeHtml(order.id)}" name="payment_status">${!["UNPAID", "PAID", "FAILED", "EXPIRED"].includes(order.payment_status) ? `<option value="" selected>Pilih status</option>` : ""}${paymentOptions}</select>
            <button type="submit">Simpan</button>
          </form></div>
          <div><p class="detail-label">Barang</p><ul class="items-list">${items || "<li>Rincian tidak tersedia</li>"}</ul></div>
          <div><p class="detail-label">Subtotal</p><p class="detail-value">${formatRupiah(order.subtotal_rupiah)}</p></div>
          ${discount}
          <div><p class="detail-label">Total</p><p class="detail-value total">${formatRupiah(order.total_rupiah)}</p></div>
        </div>
        <details class="order-history"><summary>Riwayat status</summary>${historyItems ? `<ul>${historyItems}</ul>` : "<p>Belum ada perubahan yang tercatat.</p>"}</details>
        </details>
      </article>`;
  }).join("");
}

function renderProducts() {
  const query = document.getElementById("productSearch").value.trim().toLowerCase();
  const visibility = document.getElementById("productVisibilityFilter").value;
  const visibleProducts = productCache.filter((product) => {
    const matchesText = `${product.name} ${product.category}`.toLowerCase().includes(query);
    const matchesVisibility = visibility === "all" ||
      (visibility === "visible" ? product.is_visible : !product.is_visible);
    return matchesText && matchesVisibility;
  });

  if (visibleProducts.length === 0) {
    productList.innerHTML = '<div class="empty-state">Produk tidak ditemukan.</div>';
    return;
  }

  productList.innerHTML = visibleProducts.map((product) => {
    const image = product.image_path
      ? `<img src="${escapeHtml(product.image_path)}" alt="${escapeHtml(product.name)}" loading="lazy">`
      : '<div class="product-image-placeholder" aria-hidden="true">📦</div>';
    const badge = product.badge
      ? `<span class="product-tag">${escapeHtml(product.badge)}</span>`
      : "";
    return `
      <article class="catalog-card">
        <div class="catalog-card-image">${image}</div>
        <div class="catalog-card-main">
          <div class="catalog-card-heading"><div><p class="catalog-category">${escapeHtml(product.category)}${badge}</p><h4>${escapeHtml(product.name)}</h4></div><span class="product-id">#${product.id}</span></div>
          <div class="catalog-prices"><b>${formatRupiah(product.price_rupiah)}</b><span>${formatRupiah(product.old_price_rupiah)}</span></div>
          <div class="catalog-state-row"><span class="catalog-state ${product.is_available ? "is-available" : "is-sold-out"}">${product.is_available ? "Tersedia" : "Stok habis"}</span><span class="catalog-state ${product.is_visible ? "is-visible" : "is-hidden"}">${product.is_visible ? "Tampil di toko" : "Disembunyikan"}</span><span class="catalog-rating">★ ${Number(product.rating).toFixed(1)} · ${product.sold_count} terjual</span></div>
          <p class="catalog-description">${escapeHtml(product.description || "Belum ada deskripsi.")}</p>
          <div class="catalog-actions">
            <button class="secondary-button" type="button" data-edit-product="${product.id}">Edit produk</button>
            <button class="secondary-button" type="button" data-toggle-available="${product.id}" data-next-value="${!product.is_available}">${product.is_available ? "Tandai habis" : "Jadikan tersedia"}</button>
            <button class="text-button" type="button" data-toggle-visible="${product.id}" data-next-value="${!product.is_visible}">${product.is_visible ? "Sembunyikan" : "Tampilkan"}</button>
          </div>
        </div>
      </article>`;
  }).join("");
}

async function loadProducts() {
  catalogMessage.textContent = "Memuat katalog…";
  productList.replaceChildren();
  const { data, error } = await supabase
    .from("products")
    .select("id, name, price_rupiah, is_available, category, old_price_rupiah, sold_count, rating, discount_label, badge, image_path, description, is_visible")
    .order("id", { ascending: true });

  if (error) {
    catalogMessage.textContent = `Katalog gagal dimuat: ${error.message}`;
    return;
  }
  productCache = data || [];
  catalogMessage.textContent = `${productCache.length} produk di database. Perubahan harga dan stok akan berlaku saat katalog toko tersambung ke database.`;
  renderProducts();
}

function clearProductPreview() {
  if (productPreviewUrl) URL.revokeObjectURL(productPreviewUrl);
  productPreviewUrl = null;
}

function showProductImagePreview(src, label) {
  const wrap = document.getElementById("imagePreviewWrap");
  const image = document.getElementById("productImagePreview");
  const previewLabel = document.getElementById("imagePreviewLabel");
  image.src = src;
  previewLabel.textContent = label;
  wrap.hidden = false;
}

function openProductEditor(product = null) {
  productForm.reset();
  clearProductPreview();
  productForm.dataset.currentImagePath = product?.image_path || "";
  document.getElementById("productId").value = product?.id ?? "";
  document.getElementById("productFormTitle").textContent = product ? "Edit produk" : "Tambah produk";
  document.getElementById("productName").value = product?.name || "";
  document.getElementById("productCategory").value = product?.category || "Original";
  document.getElementById("productPrice").value = product?.price_rupiah ?? "";
  document.getElementById("productOldPrice").value = product?.old_price_rupiah ?? "";
  document.getElementById("productDiscount").value = product?.discount_label || "";
  document.getElementById("productBadge").value = product?.badge || "";
  document.getElementById("productSold").value = product?.sold_count ?? 0;
  document.getElementById("productRating").value = product?.rating ?? 5;
  document.getElementById("productDescription").value = product?.description || "";
  document.getElementById("productAvailable").checked = product?.is_available ?? true;
  document.getElementById("productVisible").checked = product?.is_visible ?? true;
  document.getElementById("productImage").value = "";
  document.getElementById("imagePreviewWrap").hidden = true;
  document.getElementById("productImageHelp").textContent = product
    ? "Foto lama dipertahankan jika tidak memilih foto baru."
    : "Foto produk diperlukan untuk produk baru.";
  if (product?.image_path) showProductImagePreview(product.image_path, "Foto saat ini");
  productForm.hidden = false;
  productForm.scrollIntoView({ behavior: "smooth", block: "start" });
}

async function toggleProductField(productId, field, value) {
  catalogMessage.textContent = "Menyimpan perubahan…";
  const { error } = await supabase.from("products").update({ [field]: value }).eq("id", productId);
  if (error) {
    catalogMessage.textContent = `Perubahan gagal disimpan: ${error.message}`;
    return;
  }
  catalogMessage.textContent = "Perubahan produk berhasil disimpan.";
  await loadProducts();
}

function validateProductForm() {
  const price = Number(document.getElementById("productPrice").value);
  const oldPrice = Number(document.getElementById("productOldPrice").value);
  const sold = Number(document.getElementById("productSold").value);
  const rating = Number(document.getElementById("productRating").value);
  if (![price, oldPrice, sold].every(Number.isSafeInteger) || price < 0 || oldPrice < 0 || sold < 0) {
    throw new Error("Harga dan jumlah terjual harus berupa bilangan bulat nol atau lebih.");
  }
  if (!Number.isFinite(rating) || rating < 0 || rating > 5) {
    throw new Error("Rating harus berada di antara 0 sampai 5.");
  }
  return { price, oldPrice, sold, rating: Math.round(rating * 10) / 10 };
}

async function saveProduct(event) {
  event.preventDefault();
  const button = document.getElementById("saveProductButton");
  const file = document.getElementById("productImage").files[0];
  const productId = document.getElementById("productId").value;
  button.disabled = true;
  catalogMessage.textContent = "Menyimpan produk…";

  try {
    const numbers = validateProductForm();
    const allowedTypes = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
    let imagePath = productForm.dataset.currentImagePath || "";
    if (file) {
      if (!allowedTypes[file.type] || file.size > 5 * 1024 * 1024) {
        throw new Error("Pilih foto JPG, PNG, atau WebP dengan ukuran maksimal 5 MB.");
      }
      const storagePath = `products/${crypto.randomUUID()}.${allowedTypes[file.type]}`;
      const { error: uploadError } = await supabase.storage
        .from(PRODUCT_IMAGE_BUCKET)
        .upload(storagePath, file, { cacheControl: "3600", contentType: file.type, upsert: false });
      if (uploadError) throw new Error(`Foto gagal diunggah: ${uploadError.message}`);
      imagePath = supabase.storage.from(PRODUCT_IMAGE_BUCKET).getPublicUrl(storagePath).data.publicUrl;
    }
    if (!imagePath) throw new Error("Pilih foto untuk produk baru.");

    const payload = {
      name: document.getElementById("productName").value.trim(),
      category: document.getElementById("productCategory").value,
      price_rupiah: numbers.price,
      old_price_rupiah: numbers.oldPrice,
      discount_label: document.getElementById("productDiscount").value.trim(),
      badge: document.getElementById("productBadge").value,
      sold_count: numbers.sold,
      rating: numbers.rating,
      description: document.getElementById("productDescription").value.trim(),
      image_path: imagePath,
      is_available: document.getElementById("productAvailable").checked,
      is_visible: document.getElementById("productVisible").checked,
    };
    const query = productId
      ? supabase.from("products").update(payload).eq("id", productId)
      : supabase.from("products").insert(payload);
    const { error } = await query;
    if (error) throw new Error(`Produk gagal disimpan: ${error.message}`);

    productForm.hidden = true;
    productForm.reset();
    clearProductPreview();
    catalogMessage.textContent = productId ? "Produk berhasil diperbarui." : "Produk baru berhasil ditambahkan.";
    await loadProducts();
  } catch (error) {
    catalogMessage.textContent = error instanceof Error ? error.message : "Produk gagal disimpan.";
  } finally {
    button.disabled = false;
  }
}

const passwordToggle = document.getElementById("togglePassword");
passwordToggle?.addEventListener("click", () => {
  const passwordInput = document.getElementById("password");
  const showingPassword = passwordInput.type === "password";
  passwordInput.type = showingPassword ? "text" : "password";
  passwordToggle.setAttribute("aria-pressed", String(showingPassword));
  passwordToggle.setAttribute("aria-label", showingPassword ? "Sembunyikan password" : "Tampilkan password");
});

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const submitButton = loginForm.querySelector("button[type=submit]");
  submitButton.disabled = true;
  loginMessage.textContent = "Memeriksa akun…";

  try {
    const form = new FormData(loginForm);
    const { error } = await supabase.auth.signInWithPassword({
      email: String(form.get("email") || "").trim(),
      password: String(form.get("password") || ""),
    });

    if (error) {
      loginMessage.textContent = "Login gagal. Periksa email dan password, lalu coba lagi.";
    } else {
      loginMessage.textContent = "";
      await verifyAdmin();
    }
  } catch {
    loginMessage.textContent = "Layanan login tidak bisa dijangkau. Periksa koneksi lalu coba lagi.";
  } finally {
    submitButton.disabled = false;
  }
});

document.getElementById("refreshButton").addEventListener("click", loadOrders);
document.getElementById("orderFilters").addEventListener("click", (event) => {
  const button = event.target.closest("button[data-filter]");
  if (!button || button.dataset.filter === orderFilter) return;
  orderFilter = button.dataset.filter;
  orderPage = 0;
  document.querySelectorAll("#orderFilters button").forEach((item) => item.setAttribute("aria-pressed", String(item === button)));
  loadOrders();
});
let orderSearchTimer;
document.getElementById("orderSearch").addEventListener("input", () => {
  clearTimeout(orderSearchTimer);
  orderSearchTimer = setTimeout(() => { orderPage = 0; loadOrders(); }, 300);
});
document.getElementById("previousOrders").addEventListener("click", () => { if (orderPage > 0) { orderPage--; loadOrders(); } });
document.getElementById("nextOrders").addEventListener("click", () => { orderPage++; loadOrders(); });
document.getElementById("ordersTab").addEventListener("click", () => setAdminTab("orders"));
document.getElementById("catalogTab").addEventListener("click", () => setAdminTab("catalog"));
document.getElementById("refreshProductsButton").addEventListener("click", loadProducts);
document.getElementById("addProductButton").addEventListener("click", () => openProductEditor());
document.getElementById("cancelProductButton").addEventListener("click", () => { productForm.hidden = true; clearProductPreview(); });
productForm.addEventListener("submit", saveProduct);
document.getElementById("productSearch").addEventListener("input", renderProducts);
document.getElementById("productVisibilityFilter").addEventListener("change", renderProducts);
document.getElementById("productImage").addEventListener("change", (event) => {
  const file = event.target.files[0];
  if (!file) return;
  clearProductPreview();
  productPreviewUrl = URL.createObjectURL(file);
  showProductImagePreview(productPreviewUrl, "Pratinjau foto baru");
});
productList.addEventListener("click", async (event) => {
  const editButton = event.target.closest("[data-edit-product]");
  if (editButton) {
    const product = productCache.find((item) => String(item.id) === editButton.dataset.editProduct);
    if (product) openProductEditor(product);
    return;
  }
  const availableButton = event.target.closest("[data-toggle-available]");
  if (availableButton) {
    await toggleProductField(availableButton.dataset.toggleAvailable, "is_available", availableButton.dataset.nextValue === "true");
    return;
  }
  const visibleButton = event.target.closest("[data-toggle-visible]");
  if (visibleButton) {
    await toggleProductField(visibleButton.dataset.toggleVisible, "is_visible", visibleButton.dataset.nextValue === "true");
  }
});
document.getElementById("logoutButton").addEventListener("click", async () => {
  await supabase.auth.signOut();
  dashboard.hidden = true;
  loginPanel.hidden = false;
  loginForm.reset();
  loginMessage.textContent = "Kamu sudah keluar.";
});

ordersList.addEventListener("submit", async (event) => {
  const paymentForm = event.target.closest("form[data-payment-form]");
  if (paymentForm) {
    event.preventDefault();
    const paymentStatus = new FormData(paymentForm).get("payment_status");
    if (!["UNPAID", "PAID", "FAILED", "EXPIRED"].includes(paymentStatus) || paymentStatus === paymentForm.dataset.current) return;
    const message = paymentStatus === "PAID"
      ? "Pastikan pembayaran sudah masuk di aplikasi merchant. Tandai lunas?"
      : `Simpan status pembayaran ${PAYMENT_LABELS[paymentStatus]}?`;
    if (!window.confirm(message)) return;
    const button = paymentForm.querySelector("button");
    button.disabled = true;
    dashboardMessage.textContent = "Menyimpan pembayaran…";
    try {
      const { data, error } = await supabase.from("orders").update({ payment_status: paymentStatus })
        .eq("id", paymentForm.dataset.paymentForm).select("id").maybeSingle();
      if (error) throw error;
      if (!data) throw new Error("Pesanan tidak ditemukan atau akun ini tidak memiliki izin untuk mengubah pembayaran.");
      await loadOrders();
      dashboardMessage.textContent = "Status pembayaran berhasil diperbarui.";
    } catch (error) {
      dashboardMessage.textContent = `Status pembayaran gagal disimpan: ${error.message || "Terjadi kesalahan."}`;
    } finally {
      button.disabled = false;
    }
    return;
  }
  const form = event.target.closest("form[data-status-form]");
  if (!form) return;
  event.preventDefault();
  const button = form.querySelector("button");
  const status = new FormData(form).get("status");
  if (!STATUS_OPTIONS.some(([value]) => value === status)) return;
  if (!window.confirm(`Simpan status pesanan ${statusLabel(status)}?`)) return;

  button.disabled = true;
  dashboardMessage.textContent = "Menyimpan status…";
  const { data, error } = await supabase
    .from("orders")
    .update({ status })
    .eq("id", form.dataset.statusForm).select("id").maybeSingle();

  if (error || !data) {
    dashboardMessage.textContent = "Status pesanan gagal disimpan. Muat ulang dan coba lagi.";
  } else {
    dashboardMessage.textContent = "Status pesanan berhasil diperbarui.";
    await loadOrders();
    dashboardMessage.textContent = "Status pesanan berhasil diperbarui.";
  }
  button.disabled = false;
});

verifyAdmin().catch((error) => {
  loginPanel.hidden = false;
  dashboard.hidden = true;
  loginMessage.textContent = `Tidak bisa memuat sesi admin: ${error.message}`;
});
