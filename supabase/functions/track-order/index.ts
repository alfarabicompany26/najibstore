import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8",
};

function jsonResponse(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return jsonResponse(405, { error: "Gunakan metode POST." });

  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > 4_000) return jsonResponse(413, { error: "Data permintaan terlalu besar." });

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return jsonResponse(400, { error: "Format permintaan tidak valid." });
  }
  if (!isPlainObject(payload)) return jsonResponse(400, { error: "Data permintaan tidak valid." });

  const orderCode = typeof payload.order_code === "string" ? payload.order_code.trim().toUpperCase() : "";
  const trackingToken = typeof payload.tracking_token === "string" ? payload.tracking_token.trim().toLowerCase() : "";
  if (!/^[A-Z0-9-]{3,40}$/.test(orderCode) || !/^[a-f0-9]{64}$/.test(trackingToken)) {
    return jsonResponse(400, { error: "Kode pesanan atau kunci cek tidak valid." });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    console.error("Supabase server environment is not configured.");
    return jsonResponse(500, { error: "Layanan cek pesanan belum dikonfigurasi." });
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const trackingTokenHash = await hashToken(trackingToken);
  const { data: order, error } = await supabase
    .from("orders")
    .select("order_code, status, payment_status, total_rupiah, created_at")
    .eq("order_code", orderCode)
    .eq("tracking_token_hash", trackingTokenHash)
    .maybeSingle();

  if (error) {
    console.error("Order tracking lookup failed:", error.message);
    return jsonResponse(500, { error: "Status pesanan belum bisa diperiksa. Coba lagi nanti." });
  }
  if (!order) return jsonResponse(404, { error: "Pesanan tidak ditemukan. Periksa kode dan kunci cek." });

  if (payload.action === "payment_reported") {
    if (order.payment_status === "WAITING_VERIFICATION") {
      return jsonResponse(200, { order_code: order.order_code, payment_status: "WAITING_VERIFICATION" });
    }
    const { data: updated, error: paymentError } = await supabase
      .from("orders")
      .update({ payment_status: "WAITING_VERIFICATION" })
      .eq("order_code", orderCode)
      .eq("tracking_token_hash", trackingTokenHash)
      .eq("payment_status", "UNPAID")
      .select("order_code")
      .maybeSingle();
    if (paymentError) return jsonResponse(500, { error: "Laporan pembayaran gagal disimpan. Coba lagi." });
    if (!updated) return jsonResponse(409, { error: "Status pembayaran sudah berubah. Hubungi admin jika perlu bantuan." });
    return jsonResponse(200, { order_code: updated.order_code, payment_status: "WAITING_VERIFICATION" });
  }

  return jsonResponse(200, {
    order_code: order.order_code,
    status: order.status,
    total_rupiah: order.total_rupiah,
    created_at: order.created_at,
  });
});
