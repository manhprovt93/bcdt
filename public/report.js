const MONEY = ['kids', 'posGames', 'atm', 'playmoreLuckybox', 'massager', 'depositEvent', 'refundDepositEvent', 'card', 'vietqr', 'vnpay', 'cash'];
let maxEdits = 3, busy = false, loadedKey = '', dirty = false, editCount = 0, exists = false, seq = 0, monthSeq = 0, images = [];

const parseMoney = (s) => {
  const t = String(s || '').replace(/[^\d-]/g, '');
  return Number(t) || 0;
};
const key = () => $('center').value + '|' + $('date').value;

function calc() {
  const v = Object.fromEntries(MONEY.map((k) => [k, parseMoney($(k).value)]));
  const i = v.kids + v.posGames + v.atm + v.playmoreLuckybox + v.massager + v.refundDepositEvent;
  const ii = v.card + v.vietqr + v.vnpay + v.cash;
  $('totalI').textContent = nf.format(i);
  $('totalII').textContent = nf.format(ii);
  $('diff').textContent = nf.format(ii - i);
  $('diff').style.color = ii === i ? '' : 'var(--bad)';
}

// Chỉ cho gửi khi dữ liệu trên form đúng là của trung tâm + ngày đang chọn
function lock() {
  const loaded = loadedKey === key();
  const full = exists && editCount >= maxEdits;
  $('form').disabled = busy || !loaded;
  $('btnSave').disabled = busy || !loaded || full;
  $('btnSave').textContent = full ? 'Đã hết lượt sửa' : exists ? 'Lưu sửa đổi' : 'Gửi báo cáo';
  ['center', 'date', 'btnLoad'].forEach((id) => ($(id).disabled = busy));
}

function fill(res) {
  const r = res.report || {};
  MONEY.forEach((k) => ($(k).value = r[k] ? nf.format(r[k]) : ''));
  $('note').value = r.note || '';
  images = r.images || [];
  $('gallery').innerHTML = images.length
    ? images.map((img, i) => `<button type="button" class="thumb" data-i="${i}"><img src="${driveImg(img, 300)}" alt="${esc(img.name)}" loading="lazy"></button>`).join('')
    : '<span class="desc">Chưa có ảnh.</span>';
  exists = !!res.exists;
  editCount = res.editCount || 0;
  $('files').value = '';
  $('picked').textContent = '';
  $('meta').innerHTML = !res.report ? '' : (exists
    ? `<span class="tag ok">Đã gửi</span><span class="tag">Đã sửa ${editCount}/${maxEdits}</span><span class="tag">Cập nhật ${esc(res.updatedAt)}</span>`
    : '<span class="tag">Chưa gửi</span>')
    + (r.ktNote ? `<span class="tag ${isMatch(r.ktNote) ? 'ok' : 'bad'}">KT: ${esc(diffText(r.ktNote) || 'Khớp')}</span>` : '');
  dirty = false;
  calc();
}

async function loadReport(doneMessage) {
  const center = $('center').value, dateStr = $('date').value;
  const mine = ++seq;
  loadedKey = '';
  fill({});
  if (!center || !dateStr) { lock(); return setStatus('Chọn trung tâm và ngày.', 'err'); }
  busy = true; lock();
  setStatus('Đang tải…');
  const res = await api('getReport', { center, dateStr });
  if (mine !== seq) return;
  busy = false;
  if (res.ok) {
    loadedKey = center + '|' + dateStr;
    fill(res);
    setStatus(doneMessage || (res.exists ? 'Đã tải báo cáo ngày này.' : 'Chưa có báo cáo ngày này, bạn nhập mới.'), 'ok');
  } else setStatus(res.message, 'err');
  lock();
}

async function loadMonth() {
  const center = $('center').value, month = $('month').value;
  if (!center || !month) return;
  const mine = ++monthSeq;
  $('monthList').innerHTML = '<p class="desc">Đang tải…</p>';
  const res = await api('getMonthSummary', { center, month });
  if (mine !== monthSeq) return;
  if (!res.ok) return void ($('monthList').innerHTML = `<p class="desc">${esc(res.message)}</p>`);
  $('monthList').innerHTML = res.rows.length
    ? res.rows.map((r) => `<button type="button" class="mRow" data-date="${esc(r.dateKey)}"><b>${esc(r.dateKey.slice(8))}</b><span>${nf.format(r.totalDT)}</span>${
      r.ktNote ? `<span class="tag ${isMatch(r.ktNote) ? 'ok' : 'bad'}" title="${esc(r.ktNote)}">${esc(diffText(r.ktNote) || 'Khớp')}</span>` : '<span class="tag">—</span>'}</button>`).join('')
    : '<p class="desc">Chưa có dữ liệu tháng này.</p>';
}

