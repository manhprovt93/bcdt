let rows = [], prevRows = [], prevKey = '', loadedDate = '', ktRow = null, seq = 0;

const n = (v) => Number(v || 0);
// Giữ đúng cách tính cột "Tổng DT" của dashboard cũ (= Tổng I)
const total = (r) => n(r.kids) + n(r.posGames) + n(r.atm) + n(r.playmoreLuckybox) + n(r.massager) + n(r.refundDepositEvent);
const sum = (list, f) => list.reduce((a, r) => a + f(r), 0);
const cell = (v) => (v ? nf.format(v) : '');
const COLS = [
  ['Kids', (r) => n(r.kids)], ['Games', (r) => n(r.posGames)], ['ATM', (r) => n(r.atm)],
  ['Máy khác', (r) => n(r.playmoreLuckybox)], ['Ghế', (r) => n(r.massager)],
  ['Cọc', (r) => Math.abs(n(r.depositEvent))], ['Trừ cọc', (r) => -Math.abs(n(r.refundDepositEvent))],
  ['Cà thẻ', (r) => n(r.card)], ['VietQR', (r) => n(r.vietqr)], ['VNPAY', (r) => n(r.vnpay)], ['Tiền mặt', (r) => n(r.cash)],
];

function filtered() {
  const s = $('fStatus').value, k = $('fKT').value;
  return rows.filter((r) => {
    if (s === 'miss' && r.exists) return false;
    if (s === 'sent' && !r.exists) return false;
    if (k === 'match') return isMatch(r.ktNote);
    if (k === 'diff') return !!r.ktNote && !isMatch(r.ktNote);
    if (k === 'none') return !r.ktNote;
    return true;
  });
}

function renderStats() {
  const now = sum(rows, total), before = sum(prevRows, total), d = now - before;
  const pct = before ? ` (${d >= 0 ? '+' : '−'}${Math.abs((d / before) * 100).toFixed(1).replace('.', ',')}%)` : '';
  const stat = (label, value, color = '') => `<div class="box"><span>${label}</span><b style="color:${color}">${value}</b></div>`;
  $('stats').innerHTML = !loadedDate ? '' :
    stat('Chưa gửi', `${rows.filter((r) => !r.exists).length}/${rows.length}`, 'var(--bad)')
    + stat('Tổng DT', nf.format(now))
    + stat(`So với ${prevKey.split('-').reverse().join('/')}`, (d > 0 ? '+' : d < 0 ? '−' : '') + nf.format(Math.abs(d)) + pct, d > 0 ? 'var(--ok)' : d < 0 ? 'var(--bad)' : '')
    + stat('Kids', nf.format(sum(rows, (r) => n(r.kids))))
    + stat('Games', nf.format(sum(rows, (r) => n(r.posGames))))
    + stat('ATM', nf.format(sum(rows, (r) => n(r.atm))))
    + stat('Ghế', nf.format(sum(rows, (r) => n(r.massager))));
}

const buttons = (r, i) =>
  (r.images.length ? `<button data-act="img" data-i="${i}">Ảnh (${r.images.length})</button>` : '')
  + (r.note ? `<button data-act="note" data-i="${i}">Ghi chú</button>` : '');

