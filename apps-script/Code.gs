/***************************************
 * Code.gs - API cho Cloudflare Worker (bcdt)
 * Script Properties bắt buộc: API_SECRET (giống secret trên Cloudflare)
 * Deploy: Execute as "Me" · Who has access "Anyone"
 ***************************************/
const CONFIG = {
  SHEET_AUTH: 'Phân Quyền',
  SHEET_DATA: 'Dữ Liệu',
  DRIVE_FOLDER_ID: '1DW1IdrrqyBRjL5CvZp5A9c-l9hB3JlKH',
  TZ: 'Asia/Ho_Chi_Minh',
  WEB_URL: 'https://bcdt.manhnt-vh.workers.dev',
  MAX_EDITS: 3
};

const DATA_HEADERS_VI = [
  'Ngày', 'Email', 'Trung tâm',
  'DT Kids', 'DT POS Games', 'DT ATM', 'Playmore + Luckybox', 'Doanh thu Ghế Massager',
  'Cọc Event/Sinh nhật', 'Trừ Cọc Event/Sinh nhật',
  'Cà thẻ', 'VietQR', 'VNPAY', 'Tiền mặt',
  'Tổng I', 'Tổng II', 'Chênh lệch III',
  'Ảnh (JSON)', 'Số lần sửa', 'Cập nhật lúc',
  'Ghi chú', 'KT ghi chú'
];

// Tên trường trong app -> tên cột
const COL = {
  date: 'Ngày', email: 'Email', center: 'Trung tâm',
  kids: 'DT Kids', posGames: 'DT POS Games', atm: 'DT ATM',
  playmoreLuckybox: 'Playmore + Luckybox', massager: 'Doanh thu Ghế Massager',
  depositEvent: 'Cọc Event/Sinh nhật', refundDepositEvent: 'Trừ Cọc Event/Sinh nhật',
  card: 'Cà thẻ', vietqr: 'VietQR', vnpay: 'VNPAY', cash: 'Tiền mặt',
  totalI: 'Tổng I', totalII: 'Tổng II', diffIII: 'Chênh lệch III',
  imagesJson: 'Ảnh (JSON)', editCount: 'Số lần sửa', updatedAt: 'Cập nhật lúc',
  note: 'Ghi chú', ktNote: 'KT ghi chú'
};

const MONEY_IN = ['kids', 'posGames', 'atm', 'playmoreLuckybox', 'massager', 'depositEvent', 'refundDepositEvent', 'card', 'vietqr', 'vnpay', 'cash'];

function doGet() {
  return HtmlService.createHtmlOutput(
    '<p style="font-family:sans-serif">Ứng dụng đã chuyển sang <a target="_top" href="' + CONFIG.WEB_URL + '">' + CONFIG.WEB_URL + '</a></p>'
  ).setTitle('Báo cáo Doanh thu');
}

function doPost(e) {
  try {
    const req = JSON.parse(e.postData.contents);
    const secret = PropertiesService.getScriptProperties().getProperty('API_SECRET');
    if (!secret || req.secret !== secret) return out_({ ok: false, message: 'Sai API_SECRET.' });

    const email = String(req.email || '').trim().toLowerCase();
    const centers = getCentersByEmail_(email);
    if (!centers.length) return out_({ ok: false, message: 'Email ' + email + ' chưa được phân quyền.' });

    const args = req.args || {};
    const handlers = {
      bootstrap: function () { return { ok: true, email: email, centers: centers, maxEdits: CONFIG.MAX_EDITS }; },
      getReport: function () { return getReport_(email, centers, args); },
      getMonthSummary: function () { return getMonthSummary_(email, centers, args); },
      getDashboard: function () { return getDashboard_(email, centers, args); },
      saveReport: function () { return withLock_(function () { return saveReport_(email, centers, args); }); },
      updateKTNote: function () { return withLock_(function () { return updateKTNote_(centers, args); }); }
    };
    if (!handlers.hasOwnProperty(req.action)) return out_({ ok: false, message: 'Thao tác không hợp lệ.' });
    return out_(handlers[req.action]());
  } catch (err) {
    console.error(err);
    return out_({ ok: false, message: 'Lỗi: ' + (err && err.message ? err.message : err) });
  }
}

function out_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const result = fn();
    SpreadsheetApp.flush();
    return result;
  } finally {
    lock.releaseLock();
  }
}

function getCentersByEmail_(email) {
  const sh = SpreadsheetApp.getActive().getSheetByName(CONFIG.SHEET_AUTH);
  if (!email || !sh || sh.getLastRow() < 2) return [];
  const list = sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues()
    .filter(function (v) { return String(v[0]).trim().toLowerCase() === email; })
    .map(function (v) { return String(v[1]).trim(); })
    .filter(String);
  return Array.from(new Set(list));
}

