const SESSION_HOURS = 12;
const ACTIONS = ['bootstrap', 'getReport', 'saveReport', 'getMonthSummary', 'getDashboard', 'updateKTNote'];
const enc = new TextEncoder();
const dec = new TextDecoder();

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    try {
      return await handleApi(request, env, url);
    } catch (e) {
      console.error(e);
      return json({ ok: false, message: 'Lỗi máy chủ. Vui lòng thử lại.' }, 500);
    }
  },
};

async function handleApi(request, env, url) {
  const route = url.pathname.slice(5);
  if (route === 'config' && request.method === 'GET') return json({ ok: true, clientId: env.GOOGLE_CLIENT_ID });
  if (request.method !== 'POST') return json({ ok: false, message: 'Sai phương thức.' }, 405);
  if (request.headers.get('Origin') !== url.origin) return json({ ok: false, message: 'Nguồn không hợp lệ.' }, 403);
  if (!env.SESSION_SECRET || !env.API_SECRET) {
    return json({ ok: false, message: 'Chưa cấu hình SESSION_SECRET / API_SECRET trên Cloudflare.' }, 500);
  }

  if (route === 'logout') return json({ ok: true }, 200, cookie('', 0));

  let body;
  try { body = await request.json(); } catch { return json({ ok: false, message: 'Dữ liệu không hợp lệ.' }, 400); }

  if (route === 'login') {
    const email = await verifyGoogleToken(String(body.credential || ''), env.GOOGLE_CLIENT_ID);
    if (!email) return json({ ok: false, message: 'Đăng nhập Google không hợp lệ.' }, 401);
    const session = await signSession({ email, exp: Date.now() + SESSION_HOURS * 3600e3 }, env.SESSION_SECRET);
    return json({ ok: true, email }, 200, cookie(session, SESSION_HOURS * 3600));
  }

  if (!ACTIONS.includes(route)) return json({ ok: false, message: 'Không tìm thấy.' }, 404);
  const email = await readSession(request, env.SESSION_SECRET);
  if (!email) return json({ ok: false, message: 'Phiên đăng nhập đã hết hạn.' }, 401);

  const res = await fetch(env.APPS_SCRIPT_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ secret: env.API_SECRET, email, action: route, args: body }),
  });
  const text = await res.text();
  try {
    return json(JSON.parse(text));
  } catch {
    console.error('Apps Script không trả JSON', res.status, text.slice(0, 300));
    return json({ ok: false, message: 'Apps Script chưa phản hồi đúng. Kiểm tra deploy: Execute as "Me", Who has access "Anyone".' }, 502);
  }
}

function json(data, status = 200, setCookie) {
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
  if (setCookie) headers['Set-Cookie'] = setCookie;
  return new Response(JSON.stringify(data), { status, headers });
}
const cookie = (value, maxAge) => `bcdt_session=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;

const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

const hmacKey = (secret) => crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);

async function signSession(data, secret) {
  const payload = b64url(enc.encode(JSON.stringify(data)));
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(payload));
  return `${payload}.${b64url(sig)}`;
}

async function readSession(request, secret) {
  const m = (request.headers.get('Cookie') || '').match(/(?:^|;\s*)bcdt_session=([^;]+)/);
  if (!m) return null;
  try {
    const [payload, sig] = m[1].split('.');
    const valid = await crypto.subtle.verify('HMAC', await hmacKey(secret), unb64url(sig), enc.encode(payload));
    if (!valid) return null;
    const data = JSON.parse(dec.decode(unb64url(payload)));
    return data.exp > Date.now() ? data.email : null;
  } catch {
    return null;
  }
}

async function verifyGoogleToken(token, clientId) {
  try {
    const [h, p, s] = token.split('.');
    const header = JSON.parse(dec.decode(unb64url(h)));
    const claims = JSON.parse(dec.decode(unb64url(p)));
    if (header.alg !== 'RS256') return null;
    const res = await fetch('https://www.googleapis.com/oauth2/v3/certs', { cf: { cacheTtl: 3600, cacheEverything: true } });
    const jwk = (await res.json()).keys.find((k) => k.kid === header.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, unb64url(s), enc.encode(`${h}.${p}`));
    const issOk = claims.iss === 'https://accounts.google.com' || claims.iss === 'accounts.google.com';
    if (!valid || !issOk || claims.aud !== clientId || claims.exp * 1000 < Date.now() || claims.email_verified !== true) return null;
    return String(claims.email).toLowerCase();
  } catch {
    return null;
  }
}