function render() {
  renderStats();
  const list = filtered();
  $('thead').innerHTML = `<tr><th>Trung tâm</th><th class="c">KT</th><th class="c">Chênh lệch</th><th>Tổng DT</th>${COLS.map((c) => `<th>${c[0]}</th>`).join('')}<th class="c">Ảnh / Ghi chú</th><th class="c">Trạng thái</th></tr>`;
  $('tbody').innerHTML = list.map((r) => {
    const i = rows.indexOf(r);
    return `<tr><td title="${esc(r.center)}"><b>${esc(r.center)}</b></td>
      <td class="c">${r.exists ? `<button data-act="kt" data-i="${i}" title="Sửa KT ghi chú">${ktTag(r.ktNote)}</button>` : '—'}</td>
      <td class="l">${esc(diffText(r.ktNote)) || '—'}</td>
      <td><b>${nf.format(total(r))}</b></td>${COLS.map((c) => `<td>${cell(c[1](r))}</td>`).join('')}
      <td class="c">${buttons(r, i) || '—'}</td>
      <td class="c"><span class="tag ${r.exists ? 'ok' : 'bad'}">${r.exists ? 'Đã gửi' : 'Chưa gửi'}</span></td></tr>`;
  }).join('') || `<tr><td colspan="${COLS.length + 6}">Không có trung tâm phù hợp.</td></tr>`;
  $('tfoot').innerHTML = `<tr><td>Tổng (${list.length})</td><td></td><td></td><td>${nf.format(sum(list, total))}</td>${COLS.map((c) => `<td>${cell(sum(list, c[1]))}</td>`).join('')}<td></td><td></td></tr>`;

  $('cards').innerHTML = list.map((r) => {
    const i = rows.indexOf(r);
    const details = COLS.filter((c) => c[1](r)).map((c) => `<div><dt>${c[0]}</dt><dd>${nf.format(c[1](r))}</dd></div>`).join('');
    return `<article class="card"><div class="cHead"><b>${esc(r.center)}</b><span class="tag ${r.exists ? 'ok' : 'bad'}">${r.exists ? 'Đã gửi' : 'Chưa gửi'}</span></div>
      ${r.exists ? `<div class="cTotal">${nf.format(total(r))}</div>
      <div>KT: ${ktTag(r.ktNote)} ${esc(diffText(r.ktNote))}</div>
      <dl>${details}</dl>
      <div class="cBtns"><button class="pri" data-act="kt" data-i="${i}">KT kiểm tra</button>${buttons(r, i)}</div>` : ''}</article>`;
  }).join('') || (loadedDate ? '<p class="desc">Không có trung tâm phù hợp.</p>' : '');
}

async function load() {
  const dateStr = $('date').value;
  if (!dateStr) return;
  const mine = ++seq;
  rows = []; prevRows = []; loadedDate = '';
  render();
  $('btnLoad').disabled = true;
  setStatus('Đang tải…');
  const res = await api('getDashboard', { dateStr });
  if (mine !== seq) return;
  $('btnLoad').disabled = false;
  if (!res.ok) return setStatus(res.message, 'err');
  loadedDate = res.dateKey;
  prevKey = res.prevKey;
  prevRows = res.prevRows;
  rows = res.rows.sort((a, b) => (b.exists - a.exists) || (total(b) - total(a)) || a.center.localeCompare(b.center, 'vi'));
  render();
  setStatus(`Đã tải báo cáo ngày ${loadedDate.split('-').reverse().join('/')}.`, 'ok');
}

function act(e) {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const r = rows[Number(b.dataset.i)];
  if (b.dataset.act === 'img') return openViewer(r.images, 0);
  if (b.dataset.act === 'note') {
    $('nTitle').textContent = `Ghi chú · ${r.center}`;
    $('nText').textContent = r.note;
    return $('noteDlg').showModal();
  }
  ktRow = r;
  $('ktTitle').textContent = `KT · ${r.center}`;
  $('ktSelect').value = !r.ktNote ? '' : isMatch(r.ktNote) ? 'Khớp' : 'Khác';
  $('ktInput').value = diffText(r.ktNote);
  $('ktDiffWrap').hidden = $('ktSelect').value !== 'Khác';
  $('ktMsg').textContent = 'Chỉ khi bấm Lưu mới ghi vào sheet.';
  $('ktDlg').showModal();
}

async function saveKT() {
  const row = ktRow, sel = $('ktSelect').value, text = $('ktInput').value.trim();
  if (sel === 'Khác' && !text) return void ($('ktMsg').textContent = 'Vui lòng nhập nội dung chênh lệch.');
  $('ktSave').disabled = true;
  $('ktMsg').textContent = 'Đang lưu…';
  const res = await api('updateKTNote', { dateStr: loadedDate, center: row.center, value: sel === 'Khác' ? 'Khác: ' + text : sel });
  $('ktSave').disabled = false;
  if (!res.ok) return void ($('ktMsg').textContent = res.message);
  row.ktNote = res.ktNote;
  $('ktDlg').close();
  render();
  setStatus(`Đã cập nhật KT cho ${row.center}.`, 'ok');
}

$('date').value = todayISO();
$('date').addEventListener('change', load);
$('btnLoad').addEventListener('click', load);
$('fStatus').addEventListener('change', render);
$('fKT').addEventListener('change', render);
$('tbody').addEventListener('click', act);
$('cards').addEventListener('click', act);
$('ktSelect').addEventListener('change', () => ($('ktDiffWrap').hidden = $('ktSelect').value !== 'Khác'));
$('ktSave').addEventListener('click', saveKT);
start(load);