/** Đọc sheet dữ liệu: mỗi dòng thành object, kèm rowNumber */
function readData_() {
  const sh = SpreadsheetApp.getActive().getSheetByName(CONFIG.SHEET_DATA);
  if (!sh) throw new Error('Không thấy sheet "' + CONFIG.SHEET_DATA + '".');
  const data = sh.getDataRange().getValues();
  const header = data[0].map(function (h) { return String(h).trim(); });
  const idx = {};
  Object.keys(COL).forEach(function (k) {
    idx[k] = header.indexOf(COL[k]);
    if (idx[k] < 0) throw new Error('Sheet "Dữ Liệu" thiếu cột: ' + COL[k]);
  });

  const rows = data.slice(1).map(function (v, i) {
    const r = { rowNumber: i + 2, values: v };
    Object.keys(COL).forEach(function (k) { r[k] = v[idx[k]]; });
    r.dateKey = dateKey_(r.date);
    r.email = String(r.email || '').trim().toLowerCase();
    r.center = String(r.center || '').trim();
    r.updatedAt = r.updatedAt instanceof Date
      ? Utilities.formatDate(r.updatedAt, CONFIG.TZ, 'yyyy-MM-dd HH:mm:ss')
      : String(r.updatedAt || '');
    return r;
  });
  return { sh: sh, idx: idx, rows: rows, width: header.length };
}

function dateKey_(v) {
  if (!v) return '';
  if (v instanceof Date) return Utilities.formatDate(v, CONFIG.TZ, 'yyyy-MM-dd');
  const s = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const d = new Date(s);
  return isNaN(d.getTime()) ? s : Utilities.formatDate(d, CONFIG.TZ, 'yyyy-MM-dd');
}

function requireDate_(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s))) throw new Error('Ngày không hợp lệ.');
  return String(s);
}

function requireCenter_(centers, c) {
  c = String(c || '').trim();
  if (centers.indexOf(c) < 0) throw new Error('Trung tâm không hợp lệ.');
  return c;
}

function latest_(rows) {
  return rows.reduce(function (best, r) { return !best || r.updatedAt > best.updatedAt ? r : best; }, null);
}

function toReport_(r) {
  const o = {};
  MONEY_IN.concat(['totalI', 'totalII', 'diffIII']).forEach(function (k) { o[k] = r ? Number(r[k] || 0) : 0; });
  o.images = r ? parseImages_(r.imagesJson) : [];
  o.note = r ? String(r.note || '') : '';
  o.ktNote = r ? String(r.ktNote || '').trim() : '';
  return o;
}

function parseImages_(s) {
  try { const a = JSON.parse(s || '[]'); return Array.isArray(a) ? a.filter(function (x) { return x && x.id; }) : []; }
  catch (e) { return []; }
}

function findMine_(db, email, dateKey, center) {
  return latest_(db.rows.filter(function (r) { return r.email === email && r.dateKey === dateKey && r.center === center; }));
}

function getReport_(email, centers, a) {
  const dateKey = requireDate_(a.dateStr);
  const center = requireCenter_(centers, a.center);
  const hit = findMine_(readData_(), email, dateKey, center);
  return {
    ok: true, exists: !!hit,
    editCount: hit ? Number(hit.editCount || 0) : 0,
    updatedAt: hit ? hit.updatedAt : '',
    report: toReport_(hit)
  };
}

function getMonthSummary_(email, centers, a) {
  const center = requireCenter_(centers, a.center);
  const month = String(a.month || '');
  const byDate = {};
  readData_().rows.forEach(function (r) {
    if (r.email !== email || r.center !== center || r.dateKey.slice(0, 7) !== month) return;
    if (!byDate[r.dateKey] || r.updatedAt > byDate[r.dateKey].updatedAt) byDate[r.dateKey] = r;
  });
  const rows = Object.keys(byDate).sort().map(function (d) {
    return { dateKey: d, totalDT: Number(byDate[d].totalII || 0), ktNote: String(byDate[d].ktNote || '').trim() };
  });
  return { ok: true, rows: rows };
}

/** Trả dữ liệu ngày được chọn và cùng ngày tuần trước trong 1 lần đọc */
function getDashboard_(email, centers, a) {
  const dateKey = requireDate_(a.dateStr);
  const p = dateKey.split('-').map(Number);
  const prevKey = Utilities.formatDate(new Date(Date.UTC(p[0], p[1] - 1, p[2] - 7)), 'UTC', 'yyyy-MM-dd');
  const all = readData_().rows;
  const build = function (key) {
    return centers.map(function (c) {
      const hit = latest_(all.filter(function (r) { return r.dateKey === key && r.center === c; }));
      const o = toReport_(hit);
      o.center = c;
      o.exists = !!hit;
      return o;
    });
  };
  return { ok: true, email: email, dateKey: dateKey, rows: build(dateKey), prevKey: prevKey, prevRows: build(prevKey) };
}

