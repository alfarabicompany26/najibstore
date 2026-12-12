import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8",
};

const MAX_INTEGER = 2_147_483_647;
const MAX_ITEMS = 20;
const MAX_QUANTITY_PER_ITEM = 99;

const allowedCouriers = new Set([
  "J&T Express",
  "JNE Express",
  "Lokal (opsional)",
  "Ambil Offline (MIFKHOR)",
]);

const allowedPaymentMethods = new Set([
  "QRIS",
  "DANA",
  "OVO",
  "ShopeePay",
  "Transfer Bank",
  "Cash / Offline",
]);

const vouchers: Record<string, {
  type: "percent" | "fixed";
  value: number;
  min: number;
  maxDiscount?: number;
}> = {
  MIFKHOR48: { type: "percent", value: 10, min: 50_000, maxDiscount: 2_000 },
  NAJIBSTORE26: { type: "percent", value: 15, min: 200_000, maxDiscount: 10_000 },
  ONGKIR0: { type: "fixed", value: 10_000, min: 100_000, maxDiscount: 10_000 },
};

function jsonResponse(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function makeTrackingToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (request.method !== "POST") {
    return jsonResponse(405, { error: "Gunakan metode POST." });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    console.error("Supabase server environment is not configured.");
    return jsonResponse(500, { error: "Layanan checkout belum dikonfigurasi." });
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Supabase's gateway supplies the client IP. Use the Cloudflare header when
  // present; otherwise use the rightmost address appended to X-Forwarded-For.
  const forwardedChain = request.headers.get("x-forwarded-for");
  const clientIp = request.headers.get("cf-connecting-ip")?.trim() ||
    forwardedChain?.split(",").map((value) => value.trim()).filter(Boolean).at(-1);
  if (!clientIp || clientIp.length > 128) {
    return jsonResponse(503, { error: "Tidak dapat memeriksa batas checkout. Coba lagi nanti." });
  }

  const ipHash = await hashToken(`najibstore-checkout:${clientIp}`);
  const { data: withinRateLimit, error: rateLimitError } = await supabase
    .rpc("consume_checkout_rate_limit", { p_ip_hash: ipHash });
  if (rateLimitError) {
    console.error("Checkout rate limit failed:", rateLimitError.message);
    return jsonResponse(503, { error: "Layanan checkout belum siap. Coba lagi nanti." });
  }
  if (!withinRateLimit) {
    return new Response(JSON.stringify({ error: "Terlalu banyak percobaan checkout. Coba lagi dalam 10 menit." }), {
      status: 429,
      headers: { ...corsHeaders, "Retry-After": "600" },
    });
  }

  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > 32_000) {
    return jsonResponse(413, { error: "Data checkout terlalu besar." });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return jsonResponse(400, { error: "Format permintaan tidak valid." });
  }
  if (!isPlainObject(payload)) {
    return jsonResponse(400, { error: "Data checkout tidak valid." });
  }

  const customerName = typeof payload.customer_name === "string" ? payload.customer_name.trim() : "";
  const customerAddress = typeof payload.customer_address === "string" ? payload.customer_address.trim() : "";
  const courier = typeof payload.courier === "string" ? payload.courier : "";
  const paymentMethod = typeof payload.payment_method === "string" ? payload.payment_method : "";
  const voucherCode = typeof payload.voucher_code === "string"
    ? payload.voucher_code.trim().toUpperCase()
    : "";
  const rawItems = payload.items;

  if (customerName.length < 2 || customerName.length > 120) {
    return jsonResponse(400, { error: "Nama harus berisi 2 sampai 120 karakter." });
  }
  if (customerAddress.length < 5 || customerAddress.length > 1_000) {
    return jsonResponse(400, { error: "Alamat harus berisi 5 sampai 1.000 karakter." });
  }
  if (!allowedCouriers.has(courier) || !allowedPaymentMethods.has(paymentMethod)) {
    return jsonResponse(400, { error: "Pilihan kurir atau pembayaran tidak valid." });
  }
  if (!Array.isArray(rawItems) || rawItems.length === 0 || rawItems.length > MAX_ITEMS) {
    return jsonResponse(400, { error: "Keranjang kosong atau jumlah jenis produk tidak valid." });
  }

  const requestedItems: Array<{ product_id: number; quantity: number }> = [];
  const seenProductIds = new Set<number>();
  for (const rawItem of rawItems) {
    if (!isPlainObject(rawItem)) {
      return jsonResponse(400, { error: "Rincian produk tidak valid." });
    }
    const productId = rawItem.product_id;
    const quantity = rawItem.quantity;
    if (!Number.isSafeInteger(productId) || (productId as number) < 1 ||
        !Number.isSafeInteger(quantity) || (quantity as number) < 1 ||
        (quantity as number) > MAX_QUANTITY_PER_ITEM) {
      return jsonResponse(400, { error: "ID produk atau jumlah barang tidak valid." });
    }
    if (seenProductIds.has(productId as number)) {
      return jsonResponse(400, { error: "Produk yang sama muncul lebih dari sekali." });
    }
    seenProductIds.add(productId as number);
    requestedItems.push({ product_id: productId as number, quantity: quantity as number });
  }

  const productIds = requestedItems.map((item) => item.product_id);
  const { data: products, error: productError } = await supabase
    .from("products")
    .select("id, name, price_rupiah, is_available, is_visible")
    .in("id", productIds);

  if (productError) {
    console.error("Product lookup failed:", productError.message);
    return jsonResponse(500, { error: "Tidak dapat memeriksa katalog saat ini." });
  }

  const productById = new Map((products || []).map((product) => [Number(product.id), product]));
  const orderItems: Array<Record<string, number | string>> = [];
  let subtotal = 0;

  for (const requested of requestedItems) {
    const product = productById.get(requested.product_id);
    if (!product || !product.is_available || !product.is_visible) {
      return jsonResponse(409, { error: "Ada produk yang tidak lagi tampil atau tersedia. Muat ulang katalog dan coba lagi." });
    }
    const unitPrice = Number(product.price_rupiah);
    const lineTotal = unitPrice * requested.quantity;
    if (!Number.isSafeInteger(unitPrice) || unitPrice < 0 || !Number.isSafeInteger(lineTotal)) {
      return jsonResponse(500, { error: "Harga produk di katalog tidak valid." });
    }
    subtotal += lineTotal;
    if (!Number.isSafeInteger(subtotal) || subtotal > MAX_INTEGER) {
      return jsonResponse(400, { error: "Total pesanan terlalu besar." });
    }
    orderItems.push({
      product_name: product.name,
      price_each_rupiah: unitPrice,
      quantity: requested.quantity,
    });
  }

  let discount = 0;
  if (voucherCode) {
    const voucher = vouchers[voucherCode];
    if (!voucher || subtotal < voucher.min) {
      return jsonResponse(400, { error: "Kode voucher tidak valid untuk jumlah belanja ini." });
    }
    discount = voucher.type === "percent"
      ? Math.min(Math.round(subtotal * voucher.value / 100), voucher.maxDiscount ?? MAX_INTEGER)
      : Math.min(voucher.value, subtotal, voucher.maxDiscount ?? MAX_INTEGER);
  }

  const total = subtotal - discount;
  const trackingToken = makeTrackingToken();
  const trackingTokenHash = await hashToken(trackingToken);

  const { data: createdOrder, error: createError } = await supabase
    .rpc("create_order_with_items", {
      p_customer_name: customerName,
      p_customer_address: customerAddress,
      p_courier: courier,
      p_payment_method: paymentMethod,
      p_subtotal_rupiah: subtotal,
      p_discount_rupiah: discount,
      p_voucher_code: voucherCode || null,
      p_total_rupiah: total,
      p_tracking_token_hash: trackingTokenHash,
      p_items: orderItems,
    })
    .single();

  if (createError || !createdOrder) {
    console.error("Order creation failed:", createError?.message || "No order returned");
    return jsonResponse(500, { error: "Pesanan belum tersimpan. Coba lagi sebentar." });
  }

  return jsonResponse(201, {
    order_code: createdOrder.created_order_code,
    tracking_token: trackingToken,
    subtotal_rupiah: subtotal,
    discount_rupiah: discount,
    total_rupiah: total,
    items: orderItems,
  });
});