/** Đổi trung tâm/ngày: hỏi trước nếu đang nhập dở */
function change(center, date) {
  const [oldCenter, oldDate] = loadedKey.split('|');
  if (dirty && loadedKey && !confirm('Dữ liệu chưa gửi sẽ bị mất. Tiếp tục?')) {
    $('center').value = oldCenter;
    $('date').value = oldDate;
    return;
  }
  const centerChanged = center !== oldCenter;
  $('center').value = center;
  $('date').value = date;
  loadReport();
  if (centerChanged) loadMonth();
}

async function compress(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, 1200 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * scale);
    c.height = Math.round(img.naturalHeight * scale);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return { dataBase64: c.toDataURL('image/jpeg', 0.75).split(',')[1] };
  } catch {
    throw new Error(`Không đọc được ảnh "${file.name}". Hãy chọn ảnh JPG hoặc PNG.`);
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function save() {
  if (busy || loadedKey !== key()) return;
  const list = [...$('files').files];
  if (list.length > 10) return setStatus('Mỗi lần gửi tối đa 10 ảnh.', 'err');
  const body = { center: $('center').value, dateStr: $('date').value, note: $('note').value.trim() };
  MONEY.forEach((k) => (body[k] = parseMoney($(k).value)));
  busy = true; lock();
  try {
    body.files = [];
    for (let i = 0; i < list.length; i++) {
      setStatus(`Đang nén ảnh ${i + 1}/${list.length}…`);
      body.files.push(await compress(list[i]));
    }
  } catch (e) {
    busy = false; lock();
    return setStatus(e.message, 'err');
  }
  setStatus('Đang gửi, vui lòng không đóng trang…');
  const res = await api('saveReport', body);
  busy = false;
  if (!res.ok) { lock(); return setStatus(res.message, 'err'); }
  dirty = false;
  await loadReport(res.message);
  loadMonth();
}

$('date').value = todayISO();
$('month').value = todayISO().slice(0, 7);
$('center').addEventListener('change', () => change($('center').value, $('date').value));
$('date').addEventListener('change', () => change($('center').value, $('date').value));
$('month').addEventListener('change', loadMonth);
$('btnLoad').addEventListener('click', () => {
  if (dirty && !confirm('Dữ liệu chưa gửi sẽ bị mất. Tải lại?')) return;
  loadReport();
  loadMonth();
});
$('btnSave').addEventListener('click', save);
$('form').addEventListener('input', (e) => {
  dirty = true;
  if (e.target.classList.contains('money')) calc();
});
$('form').addEventListener('focusout', (e) => {
  if (e.target.classList.contains('money')) {
    const n = parseMoney(e.target.value);
    e.target.value = n ? nf.format(n) : '';
  }
});
$('files').addEventListener('change', () => ($('picked').textContent = $('files').files.length ? `Đã chọn ${$('files').files.length} ảnh, chưa gửi.` : ''));
$('gallery').addEventListener('click', (e) => {
  const b = e.target.closest('[data-i]');
  if (b) openViewer(images, Number(b.dataset.i));
});
$('monthList').addEventListener('click', (e) => {
  const b = e.target.closest('[data-date]');
  if (b && !busy) { change($('center').value, b.dataset.date); $('status').scrollIntoView({ block: 'nearest' }); }
});
$('monthToggle').addEventListener('click', () => $('monthToggle').setAttribute('aria-expanded', $('side').classList.toggle('open')));
window.addEventListener('beforeunload', (e) => { if (dirty) e.preventDefault(); });

start((boot) => {
  // Như bản cũ: tài khoản quản lý từ 3 trung tâm trở lên vào thẳng Dashboard
  if (boot.centers.length >= 3 && new URLSearchParams(location.search).get('view') !== 'report') return location.replace('/dashboard');
  maxEdits = boot.maxEdits;
  $('toDash').hidden = boot.centers.length < 2;
  $('center').innerHTML = boot.centers.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
  loadReport();
  loadMonth();
});