function updateKTNote_(centers, a) {
  const dateKey = requireDate_(a.dateStr);
  const center = requireCenter_(centers, a.center);
  let v = String(a.value || '').trim();
  if (v && v !== 'Khớp' && !/^Khác\s*:/i.test(v)) v = 'Khác: ' + v;

  const db = readData_();
  const hit = latest_(db.rows.filter(function (r) { return r.dateKey === dateKey && r.center === center; }));
  if (!hit) return { ok: false, message: 'Không tìm thấy báo cáo của trung tâm trong ngày này.' };
  db.sh.getRange(hit.rowNumber, db.idx.ktNote + 1).setValue(safeText_(v));
  return { ok: true, ktNote: v };
}

function saveReport_(email, centers, a) {
  const dateKey = requireDate_(a.dateStr);
  const center = requireCenter_(centers, a.center);
  const db = readData_();
  const hit = findMine_(db, email, dateKey, center);
  const editCount = hit ? Number(hit.editCount || 0) : 0;
  if (hit && editCount >= CONFIG.MAX_EDITS) {
    return { ok: false, message: 'Đã đạt giới hạn sửa: tối đa ' + CONFIG.MAX_EDITS + ' lần cho ngày này.' };
  }

  const report = {};
  MONEY_IN.forEach(function (k) {
    const x = Number(a[k] || 0);
    report[k] = isFinite(x) ? Math.round(x) : 0;
  });
  report.totalI = report.kids + report.posGames + report.atm + report.playmoreLuckybox + report.massager + report.refundDepositEvent;
  report.totalII = report.card + report.vietqr + report.vnpay + report.cash;
  report.diffIII = report.totalII - report.totalI;

  const images = hit ? parseImages_(hit.imagesJson) : [];
  const files = Array.isArray(a.files) ? a.files : [];
  if (files.length > 10) return { ok: false, message: 'Mỗi lần gửi tối đa 10 ảnh.' };
  const offset = images.length;
  files.forEach(function (f, i) { images.push(upload_(f, center, dateKey, offset + i + 1)); });

  const now = Utilities.formatDate(new Date(), CONFIG.TZ, 'yyyy-MM-dd HH:mm:ss');
  const newCount = hit ? editCount + 1 : 0;
  const p = dateKey.split('-').map(Number);

  // Giữ nguyên các cột khác (kể cả cột bạn tự thêm)
  const values = hit ? hit.values.slice() : new Array(db.width).fill('');
  const set = function (k, v) { values[db.idx[k]] = v; };
  set('date', new Date(p[0], p[1] - 1, p[2]));
  set('email', email);
  set('center', safeText_(center));
  Object.keys(report).forEach(function (k) { set(k, report[k]); });
  set('imagesJson', JSON.stringify(images));
  set('editCount', newCount);
  set('updatedAt', now);
  set('note', safeText_(String(a.note || '').trim()));
  set('ktNote', safeText_(String(hit ? hit.ktNote || '' : '')));

  if (hit) {
    const range = db.sh.getRange(hit.rowNumber, 1, 1, db.width);
    const ours = Object.keys(db.idx).map(function (k) { return db.idx[k]; });
    // Không làm mất công thức ở các cột bạn tự thêm
    range.getFormulas()[0].forEach(function (f, i) { if (f && ours.indexOf(i) < 0) values[i] = f; });
    range.setValues([values]);
  } else {
    db.sh.appendRow(values);
  }

  return {
    ok: true, editCount: newCount, updatedAt: now,
    message: hit ? 'Đã sửa báo cáo (' + newCount + '/' + CONFIG.MAX_EDITS + ').' : 'Đã gửi báo cáo.'
  };
}

/** Chặn nội dung bị Sheet hiểu là công thức */
function safeText_(s) {
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function upload_(f, center, dateKey, n) {
  const safeCenter = center.replace(/[\\\/?%*:|"<>]/g, ' ').trim();
  const name = dateKey + ' ' + safeCenter + ' _' + (n < 10 ? '0' + n : n) + '.jpg';
  const blob = Utilities.newBlob(Utilities.base64Decode(String(f.dataBase64 || '')), 'image/jpeg', name);
  const file = DriveApp.getFolderById(CONFIG.DRIVE_FOLDER_ID).createFile(blob);
  try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) { console.warn(e); }
  const id = file.getId();
  return {
    id: id, name: name,
    urlThumb: 'https://drive.google.com/thumbnail?id=' + id + '&sz=w400',
    urlView: 'https://drive.google.com/file/d/' + id + '/view',
    urlFull: 'https://drive.google.com/thumbnail?id=' + id + '&sz=w2000'
  };
}

/** Chạy tay 1 lần trong trình soạn thảo để cấp quyền Sheet + Drive */
function setup() {
  const ss = SpreadsheetApp.getActive();
  const data = ss.getSheetByName(CONFIG.SHEET_DATA) || ss.insertSheet(CONFIG.SHEET_DATA);
  if (data.getLastRow() === 0) data.appendRow(DATA_HEADERS_VI);
  const auth = ss.getSheetByName(CONFIG.SHEET_AUTH) || ss.insertSheet(CONFIG.SHEET_AUTH);
  if (auth.getLastRow() === 0) auth.appendRow(['Email', 'Trung tâm']);
  DriveApp.getFolderById(CONFIG.DRIVE_FOLDER_ID).getName();
}
