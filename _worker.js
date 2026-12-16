// Cloudflare Pages (advanced mode). Semua rahasia ada di environment, tidak pernah dikirim ke browser.
// Secrets: GAS_URL, GAS_TOKEN, ADMIN_USER, ADMIN_PASSWORD, SESSION_SECRET
// Opsional: PUBLIC_NAMES = "penuh" (default: nama disamarkan di halaman utama)

const SESSION_HOURS = 8;
const WRITE_ACTIONS = new Set([
  'addSetoran', 'editSetoran', 'deleteSetoran', 'addSiswa', 'editSiswa', 'deleteSiswa', 'importSiswa',
  'addBelanja', 'editBelanja', 'deleteBelanja', 'addDokumentasi', 'uploadLaporan', 'migrasiLog', 'getFile',
]);
const fails = new Map(); // pembatas percobaan login (per instance)
const enc = new TextEncoder();

const SECURITY = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(self), geolocation=(self), microphone=()',
};

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...SECURITY, ...headers },
  });
}
const fail = (error, status = 400) => json({ success: false, error }, status);

async function hmac(secret, text) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(text));
  return btoa(String.fromCharCode(...new Uint8Array(sig))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
async function same(a, b, secret) {
  const [x, y] = await Promise.all([hmac(secret, a), hmac(secret, b)]);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return diff === 0;
}
// Tanda tangan sesi ikut password: ganti password = semua sesi lama gugur
const key = env => env.SESSION_SECRET + '|' + env.ADMIN_PASSWORD;

async function session(request, env) {
  const m = (request.headers.get('Cookie') || '').match(/(?:^|;\s*)sesi=(\d+)\.([\w-]+)/);
  if (!m || Number(m[1]) < Date.now()) return null;
  return (await same(m[2], await hmac(key(env), m[1]), env.SESSION_SECRET)) ? { user: env.ADMIN_USER } : null;
}
const cookie = (value, maxAge) => `sesi=${value}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${maxAge}`;

async function gas(env, action, payload, extra = {}) {
  const res = await fetch(env.GAS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ token: env.GAS_TOKEN, action, payload, ...extra }),
  });
  const text = await res.text();
  try { return JSON.parse(text); } catch { throw new Error('Apps Script tidak membalas dengan benar. Periksa GAS_URL dan izin deployment.'); }
}

const samarkan = nama => nama.split(/\s+/).map((w, i) => (i ? w[0] + '***' : w)).join(' ');

function publicView(d, env) {
  const count = {};
  d.riwayat.forEach(r => { count[r.nis] = (count[r.nis] || 0) + 1; });
  return {
    siswa: d.siswa.map(s => ({
      nama: env.PUBLIC_NAMES === 'penuh' ? s.nama : samarkan(s.nama),
      gender: s.gender, nominal: s.nominal, kali: count[s.nis] || 0,
    })),
    riwayat: d.riwayat.map(r => ({ waktu: r.waktu, nominal: r.nominal })),
    keluar: d.keluar.map(k => ({ waktu: k.waktu, keperluan: k.keperluan, nominal: k.nominal })),
  };
}

async function api(request, env, url) {
  const missing = ['GAS_URL', 'GAS_TOKEN', 'ADMIN_USER', 'ADMIN_PASSWORD', 'SESSION_SECRET'].filter(k => !env[k]);
  if (missing.length) return fail('Secret Cloudflare belum diisi: ' + missing.join(', '), 500);
  const path = url.pathname.slice(5);
  const post = request.method === 'POST';
  if (post) {
    const origin = request.headers.get('Origin');
    if (origin && origin !== url.origin) return fail('Asal permintaan ditolak', 403);
    if (Number(request.headers.get('Content-Length') || 0) > 8e6) return fail('Data terlalu besar', 413);
  }

  if (path === 'public' && !post) {
    const r = await gas(env, 'read');
    return r.success ? json({ success: true, data: publicView(r.data, env) }) : fail('Data belum bisa dimuat', 502);
  }

  if (path === 'login' && post) {
    const ip = request.headers.get('CF-Connecting-IP') || '-';
    const f = fails.get(ip);
    if (f && f.n >= 5 && Date.now() - f.t < 15 * 60e3) return fail('Terlalu banyak percobaan. Coba lagi 15 menit.', 429);
    const b = await request.json().catch(() => ({}));
    const okUser = await same(String(b.user || ''), env.ADMIN_USER, env.SESSION_SECRET);
    const okPass = await same(String(b.pass || ''), env.ADMIN_PASSWORD, env.SESSION_SECRET);
    if (!(okUser && okPass)) {
      fails.set(ip, { n: (f && Date.now() - f.t < 15 * 60e3 ? f.n : 0) + 1, t: Date.now() });
      return fail('Username atau password salah', 401);
    }
    fails.delete(ip);
    const exp = Date.now() + SESSION_HOURS * 3600e3;
    return json({ success: true }, 200, { 'Set-Cookie': cookie(`${exp}.${await hmac(key(env), String(exp))}`, SESSION_HOURS * 3600) });
  }
  if (path === 'logout' && post) return json({ success: true }, 200, { 'Set-Cookie': cookie('', 0) });

  const user = await session(request, env);
  if (!user) return fail('Silakan login', 401);

  if (path === 'data' && !post) {
    const r = await gas(env, 'read');
    return json(r, r.success ? 200 : 502);
  }
  if (path === 'geocode' && !post) {
    const lat = Number(url.searchParams.get('lat')), lon = Number(url.searchParams.get('lon'));
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return fail('Koordinat tidak valid');
    const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&accept-language=id&lat=${lat}&lon=${lon}`,
      { headers: { 'User-Agent': `KasSekolah/1.0 (${url.origin})` } });
    if (!res.ok) return fail('Nama tempat tidak bisa diambil', 502);
    return json({ success: true, tempat: (await res.json()).display_name || '' });
  }
  if (path === 'action' && post) {
    const b = await request.json().catch(() => null);
    if (!b || !WRITE_ACTIONS.has(b.action)) return fail('Permintaan tidak dikenal');
    const r = await gas(env, b.action, b.payload, { admin: user.user, requestId: String(b.requestId || '') });
    return json(r, r.success ? 200 : 400);
  }
  return fail('Tidak ditemukan', 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      try { return await api(request, env, url); } catch (e) { return fail(e.message || 'Kesalahan server', 502); }
    }
    const res = await env.ASSETS.fetch(request);
    const out = new Response(res.body, res);
    Object.entries(SECURITY).forEach(([k, v]) => out.headers.set(k, v));
    return out;
  },
};
