import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = "https://jnlkcjezfdhfnmcyleou.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_z36aTkYPs4cFMqFKHvhFHg_Ab36sQlU";
const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

const STATUS_OPTIONS = [
  ["menunggu_konfirmasi", "Menunggu konfirmasi"],
  ["diproses", "Diproses"],
  ["dikirim", "Dikirim"],
  ["selesai", "Selesai"],
  ["dibatalkan", "Dibatalkan"],
];

const loginPanel = document.getElementById("loginPanel");
const loginForm = document.getElementById("loginForm");
const loginMessage = document.getElementById("loginMessage");
const dashboard = document.getElementById("dashboard");
const dashboardMessage = document.getElementById("dashboardMessage");
const ordersList = document.getElementById("ordersList");
const adminIdentity = document.getElementById("adminIdentity");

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

async function loadOrders() {
  dashboardMessage.textContent = "Memuat pesanan…";
  ordersList.replaceChildren();

  const { data, error } = await supabase
    .from("orders")
    .select("id, order_code, customer_name, customer_address, courier, payment_method, status, subtotal_rupiah, discount_rupiah, voucher_code, total_rupiah, created_at, order_items(product_name, price_each_rupiah, quantity)")
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) {
    dashboardMessage.textContent = `Pesanan gagal dimuat: ${error.message}`;
    return;
  }

  dashboardMessage.textContent = `${data.length} pesanan terbaru ditampilkan.`;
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

    return `
      <article class="order-card">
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
          <div><p class="detail-label">Barang</p><ul class="items-list">${items || "<li>Rincian tidak tersedia</li>"}</ul></div>
          <div><p class="detail-label">Subtotal</p><p class="detail-value">${formatRupiah(order.subtotal_rupiah)}</p></div>
          ${discount}
          <div><p class="detail-label">Total</p><p class="detail-value total">${formatRupiah(order.total_rupiah)}</p></div>
        </div>
      </article>`;
  }).join("");
}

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
document.getElementById("logoutButton").addEventListener("click", async () => {
  await supabase.auth.signOut();
  dashboard.hidden = true;
  loginPanel.hidden = false;
  loginForm.reset();
  loginMessage.textContent = "Kamu sudah keluar.";
});

ordersList.addEventListener("submit", async (event) => {
  const form = event.target.closest("form[data-status-form]");
  if (!form) return;
  event.preventDefault();
  const button = form.querySelector("button");
  const status = new FormData(form).get("status");
  if (!STATUS_OPTIONS.some(([value]) => value === status)) return;

  button.disabled = true;
  dashboardMessage.textContent = "Menyimpan status…";
  const { error } = await supabase
    .from("orders")
    .update({ status })
    .eq("id", form.dataset.statusForm);

  if (error) {
    dashboardMessage.textContent = `Status gagal disimpan: ${error.message}`;
  } else {
    dashboardMessage.textContent = "Status pesanan berhasil diperbarui.";
    await loadOrders();
  }
  button.disabled = false;
});

verifyAdmin().catch((error) => {
  loginPanel.hidden = false;
  dashboard.hidden = true;
  loginMessage.textContent = `Tidak bisa memuat sesi admin: ${error.message}`;
});
