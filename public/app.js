/* Phần dùng chung: đăng nhập, gọi API, xem ảnh */
const $ = (id) => document.getElementById(id);
const nf = new Intl.NumberFormat('vi-VN');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const isMatch = (v) => /^khớp$/i.test(String(v || '').trim());
const diffText = (v) => (isMatch(v) ? '' : String(v || '').trim().replace(/^Khác\s*:\s*/i, ''));
const ktTag = (v) => !String(v || '').trim() ? '<span class="tag">Chưa chọn</span>'
  : isMatch(v) ? '<span class="tag ok">Khớp</span>' : '<span class="tag bad">Khác</span>';

function setStatus(msg, type = '') {
  const s = $('status');
  s.textContent = msg;
  s.className = 'status ' + type;
}

async function api(name, body = {}) {
  let res, data;
  try {
    res = await fetch('/api/' + name, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    data = await res.json();
  } catch {
    return { ok: false, message: 'Mất kết nối. Kiểm tra mạng rồi thử lại.' };
  }
  if (res.status === 401 && name !== 'login') showLogin('Phiên đăng nhập đã hết hạn.');
  return data;
}

let signedInEmail = '';
let onReady = null;

async function start(cb) {
  onReady = cb;
  const boot = await api('bootstrap');
  if (boot.ok) return ready(boot);
  showLogin(boot.message);
}

function ready(boot) {
  signedInEmail = boot.email;
  $('login').hidden = true;
  $('who').textContent = boot.email;
  onReady(boot);
}

let gisReady = false;
async function showLogin(message) {
  $('login').hidden = false;
  $('loginMsg').textContent = message || '';
  document.querySelectorAll('dialog[open]').forEach((d) => d.close());
  if (gisReady) return;
  gisReady = true;
  try {
    const cfg = await (await fetch('/api/config')).json();
    await new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    });
    google.accounts.id.initialize({ client_id: cfg.clientId, callback: onCredential });
    google.accounts.id.renderButton($('gbtn'), { theme: 'filled_blue', size: 'large', text: 'signin_with', locale: 'vi' });
  } catch {
    gisReady = false;
    $('loginMsg').textContent = 'Không tải được nút đăng nhập Google. Tải lại trang.';
  }
}

async function onCredential({ credential }) {
  $('loginMsg').textContent = 'Đang đăng nhập…';
  const res = await api('login', { credential });
  if (!res.ok) return void ($('loginMsg').textContent = res.message);
  // Đăng nhập lại cùng email: giữ nguyên dữ liệu đang nhập
  if (signedInEmail === res.email) return void ($('login').hidden = true);
  if (signedInEmail) return location.reload();
  const boot = await api('bootstrap');
  if (boot.ok) ready(boot);
  else $('loginMsg').textContent = boot.message;
}

async function logout() {
  await api('logout');
  location.href = '/';
}

/* ===== Xem ảnh: phóng to, xoay, kéo ===== */
const viewer = { list: [], i: 0, z: 1, x: 0, y: 0, r: 0, pts: new Map(), dist: 0 };
const driveImg = (img, size) => `https://drive.google.com/thumbnail?id=${encodeURIComponent(img.id)}&sz=w${size}`;

function applyView() {
  $('vImg').style.transform = `translate(${viewer.x}px,${viewer.y}px) scale(${viewer.z}) rotate(${viewer.r}deg)`;
}
function zoomBy(f) { viewer.z = Math.min(5, Math.max(0.5, viewer.z * f)); applyView(); }
function rotateBy(d) { viewer.r += d; applyView(); }
function resetView() { Object.assign(viewer, { z: 1, x: 0, y: 0, r: 0 }); applyView(); }

function showImage(i) {
  viewer.i = (i + viewer.list.length) % viewer.list.length;
  const img = viewer.list[viewer.i];
  $('vTitle').textContent = `${viewer.i + 1}/${viewer.list.length} · ${img.name || 'Ảnh'}`;
  $('vImg').src = driveImg(img, 2000);
  $('vDrive').href = `https://drive.google.com/file/d/${encodeURIComponent(img.id)}/view`;
  [...$('vStrip').children].forEach((b, n) => b.classList.toggle('on', n === viewer.i));
  resetView();
}

function openViewer(list, i = 0) {
  viewer.list = list;
  $('vStrip').innerHTML = list.map((img, n) => `<button onclick="showImage(${n})"><img src="${driveImg(img, 200)}" alt="Ảnh ${n + 1}"></button>`).join('');
  $('viewer').showModal();
  showImage(i);
}

document.addEventListener('DOMContentLoaded', () => {
  const st = $('stage');
  if (!st) return;
  st.addEventListener('pointerdown', (e) => { st.setPointerCapture(e.pointerId); viewer.pts.set(e.pointerId, e); viewer.dist = 0; });
  st.addEventListener('pointermove', (e) => {
    const prev = viewer.pts.get(e.pointerId);
    if (!prev) return;
    viewer.pts.set(e.pointerId, e);
    const p = [...viewer.pts.values()];
    if (p.length === 2) {
      const d = Math.hypot(p[0].clientX - p[1].clientX, p[0].clientY - p[1].clientY);
      if (viewer.dist) zoomBy(d / viewer.dist);
      viewer.dist = d;
    } else {
      viewer.x += e.clientX - prev.clientX;
      viewer.y += e.clientY - prev.clientY;
      applyView();
    }
  });
  const up = (e) => { viewer.pts.delete(e.pointerId); viewer.dist = 0; };
  st.addEventListener('pointerup', up);
  st.addEventListener('pointercancel', up);
  st.addEventListener('wheel', (e) => { e.preventDefault(); zoomBy(e.deltaY > 0 ? 0.85 : 1.18); }, { passive: false });
});
