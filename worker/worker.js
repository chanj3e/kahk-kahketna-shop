import adminHtml from "./admin.html";

const ALLOWED = [
  "https://kahk-kahketna.surge.sh",
  "http://127.0.0.1:8137",
  "http://localhost:8137"
];

const enc = (s) => new TextEncoder().encode(s);
const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

function cors(origin) {
  const ok = ALLOWED.includes(origin);
  const h = {
    "access-control-allow-methods": "GET,POST,OPTIONS",
    "access-control-allow-headers": "content-type",
    "access-control-max-age": "86400",
    vary: "Origin"
  };
  /* الأوريجن المسموح بس هو اللي بياخد الهيدرين دول. أي أوريجن تاني مبياخدش
     access-control-allow-origin خالص، فالمتصفح بيرفض الطلب بنفسه. */
  if (ok) {
    h["access-control-allow-origin"] = origin;
    h["access-control-allow-credentials"] = "true";
  }
  return h;
}
const json = (obj, status = 200, extra = {}) =>
  new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extra } });
const html = (body) =>
  new Response(body, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-frame-options": "DENY", "referrer-policy": "no-referrer" } });

async function hmac(secret, data) {
  const key = await crypto.subtle.importKey("raw", enc(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(await crypto.subtle.sign("HMAC", key, enc(data)));
}
function eq(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let out = 0;
  for (let i = 0; i < a.length; i++) out |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return out === 0;
}
function cookieValue(req, name) {
  const raw = req.headers.get("cookie") || "";
  for (const part of raw.split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return "";
}
/* مفتاح توقيع الكوكي. لازم ييجي من سيكرت الـ Worker وبس: مفيش أي قيمة افتراضية،
   عشان لو النشر نسي `wrangler secret put SESSION_SECRET` الداشبورد يقفل
   بدل ما يبقى مفتوح لأي حد يعرف نص ثابت في الكود. */
const SESSION_SECRET_HELP =
  "kahk-orders: SESSION_SECRET is missing — every admin request is refused. " +
  "Set it with: npx wrangler secret put SESSION_SECRET";
function sessionSecret(env) {
  const s = env && env.SESSION_SECRET;
  return typeof s === "string" ? s.trim() : "";
}
async function authed(req, env) {
  const secret = sessionSecret(env);
  if (!secret) { console.error(SESSION_SECRET_HELP); return false; }
  const tok = cookieValue(req, "kahk_admin");
  if (!tok || !tok.includes(".")) return false;
  const [exp, sig] = tok.split(".");
  const n = Number(exp);
  if (!n || n < Date.now()) return false;
  return eq(sig, await hmac(secret, "admin:" + exp));
}
const setCookie = (val, maxAge) =>
  `kahk_admin=${encodeURIComponent(val)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;

function clean(v, max) {
  return String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);
}
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

async function createOrder(req, env, h, ctx) {
  let body;
  try { body = await req.json(); } catch (e) { return json({ error: "bad_json" }, 400, h); }

  const name = clean(body.name, 80);
  const phone = clean(body.phone, 20).replace(/\D/g, "");
  const address = clean(body.address, 400);
  const notes = clean(body.notes, 400);
  const payment = ["cash", "instapay", "vodafone"].includes(body.payment) ? body.payment : "";
  const items = Array.isArray(body.items) ? body.items.slice(0, 30) : [];

  if (name.length < 2) return json({ error: "name" }, 400, h);
  if (!/^01[0125]\d{8}$/.test(phone)) return json({ error: "phone" }, 400, h);
  if (address.length < 8) return json({ error: "address" }, 400, h);
  if (!payment) return json({ error: "payment" }, 400, h);
  if (!items.length) return json({ error: "items" }, 400, h);

  let shot = null;
  if (payment !== "cash") {
    if (typeof body.shot !== "string" || !/^data:image\/(jpeg|png|webp);base64,/.test(body.shot)) {
      return json({ error: "shot" }, 400, h);
    }
    if (body.shot.length > 900000) return json({ error: "shot_too_big" }, 413, h);
    shot = body.shot;
  }

  const ts = Date.now();
  const id = "k" + ts.toString(36) + Math.random().toString(36).slice(2, 6);
  const code = String(ts).slice(-6);

  await env.DB.prepare(
    `INSERT INTO orders (id,code,ts,name,phone,address,notes,items,weight,subtotal,pct,discount,total,payment,payment_label,status,fee,shot,updated)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'new',0,?,?)`
  ).bind(
    id, code, ts, name, phone, address, notes, JSON.stringify(items),
    num(body.weightKg), num(body.subtotal), num(body.discountPct), num(body.discount), num(body.total),
    payment, clean(body.paymentLabel, 40), shot, ts
  ).run();

  // تنبيه الموبايل: push لكل الأجهزة المسجلة (من غير ما نستنى الرد)
  try { if (ctx && ctx.waitUntil) ctx.waitUntil(pushAll(env).catch(() => {})); } catch (e) {}

  return json({ ok: true, id, code }, 200, h);
}

async function login(req, env, h) {
  const ip = req.headers.get("cf-connecting-ip") || "local";
  const rlKey = `fail:${ip}`;
  let fails = 0;
  try { fails = Number(await env.DB.prepare("SELECT count FROM loginfail WHERE k = ?").bind(rlKey).first("count")) || 0; } catch (e) {}
  if (fails >= 12) return json({ error: "too_many" }, 429, h);

  const secret = sessionSecret(env);
  if (!secret) {
    console.error(SESSION_SECRET_HELP);
    return json({ error: "server_config" }, 503, h);
  }

  let body;
  try { body = await req.json(); } catch (e) { return json({ error: "bad_json" }, 400, h); }
  const pass = String(body.password || "");
  if (!env.ADMIN_PASSWORD || !eq(pass, env.ADMIN_PASSWORD)) {
    try {
      await env.DB.prepare("INSERT INTO loginfail (k,count) VALUES (?,1) ON CONFLICT(k) DO UPDATE SET count = count + 1").bind(rlKey).run();
    } catch (e) {}
    return json({ error: "bad_password" }, 401, h);
  }
  try { await env.DB.prepare("DELETE FROM loginfail WHERE k = ?").bind(rlKey).run(); } catch (e) {}
  const exp = Date.now() + 30 * 24 * 3600 * 1000;
  const sig = await hmac(secret, "admin:" + exp);
  return json({ ok: true }, 200, { ...h, "set-cookie": setCookie(exp + "." + sig, 30 * 24 * 3600) });
}

async function listOrders(req, env, h) {
  if (!(await authed(req, env))) return json({ error: "auth" }, 401, h);
  const url = new URL(req.url);
  const status = url.searchParams.get("status") || "all";
  const limit = Math.min(200, Number(url.searchParams.get("limit")) || 120);
  let q = `SELECT id,code,ts,name,phone,address,notes,items,weight,subtotal,pct,discount,total,payment,payment_label,status,fee,updated,
                  (shot IS NOT NULL) AS hasShot FROM orders`;
  const args = [];
  if (["new", "accepted", "rejected", "done"].includes(status)) { q += " WHERE status = ?"; args.push(status); }
  q += " ORDER BY ts DESC LIMIT " + limit;
  const { results } = await env.DB.prepare(q).bind(...args).all();
  const counts = await env.DB.prepare("SELECT status, count(*) AS n FROM orders GROUP BY status").all();
  return json({ ok: true, orders: results || [], counts: counts.results || [] }, 200, h);
}

async function setStatus(req, env, h, id) {
  if (!(await authed(req, env))) return json({ error: "auth" }, 401, h);
  let body;
  try { body = await req.json(); } catch (e) { return json({ error: "bad_json" }, 400, h); }
  const status = body.status;
  if (!["new", "accepted", "rejected", "done"].includes(status)) return json({ error: "status" }, 400, h);
  const fee = body.fee == null ? null : num(body.fee);
  if (fee == null) {
    await env.DB.prepare("UPDATE orders SET status = ?, updated = ? WHERE id = ?").bind(status, Date.now(), id).run();
  } else {
    await env.DB.prepare("UPDATE orders SET status = ?, fee = ?, updated = ? WHERE id = ?").bind(status, fee, Date.now(), id).run();
  }
  return json({ ok: true }, 200, h);
}

async function getShot(req, env, h, id) {
  if (!(await authed(req, env))) return json({ error: "auth" }, 401, h);
  const row = await env.DB.prepare("SELECT shot FROM orders WHERE id = ?").bind(id).first();
  if (!row || !row.shot) return json({ error: "none" }, 404, h);
  return json({ ok: true, shot: row.shot }, 200, h);
}


/* ================= الأسعار ================= */
/* المتجر بيقرا الأسعار من هنا، فالتعديل من الداشبورد بيظهر من غير نشر.
   القراءة مفتوحة زي إنشاء الطلب؛ الكتابة بجلسة الأدمن بس. */
async function catalog(env, h) {
  const products = await env.DB.prepare("SELECT id, name, price_per_kg FROM products ORDER BY position, id").all();
  const tiers = await env.DB.prepare("SELECT kg, pct FROM tiers ORDER BY kg").all();
  return json({
    ok: true,
    products: (products.results || []).map((r) => ({ id: r.id, name: r.name, pricePerKg: Number(r.price_per_kg) })),
    tiers: (tiers.results || []).map((r) => ({ kg: Number(r.kg), pct: Number(r.pct) }))
  }, 200, h);
}

async function savePricing(req, env, h) {
  if (!(await authed(req, env))) return json({ error: "auth" }, 401, h);
  let body;
  try { body = await req.json(); } catch (e) { return json({ error: "bad_json" }, 400, h); }

  const sentProducts = Array.isArray(body.products) ? body.products : [];
  const sentTiers = Array.isArray(body.tiers) ? body.tiers : [];
  if (!sentProducts.length) return json({ error: "products" }, 400, h);
  if (!sentTiers.length) return json({ error: "tiers" }, 400, h);

  const priceRows = [];
  for (const p of sentProducts) {
    const id = clean(p && p.id, 40);
    const price = Number(p && p.pricePerKg);
    if (!/^[a-z0-9-]+$/.test(id)) return json({ error: "product_id" }, 400, h);
    if (!Number.isFinite(price) || price <= 0 || price > 100000) return json({ error: "price" }, 400, h);
    priceRows.push({ id: id, price: Math.round(price * 100) / 100 });
  }
  const tierRows = [];
  for (const t of sentTiers) {
    const kg = Number(t && t.kg);
    const pct = Number(t && t.pct);
    if (!Number.isFinite(kg) || kg <= 0 || kg > 200) return json({ error: "tier_kg" }, 400, h);
    if (!Number.isFinite(pct) || pct < 0 || pct > 90) return json({ error: "tier_pct" }, 400, h);
    tierRows.push({ kg: kg, pct: Math.round(pct * 100) / 100 });
  }

  const ts = Date.now();
  const stmts = priceRows.map((r) =>
    env.DB.prepare("UPDATE products SET price_per_kg = ?, updated = ? WHERE id = ?").bind(r.price, ts, r.id));
  tierRows.forEach((r) => stmts.push(
    env.DB.prepare("UPDATE tiers SET pct = ?, updated = ? WHERE kg = ?").bind(r.pct, ts, r.kg)));
  const results = await env.DB.batch(stmts);

  /* صنف أو وزن مش موجود في الداتابيز بيعدي من غير ما يتعدل، فبنرجع خطأ
     بدل ما نقول "اتحفظ" والتغيير ناقص. */
  const missed = (results || []).filter((r) => !r || !r.meta || Number(r.meta.changes) !== 1).length;
  if (missed) return json({ error: "unknown_row", missed: missed }, 409, h);

  return catalog(env, h);
}


/* ================= إشعارات الموبايل (Web Push من غير محتوى) ================= */

const SW_JS = `
self.addEventListener('install', function (e) { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener('push', function (e) {
  e.waitUntil((async function () {
    var n = null;
    try {
      var r = await fetch('/api/orders?status=new', { credentials: 'include' });
      if (r.ok) { var j = await r.json(); n = (j.orders || []).length; }
    } catch (err) {}
    var body = n ? ('عندك ' + n + ' طلب جديد مستني الرد') : 'فيه طلب جديد على كحكتنا';
    await self.registration.showNotification('طلب جديد — كحكتنا', {
      body: body,
      tag: 'kahk-order',
      renotify: true,
      requireInteraction: true,
      vibrate: [300, 120, 300, 120, 500],
      silent: false,
      dir: 'rtl',
      lang: 'ar',
      data: { url: '/admin' }
    });
  })());
});
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) { if (list[i].url.indexOf('/admin') >= 0) return list[i].focus(); }
    return self.clients.openWindow('/admin');
  }));
});
`;

function derToRaw(sig) {
  const b = new Uint8Array(sig);
  if (b.length === 64) return b;
  if (b[0] !== 0x30) return b;
  let i = 2;
  if (b[1] & 0x80) i = 2 + (b[1] & 0x7f);
  if (b[i] !== 0x02) return b;
  const rlen = b[i + 1]; const r = b.slice(i + 2, i + 2 + rlen);
  let j = i + 2 + rlen;
  if (b[j] !== 0x02) return b;
  const slen = b[j + 1]; const ss = b.slice(j + 2, j + 2 + slen);
  const out = new Uint8Array(64);
  out.set(r.slice(r.length > 32 ? r.length - 32 : 0), 32 - Math.min(32, r.length));
  out.set(ss.slice(ss.length > 32 ? ss.length - 32 : 0), 64 - Math.min(32, ss.length));
  return out;
}

async function vapidToken(env, endpoint) {
  const aud = new URL(endpoint).origin;
  const header = { typ: "JWT", alg: "ES256" };
  const payload = { aud: aud, exp: Math.floor(Date.now() / 1000) + 6 * 3600, sub: env.VAPID_SUB || "mailto:admin@example.com" };
  const data = b64url(enc(JSON.stringify(header))) + "." + b64url(enc(JSON.stringify(payload)));
  const jwk = JSON.parse(env.VAPID_JWK);
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const raw = derToRaw(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc(data)));
  return data + "." + b64url(raw);
}

async function pushAll(env, only) {
  if (!env.VAPID_JWK || !env.VAPID_PUBLIC) return { sent: 0, skipped: "no_keys" };
  let rows = [];
  try {
    const q = only
      ? await env.DB.prepare("SELECT endpoint FROM push_subs WHERE endpoint = ?").bind(only).all()
      : await env.DB.prepare("SELECT endpoint FROM push_subs").all();
    rows = q.results || [];
  } catch (e) { return { sent: 0, error: "db" }; }

  let sent = 0, dead = 0;
  for (const row of rows) {
    try {
      const jwt = await vapidToken(env, row.endpoint);
      const res = await fetch(row.endpoint, {
        method: "POST",
        headers: {
          Authorization: "vapid t=" + jwt + ", k=" + env.VAPID_PUBLIC,
          TTL: "86400",
          Urgency: "high",
          "Content-Length": "0"
        }
      });
      if (res.status === 404 || res.status === 410) {
        dead++;
        await env.DB.prepare("DELETE FROM push_subs WHERE endpoint = ?").bind(row.endpoint).run();
      } else if (res.status >= 200 && res.status < 300) {
        sent++;
      }
    } catch (e) {}
  }
  return { sent: sent, dead: dead, total: rows.length };
}

async function pushSub(req, env, h) {
  if (!(await authed(req, env))) return json({ error: "auth" }, 401, h);
  let body;
  try { body = await req.json(); } catch (e) { return json({ error: "bad_json" }, 400, h); }
  const ep = String(body.endpoint || "");
  if (!/^https:\/\//.test(ep) || ep.length > 900) return json({ error: "endpoint" }, 400, h);
  await env.DB.prepare("INSERT INTO push_subs (endpoint,ua,created) VALUES (?,?,?) ON CONFLICT(endpoint) DO NOTHING")
    .bind(ep, clean(req.headers.get("user-agent"), 120), Date.now()).run();
  const n = await env.DB.prepare("SELECT count(*) AS n FROM push_subs").first("n");
  return json({ ok: true, devices: Number(n) || 0 }, 200, h);
}

async function pushDel(req, env, h) {
  if (!(await authed(req, env))) return json({ error: "auth" }, 401, h);
  let body;
  try { body = await req.json(); } catch (e) { return json({ error: "bad_json" }, 400, h); }
  const ep = String(body.endpoint || "");
  if (ep) await env.DB.prepare("DELETE FROM push_subs WHERE endpoint = ?").bind(ep).run();
  const n = await env.DB.prepare("SELECT count(*) AS n FROM push_subs").first("n");
  return json({ ok: true, devices: Number(n) || 0 }, 200, h);
}

async function pushTest(req, env, h) {
  if (!(await authed(req, env))) return json({ error: "auth" }, 401, h);
  const r = await pushAll(env);
  return json({ ok: true, result: r }, 200, h);
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const h = cors(req.headers.get("Origin") || "");
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
    try {
      if (url.pathname === "/api/order" && req.method === "POST") return await createOrder(req, env, h, ctx);
      if (url.pathname === "/api/login" && req.method === "POST") return await login(req, env, h);
      if (url.pathname === "/api/logout" && req.method === "POST")
        return json({ ok: true }, 200, { ...h, "set-cookie": setCookie("", 0) });
      if (url.pathname === "/api/orders" && req.method === "GET") return await listOrders(req, env, h);
      if (url.pathname === "/api/catalog" && req.method === "GET") return await catalog(env, h);
      if (url.pathname === "/api/admin/pricing" && req.method === "POST") return await savePricing(req, env, h);
      const m = url.pathname.match(/^\/api\/orders\/([A-Za-z0-9_-]+)(\/status|\/shot)?$/);
      if (m && m[2] === "/status" && req.method === "POST") return await setStatus(req, env, h, m[1]);
      if (m && m[2] === "/shot" && req.method === "GET") return await getShot(req, env, h, m[1]);
      if (url.pathname === "/sw.js") return new Response(SW_JS, { headers: { "content-type": "application/javascript; charset=utf-8", "cache-control": "no-cache", "service-worker-allowed": "/" } });
      if (url.pathname === "/api/push/key") return json({ ok: true, key: env.VAPID_PUBLIC || "" }, 200, h);
      if (url.pathname === "/api/push/sub" && req.method === "POST") return await pushSub(req, env, h);
      if (url.pathname === "/api/push/del" && req.method === "POST") return await pushDel(req, env, h);
      if (url.pathname === "/api/push/test" && req.method === "POST") return await pushTest(req, env, h);
      if (url.pathname === "/" || url.pathname === "/admin" || url.pathname === "/admin/") return html(adminHtml);
      if (url.pathname === "/health") return json({ ok: true }, 200, h);
      return json({ error: "not_found" }, 404, h);
    } catch (e) {
      /* التفاصيل في اللوج بس — مش في الرد، عشان أخطاء الداتابيز متتسرّبش للعميل */
      console.error("kahk-orders:", (e && e.stack) || e);
      return json({ error: "server" }, 500, h);
    }
  }
};
