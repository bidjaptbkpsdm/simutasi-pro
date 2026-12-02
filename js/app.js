'use strict';
/* ============================================================
 * SIMUTASI-PRO — Frontend (JavaScript.html)
 * Prinsip gas-instant-ux:
 *  1) SPA murni: navigasi = tampil/sembunyi <section>, tanpa google.script.run, URL tidak berubah.
 *  2) Optimistic UI: UI & state lokal berubah seketika, sinkronisasi ke server di latar belakang (antrean berurutan).
 *  3) Cache klien (localStorage) + stale-while-revalidate; server memakai CacheService.
 *  4) Batch: 1 panggilan untuk login+data, 1 panggilan sinkron berkala hanya bila versi data berubah.
 * ============================================================ */

// ── Util ──────────────────────────────────────────────────────
const $ = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } },
  del(k) { try { localStorage.removeItem(k); } catch (e) { } }
};
const todayISO = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const nowStr = () => todayISO() + ' ' + pad(new Date().getHours()) + ':' + pad(new Date().getMinutes()) + ':' + pad(new Date().getSeconds());
const fmtD = s => (s && /^\d{4}-\d{2}-\d{2}/.test(s)) ? s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4) : (s || '');
const fmtDT = s => s ? fmtD(s.slice(0, 10)) + ' ' + s.slice(11, 16) : '';
const uid = () => (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });
const daysBetween = (a, b) => Math.round((Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10)) - Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10))) / 864e5);
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const MONF = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const cssVar = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const reduceMotion = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
const isMobile = () => window.matchMedia && matchMedia('(max-width: 767.98px)').matches;
const ROLE = { SA: 'Super Admin', KABID: 'Kepala Bidang', KT: 'Ketua Tim', STAF: 'Staf' };
const TUGAS_STATUS = ['Belum Jalan', 'Sedang Berjalan', 'Tertunda', 'Selesai', 'Dibatalkan'];
const BADGE = {
  proses: { 'Diterima': 'ok', 'Ditolak': 'bad', 'Belum Proses': 'warn' },
  peg: { 'CPNS': 'indigo', 'PNS': 'blue', 'PPPK': 'teal', 'PPPK PW': 'slate' },
  gelar: { 'Belum di Proses': 'slate', 'Dalam Proses': 'blue', 'Selesai': 'ok' },
  sumber: { 'Internal': 'o-blue', 'Eksternal': 'o-purple' },
  tugas: { 'Belum Jalan': 'slate', 'Sedang Berjalan': 'blue', 'Tertunda': 'warn', 'Selesai': 'ok', 'Dibatalkan': 'bad' },
  dok: { 'Masih Berlaku': 'ok', 'Tidak Berlaku': 'bad', 'Telah diubah': 'warn' },
  urg: { 'Biasa': 'slate', 'Penting': 'blue', 'Segera': 'bad', 'Rahasia': 'indigo' },
  tgp: { 'Belum ditanggapi': 'warn', 'Maklum': 'slate', 'Dicatat': 'blue', 'Menjadi Atensi': 'warn', 'Dipedomani': 'ok', 'Diteruskan ke Atasan': 'indigo', 'Tindak Lanjuti ke Penugasan': 'teal' }
};
const badge = (k, v) => v ? '<span class="bdg bdg-' + ((BADGE[k] || {})[v] || 'slate') + '">' + esc(v) + '</span>' : '';
const LIBS = {
  chart: 'https://cdn.jsdelivr.net/npm/chart.js@4.4.4/dist/chart.umd.min.js',
  jspdf: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
  autotable: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js',
  xlsx: 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'
};
const _libs = {};
function loadScript(name) {
  if (_libs[name]) return _libs[name];
  return _libs[name] = new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = LIBS[name]; s.async = true;
    s.onload = res; s.onerror = () => { delete _libs[name]; rej(new Error('Gagal memuat pustaka ' + name + '. Periksa koneksi internet.')); };
    document.head.appendChild(s);
  });
}

// ── State ─────────────────────────────────────────────────────
const S = {
  token: null, user: null, perms: {}, schema: {}, masterTitles: {}, data: {}, tugas: [], notif: [], masters: {}, users: [], cfg: {}, permRows: null,
  ver: '', ready: false, els: {}, dirty: new Set(), cur: null, hist: [], ui: {}, riw: {}, serverToday: '', dokumen: [], faq: [], info: [], laporan: [], tanggapan: [], pengumuman: [], agent: []
};
const modKeys = () => Object.keys(S.schema);
const can = (m, k) => !!(S.perms[m] && S.perms[m][k || 'l']);
const isAll = () => S.user && (S.user.role === ROLE.SA || S.user.role === ROLE.KABID);
const isSA = () => S.user && S.user.role === ROLE.SA;
const userName = id => { const u = S.users.find(x => x.id === id); return u ? u.nama : ''; };
const timName = id => { const t = (S.masters.M_TimKerja || []).find(x => x.id === id); return t ? t.nama : ''; };
function canRow(r) {
  if (isAll()) return true;
  if (S.user.role === ROLE.KT) return (S.user.timId && r.ID_TIM === S.user.timId) || r.ID_PENCATAT === S.user.id;
  return r.ID_PENCATAT === S.user.id;
}
function indexRows(k) {
  const M = S.schema[k];
  S.data[k].forEach(r => { r._h = (M.fields.map(f => r[f.k]).join(' ') + ' ' + (r._pencatat || '')).toLowerCase(); });
}

// ── Pemanggilan Server ────────────────────────────────────────
const GAS_URL = () => (window.APP_CONFIG && APP_CONFIG.GAS_URL) || '';
const READ_FN = /^(apiConfigPublik|apiSync|apiResume|apiRiwayat|apiLog|apiAIHistory|apiCrmList|apiCrmInteraksi)$/;
const _inflight = {}; let _wEpoch = 0;
function call(fn, ...args) {
  const u = GAS_URL();
  if (!u || /GANTI_DENGAN/.test(u)) return Promise.reject(new Error('GAS_URL belum diisi di js/config.js.'));
  const isRead = READ_FN.test(fn), k = isRead ? _wEpoch + '|' + fn + '|' + JSON.stringify(args) : '';
  if (isRead && _inflight[k]) return _inflight[k];       // permintaan kembar menumpang promise yang sama
  if (!isRead) _wEpoch++;
  const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 60000);
  const p = fetch(u, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: fn, args }), signal: ctl.signal, redirect: 'follow' })
    .then(r => { if (!r.ok) throw new Error('Server ' + r.status); return r.json(); })
    .catch(e => { throw new Error(e && e.name === 'AbortError' ? 'Waktu tunggu habis. Coba lagi.' : (e && e.message) || 'Gagal terhubung.'); })
    .finally(() => { clearTimeout(tm); if (k) delete _inflight[k]; });
  if (k) _inflight[k] = p;
  return p;
}
async function api(fn, ...args) {
  const r = await call(fn, S.token, ...args);
  if (r && r.success) touchSession();
  else if (r && r.code === 'SESSION') forceLogout('Sesi berakhir. Silakan masuk kembali.');
  return r;
}
function touchSession() {
  const s = LS.get('sp_sess'); if (!s) return;
  s.exp = Date.now() + ((S.cfg.sessionMinutes || 120) * 60000) - 60000; LS.set('sp_sess', s);
}

// ── Antrean Sinkronisasi (Optimistic UI) ──────────────────────
const Q = { list: [], busy: false };
let needResync = false;
function enqueue(fn, args, ok) { Q.list.push({ fn, args, ok, tries: 0 }); syncChip(); pump(); }
function adoptVer(v) { if (v && v.a === S.ver) S.ver = v.b; }
async function pump() {
  if (Q.busy) return; Q.busy = true;
  while (Q.list.length) {
    const j = Q.list[0];
    try {
      const r = await api(j.fn, ...j.args);
      if (r.success) { adoptVer(r.v); if (j.ok) j.ok(r.data, r); Q.list.shift(); }
      else if (r.code === 'SESSION') { Q.list = []; break; }
      else { toast(r.message, 'danger', 6000); Q.list.shift(); needResync = true; }
    } catch (e) {
      if (++j.tries <= 2) { await sleep(1500 * j.tries); continue; }
      toast('Gagal menyinkronkan ke server: ' + (e && e.message ? e.message : e) + '. Data dimuat ulang.', 'danger', 6000);
      Q.list.shift(); needResync = true;
    }
    syncChip();
  }
  Q.busy = false; syncChip(); persist();
  if (needResync) { needResync = false; syncNow(true); }
}
function syncChip() {
  const c = $('#syncChip'); if (!c) return;
  const n = Q.list.length;
  c.classList.toggle('on', n > 0);
  c.querySelector('span').textContent = n > 0 ? 'Menyimpan…' : 'Tersimpan';
}
window.addEventListener('beforeunload', e => { if (Q.list.length) { e.preventDefault(); e.returnValue = ''; } });

// ── Sinkronisasi Berkala (hanya mengunduh bila versi berubah) ──
let syncing = false;
async function syncNow(force) {
  if (!S.token || syncing || (Q.list.length && !force)) return;
  if (Q.busy && !force) return;
  syncing = true;
  try {
    const r = await api('apiSync', force ? '' : S.ver);
    if (r.success && r.data && !r.data.unchanged && !Q.list.length) applyPayload(r.data);
  } catch (e) { /* offline: biarkan data lokal */ }
  syncing = false;
}
let _lastAct = Date.now();
['pointerdown', 'keydown', 'touchstart'].forEach(ev => addEventListener(ev, () => { _lastAct = Date.now(); }, { passive: true }));
(function poll() {
  const idle = Date.now() - _lastAct > 120000;
  setTimeout(() => { if (!document.hidden && S.token) syncNow(); poll(); }, idle ? 150000 : 45000);
})();
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.token) syncNow(); });

// ── Penerapan Payload ─────────────────────────────────────────
const persist = debounce(() => {
  if (!S.user) return;
  LS.set('sp_cache_' + S.user.id, { ver: S.ver, user: S.user, perms: S.perms, schema: S.schema, masterTitles: S.masterTitles, data: S.data, tugas: S.tugas, notif: S.notif, masters: S.masters, users: S.users, cfg: S.cfg, permRows: S.permRows, today: S.serverToday, dokumen: S.dokumen, faq: S.faq, info: S.info, laporan: S.laporan, tanggapan: S.tanggapan, pengumuman: S.pengumuman, agent: S.agent });
}, 800);
function applyPayload(p) {
  S.ver = p.ver || S.ver; S.user = p.user; S.perms = p.perms;
  if (p.schema) S.schema = p.schema;
  if (p.masterTitles) S.masterTitles = p.masterTitles;
  S.dokumen = p.dokumen || []; S.faq = p.faq || []; S.info = p.info || []; S.laporan = p.laporan || []; S.tanggapan = p.tanggapan || []; S.pengumuman = p.pengumuman || []; S.agent = p.agent || []; S.data = p.data; S.tugas = p.tugas; S.notif = p.notif; S.masters = p.masters; S.users = p.users; S.cfg = p.cfg; S.permRows = p.permRows || null; S.serverToday = p.today || '';
  modKeys().forEach(indexRows);
  persist();
  if (!S.ready) { showApp(); return; }
  buildNav(); updateChrome(); markAllDirty(); refreshCurrent(); updateBadges();
}
function markAllDirty() { Object.keys(S.els).forEach(k => S.dirty.add(k)); }
function refreshCurrent() {
  const c = S.cur; if (!c) return;
  const V = VIEWS[c.name];
  if (V && V.update && !V.noRefresh) { V.update(S.els[c.key], c.arg, c.params); S.dirty.delete(c.key); }
}

// ── Toast & Modal ─────────────────────────────────────────────
function toast(msg, type, ms) {
  type = type || 'success';
  const ic = { success: 'bi-check-circle-fill', danger: 'bi-exclamation-octagon-fill', warning: 'bi-exclamation-triangle-fill', info: 'bi-info-circle-fill' }[type] || 'bi-info-circle-fill';
  const el = document.createElement('div');
  el.className = 'toast-i t-' + type; el.setAttribute('role', type === 'danger' ? 'alert' : 'status');
  el.innerHTML = '<i class="bi ' + ic + '" aria-hidden="true"></i><span>' + esc(msg) + '</span><button type="button" aria-label="Tutup notifikasi"><i class="bi bi-x-lg" aria-hidden="true"></i></button>';
  const kill = () => { el.classList.remove('in'); setTimeout(() => el.remove(), 200); };
  el.querySelector('button').onclick = kill;
  $('#toasts').appendChild(el);
  requestAnimationFrame(() => el.classList.add('in'));
  setTimeout(kill, ms || 3500);
}
function openModal(o) {
  const m = $('#mdl');
  $('.modal-dialog', m).className = 'modal-dialog modal-dialog-centered modal-dialog-scrollable ' + (o.size || '');
  $('#mdlTitle').textContent = o.title || '';
  $('#mdlBody').innerHTML = o.body || '';
  const f = $('#mdlFoot'); f.innerHTML = ''; f.style.display = (o.footer && o.footer.length) ? '' : 'none';
  (o.footer || []).forEach(b => {
    const bt = document.createElement('button'); bt.type = 'button'; bt.className = 'btn ' + (b.cls || 'btn-outline-navy');
    bt.innerHTML = b.label; bt.onclick = () => b.onClick && b.onClick(bt);
    if (b.id) bt.id = b.id; f.appendChild(bt);
  });
  $('#mdlClose').style.display = o.locked ? 'none' : '';
  const inst = bootstrap.Modal.getOrCreateInstance(m, { backdrop: o.locked ? 'static' : true, keyboard: !o.locked });
  inst._config.backdrop = o.locked ? 'static' : true; inst._config.keyboard = !o.locked;
  m.addEventListener('shown.bs.modal', function h() { m.removeEventListener('shown.bs.modal', h); const a = $('[autofocus]', m) || $('input,select,textarea', $('#mdlBody')); if (a && !isMobile()) a.focus(); if (o.onShow) o.onShow(m); });
  inst.show();
  return m;
}
function closeModal() { const i = bootstrap.Modal.getInstance($('#mdl')); if (i) i.hide(); }
function confirmBox(o) {
  const m = $('#mdlConfirm');
  $('#cfTitle').textContent = o.title || 'Konfirmasi'; $('#cfMsg').textContent = o.msg || '';
  const ok = $('#cfOk'); ok.className = 'btn ' + (o.danger ? 'btn-danger' : 'btn-accent'); ok.textContent = o.okText || 'Ya';
  const inst = bootstrap.Modal.getOrCreateInstance(m);
  ok.onclick = () => { inst.hide(); o.onOk && o.onOk(); };
  inst.show();
}

// ── Tema ──────────────────────────────────────────────────────
function setTheme(t) {
  document.documentElement.setAttribute('data-theme', t); document.documentElement.setAttribute('data-bs-theme', t);
  LS.set('sp_theme', t);
  $$('.theme-ic').forEach(i => { i.className = 'bi theme-ic ' + (t === 'dark' ? 'bi-sun' : 'bi-moon-stars'); });
  $$('.theme-tg').forEach(b => b.setAttribute('aria-label', t === 'dark' ? 'Beralih ke mode terang' : 'Beralih ke mode gelap'));
  if (window.Chart) markAllDirty(), refreshCurrent();
}
function initTheme() { setTheme(LS.get('sp_theme') || (window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')); }

// ── Navigasi (SPA, tanpa reload, URL tetap) ───────────────────
const VIEWS = {};
function navItems() {
  const it = [{ id: 'dashboard', icon: 'bi-grid-1x2', label: 'Beranda' }];
  const lay = modKeys().filter(k => can(k, 'l'));
  if (lay.length) { it.push({ grp: 'Layanan' }); lay.forEach(k => it.push({ id: 'mod:' + k, icon: S.schema[k].icon, label: S.schema[k].title })); }
  it.push({ grp: 'Kinerja' });
  if (can('penugasan')) it.push({ id: 'tugas', icon: 'bi-clipboard2-check', label: 'Penugasan', badge: 'bdTugas' });
  if (can('laporan_khusus') && !isSA()) it.push({ id: 'laporankhusus', icon: 'bi-megaphone', label: 'Laporan Khusus' });
  if (can('laporan')) it.push({ id: 'laporan', icon: 'bi-bar-chart-line', label: 'Laporan & Statistik' });
  if (can('asisten_ai')) it.push({ id: 'ai', icon: 'bi-stars', label: 'Asisten AI' });
  it.push({ id: 'notif', icon: 'bi-bell', label: 'Notifikasi', badge: 'bdNotif' });
  const info = [];
  if (can('pengumuman')) info.push({ id: 'pengumuman', icon: 'bi-pin-angle', label: 'Pengumuman' });
  if (can('peraturan')) info.push({ id: 'peraturan', icon: 'bi-journal-bookmark', label: 'Informasi Peraturan & Umum' });
  if (can('faq')) info.push({ id: 'faq', icon: 'bi-question-circle', label: 'FAQ' });
  if (can('info_tambahan')) info.push({ id: 'infotambahan', icon: 'bi-info-circle', label: 'Informasi Tambahan' });
  if (can('agent')) info.push({ id: 'agent', icon: 'bi-robot', label: 'Agent' });
  if (info.length) { it.push({ grp: 'Informasi' }); info.forEach(x => it.push(x)); }
  const adm = [];
  if (can('master_data')) adm.push({ id: 'master', icon: 'bi-database', label: 'Master Data' });
  if (can('crm')) adm.push({ id: 'crm', icon: 'bi-chat-dots', label: 'CRM & Notifikasi' });
  if (isSA()) { adm.push({ id: 'users', icon: 'bi-shield-lock', label: 'Pengguna & Hak Akses' }); adm.push({ id: 'log', icon: 'bi-journal-text', label: 'Log Aktivitas' }); }
  if (adm.length) { it.push({ grp: 'Administrasi' }); adm.forEach(a => it.push(a)); }
  return it;
}
function buildNav() {
  const html = navItems().map(i => i.grp
    ? '<div class="nav-grp">' + esc(i.grp) + '</div>'
    : '<button type="button" class="nav-l" title="' + esc(i.label) + '" data-go="' + i.id + '"><i class="bi ' + i.icon + '" aria-hidden="true"></i><span>' + esc(i.label) + '</span>' + (i.badge ? '<b class="nb" data-bd="' + i.badge + '" hidden></b>' : '') + '</button>').join('');
  $('#navMain').innerHTML = html; $('#drawerNav').innerHTML = html;
  const bb = [['dashboard', 'bi-grid-1x2', 'Beranda'], ['#layanan', 'bi-collection', 'Layanan'], ['tugas', 'bi-clipboard2-check', 'Tugas'], ['notif', 'bi-bell', 'Notifikasi'], ['#menu', 'bi-list', 'Menu']];
  $('#bottomNav').innerHTML = bb.filter(b => b[0] !== 'tugas' || can('penugasan')).map(b => '<button type="button" class="bn" data-go="' + b[0] + '" aria-label="' + b[2] + '"><i class="bi ' + b[1] + '" aria-hidden="true"></i><span>' + b[2] + '</span>' + (b[0] === 'notif' ? '<b class="nb" data-bd="bdNotif" hidden></b>' : '') + (b[0] === 'tugas' ? '<b class="nb" data-bd="bdTugas" hidden></b>' : '') + '</button>').join('');
  highlightNav(); updateBadges();
}
function highlightNav() {
  const r = S.cur ? (S.cur.name === 'form' ? 'mod:' + S.cur.arg : (S.cur.name === 'tugasDetail' ? 'tugas' : (S.cur.name === 'laporanDetail' ? 'laporankhusus' : S.cur.route))) : '';
  $$('[data-go]').forEach(a => { const on = a.dataset.go === r; a.classList.toggle('on', on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
}
function allowed(name, arg) {
  if (name === 'mod' || name === 'form') return !!S.schema[arg] && can(arg, name === 'form' ? 'u' : 'l');
  if (name === 'tugas' || name === 'tugasDetail') return can('penugasan');
  if (name === 'peraturan') return can('peraturan');
  if (name === 'faq') return can('faq');
  if (name === 'infotambahan') return can('info_tambahan');
  if (name === 'pengumuman') return can('pengumuman');
  if (name === 'agent') return can('agent');
  if (name === 'laporankhusus' || name === 'laporanDetail') return can('laporan_khusus') && !isSA();
  if (name === 'laporan') return can('laporan');
  if (name === 'ai') return can('asisten_ai');
  if (name === 'master') return can('master_data');
  if (name === 'crm') return can('crm');
  if (name === 'users' || name === 'log') return isSA();
  return true;
}
function go(route, params, opts) {
  params = params || {}; opts = opts || {};
  if (route === '#layanan') { layananSheet(); return; }
  if (route === '#menu') { bootstrap.Offcanvas.getOrCreateInstance($('#drawer')).show(); return; }
  const i = route.indexOf(':'), name = i < 0 ? route : route.slice(0, i), arg = i < 0 ? '' : route.slice(i + 1);
  const V = VIEWS[name]; if (!V) return;
  if (!allowed(name, arg)) { toast('Anda tidak memiliki akses ke halaman ini.', 'warning'); return; }
  ssClose(true);
  const key = route + (params.id ? '|' + params.id : '');
  if (S.cur && !opts.noHist && S.cur.key !== key) S.hist.push({ route: S.cur.route, params: S.cur.params });
  if (S.hist.length > 30) S.hist.shift();
  let el = S.els[key]; const fresh = !el;
  if (fresh) { el = document.createElement('section'); el.className = 'view'; el.dataset.key = key; $('#views').appendChild(el); S.els[key] = el; }
  const prev = S.cur;
  $$('.view.on').forEach(v => v.classList.remove('on')); el.classList.add('on');
  S.cur = { route, params, key, name, arg };
  if (fresh || V.remount) { V.mount(el, arg, params); S.dirty.delete(key); }
  else if (S.dirty.has(key)) { V.update && V.update(el, arg, params); S.dirty.delete(key); }
  if (prev && prev.key !== key && VIEWS[prev.name].transient && S.els[prev.key]) { S.els[prev.key].remove(); delete S.els[prev.key]; }
  $('#pageTitle').textContent = V.title(arg, params);
  document.title = V.title(arg, params) + ' · ' + (S.cfg.appName || 'SIMUTASI-PRO');
  highlightNav();
  window.scrollTo(0, 0); const main = $('#main'); if (main) { main.scrollTop = 0; }
  bootstrap.Offcanvas.getInstance($('#drawer')) && bootstrap.Offcanvas.getInstance($('#drawer')).hide();
  const h = $('h1', el); if (h) { h.setAttribute('tabindex', '-1'); if (!opts.noFocus) h.focus({ preventScroll: true }); }
}
function goBack(fallback) {
  const p = S.hist.pop();
  if (p) go(p.route, p.params, { noHist: true }); else go(fallback || 'dashboard', {}, { noHist: true });
}
function layananSheet() {
  const items = modKeys().filter(k => can(k, 'l')).map(k => '<button type="button" class="sheet-i" data-go="mod:' + k + '"><i class="bi ' + S.schema[k].icon + '" aria-hidden="true"></i><span>' + esc(S.schema[k].title) + '</span></button>').join('');
  openModal({ title: 'Layanan Kepegawaian', body: '<div class="sheet-grid">' + items + '</div>', size: 'modal-sm' });
}

// ── Notifikasi & Lencana ──────────────────────────────────────
const openTugas = t => t.STATUS !== 'Selesai' && t.STATUS !== 'Dibatalkan';
function reminders() {
  if (!can('penugasan') || !S.user) return [];
  const td = todayISO(), n = S.cfg.reminderDays || 3, read = LS.get('sp_rem', {}), out = [];
  S.tugas.forEach(t => {
    if (t.DITUGASKAN_KEPADA_ID !== S.user.id || !openTugas(t) || !t.TARGET_SELESAI) return;
    const d = daysBetween(td, t.TARGET_SELESAI);
    if (d <= n) {
      const id = 'rem_' + t.ID + '_' + td;
      out.push({ id, virtual: true, jenis: 'Pengingat Tenggat', judul: d < 0 ? 'Melewati tenggat' : 'Mendekati tenggat', tugasId: t.ID, waktu: td + ' 00:00:00', dibaca: !!read[id], d,
        pesan: '"' + t.PROGRAM + '" ' + (d < 0 ? 'terlambat ' + (-d) + ' hari' : d === 0 ? 'jatuh tempo hari ini' : 'jatuh tempo ' + d + ' hari lagi (H-' + d + ')') });
    }
  });
  return out;
}
const allNotifs = () => reminders().concat(S.notif).sort((a, b) => String(b.waktu).localeCompare(String(a.waktu)));
const unreadCount = () => allNotifs().filter(n => !n.dibaca).length;
const overdueCount = () => { const td = todayISO(); return S.tugas.filter(t => openTugas(t) && t.TARGET_SELESAI && t.TARGET_SELESAI < td && (isAll() || t.DITUGASKAN_KEPADA_ID === S.user.id || t.DITUGASKAN_OLEH_ID === S.user.id || (S.user.timId && t.TIM_ID === S.user.timId))).length; };
function updateBadges() {
  const m = { bdNotif: unreadCount(), bdTugas: S.user && can('penugasan') ? overdueCount() : 0 };
  $$('[data-bd]').forEach(b => { const n = m[b.dataset.bd] || 0; b.hidden = !n; b.textContent = n > 99 ? '99+' : n; });
  const dot = $('#bellDot'); if (dot) { dot.hidden = !m.bdNotif; dot.textContent = m.bdNotif > 9 ? '9+' : m.bdNotif; }
}
function markRead(ids) {
  const real = [], rem = LS.get('sp_rem', {});
  ids.forEach(id => { if (String(id).startsWith('rem_')) rem[id] = 1; else real.push(id); });
  LS.set('sp_rem', rem);
  let ch = false;
  S.notif.forEach(n => { if (!n.dibaca && real.indexOf(n.id) >= 0) { n.dibaca = true; ch = true; } });
  if (real.length) enqueue('apiNotifRead', [real]);
  updateBadges(); persist();
  if (S.cur && S.cur.name === 'notif') VIEWS.notif.update(S.els[S.cur.key]);
}

// ── Autentikasi & Siklus Aplikasi ─────────────────────────────
// ── Login Google (Google Identity Services) ──────────────────
let _gisP = null, _gInit = '';
function loadGIS() {
  if (window.google && google.accounts && google.accounts.id) return Promise.resolve();
  return _gisP || (_gisP = new Promise((res, rej) => {
    const sc = document.createElement('script'); sc.src = 'https://accounts.google.com/gsi/client'; sc.async = true; sc.defer = true;
    sc.onload = res; sc.onerror = () => { _gisP = null; rej(new Error('Gagal memuat Google.')); }; document.head.appendChild(sc);
  }));
}
async function onGoogleCred(resp) {
  const err = $('#lgErr'), wrap = $('#lgGoogleWrap'); err.hidden = true;
  if (!resp || !resp.credential) return;
  wrap.classList.add('busy');
  try {
    const r = await call('apiLoginGoogle', resp.credential);
    if (!r.success) { err.textContent = r.message; err.hidden = false; }
    else {
      S.token = r.data.token;
      LS.set('sp_sess', { token: S.token, uid: r.data.boot.user.id, exp: Date.now() + ((r.data.boot.cfg.sessionMinutes || 120) * 60000) - 60000 });
      applyPayload(r.data.boot);
    }
  } catch (e) { err.textContent = 'Tidak dapat terhubung ke server: ' + (e && e.message ? e.message : e); err.hidden = false; }
  wrap.classList.remove('busy');
}
async function showGoogle(cid) {
  const wrap = $('#lgGoogleWrap'); if (!wrap) return;
  if (!cid) { wrap.hidden = true; return; }
  try { await loadGIS(); } catch (e) { wrap.hidden = true; return; }
  if (_gInit !== cid) { google.accounts.id.initialize({ client_id: cid, callback: onGoogleCred, auto_select: false, cancel_on_tap_outside: true }); _gInit = cid; }
  const box = $('#lgGoogle'), w = Math.max(200, Math.min(360, ((box.parentNode.clientWidth || 320) | 0)));
  box.innerHTML = '';
  google.accounts.id.renderButton(box, { type: 'standard', theme: 'outline', size: 'large', text: 'signin_with', shape: 'rectangular', logo_alignment: 'left', width: w, locale: 'id' });
  wrap.hidden = false;
}
async function initGoogle() {
  const cached = LS.get('sp_gcid'); if (cached) showGoogle(cached);
  try {
    const r = await call('apiConfigPublik');
    if (r && r.success) { const cid = r.data.googleClientId || ''; LS.set('sp_gcid', cid); if (cid !== cached) showGoogle(cid); }
  } catch (e) { /* offline: pakai cache */ }
}
function showLogin(msg) {
  $('#boot').hidden = true; $('#appShell').hidden = true; $('#loginView').hidden = false;
  const e = $('#lgErr'); if (msg) { e.textContent = msg; e.hidden = false; } else e.hidden = true;
  const u = $('#lgUser'); if (u && !isMobile()) u.focus();
  initGoogle();
}
function showApp() {
  S.ready = true;
  $('#boot').hidden = true; $('#loginView').hidden = true; $('#appShell').hidden = false;
  buildNav(); updateChrome(); setTheme(document.documentElement.getAttribute('data-theme') || 'light');
  sbApply(!!LS.get('sp_sb'));
  go('dashboard', {}, { noHist: true, noFocus: true });
  if (S.user.wajibGanti) pwModal(true);
}
function updateChrome() {
  const u = S.user; if (!u) return;
  $('#uName').textContent = u.nama; $('#uRole').textContent = u.role + (u.timNama ? ' · ' + u.timNama : '');
  $('#uAv').textContent = u.nama.split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();
  $$('.app-name').forEach(e => e.textContent = S.cfg.appName || 'SIMUTASI-PRO');
  $$('.inst-name').forEach(e => e.textContent = S.cfg.instansi || '');
  const lg = $('#brandLogo'); if (lg) { if (S.cfg.logoUrl) { lg.src = S.cfg.logoUrl; lg.hidden = false; $('#brandMark').hidden = true; } else { lg.hidden = true; $('#brandMark').hidden = false; } }
}
async function doLogin(ev) {
  ev.preventDefault();
  const u = $('#lgUser').value.trim(), p = $('#lgPass').value, btn = $('#lgBtn'), err = $('#lgErr');
  err.hidden = true;
  if (!u || !p) { err.textContent = 'Isi email dan PIN.'; err.hidden = false; return; }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(u)) { err.textContent = 'Format email tidak valid.'; err.hidden = false; return; }
  if (!/^\d{6}$/.test(p)) { err.textContent = 'PIN harus 6 digit angka.'; err.hidden = false; return; }
  btn.disabled = true; btn.innerHTML = '<span class="spin"></span> Memproses…';
  try {
    const r = await call('apiLogin', u, p);
    if (!r.success) { err.textContent = r.message; err.hidden = false; }
    else {
      S.token = r.data.token;
      LS.set('sp_sess', { token: S.token, uid: r.data.boot.user.id, exp: Date.now() + ((r.data.boot.cfg.sessionMinutes || 120) * 60000) - 60000 });
      $('#lgPass').value = '';
      applyPayload(r.data.boot);
    }
  } catch (e) { err.textContent = 'Tidak dapat terhubung ke server: ' + (e && e.message ? e.message : e); err.hidden = false; }
  btn.disabled = false; btn.innerHTML = '<i class="bi bi-box-arrow-in-right" aria-hidden="true"></i> Masuk';
}
function resetClient() {
  try { if (window.google && google.accounts && google.accounts.id) google.accounts.id.disableAutoSelect(); } catch (e) { }
  const uidv = S.user && S.user.id;
  if (uidv) { LS.del('sp_cache_' + uidv); LS.del('sp_crm_' + uidv); }
  if (typeof CRM !== 'undefined') { CRM.d = null; CRM.sel.clear(); CRM.q = ''; CRM.seg = ''; CRM.wa = ''; CRM.tab = 'kontak'; }
  LS.del('sp_sess');
  Object.keys(S.els).forEach(k => S.els[k].remove());
  Object.assign(S, { token: null, user: null, perms: {}, dokumen: [], faq: [], info: [], laporan: [], tanggapan: [], pengumuman: [], agent: [], data: {}, tugas: [], notif: [], users: [], ready: false, els: {}, cur: null, hist: [], ui: {}, riw: {}, ver: '' });
  Q.list = [];
  Object.keys(CH).forEach(k => { try { CH[k].destroy(); } catch (e) { } delete CH[k]; });
}
function forceLogout(msg) {
  if (!S.token && !S.ready) return;
  resetClient(); showLogin(msg);
  try { const m = bootstrap.Modal.getInstance($('#mdl')); m && m.hide(); } catch (e) { }
}
function doLogout() {
  const t = S.token;
  if (t) call('apiLogout', t).catch(() => { });
  resetClient(); showLogin();
}
async function resume(sess) {
  try {
    const r = await call('apiResume', sess.token);
    if (r.success) { applyPayload(r.data); touchSession(); }
    else if (r.code === 'SESSION') forceLogout('Sesi berakhir. Silakan masuk kembali.');
  } catch (e) { toast('Mode luring: menampilkan data tersimpan. Perubahan akan disinkronkan saat koneksi pulih.', 'warning', 5000); }
}
async function boot() {
  initTheme(); bindGlobal(); ssInit();
  const sess = LS.get('sp_sess');
  if (sess && sess.token && sess.exp > Date.now()) {
    S.token = sess.token;
    const c = LS.get('sp_cache_' + sess.uid);
    if (c && c.user && c.schema) { applyPayload(c); resume(sess); return; }  // tampil instan dari cache, segarkan di latar belakang
    try {
      const r = await call('apiResume', sess.token);
      if (r.success) { applyPayload(r.data); return; }
    } catch (e) { }
    S.token = null;
  }
  LS.del('sp_sess');
  showLogin();
}

// ═══════════════════════════════════════════════════════════
// EKSPOR / CETAK (PDF & Excel dibuat di klien → instan, tanpa server)
// ═══════════════════════════════════════════════════════════
function fileStamp() { return todayISO().replace(/-/g, ''); }
function triggerDownloadErr(e) { toast('Unduhan gagal/diblokir browser: ' + (e && e.message ? e.message : e) + '. Coba buka aplikasi di tab penuh.', 'danger', 6000); }
async function downloadXlsx(spec) {
  try {
    await loadScript('xlsx');
    const aoa = [[spec.title], [spec.sub || ''], [], spec.headers].concat(spec.rows);
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = spec.headers.map((h, i) => ({ wch: Math.min(40, Math.max(String(h).length, ...spec.rows.slice(0, 50).map(r => String(r[i] == null ? '' : r[i]).length)) + 2) }));
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, spec.title.slice(0, 28).replace(/[\\/?*\[\]:]/g, ''));
    XLSX.writeFile(wb, 'SIMUTASI-PRO_' + spec.title.replace(/\W+/g, '_') + '_' + fileStamp() + '.xlsx');
    toast('File Excel diunduh.');
  } catch (e) { triggerDownloadErr(e); }
}
async function downloadPdf(spec) {
  try {
    await loadScript('jspdf'); await loadScript('autotable');
    const { jsPDF } = window.jspdf, land = spec.headers.length > 6;
    const doc = new jsPDF({ orientation: land ? 'landscape' : 'portrait', unit: 'pt', format: 'a4' });
    const W = doc.internal.pageSize.getWidth(), fs = spec.headers.length > 14 ? 6 : spec.headers.length > 9 ? 7 : 8.5;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.setTextColor(18, 53, 91);
    doc.text((S.cfg.instansi || '') + '', 40, 38);
    doc.setFontSize(12); doc.text(spec.title + ' — ' + (S.cfg.appName || 'SIMUTASI-PRO'), 40, 56);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(90);
    doc.text(spec.sub || '', 40, 72);
    doc.setDrawColor(14, 154, 167); doc.setLineWidth(1.2); doc.line(40, 80, W - 40, 80);
    doc.autoTable({
      head: [spec.headers], body: spec.rows, startY: 90, margin: { left: 40, right: 40, bottom: 40 },
      styles: { fontSize: fs, cellPadding: 3, overflow: 'linebreak', textColor: [15, 23, 42] },
      headStyles: { fillColor: [18, 53, 91], textColor: 255, fontStyle: 'bold' }, alternateRowStyles: { fillColor: [246, 248, 251] },
      didDrawPage: d => {
        doc.setFontSize(8); doc.setTextColor(120);
        doc.text('Dicetak oleh: ' + S.user.nama + ' (' + S.user.role + '), ' + fmtD(todayISO()), 40, doc.internal.pageSize.getHeight() - 20);
        doc.text('Halaman ' + doc.internal.getNumberOfPages(), W - 40, doc.internal.pageSize.getHeight() - 20, { align: 'right' });
      }
    });
    doc.save('SIMUTASI-PRO_' + spec.title.replace(/\W+/g, '_') + '_' + fileStamp() + '.pdf');
    toast('File PDF diunduh.');
  } catch (e) { triggerDownloadErr(e); }
}
/** Pratinjau cetak dalam modal (aman di iframe GAS; tombol Tutup & Unduh). */
function openPrint(spec) {
  const lim = 80, rows = spec.rows.slice(0, lim);
  const body = '<div class="print-prev"><div class="pp-head"><strong>' + esc(S.cfg.instansi || '') + '</strong><div>' + esc(spec.title) + ' — ' + esc(S.cfg.appName || 'SIMUTASI-PRO') + '</div><small>' + esc(spec.sub || '') + '</small></div>'
    + '<div class="tbl-wrap"><table class="tbl tbl-sm"><thead><tr>' + spec.headers.map(h => '<th>' + esc(h) + '</th>').join('') + '</tr></thead><tbody>'
    + (rows.length ? rows.map(r => '<tr>' + r.map(c => '<td>' + esc(c) + '</td>').join('') + '</tr>').join('') : '<tr><td colspan="' + spec.headers.length + '" class="text-center muted">Tidak ada data pada filter ini.</td></tr>')
    + '</tbody></table></div>' + (spec.rows.length > lim ? '<p class="muted small mt-2">Pratinjau menampilkan ' + lim + ' dari ' + spec.rows.length + ' baris. File unduhan memuat seluruh baris.</p>' : '')
    + '<div class="pp-foot muted small">Dicetak oleh: ' + esc(S.user.nama) + ' (' + esc(S.user.role) + '), ' + fmtD(todayISO()) + '</div></div>';
  openModal({
    title: 'Pratinjau Cetak', body, size: 'modal-xl',
    footer: [
      { label: '<i class="bi bi-x-lg" aria-hidden="true"></i> Tutup', onClick: closeModal },
      { label: '<i class="bi bi-file-earmark-excel" aria-hidden="true"></i> Unduh Excel', onClick: () => downloadXlsx(spec) },
      { label: '<i class="bi bi-file-earmark-pdf" aria-hidden="true"></i> Unduh PDF', cls: 'btn-accent', onClick: () => downloadPdf(spec) }
    ]
  });
}

// ═══════════════════════════════════════════════════════════
// DAFTAR MODUL LAYANAN (generik dari skema server)
// ═══════════════════════════════════════════════════════════
const lst = k => (S.ui['mod:' + k] = S.ui['mod:' + k] || { q: '', f: {}, from: '', to: '', page: 1, ps: 10, sk: 'DIBUAT', sd: -1 });
function lamaStr(iso) {
  if (!iso) return '';
  const a = iso.split('-').map(Number), b = todayISO().split('-').map(Number);
  let y = b[0] - a[0], m = b[1] - a[1]; if (b[2] < a[2]) m--; if (m < 0) { y--; m += 12; }
  if (y < 0) return ''; if (!y && !m) return '< 1 bln';
  return [y ? y + ' th' : '', m ? m + ' bln' : ''].filter(Boolean).join(' ');
}
const addYears = (iso, n) => (+iso.slice(0, 4) + n) + iso.slice(4);
function applyJPT(r) { r.PROYEKSI_5_TAHUN = r.TMT_JABATAN_SAAT_INI ? addYears(r.TMT_JABATAN_SAAT_INI, 5) : ''; r.LAMANYA_DALAM_JABATAN_SAAT_INI = lamaStr(r.TMT_JABATAN_SAAT_INI); }
const rowDate = (M, r) => (M.dk && r[M.dk]) || (r.DIBUAT || '').slice(0, 10);
// Tanggal untuk Beranda & Laporan/Statistik: Pengangkatan JPT dihitung pada tahun TMT Jabatan Pertama Kali (modul Layanan tetap memakai rowDate)
const DK_LAP = { pengangkatan_jpt: 'TMT_JABATAN_PERTAMA_KALI' };
const repDate = (M, r, k) => (DK_LAP[k] && r[DK_LAP[k]]) || rowDate(M, r);
const tidakSelesai = r => (r.JUMLAH_PESERTA === '' || r.JUMLAH_PESERTA == null || r.JUMLAH_SELESAI === '' || r.JUMLAH_SELESAI == null) ? '' : String((+r.JUMLAH_PESERTA || 0) - (+r.JUMLAH_SELESAI || 0));
function dispVal(f, r) {
  if (f.t === 'auto' && f.k === 'JUMLAH_TIDAK_SELESAI') return tidakSelesai(r);
  if (f.t === 'auto') return f.k.indexOf('LAMANYA') === 0 ? lamaStr(r.TMT_JABATAN_SAAT_INI) : (r.TMT_JABATAN_SAAT_INI ? fmtD(addYears(r.TMT_JABATAN_SAAT_INI, 5)) : '');
  const v = r[f.k]; return f.t === 'date' ? fmtD(v) : (v == null ? '' : String(v));
}
function cellHTML(f, r) {
  const v = r[f.k];
  if (f.t === 'auto') {
    const t = dispVal(f, r); if (!t) return '<span class="muted">—</span>';
    if (f.k === 'PROYEKSI_5_TAHUN') { const iso = addYears(r.TMT_JABATAN_SAAT_INI, 5), d = daysBetween(todayISO(), iso); return '<span class="chip ' + (d < 0 ? 'chip-bad' : d < 365 ? 'chip-warn' : '') + '" title="' + (d < 0 ? 'Sudah lewat' : d < 365 ? 'Kurang dari 12 bulan' : '') + '">' + esc(t) + '</span>'; }
    return esc(t);
  }
  if (v === '' || v == null) return '<span class="muted">—</span>';
  if (f.badge) return badge(f.badge, v);
  if (f.t === 'date') return fmtD(v);
  if (f.t === 'number') return '<span class="num">' + v + '</span>';
  if (f.t === 'nip') return '<span class="mono">' + esc(v) + '</span>';
  return esc(v);
}
function filterRows(k) {
  const M = S.schema[k], st = lst(k), q = st.q.trim().toLowerCase();
  let rows = S.data[k].filter(r => {
    if (q && r._h.indexOf(q) < 0) return false;
    for (const f in st.f) if (st.f[f] && String(r[f]) !== st.f[f]) return false;
    if (st.from || st.to) { const d = rowDate(M, r); if (st.from && d < st.from) return false; if (st.to && d > st.to) return false; }
    return true;
  });
  const sk = st.sk, sd = st.sd, num = (M.fields.find(f => f.k === sk) || {}).t === 'number';
  rows = rows.slice().sort((a, b) => { const x = a[sk], y = b[sk]; const c = num ? (+x || 0) - (+y || 0) : String(x == null ? '' : x).localeCompare(String(y == null ? '' : y), 'id'); return c * sd; });
  return rows;
}
function filterNote(k) {
  const st = lst(k), M = S.schema[k], p = [];
  if (st.q) p.push('Pencarian: "' + st.q + '"');
  Object.keys(st.f).forEach(f => { if (st.f[f]) p.push((M.fields.find(x => x.k === f) || {}).l + ': ' + st.f[f]); });
  if (st.from || st.to) p.push('Periode: ' + (st.from ? fmtD(st.from) : '…') + ' s.d. ' + (st.to ? fmtD(st.to) : '…'));
  return (p.length ? p.join(' | ') : 'Semua data') + ' — ' + S.user.role + (isAll() ? '' : ' (data sesuai hak akses)');
}
function exportSpec(k) {
  const M = S.schema[k], rows = filterRows(k);
  const headers = M.fields.map(f => f.l).concat(['Diinput Oleh', 'Tanggal Input']);
  const out = rows.map(r => M.fields.map(f => dispVal(f, r)).concat([r._pencatat || '', fmtDT(r.DIBUAT)]));
  if (M.cnt || M.sum) {
    const keys = M.sum || [M.cnt], tot = M.fields.map((f, i) => i === 0 ? 'TOTAL' : (keys.indexOf(f.k) >= 0 ? rows.reduce((s, r) => s + (+r[f.k] || 0), 0) : ''));
    out.push(tot.concat(['', '']));
  }
  return { title: M.title, sub: filterNote(k) + ' — ' + rows.length + ' data', headers, rows: out };
}
VIEWS.mod = {
  title: k => S.schema[k].title,
  mount(el, k) {
    const M = S.schema[k], st = lst(k), edit = can(k, 'u');
    const fsel = M.fields.filter(f => f.filter).map(f => {
      let opts;
      if (f.m) opts = (S.masters[f.m] || []).map(x => x.nama); else opts = Array.from(new Set(S.data[k].map(r => r[f.k]).filter(Boolean))).sort().reverse();
      return '<div class="fcol"><label class="lbl" for="ff_' + f.k + '">' + esc(f.l) + '</label><select class="form-select" id="ff_' + f.k + '" data-f="' + f.k + '"><option value="">Semua</option>' + opts.map(o => '<option value="' + esc(o) + '">' + esc(o) + '</option>').join('') + '</select></div>';
    }).join('');
    el.innerHTML = '<div class="ph"><div><h1 class="h1">' + esc(M.title) + '</h1><p class="sub" id="cnt"></p></div><div class="ph-act">'
      + '<button type="button" class="btn btn-outline-navy" data-a="pdf"><i class="bi bi-file-earmark-pdf" aria-hidden="true"></i><span>Cetak PDF</span></button>'
      + '<button type="button" class="btn btn-outline-navy" data-a="xls"><i class="bi bi-file-earmark-excel" aria-hidden="true"></i><span>Ekspor Excel</span></button>'
      + (edit ? '<button type="button" class="btn btn-accent" data-a="add"><i class="bi bi-plus-lg" aria-hidden="true"></i><span>Tambah Data</span></button>' : '') + '</div></div>'
      + '<div class="card-s filters"><div class="fgrid"><div class="fcol fcol-q"><label class="lbl" for="fq">Pencarian</label><div class="inp-ic"><i class="bi bi-search" aria-hidden="true"></i><input id="fq" type="search" class="form-control" placeholder="Cari nama, NIP, unit, dll." value="' + esc(st.q) + '" autocomplete="off"></div></div>'
      + fsel + '<div class="fcol"><label class="lbl" for="ffrom">Dari tanggal</label><input id="ffrom" type="date" class="form-control" value="' + st.from + '"></div><div class="fcol"><label class="lbl" for="fto">Sampai tanggal</label><input id="fto" type="date" class="form-control" value="' + st.to + '"></div>'
      + '<div class="fcol fcol-btn"><button type="button" class="btn btn-ghost" data-a="reset"><i class="bi bi-x-circle" aria-hidden="true"></i> Reset</button></div></div></div>'
      + '<div class="card-s tblcard"><div id="tw"></div><div class="pager" id="pg"></div></div>';
    $$('[data-f]', el).forEach(s => { s.value = st.f[s.dataset.f] || ''; });
    const rerender = debounce(() => { st.page = 1; VIEWS.mod.update(el, k); }, 160);
    el.addEventListener('input', e => {
      const t = e.target;
      if (t.id === 'fq') { st.q = t.value; rerender(); }
      else if (t.dataset && t.dataset.f !== undefined) { st.f[t.dataset.f] = t.value; st.page = 1; VIEWS.mod.update(el, k); }
      else if (t.id === 'ffrom') { st.from = t.value; st.page = 1; VIEWS.mod.update(el, k); }
      else if (t.id === 'fto') { st.to = t.value; st.page = 1; VIEWS.mod.update(el, k); }
      else if (t.id === 'ps') { st.ps = +t.value; st.page = 1; VIEWS.mod.update(el, k); }
    });
    el.addEventListener('click', e => {
      const b = e.target.closest('[data-a],[data-sort],[data-pg]'); if (!b) return;
      if (b.dataset.sort) { const s = b.dataset.sort; if (st.sk === s) st.sd *= -1; else { st.sk = s; st.sd = 1; } VIEWS.mod.update(el, k); return; }
      if (b.dataset.pg) { st.page = +b.dataset.pg; VIEWS.mod.update(el, k); const tb = $('.tblcard', el); if (tb) tb.scrollIntoView({ block: 'nearest' }); return; }
      const a = b.dataset.a, id = b.dataset.id;
      if (a === 'add') go('form:' + k);
      else if (a === 'edit') go('form:' + k, { id });
      else if (a === 'view') viewRecord(k, id);
      else if (a === 'del') delRecord(k, id);
      else if (a === 'reset') { st.q = ''; st.f = {}; st.from = st.to = ''; st.page = 1; $('#fq', el).value = ''; $$('[data-f]', el).forEach(s => s.value = ''); $('#ffrom', el).value = ''; $('#fto', el).value = ''; VIEWS.mod.update(el, k); }
      else if (a === 'pdf') openPrint(exportSpec(k));
      else if (a === 'xls') downloadXlsx(exportSpec(k));
    });
    VIEWS.mod.update(el, k);
  },
  update(el, k) {
    const M = S.schema[k], st = lst(k), rows = filterRows(k), total = rows.length, pages = Math.max(1, Math.ceil(total / st.ps));
    if (st.page > pages) st.page = pages;
    const slice = rows.slice((st.page - 1) * st.ps, st.page * st.ps);
    $('#cnt', el).textContent = total + ' data' + (total !== S.data[k].length ? ' (dari ' + S.data[k].length + ')' : '');
    const tw = $('#tw', el);
    if (!S.data[k].length) { tw.innerHTML = emptyHTML('Belum ada data', can(k, 'u') ? 'Mulai dengan menambahkan data pertama.' : '', can(k, 'u') ? '<button type="button" class="btn btn-accent mt-2" data-a="add"><i class="bi bi-plus-lg" aria-hidden="true"></i> Tambah Data</button>' : ''); $('#pg', el).innerHTML = ''; return; }
    if (!total) { tw.innerHTML = emptyHTML('Tidak ada data yang cocok', 'Ubah kata kunci atau filter.', '<button type="button" class="btn btn-ghost mt-2" data-a="reset">Reset filter</button>'); $('#pg', el).innerHTML = ''; return; }
    const act = r => '<div class="acts"><button type="button" class="ib" data-a="view" data-id="' + r.ID + '" aria-label="Lihat detail"><i class="bi bi-eye" aria-hidden="true"></i></button>'
      + (can(k, 'u') && canRow(r) ? '<button type="button" class="ib" data-a="edit" data-id="' + r.ID + '" aria-label="Ubah data"><i class="bi bi-pencil" aria-hidden="true"></i></button><button type="button" class="ib ib-del" data-a="del" data-id="' + r.ID + '" aria-label="Hapus data"><i class="bi bi-trash3" aria-hidden="true"></i></button>'
        : '<span class="ib off" title="Tidak ada hak ubah" aria-hidden="true"><i class="bi bi-lock"></i></span>') + '</div>';
    if (isMobile()) {
      tw.innerHTML = '<div class="cards">' + slice.map(r => {
        const nm = r.NAMA || r[M.fields[0].k] || '', meta = M.fields.filter(f => f.k !== 'NAMA' && f.t !== 'textarea' && r[f.k] !== '' && r[f.k] != null).slice(0, 6);
        return '<article class="rcard"><header><strong>' + esc(nm) + '</strong>' + (r.NIP ? '<span class="mono muted">' + esc(r.NIP) + '</span>' : '') + '</header><dl>'
          + meta.filter(f => f.k !== 'NIP').map(f => '<div><dt>' + esc(f.l) + '</dt><dd>' + cellHTML(f, r) + '</dd></div>').join('') + '</dl><footer><small class="muted">' + esc(r._pencatat || '') + '</small>' + act(r) + '</footer></article>';
      }).join('') + '</div>';
    } else {
      const th = (k2, l, cls) => '<th class="' + (cls || '') + '" scope="col"><button type="button" class="th-b" data-sort="' + k2 + '" aria-label="Urutkan berdasarkan ' + esc(l) + '">' + esc(l) + (st.sk === k2 ? '<i class="bi bi-caret-' + (st.sd > 0 ? 'up' : 'down') + '-fill" aria-hidden="true"></i>' : '') + '</button></th>';
      let sc = 0; const stk = [];
      M.fields.forEach(f => { if (f.sticky && sc < 2) { stk[M.fields.indexOf(f)] = 's' + (++sc); } });
      const head = '<th class="c-no s0">No</th>' + M.fields.map((f, i) => th(f.k, f.l, (stk[i] || '') + (f.t === 'number' ? ' tr' : ''))).join('') + th('_pencatat', 'Diinput Oleh') + '<th class="c-act" scope="col">Aksi</th>';
      const off = (st.page - 1) * st.ps;
      const body = slice.map((r, i) => '<tr><td class="c-no s0">' + (off + i + 1) + '</td>' + M.fields.map((f, j) => '<td class="' + (stk[j] || '') + (f.t === 'number' ? ' tr' : '') + (f.t === 'textarea' ? ' wrap' : '') + '">' + cellHTML(f, r) + '</td>').join('') + '<td>' + esc(r._pencatat || '') + '</td><td class="c-act">' + act(r) + '</td></tr>').join('');
      let foot = '';
      if (M.cnt || M.sum) {
        const keys = M.sum || [M.cnt];
        foot = '<tfoot><tr><td class="s0"></td>' + M.fields.map((f, i) => '<td class="' + (f.t === 'number' ? 'tr' : '') + '">' + (i === 0 ? '<strong>Total</strong>' : (keys.indexOf(f.k) >= 0 ? '<strong>' + rows.reduce((s, r) => s + (+r[f.k] || 0), 0) + '</strong>' : '')) + '</td>').join('') + '<td></td><td></td></tr></tfoot>';
      }
      tw.innerHTML = '<div class="tbl-wrap"><table class="tbl"><thead><tr>' + head + '</tr></thead><tbody>' + body + '</tbody>' + foot + '</table></div>';
    }
    const from = (st.page - 1) * st.ps + 1, to = Math.min(total, st.page * st.ps);
    let pb = ''; const win = [];
    for (let p = 1; p <= pages; p++) if (p === 1 || p === pages || Math.abs(p - st.page) <= 1) win.push(p);
    let last = 0; win.forEach(p => { if (p - last > 1) pb += '<span class="pg-gap">…</span>'; pb += '<button type="button" class="pgb' + (p === st.page ? ' on' : '') + '" data-pg="' + p + '"' + (p === st.page ? ' aria-current="page"' : '') + ' aria-label="Halaman ' + p + '">' + p + '</button>'; last = p; });
    $('#pg', el).innerHTML = '<span class="muted small">Menampilkan ' + from + '–' + to + ' dari ' + total + ' data</span><div class="pgs"><button type="button" class="pgb" data-pg="' + Math.max(1, st.page - 1) + '" ' + (st.page === 1 ? 'disabled' : '') + ' aria-label="Sebelumnya"><i class="bi bi-chevron-left" aria-hidden="true"></i></button>' + pb + '<button type="button" class="pgb" data-pg="' + Math.min(pages, st.page + 1) + '" ' + (st.page === pages ? 'disabled' : '') + ' aria-label="Berikutnya"><i class="bi bi-chevron-right" aria-hidden="true"></i></button>'
      + '<select id="ps" class="form-select form-select-sm ps" aria-label="Baris per halaman">' + [10, 25, 50].map(n => '<option ' + (n === st.ps ? 'selected' : '') + '>' + n + '</option>').join('') + '</select></div>';
  }
};
const emptyHTML = (t, s, extra) => '<div class="empty"><i class="bi bi-inbox" aria-hidden="true"></i><strong>' + esc(t) + '</strong><span class="muted">' + esc(s || '') + '</span>' + (extra || '') + '</div>';
window.addEventListener('resize', debounce(() => {
  const m = isMobile(); if (m === window._wasMobile) return; window._wasMobile = m;
  markAllDirty(); refreshCurrent();
}, 200));

function viewRecord(k, id) {
  const M = S.schema[k], r = S.data[k].find(x => x.ID === id); if (!r) return;
  let sec = '', html = '';
  M.fields.forEach(f => {
    if (f.sec && f.sec !== sec) { if (sec) html += '</dl>'; sec = f.sec; html += '<h3 class="dsec">' + esc(f.sec) + '</h3><dl class="dgrid">'; }
    html += '<div class="' + (f.t === 'textarea' ? 'full' : '') + '"><dt>' + esc(f.l) + '</dt><dd>' + cellHTML(f, r) + '</dd></div>';
  });
  html += '</dl><h3 class="dsec">Informasi Pencatat</h3><dl class="dgrid"><div><dt>Diinput oleh</dt><dd>' + esc(r._pencatat || '—') + '</dd></div><div><dt>Tim kerja</dt><dd>' + esc(timName(r.ID_TIM) || '—') + '</dd></div><div><dt>Tanggal input</dt><dd>' + fmtDT(r.DIBUAT) + '</dd></div><div><dt>Terakhir diubah</dt><dd>' + fmtDT(r.DIUBAH) + '</dd></div></dl>';
  openModal({
    title: 'Detail ' + M.title, body: html, size: 'modal-lg',
    footer: [{ label: 'Tutup', onClick: closeModal }].concat(can(k, 'u') && canRow(r) ? [{ label: '<i class="bi bi-pencil" aria-hidden="true"></i> Ubah', cls: 'btn-accent', onClick: () => { closeModal(); go('form:' + k, { id }); } }] : [])
  });
}
function delRecord(k, id) {
  const M = S.schema[k], r = S.data[k].find(x => x.ID === id); if (!r) return;
  confirmBox({
    title: 'Hapus data ini?', msg: (r.NAMA ? r.NAMA + ' — ' : '') + 'Data yang dihapus tidak dapat dikembalikan.', okText: 'Hapus', danger: true,
    onOk() {
      S.data[k] = S.data[k].filter(x => x.ID !== id);   // optimistic
      markAllDirty(); refreshCurrent(); persist(); toast('Data dihapus.');
      enqueue('apiDeleteRecord', [k, id]);
    }
  });
}

// ═══════════════════════════════════════════════════════════
// FORM TAMBAH / UBAH (generik)
// ═══════════════════════════════════════════════════════════
const strip = r => { const o = {}; Object.keys(r).forEach(x => { if (x[0] !== '_') o[x] = r[x]; }); return o; };
function fieldHTML(f, val) {
  const id = 'f_' + f.k, req = f.req ? ' <span class="req" aria-hidden="true">*</span><span class="sr">(wajib)</span>' : '';
  let inp; val = val == null ? '' : val;
  if (f.t === 'select') {
    let opts = (S.masters[f.m] || []).filter(x => x.aktif).map(x => x.nama);
    if (val && opts.indexOf(val) < 0) opts.push(val);
    inp = '<select class="form-select" id="' + id + '" name="' + f.k + '"' + (f.req ? ' required' : '') + '><option value="">— Pilih —</option>' + opts.map(o => '<option value="' + esc(o) + '"' + (o === val ? ' selected' : '') + '>' + esc(o) + '</option>').join('') + '</select>';
  } else if (f.t === 'year') {
    const y = new Date().getFullYear(); let o = ''; for (let i = y + 1; i >= 1970; i--) o += '<option' + (String(i) === String(val) ? ' selected' : '') + '>' + i + '</option>';
    inp = '<select class="form-select" id="' + id + '" name="' + f.k + '"><option value="">— Pilih —</option>' + o + '</select>';
  } else if (f.t === 'textarea') inp = '<textarea class="form-control" id="' + id + '" name="' + f.k + '" rows="4" maxlength="1000">' + esc(val) + '</textarea>';
  else if (f.t === 'number') inp = '<input class="form-control" type="number" inputmode="numeric" step="1" min="' + (f.min || 0) + '" id="' + id + '" name="' + f.k + '" value="' + esc(val) + '">';
  else if (f.t === 'date') inp = '<input class="form-control" type="date" id="' + id + '" name="' + f.k + '" value="' + esc(val) + '">';
  else if (f.t === 'nip') inp = '<input class="form-control mono" type="text" inputmode="numeric" maxlength="18" autocomplete="off" id="' + id + '" name="' + f.k + '" value="' + esc(val) + '" placeholder="18 digit angka">';
  else if (f.t === 'auto') inp = '<div class="auto-box" id="' + id + '" aria-live="polite"><i class="bi bi-stars" aria-hidden="true"></i> <span>—</span> <small class="tag">Otomatis</small></div>';
  else inp = '<input class="form-control" type="text" maxlength="300" id="' + id + '" name="' + f.k + '" value="' + esc(val) + '" autocomplete="off">';
  return '<div class="' + (f.full || f.t === 'textarea' ? 'col-12' : 'col-md-6') + '"><label class="lbl" for="' + id + '">' + esc(f.l) + req + '</label>' + inp
    + '<div class="fb" id="e_' + f.k + '" role="alert"></div>' + (f.hint ? '<div class="hint">' + esc(f.hint) + '</div>' : '') + '</div>';
}
function collect(M) {
  const d = {};
  M.fields.forEach(f => { if (f.t === 'auto') return; const e = $('#f_' + f.k); let v = e ? e.value.trim() : ''; d[f.k] = f.t === 'number' ? (v === '' ? '' : Number(v)) : v; });
  return d;
}
function validateClient(M, k, d, old) {
  const err = {}, yr = new Date().getFullYear();
  M.fields.forEach(f => {
    if (f.t === 'auto') return; const v = d[f.k];
    if (v === '' || v == null) { if (f.req) err[f.k] = f.l + ' wajib diisi.'; return; }
    if (f.t === 'nip' && !/^\d{18}$/.test(v)) err[f.k] = 'NIP harus 18 digit angka.';
    else if (f.t === 'number' && (!Number.isInteger(v) || v < (f.min || 0))) err[f.k] = f.l + ' harus bilangan bulat ≥ ' + (f.min || 0) + '.';
    else if (f.t === 'year' && (!/^\d{4}$/.test(v) || v < 1950 || v > yr + 1)) err[f.k] = 'Tahun tidak valid.';
    else if (f.t === 'select') { const ok = (S.masters[f.m] || []).some(x => x.nama === v && x.aktif) || (old && old[f.k] === v); if (!ok) err[f.k] = f.l + ' tidak terdapat pada data master.'; }
  });
  if (k === 'kepangkatan') {
    const us = +d.USUL_MASUK || 0, ds = d.DISETUJUI === '' ? null : +d.DISETUJUI, dt = d.DITETAPKAN === '' ? null : +d.DITETAPKAN;
    if (ds !== null && ds > us) err.DISETUJUI = 'Disetujui tidak boleh melebihi Usul Masuk.';
    if (dt !== null && dt > (ds === null ? 0 : ds)) err.DITETAPKAN = 'Ditetapkan tidak boleh melebihi Disetujui.';
  }
  if (k === 'pengangkatan_jpt' && d.TMT_JABATAN_SAAT_INI && d.TMT_JABATAN_PERTAMA_KALI && d.TMT_JABATAN_SAAT_INI < d.TMT_JABATAN_PERTAMA_KALI) err.TMT_JABATAN_SAAT_INI = 'TMT Jabatan Saat Ini tidak boleh lebih awal dari TMT Jabatan Pertama Kali.';
  if (k === 'pelatihan_asn') {
    const pe = +d.JUMLAH_PESERTA || 0;
    if (d.JUMLAH_SELESAI !== '' && +d.JUMLAH_SELESAI > pe) err.JUMLAH_SELESAI = 'Jumlah Selesai tidak boleh melebihi Jumlah Peserta.';
    if (d.TMT_MULAI && d.TMT_SELESAI && d.TMT_SELESAI < d.TMT_MULAI) err.TMT_SELESAI = 'TMT Selesai tidak boleh lebih awal dari TMT Mulai.';
  }
  if (k === 'tugas_belajar' && d.TMT_TUGAS_BELAJAR && d.TMT_SELESAI && d.TMT_SELESAI < d.TMT_TUGAS_BELAJAR) err.TMT_SELESAI = 'TMT Selesai tidak boleh lebih awal dari TMT Tugas Belajar.';
  return err;
}
function showErrs(M, err) {
  M.fields.forEach(f => {
    const e = $('#e_' + f.k), i = $('#f_' + f.k); if (!e) return;
    e.textContent = err[f.k] || ''; if (i) { i.classList.toggle('is-invalid', !!err[f.k]); i.setAttribute('aria-invalid', err[f.k] ? 'true' : 'false'); }
  });
  const first = Object.keys(err)[0]; if (first) { const i = $('#f_' + first); if (i) { i.scrollIntoView({ block: 'center', behavior: reduceMotion() ? 'auto' : 'smooth' }); i.focus({ preventScroll: true }); } }
}
function upsertLocal(k, rec) {
  const a = S.data[k], i = a.findIndex(x => x.ID === rec.ID);
  const M = S.schema[k]; rec._h = (M.fields.map(f => rec[f.k]).join(' ') + ' ' + (rec._pencatat || '')).toLowerCase();
  if (i >= 0) a[i] = rec; else a.unshift(rec);
}
VIEWS.form = {
  remount: true, transient: true, noRefresh: true,
  title: (k, p) => (p && p.id ? 'Ubah Data ' : 'Tambah Data ') + S.schema[k].title,
  mount(el, k, p) {
    const M = S.schema[k], id = p && p.id, old = id ? S.data[k].find(r => r.ID === id) : null;
    if (id && (!old || !canRow(old))) { toast('Data tidak ditemukan atau Anda tidak berhak mengubahnya.', 'warning'); setTimeout(() => goBack('mod:' + k), 0); return; }
    const dkey = 'sp_draft_' + S.user.id + '_' + k, draft = !old ? LS.get(dkey) : null;
    const src = old || draft || {};
    let html = '<div class="ph"><div><button type="button" class="btn btn-ghost back" data-a="back"><i class="bi bi-arrow-left" aria-hidden="true"></i> Kembali</button><h1 class="h1">' + (old ? 'Ubah Data ' : 'Tambah Data ') + esc(M.title) + '</h1></div></div>'
      + (draft ? '<div class="banner" id="draftBn"><i class="bi bi-clock-history" aria-hidden="true"></i><span>Draf yang belum disimpan dipulihkan.</span><button type="button" class="btn btn-sm btn-ghost" data-a="discard">Buang draf</button></div>' : '')
      + '<form id="frm" novalidate>';
    let sec = null;
    M.fields.forEach(f => {
      if (f.sec && f.sec !== sec) { if (sec !== null) html += '</div></section>'; sec = f.sec; html += '<section class="card-s fsec"><h2 class="h3">' + esc(f.sec) + '</h2><div class="row g-3">'; }
      html += fieldHTML(f, src[f.k]);
    });
    html += '</div></section>';
    html += '<section class="card-s fsec ro"><h2 class="h3">Informasi Pencatat</h2><div class="row g-3"><div class="col-md-4"><div class="lbl">Diinput oleh</div><div class="ro-v">' + esc(old ? (old._pencatat || '—') : S.user.nama) + '</div></div><div class="col-md-4"><div class="lbl">Tim kerja</div><div class="ro-v">' + esc(old ? (timName(old.ID_TIM) || '—') : (S.user.timNama || '—')) + '</div></div><div class="col-md-4"><div class="lbl">Tanggal input</div><div class="ro-v">' + fmtDT(old ? old.DIBUAT : nowStr()) + '</div></div></div></section>';
    html += '<div class="actbar"><button type="button" class="btn btn-outline-navy" data-a="back">Batal</button><button type="submit" class="btn btn-accent" id="btnSave"><i class="bi bi-check2" aria-hidden="true"></i> Simpan</button></div></form>';
    el.innerHTML = html;
    const upd = () => { if (k === 'pelatihan_asn') { const pe = $('#f_JUMLAH_PESERTA').value, se = $('#f_JUMLAH_SELESAI').value; $('#f_JUMLAH_TIDAK_SELESAI span').textContent = (pe !== '' && se !== '') ? String(+pe - +se) : '—'; } if (k === 'pengangkatan_jpt') { const t = $('#f_TMT_JABATAN_SAAT_INI').value; $('#f_LAMANYA_DALAM_JABATAN_SAAT_INI span').textContent = t ? lamaStr(t) || '—' : '—'; $('#f_PROYEKSI_5_TAHUN span').textContent = t ? fmtD(addYears(t, 5)) : '—'; } };
    upd();
    const saveDraft = debounce(() => { if (!old) LS.set(dkey, collect(M)); }, 600);
    el.oninput = e => {
      const t = e.target; if (t.id && t.id.indexOf('f_') === 0) {
        t.classList.remove('is-invalid'); const er = $('#e_' + t.id.slice(2)); if (er) er.textContent = '';
        if (t.id === 'f_NIP') { t.value = t.value.replace(/\D/g, '').slice(0, 18); dupNip(); }
        upd(); saveDraft();
      }
    };
    el.onchange = () => upd();
    const dupNip = () => {
      const e = $('#f_NIP'); if (!e) return; let w = $('#nipWarn'); const v = e.value;
      const dup = v.length === 18 && S.data[k].some(r => r.NIP === v && (!old || r.ID !== old.ID));
      if (dup && !w) { w = document.createElement('div'); w.id = 'nipWarn'; w.className = 'warn-i'; w.innerHTML = '<i class="bi bi-exclamation-triangle-fill" aria-hidden="true"></i> NIP ini sudah pernah dicatat pada modul ini. Periksa kembali (tetap dapat disimpan).'; e.parentNode.appendChild(w); }
      else if (!dup && w) w.remove();
    };
    el.onclick = ev => {
      const b = ev.target.closest('[data-a]'); if (!b) return;
      if (b.dataset.a === 'back') goBack('mod:' + k);
      else if (b.dataset.a === 'discard') { LS.del(dkey); VIEWS.form.mount(el, k, p); }
    };
    $('#frm', el).addEventListener('submit', ev => {
      ev.preventDefault();
      const d = collect(M), err = validateClient(M, k, d, old);
      if (Object.keys(err).length) { showErrs(M, err); toast('Periksa kembali isian yang ditandai.', 'warning'); return; }
      const now = nowStr();
      const rec = old ? Object.assign({}, old, d, { DIUBAH: now }) : Object.assign({}, d, { ID: uid(), ID_PENCATAT: S.user.id, ID_TIM: S.user.timId || '', DIBUAT: now, DIUBAH: now, _pencatat: S.user.nama });
      if (k === 'pengangkatan_jpt') applyJPT(rec);
      if (k === 'pelatihan_asn') rec.JUMLAH_TIDAK_SELESAI = (+rec.JUMLAH_PESERTA || 0) - (+rec.JUMLAH_SELESAI || 0);
      upsertLocal(k, rec); LS.del(dkey);              // UI & state berubah seketika
      markAllDirty(); persist(); toast('Data tersimpan.');
      const lastH = S.hist[S.hist.length - 1]; if (lastH && lastH.route === 'mod:' + k) S.hist.pop();
      go('mod:' + k, {}, { noHist: true });
      enqueue('apiSaveRecord', [k, strip(rec)], srv => { if (srv) { upsertLocal(k, srv); markAllDirty(); refreshCurrent(); persist(); } });
    });
    dupNip();
  }
};

// ═══════════════════════════════════════════════════════════
// GRAFIK (Chart.js dimuat malas; seluruh data dihitung lokal → instan)
// ═══════════════════════════════════════════════════════════
const CH = {}, PAL = ['#12355B', '#0E9AA7', '#E8A33D', '#6366F1', '#10B981', '#F43F5E', '#64748B'];
async function drawChart(id, cfg) {
  try { await loadScript('chart'); } catch (e) { const c = document.getElementById(id); if (c && c.parentNode) c.parentNode.innerHTML = '<p class="muted small p-3">Grafik tidak dapat dimuat. Periksa koneksi internet.</p>'; return; }
  const el = document.getElementById(id); if (!el) return;
  if (CH[id]) CH[id].destroy();
  Chart.defaults.font.family = "Inter, system-ui, sans-serif"; Chart.defaults.color = cssVar('--tx2');
  const grid = { color: cssVar('--bd') }, o = cfg.options = cfg.options || {};
  o.responsive = true; o.maintainAspectRatio = false; o.animation = reduceMotion() ? false : { duration: 250 };
  o.plugins = Object.assign({ legend: { position: 'bottom', labels: { boxWidth: 12, usePointStyle: true } } }, o.plugins || {});
  if (cfg.type !== 'doughnut' && cfg.type !== 'pie') {
    o.scales = Object.assign({ x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true } }, y: { grid, beginAtZero: true, ticks: { precision: 0 } } }, o.scales || {});
  }
  CH[id] = new Chart(el, cfg);
}
const chartBox = (id, label, h) => '<div class="chart-box" style="height:' + (h || 260) + 'px"><canvas id="' + id + '" role="img" aria-label="' + esc(label) + '"></canvas></div>';
const donutOpts = (labels, vals, cols) => ({ type: 'doughnut', data: { labels, datasets: [{ data: vals, backgroundColor: cols || PAL, borderWidth: 0 }] }, options: { cutout: '62%' } });

// ═══════════════════════════════════════════════════════════
// DASHBOARD
// ═══════════════════════════════════════════════════════════
const dst = () => (S.ui.dash = S.ui.dash || { y: new Date().getFullYear(), m: new Date().getMonth() + 1, tim: '' });
const metric = (k, rows) => { const M = S.schema[k]; return M.cnt ? rows.reduce((s, r) => s + (+r[M.cnt] || 0), 0) : rows.length; };
function periodRows(k, d) {
  const M = S.schema[k];
  return S.data[k].filter(r => { if (d.tim && r.ID_TIM !== d.tim) return false; const dt = repDate(M, r, k); if (+dt.slice(0, 4) !== d.y) return false; return !d.m || +dt.slice(5, 7) === d.m; });
}
function yearOptions() {
  const set = new Set([new Date().getFullYear()]);
  modKeys().forEach(k => S.data[k].forEach(r => { const y = +repDate(S.schema[k], r, k).slice(0, 4); if (y > 1990) set.add(y); }));
  return Array.from(set).sort((a, b) => b - a);
}
const kpi = (ic, tone, label, val, extra) => '<div class="kpi kpi-' + tone + '"><span class="kpi-ic"><i class="bi ' + ic + '" aria-hidden="true"></i></span><div><div class="kpi-l">' + esc(label) + '</div><div class="kpi-v">' + val + '</div>' + (extra ? '<div class="kpi-s">' + extra + '</div>' : '') + '</div></div>';
function tugasMini(list) {
  if (!list.length) return emptyHTML('Belum ada penugasan', '');
  return '<div class="tbl-wrap"><table class="tbl tbl-sm"><thead><tr><th>Program</th><th>Kepada</th><th>Progres</th><th>Status</th><th>Target</th></tr></thead><tbody>' + list.map(t => '<tr class="clk" data-tid="' + t.ID + '"><td>' + esc(t.PROGRAM) + '</td><td>' + esc(t.DITUGASKAN_KEPADA) + '</td><td>' + progHTML(t.PROGRES) + '</td><td>' + badge('tugas', t.STATUS) + '</td><td>' + fmtD(t.TARGET_SELESAI) + '</td></tr>').join('') + '</tbody></table></div>';
}
const progHTML = p => '<div class="prog-w"><div class="prog" role="progressbar" aria-valuenow="' + p + '" aria-valuemin="0" aria-valuemax="100"><i style="width:' + p + '%"></i></div><span class="num">' + p + '%</span></div>';
VIEWS.dashboard = {
  title: () => 'Beranda',
  mount(el) {
    el.onclick = e => {
      const a = e.target.closest('[data-go]'); if (a) { go(a.dataset.go); return; }
      const r = e.target.closest('[data-tid]'); if (r && !r.classList.contains('ni')) go('tugasDetail', { id: r.dataset.tid });
    };
    el.oninput = e => { const t = e.target, d = dst(); if (t.id === 'dY') d.y = +t.value; else if (t.id === 'dM') d.m = +t.value; else if (t.id === 'dT') d.tim = t.value; else return; VIEWS.dashboard.update(el); };
    VIEWS.dashboard.update(el);
  },
  update(el) {
    const d = dst(), me = S.user, td = todayISO(), all = isAll(), keys = modKeys().filter(k => can(k, 'l'));
    let tg = can('penugasan') ? S.tugas : []; if (d.tim) tg = tg.filter(t => t.TIM_ID === d.tim);
    const mine = S.tugas.filter(t => t.DITUGASKAN_KEPADA_ID === me.id), rem = reminders();
    const counts = {}; keys.forEach(k => { counts[k] = metric(k, periodRows(k, d)); });
    const totalData = keys.reduce((s, k) => s + counts[k], 0), per = (d.m ? MONF[d.m - 1] + ' ' : '') + d.y;
    let h = '<div class="ph"><div><h1 class="h1">Beranda</h1><p class="sub">Selamat datang, ' + esc(me.nama.split(' ')[0]) + '. ' + esc(fmtD(td)) + '</p></div></div>';
    if (all) {
      h += '<div class="card-s filters"><div class="fgrid"><div class="fcol"><label class="lbl" for="dY">Tahun</label><select id="dY" class="form-select">' + yearOptions().map(y => '<option' + (y === d.y ? ' selected' : '') + '>' + y + '</option>').join('') + '</select></div>'
        + '<div class="fcol"><label class="lbl" for="dM">Bulan</label><select id="dM" class="form-select"><option value="0">Semua bulan</option>' + MONF.map((m, i) => '<option value="' + (i + 1) + '"' + (d.m === i + 1 ? ' selected' : '') + '>' + m + '</option>').join('') + '</select></div>'
        + '<div class="fcol"><label class="lbl" for="dT">Tim</label><select id="dT" class="form-select"><option value="">Semua tim</option>' + (S.masters.M_TimKerja || []).filter(t => t.aktif).map(t => '<option value="' + t.id + '"' + (d.tim === t.id ? ' selected' : '') + '>' + esc(t.nama) + '</option>').join('') + '</select></div></div></div>';
      const tot = tg.filter(t => t.STATUS !== 'Dibatalkan').length, done = tg.filter(t => t.STATUS === 'Selesai').length, pct = tot ? Math.round(done / tot * 100) : 0;
      h += '<div class="kpis">' + kpi('bi-pause-circle', 'warn', 'Penugasan Tertunda', tg.filter(t => t.STATUS === 'Tertunda').length)
        + '<div class="kpi kpi-ok"><div class="ring" style="--p:' + pct + '"><span>' + pct + '%</span></div><div><div class="kpi-l">Penyelesaian Tugas</div><div class="kpi-s">' + done + ' dari ' + tot + ' tugas</div></div></div>'
        + kpi('bi-alarm', 'bad', 'Melewati Tenggat', tg.filter(t => openTugas(t) && t.TARGET_SELESAI < td).length)
        + kpi('bi-folder2-open', 'info', 'Total Data (' + per + ')', totalData) + '</div>';
    } else {
      const near = mine.filter(t => openTugas(t) && daysBetween(td, t.TARGET_SELESAI) <= (S.cfg.reminderDays || 3)).length;
      h += '<div class="kpis">' + kpi('bi-clipboard2-check', 'info', 'Tugas Saya', mine.length) + kpi('bi-play-circle', 'ok', 'Sedang Berjalan', mine.filter(t => t.STATUS === 'Sedang Berjalan').length)
        + kpi('bi-alarm', 'warn', 'Mendekati Tenggat', near) + kpi('bi-folder2-open', 'info', (me.role === ROLE.KT ? 'Data Tim' : 'Data Saya') + ' (' + per + ')', totalData) + '</div>';
      h += '<div class="card-s"><h2 class="h3"><i class="bi bi-alarm" aria-hidden="true"></i> Pengingat Tenggat</h2>' + (rem.length ? '<ul class="rem">' + rem.slice(0, 5).map(r => '<li data-tid="' + r.tugasId + '" class="clk"><span>' + esc(r.pesan) + '</span><span class="chip ' + (r.d < 0 ? 'chip-bad' : 'chip-warn') + '">' + (r.d < 0 ? 'Terlambat' : 'H-' + r.d) + '</span></li>').join('') + '</ul>' : '<p class="muted">Tidak ada tugas yang mendekati tenggat.</p>') + '</div>';
    }
    h += '<div class="mods">' + keys.map(k => '<button type="button" class="mod-c" data-go="mod:' + k + '"><i class="bi ' + S.schema[k].icon + '" aria-hidden="true"></i><span class="mc-n">' + counts[k] + '</span><span class="mc-l">' + esc(S.schema[k].title) + '</span></button>').join('') + '</div>';
    h += '<div class="grid2"><div class="card-s"><h2 class="h3">Data per Layanan — ' + esc(per) + '</h2>' + chartBox('chBar', 'Grafik batang jumlah data per layanan') + '</div>'
      + '<div class="card-s"><h2 class="h3">Status Penugasan</h2>' + (tg.length ? chartBox('chDon', 'Diagram donat status penugasan') : emptyHTML('Belum ada penugasan', '')) + '</div></div>';
    h += '<div class="grid2"><div class="card-s"><h2 class="h3">Tren per Bulan — ' + d.y + '</h2>' + chartBox('chLine', 'Grafik garis tren data per bulan') + '</div>'
      + '<div class="card-s"><div class="card-h"><h2 class="h3">' + (all ? 'Penugasan Terbaru' : 'Tugas Saya') + '</h2>' + (can('penugasan') ? '<button type="button" class="btn btn-sm btn-ghost" data-go="tugas">Lihat semua</button>' : '') + '</div>' + tugasMini((all ? tg : mine).slice(0, 5)) + '</div></div>';
    if (!all && can('penugasan') && (me.role === ROLE.KT || can('asisten_ai'))) {
      h += '<div class="quick">' + (can(keys[0] || 'x', 'u') ? '<button type="button" class="qa" data-go="mod:' + keys[0] + '"><i class="bi bi-plus-circle" aria-hidden="true"></i><span><b>Input Data Baru</b><small>Catat layanan kepegawaian</small></span></button>' : '')
        + (me.role === ROLE.KT ? '<button type="button" class="qa" data-go="tugas"><i class="bi bi-clipboard2-plus" aria-hidden="true"></i><span><b>Buat Penugasan</b><small>Untuk anggota tim</small></span></button>' : '')
        + (can('asisten_ai') ? '<button type="button" class="qa" data-go="ai"><i class="bi bi-stars" aria-hidden="true"></i><span><b>Buka Asisten AI</b><small>Susun laporan kegiatan</small></span></button>' : '') + '</div>';
    }
    const nt = allNotifs().slice(0, 5);
    h += '<div class="card-s"><div class="card-h"><h2 class="h3">Notifikasi Terbaru</h2><button type="button" class="btn btn-sm btn-ghost" data-go="notif">Lihat semua</button></div>' + (nt.length ? notifListHTML(nt) : '<p class="muted">Tidak ada notifikasi.</p>') + '</div>';
    el.innerHTML = h;
    const labs = keys.map(k => S.schema[k].title);
    drawChart('chBar', { type: 'bar', data: { labels: labs, datasets: [{ label: 'Jumlah', data: keys.map(k => counts[k]), backgroundColor: keys.map((k, i) => PAL[i % PAL.length]), borderRadius: 6 }] }, options: { plugins: { legend: { display: false } }, indexAxis: isMobile() ? 'y' : 'x' } });
    if (tg.length) { const sc = TUGAS_STATUS.map(s => tg.filter(t => t.STATUS === s).length); drawChart('chDon', donutOpts(TUGAS_STATUS, sc, ['#94A3B8', '#2563EB', '#E8A33D', '#10B981', '#F43F5E'])); }
    const mon = Array(12).fill(0); keys.forEach(k => periodRows(k, { y: d.y, m: 0, tim: d.tim }).forEach(r => { const m = +repDate(S.schema[k], r, k).slice(5, 7) - 1; const M = S.schema[k]; if (m >= 0) mon[m] += M.cnt ? (+r[M.cnt] || 0) : 1; }));
    drawChart('chLine', { type: 'line', data: { labels: MON, datasets: [{ label: 'Total data', data: mon, borderColor: '#0E9AA7', backgroundColor: 'rgba(14,154,167,.15)', fill: true, tension: .3, pointRadius: 3 }] }, options: { plugins: { legend: { display: false } } } });
  }
};

// ═══════════════════════════════════════════════════════════
// NOTIFIKASI
// ═══════════════════════════════════════════════════════════
const notifIc = j => j === 'Pengumuman' ? ['bi-pin-angle', 'info'] : j === 'Laporan Baru' ? ['bi-megaphone', 'warn'] : j === 'Tanggapan Laporan' ? ['bi-chat-left-text', 'ok'] : j === 'Penugasan Baru' ? ['bi-clipboard2-plus', 'ok'] : j === 'Pengingat Tenggat' ? ['bi-alarm', 'warn'] : ['bi-arrow-repeat', 'info'];
function notifListHTML(list) {
  return '<ul class="nlist">' + list.map(n => { const ic = notifIc(n.jenis); return '<li><button type="button" class="ni' + (n.dibaca ? '' : ' unread') + '" data-nid="' + esc(n.id) + '" data-tid="' + esc(n.tugasId || '') + '"><span class="ni-ic ni-' + ic[1] + '"><i class="bi ' + ic[0] + '" aria-hidden="true"></i></span><span class="ni-b"><b>' + esc(n.judul) + '</b><span>' + esc(n.pesan) + '</span><small class="muted">' + (n.virtual ? 'Hari ini' : fmtDT(n.waktu)) + '</small></span>' + (n.dibaca ? '' : '<i class="dot" aria-label="Belum dibaca"></i>') + '</button></li>'; }).join('') + '</ul>';
}
function openNotif(id, tid) {
  markRead([id]);
  if (tid && tid.indexOf('png:') === 0) { const pid = tid.slice(4); if (S.pengumuman.some(x => x.id === pid)) { const g = pgst(); g.q = ''; g.open[pid] = true; g.focus = pid; markAllDirty(); go('pengumuman'); } return; }
  if (tid && tid.indexOf('lap:') === 0) { const lid = tid.slice(4); if (lapById(lid)) go('laporanDetail', { id: lid }); return; }
  if (tid && S.tugas.some(t => t.ID === tid)) go('tugasDetail', { id: tid });
}
document.addEventListener('click', e => { const b = e.target.closest('.ni[data-nid]'); if (b) openNotif(b.dataset.nid, b.dataset.tid); });
VIEWS.notif = {
  title: () => 'Notifikasi',
  mount(el) {
    el.innerHTML = '<div class="ph"><div><h1 class="h1">Notifikasi</h1><p class="sub" id="nSub"></p></div><div class="ph-act"><button type="button" class="btn btn-outline-navy" id="nAll"><i class="bi bi-check2-all" aria-hidden="true"></i><span>Tandai Semua Dibaca</span></button></div></div>'
      + '<div class="card-s"><div class="tabs" role="tablist" id="nTabs"></div><div id="nList"></div></div>';
    $('#nAll', el).onclick = () => { const ids = allNotifs().filter(n => !n.dibaca).map(n => n.id); if (ids.length) { markRead(ids); toast('Semua notifikasi ditandai dibaca.'); } };
    $('#nTabs', el).onclick = e => { const b = e.target.closest('[data-t]'); if (!b) return; (S.ui.nt = b.dataset.t); VIEWS.notif.update(el); };
    VIEWS.notif.update(el);
  },
  update(el) {
    const t = S.ui.nt || 'Semua', all = allNotifs(), un = all.filter(n => !n.dibaca).length;
    const tabs = [['Semua', 'Semua'], ['Belum', 'Belum Dibaca'], ['Penugasan Baru', 'Penugasan Baru'], ['Pengingat Tenggat', 'Pengingat Tenggat'], ['Perubahan Status', 'Perubahan Status']];
    $('#nTabs', el).innerHTML = tabs.map(x => '<button type="button" role="tab" class="tab' + (x[0] === t ? ' on' : '') + '" data-t="' + x[0] + '" aria-selected="' + (x[0] === t) + '">' + x[1] + '</button>').join('');
    const list = all.filter(n => t === 'Semua' ? true : t === 'Belum' ? !n.dibaca : n.jenis === t);
    $('#nList', el).innerHTML = list.length ? notifListHTML(list) : emptyHTML('Tidak ada notifikasi', '');
    $('#nSub', el).textContent = un ? un + ' belum dibaca' : 'Semua sudah dibaca';
  }
};

// ═══════════════════════════════════════════════════════════
// PENUGASAN
// ═══════════════════════════════════════════════════════════
const tst = () => (S.ui.tugas = S.ui.tugas || { q: '', status: '', kepada: '', late: false, view: 'tabel', page: 1, ps: 10 });
const isMgr = t => isAll() || t.DITUGASKAN_OLEH_ID === S.user.id || (S.user.role === ROLE.KT && S.user.timId && t.TIM_ID === S.user.timId);
const canUpdT = t => can('penugasan', 'u') && (t.DITUGASKAN_KEPADA_ID === S.user.id || isMgr(t));
const canCreateT = () => can('penugasan', 'u') && (S.user.role === ROLE.KABID || S.user.role === ROLE.KT);
function filterTugas() {
  const st = tst(), q = st.q.trim().toLowerCase(), td = todayISO();
  return S.tugas.filter(t => {
    if (q && (t.PROGRAM + ' ' + t.DITUGASKAN_KEPADA + ' ' + t.DITUGASKAN_OLEH).toLowerCase().indexOf(q) < 0) return false;
    if (st.status && t.STATUS !== st.status) return false; if (st.kepada && t.DITUGASKAN_KEPADA_ID !== st.kepada) return false;
    if (st.late && !(openTugas(t) && t.TARGET_SELESAI < td)) return false; return true;
  });
}
const lateTag = t => openTugas(t) && t.TARGET_SELESAI < todayISO() ? ' <span class="late">Terlambat</span>' : '';
function tugasSpec() {
  const rows = filterTugas();
  return { title: 'Penugasan', sub: 'Dicetak untuk peran ' + S.user.role + ' — ' + rows.length + ' penugasan', headers: ['Program/Kegiatan', 'Ditugaskan Oleh', 'Ditugaskan Kepada', 'Tgl Mulai', 'Target Selesai', 'Progres (%)', 'Status', 'Kendala', 'Tindak Lanjut', 'Catatan Pemberi Tugas', 'Catatan Progres'],
    rows: rows.map(t => [t.PROGRAM, t.DITUGASKAN_OLEH, t.DITUGASKAN_KEPADA, fmtD(t.TGL_MULAI), fmtD(t.TARGET_SELESAI), t.PROGRES, t.STATUS, t.KENDALA, t.TINDAK_LANJUT, t.CATATAN, t.CATATAN_PROGRES || '']) };
}
VIEWS.tugas = {
  title: () => 'Penugasan',
  mount(el) {
    const st = tst();
    const people = Array.from(new Map(S.tugas.map(t => [t.DITUGASKAN_KEPADA_ID, t.DITUGASKAN_KEPADA])).entries());
    el.innerHTML = '<div class="ph"><div><h1 class="h1">Penugasan</h1><p class="sub" id="tCnt"></p></div><div class="ph-act">'
      + '<button type="button" class="btn btn-outline-navy" data-a="pdf"><i class="bi bi-file-earmark-pdf" aria-hidden="true"></i><span>Cetak PDF</span></button><button type="button" class="btn btn-outline-navy" data-a="xls"><i class="bi bi-file-earmark-excel" aria-hidden="true"></i><span>Ekspor Excel</span></button>'
      + (canCreateT() ? '<button type="button" class="btn btn-accent" data-a="add"><i class="bi bi-plus-lg" aria-hidden="true"></i><span>Buat Penugasan</span></button>' : '') + '</div></div>'
      + '<div class="card-s filters"><div class="fgrid"><div class="fcol fcol-q"><label class="lbl" for="tq">Pencarian</label><div class="inp-ic"><i class="bi bi-search" aria-hidden="true"></i><input id="tq" type="search" class="form-control" placeholder="Cari program atau nama" value="' + esc(st.q) + '" autocomplete="off"></div></div>'
      + '<div class="fcol"><label class="lbl" for="ts">Status</label><select id="ts" class="form-select"><option value="">Semua</option>' + TUGAS_STATUS.map(s => '<option' + (st.status === s ? ' selected' : '') + '>' + s + '</option>').join('') + '</select></div>'
      + (S.user.role !== ROLE.STAF ? '<div class="fcol"><label class="lbl" for="tk">Ditugaskan kepada</label><select id="tk" class="form-select"><option value="">Semua</option>' + people.map(p => '<option value="' + p[0] + '"' + (st.kepada === p[0] ? ' selected' : '') + '>' + esc(p[1]) + '</option>').join('') + '</select></div>' : '')
      + '<div class="fcol fcol-chk"><label class="chk"><input type="checkbox" id="tl"' + (st.late ? ' checked' : '') + '> Hanya melewati tenggat</label></div>'
      + '<div class="fcol fcol-btn"><div class="seg" role="group" aria-label="Tampilan"><button type="button" class="' + (st.view === 'tabel' ? 'on' : '') + '" data-v="tabel">Tabel</button><button type="button" class="' + (st.view === 'papan' ? 'on' : '') + '" data-v="papan">Papan Status</button></div></div></div></div>'
      + '<div id="tBody"></div>';
    const re = debounce(() => { st.page = 1; VIEWS.tugas.update(el); }, 160);
    el.oninput = e => { const t = e.target; if (t.id === 'tq') { st.q = t.value; re(); } else if (t.id === 'ts') { st.status = t.value; st.page = 1; VIEWS.tugas.update(el); } else if (t.id === 'tk') { st.kepada = t.value; st.page = 1; VIEWS.tugas.update(el); } else if (t.id === 'tl') { st.late = t.checked; st.page = 1; VIEWS.tugas.update(el); } };
    el.onclick = e => {
      const v = e.target.closest('[data-v]'); if (v) { st.view = v.dataset.v; $$('[data-v]', el).forEach(b => b.classList.toggle('on', b === v)); VIEWS.tugas.update(el); return; }
      const pg = e.target.closest('[data-pg]'); if (pg) { st.page = +pg.dataset.pg; VIEWS.tugas.update(el); return; }
      const a = e.target.closest('[data-a]'); if (a) { if (a.dataset.a === 'add') tugasModal(); else if (a.dataset.a === 'pdf') openPrint(tugasSpec()); else if (a.dataset.a === 'xls') downloadXlsx(tugasSpec()); else if (a.dataset.a === 'det') go('tugasDetail', { id: a.dataset.id }); return; }
      const r = e.target.closest('[data-tid]'); if (r) go('tugasDetail', { id: r.dataset.tid });
    };
    VIEWS.tugas.update(el);
  },
  update(el) {
    const st = tst(), rows = filterTugas(), total = rows.length, pages = Math.max(1, Math.ceil(total / st.ps)); if (st.page > pages) st.page = pages;
    $('#tCnt', el).textContent = total + ' penugasan' + (total !== S.tugas.length ? ' (dari ' + S.tugas.length + ')' : '');
    const b = $('#tBody', el);
    if (!S.tugas.length) { b.innerHTML = '<div class="card-s">' + emptyHTML('Belum ada penugasan', canCreateT() ? 'Buat penugasan pertama untuk anggota tim.' : '') + '</div>'; return; }
    if (!total) { b.innerHTML = '<div class="card-s">' + emptyHTML('Tidak ada penugasan yang cocok', 'Ubah filter pencarian.') + '</div>'; return; }
    if (st.view === 'papan') {
      b.innerHTML = '<div class="board">' + TUGAS_STATUS.map(s => { const c = rows.filter(t => t.STATUS === s); return '<section class="bcol" aria-label="' + s + '"><header>' + badge('tugas', s) + '<b>' + c.length + '</b></header>' + c.map(t => '<article class="bcard" tabindex="0" data-tid="' + t.ID + '"><strong>' + esc(t.PROGRAM) + '</strong><small class="muted">' + esc(t.DITUGASKAN_KEPADA) + '</small>' + progHTML(t.PROGRES) + '<small>Target ' + fmtD(t.TARGET_SELESAI) + lateTag(t) + '</small></article>').join('') + '</section>'; }).join('') + '</div>';
      return;
    }
    const slice = rows.slice((st.page - 1) * st.ps, st.page * st.ps), off = (st.page - 1) * st.ps;
    let h;
    if (isMobile()) h = '<div class="cards">' + slice.map(t => '<article class="rcard" data-tid="' + t.ID + '"><header><strong>' + esc(t.PROGRAM) + '</strong>' + badge('tugas', t.STATUS) + '</header>' + progHTML(t.PROGRES) + '<dl><div><dt>Kepada</dt><dd>' + esc(t.DITUGASKAN_KEPADA) + '</dd></div><div><dt>Target</dt><dd>' + fmtD(t.TARGET_SELESAI) + lateTag(t) + '</dd></div></dl></article>').join('') + '</div>';
    else h = '<div class="card-s tblcard"><div class="tbl-wrap"><table class="tbl"><thead><tr><th class="c-no">No</th><th>Program/Kegiatan</th><th>Ditugaskan Oleh</th><th>Ditugaskan Kepada</th><th>Tgl Mulai</th><th>Target Selesai</th><th>Progres</th><th>Status</th><th class="c-act">Aksi</th></tr></thead><tbody>'
      + slice.map((t, i) => '<tr><td class="c-no">' + (off + i + 1) + '</td><td>' + esc(t.PROGRAM) + '</td><td>' + esc(t.DITUGASKAN_OLEH) + '</td><td>' + esc(t.DITUGASKAN_KEPADA) + '</td><td>' + fmtD(t.TGL_MULAI) + '</td><td>' + fmtD(t.TARGET_SELESAI) + lateTag(t) + '</td><td>' + progHTML(t.PROGRES) + '</td><td>' + badge('tugas', t.STATUS) + '</td><td class="c-act"><button type="button" class="btn btn-sm btn-outline-navy" data-a="det" data-id="' + t.ID + '">' + (canUpdT(t) ? 'Update' : 'Detail') + '</button></td></tr>').join('') + '</tbody></table></div></div>';
    let pb = ''; for (let p = 1; p <= pages; p++) pb += '<button type="button" class="pgb' + (p === st.page ? ' on' : '') + '" data-pg="' + p + '" aria-label="Halaman ' + p + '">' + p + '</button>';
    b.innerHTML = h + (pages > 1 ? '<div class="pager"><span class="muted small">' + total + ' penugasan</span><div class="pgs">' + pb + '</div></div>' : '');
  }
};
const FLBL = { PROGRAM: 'Program', DITUGASKAN_KEPADA: 'Ditugaskan kepada', TGL_MULAI: 'Tanggal mulai', TARGET_SELESAI: 'Target selesai', PROGRES: 'Progres', STATUS: 'Status', KENDALA: 'Kendala', TINDAK_LANJUT: 'Tindak lanjut', CATATAN: 'Catatan pemberi tugas', CATATAN_PROGRES: 'Catatan progres', DIBUAT: 'Dibuat' };
function assignees(editing) {
  const me = S.user;
  return S.users.filter(u => u.aktif && (editing ? (u.role === ROLE.KT || u.role === ROLE.STAF) : (me.role === ROLE.KABID ? (u.role === ROLE.KT || u.role === ROLE.STAF) : (me.role === ROLE.KT && u.role === ROLE.STAF && u.timId && u.timId === me.timId))));
}
function tugasModal(t) {
  const edit = !!t, opts = assignees(edit && S.user.role !== ROLE.KT), prog = (S.masters.M_ProgramKegiatan || []).filter(x => x.aktif);
  const curProg = t ? t.PROGRAM : '', manual = !!curProg && !prog.some(p => p.nama === curProg);
  if (!edit && !opts.length) { toast(S.user.role === ROLE.KT ? 'Belum ada anggota tim (Staf) yang dapat ditugaskan.' : 'Belum ada Ketua Tim atau Staf aktif.', 'warning'); return; }
  const body = '<form id="tgF" novalidate><div class="row g-3"><div class="col-12"><label class="lbl" for="tg_ps">Nama Program/Kegiatan <span class="req" aria-hidden="true">*</span></label><select class="form-select" id="tg_ps"><option value="">— Pilih dari master data —</option>' + prog.map(p => '<option value="' + esc(p.nama) + '"' + (curProg === p.nama ? ' selected' : '') + '>' + esc(p.nama) + '</option>').join('') + '<option value="__manual__"' + (manual ? ' selected' : '') + '>✎ Input manual…</option></select><input class="form-control mt-2" id="tg_p" maxlength="200" placeholder="Ketik nama program/kegiatan" value="' + (manual ? esc(curProg) : '') + '" autocomplete="off"' + (manual ? '' : ' hidden') + '><div class="fb" id="tg_pe" role="alert"></div></div>'
    + '<div class="col-12"><label class="lbl" for="tg_k">Ditugaskan Kepada <span class="req" aria-hidden="true">*</span></label><select class="form-select" id="tg_k"><option value="">— Pilih —</option>' + opts.map(u => '<option value="' + u.id + '"' + (t && t.DITUGASKAN_KEPADA_ID === u.id ? ' selected' : '') + '>' + esc(u.nama) + ' (' + u.role + ')</option>').join('') + '</select><div class="fb" id="tg_ke" role="alert"></div></div>'
    + '<div class="col-6"><label class="lbl" for="tg_m">Tanggal Mulai <span class="req" aria-hidden="true">*</span></label><input class="form-control" type="date" id="tg_m" value="' + (t ? t.TGL_MULAI : todayISO()) + '"><div class="fb" id="tg_me" role="alert"></div></div>'
    + '<div class="col-6"><label class="lbl" for="tg_t">Target Selesai <span class="req" aria-hidden="true">*</span></label><input class="form-control" type="date" id="tg_t" value="' + (t ? t.TARGET_SELESAI : '') + '"><div class="fb" id="tg_te" role="alert"></div></div>'
    + (edit ? '' : '<div class="col-12"><label class="lbl" for="tg_s">Status Awal</label><select class="form-select" id="tg_s"><option>Belum Jalan</option><option>Sedang Berjalan</option></select></div>')
    + '<div class="col-12"><label class="lbl" for="tg_c">Catatan Pemberi Tugas</label><textarea class="form-control" id="tg_c" rows="3" maxlength="1000">' + esc(t ? t.CATATAN : '') + '</textarea></div>'
    + '</div></form>';
  openModal({
    title: edit ? 'Ubah Penugasan' : 'Buat Penugasan Baru', body,
    footer: [{ label: 'Batal', onClick: closeModal }, { label: '<i class="bi bi-send" aria-hidden="true"></i> ' + (edit ? 'Simpan' : 'Simpan &amp; Kirim Notifikasi'), cls: 'btn-accent', onClick: () => {
      const ps = $('#tg_ps').value, v = { p: (ps === '__manual__' ? $('#tg_p').value : ps).trim(), k: $('#tg_k').value, m: $('#tg_m').value, t: $('#tg_t').value }, er = {};
      if (!v.p) er.p = 'Nama program wajib diisi.'; if (!v.k) er.k = 'Pilih penerima tugas.'; if (!v.m) er.m = 'Tanggal mulai wajib diisi.'; if (!v.t) er.t = 'Target selesai wajib diisi.'; else if (v.m && v.t < v.m) er.t = 'Target tidak boleh sebelum tanggal mulai.';
      ['p', 'k', 'm', 't'].forEach(x => { $('#tg_' + x + 'e').textContent = er[x] || ''; }); if (Object.keys(er).length) return;
      const to = S.users.find(u => u.id === v.k), now = nowStr();
      if (edit) {
        const nt = Object.assign({}, t, { PROGRAM: v.p, DITUGASKAN_KEPADA_ID: to.id, DITUGASKAN_KEPADA: to.nama, TIM_ID: to.timId || t.TIM_ID, TGL_MULAI: v.m, TARGET_SELESAI: v.t, CATATAN: $('#tg_c').value.trim(), DIUBAH: now });
        applyTugasLocal(t, nt); closeModal(); toast('Penugasan diperbarui.');
        enqueue('apiSaveTugas', [{ ID: t.ID, PROGRAM: v.p, DITUGASKAN_KEPADA_ID: to.id, TGL_MULAI: v.m, TARGET_SELESAI: v.t, CATATAN: nt.CATATAN }], srv => srv && replaceTugas(srv));
      } else {
        const rec = { ID: uid(), PROGRAM: v.p, DITUGASKAN_OLEH_ID: S.user.id, DITUGASKAN_OLEH: S.user.nama, DITUGASKAN_KEPADA_ID: to.id, DITUGASKAN_KEPADA: to.nama, TIM_ID: to.timId || '', TGL_MULAI: v.m, TARGET_SELESAI: v.t, PROGRES: 0, STATUS: $('#tg_s').value, KENDALA: '', TINDAK_LANJUT: '', CATATAN: $('#tg_c').value.trim(), DIBUAT: now, DIUBAH: now };
        S.tugas.unshift(rec); markAllDirty(); refreshCurrent(); updateBadges(); persist(); closeModal(); toast('Penugasan dibuat. Notifikasi dikirim ke ' + to.nama + '.');
        enqueue('apiSaveTugas', [rec], srv => srv && replaceTugas(srv));
      }
    } }],
    onShow: () => {
      const sel = $('#tg_ps'), inp = $('#tg_p'); if (!sel || !inp) return;
      sel.addEventListener('change', () => { const m = sel.value === '__manual__'; inp.hidden = !m; if (m) inp.focus(); });
    }
  });
}
function replaceTugas(srv) { const i = S.tugas.findIndex(x => x.ID === srv.ID); if (i >= 0) S.tugas[i] = srv; else S.tugas.unshift(srv); markAllDirty(); refreshCurrent(); updateBadges(); persist(); }
function applyTugasLocal(old, nt) {
  const i = S.tugas.findIndex(x => x.ID === old.ID); if (i >= 0) S.tugas[i] = nt;
  const h = S.riw[old.ID] || (S.riw[old.ID] = []);
  Object.keys(FLBL).forEach(f => { if (f !== 'DIBUAT' && String(old[f] == null ? '' : old[f]) !== String(nt[f] == null ? '' : nt[f])) h.unshift({ waktu: nowStr(), user: S.user.nama, field: f, lama: String(old[f] == null ? '' : old[f]), baru: String(nt[f]) }); });
  markAllDirty(); refreshCurrent(); updateBadges(); persist();
}
VIEWS.tugasDetail = {
  remount: true, transient: true,
  title: () => 'Detail Penugasan',
  mount(el, a, p) {
    const id = p.id, t = S.tugas.find(x => x.ID === id);
    if (!t) { toast('Penugasan tidak ditemukan.', 'warning'); setTimeout(() => goBack('tugas'), 0); return; }
    const upd = canUpdT(t);
    let h = '<div class="ph"><div><button type="button" class="btn btn-ghost back" data-a="back"><i class="bi bi-arrow-left" aria-hidden="true"></i> Kembali</button><h1 class="h1">' + esc(t.PROGRAM) + '</h1></div><div class="ph-act">' + (isMgr(t) && can('penugasan', 'u') ? '<button type="button" class="btn btn-outline-navy" data-a="edit"><i class="bi bi-pencil" aria-hidden="true"></i><span>Ubah Penugasan</span></button>' : '') + '</div></div>';
    h += '<div class="grid-d"><div><div class="card-s"><div class="dtop"><span id="dSt">' + badge('tugas', t.STATUS) + lateTag(t) + '</span></div><dl class="dgrid"><div><dt>Ditugaskan oleh</dt><dd>' + esc(t.DITUGASKAN_OLEH) + '</dd></div><div><dt>Ditugaskan kepada</dt><dd>' + esc(t.DITUGASKAN_KEPADA) + '</dd></div><div><dt>Tanggal mulai</dt><dd>' + fmtD(t.TGL_MULAI) + '</dd></div><div><dt>Target selesai</dt><dd>' + fmtD(t.TARGET_SELESAI) + '</dd></div></dl><div class="big-prog">' + progHTML(t.PROGRES) + '</div>'
      + '<h3 class="dsec">Kendala</h3><div class="txt">' + (t.KENDALA ? esc(t.KENDALA) : '<span class="muted">Tidak ada kendala dicatat.</span>') + '</div><h3 class="dsec">Tindak Lanjut</h3><div class="txt">' + (t.TINDAK_LANJUT ? esc(t.TINDAK_LANJUT) : '<span class="muted">Belum ada tindak lanjut.</span>') + '</div><h3 class="dsec">Catatan Pemberi Tugas</h3><div class="txt">' + (t.CATATAN ? esc(t.CATATAN) : '<span class="muted">—</span>') + '</div><h3 class="dsec">Catatan Update Progres</h3><div class="txt">' + (t.CATATAN_PROGRES ? esc(t.CATATAN_PROGRES) : '<span class="muted">Belum ada catatan progres.</span>') + '</div></div>'
      + '<div class="card-s"><h2 class="h3">Riwayat Perubahan</h2><div id="riw"><div class="skel-l"></div><div class="skel-l"></div><div class="skel-l"></div></div></div></div>';
    h += '<aside>' + (upd ? '<form class="card-s sticky-c" id="upF" novalidate><h2 class="h3">Update Progres</h2>'
      + '<label class="lbl" for="up_pr">Progres: <output id="up_o">' + t.PROGRES + '</output>%</label><input type="range" class="form-range" id="up_pr" min="0" max="100" step="5" value="' + t.PROGRES + '">'
      + '<label class="lbl mt-2" for="up_s">Status</label><select class="form-select" id="up_s">' + TUGAS_STATUS.map(s => '<option' + (s === t.STATUS ? ' selected' : '') + '>' + s + '</option>').join('') + '</select>'
      + '<label class="lbl mt-2" for="up_k">Kendala <span class="req" id="up_req" hidden>*</span></label><textarea class="form-control" id="up_k" rows="3" maxlength="1000">' + esc(t.KENDALA) + '</textarea><div class="fb" id="up_ke" role="alert"></div>'
      + '<label class="lbl mt-2" for="up_t">Tindak Lanjut</label><textarea class="form-control" id="up_t" rows="3" maxlength="1000">' + esc(t.TINDAK_LANJUT) + '</textarea>'
      + '<label class="lbl mt-2" for="up_c">Catatan Update Progres</label><textarea class="form-control" id="up_c" rows="2" maxlength="1000" placeholder="Catatan khusus untuk update progres ini">' + esc(t.CATATAN_PROGRES || '') + '</textarea>'
      + '<button type="submit" class="btn btn-accent w-100 mt-3"><i class="bi bi-check2" aria-hidden="true"></i> Simpan Update</button></form>'
      : '<div class="card-s"><p class="muted mb-0"><i class="bi bi-lock" aria-hidden="true"></i> Anda hanya dapat melihat penugasan ini.</p></div>') + '</aside></div>';
    el.innerHTML = h;
    el.onclick = e => { const b = e.target.closest('[data-a]'); if (!b) return; if (b.dataset.a === 'back') goBack('tugas'); else if (b.dataset.a === 'edit') tugasModal(S.tugas.find(x => x.ID === id)); };
    const showRiw = () => {
      const l = S.riw[id]; if (!l) return;
      $('#riw', el).innerHTML = l.length ? '<ol class="tl">' + l.map(r => '<li><span class="tl-d"></span><div><b>' + esc(r.user) + '</b> <span class="muted small">' + fmtDT(r.waktu) + '</span><div>' + (r.field === 'DIBUAT' ? esc(r.baru) : 'Mengubah <b>' + esc(FLBL[r.field] || r.field) + '</b>' + (r.lama !== '' ? ' dari "' + esc(r.lama) + '"' : '') + ' menjadi "' + esc(r.baru) + '"') + '</div></div></li>').join('') + '</ol>' : '<p class="muted">Belum ada riwayat.</p>';
    };
    if (S.riw[id]) showRiw(); else api('apiRiwayat', id).then(r => { if (r.success) { S.riw[id] = r.data; showRiw(); } else $('#riw', el).innerHTML = '<p class="muted">Riwayat tidak dapat dimuat.</p>'; }).catch(() => { $('#riw', el).innerHTML = '<p class="muted">Riwayat tidak dapat dimuat (luring).</p>'; });
    if (!upd) return;
    const pr = $('#up_pr', el), st = $('#up_s', el), rq = () => { $('#up_req', el).hidden = !(st.value === 'Tertunda' || st.value === 'Dibatalkan'); };
    pr.oninput = () => { $('#up_o', el).textContent = pr.value; if (+pr.value === 100) st.value = 'Selesai'; else if (st.value === 'Selesai') st.value = 'Sedang Berjalan'; else if (+pr.value > 0 && st.value === 'Belum Jalan') st.value = 'Sedang Berjalan'; rq(); };
    st.onchange = () => { if (st.value === 'Selesai') { pr.value = 100; $('#up_o', el).textContent = 100; } rq(); };
    rq();
    $('#upF', el).onsubmit = e => {
      e.preventDefault();
      const cur = S.tugas.find(x => x.ID === id); let s = st.value, pg = +pr.value; const k = $('#up_k', el).value.trim();
      if (s === 'Selesai') pg = 100; else if (pg === 100 && (s === 'Belum Jalan' || s === 'Sedang Berjalan')) s = 'Selesai';
      if ((s === 'Tertunda' || s === 'Dibatalkan') && !k) { $('#up_ke', el).textContent = 'Kendala wajib diisi untuk status ' + s + '.'; $('#up_k', el).focus(); return; }
      $('#up_ke', el).textContent = '';
      const nt = Object.assign({}, cur, { PROGRES: pg, STATUS: s, KENDALA: k, TINDAK_LANJUT: $('#up_t', el).value.trim(), CATATAN_PROGRES: $('#up_c', el).value.trim(), DIUBAH: nowStr() });
      applyTugasLocal(cur, nt); toast('Progres disimpan.');
      enqueue('apiSaveTugas', [{ ID: id, PROGRES: pg, STATUS: s, KENDALA: nt.KENDALA, TINDAK_LANJUT: nt.TINDAK_LANJUT, CATATAN_PROGRES: nt.CATATAN_PROGRES }], srv => { if (srv) { const i = S.tugas.findIndex(x => x.ID === srv.ID); if (i >= 0) S.tugas[i] = srv; persist(); } });
      VIEWS.tugasDetail.mount(el, a, p);
    };
  },
  update(el, a, p) { if (S.tugas.some(x => x.ID === p.id) && !$('#upF', el)) VIEWS.tugasDetail.mount(el, a, p); }
};

// ═══════════════════════════════════════════════════════════
// LAPORAN & STATISTIK
// ═══════════════════════════════════════════════════════════
const rst = () => (S.ui.rep = S.ui.rep || { y: new Date().getFullYear(), mode: 'tahun', m: new Date().getMonth() + 1, tim: '', mods: null, q: '' });
function repData() {
  const r = rst(), keys = modKeys().filter(k => can(k, 'l') && (!r.mods || r.mods.indexOf(k) >= 0)), d = { y: r.y, m: r.mode === 'bulan' ? r.m : 0, tim: r.tim };
  const tot = {}, monthly = {}, jenis = {}, unit = {};
  keys.forEach(k => {
    const M = S.schema[k]; tot[k] = metric(k, periodRows(k, d));
    const a = Array(12).fill(0); periodRows(k, { y: r.y, m: 0, tim: r.tim }).forEach(row => { const m = +repDate(M, row, k).slice(5, 7) - 1; if (m >= 0) a[m] += M.cnt ? (+row[M.cnt] || 0) : 1; }); monthly[k] = a;
    if (['mutasi_internal', 'mutasi_masuk', 'mutasi_keluar'].indexOf(k) >= 0) periodRows(k, d).forEach(row => { const v = row[M.agg] || 'Tidak diisi'; jenis[v] = (jenis[v] || 0) + (M.cnt ? (+row[M.cnt] || 0) : 1); });
    if (M.uk) periodRows(k, d).forEach(row => { const u = row[M.uk] || 'Tidak diisi'; unit[u] = unit[u] || {}; unit[u][k] = (unit[u][k] || 0) + 1; });
  });
  return { keys, tot, monthly, jenis, unit, d, r };
}
function repSpec(D) {
  const q = rst().q.trim().toLowerCase(), ks = D.keys.filter(k => !q || S.schema[k].title.toLowerCase().indexOf(q) >= 0);
  const per = D.r.mode === 'bulan' ? MONF[D.r.m - 1] + ' ' + D.r.y : 'Tahun ' + D.r.y;
  return { title: 'Rekapitulasi Layanan ' + D.r.y, sub: 'Periode: ' + per + (D.r.tim ? ' — Tim: ' + timName(D.r.tim) : '') + ' — Jumlah data per bulan (Mutasi Internal: total jumlah; Kepangkatan: total usul masuk)', headers: ['Layanan'].concat(MON, ['Total']),
    rows: ks.map(k => [S.schema[k].title].concat(D.monthly[k], [D.monthly[k].reduce((a, b) => a + b, 0)])) };
}
VIEWS.laporan = {
  title: () => 'Laporan & Statistik',
  mount(el) {
    const r = rst(), avail = modKeys().filter(k => can(k, 'l')); if (!r.mods) r.mods = avail.slice();
    el.innerHTML = '<div class="ph"><div><h1 class="h1">Laporan &amp; Statistik</h1><p class="sub">Rekapitulasi kinerja layanan per periode</p></div><div class="ph-act"><button type="button" class="btn btn-outline-navy" data-a="pdf"><i class="bi bi-file-earmark-pdf" aria-hidden="true"></i><span>Cetak PDF</span></button><button type="button" class="btn btn-outline-navy" data-a="xls"><i class="bi bi-file-earmark-excel" aria-hidden="true"></i><span>Ekspor Excel</span></button></div></div>'
      + '<div class="card-s filters"><div class="fgrid"><div class="fcol fcol-btn"><div class="seg" role="group" aria-label="Jenis periode"><button type="button" data-md="tahun" class="' + (r.mode === 'tahun' ? 'on' : '') + '">Tahunan</button><button type="button" data-md="bulan" class="' + (r.mode === 'bulan' ? 'on' : '') + '">Bulanan</button></div></div>'
      + '<div class="fcol"><label class="lbl" for="rY">Tahun</label><select id="rY" class="form-select">' + yearOptions().map(y => '<option' + (y === r.y ? ' selected' : '') + '>' + y + '</option>').join('') + '</select></div>'
      + '<div class="fcol" id="rMw"><label class="lbl" for="rM">Bulan</label><select id="rM" class="form-select">' + MONF.map((m, i) => '<option value="' + (i + 1) + '"' + (r.m === i + 1 ? ' selected' : '') + '>' + m + '</option>').join('') + '</select></div>'
      + (isAll() ? '<div class="fcol"><label class="lbl" for="rT">Tim</label><select id="rT" class="form-select"><option value="">Semua tim</option>' + (S.masters.M_TimKerja || []).filter(t => t.aktif).map(t => '<option value="' + t.id + '"' + (r.tim === t.id ? ' selected' : '') + '>' + esc(t.nama) + '</option>').join('') + '</select></div>' : '')
      + '<div class="fcol"><span class="lbl">Layanan</span><details class="ms"><summary id="msS"></summary><div class="ms-b">' + avail.map(k => '<label class="chk"><input type="checkbox" data-m="' + k + '"' + (r.mods.indexOf(k) >= 0 ? ' checked' : '') + '> ' + esc(S.schema[k].title) + '</label>').join('') + '</div></details></div></div></div>'
      + '<div id="rBody"></div>';
    el.oninput = e => {
      const t = e.target;
      if (t.id === 'rY') r.y = +t.value; else if (t.id === 'rM') r.m = +t.value; else if (t.id === 'rT') r.tim = t.value; else if (t.id === 'rQ') r.q = t.value;
      else if (t.dataset && t.dataset.m) { const i = r.mods.indexOf(t.dataset.m); if (t.checked && i < 0) r.mods.push(t.dataset.m); else if (!t.checked && i >= 0) r.mods.splice(i, 1); }
      else return;
      if (t.id === 'rQ') { VIEWS.laporan.table(el); return; } VIEWS.laporan.update(el);
    };
    el.onclick = e => {
      const m = e.target.closest('[data-md]'); if (m) { r.mode = m.dataset.md; $$('[data-md]', el).forEach(b => b.classList.toggle('on', b === m)); VIEWS.laporan.update(el); return; }
      const a = e.target.closest('[data-a]'); if (!a) return; const sp = repSpec(repData()); if (a.dataset.a === 'pdf') openPrint(sp); else if (a.dataset.a === 'xls') downloadXlsx(sp);
    };
    VIEWS.laporan.update(el);
  },
  table(el) {
    const D = repData(), sp = repSpec(D), cm = D.r.mode === 'bulan' ? D.r.m - 1 : -1;
    $('#rTbl', el).innerHTML = sp.rows.length ? '<div class="tbl-wrap"><table class="tbl tbl-sm"><thead><tr><th class="s0">Layanan</th>' + MON.map((m, i) => '<th class="tr' + (i === cm ? ' hl' : '') + '">' + m + '</th>').join('') + '<th class="tr">Total</th></tr></thead><tbody>' + sp.rows.map(r => '<tr><td class="s0">' + esc(r[0]) + '</td>' + r.slice(1, 13).map((v, i) => '<td class="tr' + (i === cm ? ' hl' : '') + '">' + (v || '<span class="muted">0</span>') + '</td>').join('') + '<td class="tr"><b>' + r[13] + '</b></td></tr>').join('') + '</tbody></table></div>' : emptyHTML('Tidak ada layanan yang cocok', '');
  },
  update(el) {
    const D = repData(), r = D.r, per = r.mode === 'bulan' ? MONF[r.m - 1] + ' ' + r.y : 'Tahun ' + r.y;
    $('#rMw', el).hidden = r.mode !== 'bulan'; $('#msS', el).textContent = D.keys.length + ' layanan dipilih';
    const grand = D.keys.reduce((s, k) => s + D.tot[k], 0);
    $('#rBody', el).innerHTML = '<div class="kpis kpis-m">' + D.keys.map((k, i) => '<div class="kpi kpi-info"><span class="kpi-ic" style="--c:' + PAL[i % PAL.length] + '"><i class="bi ' + S.schema[k].icon + '" aria-hidden="true"></i></span><div><div class="kpi-l">' + esc(S.schema[k].title) + '</div><div class="kpi-v">' + D.tot[k] + '</div></div></div>').join('') + '</div>'
      + '<div class="grid2"><div class="card-s"><h2 class="h3">Rekapitulasi per Layanan — ' + esc(per) + ' <small class="muted">(total ' + grand + ')</small></h2>' + chartBox('rBar', 'Grafik batang rekapitulasi per layanan') + '</div><div class="card-s"><h2 class="h3">Proporsi Jenis Mutasi</h2>' + (Object.keys(D.jenis).length ? chartBox('rDon', 'Diagram donat proporsi jenis mutasi') : emptyHTML('Belum ada data mutasi pada periode ini', '')) + '</div></div>'
      + '<div class="grid2"><div class="card-s"><h2 class="h3">Tren Bulanan — ' + r.y + '</h2>' + chartBox('rLine', 'Grafik garis tren bulanan') + '</div><div class="card-s"><h2 class="h3">Per Unit Kerja</h2>' + (Object.keys(D.unit).length ? chartBox('rStk', 'Grafik batang bertumpuk per unit kerja') : emptyHTML('Belum ada data per unit kerja', '')) + '</div></div>'
      + '<div class="card-s"><div class="card-h"><h2 class="h3">Tabel Rekapitulasi</h2><div class="inp-ic sm"><i class="bi bi-search" aria-hidden="true"></i><input id="rQ" type="search" class="form-control form-control-sm" placeholder="Cari layanan" value="' + esc(r.q) + '" aria-label="Cari layanan"></div></div><div id="rTbl"></div></div>';
    VIEWS.laporan.table(el);
    drawChart('rBar', { type: 'bar', data: { labels: D.keys.map(k => S.schema[k].title), datasets: [{ data: D.keys.map(k => D.tot[k]), backgroundColor: D.keys.map((k, i) => PAL[i % PAL.length]), borderRadius: 6 }] }, options: { plugins: { legend: { display: false } }, indexAxis: isMobile() ? 'y' : 'x' } });
    if (Object.keys(D.jenis).length) drawChart('rDon', donutOpts(Object.keys(D.jenis), Object.values(D.jenis)));
    const mon = Array(12).fill(0); D.keys.forEach(k => D.monthly[k].forEach((v, i) => { mon[i] += v; }));
    drawChart('rLine', { type: 'line', data: { labels: MON, datasets: [{ label: 'Total', data: mon, borderColor: '#0E9AA7', backgroundColor: 'rgba(14,154,167,.15)', fill: true, tension: .3, pointRadius: 3 }] }, options: { plugins: { legend: { display: false } } } });
    if (Object.keys(D.unit).length) { const us = Object.keys(D.unit); drawChart('rStk', { type: 'bar', data: { labels: us, datasets: D.keys.filter(k => us.some(u => D.unit[u][k])).map(k => ({ label: S.schema[k].title, data: us.map(u => D.unit[u][k] || 0), backgroundColor: PAL[D.keys.indexOf(k) % PAL.length], borderRadius: 3 })) }, options: { scales: { x: { stacked: true, grid: { display: false } }, y: { stacked: true, beginAtZero: true, ticks: { precision: 0 } } } } }); }
  }
};

// ═══════════════════════════════════════════════════════════
// ASISTEN AI (Gemini lewat server; hanya data agregat yang dikirim)
// ═══════════════════════════════════════════════════════════
function copyText(t) {
  const ok = () => toast('Teks disalin.');
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(ok, () => legacyCopy(t, ok)); else legacyCopy(t, ok);
}
function legacyCopy(t, ok) { const a = document.createElement('textarea'); a.value = t; a.style.position = 'fixed'; a.style.opacity = '0'; document.body.appendChild(a); a.select(); try { document.execCommand('copy'); ok(); } catch (e) { toast('Tidak dapat menyalin otomatis. Salin manual.', 'warning'); } a.remove(); }
async function aiPdf(text, title) {
  try {
    await loadScript('jspdf'); const { jsPDF } = window.jspdf, doc = new jsPDF({ unit: 'pt', format: 'a4' });
    doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.setTextColor(18, 53, 91); doc.text((S.cfg.instansi || '') + '', 50, 50); doc.text(title, 50, 70);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(10.5); doc.setTextColor(30);
    const lines = doc.splitTextToSize(text, 495); let y = 100; const H = doc.internal.pageSize.getHeight();
    lines.forEach(l => { if (y > H - 60) { doc.addPage(); y = 50; } doc.text(l, 50, y); y += 15; });
    doc.setFontSize(8); doc.setTextColor(120); doc.text('Draf dibuat dengan bantuan AI — mohon diperiksa kembali. Dicetak oleh ' + S.user.nama + ', ' + fmtD(todayISO()), 50, H - 25);
    doc.save('SIMUTASI-PRO_' + title.replace(/\W+/g, '_') + '_' + fileStamp() + '.pdf'); toast('File PDF diunduh.');
  } catch (e) { triggerDownloadErr(e); }
}
VIEWS.ai = {
  title: () => 'Asisten AI',
  mount(el) {
    const src = String(S.cfg.aiSources || '').split(','), mods = modKeys().filter(k => can(k, 'l') && src.indexOf(k) >= 0), tg = can('penugasan') && src.indexOf('penugasan') >= 0;
    const y = new Date().getFullYear();
    el.innerHTML = '<div class="ph"><div><h1 class="h1">Asisten AI</h1><p class="sub">Susun narasi laporan kegiatan dan evaluasi kinerja secara otomatis</p></div></div><div class="grid-ai"><form class="card-s" id="aiF" novalidate><h2 class="h3">Susun Analisis</h2>'
      + '<div class="row g-3"><div class="col-6"><label class="lbl" for="ai_d">Dari tanggal</label><input type="date" id="ai_d" class="form-control" value="' + y + '-01-01"></div><div class="col-6"><label class="lbl" for="ai_s">Sampai tanggal</label><input type="date" id="ai_s" class="form-control" value="' + todayISO() + '"></div>'
      + (isAll() ? '<div class="col-12"><label class="lbl" for="ai_t">Tim</label><select id="ai_t" class="form-select"><option value="">Seluruh bidang</option>' + (S.masters.M_TimKerja || []).filter(t => t.aktif).map(t => '<option value="' + t.id + '">' + esc(t.nama) + '</option>').join('') + '</select></div>' : '')
      + '<div class="col-12"><span class="lbl">Modul yang dianalisis</span><div class="chips">' + mods.concat(tg ? ['penugasan'] : []).map(k => '<label class="chk chk-c"><input type="checkbox" data-am="' + k + '" checked> ' + esc(k === 'penugasan' ? 'Penugasan' : S.schema[k].title) + '</label>').join('') + '</div></div>'
      + '<div class="col-12"><span class="lbl">Jenis output</span><div class="seg seg-w" role="radiogroup"><label><input type="radio" name="ai_j" value="narasi" checked><span>Narasi Laporan Kegiatan</span></label><label><input type="radio" name="ai_j" value="evaluasi"><span>Evaluasi Kinerja Bidang</span></label></div></div>'
      + '<div class="col-12"><label class="lbl" for="ai_i">Instruksi tambahan (opsional)</label><textarea id="ai_i" class="form-control" rows="3" maxlength="500" placeholder="Contoh: fokus pada kendala dan rekomendasi triwulan berikutnya"></textarea></div></div>'
      + '<button type="submit" class="btn btn-accent w-100 mt-3" id="aiBtn"><i class="bi bi-stars" aria-hidden="true"></i> Buat Analisis</button><p class="note"><i class="bi bi-shield-check" aria-hidden="true"></i> Hanya ringkasan angka (agregat) pada periode dan tim terpilih yang dikirim ke AI — tanpa NIP maupun nama pegawai.</p></form>'
      + '<div class="card-s" id="aiOut"><h2 class="h3">Hasil Analisis</h2><div class="empty"><i class="bi bi-stars" aria-hidden="true"></i><strong>Belum ada hasil</strong><span class="muted">Atur parameter lalu tekan “Buat Analisis”.</span></div></div></div>'
      + '<div class="card-s"><h2 class="h3">Riwayat Analisis</h2><div id="aiHist"><div class="skel-l"></div><div class="skel-l"></div></div></div>';
    const show = r => {
      $('#aiOut', el).innerHTML = '<div class="card-h"><h2 class="h3">Hasil Analisis</h2><span class="bdg ' + (r.mode === 'gemini' ? 'bdg-teal' : 'bdg-slate') + '">' + (r.mode === 'gemini' ? 'Gemini AI' : 'Ringkasan otomatis') + '</span></div><div class="warn-i"><i class="bi bi-exclamation-triangle-fill" aria-hidden="true"></i> Draf AI — mohon periksa kembali sebelum digunakan.</div><label class="sr" for="aiTxt">Teks hasil analisis</label><textarea id="aiTxt" class="form-control ai-out" rows="18">' + esc(r.isi) + '</textarea><p class="muted small mt-1">' + esc(r.jenis) + ' · ' + esc(r.periode) + ' · ' + fmtDT(r.waktu) + ' (tersimpan di riwayat)</p><div class="ph-act mt-2"><button type="button" class="btn btn-outline-navy" id="aiCp"><i class="bi bi-clipboard" aria-hidden="true"></i> Salin</button><button type="button" class="btn btn-outline-navy" id="aiPd"><i class="bi bi-file-earmark-pdf" aria-hidden="true"></i> Cetak PDF</button></div>';
      $('#aiCp', el).onclick = () => copyText($('#aiTxt', el).value); $('#aiPd', el).onclick = () => aiPdf($('#aiTxt', el).value, r.jenis);
    };
    const hist = list => { $('#aiHist', el).innerHTML = list.length ? '<div class="tbl-wrap"><table class="tbl tbl-sm"><thead><tr><th>Tanggal</th><th>Periode</th><th>Dibuat Oleh</th><th>Jenis</th><th>Mode</th><th class="c-act">Aksi</th></tr></thead><tbody>' + list.map((h, i) => '<tr><td>' + fmtDT(h.waktu) + '</td><td>' + esc(h.periode) + '</td><td>' + esc(h.user) + '</td><td>' + esc(h.jenis) + '</td><td>' + (h.mode === 'gemini' ? 'Gemini' : 'Otomatis') + '</td><td class="c-act"><button type="button" class="btn btn-sm btn-outline-navy" data-h="' + i + '">Lihat</button></td></tr>').join('') + '</tbody></table></div>' : '<p class="muted">Belum ada riwayat.</p>'; el._hist = list; };
    el.onclick = e => { const b = e.target.closest('[data-h]'); if (b) { const h = el._hist[+b.dataset.h]; show(h); $('#aiOut', el).scrollIntoView({ block: 'nearest' }); } };
    api('apiAIHistory').then(r => hist(r.success ? r.data : [])).catch(() => hist([]));
    $('#aiF', el).onsubmit = async e => {
      e.preventDefault();
      const modul = $$('[data-am]:checked', el).map(c => c.dataset.am);
      if (!modul.length) { toast('Pilih minimal satu modul.', 'warning'); return; }
      const p = { dari: $('#ai_d').value, sampai: $('#ai_s').value, tim: isAll() ? $('#ai_t').value : '', modul, jenis: $('input[name=ai_j]:checked').value, instruksi: $('#ai_i').value.trim() };
      if (p.dari && p.sampai && p.dari > p.sampai) { toast('Tanggal awal tidak boleh setelah tanggal akhir.', 'warning'); return; }
      const btn = $('#aiBtn'); btn.disabled = true; btn.innerHTML = '<span class="spin"></span> Memproses…';
      $('#aiOut', el).innerHTML = '<h2 class="h3">Hasil Analisis</h2><div class="skel-l"></div><div class="skel-l"></div><div class="skel-l w60"></div><p class="muted small" role="status">Memproses analisis…</p>';
      try {
        const r = await api('apiAI', p);
        if (r.success) { show(r.data); api('apiAIHistory').then(h => h.success && hist(h.data)); }
        else { $('#aiOut', el).innerHTML = '<h2 class="h3">Hasil Analisis</h2><div class="warn-i bad"><i class="bi bi-x-octagon-fill" aria-hidden="true"></i> ' + esc(r.message) + '</div>'; }
      } catch (err) { $('#aiOut', el).innerHTML = '<h2 class="h3">Hasil Analisis</h2><div class="warn-i bad">Gagal terhubung: ' + esc(err.message || err) + '</div>'; }
      btn.disabled = false; btn.innerHTML = '<i class="bi bi-stars" aria-hidden="true"></i> Buat Analisis';
    };
  }
};

// ═══════════════════════════════════════════════════════════
// MASTER DATA
// ═══════════════════════════════════════════════════════════
VIEWS.master = {
  title: () => 'Master Data',
  mount(el) {
    const cats = Object.keys(S.masterTitles); if (!S.ui.mcat) S.ui.mcat = cats[0];
    el.onclick = e => {
      const c = e.target.closest('[data-c]'); if (c) { S.ui.mcat = c.dataset.c; VIEWS.master.update(el); return; }
      const a = e.target.closest('[data-a]'); if (!a) return; const cat = S.ui.mcat;
      if (a.dataset.a === 'add') masterModal(cat); else if (a.dataset.a === 'edit') masterModal(cat, S.masters[cat].find(x => x.id === a.dataset.id));
    };
    el.onchange = e => {
      const t = e.target; if (!t.dataset || !t.dataset.tg) return; const cat = S.ui.mcat, it = S.masters[cat].find(x => x.id === t.dataset.tg); if (!it) return;
      it.aktif = t.checked; persist(); toast(it.nama + (it.aktif ? ' diaktifkan.' : ' dinonaktifkan.'));
      enqueue('apiMasterSave', [cat, { ID: it.id, NAMA: it.nama, KETERANGAN: it.ket, AKTIF: it.aktif ? 1 : 0 }]);
    };
    VIEWS.master.update(el);
  },
  update(el) {
    const cats = Object.keys(S.masterTitles), cat = S.ui.mcat, sa = isSA(), rows = S.masters[cat] || [];
    el.innerHTML = '<div class="ph"><div><h1 class="h1">Master Data</h1><p class="sub">' + (sa ? 'Kelola data referensi untuk pilihan pada form' : 'Data referensi (hanya lihat)') + '</p></div></div><div class="grid-m"><nav class="card-s mlist" aria-label="Kategori master">'
      + cats.map(c => '<button type="button" class="mi' + (c === cat ? ' on' : '') + '" data-c="' + c + '"' + (c === cat ? ' aria-current="true"' : '') + '><span>' + esc(S.masterTitles[c]) + '</span><b>' + (S.masters[c] || []).length + '</b></button>').join('') + '</nav>'
      + '<div class="card-s"><div class="card-h"><h2 class="h3">' + esc(S.masterTitles[cat]) + '</h2>' + (sa ? '<button type="button" class="btn btn-accent btn-sm" data-a="add"><i class="bi bi-plus-lg" aria-hidden="true"></i> Tambah</button>' : '') + '</div>'
      + (sa ? '<p class="note"><i class="bi bi-info-circle" aria-hidden="true"></i> Data yang sudah dipakai hanya dapat dinonaktifkan. Mengubah nama tidak mengubah data lama.</p>' : '')
      + (rows.length ? '<div class="tbl-wrap"><table class="tbl tbl-sm"><thead><tr><th class="c-no">No</th><th>Nama</th><th>Keterangan</th><th>Status</th>' + (sa ? '<th class="c-act">Aksi</th>' : '') + '</tr></thead><tbody>' + rows.map((r, i) => '<tr><td class="c-no">' + (i + 1) + '</td><td>' + esc(r.nama) + '</td><td>' + esc(r.ket) + '</td><td>' + (sa ? '<label class="sw"><input type="checkbox" data-tg="' + r.id + '"' + (r.aktif ? ' checked' : '') + ' aria-label="Aktif: ' + esc(r.nama) + '"><span></span></label>' : (r.aktif ? '<span class="bdg bdg-ok">Aktif</span>' : '<span class="bdg bdg-slate">Nonaktif</span>')) + '</td>' + (sa ? '<td class="c-act"><button type="button" class="ib" data-a="edit" data-id="' + r.id + '" aria-label="Ubah ' + esc(r.nama) + '"><i class="bi bi-pencil" aria-hidden="true"></i></button></td>' : '') + '</tr>').join('') + '</tbody></table></div>' : emptyHTML('Belum ada data', '')) + '</div></div>';
  }
};
function masterModal(cat, it) {
  openModal({
    title: (it ? 'Ubah ' : 'Tambah ') + S.masterTitles[cat],
    body: '<form id="mF" novalidate><label class="lbl" for="m_n">Nama <span class="req" aria-hidden="true">*</span></label><input id="m_n" class="form-control" maxlength="150" value="' + esc(it ? it.nama : '') + '" autocomplete="off"><div class="fb" id="m_ne" role="alert"></div><label class="lbl mt-3" for="m_k">Keterangan</label><input id="m_k" class="form-control" maxlength="300" value="' + esc(it ? it.ket : '') + '"><label class="chk mt-3"><input type="checkbox" id="m_a"' + (!it || it.aktif ? ' checked' : '') + '> Aktif</label></form>',
    footer: [{ label: 'Batal', onClick: closeModal }, { label: 'Simpan', cls: 'btn-accent', onClick: () => {
      const nama = $('#m_n').value.trim(), ket = $('#m_k').value.trim(), ak = $('#m_a').checked, list = S.masters[cat];
      if (!nama) { $('#m_ne').textContent = 'Nama wajib diisi.'; return; }
      if (list.some(x => x.nama.toLowerCase() === nama.toLowerCase() && (!it || x.id !== it.id))) { $('#m_ne').textContent = '"' + nama + '" sudah ada.'; return; }
      const rec = it ? it : { id: uid(), nama: '', ket: '', aktif: true }; Object.assign(rec, { nama, ket, aktif: ak });
      if (!it) list.push(rec);
      closeModal(); markAllDirty(); refreshCurrent(); persist(); toast('Master data disimpan.');
      enqueue('apiMasterSave', [cat, { ID: rec.id, NAMA: nama, KETERANGAN: ket, AKTIF: ak ? 1 : 0 }]);
    } }]
  });
}

// ═══════════════════════════════════════════════════════════
// PENGGUNA, HAK AKSES, PENGATURAN (Super Admin)
// ═══════════════════════════════════════════════════════════
const PERM_LBL = () => { const o = {}; modKeys().forEach(k => { o[k] = S.schema[k].title; }); o.penugasan = 'Penugasan'; o.laporan = 'Laporan & Statistik'; o.asisten_ai = 'Asisten AI'; o.master_data = 'Master Data'; o.peraturan = 'Informasi Peraturan & Umum'; o.faq = 'FAQ'; o.info_tambahan = 'Informasi Tambahan'; o.laporan_khusus = 'Laporan Khusus'; o.pengumuman = 'Pengumuman'; o.agent = 'Agent'; o.crm = 'CRM & Notifikasi'; return o; };
function defPerm(role, mod) {
  if (role === ROLE.SA) return { l: 1, u: 1 };
  if (mod === 'pengumuman') return { l: 1, u: role === ROLE.KABID ? 1 : 0 };
  if (mod === 'agent') return { l: 1, u: 0 };
  if (modKeys().indexOf(mod) >= 0 || mod === 'penugasan' || mod === 'peraturan' || mod === 'faq' || mod === 'info_tambahan' || mod === 'laporan_khusus') return { l: 1, u: 1 };
  if (mod === 'laporan') return { l: role === ROLE.STAF ? 0 : 1, u: 0 };
  if (mod === 'asisten_ai') return { l: role === ROLE.STAF ? 0 : 1, u: role === ROLE.STAF ? 0 : 1 };
  if (mod === 'master_data') return { l: 1, u: 0 };
  return { l: 0, u: 0 };
}
function pwShow(title, user, pw) {
  openModal({ title, body: '<p>PIN sementara untuk <b>' + esc(user) + '</b> (hanya tampil sekali — catat atau salin sekarang; tidak tersimpan dalam bentuk asli):</p><div class="pw-box"><code id="pwTmp">' + esc(pw) + '</code><button type="button" class="btn btn-sm btn-outline-navy" id="pwCp"><i class="bi bi-clipboard" aria-hidden="true"></i> Salin</button></div><p class="muted small mt-2">Pengguna wajib menggantinya saat login pertama.</p>',
    footer: [{ label: 'Selesai', cls: 'btn-accent', onClick: closeModal }], onShow: () => { $('#pwCp').onclick = () => copyText(pw); } });
}
function userModal(u) {
  const roles = [ROLE.SA, ROLE.KABID, ROLE.KT, ROLE.STAF], tims = (S.masters.M_TimKerja || []).filter(t => t.aktif || (u && u.timId === t.id));
  openModal({
    title: u ? 'Ubah Pengguna' : 'Tambah Pengguna',
    body: '<form id="uF" novalidate><div class="row g-3"><div class="col-12"><label class="lbl" for="u_n">Nama <span class="req" aria-hidden="true">*</span></label><input id="u_n" class="form-control" maxlength="100" value="' + esc(u ? u.nama : '') + '"><div class="fb" id="u_ne" role="alert"></div></div>'
      + '<div class="col-12"><label class="lbl" for="u_u">Email (untuk login) <span class="req" aria-hidden="true">*</span></label><input id="u_u" type="email" inputmode="email" class="form-control" maxlength="120" autocapitalize="none" spellcheck="false" value="' + esc(u ? (u.email || '') : '') + '"><div class="fb" id="u_ue" role="alert"></div></div>'
      + '<div class="col-md-6"><label class="lbl" for="u_r">Peran <span class="req" aria-hidden="true">*</span></label><select id="u_r" class="form-select">' + roles.map(r => '<option' + (u && u.role === r ? ' selected' : '') + '>' + r + '</option>').join('') + '</select></div>'
      + '<div class="col-md-6"><label class="lbl" for="u_t">Tim Kerja</label><select id="u_t" class="form-select"><option value="">— Tanpa tim —</option>' + tims.map(t => '<option value="' + t.id + '"' + (u && u.timId === t.id ? ' selected' : '') + '>' + esc(t.nama) + '</option>').join('') + '</select><div class="fb" id="u_te" role="alert"></div></div>'
      + '<div class="col-12"><label class="chk"><input type="checkbox" id="u_a"' + (!u || u.aktif ? ' checked' : '') + '> Akun aktif</label></div></div>' + (u ? '' : '<p class="note mt-3"><i class="bi bi-info-circle" aria-hidden="true"></i> PIN sementara (6 digit) dibuat otomatis setelah disimpan.</p>') + '</form>',
    footer: [{ label: 'Batal', onClick: closeModal }, { id: 'uSave', label: 'Simpan', cls: 'btn-accent', onClick: async btn => {
      const rec = { ID: u ? u.id : uid(), NAMA: $('#u_n').value.trim(), EMAIL: $('#u_u').value.trim().toLowerCase(), ROLE: $('#u_r').value, TIM_ID: $('#u_t').value, AKTIF: $('#u_a').checked ? 1 : 0 };
      $('#u_ne').textContent = rec.NAMA ? '' : 'Nama wajib diisi.'; $('#u_ue').textContent = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(rec.EMAIL) ? '' : 'Isi alamat email yang valid.';
      $('#u_te').textContent = (rec.ROLE === ROLE.KT || rec.ROLE === ROLE.STAF) && !rec.TIM_ID ? 'Ketua Tim dan Staf wajib memiliki tim kerja.' : '';
      if ($('#u_ne').textContent || $('#u_ue').textContent || $('#u_te').textContent) return;
      btn.disabled = true; btn.innerHTML = '<span class="spin"></span> Menyimpan…';
      try {
        const r = await api('apiUserSave', rec);
        if (!r.success) { toast(r.message, 'danger', 5000); btn.disabled = false; btn.textContent = 'Simpan'; return; }
        adoptVer(r.v); const nu = r.data.user, i = S.users.findIndex(x => x.id === nu.id); if (i >= 0) S.users[i] = nu; else S.users.push(nu);
        markAllDirty(); refreshCurrent(); persist(); closeModal(); toast(r.message);
        if (r.data.tempPw) setTimeout(() => pwShow('Akun Dibuat', nu.email, r.data.tempPw), 350);
      } catch (e) { toast('Gagal terhubung ke server.', 'danger'); btn.disabled = false; btn.textContent = 'Simpan'; }
    } }]
  });
}
function userResetPw(u) {
  confirmBox({ title: 'Reset PIN?', msg: 'PIN ' + u.nama + ' akan diganti dengan PIN sementara baru (6 digit).', okText: 'Reset', danger: true, async onOk() {
    try { const r = await api('apiUserResetPw', u.id); if (r.success) { adoptVer(r.v); pwShow('PIN Direset', u.email || u.nama, r.data.tempPw); } else toast(r.message, 'danger'); } catch (e) { toast('Gagal terhubung ke server.', 'danger'); }
  } });
}
function userGoogleLepas(u, el) {
  confirmBox({ title: 'Lepas tautan Google?', msg: 'Tautan akun Google milik ' + u.nama + ' dilepas. Pada login Google berikutnya, akun Google mana pun dengan email terdaftar ini akan tertaut kembali.', okText: 'Lepas', danger: true, async onOk() {
    try { const r = await api('apiUserGoogleLepas', u.id); if (r.success) { adoptVer(r.v); u.google = false; persist(); toast(r.message); VIEWS.users.update(el); } else toast(r.message, 'danger'); } catch (e) { toast('Gagal terhubung ke server.', 'danger'); }
  } });
}
VIEWS.users = {
  title: () => 'Pengguna & Hak Akses',
  mount(el) {
    S.ui.uTab = S.ui.uTab || 'akun';
    el.onclick = e => {
      const t = e.target.closest('[data-t]'); if (t) { S.ui.uTab = t.dataset.t; VIEWS.users.update(el); return; }
      const a = e.target.closest('[data-a]'); if (!a) return; const u = S.users.find(x => x.id === a.dataset.id);
      if (a.dataset.a === 'add') userModal(); else if (a.dataset.a === 'edit') userModal(u); else if (a.dataset.a === 'reset') userResetPw(u); else if (a.dataset.a === 'glepas') userGoogleLepas(u, el);
      else if (a.dataset.a === 'psave') savePerms(el); else if (a.dataset.a === 'pdrop') { const tg = S.ui.pTarget; S.ui.permDraft = S.ui.permDraft.filter(r => r.USER_ID !== tg.slice(2)); VIEWS.users.update(el); }
      else if (a.dataset.a === 'csave') saveCfg(el);
    };
    el.oninput = e => {
      const t = e.target;
      if (t.id === 'pTg') { S.ui.pTarget = t.value; VIEWS.users.update(el); return; }
      if (t.dataset && t.dataset.pm) {
        const [mod, kind] = t.dataset.pm.split('|'), tg = S.ui.pTarget, isU = tg.indexOf('u:') === 0, role = isU ? (S.users.find(x => x.id === tg.slice(2)) || {}).role : tg.slice(2);
        const dr = S.ui.permDraft, uidv = isU ? tg.slice(2) : '';
        let row = dr.find(r => r.MODUL === mod && r.ROLE === role && (r.USER_ID || '') === uidv);
        if (!row) { const d = isU ? effPerm(dr, tg, mod) : defPerm(role, mod); row = { MODUL: mod, ROLE: role, USER_ID: uidv, LIHAT: d.l ? 1 : 0, UBAH: d.u ? 1 : 0 }; dr.push(row); }
        if (kind === 'l') { row.LIHAT = t.checked ? 1 : 0; if (!t.checked) row.UBAH = 0; } else { row.UBAH = t.checked ? 1 : 0; if (t.checked) row.LIHAT = 1; }
        VIEWS.users.update(el);
      }
    };
    VIEWS.users.update(el);
  },
  update(el) {
    const tab = S.ui.uTab, tabs = [['akun', 'Akun Pengguna'], ['akses', 'Hak Akses Modul'], ['sistem', 'Pengaturan Sistem']];
    let h = '<div class="ph"><div><h1 class="h1">Pengguna &amp; Hak Akses</h1><p class="sub">Kelola akun, hak akses, dan konfigurasi sistem</p></div></div><div class="card-s"><div class="tabs" role="tablist">' + tabs.map(t => '<button type="button" role="tab" class="tab' + (t[0] === tab ? ' on' : '') + '" data-t="' + t[0] + '" aria-selected="' + (t[0] === tab) + '">' + t[1] + '</button>').join('') + '</div>';
    if (tab === 'akun') {
      h += '<div class="card-h mb-2"><span class="muted">' + S.users.length + ' akun</span><button type="button" class="btn btn-accent btn-sm" data-a="add"><i class="bi bi-person-plus" aria-hidden="true"></i> Tambah Pengguna</button></div><div class="tbl-wrap"><table class="tbl tbl-sm"><thead><tr><th>Nama</th><th>Email</th><th>Peran</th><th>Tim Kerja</th><th>Status</th><th class="c-act">Aksi</th></tr></thead><tbody>'
        + S.users.map(u => '<tr><td>' + esc(u.nama) + '</td><td class="mono">' + (u.email ? esc(u.email) : '<span class="bdg bdg-warn">Email belum diisi</span>') + (u.google ? ' <span class="bdg bdg-teal" title="Akun Google tertaut"><i class="bi bi-google" aria-hidden="true"></i> Google</span>' : '') + '</td><td><span class="bdg bdg-blue">' + esc(u.role) + '</span></td><td>' + esc(timName(u.timId) || '—') + '</td><td>' + (u.aktif ? '<span class="bdg bdg-ok">Aktif</span>' : '<span class="bdg bdg-slate">Nonaktif</span>') + '</td><td class="c-act"><button type="button" class="ib" data-a="edit" data-id="' + u.id + '" aria-label="Ubah ' + esc(u.nama) + '"><i class="bi bi-pencil" aria-hidden="true"></i></button><button type="button" class="ib" data-a="reset" data-id="' + u.id + '" aria-label="Reset PIN ' + esc(u.nama) + '"><i class="bi bi-key" aria-hidden="true"></i></button>' + (u.google ? '<button type="button" class="ib" data-a="glepas" data-id="' + u.id + '" aria-label="Lepas tautan Google ' + esc(u.nama) + '"><i class="bi bi-link-45deg" aria-hidden="true"></i></button>' : '') + '</td></tr>').join('') + '</tbody></table></div>';
    } else if (tab === 'akses') {
      if (!S.ui.permDraft) { S.ui.permDraft = JSON.parse(JSON.stringify(S.permRows || [])); S.ui.pTarget = 'r:' + ROLE.KABID; }
      const tg = S.ui.pTarget, isU = tg.indexOf('u:') === 0, role = isU ? (S.users.find(x => x.id === tg.slice(2)) || {}).role : tg.slice(2), L = PERM_LBL();
      h += '<div class="row g-3 align-items-end mb-3"><div class="col-md-5"><label class="lbl" for="pTg">Atur hak akses untuk</label><select id="pTg" class="form-select"><optgroup label="Peran">' + [ROLE.KABID, ROLE.KT, ROLE.STAF].map(r => '<option value="r:' + r + '"' + (tg === 'r:' + r ? ' selected' : '') + '>' + r + '</option>').join('') + '</optgroup><optgroup label="Pengguna (override)">' + S.users.filter(u => u.role !== ROLE.SA && u.aktif).map(u => '<option value="u:' + u.id + '"' + (tg === 'u:' + u.id ? ' selected' : '') + '>' + esc(u.nama) + ' — ' + u.role + '</option>').join('') + '</optgroup></select></div>'
        + (isU ? '<div class="col-auto"><button type="button" class="btn btn-ghost" data-a="pdrop"><i class="bi bi-arrow-counterclockwise" aria-hidden="true"></i> Hapus override</button></div>' : '') + '<div class="col text-md-end"><button type="button" class="btn btn-accent" data-a="psave"><i class="bi bi-check2" aria-hidden="true"></i> Simpan Perubahan</button></div></div>'
        + (isU ? '<p class="note"><i class="bi bi-info-circle" aria-hidden="true"></i> Override hanya berlaku untuk pengguna ini dan menimpa pengaturan peran (' + esc(role) + ').</p>' : '')
        + '<div class="tbl-wrap"><table class="tbl tbl-sm"><thead><tr><th>Modul</th><th class="tc">Lihat</th><th class="tc">Ubah</th></tr></thead><tbody>' + Object.keys(L).map(m => { const p = effPerm(S.ui.permDraft, tg, m, role); return '<tr><td>' + esc(L[m]) + (p.own ? ' <span class="chip">override</span>' : '') + '</td><td class="tc"><input type="checkbox" class="cb" data-pm="' + m + '|l" ' + (p.l ? 'checked' : '') + ' aria-label="Lihat ' + esc(L[m]) + '"></td><td class="tc"><input type="checkbox" class="cb" data-pm="' + m + '|u" ' + (p.u ? 'checked' : '') + ' aria-label="Ubah ' + esc(L[m]) + '"></td></tr>'; }).join('') + '</tbody></table></div><p class="note"><i class="bi bi-lock" aria-hidden="true"></i> Super Admin selalu memiliki akses penuh. Pembatasan data (Staf: milik sendiri, Ketua Tim: timnya) tetap berlaku.</p>';
    } else {
      const c = S.cfg, src = String(c.aiSources || '').split(',');
      h += '<div class="row g-3" style="max-width:760px"><div class="col-md-6"><label class="lbl" for="c_a">Nama aplikasi</label><input id="c_a" class="form-control" maxlength="60" value="' + esc(c.appName) + '"></div><div class="col-md-6"><label class="lbl" for="c_i">Nama instansi</label><input id="c_i" class="form-control" maxlength="120" value="' + esc(c.instansi) + '"></div>'
        + '<div class="col-12"><label class="lbl" for="c_l">URL logo (https, opsional)</label><input id="c_l" class="form-control" value="' + esc(c.logoUrl) + '" placeholder="https://…"></div>'
        + '<div class="col-md-6"><label class="lbl" for="c_r">Pengingat tenggat (hari sebelum)</label><input id="c_r" type="number" min="1" max="30" class="form-control" value="' + c.reminderDays + '"></div><div class="col-md-6"><label class="lbl" for="c_s">Batas waktu sesi (menit)</label><input id="c_s" type="number" min="10" max="360" class="form-control" value="' + c.sessionMinutes + '"></div>'
        + '<div class="col-md-6"><label class="lbl" for="c_m">Model AI (Gemini)</label><input id="c_m" class="form-control" value="' + esc(c.aiModel || '') + '"></div><div class="col-md-6"><label class="lbl" for="c_k">API key Gemini ' + (c.aiKeySet ? '<span class="bdg bdg-ok">tersimpan</span>' : '<span class="bdg bdg-slate">belum diatur</span>') + '</label><input id="c_k" type="password" class="form-control" autocomplete="new-password" placeholder="' + (c.aiKeySet ? 'Isi untuk mengganti; ketik __hapus__ untuk menghapus' : 'Tempel API key') + '"></div>'
        + '<div class="col-12"><label class="lbl" for="c_g">Client ID Google (login "Masuk dengan Google") ' + (c.googleClientId ? '<span class="bdg bdg-ok">aktif</span>' : '<span class="bdg bdg-slate">nonaktif</span>') + '</label><input id="c_g" class="form-control" autocomplete="off" spellcheck="false" placeholder="1234567890-abc….apps.googleusercontent.com" value="' + esc(c.googleClientId || '') + '"><div class="note"><i class="bi bi-info-circle" aria-hidden="true"></i> Kosongkan untuk menonaktifkan. Di Google Cloud, daftarkan <i>Authorized JavaScript origin</i>: <code>' + esc(location.origin) + '</code> (tanpa nama repo). Hanya email yang sudah terdaftar yang bisa masuk.</div></div>'
        + '<div class="col-12"><span class="lbl">Sumber data yang boleh dikirim ke AI (agregat)</span><div class="chips">' + modKeys().concat(['penugasan']).map(k => '<label class="chk chk-c"><input type="checkbox" data-src="' + k + '"' + (src.indexOf(k) >= 0 ? ' checked' : '') + '> ' + esc(k === 'penugasan' ? 'Penugasan' : S.schema[k].title) + '</label>').join('') + '</div></div>'
        + '<div class="col-12"><button type="button" class="btn btn-accent" data-a="csave"><i class="bi bi-check2" aria-hidden="true"></i> Simpan Pengaturan</button></div></div>';
    }
    el.innerHTML = h + '</div>';
  }
};
function effPerm(draft, tg, mod, role) {
  role = role || (tg.indexOf('u:') === 0 ? (S.users.find(x => x.id === tg.slice(2)) || {}).role : tg.slice(2));
  if (tg.indexOf('u:') === 0) { const r = draft.find(x => x.MODUL === mod && x.USER_ID === tg.slice(2)); if (r) return { l: r.LIHAT, u: r.UBAH, own: true }; }
  const r = draft.find(x => x.MODUL === mod && !x.USER_ID && x.ROLE === role); if (r) return { l: r.LIHAT, u: r.UBAH };
  return defPerm(role, mod);
}
async function savePerms(el) {
  try {
    const r = await api('apiPermSave', S.ui.permDraft);
    if (r.success) { adoptVer(r.v); S.permRows = JSON.parse(JSON.stringify(S.ui.permDraft)); persist(); toast('Hak akses disimpan.'); syncNow(true); } else toast(r.message, 'danger');
  } catch (e) { toast('Gagal terhubung ke server.', 'danger'); }
}
async function saveCfg(el) {
  const g = id => $(id, el).value.trim(), o = { appName: g('#c_a'), instansi: g('#c_i'), logoUrl: g('#c_l'), reminderDays: g('#c_r'), sessionMinutes: g('#c_s'), aiModel: g('#c_m'), aiSources: $$('[data-src]:checked', el).map(c => c.dataset.src).join(',') };
  if (g('#c_k')) o.geminiKey = g('#c_k');
  const gv = g('#c_g'); if (gv !== (S.cfg.googleClientId || '')) o.googleClientId = gv === '' ? '__hapus__' : gv;
  try {
    const r = await api('apiConfigSave', o);
    if (r.success) { adoptVer(r.v); Object.assign(S.cfg, { appName: o.appName, instansi: o.instansi, logoUrl: o.logoUrl, reminderDays: +o.reminderDays, sessionMinutes: +o.sessionMinutes, aiModel: o.aiModel, aiSources: o.aiSources, aiKeySet: r.data.aiKeySet, googleClientId: r.data.googleClientId || '' }); LS.set('sp_gcid', r.data.googleClientId || ''); updateChrome(); persist(); toast('Pengaturan disimpan.'); VIEWS.users.update(el); }
    else toast(r.message, 'danger', 5000);
  } catch (e) { toast('Gagal terhubung ke server.', 'danger'); }
}

// ═══════════════════════════════════════════════════════════
// LOG AKTIVITAS
// ═══════════════════════════════════════════════════════════
VIEWS.log = {
  title: () => 'Log Aktivitas',
  mount(el) {
    el.innerHTML = '<div class="ph"><div><h1 class="h1">Log Aktivitas</h1><p class="sub">300 aktivitas terakhir</p></div><div class="ph-act"><button type="button" class="btn btn-outline-navy" id="lgR"><i class="bi bi-arrow-clockwise" aria-hidden="true"></i> Muat ulang</button></div></div><div class="card-s filters"><div class="fgrid"><div class="fcol fcol-q"><label class="lbl" for="lgQ">Pencarian</label><div class="inp-ic"><i class="bi bi-search" aria-hidden="true"></i><input id="lgQ" type="search" class="form-control" placeholder="Cari pengguna, aktivitas, modul"></div></div><div class="fcol"><label class="lbl" for="lgA">Aktivitas</label><select id="lgA" class="form-select"><option value="">Semua</option>' + ['Login', 'Logout', 'Tambah', 'Ubah', 'Hapus', 'Reset PIN', 'Reset Password', 'Analisis AI'].map(a => '<option>' + a + '</option>').join('') + '</select></div></div></div><div class="card-s tblcard"><div id="lgB"><div class="skel-l"></div><div class="skel-l"></div><div class="skel-l"></div></div></div>';
    const draw = () => {
      const q = $('#lgQ', el).value.toLowerCase(), a = $('#lgA', el).value, rows = (el._rows || []).filter(r => (!a || r.aktivitas === a) && (!q || (r.user + ' ' + r.aktivitas + ' ' + r.modul + ' ' + r.detail).toLowerCase().indexOf(q) >= 0));
      $('#lgB', el).innerHTML = rows.length ? '<div class="tbl-wrap"><table class="tbl tbl-sm"><thead><tr><th>Waktu</th><th>Pengguna</th><th>Peran</th><th>Aktivitas</th><th>Modul</th><th>Detail</th></tr></thead><tbody>' + rows.map(r => '<tr><td class="nw">' + fmtDT(r.waktu) + '</td><td>' + esc(r.user) + '</td><td>' + esc(r.role) + '</td><td>' + esc(r.aktivitas) + '</td><td>' + esc(r.modul) + '</td><td class="wrap">' + esc(r.detail) + '</td></tr>').join('') + '</tbody></table></div>' : emptyHTML('Tidak ada log', '');
    };
    const load = () => api('apiLog').then(r => { el._rows = r.success ? r.data : []; draw(); }).catch(() => { $('#lgB', el).innerHTML = emptyHTML('Gagal memuat log', 'Periksa koneksi.'); });
    el.oninput = debounce(draw, 150); $('#lgR', el).onclick = load; load();
  }
};

// ═══════════════════════════════════════════════════════════
// UBAH PASSWORD & EVENT GLOBAL
// ═══════════════════════════════════════════════════════════
function pinErr(p) {
  if (!/^\d{6}$/.test(p)) return 'PIN harus 6 digit angka.';
  if (/^(\d)\1{5}$/.test(p)) return 'PIN terlalu mudah ditebak (angka berulang).';
  let up = true, dn = true;
  for (let i = 1; i < 6; i++) { const d = +p[i] - +p[i - 1]; if (d !== 1) up = false; if (d !== -1) dn = false; }
  return (up || dn) ? 'PIN terlalu mudah ditebak (urutan angka).' : '';
}
function pwModal(forced) {
  const inp = (id, ac) => '<input id="' + id + '" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="6" class="form-control" autocomplete="' + ac + '">';
  openModal({
    title: forced ? 'Ganti PIN Anda' : 'Ubah PIN', locked: !!forced,
    body: (forced ? '<p class="note"><i class="bi bi-shield-exclamation" aria-hidden="true"></i> Demi keamanan, ganti PIN sementara Anda sebelum melanjutkan.</p>' : '') + '<form id="pwF" novalidate><label class="lbl" for="pw_o">PIN lama</label>' + inp('pw_o', 'current-password') + '<label class="lbl mt-3" for="pw_n">PIN baru (6 digit angka)</label>' + inp('pw_n', 'new-password') + '<label class="lbl mt-3" for="pw_c">Ulangi PIN baru</label>' + inp('pw_c', 'new-password') + '<div class="fb" id="pw_e" role="alert"></div></form>',
    footer: (forced ? [] : [{ label: 'Batal', onClick: closeModal }]).concat([{ label: 'Simpan', cls: 'btn-accent', onClick: async btn => {
      const o = $('#pw_o').value, n = $('#pw_n').value, c = $('#pw_c').value, e = $('#pw_e');
      if (!o || !n) { e.textContent = 'Isi semua kolom.'; return; }
      const pe = pinErr(n); if (pe) { e.textContent = pe; return; }
      if (n === o) { e.textContent = 'PIN baru harus berbeda dari yang lama.'; return; }
      if (n !== c) { e.textContent = 'Konfirmasi PIN tidak sama.'; return; }
      btn.disabled = true; btn.innerHTML = '<span class="spin"></span> Menyimpan…';
      try { const r = await api('apiChangePw', o, n); if (r.success) { adoptVer(r.v); S.user.wajibGanti = false; persist(); closeModal(); toast('PIN berhasil diubah.'); } else { e.textContent = r.message; btn.disabled = false; btn.textContent = 'Simpan'; } }
      catch (er) { e.textContent = 'Gagal terhubung ke server.'; btn.disabled = false; btn.textContent = 'Simpan'; }
    } }])
  });
}
function bindGlobal() {
  document.addEventListener('click', e => {
    const g = e.target.closest('[data-go]');
    if (g && !g.closest('#views')) { e.preventDefault(); if (g.closest('#mdl')) closeModal(); go(g.dataset.go); return; }
    if (e.target.closest('.theme-tg')) setTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
    else if (e.target.closest('#btnLogout')) doLogout();
    else if (e.target.closest('#btnPw')) pwModal(false);
    else if (e.target.closest('#btnBell')) go('notif');
    else if (e.target.closest('#btnSbToggle')) sbToggle();
  });
  $('#lgForm').addEventListener('submit', doLogin);
  $('#lgShow').addEventListener('click', () => { const p = $('#lgPass'), s = p.type === 'password'; p.type = s ? 'text' : 'password'; $('#lgShow').setAttribute('aria-label', s ? 'Sembunyikan PIN' : 'Tampilkan PIN'); $('#lgShow i').className = 'bi ' + (s ? 'bi-eye-slash' : 'bi-eye'); });
  window.addEventListener('error', e => { if (S.ready) toast('Terjadi kesalahan: ' + (e.message || 'tidak diketahui'), 'danger', 5000); });
  window.addEventListener('unhandledrejection', e => { if (S.ready) toast('Terjadi kesalahan: ' + ((e.reason && e.reason.message) || 'tidak diketahui'), 'danger', 5000); });
  window._wasMobile = isMobile();
  window.addEventListener('resize', debounce(() => { if (S.ready) sbApply(!!LS.get('sp_sb')); }, 150));
}
// ═══════════════════════════════════════════════════════════
// SIDEBAR: sembunyikan / tampilkan (mode ikon saja) — desktop (≥ 992px).
// Ukuran konten disesuaikan otomatis terhadap tata letak yang ada; pilihan tersimpan.
// ═══════════════════════════════════════════════════════════
const SB_MINI_W = 72;
const sbDesktop = () => window.matchMedia && matchMedia('(min-width: 992px)').matches;
function sbReset() {
  const ct = $('.content'); document.body.classList.remove('sb-mini');
  if (ct) ['margin-left', 'padding-left', 'width', 'max-width'].forEach(p => ct.style.removeProperty(p));
}
function sbBtn(mini) {
  const b = $('#btnSbToggle'); if (!b) return;
  const t = mini ? 'Tampilkan menu lengkap' : 'Sembunyikan menu (hanya ikon)';
  b.setAttribute('aria-pressed', mini ? 'true' : 'false'); b.setAttribute('aria-label', t); b.title = t;
  const i = b.querySelector('i'); if (i) i.className = 'bi ' + (mini ? 'bi-layout-sidebar' : 'bi-layout-sidebar-inset');
}
function sbApply(mini) {
  sbBtn(mini); sbReset();
  const sb = $('#sidebar'), ct = $('.content'), mn = $('#main');
  if (!mini || !sb || !ct || !mn || !sbDesktop()) return;
  const bd = document.body; bd.classList.add('sb-nt');
  const W = sb.offsetWidth, x0 = mn.getBoundingClientRect().left, delta = W - SB_MINI_W;
  bd.classList.add('sb-mini');
  const moved = () => x0 - mn.getBoundingClientRect().left;
  if (delta > 2 && Math.abs(moved() - delta) > 2) {      // konten belum ikut bergeser → sesuaikan offsetnya
    const need = delta - moved();
    for (const p of ['margin-left', 'padding-left']) {
      const base = parseFloat(getComputedStyle(ct)[p === 'margin-left' ? 'marginLeft' : 'paddingLeft']) || 0;
      ct.style.setProperty(p, Math.max(0, base - need) + 'px', 'important');
      if (Math.abs(moved() - delta) <= 2) break;
      ct.style.removeProperty(p);
    }
    if (Math.abs(ct.getBoundingClientRect().right - document.documentElement.clientWidth) > 2) { ct.style.setProperty('width', 'auto', 'important'); ct.style.setProperty('max-width', 'none', 'important'); }
  }
  requestAnimationFrame(() => bd.classList.remove('sb-nt'));
}
function sbToggle() {
  const mini = !document.body.classList.contains('sb-mini') && sbDesktop();
  LS.set('sp_sb', mini ? 1 : 0); sbApply(mini);
}


// ═══════════════════════════════════════════════════════════
// CRM KONTAK & NOTIFIKASI (WhatsApp Fonnte / Email)
// Data CRM dimuat sekali (cache lokal → tampil instan, lalu disegarkan di latar belakang).
// ═══════════════════════════════════════════════════════════
const CRM = { d: null, tab: 'kontak', q: '', seg: '', wa: '', sel: new Set(), busy: false };
const crmKey = () => 'sp_crm_' + (S.user ? S.user.id : '');
const waRe = /^08\d{8,12}$/;
function crmTabs() {
  const t = [['kontak', 'bi-people', 'Kontak'], ['blast', 'bi-megaphone', 'Blast WA'], ['antrian', 'bi-send-check', 'Antrian & Riwayat']];
  if (isSA()) t.push(['setting', 'bi-gear', 'Pengaturan']);
  return t;
}
async function crmLoad(el, quiet) {
  if (!CRM.d) { const c = LS.get(crmKey()); if (c) { CRM.d = c; crmRender(el); } }
  try {
    const r = await api('apiCrmList');
    if (r.success) { CRM.d = r.data; LS.set(crmKey(), r.data); }
    else if (!quiet) toast(r.message, 'danger');
  } catch (e) { if (!quiet) toast('Gagal memuat CRM. Periksa koneksi.', 'danger'); }
  crmRender(el);
}
function crmRender(el) {
  if (!el || !el.isConnected) return;
  const d = CRM.d, canU = can('crm', 'u');
  if (!d) { el.innerHTML = '<div class="ph"><div><h1 class="h1">CRM &amp; Notifikasi</h1></div></div><div class="card-s"><div class="skel-l"></div><div class="skel-l w60"></div><div class="skel-l"></div></div>'; return; }
  const jml = d.kontak.length, wa = d.kontak.filter(k => waRe.test(k.wa) && !k.optOut && k.statusWa !== 'Tidak Terdaftar').length, opt = d.kontak.filter(k => k.optOut).length;
  const warn = !d.setting.wa ? '<div class="banner"><i class="bi bi-info-circle" aria-hidden="true"></i><span>WhatsApp belum aktif. ' + (isSA() ? 'Buka tab <b>Pengaturan</b> untuk mengisi token Fonnte dan mengaktifkannya.' : 'Hubungi Super Admin.') + '</span></div>' : '';
  el.innerHTML = '<div class="ph"><div><h1 class="h1">CRM &amp; Notifikasi</h1><p class="sub">Kontak, blast WhatsApp, dan antrean notifikasi</p></div>'
    + '<div class="ph-act">' + (canU ? '<button type="button" class="btn btn-outline-navy" data-a="sync"><i class="bi bi-arrow-repeat" aria-hidden="true"></i> Sinkron dari Pengguna</button><button type="button" class="btn btn-accent" data-a="add"><i class="bi bi-person-plus" aria-hidden="true"></i> Tambah Kontak</button>' : '') + '</div></div>'
    + warn
    + '<div class="kpis"><div class="kpi"><span class="kpi-ic"><i class="bi bi-people" aria-hidden="true"></i></span><div><div class="kpi-l">Kontak</div><div class="kpi-v">' + jml + '</div></div></div>'
    + '<div class="kpi kpi-ok"><span class="kpi-ic"><i class="bi bi-whatsapp" aria-hidden="true"></i></span><div><div class="kpi-l">Siap dikirimi WA</div><div class="kpi-v">' + wa + '</div></div></div>'
    + '<div class="kpi kpi-warn"><span class="kpi-ic"><i class="bi bi-slash-circle" aria-hidden="true"></i></span><div><div class="kpi-l">Opt-Out</div><div class="kpi-v">' + opt + '</div></div></div>'
    + '<div class="kpi kpi-info"><span class="kpi-ic"><i class="bi bi-hourglass-split" aria-hidden="true"></i></span><div><div class="kpi-l">Dalam antrean</div><div class="kpi-v">' + d.statAntrian.Antri + '</div></div></div></div>'
    + '<div class="tabs" role="tablist">' + crmTabs().map(t => '<button type="button" class="tab' + (CRM.tab === t[0] ? ' on' : '') + '" role="tab" aria-selected="' + (CRM.tab === t[0]) + '" data-tab="' + t[0] + '"><i class="bi ' + t[1] + '" aria-hidden="true"></i> ' + t[2] + '</button>').join('') + '</div>'
    + '<div id="crmBody"></div>';
  crmBody(el);
}
function crmBody(el) {
  const b = $('#crmBody', el); if (!b) return;
  if (CRM.tab === 'kontak') b.innerHTML = crmKontakHTML();
  else if (CRM.tab === 'blast') b.innerHTML = crmBlastHTML();
  else if (CRM.tab === 'antrian') b.innerHTML = crmAntrianHTML();
  else b.innerHTML = crmSettingHTML();
  if (CRM.tab === 'blast') crmBlastCount(el);
}
const stBadge = s => ({ Terkirim: 'bdg-ok', Gagal: 'bdg-bad', Antri: 'bdg-warn', Batal: 'bdg-slate', Berjalan: 'bdg-blue', Selesai: 'bdg-ok', Dihentikan: 'bdg-slate', Terdaftar: 'bdg-ok', 'Tidak Terdaftar': 'bdg-bad' }[s] || 'bdg-slate');
function crmFiltered() {
  const q = CRM.q.toLowerCase();
  return CRM.d.kontak.filter(k => (!CRM.seg || k.segmen === CRM.seg)
    && (!CRM.wa || (CRM.wa === 'opt' ? k.optOut : CRM.wa === 'belum' ? (!k.statusWa && !!k.wa) : k.statusWa === CRM.wa))
    && (!q || (k.nama + ' ' + k.email + ' ' + k.wa + ' ' + k.tag + ' ' + k.segmen).toLowerCase().indexOf(q) >= 0));
}
function crmKontakHTML() {
  const d = CRM.d, canU = can('crm', 'u'), rows = crmFiltered(), shown = rows.slice(0, 200);
  const segOpt = '<option value="">Semua segmen</option>' + d.segmen.map(s => '<option value="' + esc(s.nama) + '"' + (CRM.seg === s.nama ? ' selected' : '') + '>' + esc(s.nama) + ' (' + s.jumlah + ')</option>').join('');
  const waOpt = [['', 'Semua status WA'], ['Terdaftar', 'Terdaftar WA'], ['Tidak Terdaftar', 'Tidak terdaftar'], ['belum', 'Belum dicek'], ['opt', 'Opt-Out']].map(o => '<option value="' + o[0] + '"' + (CRM.wa === o[0] ? ' selected' : '') + '>' + o[1] + '</option>').join('');
  const filt = '<div class="card-s filters"><div class="fgrid"><div class="fcol fcol-q"><label class="lbl" for="crQ">Pencarian</label><div class="inp-ic"><i class="bi bi-search" aria-hidden="true"></i><input id="crQ" type="search" class="form-control" placeholder="Cari nama, email, nomor, tag" value="' + esc(CRM.q) + '"></div></div>'
    + '<div><label class="lbl" for="crS">Segmen</label><select id="crS" class="form-select">' + segOpt + '</select></div><div><label class="lbl" for="crW">Status WA</label><select id="crW" class="form-select">' + waOpt + '</select></div>'
    + (canU ? '<div class="fcol-btn"><button type="button" class="btn btn-outline-navy" data-a="cekwa"' + (CRM.sel.size ? '' : ' disabled') + '><i class="bi bi-patch-check" aria-hidden="true"></i> Cek WA terpilih (' + CRM.sel.size + ')</button></div>' : '') + '</div></div>';
  if (!rows.length) return filt + '<div class="card-s tblcard">' + emptyHTML('Belum ada kontak yang cocok', 'Klik “Sinkron dari Pengguna” atau tambah kontak baru.') + '</div>';
  const tr = shown.map(k => '<tr><td class="tc">' + (canU && waRe.test(k.wa) ? '<input type="checkbox" class="cb" data-sel="' + k.id + '"' + (CRM.sel.has(k.id) ? ' checked' : '') + ' aria-label="Pilih ' + esc(k.nama) + '">' : '') + '</td>'
    + '<td><b>' + esc(k.nama) + '</b>' + (k.optOut ? ' <span class="bdg bdg-warn">Opt-Out</span>' : '') + '</td><td>' + esc(k.segmen) + '</td><td class="num">' + esc(k.wa || '—') + '</td><td>' + esc(k.email || '—') + '</td>'
    + '<td>' + (k.statusWa ? '<span class="bdg ' + stBadge(k.statusWa) + '">' + esc(k.statusWa) + '</span>' : '<span class="muted">—</span>') + '</td><td>' + (k.tag ? k.tag.split(',').map(t => '<span class="chip">' + esc(t.trim()) + '</span>').join(' ') : '') + '</td><td class="tc">' + k.interaksi + '</td>'
    + '<td class="c-act"><span class="acts"><button type="button" class="ib" data-a="riwayat" data-id="' + k.id + '" aria-label="Riwayat ' + esc(k.nama) + '"><i class="bi bi-clock-history" aria-hidden="true"></i></button>'
    + (canU ? '<button type="button" class="ib" data-a="edit" data-id="' + k.id + '" aria-label="Ubah ' + esc(k.nama) + '"><i class="bi bi-pencil" aria-hidden="true"></i></button>' + (k.sumber === 'pengguna' ? '' : '<button type="button" class="ib ib-del" data-a="del" data-id="' + k.id + '" aria-label="Hapus ' + esc(k.nama) + '"><i class="bi bi-trash" aria-hidden="true"></i></button>') : '') + '</span></td></tr>').join('');
  return filt + '<div class="card-s tblcard"><div class="tbl-wrap"><table class="tbl tbl-sm"><thead><tr><th class="tc"></th><th>Nama</th><th>Segmen</th><th>No. WA</th><th>Email</th><th>Status WA</th><th>Tag</th><th class="tc">Interaksi</th><th class="c-act">Aksi</th></tr></thead><tbody>' + tr + '</tbody></table></div>'
    + '<div class="pager"><span class="muted small">Menampilkan ' + shown.length + ' dari ' + rows.length + ' kontak' + (rows.length > shown.length ? ' — persempit pencarian untuk melihat sisanya' : '') + '</span></div></div>';
}
function kontakModal(k) {
  const pg = k && k.sumber === 'pengguna', segs = CRM.d.segmen.map(s => '<option value="' + esc(s.nama) + '"></option>').join('');
  openModal({
    title: k ? 'Ubah Kontak' : 'Tambah Kontak',
    body: '<form id="kF" novalidate><div class="row g-3">'
      + '<div class="col-12"><label class="lbl" for="k_n">Nama <span class="req" aria-hidden="true">*</span></label><input id="k_n" class="form-control" maxlength="100" value="' + esc(k ? k.nama : '') + '"' + (pg ? ' readonly' : '') + '></div>'
      + '<div class="col-md-6"><label class="lbl" for="k_w">No. WhatsApp</label><input id="k_w" class="form-control" inputmode="tel" maxlength="20" placeholder="081234567890" value="' + esc(k ? k.wa : '') + '"></div>'
      + '<div class="col-md-6"><label class="lbl" for="k_e">Email</label><input id="k_e" type="email" class="form-control" maxlength="120" value="' + esc(k ? k.email : '') + '"' + (pg ? ' readonly' : '') + '></div>'
      + '<div class="col-md-6"><label class="lbl" for="k_s">Segmen</label><input id="k_s" class="form-control" list="k_sl" maxlength="40" value="' + esc(k ? k.segmen : 'Umum') + '"' + (pg ? ' readonly' : '') + '><datalist id="k_sl">' + segs + '</datalist></div>'
      + '<div class="col-md-6"><label class="lbl" for="k_t">Tag (pisahkan koma)</label><input id="k_t" class="form-control" maxlength="100" value="' + esc(k ? k.tag : '') + '"></div>'
      + '<div class="col-12"><label class="lbl" for="k_c">Catatan</label><textarea id="k_c" class="form-control" rows="2" maxlength="500">' + esc(k ? k.catatan : '') + '</textarea></div>'
      + '<div class="col-12"><label class="chk"><input type="checkbox" id="k_o"' + (k && k.optOut ? ' checked' : '') + '> Opt-Out (jangan kirim pesan apa pun)</label></div>'
      + '<div class="col-12"><div class="fb" id="k_er" role="alert"></div></div></div>' + (pg ? '<p class="note"><i class="bi bi-info-circle" aria-hidden="true"></i> Nama, email, dan segmen mengikuti akun pengguna.</p>' : '') + '</form>',
    footer: [{ label: 'Batal', onClick: closeModal }, { label: 'Simpan', cls: 'btn-accent', onClick: async btn => {
      const rec = { ID: k ? k.id : uid(), NAMA: $('#k_n').value.trim(), NO_WA: $('#k_w').value.trim(), EMAIL: $('#k_e').value.trim().toLowerCase(), SEGMEN: $('#k_s').value.trim(), TAG: $('#k_t').value.trim(), CATATAN: $('#k_c').value.trim(), OPT_OUT: $('#k_o').checked ? 1 : 0 };
      const er = $('#k_er'); er.textContent = '';
      if (!rec.NAMA) { er.textContent = 'Nama wajib diisi.'; return; }
      if (!rec.NO_WA && !rec.EMAIL) { er.textContent = 'Isi minimal nomor WA atau email.'; return; }
      btn.disabled = true; btn.innerHTML = '<span class="spin"></span> Menyimpan…';
      try {
        const r = await api('apiCrmSave', rec);
        if (!r.success) { er.textContent = r.message; btn.disabled = false; btn.textContent = 'Simpan'; return; }
        closeModal(); toast(r.message); crmLoad($('[data-key="crm"]'), true);
      } catch (e) { er.textContent = 'Gagal terhubung ke server.'; btn.disabled = false; btn.textContent = 'Simpan'; }
    } }]
  });
}
function riwayatModal(k) {
  const canU = can('crm', 'u'), draw = list => (list.length ? '<ul class="rem">' + list.map(r => '<li><div><b>' + esc(r.kanal) + '</b> · ' + esc(r.ringkasan) + '<br><span class="muted small">' + esc(r.oleh) + '</span></div><span class="muted small nw">' + fmtDT(r.tanggal) + '</span></li>').join('') + '</ul>' : '<p class="muted">Belum ada riwayat interaksi.</p>');
  openModal({
    title: 'Riwayat — ' + k.nama, size: 'modal-lg',
    body: '<div id="rwL"><div class="skel-l"></div><div class="skel-l w60"></div></div>' + (canU ? '<hr><div class="row g-2"><div class="col-md-3"><select id="rw_k" class="form-select"><option>Telepon</option><option>Kunjungan</option><option>WA</option><option>Email</option><option>Lainnya</option></select></div><div class="col-md-7"><input id="rw_t" class="form-control" maxlength="300" placeholder="Ringkasan interaksi"></div><div class="col-md-2"><button type="button" class="btn btn-accent w-100" id="rw_b">Catat</button></div></div>' : ''),
    footer: [{ label: 'Tutup', onClick: closeModal }],
    onShow: async () => {
      let list = [];
      try { const r = await api('apiCrmInteraksi', k.id); list = r.success ? r.data : []; } catch (e) { }
      $('#rwL').innerHTML = draw(list);
      const b = $('#rw_b'); if (b) b.onclick = async () => {
        const t = $('#rw_t').value.trim(); if (!t) return;
        b.disabled = true;
        try { const r = await api('apiCrmInteraksiAdd', k.id, $('#rw_k').value, t); if (r.success) { list.unshift(r.data); $('#rwL').innerHTML = draw(list); $('#rw_t').value = ''; toast(r.message); } else toast(r.message, 'danger'); } catch (e) { toast('Gagal terhubung ke server.', 'danger'); }
        b.disabled = false;
      };
    }
  });
}
function blastRecipients(el) {
  const segs = $$('.bl-seg:checked', el).map(x => x.value), tag = ($('#blTag', el) ? $('#blTag', el).value : '').trim().toLowerCase();
  return CRM.d.kontak.filter(k => !k.optOut && waRe.test(k.wa) && k.statusWa !== 'Tidak Terdaftar' && (!segs.length || segs.indexOf(k.segmen) >= 0) && (!tag || k.tag.toLowerCase().split(',').map(s => s.trim()).indexOf(tag) >= 0));
}
function crmBlastCount(el) { const n = blastRecipients(el).length, c = $('#blCnt', el); if (c) c.textContent = n + ' penerima'; }
function crmBlastHTML() {
  const d = CRM.d, canU = can('crm', 'u'), off = !d.setting.wa || !d.setting.tokenSet;
  const form = canU ? '<div class="card-s"><h3 class="h3">Buat blast baru</h3>' + (off ? '<div class="warn-i bad"><i class="bi bi-exclamation-triangle" aria-hidden="true"></i><span>Aktifkan saklar WhatsApp dan isi token Fonnte di tab Pengaturan sebelum mengirim.</span></div>' : '')
    + '<div class="row g-3 mt-1"><div class="col-md-6"><label class="lbl" for="blJ">Judul (internal)</label><input id="blJ" class="form-control" maxlength="100"></div><div class="col-md-6"><label class="lbl" for="blTag">Filter tag (opsional)</label><input id="blTag" class="form-control" maxlength="30" placeholder="mis. kepala-seksi"></div>'
    + '<div class="col-12"><label class="lbl">Segmen sasaran <span class="muted">(kosong = semua)</span></label><div class="chips">' + (d.segmen.length ? d.segmen.map(s => '<label class="chk chk-c"><input type="checkbox" class="bl-seg" value="' + esc(s.nama) + '"> ' + esc(s.nama) + ' (' + s.jumlah + ')</label>').join('') : '<span class="muted">Belum ada segmen.</span>') + '</div></div>'
    + '<div class="col-12"><label class="lbl" for="blP">Pesan <span class="muted">— gunakan {nama} dan {instansi}</span></label><textarea id="blP" class="form-control" rows="4" maxlength="1000" placeholder="Yth. {nama}, …"></textarea></div>'
    + '<div class="col-12 d-flex flex-wrap align-items-center gap-3"><span class="bdg bdg-teal" id="blCnt">0 penerima</span><span class="muted small">Hanya nomor valid, bukan Opt-Out, dan bukan “Tidak Terdaftar”. Dikirim bertahap ' + d.setting.batch + ' pesan per putaran dengan jeda ' + d.setting.jedaMin + '–' + d.setting.jedaMax + ' detik.</span><button type="button" class="btn btn-accent ms-auto" data-a="blast"' + (off ? ' disabled' : '') + '><i class="bi bi-send" aria-hidden="true"></i> Jadwalkan Blast</button></div></div></div>' : '';
  const tbl = d.blast.length ? '<div class="card-s tblcard"><div class="tbl-wrap"><table class="tbl tbl-sm"><thead><tr><th>Judul</th><th>Sasaran</th><th>Progres</th><th>Status</th><th>Dibuat</th><th class="c-act">Aksi</th></tr></thead><tbody>'
    + d.blast.map(b => { const pr = b.total ? Math.round((b.terkirim + b.gagal) / b.total * 100) : 0; return '<tr><td><b>' + esc(b.judul) + '</b><br><span class="muted small">' + esc(b.oleh) + '</span></td><td class="wrap">' + esc(b.sasaran) + '</td><td><div class="prog-w"><div class="prog"><i style="width:' + pr + '%"></i></div><span class="num">' + b.terkirim + '/' + b.total + (b.gagal ? ' · ' + b.gagal + ' gagal' : '') + '</span></div></td><td><span class="bdg ' + stBadge(b.status) + '">' + esc(b.status) + '</span></td><td class="nw">' + fmtDT(b.dibuat) + '</td><td class="c-act">' + (canU && b.status === 'Berjalan' ? '<button type="button" class="btn btn-sm btn-outline-navy" data-a="stop" data-id="' + b.id + '">Hentikan</button>' : '') + '</td></tr>'; }).join('') + '</tbody></table></div></div>'
    : '<div class="card-s tblcard">' + emptyHTML('Belum ada blast', 'Blast yang dijadwalkan akan tampil di sini.') + '</div>';
  return form + tbl;
}
function crmAntrianHTML() {
  const d = CRM.d, canU = can('crm', 'u'), s = d.statAntrian;
  const tbl = d.antrian.length ? '<div class="tbl-wrap"><table class="tbl tbl-sm"><thead><tr><th>Waktu</th><th>Kanal</th><th>Tujuan</th><th>Penerima</th><th>Kejadian</th><th>Status</th><th>Percobaan</th><th>Respons</th></tr></thead><tbody>'
    + d.antrian.map(a => '<tr><td class="nw">' + fmtDT(a.dibuat) + '</td><td>' + esc(a.kanal) + '</td><td class="num">' + esc(a.tujuan) + '</td><td>' + esc(a.nama) + '</td><td>' + esc(a.event) + '</td><td><span class="bdg ' + stBadge(a.status) + '">' + esc(a.status) + '</span></td><td class="tc">' + a.percobaan + '</td><td class="wrap">' + esc(a.respon) + '</td></tr>').join('') + '</tbody></table></div>'
    : emptyHTML('Antrean kosong', 'Notifikasi dan blast akan muncul di sini.');
  return '<div class="card-s"><div class="card-h"><h3 class="h3">Antrean pengiriman</h3><div class="ph-act"><button type="button" class="btn btn-outline-navy btn-sm" data-a="refresh"><i class="bi bi-arrow-clockwise" aria-hidden="true"></i> Muat ulang</button>' + (canU ? '<button type="button" class="btn btn-accent btn-sm" data-a="proses"><i class="bi bi-send" aria-hidden="true"></i> Kirim sekarang</button>' : '') + '</div></div>'
    + '<div class="chips mb-2"><span class="bdg bdg-warn">Antri ' + s.Antri + '</span><span class="bdg bdg-ok">Terkirim ' + s.Terkirim + '</span><span class="bdg bdg-bad">Gagal ' + s.Gagal + '</span><span class="bdg bdg-slate">Batal ' + s.Batal + '</span></div>'
    + '<p class="note"><i class="bi bi-info-circle" aria-hidden="true"></i> Pengiriman otomatis berjalan tiap menit lewat trigger. “Kirim sekarang” memproses satu putaran secara manual (cadangan).</p></div><div class="card-s tblcard">' + tbl + '</div>';
}
function crmSettingHTML() {
  const st = CRM.d.setting;
  return '<div class="card-s"><h3 class="h3">Saklar kanal</h3><div class="row g-3"><div class="col-md-6"><label class="chk"><input type="checkbox" id="stWa"' + (st.wa ? ' checked' : '') + '> Aktifkan WhatsApp (Fonnte)</label></div><div class="col-md-6"><label class="chk"><input type="checkbox" id="stEm"' + (st.email ? ' checked' : '') + '> Aktifkan Email (kuota harian MailApp berlaku)</label></div></div></div>'
    + '<div class="card-s"><h3 class="h3">Token Fonnte</h3><div class="row g-3"><div class="col-md-8"><label class="lbl" for="stTk">Token ' + (st.tokenSet ? '<span class="bdg bdg-ok">tersimpan: ' + esc(st.tokenMask) + '</span>' : '<span class="bdg bdg-slate">belum diatur</span>') + '</label><input id="stTk" type="password" class="form-control" autocomplete="new-password" placeholder="' + (st.tokenSet ? 'Kosongkan = tidak berubah; ketik __hapus__ untuk menghapus' : 'Tempel token dari dashboard Fonnte') + '"></div></div><p class="note"><i class="bi bi-shield-lock" aria-hidden="true"></i> Token disimpan di Script Properties server, tidak pernah dikirim kembali ke browser.</p></div>'
    + '<div class="card-s"><h3 class="h3">Blast (anti-banned)</h3><div class="row g-3"><div class="col-md-4"><label class="lbl" for="stB">Pesan per putaran</label><select id="stB" class="form-select">' + [10, 20, 50].map(n => '<option' + (st.batch === n ? ' selected' : '') + '>' + n + '</option>').join('') + '</select></div><div class="col-md-4"><label class="lbl" for="stJ1">Jeda minimum (detik)</label><input id="stJ1" type="number" min="1" max="30" class="form-control" value="' + st.jedaMin + '"></div><div class="col-md-4"><label class="lbl" for="stJ2">Jeda maksimum (detik)</label><input id="stJ2" type="number" min="1" max="30" class="form-control" value="' + st.jedaMax + '"></div></div></div>'
    + '<div class="card-s"><h3 class="h3">Notifikasi otomatis per kejadian</h3><div class="tbl-wrap"><table class="tbl tbl-sm"><thead><tr><th>Kejadian</th><th class="tc">WhatsApp</th><th class="tc">Email</th></tr></thead><tbody>'
    + st.events.map(e => '<tr><td>' + esc(e.label) + '</td><td class="tc"><input type="checkbox" class="cb" data-mx="' + esc(e.key) + '|wa"' + (st.matriks[e.key].wa ? ' checked' : '') + '></td><td class="tc"><input type="checkbox" class="cb" data-mx="' + esc(e.key) + '|email"' + (st.matriks[e.key].email ? ' checked' : '') + '></td></tr>').join('') + '</tbody></table></div>'
    + '<p class="note"><i class="bi bi-info-circle" aria-hidden="true"></i> Pesan hanya dikirim ke kontak yang nomor WA/email-nya terisi dan tidak Opt-Out. Notifikasi di dalam aplikasi tetap selalu muncul.</p></div>'
    + '<div class="actbar"><span class="muted small">Perubahan berlaku setelah disimpan.</span><button type="button" class="btn btn-accent" data-a="savest"><i class="bi bi-check2" aria-hidden="true"></i> Simpan Pengaturan</button></div>';
}
VIEWS.crm = {
  title: () => 'CRM & Notifikasi',
  mount(el) {
    crmRender(el);
    el.addEventListener('click', async e => {
      const tb = e.target.closest('[data-tab]'); if (tb) { CRM.tab = tb.dataset.tab; crmRender(el); return; }
      const a = e.target.closest('[data-a]'); if (!a || !CRM.d) return;
      const id = a.dataset.id, k = id ? CRM.d.kontak.find(x => x.id === id) : null, act = a.dataset.a;
      const run = async (fn, okFn) => { a.disabled = true; try { const r = await fn(); if (r.success) { okFn && okFn(r); } else toast(r.message, 'danger', 5000); } catch (er) { toast('Gagal terhubung ke server.', 'danger'); } a.disabled = false; };
      if (act === 'add') kontakModal(null);
      else if (act === 'edit' && k) kontakModal(k);
      else if (act === 'riwayat' && k) riwayatModal(k);
      else if (act === 'del' && k) confirmBox({ title: 'Hapus kontak?', msg: k.nama + ' akan dihapus dari CRM.', okText: 'Hapus', danger: true, async onOk() { const r = await api('apiCrmDelete', k.id); if (r.success) { toast(r.message); crmLoad(el, true); } else toast(r.message, 'danger'); } });
      else if (act === 'sync') run(() => api('apiCrmSync'), r => { CRM.d = r.data.state; LS.set(crmKey(), CRM.d); toast(r.message); crmRender(el); });
      else if (act === 'cekwa') run(() => api('apiCrmCekWA', Array.from(CRM.sel)), r => { CRM.d = r.data.state; CRM.sel.clear(); LS.set(crmKey(), CRM.d); toast(r.message); crmRender(el); });
      else if (act === 'refresh') { a.disabled = true; await crmLoad(el, false); }
      else if (act === 'proses') run(() => api('apiAntrianProses'), r => { CRM.d = r.data.state; LS.set(crmKey(), CRM.d); toast(r.message); crmRender(el); });
      else if (act === 'stop') confirmBox({ title: 'Hentikan blast?', msg: 'Pesan yang belum terkirim akan dibatalkan.', okText: 'Hentikan', danger: true, async onOk() { const r = await api('apiBlastStop', id); if (r.success) { CRM.d = r.data; LS.set(crmKey(), CRM.d); toast(r.message); crmRender(el); } else toast(r.message, 'danger'); } });
      else if (act === 'blast') {
        const judul = $('#blJ', el).value.trim(), pesan = $('#blP', el).value.trim(), n = blastRecipients(el).length;
        if (!judul || pesan.length < 5) { toast('Isi judul dan pesan (min. 5 karakter).', 'warning'); return; }
        if (!n) { toast('Tidak ada penerima yang memenuhi syarat.', 'warning'); return; }
        const payload = { judul, pesan, segmen: $$('.bl-seg:checked', el).map(x => x.value), tag: $('#blTag', el).value.trim() };
        confirmBox({ title: 'Jadwalkan blast?', msg: 'Pesan akan dikirim ke ' + n + ' penerima secara bertahap.', okText: 'Jadwalkan', async onOk() { const r = await api('apiBlastCreate', payload); if (r.success) { toast(r.message, 'success', 5000); CRM.tab = 'antrian'; crmLoad(el, true); } else toast(r.message, 'danger', 6000); } });
      } else if (act === 'savest') {
        const mx = {}; CRM.d.setting.events.forEach(ev => { mx[ev.key] = { wa: false, email: false }; });
        $$('[data-mx]', el).forEach(c => { const p = c.dataset.mx.split('|'); mx[p[0]][p[1]] = c.checked; });
        const obj = { wa: $('#stWa', el).checked, email: $('#stEm', el).checked, batch: Number($('#stB', el).value), jedaMin: Number($('#stJ1', el).value), jedaMax: Number($('#stJ2', el).value), matriks: mx, fonnteToken: $('#stTk', el).value.trim() };
        run(() => api('apiCrmSetting', obj), r => { CRM.d.setting = r.data; LS.set(crmKey(), CRM.d); toast(r.message); crmRender(el); });
      }
    });
    el.addEventListener('input', debounce(e => {
      if (e.target.id === 'crQ') { CRM.q = e.target.value; const b = $('#crmBody', el), pos = e.target.selectionStart; crmBody(el); const i = $('#crQ', el); if (i) { i.focus(); try { i.setSelectionRange(pos, pos); } catch (x) { } } }
      else if (e.target.id === 'blTag' || e.target.classList.contains('bl-seg')) crmBlastCount(el);
    }, 120));
    el.addEventListener('change', e => {
      if (e.target.id === 'crS') { CRM.seg = e.target.value; crmBody(el); }
      else if (e.target.id === 'crW') { CRM.wa = e.target.value; crmBody(el); }
      else if (e.target.dataset && e.target.dataset.sel) { if (e.target.checked) { if (CRM.sel.size >= 50) { e.target.checked = false; toast('Maksimal 50 kontak per pengecekan.', 'warning'); return; } CRM.sel.add(e.target.dataset.sel); } else CRM.sel.delete(e.target.dataset.sel); const b = $('[data-a="cekwa"]', el); if (b) { b.disabled = !CRM.sel.size; b.innerHTML = '<i class="bi bi-patch-check" aria-hidden="true"></i> Cek WA terpilih (' + CRM.sel.size + ')'; } }
      else if (e.target.classList.contains('bl-seg')) crmBlastCount(el);
    });
    crmLoad(el, true);
  },
  update(el) { crmLoad(el, true); }
};

// ═══════════════════════════════════════════════════════════
// PWA, WARMUP, PRAMUAT (Turbo)
// ═══════════════════════════════════════════════════════════
(function () {
  // 1) Pemanasan server GAS: ping ringan agar instance siap sebelum login (no-cors, hasil diabaikan)
  try { const u = GAS_URL(); if (u && !/GANTI_DENGAN/.test(u)) fetch(u + '?action=ping', { mode: 'no-cors', cache: 'no-store' }).catch(() => { }); } catch (e) { }
  // 2) Pramuat pustaka berat saat browser menganggur
  const idle = window.requestIdleCallback || (f => setTimeout(f, 3000));
  window.addEventListener('load', () => idle(() => { try { ['chart', 'jspdf', 'autotable', 'xlsx'].forEach(k => { if (LIBS[k]) loadScript(k).catch(() => { }); }); } catch (e) { } }, { timeout: 8000 }));
  // 3) Service worker
  if ('serviceWorker' in navigator && location.protocol !== 'file:') addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => { }));
  // 4) Tombol pasang aplikasi
  let dp = null; const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const show = on => { const a = document.getElementById('lgInstall'), b = document.getElementById('liInstall'); if (a) a.style.display = on ? 'block' : 'none'; if (b) b.hidden = !on; };
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); dp = e; if (!standalone) show(true); });
  addEventListener('appinstalled', () => { dp = null; show(false); });
  const doInstall = async () => { if (!dp) return; dp.prompt(); try { await dp.userChoice; } catch (e) { } dp = null; show(false); };
  document.addEventListener('click', e => { if (e.target.closest('#lgInstall,#btnInstall')) doInstall(); });
  if (/iphone|ipad|ipod/i.test(navigator.userAgent) && !standalone) addEventListener('DOMContentLoaded', () => { const h = document.getElementById('iosHint'); if (h) h.hidden = false; });
})();

document.addEventListener('DOMContentLoaded', boot);

// ═══════════════════════════════════════════════════════════
// DROPDOWN + PENCARIAN (otomatis untuk semua <select class="form-select">)
// <select> asli tetap ada (tersembunyi) sebagai penyimpan nilai, sehingga
// seluruh kode form/filter yang membaca .value atau mendengar event
// input/change tetap bekerja tanpa perubahan.
// Kotak cari tampil bila jumlah opsi > SS_MIN (ubah angka ini bila perlu;
// 0 = kotak cari selalu tampil).
// ═══════════════════════════════════════════════════════════
const SS_MIN = 6;
const SS = { cur: null, items: [], vis: [], act: -1, panel: null, back: null, q: '', showSearch: false };
const _selVal = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');

function ssRefresh(sel) {
  const w = sel._ss; if (!w) return;
  const o = sel.options[sel.selectedIndex];
  w.txt.textContent = (o && o.text) || '— Pilih —';
  w.txt.classList.toggle('ph', !sel.value);
  w.btn.disabled = sel.disabled;
}
function ssEnhance(sel) {
  if (sel._ss || sel.multiple || sel.classList.contains('ps') || sel.classList.contains('no-ss') || !sel.parentNode) return;
  const wrap = document.createElement('div');
  wrap.className = 'ss' + (sel.classList.contains('form-select-sm') ? ' ss-sm' : '');
  const btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'ss-btn'; btn.setAttribute('aria-haspopup', 'listbox'); btn.setAttribute('aria-expanded', 'false');
  const txt = document.createElement('span'); txt.className = 'ss-t'; btn.appendChild(txt);
  sel.parentNode.insertBefore(wrap, sel); wrap.appendChild(sel); wrap.appendChild(btn);
  sel.classList.add('ss-native'); sel.tabIndex = -1; sel.setAttribute('aria-hidden', 'true');
  if (sel.id) {
    btn.id = sel.id + '_ss';
    const lb = document.querySelector('label[for="' + sel.id + '"]');
    if (lb) { if (!lb.id) lb.id = sel.id + '_lb'; btn.setAttribute('aria-labelledby', lb.id + ' ' + btn.id); lb.addEventListener('click', e => { e.preventDefault(); btn.focus(); }); }
  }
  if (sel.getAttribute('aria-label')) btn.setAttribute('aria-label', sel.getAttribute('aria-label'));
  // nilai yang diubah lewat kode (sel.value = ...) ikut memperbarui tampilan
  Object.defineProperty(sel, 'value', { configurable: true, get() { return _selVal.get.call(sel); }, set(v) { _selVal.set.call(sel, v); ssRefresh(sel); } });
  sel.focus = () => btn.focus();
  sel._ss = { wrap, btn, txt };
  btn.addEventListener('click', () => ssOpen(sel, ''));
  btn.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ssOpen(sel, ''); }
    else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); ssOpen(sel, e.key); }
  });
  ssRefresh(sel);
}
function ssItems(sel) {
  const out = [];
  Array.from(sel.children).forEach(ch => {
    if (ch.tagName === 'OPTGROUP') { out.push({ g: ch.label }); Array.from(ch.children).forEach(o => out.push({ v: o.value, t: o.text, d: o.disabled })); }
    else if (ch.tagName === 'OPTION') out.push({ v: ch.value, t: ch.text, d: ch.disabled });
  });
  return out;
}
function ssOpen(sel, pref) {
  if (sel.disabled) return;
  ssClose(true);
  const items = ssItems(sel), n = items.filter(i => i.g === undefined).length, showSearch = n > SS_MIN;
  const host = document.querySelector('.modal.show') || document.body;   // di dalam modal agar fokus tidak “dicuri” Bootstrap
  const back = document.createElement('div'); back.className = 'ss-back';
  back.addEventListener('pointerdown', e => { e.preventDefault(); ssClose(); });
  const panel = document.createElement('div'); panel.className = 'ss-panel';
  panel.innerHTML = (showSearch ? '<div class="ss-search"><i class="bi bi-search" aria-hidden="true"></i><input type="text" class="ss-q" placeholder="Cari…" aria-label="Cari pilihan" autocomplete="off" spellcheck="false" role="combobox" aria-expanded="true" aria-controls="ssList"></div>' : '')
    + '<ul class="ss-list" id="ssList" role="listbox" tabindex="-1" aria-label="Daftar pilihan"></ul>';
  host.appendChild(back); host.appendChild(panel);
  Object.assign(SS, { cur: sel, items, panel, back, q: pref || '', showSearch });
  sel._ss.btn.setAttribute('aria-expanded', 'true');
  const q = $('.ss-q', panel); if (q) q.value = SS.q;
  panel.addEventListener('keydown', ssKey);
  panel.addEventListener('click', e => { const li = e.target.closest('[data-i]'); if (li) ssPick(+li.dataset.i); });
  panel.addEventListener('mousemove', e => { const li = e.target.closest('[data-i]'); if (li && +li.dataset.i !== SS.act) ssSetAct(+li.dataset.i, false); });
  if (q) q.addEventListener('input', () => { SS.q = q.value; ssRender(false); });
  ssRender(true);
  const f = (q && (!isMobile() || pref)) ? q : $('.ss-list', panel);   // di ponsel jangan otomatis memunculkan keyboard
  f.focus({ preventScroll: true });
  if (q && pref) q.setSelectionRange(q.value.length, q.value.length);
}
function ssRender(initial) {
  const p = SS.panel; if (!p) return;
  const q = SS.q.trim().toLowerCase(), cur = SS.cur.value, list = $('.ss-list', p);
  let html = '', pend = null; SS.vis = [];
  SS.items.forEach((it, i) => {
    if (it.g !== undefined) { pend = it.g; return; }
    if (q && it.t.toLowerCase().indexOf(q) < 0) return;
    if (pend !== null) { html += '<li class="ss-g" role="presentation">' + esc(pend) + '</li>'; pend = null; }
    SS.vis.push(i);
    html += '<li class="ss-o' + (it.d ? ' dis' : '') + (it.v === '' ? ' ss-none' : '') + '" role="option" id="ss_o' + i + '" data-i="' + i + '" aria-selected="' + (it.v === cur) + '"' + (it.d ? ' aria-disabled="true"' : '') + '><span>' + esc(it.t) + '</span>' + (it.v === cur ? '<i class="bi bi-check2" aria-hidden="true"></i>' : '') + '</li>';
  });
  list.innerHTML = html || '<li class="ss-empty" role="presentation">Tidak ditemukan</li>';
  let a = initial ? SS.vis.find(i => SS.items[i].v === cur && !SS.items[i].d) : undefined;
  if (a === undefined) a = SS.vis.find(i => !SS.items[i].d && (!q || SS.items[i].v !== ''));
  if (a === undefined) a = SS.vis.find(i => !SS.items[i].d);
  ssSetAct(a === undefined ? -1 : a, true);
  ssPlace();
}
function ssSetAct(i, scroll) {
  const p = SS.panel; if (!p) return;
  const old = $('.ss-o.act', p); if (old) old.classList.remove('act');
  SS.act = i; if (i < 0) return;
  const li = $('#ss_o' + i, p); if (!li) return;
  li.classList.add('act');
  const ctl = $('.ss-q', p) || $('.ss-list', p); ctl.setAttribute('aria-activedescendant', li.id);
  if (scroll) li.scrollIntoView({ block: 'nearest' });
}
function ssKey(e) {
  const vis = SS.vis, pos = vis.indexOf(SS.act);
  if (e.key === 'ArrowDown') { e.preventDefault(); const n = vis.slice(pos + 1).find(i => !SS.items[i].d); if (n !== undefined) ssSetAct(n, true); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); const c = vis.slice(0, Math.max(pos, 0)).reverse().find(i => !SS.items[i].d); if (c !== undefined) ssSetAct(c, true); }
  else if (e.key === 'Home' && !SS.showSearch) { e.preventDefault(); const n = vis.find(i => !SS.items[i].d); if (n !== undefined) ssSetAct(n, true); }
  else if (e.key === 'End' && !SS.showSearch) { e.preventDefault(); const n = vis.slice().reverse().find(i => !SS.items[i].d); if (n !== undefined) ssSetAct(n, true); }
  else if (e.key === 'Enter') { e.preventDefault(); if (SS.act >= 0) ssPick(SS.act); }
  else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); ssClose(); }
  else if (e.key === 'Tab') { ssClose(); }
  else if (!SS.showSearch && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
    const ch = e.key.toLowerCase(), n = vis.find(i => !SS.items[i].d && SS.items[i].t.toLowerCase().indexOf(ch) === 0);
    if (n !== undefined) ssSetAct(n, true);
  }
}
function ssPick(i) {
  const it = SS.items[i], sel = SS.cur; if (!it || it.d || !sel) return;
  const changed = sel.value !== it.v;
  sel.value = it.v; ssClose();
  if (changed) { sel.dispatchEvent(new Event('input', { bubbles: true })); sel.dispatchEvent(new Event('change', { bubbles: true })); }
}
function ssClose(silent) {
  const sel = SS.cur; if (!SS.panel) { SS.cur = null; return; }
  SS.panel.remove(); SS.back.remove();
  Object.assign(SS, { cur: null, panel: null, back: null, vis: [], act: -1 });
  if (sel && sel._ss) { sel._ss.btn.setAttribute('aria-expanded', 'false'); if (!silent) sel._ss.btn.focus({ preventScroll: true }); }
}
function ssPlace() {
  const p = SS.panel, sel = SS.cur; if (!p || !sel) return;
  if (window.innerWidth < 576) { p.classList.add('sheet'); p.removeAttribute('style'); return; }   // ponsel: lembar bawah
  p.classList.remove('sheet');
  const b = sel._ss.btn.getBoundingClientRect(), vh = window.innerHeight, below = vh - b.bottom - 12, above = b.top - 12;
  const w = Math.max(b.width, 220), up = below < 200 && above > below;
  p.style.width = w + 'px'; p.style.left = Math.max(8, Math.min(b.left, window.innerWidth - w - 8)) + 'px';
  if (up) { p.style.top = 'auto'; p.style.bottom = (vh - b.top + 4) + 'px'; p.style.maxHeight = Math.min(320, above) + 'px'; }
  else { p.style.bottom = 'auto'; p.style.top = (b.bottom + 4) + 'px'; p.style.maxHeight = Math.min(320, Math.max(160, below)) + 'px'; }
}
function ssEnhanceAll() { document.querySelectorAll('select.form-select').forEach(ssEnhance); }
function ssInit() {
  ssEnhanceAll();
  let q = false;
  new MutationObserver(() => { if (q) return; q = true; requestAnimationFrame(() => { q = false; ssEnhanceAll(); }); }).observe(document.body, { childList: true, subtree: true });
  window.addEventListener('resize', ssPlace);
  document.addEventListener('scroll', e => { if (SS.panel && !(e.target.closest && e.target.closest('.ss-panel'))) ssPlace(); }, true);
}

// ═══════════════════════════════════════════════════════════
// INFORMASI PERATURAN & UMUM — unggah / lihat / ubah status (semua peran)
// ═══════════════════════════════════════════════════════════
const DOK_STATUS = ['Masih Berlaku', 'Tidak Berlaku', 'Telah diubah'];
const DOK_EXT = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'jpg', 'jpeg', 'png'];
const DOK_MAX = 10 * 1024 * 1024;
const dkst = () => (S.ui.dok = S.ui.dok || { q: '', status: '', jenis: '', page: 1, ps: 10 });
const fmtSize = n => n >= 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
const dokById = id => S.dokumen.find(d => d.id === id);
const dokPrev = d => 'https://drive.google.com/file/d/' + d.fileId + '/preview';
const dokDl = d => 'https://drive.google.com/uc?export=download&id=' + d.fileId;
function dokIcon(name) {
  const e = (String(name).split('.').pop() || '').toLowerCase();
  return e === 'pdf' ? 'bi-file-earmark-pdf' : (e === 'doc' || e === 'docx') ? 'bi-file-earmark-word' : (e === 'xls' || e === 'xlsx') ? 'bi-file-earmark-excel' : (e === 'ppt' || e === 'pptx') ? 'bi-file-earmark-ppt' : (e === 'jpg' || e === 'jpeg' || e === 'png') ? 'bi-file-earmark-image' : 'bi-file-earmark';
}
function fileToB64(f) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = () => rej(new Error('Gagal membaca berkas.')); r.readAsDataURL(f); });
}
// Jenis Peraturan (master M_JenisPeraturan, dikelola Super Admin di Master Data)
const dokJenisActive = cur => { const l = (S.masters.M_JenisPeraturan || []).filter(x => x.aktif).map(x => x.nama); if (cur && l.indexOf(cur) < 0) l.push(cur); return l; };
const dokJenisAll = () => { const l = (S.masters.M_JenisPeraturan || []).map(x => x.nama); S.dokumen.forEach(d => { if (d.jenis && l.indexOf(d.jenis) < 0) l.push(d.jenis); }); return l; };
const dokJenisSel = (id, cur, blank) => '<select class="form-select" id="' + id + '"><option value="">' + blank + '</option>' + (blank === 'Semua' ? dokJenisAll() : dokJenisActive(cur)).map(s => '<option' + (s === cur ? ' selected' : '') + '>' + esc(s) + '</option>').join('') + '</select>';
const dokJenisChip = d => d.jenis ? '<span class="chip">' + esc(d.jenis) + '</span>' : '<span class="muted">—</span>';
function filterDok() {
  const st = dkst(), q = st.q.trim().toLowerCase();
  return S.dokumen.filter(d => { if (q && (d.nama + ' ' + d.fileName + ' ' + d.pengunggah + ' ' + d.jenis).toLowerCase().indexOf(q) < 0) return false; if (st.jenis && d.jenis !== st.jenis) return false; return !st.status || d.status === st.status; });
}
VIEWS.peraturan = {
  title: () => 'Informasi Peraturan & Umum',
  mount(el) {
    const st = dkst(), up = can('peraturan', 'u');
    el.innerHTML = '<div class="ph"><div><h1 class="h1">Informasi Peraturan &amp; Umum</h1><p class="sub" id="dkCnt"></p></div><div class="ph-act">'
      + (up ? '<button type="button" class="btn btn-accent" data-a="add"><i class="bi bi-cloud-arrow-up" aria-hidden="true"></i><span>Unggah Dokumen</span></button>' : '') + '</div></div>'
      + '<div class="card-s filters"><div class="fgrid"><div class="fcol fcol-q"><label class="lbl" for="dkq">Pencarian</label><div class="inp-ic"><i class="bi bi-search" aria-hidden="true"></i><input id="dkq" type="search" class="form-control" placeholder="Cari nama dokumen" value="' + esc(st.q) + '" autocomplete="off"></div></div>'
      + '<div class="fcol"><label class="lbl" for="dkj">Jenis Peraturan</label>' + dokJenisSel('dkj', st.jenis, 'Semua') + '</div>'
      + '<div class="fcol"><label class="lbl" for="dks">Status</label><select id="dks" class="form-select"><option value="">Semua</option>' + DOK_STATUS.map(s => '<option' + (st.status === s ? ' selected' : '') + '>' + s + '</option>').join('') + '</select></div></div></div><div id="dkB"></div>';
    const re = debounce(() => { st.page = 1; VIEWS.peraturan.update(el); }, 160);
    el.oninput = e => { const t = e.target; if (t.id === 'dkq') { st.q = t.value; re(); } else if (t.id === 'dks') { st.status = t.value; st.page = 1; VIEWS.peraturan.update(el); } else if (t.id === 'dkj') { st.jenis = t.value; st.page = 1; VIEWS.peraturan.update(el); } };
    el.onclick = e => {
      const pg = e.target.closest('[data-pg]'); if (pg) { st.page = +pg.dataset.pg; VIEWS.peraturan.update(el); return; }
      const a = e.target.closest('[data-a]'); if (!a) return;
      if (a.dataset.a === 'add') dokUploadModal(); else if (a.dataset.a === 'view') dokViewModal(a.dataset.id); else if (a.dataset.a === 'edit') dokEditModal(a.dataset.id);
    };
    VIEWS.peraturan.update(el);
  },
  update(el) {
    const st = dkst(), up = can('peraturan', 'u'), rows = filterDok(), total = rows.length, pages = Math.max(1, Math.ceil(total / st.ps));
    if (st.page > pages) st.page = pages;
    $('#dkCnt', el).textContent = total + ' dokumen' + (total !== S.dokumen.length ? ' (dari ' + S.dokumen.length + ')' : '');
    const b = $('#dkB', el);
    if (!S.dokumen.length) { b.innerHTML = '<div class="card-s">' + emptyHTML('Belum ada dokumen', up ? 'Unggah peraturan atau informasi umum pertama.' : '', up ? '<button type="button" class="btn btn-accent mt-2" data-a="add"><i class="bi bi-cloud-arrow-up" aria-hidden="true"></i> Unggah Dokumen</button>' : '') + '</div>'; return; }
    if (!total) { b.innerHTML = '<div class="card-s">' + emptyHTML('Tidak ada dokumen yang cocok', 'Ubah kata kunci atau filter jenis/status.') + '</div>'; return; }
    const slice = rows.slice((st.page - 1) * st.ps, st.page * st.ps), off = (st.page - 1) * st.ps;
    const act = d => '<div class="acts"><button type="button" class="ib" data-a="view" data-id="' + d.id + '" aria-label="Lihat dokumen ' + esc(d.nama) + '"><i class="bi bi-eye" aria-hidden="true"></i></button>'
      + (up ? '<button type="button" class="ib" data-a="edit" data-id="' + d.id + '" aria-label="Ubah status dokumen ' + esc(d.nama) + '"><i class="bi bi-pencil" aria-hidden="true"></i></button>' : '') + '</div>';
    const nm = d => '<div class="dok-n"><i class="bi ' + dokIcon(d.fileName) + '" aria-hidden="true"></i><div><b>' + esc(d.nama) + '</b><small class="muted">' + esc(d.fileName) + ' · ' + fmtSize(d.size) + '</small></div></div>';
    let h;
    if (isMobile()) h = '<div class="cards">' + slice.map(d => '<article class="rcard"><header>' + nm(d) + badge('dok', d.status) + '</header><div class="mt-1">' + dokJenisChip(d) + '</div><footer><small class="muted">' + esc(d.pengunggah) + ' · ' + fmtD(d.dibuat.slice(0, 10)) + '</small>' + act(d) + '</footer></article>').join('') + '</div>';
    else h = '<div class="card-s tblcard"><div class="tbl-wrap"><table class="tbl"><thead><tr><th class="c-no">No</th><th>Nama Dokumen</th><th>Jenis Peraturan</th><th>Status</th><th>Diunggah Oleh</th><th>Tanggal</th><th class="c-act">Aksi</th></tr></thead><tbody>'
      + slice.map((d, i) => '<tr><td class="c-no">' + (off + i + 1) + '</td><td class="wrap">' + nm(d) + '</td><td>' + dokJenisChip(d) + '</td><td>' + badge('dok', d.status) + '</td><td>' + esc(d.pengunggah) + '</td><td>' + fmtDT(d.dibuat) + '</td><td class="c-act">' + act(d) + '</td></tr>').join('') + '</tbody></table></div></div>';
    let pb = ''; for (let p = 1; p <= pages; p++) pb += '<button type="button" class="pgb' + (p === st.page ? ' on' : '') + '" data-pg="' + p + '" aria-label="Halaman ' + p + '">' + p + '</button>';
    b.innerHTML = h + (pages > 1 ? '<div class="pager"><span class="muted small">' + total + ' dokumen</span><div class="pgs">' + pb + '</div></div>' : '');
  }
};
function dokUploadModal() {
  openModal({
    title: 'Unggah Dokumen',
    body: '<form id="dkF" novalidate><div class="row g-3">'
      + '<div class="col-12"><label class="lbl" for="dk_f">Berkas <span class="req" aria-hidden="true">*</span></label><input class="form-control" type="file" id="dk_f" accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.jpg,.jpeg,.png"><div class="hint">PDF, Word, Excel, PowerPoint, JPG, atau PNG — maksimal 10 MB.</div><div class="fb" id="dk_fe" role="alert"></div></div>'
      + '<div class="col-12"><label class="lbl" for="dk_n">Nama Dokumen <span class="req" aria-hidden="true">*</span></label><input class="form-control" id="dk_n" maxlength="200" autocomplete="off" placeholder="Contoh: Peraturan Pemerintah Nomor 11 Tahun 2017"><div class="fb" id="dk_ne" role="alert"></div></div>'
      + '<div class="col-12"><label class="lbl" for="dk_j">Jenis Peraturan <span class="req" aria-hidden="true">*</span></label>' + dokJenisSel('dk_j', '', '— Pilih jenis peraturan —') + '<div class="fb" id="dk_je" role="alert"></div></div>'
      + '<div class="col-12"><label class="lbl" for="dk_s">Status <span class="req" aria-hidden="true">*</span></label><select class="form-select" id="dk_s">' + DOK_STATUS.map(s => '<option>' + s + '</option>').join('') + '</select></div></div></form>',
    footer: [{ label: 'Batal', onClick: closeModal }, { label: '<i class="bi bi-cloud-arrow-up" aria-hidden="true"></i> Unggah', cls: 'btn-accent', onClick: async btn => {
      const f = $('#dk_f').files[0], nama = $('#dk_n').value.trim(), jenis = $('#dk_j').value, status = $('#dk_s').value, ext = f ? f.name.split('.').pop().toLowerCase() : '';
      $('#dk_fe').textContent = !f ? 'Pilih berkas yang akan diunggah.' : DOK_EXT.indexOf(ext) < 0 ? 'Jenis berkas tidak didukung.' : !f.size ? 'Berkas kosong.' : f.size > DOK_MAX ? 'Ukuran berkas melebihi 10 MB (' + fmtSize(f.size) + ').' : '';
      $('#dk_ne').textContent = nama ? '' : 'Nama dokumen wajib diisi.';
      $('#dk_je').textContent = jenis ? '' : 'Pilih jenis peraturan.';
      if ($('#dk_fe').textContent || $('#dk_ne').textContent || $('#dk_je').textContent) return;
      const lbl = btn.innerHTML; btn.disabled = true; btn.innerHTML = '<span class="spin"></span> Mengunggah…';
      try {
        const r = await api('apiDokumenUpload', { id: uid(), nama, jenis, status, fileName: f.name, b64: await fileToB64(f) });
        if (r.success) { adoptVer(r.v); S.dokumen.unshift(r.data); markAllDirty(); refreshCurrent(); persist(); closeModal(); toast(r.message, r.message.indexOf('tetapi') >= 0 ? 'warning' : 'success', 6000); }
        else { toast(r.message, 'danger', 6000); btn.disabled = false; btn.innerHTML = lbl; }
      } catch (e) { toast('Gagal mengunggah: ' + (e && e.message ? e.message : e), 'danger', 6000); btn.disabled = false; btn.innerHTML = lbl; }
    } }],
    onShow: () => { const fi = $('#dk_f'); if (fi) fi.addEventListener('change', () => { const f = fi.files[0]; if (f && !$('#dk_n').value.trim()) $('#dk_n').value = f.name.replace(/\.[^.]+$/, '').replace(/_+/g, ' ').slice(0, 200); }); }
  });
}
function dokEditModal(id) {
  const d = dokById(id); if (!d) return;
  openModal({
    title: 'Ubah Dokumen',
    body: '<form id="dkE" novalidate><div class="row g-3"><div class="col-12"><label class="lbl" for="de_n">Nama Dokumen <span class="req" aria-hidden="true">*</span></label><input class="form-control" id="de_n" maxlength="200" value="' + esc(d.nama) + '" autocomplete="off"><div class="fb" id="de_ne" role="alert"></div></div>'
      + '<div class="col-12"><label class="lbl" for="de_j">Jenis Peraturan <span class="req" aria-hidden="true">*</span></label>' + dokJenisSel('de_j', d.jenis, '— Pilih jenis peraturan —') + '<div class="fb" id="de_je" role="alert"></div></div>'
      + '<div class="col-12"><label class="lbl" for="de_s">Status <span class="req" aria-hidden="true">*</span></label><select class="form-select" id="de_s">' + DOK_STATUS.map(s => '<option' + (s === d.status ? ' selected' : '') + '>' + s + '</option>').join('') + '</select></div>'
      + '<div class="col-12"><p class="muted small mb-0"><i class="bi ' + dokIcon(d.fileName) + '" aria-hidden="true"></i> ' + esc(d.fileName) + ' · ' + fmtSize(d.size) + '</p></div></div></form>',
    footer: [{ label: 'Batal', onClick: closeModal }, { label: 'Simpan', cls: 'btn-accent', onClick: () => {
      const nama = $('#de_n').value.trim(), jenis = $('#de_j').value, status = $('#de_s').value;
      $('#de_ne').textContent = nama ? '' : 'Nama dokumen wajib diisi.'; $('#de_je').textContent = jenis ? '' : 'Pilih jenis peraturan.';
      if (!nama || !jenis) return;
      d.nama = nama; d.jenis = jenis; d.status = status; d.diubah = nowStr();            // optimistic: tampil seketika
      closeModal(); markAllDirty(); refreshCurrent(); persist(); toast('Dokumen diperbarui.');
      enqueue('apiDokumenSave', [{ id, nama, jenis, status }], srv => { if (srv) { const i = S.dokumen.findIndex(x => x.id === srv.id); if (i >= 0) S.dokumen[i] = srv; markAllDirty(); refreshCurrent(); persist(); } });
    } }]
  });
}
function dokViewModal(id) {
  const d = dokById(id); if (!d) return;
  openModal({
    title: d.nama, size: 'modal-xl',
    body: '<div class="dok-meta">' + dokJenisChip(d) + badge('dok', d.status) + '<span class="muted small">' + esc(d.fileName) + ' · ' + fmtSize(d.size) + ' · diunggah oleh ' + esc(d.pengunggah) + ', ' + fmtDT(d.dibuat) + '</span></div>'
      + '<iframe class="dok-frame" src="' + esc(dokPrev(d)) + '" title="Pratinjau ' + esc(d.nama) + '" loading="lazy"></iframe>'
      + '<div class="ph-act mt-2"><a class="btn btn-outline-navy" href="' + esc(d.url) + '" target="_blank" rel="noopener noreferrer"><i class="bi bi-box-arrow-up-right" aria-hidden="true"></i> Buka di Tab Baru</a><a class="btn btn-outline-navy" href="' + esc(dokDl(d)) + '" target="_blank" rel="noopener noreferrer"><i class="bi bi-download" aria-hidden="true"></i> Unduh</a></div>'
      + '<p class="note"><i class="bi bi-info-circle" aria-hidden="true"></i> Jika pratinjau tidak tampil, gunakan “Buka di Tab Baru”.</p>',
    footer: [{ label: 'Tutup', onClick: closeModal }].concat(can('peraturan', 'u') ? [{ label: '<i class="bi bi-pencil" aria-hidden="true"></i> Ubah Status', cls: 'btn-accent', onClick: () => dokEditModal(id) }] : [])
  });
}

// ═══════════════════════════════════════════════════════════
// FAQ — pencarian pintar (rekomendasi saat mengetik), kategori & sub-kategori,
// akordeon expand/collapse. Tambah / lihat / ubah / hapus untuk semua peran.
// ═══════════════════════════════════════════════════════════
const fqst = () => (S.ui.faq = S.ui.faq || { q: '', kat: '', sub: '', open: {}, focus: '' });
const fqNorm = s => String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const fqToks = q => fqNorm(q).split(/\s+/).filter(Boolean);
const fqCmp = (a, b) => String(a).localeCompare(String(b), 'id');
function fqScore(f, toks) {
  const q = fqNorm(f.pertanyaan), c = fqNorm(f.kategori + ' ' + f.sub), a = fqNorm(f.jawaban);
  let sc = 0, inQ = true;
  for (const t of toks) {
    let s;
    if (q.indexOf(t) === 0) s = 100; else if (q.indexOf(' ' + t) >= 0) s = 80; else if (q.indexOf(t) >= 0) s = 60;
    else if (c.indexOf(t) >= 0) { s = 40; inQ = false; } else if (a.indexOf(t) >= 0) { s = 20; inQ = false; } else return null;
    sc += s;
  }
  return { sc, inQ };
}
function fqHi(text, q) {
  const toks = String(q || '').trim().split(/\s+/).filter(Boolean);
  if (!toks.length) return esc(text);
  const re = new RegExp('(' + toks.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'ig');
  return String(text).split(re).map((p, i) => i % 2 ? '<mark>' + esc(p) + '</mark>' : esc(p)).join('');
}
// Kategori/sub-kategori dikelompokkan TANPA membedakan huruf besar/kecil & spasi ganda ("Akun" = "akun").
// Label yang ditampilkan = penulisan paling awal dibuat.
const fqKey = s => fqNorm(s).trim().replace(/\s+/g, ' ');
function fqIndex() {
  const cats = new Map(), subs = new Map();
  S.faq.slice().sort((a, b) => String(a.dibuat).localeCompare(String(b.dibuat))).forEach(f => {
    const ck = fqKey(f.kategori); if (!cats.has(ck)) cats.set(ck, f.kategori);
    if (f.sub) { if (!subs.has(ck)) subs.set(ck, new Map()); const sk = fqKey(f.sub); if (!subs.get(ck).has(sk)) subs.get(ck).set(sk, f.sub); }
  });
  return { cats, subs };
}
let FQI = { cats: new Map(), subs: new Map() };
const fqCats = () => Array.from(fqIndex().cats.values()).sort(fqCmp);
const fqCrumb = f => { const ck = fqKey(f.kategori), c = FQI.cats.get(ck) || f.kategori, sm = FQI.subs.get(ck), s = f.sub ? ((sm && sm.get(fqKey(f.sub))) || f.sub) : ''; return c + (s ? ' › ' + s : ''); };
function fqFiltered() {
  const st = fqst(), toks = fqToks(st.q), out = [];
  S.faq.forEach(f => {
    if (st.kat && fqKey(f.kategori) !== st.kat) return; if (st.sub && fqKey(f.sub) !== st.sub) return;
    if (toks.length) { const r = fqScore(f, toks); if (r) out.push({ f, sc: r.sc }); } else out.push({ f, sc: 0 });
  });
  return out;
}
function fqItem(f, q, crumb) {
  const st = fqst(), open = !!st.open[f.id], id = 'fq_' + f.id;
  return '<article class="faq-i' + (open ? ' open' : '') + '" id="' + id + '" data-id="' + f.id + '"><h3 class="faq-h"><button type="button" class="faq-q" id="' + id + '_b" aria-expanded="' + open + '" aria-controls="' + id + '_a">'
    + '<span class="faq-qt"><span>' + fqHi(f.pertanyaan, q) + '</span>' + (crumb ? '<small class="muted">' + esc(fqCrumb(f)) + '</small>' : '') + '</span><i class="bi bi-chevron-down faq-ch" aria-hidden="true"></i></button></h3>'
    + '<div class="faq-a" id="' + id + '_a" role="region" aria-labelledby="' + id + '_b"><div class="faq-ai"><div class="faq-ans">' + fqHi(f.jawaban, q) + '</div>'
    + '<div class="faq-m"><span>Ditambahkan oleh ' + esc(f.pembuat || '—') + ' · ' + fmtD(f.dibuat.slice(0, 10)) + (f.diubah && f.diubah !== f.dibuat ? ' · diubah ' + fmtD(f.diubah.slice(0, 10)) : '') + '</span>'
    + '<span class="acts"><button type="button" class="btn btn-sm btn-outline-navy" data-a="edit" data-id="' + f.id + '"><i class="bi bi-pencil" aria-hidden="true"></i> Ubah</button> <button type="button" class="btn btn-sm btn-outline-navy" data-a="del" data-id="' + f.id + '"><i class="bi bi-trash3" aria-hidden="true"></i> Hapus</button></span></div></div></div></article>';
}
function fqRender(el) {
  const st = fqst(), items = fqFiltered(), box = $('#fqList', el), q = st.q.trim();
  // chip kategori & sub-kategori
  FQI = fqIndex();
  const catKeys = Array.from(FQI.cats.keys()).sort((x, y) => fqCmp(FQI.cats.get(x), FQI.cats.get(y)));
  if (st.kat && !FQI.cats.has(st.kat)) { st.kat = ''; st.sub = ''; }
  const cnt = ck => S.faq.filter(f => fqKey(f.kategori) === ck).length;
  $('#fqCats', el).innerHTML = S.faq.length ? '<button type="button" class="fchip' + (!st.kat ? ' on' : '') + '" data-k="">Semua <b>' + S.faq.length + '</b></button>' + catKeys.map(ck => '<button type="button" class="fchip' + (st.kat === ck ? ' on' : '') + '" data-k="' + esc(ck) + '">' + esc(FQI.cats.get(ck)) + ' <b>' + cnt(ck) + '</b></button>').join('') : '';
  const sm = st.kat ? FQI.subs.get(st.kat) : null, subKeys = sm ? Array.from(sm.keys()).sort((x, y) => fqCmp(sm.get(x), sm.get(y))) : [];
  if (st.sub && !(sm && sm.has(st.sub))) st.sub = '';
  $('#fqSubs', el).innerHTML = subKeys.length ? '<button type="button" class="fchip sm' + (!st.sub ? ' on' : '') + '" data-s="">Semua sub-kategori</button>' + subKeys.map(sk => '<button type="button" class="fchip sm' + (st.sub === sk ? ' on' : '') + '" data-s="' + esc(sk) + '">' + esc(sm.get(sk)) + ' <b>' + S.faq.filter(f => fqKey(f.kategori) === st.kat && fqKey(f.sub) === sk).length + '</b></button>').join('') : '';
  $('#fqSubs', el).hidden = !subKeys.length;
  $('#fqCnt', el).textContent = S.faq.length ? items.length + ' pertanyaan' + (items.length !== S.faq.length ? ' (dari ' + S.faq.length + ')' : '') : '';
  $('#fqTools', el).hidden = !items.length;
  $('#fqClr', el).hidden = !st.q;
  if (!S.faq.length) { box.innerHTML = '<div class="card-s">' + emptyHTML('Belum ada FAQ', 'Tambahkan pertanyaan dan jawaban pertama.', '<button type="button" class="btn btn-accent mt-2" data-a="add"><i class="bi bi-plus-lg" aria-hidden="true"></i> Tambah FAQ</button>') + '</div>'; return; }
  if (!items.length) { box.innerHTML = '<div class="card-s">' + emptyHTML('Tidak ada pertanyaan yang cocok', q ? 'Tidak ada hasil untuk “' + q + '”. Coba kata kunci lain.' : 'Belum ada pertanyaan pada kategori ini.', '<button type="button" class="btn btn-ghost mt-2" data-a="reset">Tampilkan semua</button>') + '</div>'; return; }
  let h = '';
  if (q) {
    h = items.sort((a, b) => b.sc - a.sc || fqCmp(a.f.pertanyaan, b.f.pertanyaan)).map(x => fqItem(x.f, q, true)).join('');
  } else {
    const g = {};
    items.forEach(x => {
      const ck = fqKey(x.f.kategori), sk = fqKey(x.f.sub);
      const G = g[ck] = g[ck] || { label: FQI.cats.get(ck) || x.f.kategori, subs: {} };
      const Sg = G.subs[sk] = G.subs[sk] || { label: sk ? ((FQI.subs.get(ck) && FQI.subs.get(ck).get(sk)) || x.f.sub) : '', items: [] };
      Sg.items.push(x.f);
    });
    Object.keys(g).sort((a, b) => fqCmp(g[a].label, g[b].label)).forEach(ck => {
      const G = g[ck], n = Object.keys(G.subs).reduce((s2, sk) => s2 + G.subs[sk].items.length, 0);
      h += '<section class="faq-grp" aria-label="' + esc(G.label) + '"><h2 class="faq-gh"><i class="bi bi-folder2-open" aria-hidden="true"></i>' + esc(G.label) + ' <span class="muted small">(' + n + ')</span></h2>';
      Object.keys(G.subs).sort((a, b) => (a === '') - (b === '') || fqCmp(G.subs[a].label, G.subs[b].label)).forEach(sk => {
        if (sk) h += '<h3 class="faq-sh">' + esc(G.subs[sk].label) + '</h3>';
        G.subs[sk].items.sort((a, b) => String(a.dibuat).localeCompare(String(b.dibuat))).forEach(f => { h += fqItem(f, '', false); });
      });
      h += '</section>';
    });
  }
  box.innerHTML = h;
  if (st.focus) {
    const n = $('#fq_' + st.focus, el);
    if (n) { n.scrollIntoView({ block: 'center', behavior: reduceMotion() ? 'auto' : 'smooth' }); n.classList.add('flash'); setTimeout(() => n.classList.remove('flash'), 1800); }
    st.focus = '';
  }
}
// ── Pencarian pintar: rekomendasi pertanyaan saat mengetik ──
const FQS = { items: [], act: -1 };
function fqSugClose(el) { const u = $('#fqSug', el); if (u) u.hidden = true; const i = $('#fqQ', el); if (i) { i.setAttribute('aria-expanded', 'false'); i.removeAttribute('aria-activedescendant'); } FQS.act = -1; }
function fqSugOpen(el) {
  const q = fqst().q.trim(), ul = $('#fqSug', el), inp = $('#fqQ', el);
  if (q.length < 2) { fqSugClose(el); return; }
  FQI = fqIndex();
  const toks = fqToks(q), res = [];
  S.faq.forEach(f => { const r = fqScore(f, toks); if (r) res.push({ f, sc: r.sc, inQ: r.inQ }); });
  res.sort((a, b) => b.sc - a.sc || a.f.pertanyaan.length - b.f.pertanyaan.length);
  FQS.items = res.slice(0, 6); FQS.act = -1;
  ul.innerHTML = FQS.items.length
    ? FQS.items.map((r, i) => '<li class="fq-s" role="option" id="fqs' + i + '" data-i="' + i + '" aria-selected="false"><span>' + fqHi(r.f.pertanyaan, q) + '</span><small class="muted">' + esc(fqCrumb(r.f)) + (r.inQ ? '' : ' · cocok pada jawaban') + '</small></li>').join('') + '<li class="fq-s-foot" role="presentation">' + res.length + ' hasil · tekan Enter untuk menampilkan semua</li>'
    : '<li class="fq-s-none" role="presentation">Tidak ada rekomendasi. Coba kata kunci lain.</li>';
  ul.hidden = false; inp.setAttribute('aria-expanded', 'true');
}
function fqSugAct(el, i) {
  $$('.fq-s', el).forEach((n, k) => { n.classList.toggle('act', k === i); n.setAttribute('aria-selected', k === i); });
  FQS.act = i; const inp = $('#fqQ', el);
  if (i >= 0) { inp.setAttribute('aria-activedescendant', 'fqs' + i); const n = $('#fqs' + i, el); if (n) n.scrollIntoView({ block: 'nearest' }); } else inp.removeAttribute('aria-activedescendant');
}
function fqGo(el, id) {            // buka & sorot pertanyaan pilihan
  const st = fqst(); st.kat = ''; st.sub = ''; st.open[id] = true; st.focus = id;
  fqSugClose(el); fqRender(el);
}
function fqModal(id) {
  const f = id ? S.faq.find(x => x.id === id) : null;
  openModal({
    title: f ? 'Ubah FAQ' : 'Tambah FAQ', size: 'modal-lg',
    body: '<form id="fqF" novalidate><div class="row g-3">'
      + '<div class="col-md-6"><label class="lbl" for="fq_k">Kategori <span class="req" aria-hidden="true">*</span></label><input class="form-control" id="fq_k" list="dlFqK" maxlength="80" autocomplete="off" placeholder="Pilih atau ketik kategori baru" value="' + esc(f ? f.kategori : '') + '"><datalist id="dlFqK">' + fqCats().map(c => '<option value="' + esc(c) + '">').join('') + '</datalist><div class="fb" id="fq_ke" role="alert"></div></div>'
      + '<div class="col-md-6"><label class="lbl" for="fq_s">Sub-kategori</label><input class="form-control" id="fq_s" list="dlFqS" maxlength="80" autocomplete="off" placeholder="Opsional" value="' + esc(f ? f.sub : '') + '"><datalist id="dlFqS"></datalist></div>'
      + '<div class="col-12"><label class="lbl" for="fq_q">Pertanyaan <span class="req" aria-hidden="true">*</span></label><input class="form-control" id="fq_q" maxlength="300" autocomplete="off" value="' + esc(f ? f.pertanyaan : '') + '"><div class="fb" id="fq_qe" role="alert"></div></div>'
      + '<div class="col-12"><label class="lbl" for="fq_a">Jawaban <span class="req" aria-hidden="true">*</span></label><textarea class="form-control" id="fq_a" rows="7" maxlength="5000">' + esc(f ? f.jawaban : '') + '</textarea><div class="fb" id="fq_ae" role="alert"></div></div></div></form>',
    footer: [{ label: 'Batal', onClick: closeModal }, { label: '<i class="bi bi-check2" aria-hidden="true"></i> Simpan', cls: 'btn-accent', onClick: () => {
      let kat = $('#fq_k').value.trim(), sub = $('#fq_s').value.trim(); const q = $('#fq_q').value.trim(), a = $('#fq_a').value.trim();
      $('#fq_ke').textContent = kat ? '' : 'Kategori wajib diisi.'; $('#fq_qe').textContent = q ? '' : 'Pertanyaan wajib diisi.'; $('#fq_ae').textContent = a ? '' : 'Jawaban wajib diisi.';
      if (!kat || !q || !a) return;
      const ek = S.faq.find(x => fqKey(x.kategori) === fqKey(kat)); if (ek) kat = (fqIndex().cats.get(fqKey(kat)) || ek.kategori);       // samakan huruf besar/kecil dengan kategori yang sudah ada
      const es = sub && S.faq.find(x => fqKey(x.kategori) === fqKey(kat) && fqKey(x.sub) === fqKey(sub)); if (es) { const sm2 = fqIndex().subs.get(fqKey(kat)); sub = (sm2 && sm2.get(fqKey(sub))) || es.sub; }
      const st = fqst(), now = nowStr(); let rec;
      if (f) { Object.assign(f, { kategori: kat, sub, pertanyaan: q, jawaban: a, diubah: now }); rec = f; st.open[f.id] = true; st.focus = f.id; }
      else { rec = { id: uid(), kategori: kat, sub, pertanyaan: q, jawaban: a, pembuatId: S.user.id, pembuat: S.user.nama, dibuat: now, diubah: now }; S.faq.unshift(rec); st.q = ''; st.kat = ''; st.sub = ''; st.open[rec.id] = true; st.focus = rec.id; }
      closeModal(); markAllDirty(); refreshCurrent(); persist(); toast(f ? 'FAQ diperbarui.' : 'FAQ ditambahkan.');
      enqueue('apiFaqSave', [{ id: rec.id, kategori: kat, sub, pertanyaan: q, jawaban: a }], srv => { if (srv) { const i = S.faq.findIndex(x => x.id === srv.id); if (i >= 0) S.faq[i] = srv; persist(); } });
    } }]
  });
  const kEl = $('#fq_k'), sync = () => { const k = fqKey(kEl.value); const sm3 = fqIndex().subs.get(k); $('#dlFqS').innerHTML = (sm3 ? Array.from(sm3.values()) : []).sort(fqCmp).map(s => '<option value="' + esc(s) + '">').join(''); };
  kEl.addEventListener('input', sync); sync();
}
function fqDelete(id) {
  const f = S.faq.find(x => x.id === id); if (!f) return;
  confirmBox({
    title: 'Hapus FAQ ini?', msg: '“' + f.pertanyaan.slice(0, 120) + '” akan dihapus dan tidak dapat dikembalikan.', okText: 'Hapus', danger: true,
    onOk() { S.faq = S.faq.filter(x => x.id !== id); delete fqst().open[id]; markAllDirty(); refreshCurrent(); persist(); toast('FAQ dihapus.'); enqueue('apiFaqDelete', [id]); }
  });
}
VIEWS.faq = {
  title: () => 'FAQ',
  mount(el) {
    const st = fqst();
    el.innerHTML = '<div class="ph"><div><h1 class="h1">FAQ</h1><p class="sub">Pertanyaan yang sering diajukan beserta jawabannya</p></div><div class="ph-act"><button type="button" class="btn btn-accent" data-a="add"><i class="bi bi-plus-lg" aria-hidden="true"></i><span>Tambah FAQ</span></button></div></div>'
      + '<div class="card-s faq-bar"><label class="lbl" for="fqQ">Cari pertanyaan</label><div class="faq-search"><div class="inp-ic"><i class="bi bi-search" aria-hidden="true"></i><input id="fqQ" type="text" class="form-control" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="fqSug" placeholder="Ketik beberapa huruf, mis. “password”" autocomplete="off" spellcheck="false" value="' + esc(st.q) + '">'
      + '<button type="button" id="fqClr" class="inp-end" aria-label="Hapus pencarian" hidden><i class="bi bi-x-lg" aria-hidden="true"></i></button></div><ul id="fqSug" class="fq-sug" role="listbox" aria-label="Rekomendasi pertanyaan" hidden></ul></div></div>'
      + '<div class="fq-chips" id="fqCats" role="group" aria-label="Kategori"></div><div class="fq-chips fq-subs" id="fqSubs" role="group" aria-label="Sub-kategori" hidden></div>'
      + '<div class="faq-tools" id="fqTools"><span class="muted" id="fqCnt" role="status"></span><span><button type="button" class="btn btn-sm btn-ghost" data-a="openAll"><i class="bi bi-arrows-expand" aria-hidden="true"></i> Buka semua</button><button type="button" class="btn btn-sm btn-ghost" data-a="closeAll"><i class="bi bi-arrows-collapse" aria-hidden="true"></i> Tutup semua</button></span></div><div id="fqList"></div>';
    const list = debounce(() => fqRender(el), 120), inp = $('#fqQ', el);
    inp.addEventListener('input', () => { st.q = inp.value; $('#fqClr', el).hidden = !st.q; fqSugOpen(el); list(); });
    inp.addEventListener('focus', () => { if (st.q.trim().length >= 2) fqSugOpen(el); });
    inp.addEventListener('keydown', e => {
      const n = FQS.items.length, open = !$('#fqSug', el).hidden;
      if (e.key === 'ArrowDown' && open && n) { e.preventDefault(); fqSugAct(el, (FQS.act + 1) % n); }
      else if (e.key === 'ArrowUp' && open && n) { e.preventDefault(); fqSugAct(el, FQS.act <= 0 ? n - 1 : FQS.act - 1); }
      else if (e.key === 'Enter') { e.preventDefault(); if (open && FQS.act >= 0) fqGo(el, FQS.items[FQS.act].f.id); else { fqSugClose(el); fqRender(el); } }
      else if (e.key === 'Escape') { if (open) { e.preventDefault(); fqSugClose(el); } }
      else if (e.key === 'Tab') fqSugClose(el);
    });
    const outside = e => { if (!el.isConnected) { document.removeEventListener('click', outside); return; } if (!e.target.closest('.faq-search')) fqSugClose(el); };
    document.addEventListener('click', outside);
    el.addEventListener('mousedown', e => { if (e.target.closest('.fq-s')) e.preventDefault(); });   // jangan hilangkan fokus input saat memilih saran
    el.addEventListener('mousemove', e => { const s = e.target.closest('.fq-s'); if (s && +s.dataset.i !== FQS.act) fqSugAct(el, +s.dataset.i); });
    el.addEventListener('click', e => {
      const sg = e.target.closest('.fq-s'); if (sg) { fqGo(el, FQS.items[+sg.dataset.i].f.id); return; }
      if (e.target.closest('#fqClr')) { st.q = ''; inp.value = ''; fqSugClose(el); fqRender(el); inp.focus(); return; }
      const ck = e.target.closest('[data-k]'); if (ck) { st.kat = ck.dataset.k; st.sub = ''; fqRender(el); return; }
      const cs = e.target.closest('[data-s]'); if (cs) { st.sub = cs.dataset.s; fqRender(el); return; }
      const q = e.target.closest('.faq-q');
      if (q) { const it = q.closest('.faq-i'), o = it.classList.toggle('open'); q.setAttribute('aria-expanded', o); st.open[it.dataset.id] = o; return; }
      const a = e.target.closest('[data-a]'); if (!a) return;
      if (a.dataset.a === 'add') fqModal(); else if (a.dataset.a === 'edit') fqModal(a.dataset.id); else if (a.dataset.a === 'del') fqDelete(a.dataset.id);
      else if (a.dataset.a === 'reset') { st.q = ''; st.kat = ''; st.sub = ''; inp.value = ''; fqRender(el); }
      else if (a.dataset.a === 'openAll' || a.dataset.a === 'closeAll') { const o = a.dataset.a === 'openAll'; $$('.faq-i', el).forEach(it => { it.classList.toggle('open', o); $('.faq-q', it).setAttribute('aria-expanded', o); st.open[it.dataset.id] = o; }); }
    });
    fqRender(el);
  },
  update(el) { const inp = $('#fqQ', el), st = fqst(); if (inp && inp.value !== st.q) inp.value = st.q; fqRender(el); }
};

// ═══════════════════════════════════════════════════════════
// INFORMASI TAMBAHAN — pencarian pintar (rekomendasi saat mengetik), kategori & sub-kategori,
// akordeon expand/collapse. Tambah / lihat / ubah / hapus untuk semua peran.
// ═══════════════════════════════════════════════════════════
const ixst = () => (S.ui.info = S.ui.info || { q: '', kat: '', sub: '', open: {}, focus: '' });
const ixNorm = s => String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const ixToks = q => ixNorm(q).split(/\s+/).filter(Boolean);
const ixCmp = (a, b) => String(a).localeCompare(String(b), 'id');
function ixScore(f, toks) {
  const q = ixNorm(f.judul), c = ixNorm(f.kategori + ' ' + f.sub), a = ixNorm(f.isi);
  let sc = 0, inQ = true;
  for (const t of toks) {
    let s;
    if (q.indexOf(t) === 0) s = 100; else if (q.indexOf(' ' + t) >= 0) s = 80; else if (q.indexOf(t) >= 0) s = 60;
    else if (c.indexOf(t) >= 0) { s = 40; inQ = false; } else if (a.indexOf(t) >= 0) { s = 20; inQ = false; } else return null;
    sc += s;
  }
  return { sc, inQ };
}
function ixHi(text, q) {
  const toks = String(q || '').trim().split(/\s+/).filter(Boolean);
  if (!toks.length) return esc(text);
  const re = new RegExp('(' + toks.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'ig');
  return String(text).split(re).map((p, i) => i % 2 ? '<mark>' + esc(p) + '</mark>' : esc(p)).join('');
}
// Kategori/sub-kategori dikelompokkan TANPA membedakan huruf besar/kecil & spasi ganda ("Akun" = "akun").
// Label yang ditampilkan = penulisan paling awal dibuat.
const ixKey = s => ixNorm(s).trim().replace(/\s+/g, ' ');
function ixIndex() {
  const cats = new Map(), subs = new Map();
  S.info.slice().sort((a, b) => String(a.dibuat).localeCompare(String(b.dibuat))).forEach(f => {
    const ck = ixKey(f.kategori); if (!cats.has(ck)) cats.set(ck, f.kategori);
    if (f.sub) { if (!subs.has(ck)) subs.set(ck, new Map()); const sk = ixKey(f.sub); if (!subs.get(ck).has(sk)) subs.get(ck).set(sk, f.sub); }
  });
  return { cats, subs };
}
let IXI = { cats: new Map(), subs: new Map() };
const ixCats = () => Array.from(ixIndex().cats.values()).sort(ixCmp);
const ixCrumb = f => { const ck = ixKey(f.kategori), c = IXI.cats.get(ck) || f.kategori, sm = IXI.subs.get(ck), s = f.sub ? ((sm && sm.get(ixKey(f.sub))) || f.sub) : ''; return c + (s ? ' › ' + s : ''); };
function ixFiltered() {
  const st = ixst(), toks = ixToks(st.q), out = [];
  S.info.forEach(f => {
    if (st.kat && ixKey(f.kategori) !== st.kat) return; if (st.sub && ixKey(f.sub) !== st.sub) return;
    if (toks.length) { const r = ixScore(f, toks); if (r) out.push({ f, sc: r.sc }); } else out.push({ f, sc: 0 });
  });
  return out;
}
// Isi dengan tautan: alamat biasa (https://… / www.…) dan format [teks tautan](https://…) menjadi tautan yang dapat diklik.
// Seluruh teks tetap di-escape; hanya http/https yang dijadikan tautan (javascript:, data:, dll. tetap berupa teks biasa).
function ixLink(url, label, q) {
  let u = String(url).trim();
  if (/^www\./i.test(u)) u = 'https://' + u;
  let ok = false;
  try { const p = new URL(u); ok = (p.protocol === 'https:' || p.protocol === 'http:') && u.length <= 2000; } catch (e) { }
  if (!ok) return null;
  return '<a href="' + esc(u) + '" target="_blank" rel="noopener noreferrer">' + ixHi(label, q) + '<i class="bi bi-box-arrow-up-right" style="font-size:.75em;margin-left:4px" aria-hidden="true"></i><span class="sr"> (membuka tab baru)</span></a>';
}
function ixRich(text, q) {
  text = text == null ? '' : String(text);
  const re = /\[([^\]\n]{1,200})\]\((https?:\/\/[^\s)]{1,2000})\)|((?:https?:\/\/|www\.)[^\s<>"'\]]+)/gi;
  let out = '', last = 0, m;
  while ((m = re.exec(text))) {
    out += ixHi(text.slice(last, m.index), q);
    const raw = m[0];
    let html = null;
    if (m[1] !== undefined) html = ixLink(m[2], m[1], q);
    else {
      let url = m[3], tail = '';
      while (url.length > 8 && (/[.,;:!?]$/.test(url) || (url.slice(-1) === ')' && url.split(')').length > url.split('(').length))) { tail = url.slice(-1) + tail; url = url.slice(0, -1); }   // tanda baca di akhir bukan bagian URL
      html = url.length > 8 ? ixLink(url, url, q) : null;
      if (html) html += ixHi(tail, q);
    }
    out += html || ixHi(raw, q);
    last = m.index + raw.length;
  }
  return out + ixHi(text.slice(last), q);
}
function ixItem(f, q, crumb) {
  const st = ixst(), open = !!st.open[f.id], id = 'ix_' + f.id;
  return '<article class="faq-i' + (open ? ' open' : '') + '" id="' + id + '" data-id="' + f.id + '"><h3 class="faq-h"><button type="button" class="faq-q" id="' + id + '_b" aria-expanded="' + open + '" aria-controls="' + id + '_a">'
    + '<span class="faq-qt"><span>' + ixHi(f.judul, q) + '</span>' + (crumb ? '<small class="muted">' + esc(ixCrumb(f)) + '</small>' : '') + '</span><i class="bi bi-chevron-down faq-ch" aria-hidden="true"></i></button></h3>'
    + '<div class="faq-a" id="' + id + '_a" role="region" aria-labelledby="' + id + '_b"><div class="faq-ai"><div class="faq-ans">' + ixRich(f.isi, q) + '</div>'
    + '<div class="faq-m"><span>Ditambahkan oleh ' + esc(f.pembuat || '—') + ' · ' + fmtD(f.dibuat.slice(0, 10)) + (f.diubah && f.diubah !== f.dibuat ? ' · diubah ' + fmtD(f.diubah.slice(0, 10)) : '') + '</span>'
    + '<span class="acts"><button type="button" class="btn btn-sm btn-outline-navy" data-a="edit" data-id="' + f.id + '"><i class="bi bi-pencil" aria-hidden="true"></i> Ubah</button> <button type="button" class="btn btn-sm btn-outline-navy" data-a="del" data-id="' + f.id + '"><i class="bi bi-trash3" aria-hidden="true"></i> Hapus</button></span></div></div></div></article>';
}
function ixRender(el) {
  const st = ixst(), items = ixFiltered(), box = $('#ixList', el), q = st.q.trim();
  // chip kategori & sub-kategori
  IXI = ixIndex();
  const catKeys = Array.from(IXI.cats.keys()).sort((x, y) => ixCmp(IXI.cats.get(x), IXI.cats.get(y)));
  if (st.kat && !IXI.cats.has(st.kat)) { st.kat = ''; st.sub = ''; }
  const cnt = ck => S.info.filter(f => ixKey(f.kategori) === ck).length;
  $('#ixCats', el).innerHTML = S.info.length ? '<button type="button" class="fchip' + (!st.kat ? ' on' : '') + '" data-k="">Semua <b>' + S.info.length + '</b></button>' + catKeys.map(ck => '<button type="button" class="fchip' + (st.kat === ck ? ' on' : '') + '" data-k="' + esc(ck) + '">' + esc(IXI.cats.get(ck)) + ' <b>' + cnt(ck) + '</b></button>').join('') : '';
  const sm = st.kat ? IXI.subs.get(st.kat) : null, subKeys = sm ? Array.from(sm.keys()).sort((x, y) => ixCmp(sm.get(x), sm.get(y))) : [];
  if (st.sub && !(sm && sm.has(st.sub))) st.sub = '';
  $('#ixSubs', el).innerHTML = subKeys.length ? '<button type="button" class="fchip sm' + (!st.sub ? ' on' : '') + '" data-s="">Semua sub-kategori</button>' + subKeys.map(sk => '<button type="button" class="fchip sm' + (st.sub === sk ? ' on' : '') + '" data-s="' + esc(sk) + '">' + esc(sm.get(sk)) + ' <b>' + S.info.filter(f => ixKey(f.kategori) === st.kat && ixKey(f.sub) === sk).length + '</b></button>').join('') : '';
  $('#ixSubs', el).hidden = !subKeys.length;
  $('#ixCnt', el).textContent = S.info.length ? items.length + ' informasi' + (items.length !== S.info.length ? ' (dari ' + S.info.length + ')' : '') : '';
  $('#ixTools', el).hidden = !items.length;
  $('#ixClr', el).hidden = !st.q;
  if (!S.info.length) { box.innerHTML = '<div class="card-s">' + emptyHTML('Belum ada informasi tambahan', 'Tambahkan informasi pertama.', '<button type="button" class="btn btn-accent mt-2" data-a="add"><i class="bi bi-plus-lg" aria-hidden="true"></i> Tambah Informasi</button>') + '</div>'; return; }
  if (!items.length) { box.innerHTML = '<div class="card-s">' + emptyHTML('Tidak ada informasi yang cocok', q ? 'Tidak ada hasil untuk “' + q + '”. Coba kata kunci lain.' : 'Belum ada informasi pada kategori ini.', '<button type="button" class="btn btn-ghost mt-2" data-a="reset">Tampilkan semua</button>') + '</div>'; return; }
  let h = '';
  if (q) {
    h = items.sort((a, b) => b.sc - a.sc || ixCmp(a.f.judul, b.f.judul)).map(x => ixItem(x.f, q, true)).join('');
  } else {
    const g = {};
    items.forEach(x => {
      const ck = ixKey(x.f.kategori), sk = ixKey(x.f.sub);
      const G = g[ck] = g[ck] || { label: IXI.cats.get(ck) || x.f.kategori, subs: {} };
      const Sg = G.subs[sk] = G.subs[sk] || { label: sk ? ((IXI.subs.get(ck) && IXI.subs.get(ck).get(sk)) || x.f.sub) : '', items: [] };
      Sg.items.push(x.f);
    });
    Object.keys(g).sort((a, b) => ixCmp(g[a].label, g[b].label)).forEach(ck => {
      const G = g[ck], n = Object.keys(G.subs).reduce((s2, sk) => s2 + G.subs[sk].items.length, 0);
      h += '<section class="faq-grp" aria-label="' + esc(G.label) + '"><h2 class="faq-gh"><i class="bi bi-folder2-open" aria-hidden="true"></i>' + esc(G.label) + ' <span class="muted small">(' + n + ')</span></h2>';
      Object.keys(G.subs).sort((a, b) => (a === '') - (b === '') || ixCmp(G.subs[a].label, G.subs[b].label)).forEach(sk => {
        if (sk) h += '<h3 class="faq-sh">' + esc(G.subs[sk].label) + '</h3>';
        G.subs[sk].items.sort((a, b) => String(a.dibuat).localeCompare(String(b.dibuat))).forEach(f => { h += ixItem(f, '', false); });
      });
      h += '</section>';
    });
  }
  box.innerHTML = h;
  if (st.focus) {
    const n = $('#ix_' + st.focus, el);
    if (n) { n.scrollIntoView({ block: 'center', behavior: reduceMotion() ? 'auto' : 'smooth' }); n.classList.add('flash'); setTimeout(() => n.classList.remove('flash'), 1800); }
    st.focus = '';
  }
}
// ── Pencarian pintar: rekomendasi judul saat mengetik ──
const IXS = { items: [], act: -1 };
function ixSugClose(el) { const u = $('#ixSug', el); if (u) u.hidden = true; const i = $('#ixQ', el); if (i) { i.setAttribute('aria-expanded', 'false'); i.removeAttribute('aria-activedescendant'); } IXS.act = -1; }
function ixSugOpen(el) {
  const q = ixst().q.trim(), ul = $('#ixSug', el), inp = $('#ixQ', el);
  if (q.length < 2) { ixSugClose(el); return; }
  IXI = ixIndex();
  const toks = ixToks(q), res = [];
  S.info.forEach(f => { const r = ixScore(f, toks); if (r) res.push({ f, sc: r.sc, inQ: r.inQ }); });
  res.sort((a, b) => b.sc - a.sc || a.f.judul.length - b.f.judul.length);
  IXS.items = res.slice(0, 6); IXS.act = -1;
  ul.innerHTML = IXS.items.length
    ? IXS.items.map((r, i) => '<li class="fq-s" role="option" id="ixs' + i + '" data-i="' + i + '" aria-selected="false"><span>' + ixHi(r.f.judul, q) + '</span><small class="muted">' + esc(ixCrumb(r.f)) + (r.inQ ? '' : ' · cocok pada isi') + '</small></li>').join('') + '<li class="fq-s-foot" role="presentation">' + res.length + ' hasil · tekan Enter untuk menampilkan semua</li>'
    : '<li class="fq-s-none" role="presentation">Tidak ada rekomendasi. Coba kata kunci lain.</li>';
  ul.hidden = false; inp.setAttribute('aria-expanded', 'true');
}
function ixSugAct(el, i) {
  $$('.fq-s', el).forEach((n, k) => { n.classList.toggle('act', k === i); n.setAttribute('aria-selected', k === i); });
  IXS.act = i; const inp = $('#ixQ', el);
  if (i >= 0) { inp.setAttribute('aria-activedescendant', 'ixs' + i); const n = $('#ixs' + i, el); if (n) n.scrollIntoView({ block: 'nearest' }); } else inp.removeAttribute('aria-activedescendant');
}
function ixGo(el, id) {            // buka & sorot judul pilihan
  const st = ixst(); st.kat = ''; st.sub = ''; st.open[id] = true; st.focus = id;
  ixSugClose(el); ixRender(el);
}
function ixModal(id) {
  const f = id ? S.info.find(x => x.id === id) : null;
  openModal({
    title: f ? 'Ubah Informasi' : 'Tambah Informasi', size: 'modal-lg',
    body: '<form id="ixF" novalidate><div class="row g-3">'
      + '<div class="col-md-6"><label class="lbl" for="ix_k">Kategori <span class="req" aria-hidden="true">*</span></label><input class="form-control" id="ix_k" list="dlIxK" maxlength="80" autocomplete="off" placeholder="Pilih atau ketik kategori baru" value="' + esc(f ? f.kategori : '') + '"><datalist id="dlIxK">' + ixCats().map(c => '<option value="' + esc(c) + '">').join('') + '</datalist><div class="fb" id="ix_ke" role="alert"></div></div>'
      + '<div class="col-md-6"><label class="lbl" for="ix_s">Sub-kategori</label><input class="form-control" id="ix_s" list="dlIxS" maxlength="80" autocomplete="off" placeholder="Opsional" value="' + esc(f ? f.sub : '') + '"><datalist id="dlIxS"></datalist></div>'
      + '<div class="col-12"><label class="lbl" for="ix_q">Judul <span class="req" aria-hidden="true">*</span></label><input class="form-control" id="ix_q" maxlength="300" autocomplete="off" value="' + esc(f ? f.judul : '') + '"><div class="fb" id="ix_qe" role="alert"></div></div>'
      + '<div class="col-12"><label class="lbl" for="ix_a">Isi <span class="req" aria-hidden="true">*</span></label><textarea class="form-control" id="ix_a" rows="7" maxlength="5000">' + esc(f ? f.isi : '') + '</textarea><div class="hint">Tautan: ketik alamat langsung (mis. https://contoh.go.id) atau gunakan format [teks tautan](https://contoh.go.id).</div><div class="fb" id="ix_ae" role="alert"></div></div></div></form>',
    footer: [{ label: 'Batal', onClick: closeModal }, { label: '<i class="bi bi-check2" aria-hidden="true"></i> Simpan', cls: 'btn-accent', onClick: () => {
      let kat = $('#ix_k').value.trim(), sub = $('#ix_s').value.trim(); const q = $('#ix_q').value.trim(), a = $('#ix_a').value.trim();
      $('#ix_ke').textContent = kat ? '' : 'Kategori wajib diisi.'; $('#ix_qe').textContent = q ? '' : 'Judul wajib diisi.'; $('#ix_ae').textContent = a ? '' : 'Isi wajib diisi.';
      if (!kat || !q || !a) return;
      const ek = S.info.find(x => ixKey(x.kategori) === ixKey(kat)); if (ek) kat = (ixIndex().cats.get(ixKey(kat)) || ek.kategori);       // samakan huruf besar/kecil dengan kategori yang sudah ada
      const es = sub && S.info.find(x => ixKey(x.kategori) === ixKey(kat) && ixKey(x.sub) === ixKey(sub)); if (es) { const sm2 = ixIndex().subs.get(ixKey(kat)); sub = (sm2 && sm2.get(ixKey(sub))) || es.sub; }
      const st = ixst(), now = nowStr(); let rec;
      if (f) { Object.assign(f, { kategori: kat, sub, judul: q, isi: a, diubah: now }); rec = f; st.open[f.id] = true; st.focus = f.id; }
      else { rec = { id: uid(), kategori: kat, sub, judul: q, isi: a, pembuatId: S.user.id, pembuat: S.user.nama, dibuat: now, diubah: now }; S.info.unshift(rec); st.q = ''; st.kat = ''; st.sub = ''; st.open[rec.id] = true; st.focus = rec.id; }
      closeModal(); markAllDirty(); refreshCurrent(); persist(); toast(f ? 'Informasi diperbarui.' : 'Informasi ditambahkan.');
      enqueue('apiInfoSave', [{ id: rec.id, kategori: kat, sub, judul: q, isi: a }], srv => { if (srv) { const i = S.info.findIndex(x => x.id === srv.id); if (i >= 0) S.info[i] = srv; persist(); } });
    } }]
  });
  const kEl = $('#ix_k'), sync = () => { const k = ixKey(kEl.value); const sm3 = ixIndex().subs.get(k); $('#dlIxS').innerHTML = (sm3 ? Array.from(sm3.values()) : []).sort(ixCmp).map(s => '<option value="' + esc(s) + '">').join(''); };
  kEl.addEventListener('input', sync); sync();
}
function ixDelete(id) {
  const f = S.info.find(x => x.id === id); if (!f) return;
  confirmBox({
    title: 'Hapus informasi ini?', msg: '“' + f.judul.slice(0, 120) + '” akan dihapus dan tidak dapat dikembalikan.', okText: 'Hapus', danger: true,
    onOk() { S.info = S.info.filter(x => x.id !== id); delete ixst().open[id]; markAllDirty(); refreshCurrent(); persist(); toast('Informasi dihapus.'); enqueue('apiInfoDelete', [id]); }
  });
}
VIEWS.infotambahan = {
  title: () => 'Informasi Tambahan',
  mount(el) {
    const st = ixst();
    el.innerHTML = '<div class="ph"><div><h1 class="h1">Informasi Tambahan</h1><p class="sub">Informasi umum dan tambahan, dikelompokkan berdasarkan topik</p></div><div class="ph-act"><button type="button" class="btn btn-accent" data-a="add"><i class="bi bi-plus-lg" aria-hidden="true"></i><span>Tambah Informasi</span></button></div></div>'
      + '<div class="card-s faq-bar"><label class="lbl" for="ixQ">Cari informasi</label><div class="faq-search"><div class="inp-ic"><i class="bi bi-search" aria-hidden="true"></i><input id="ixQ" type="text" class="form-control" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="ixSug" placeholder="Ketik beberapa huruf, mis. “jadwal”" autocomplete="off" spellcheck="false" value="' + esc(st.q) + '">'
      + '<button type="button" id="ixClr" class="inp-end" aria-label="Hapus pencarian" hidden><i class="bi bi-x-lg" aria-hidden="true"></i></button></div><ul id="ixSug" class="fq-sug" role="listbox" aria-label="Rekomendasi informasi" hidden></ul></div></div>'
      + '<div class="fq-chips" id="ixCats" role="group" aria-label="Kategori"></div><div class="fq-chips fq-subs" id="ixSubs" role="group" aria-label="Sub-kategori" hidden></div>'
      + '<div class="faq-tools" id="ixTools"><span class="muted" id="ixCnt" role="status"></span><span><button type="button" class="btn btn-sm btn-ghost" data-a="openAll"><i class="bi bi-arrows-expand" aria-hidden="true"></i> Buka semua</button><button type="button" class="btn btn-sm btn-ghost" data-a="closeAll"><i class="bi bi-arrows-collapse" aria-hidden="true"></i> Tutup semua</button></span></div><div id="ixList"></div>';
    const list = debounce(() => ixRender(el), 120), inp = $('#ixQ', el);
    inp.addEventListener('input', () => { st.q = inp.value; $('#ixClr', el).hidden = !st.q; ixSugOpen(el); list(); });
    inp.addEventListener('focus', () => { if (st.q.trim().length >= 2) ixSugOpen(el); });
    inp.addEventListener('keydown', e => {
      const n = IXS.items.length, open = !$('#ixSug', el).hidden;
      if (e.key === 'ArrowDown' && open && n) { e.preventDefault(); ixSugAct(el, (IXS.act + 1) % n); }
      else if (e.key === 'ArrowUp' && open && n) { e.preventDefault(); ixSugAct(el, IXS.act <= 0 ? n - 1 : IXS.act - 1); }
      else if (e.key === 'Enter') { e.preventDefault(); if (open && IXS.act >= 0) ixGo(el, IXS.items[IXS.act].f.id); else { ixSugClose(el); ixRender(el); } }
      else if (e.key === 'Escape') { if (open) { e.preventDefault(); ixSugClose(el); } }
      else if (e.key === 'Tab') ixSugClose(el);
    });
    const outside = e => { if (!el.isConnected) { document.removeEventListener('click', outside); return; } if (!e.target.closest('.faq-search')) ixSugClose(el); };
    document.addEventListener('click', outside);
    el.addEventListener('mousedown', e => { if (e.target.closest('.fq-s')) e.preventDefault(); });   // jangan hilangkan fokus input saat memilih saran
    el.addEventListener('mousemove', e => { const s = e.target.closest('.fq-s'); if (s && +s.dataset.i !== IXS.act) ixSugAct(el, +s.dataset.i); });
    el.addEventListener('click', e => {
      const sg = e.target.closest('.fq-s'); if (sg) { ixGo(el, IXS.items[+sg.dataset.i].f.id); return; }
      if (e.target.closest('#ixClr')) { st.q = ''; inp.value = ''; ixSugClose(el); ixRender(el); inp.focus(); return; }
      const ck = e.target.closest('[data-k]'); if (ck) { st.kat = ck.dataset.k; st.sub = ''; ixRender(el); return; }
      const cs = e.target.closest('[data-s]'); if (cs) { st.sub = cs.dataset.s; ixRender(el); return; }
      const q = e.target.closest('.faq-q');
      if (q) { const it = q.closest('.faq-i'), o = it.classList.toggle('open'); q.setAttribute('aria-expanded', o); st.open[it.dataset.id] = o; return; }
      const a = e.target.closest('[data-a]'); if (!a) return;
      if (a.dataset.a === 'add') ixModal(); else if (a.dataset.a === 'edit') ixModal(a.dataset.id); else if (a.dataset.a === 'del') ixDelete(a.dataset.id);
      else if (a.dataset.a === 'reset') { st.q = ''; st.kat = ''; st.sub = ''; inp.value = ''; ixRender(el); }
      else if (a.dataset.a === 'openAll' || a.dataset.a === 'closeAll') { const o = a.dataset.a === 'openAll'; $$('.faq-i', el).forEach(it => { it.classList.toggle('open', o); $('.faq-q', it).setAttribute('aria-expanded', o); st.open[it.dataset.id] = o; }); }
    });
    ixRender(el);
  },
  update(el) { const inp = $('#ixQ', el), st = ixst(); if (inp && inp.value !== st.q) inp.value = st.q; ixRender(el); }
};

// ═══════════════════════════════════════════════════════════
// LAPORAN KHUSUS — Staf/Ketua Tim melapor; Ketua Tim/Kepala Bidang menanggapi; notifikasi dua arah
// ═══════════════════════════════════════════════════════════
const LAP_URGENSI = ['Biasa', 'Rahasia', 'Segera', 'Penting'];
const LAP_TGP = ['Maklum', 'Dicatat', 'Menjadi Atensi', 'Dipedomani', 'Diteruskan ke Atasan', 'Tindak Lanjuti ke Penugasan'];
const lapSt = () => (S.ui.lap = S.ui.lap || { tab: '', q: '', urg: '', stat: '', page: 1, ps: 10 });
const lapById = id => S.laporan.find(x => x.id === id);
const lapTgpOf = id => S.tanggapan.filter(x => x.laporanId === id).sort((a, b) => String(a.dibuat).localeCompare(String(b.dibuat)));
const lapLastOf = id => { const a = lapTgpOf(id); return a.length ? a[a.length - 1] : null; };
const lapStatus = r => { const l = lapLastOf(r.id); return l ? l.jenis : 'Belum ditanggapi'; };
const lapMine = r => r.pelaporId === S.user.id;
const lapRecipient = r => !lapMine(r) && ((S.user.role === ROLE.KT && r.tujuan === 'Ketua Tim' && !!S.user.timId && r.timId === S.user.timId) || (S.user.role === ROLE.KABID && (r.tujuan === 'Kepala Bidang' || r.diteruskan)));
const lapTabs = () => S.user.role === ROLE.KABID ? [['masuk', 'Laporan Masuk']] : S.user.role === ROLE.KT ? [['masuk', 'Masuk dari Staf'], ['saya', 'Laporan Saya']] : [['saya', 'Laporan Saya']];
const lapTab = () => { const st = lapSt(), t = lapTabs(); if (!t.some(x => x[0] === st.tab)) st.tab = t[0][0]; return st.tab; };
const lapInTab = (r, tab) => tab === 'masuk' ? lapRecipient(r) : lapMine(r);
const lapUrg = v => v === 'Rahasia' ? '<span class="bdg bdg-indigo"><i class="bi bi-lock-fill" aria-hidden="true"></i> Rahasia</span>' : badge('urg', v);
const lapAlur = r => r.rolePelapor === ROLE.KT ? 'Ketua Tim → Kepala Bidang' : r.tujuan === 'Ketua Tim' ? (r.diteruskan ? 'Staf → Ketua Tim → Kepala Bidang' : 'Staf → Ketua Tim') : 'Staf → Kepala Bidang (langsung)';
const lapTujuanCell = r => esc(r.tujuan) + (r.diteruskan ? ' <span class="chip" title="Diteruskan oleh Ketua Tim">diteruskan ke Kabid</span>' : '');
function lapFiltered() {
  const st = lapSt(), tab = lapTab(), q = st.q.trim().toLowerCase();
  return S.laporan.filter(r => {
    if (!lapInTab(r, tab)) return false;
    if (st.urg && r.urgensi !== st.urg) return false;
    if (st.stat && lapStatus(r) !== st.stat) return false;
    return !q || (r.kegiatan + ' ' + r.uraian + ' ' + r.pelapor).toLowerCase().indexOf(q) >= 0;
  });
}
VIEWS.laporankhusus = {
  title: () => 'Laporan Khusus',
  mount(el) {
    const st = lapSt(), canNew = can('laporan_khusus', 'u') && (S.user.role === ROLE.STAF || S.user.role === ROLE.KT);
    el.innerHTML = '<div class="ph"><div><h1 class="h1">Laporan Khusus</h1><p class="sub" id="lpSub"></p></div><div class="ph-act">'
      + (canNew ? '<button type="button" class="btn btn-accent" data-a="add"><i class="bi bi-send-plus" aria-hidden="true"></i><span>Buat Laporan</span></button>' : '') + '</div></div>'
      + '<div class="card-s"><div class="tabs" role="tablist" id="lpTabs"></div>'
      + '<div class="fgrid mb-3"><div class="fcol fcol-q"><label class="lbl" for="lpq">Pencarian</label><div class="inp-ic"><i class="bi bi-search" aria-hidden="true"></i><input id="lpq" type="search" class="form-control" placeholder="Cari kegiatan, uraian, atau pelapor" value="' + esc(st.q) + '" autocomplete="off"></div></div>'
      + '<div class="fcol"><label class="lbl" for="lpu">Urgensi</label><select id="lpu" class="form-select"><option value="">Semua</option>' + LAP_URGENSI.map(s => '<option' + (st.urg === s ? ' selected' : '') + '>' + s + '</option>').join('') + '</select></div>'
      + '<div class="fcol"><label class="lbl" for="lps">Status tanggapan</label><select id="lps" class="form-select"><option value="">Semua</option>' + ['Belum ditanggapi'].concat(LAP_TGP).map(s => '<option' + (st.stat === s ? ' selected' : '') + '>' + s + '</option>').join('') + '</select></div></div>'
      + '<div id="lpB"></div></div>';
    const re = debounce(() => { st.page = 1; VIEWS.laporankhusus.update(el); }, 160);
    el.oninput = e => { const t = e.target; if (t.id === 'lpq') { st.q = t.value; re(); } else if (t.id === 'lpu') { st.urg = t.value; st.page = 1; VIEWS.laporankhusus.update(el); } else if (t.id === 'lps') { st.stat = t.value; st.page = 1; VIEWS.laporankhusus.update(el); } };
    el.onclick = e => {
      const tb = e.target.closest('[data-tab]'); if (tb) { st.tab = tb.dataset.tab; st.page = 1; VIEWS.laporankhusus.update(el); return; }
      const pg = e.target.closest('[data-pg]'); if (pg) { st.page = +pg.dataset.pg; VIEWS.laporankhusus.update(el); return; }
      const a = e.target.closest('[data-a="add"]'); if (a) { lapCreateModal(); return; }
      const r = e.target.closest('[data-lid]'); if (r) go('laporanDetail', { id: r.dataset.lid });
    };
    VIEWS.laporankhusus.update(el);
  },
  update(el) {
    const st = lapSt(), tab = lapTab(), rows = lapFiltered(), total = rows.length, pages = Math.max(1, Math.ceil(total / st.ps));
    if (st.page > pages) st.page = pages;
    $('#lpTabs', el).innerHTML = lapTabs().map(t => { const n = S.laporan.filter(r => lapInTab(r, t[0]) && !lapLastOf(r.id) && t[0] === 'masuk').length; return '<button type="button" role="tab" class="tab' + (t[0] === tab ? ' on' : '') + '" data-tab="' + t[0] + '" aria-selected="' + (t[0] === tab) + '">' + t[1] + (n ? ' <span class="chip chip-warn" title="Belum ditanggapi">' + n + '</span>' : '') + '</button>'; }).join('');
    $('#lpSub', el).textContent = (tab === 'masuk' ? 'Laporan yang ditujukan kepada Anda' : 'Laporan yang Anda ajukan') + ' — ' + total + ' laporan';
    const b = $('#lpB', el);
    if (!total) { b.innerHTML = emptyHTML(S.laporan.some(r => lapInTab(r, tab)) ? 'Tidak ada laporan yang cocok' : (tab === 'masuk' ? 'Belum ada laporan masuk' : 'Belum ada laporan'), tab === 'saya' && (S.user.role !== ROLE.KABID) ? 'Tekan “Buat Laporan” untuk mengajukan laporan.' : ''); return; }
    const slice = rows.slice((st.page - 1) * st.ps, st.page * st.ps), off = (st.page - 1) * st.ps;
    let h;
    if (isMobile()) h = '<div class="cards" style="padding:0">' + slice.map(r => '<article class="rcard clk" data-lid="' + r.id + '"><header><strong>' + esc(r.kegiatan) + '</strong>' + lapUrg(r.urgensi) + '</header><dl><div><dt>' + (tab === 'masuk' ? 'Pelapor' : 'Tujuan') + '</dt><dd>' + (tab === 'masuk' ? esc(r.pelapor) : lapTujuanCell(r)) + '</dd></div><div><dt>Tanggal</dt><dd>' + fmtD(r.dibuat.slice(0, 10)) + '</dd></div></dl><footer>' + badge('tgp', lapStatus(r)) + '<span class="muted small">Lihat detail ›</span></footer></article>').join('') + '</div>';
    else h = '<div class="tbl-wrap"><table class="tbl"><thead><tr><th class="c-no">No</th><th>Tanggal</th><th>Kegiatan</th><th>Urgensi</th><th>Pelapor</th><th>Tujuan</th><th>Status</th><th class="c-act">Aksi</th></tr></thead><tbody>'
      + slice.map((r, i) => '<tr class="clk" data-lid="' + r.id + '"><td class="c-no">' + (off + i + 1) + '</td><td class="nw">' + fmtDT(r.dibuat) + '</td><td class="wrap"><b>' + esc(r.kegiatan) + '</b></td><td>' + lapUrg(r.urgensi) + '</td><td>' + esc(r.pelapor) + '</td><td>' + lapTujuanCell(r) + '</td><td>' + badge('tgp', lapStatus(r)) + '</td><td class="c-act"><button type="button" class="btn btn-sm btn-outline-navy" data-lid="' + r.id + '">Lihat</button></td></tr>').join('') + '</tbody></table></div>';
    let pb = ''; for (let p = 1; p <= pages; p++) pb += '<button type="button" class="pgb' + (p === st.page ? ' on' : '') + '" data-pg="' + p + '" aria-label="Halaman ' + p + '">' + p + '</button>';
    b.innerHTML = h + (pages > 1 ? '<div class="pager" style="padding:12px 0 0;border:0"><span class="muted small">' + total + ' laporan</span><div class="pgs">' + pb + '</div></div>' : '');
  }
};
function lapCreateModal() {
  const staf = S.user.role === ROLE.STAF;
  openModal({
    title: 'Buat Laporan Khusus', size: 'modal-lg',
    body: '<form id="lpF" novalidate><div class="row g-3">'
      + '<div class="col-12"><label class="lbl" for="lp_k">Kegiatan <span class="req" aria-hidden="true">*</span></label><input class="form-control" id="lp_k" maxlength="200" autocomplete="off" placeholder="Nama kegiatan yang dilaporkan"><div class="fb" id="lp_ke" role="alert"></div></div>'
      + '<div class="col-md-6"><label class="lbl" for="lp_u">Urgensi <span class="req" aria-hidden="true">*</span></label><select class="form-select" id="lp_u">' + LAP_URGENSI.map(s => '<option>' + s + '</option>').join('') + '</select></div>'
      + '<div class="col-md-6"><label class="lbl" for="' + (staf ? 'lp_t' : 'lp_tx') + '">Dilaporkan kepada <span class="req" aria-hidden="true">*</span></label>'
      + (staf ? '<select class="form-select" id="lp_t"><option value="Ketua Tim">Ketua Tim</option><option value="Kepala Bidang">Kepala Bidang (langsung)</option></select>' : '<input class="form-control" id="lp_tx" value="Kepala Bidang" readonly>') + '</div>'
      + '<div class="col-12"><label class="lbl" for="lp_a">Uraian Laporan <span class="req" aria-hidden="true">*</span></label><textarea class="form-control" id="lp_a" rows="8" maxlength="5000"></textarea><div class="hint">Tautan: ketik alamat langsung (mis. https://contoh.go.id) atau gunakan format [teks tautan](https://contoh.go.id). Laporan hanya dapat dilihat oleh Anda dan penerimanya.</div><div class="fb" id="lp_ae" role="alert"></div></div></div></form>',
    footer: [{ label: 'Batal', onClick: closeModal }, { label: '<i class="bi bi-send" aria-hidden="true"></i> Kirim Laporan', cls: 'btn-accent', onClick: () => {
      const kegiatan = $('#lp_k').value.trim(), urgensi = $('#lp_u').value, uraian = $('#lp_a').value.trim(), tujuan = staf ? $('#lp_t').value : 'Kepala Bidang';
      $('#lp_ke').textContent = kegiatan ? '' : 'Kegiatan wajib diisi.'; $('#lp_ae').textContent = uraian ? '' : 'Uraian laporan wajib diisi.';
      if (!kegiatan || !uraian) return;
      const now = nowStr(), rec = { id: uid(), kegiatan, urgensi, uraian, pelaporId: S.user.id, pelapor: S.user.nama, rolePelapor: S.user.role, timId: S.user.timId || '', tujuan, diteruskan: false, dibuat: now, diubah: now };
      S.laporan.unshift(rec); lapSt().tab = 'saya'; closeModal(); markAllDirty(); refreshCurrent(); persist();
      toast('Laporan terkirim. Notifikasi dikirim ke penerima.');
      enqueue('apiLaporanSave', [{ id: rec.id, kegiatan, urgensi, tujuan, uraian }], srv => { if (srv) { const i = S.laporan.findIndex(x => x.id === srv.id); if (i >= 0) S.laporan[i] = srv; markAllDirty(); refreshCurrent(); persist(); } });
    } }]
  });
}
VIEWS.laporanDetail = {
  remount: true, transient: true,
  title: () => 'Detail Laporan',
  mount(el, a, p) {
    const r = lapById(p.id);
    if (!r) { toast('Laporan tidak ditemukan.', 'warning'); setTimeout(() => goBack('laporankhusus'), 0); return; }
    const tg = lapTgpOf(r.id), resp = can('laporan_khusus', 'u') && lapRecipient(r), last = tg.length ? tg[tg.length - 1] : null;
    let h = '<div class="ph"><div><button type="button" class="btn btn-ghost back" data-a="back"><i class="bi bi-arrow-left" aria-hidden="true"></i> Kembali</button><h1 class="h1">' + esc(r.kegiatan) + '</h1></div></div>';
    h += '<div class="grid-d"><div><div class="card-s"><div class="dok-meta">' + lapUrg(r.urgensi) + badge('tgp', last ? last.jenis : 'Belum ditanggapi') + (r.diteruskan ? '<span class="chip">Diteruskan ke Kepala Bidang</span>' : '') + '</div>'
      + '<dl class="dgrid"><div><dt>Pelapor</dt><dd>' + esc(r.pelapor) + ' <span class="muted small">(' + esc(r.rolePelapor) + ')</span></dd></div><div><dt>Dilaporkan kepada</dt><dd>' + esc(r.tujuan) + '</dd></div><div><dt>Tanggal</dt><dd>' + fmtDT(r.dibuat) + '</dd></div><div><dt>Alur</dt><dd>' + esc(lapAlur(r)) + '</dd></div></dl>'
      + '<h3 class="dsec">Uraian Laporan</h3><div class="txt" id="lpUr">' + ixRich(r.uraian, '') + '</div></div>'
      + '<div class="card-s"><h2 class="h3">Tanggapan</h2>' + (tg.length ? '<ol class="tl">' + tg.map(x => '<li><span class="tl-d"></span><div><b>' + esc(x.penanggap) + '</b> <span class="muted small">(' + esc(x.role) + ') · ' + fmtDT(x.dibuat) + '</span><div class="mt-1">' + badge('tgp', x.jenis) + '</div>'
        + (x.catatan ? '<div class="txt mt-1">' + esc(x.catatan) + '</div>' : '') + (x.tugasId && S.tugas.some(t => t.ID === x.tugasId) ? '<div class="mt-1"><button type="button" class="btn btn-sm btn-outline-navy" data-a="tg" data-tid="' + x.tugasId + '"><i class="bi bi-clipboard2-check" aria-hidden="true"></i> Lihat penugasan</button></div>' : '') + '</div></li>').join('') + '</ol>' : '<p class="muted mb-0">Belum ada tanggapan.</p>') + '</div></div>';
    h += '<aside><div class="card-s sticky-c"><h2 class="h3">Tindakan</h2>';
    if (resp) {
      h += '<p class="muted small">Anda adalah penerima laporan ini.</p><button type="button" class="btn btn-accent w-100" data-a="resp"><i class="bi bi-chat-left-text" aria-hidden="true"></i> Berikan Tanggapan</button>';
      if (S.user.role === ROLE.KT && !r.diteruskan) h += '<button type="button" class="btn btn-outline-navy w-100 mt-2" data-a="fwd"><i class="bi bi-arrow-up-right-circle" aria-hidden="true"></i> Laporkan ke Kabid</button>';
      if (r.diteruskan && S.user.role === ROLE.KT) h += '<p class="note"><i class="bi bi-check-circle" aria-hidden="true"></i> Laporan ini sudah diteruskan ke Kepala Bidang.</p>';
    } else h += '<p class="muted mb-0"><i class="bi bi-hourglass-split" aria-hidden="true"></i> ' + (last ? 'Laporan Anda telah ditanggapi: <b>' + esc(last.jenis) + '</b>.' : 'Menunggu tanggapan dari ' + esc(r.diteruskan ? 'Kepala Bidang' : r.tujuan) + '.') + '</p>';
    el.innerHTML = h + '</div></aside></div>';
    el.onclick = e => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      if (b.dataset.a === 'back') goBack('laporankhusus'); else if (b.dataset.a === 'resp') lapRespondModal(r.id, ''); else if (b.dataset.a === 'fwd') lapRespondModal(r.id, 'Diteruskan ke Atasan');
      else if (b.dataset.a === 'tg') go('tugasDetail', { id: b.dataset.tid });
    };
  },
  update(el, a, p) { VIEWS.laporanDetail.mount(el, a, p); }
};
function lapRespondModal(id, preset) {
  const r = lapById(id); if (!r) return;
  const kt = S.user.role === ROLE.KT, opts = assignees(false);
  openModal({
    title: 'Berikan Tanggapan', size: 'modal-lg',
    body: '<form id="ltF" novalidate><div class="row g-3"><div class="col-12"><p class="mb-0 muted small">Laporan: <b>' + esc(r.kegiatan) + '</b> — dari ' + esc(r.pelapor) + '</p></div>'
      + '<div class="col-12"><label class="lbl" for="lt_j">Tanggapan <span class="req" aria-hidden="true">*</span></label><select class="form-select" id="lt_j"><option value="">— Pilih tanggapan —</option>' + LAP_TGP.map(s => '<option' + (s === preset ? ' selected' : '') + '>' + s + '</option>').join('') + '</select><div class="fb" id="lt_je" role="alert"></div><div class="hint" id="lt_h"></div></div>'
      + '<div class="col-12" id="lt_t" hidden><div class="card-s mb-0" style="background:var(--sf2)"><h3 class="h3">Penugasan Tindak Lanjut</h3><div class="row g-3">'
      + '<div class="col-12"><label class="lbl" for="lt_p">Nama Program/Kegiatan <span class="req" aria-hidden="true">*</span></label><input class="form-control" id="lt_p" maxlength="200" value="' + esc(('Tindak lanjut: ' + r.kegiatan).slice(0, 200)) + '"><div class="fb" id="lt_pe" role="alert"></div></div>'
      + '<div class="col-12"><label class="lbl" for="lt_k">Ditugaskan Kepada <span class="req" aria-hidden="true">*</span></label><select class="form-select" id="lt_k"><option value="">— Pilih —</option>' + opts.map(u => '<option value="' + u.id + '">' + esc(u.nama) + ' (' + u.role + ')</option>').join('') + '</select><div class="fb" id="lt_ke" role="alert"></div></div>'
      + '<div class="col-6"><label class="lbl" for="lt_m">Tanggal Mulai <span class="req" aria-hidden="true">*</span></label><input class="form-control" type="date" id="lt_m" value="' + todayISO() + '"></div>'
      + '<div class="col-6"><label class="lbl" for="lt_e">Target Selesai <span class="req" aria-hidden="true">*</span></label><input class="form-control" type="date" id="lt_e"><div class="fb" id="lt_ee" role="alert"></div></div></div></div></div>'
      + '<div class="col-12"><label class="lbl" for="lt_c">Catatan tanggapan (opsional)</label><textarea class="form-control" id="lt_c" rows="3" maxlength="1000"></textarea></div></div></form>',
    footer: [{ label: 'Batal', onClick: closeModal }, { label: '<i class="bi bi-send" aria-hidden="true"></i> Kirim Tanggapan', cls: 'btn-accent', onClick: () => {
      const jenis = $('#lt_j').value, catatan = $('#lt_c').value.trim();
      $('#lt_je').textContent = jenis ? '' : 'Pilih jenis tanggapan.'; if (!jenis) return;
      let tugas = null;
      if (jenis === 'Tindak Lanjuti ke Penugasan') {
        const prog = $('#lt_p').value.trim(), kep = $('#lt_k').value, mulai = $('#lt_m').value, target = $('#lt_e').value;
        $('#lt_pe').textContent = prog ? '' : 'Nama program wajib diisi.'; $('#lt_ke').textContent = kep ? '' : 'Pilih penerima tugas.';
        $('#lt_ee').textContent = !target ? 'Target selesai wajib diisi.' : (mulai && target < mulai ? 'Target tidak boleh sebelum tanggal mulai.' : '');
        if (!prog || !kep || !target || (mulai && target < mulai) || !mulai) return;
        const to = S.users.find(u => u.id === kep), now0 = nowStr();
        tugas = { ID: uid(), PROGRAM: prog, DITUGASKAN_OLEH_ID: S.user.id, DITUGASKAN_OLEH: S.user.nama, DITUGASKAN_KEPADA_ID: to.id, DITUGASKAN_KEPADA: to.nama, TIM_ID: to.timId || '', TGL_MULAI: mulai, TARGET_SELESAI: target, PROGRES: 0, STATUS: 'Belum Jalan', KENDALA: '', TINDAK_LANJUT: '', CATATAN: ('Tindak lanjut laporan khusus: ' + r.kegiatan).slice(0, 1000), DIBUAT: now0, DIUBAH: now0 };
      }
      const now = nowStr(), tid = uid(), tgp = { id: tid, laporanId: r.id, penanggapId: S.user.id, penanggap: S.user.nama, role: S.user.role, jenis, catatan, tugasId: tugas ? tugas.ID : '', dibuat: now };
      S.tanggapan.push(tgp); r.diubah = now;
      const fwd = jenis === 'Diteruskan ke Atasan' && kt && !r.diteruskan; if (fwd) r.diteruskan = true;
      if (tugas) { S.tugas.unshift(tugas); enqueue('apiSaveTugas', [tugas], srv => srv && replaceTugas(srv)); }
      enqueue('apiLaporanTanggapi', [{ id: tid, laporanId: r.id, jenis, catatan, tugasId: tgp.tugasId }], srv => {
        if (!srv) return;
        const i = S.tanggapan.findIndex(x => x.id === srv.tanggapan.id); if (i >= 0) S.tanggapan[i] = srv.tanggapan;
        const j = S.laporan.findIndex(x => x.id === srv.laporan.id); if (j >= 0) S.laporan[j] = srv.laporan;
        markAllDirty(); refreshCurrent(); persist();
      });
      closeModal(); markAllDirty(); refreshCurrent(); updateBadges(); persist();
      toast(fwd ? 'Tanggapan terkirim. Laporan diteruskan ke Kepala Bidang.' : 'Tanggapan terkirim. Notifikasi dikirim ke pelapor.');
    } }]
  });
  const sel = $('#lt_j'), upd = () => {
    const j = sel.value; $('#lt_t').hidden = j !== 'Tindak Lanjuti ke Penugasan';
    $('#lt_h').textContent = j === 'Diteruskan ke Atasan' ? (kt ? 'Laporan akan diteruskan ke Kepala Bidang dan Kepala Bidang menerima notifikasi.' : 'Dicatat sebagai diteruskan ke atasan (di luar aplikasi).') : j === 'Tindak Lanjuti ke Penugasan' ? 'Sebuah penugasan baru akan dibuat dan ditautkan ke laporan ini; penerima tugas mendapat notifikasi.' : '';
  };
  sel.addEventListener('change', upd); upd();
}

// ═══════════════════════════════════════════════════════════
// PENGUMUMAN — isi disembunyikan (akordeon) sampai judul diklik; mendukung tautan.
// Super Admin & Kepala Bidang: tambah/lihat/ubah/hapus. Ketua Tim & Staf: lihat.
// ═══════════════════════════════════════════════════════════
const pgst = () => (S.ui.png = S.ui.png || { q: '', open: {}, focus: '' });
function pgItem(f, q) {
  const st = pgst(), open = !!st.open[f.id], id = 'pg_' + f.id, up = can('pengumuman', 'u');
  const baru = f.dibuat && daysBetween(f.dibuat.slice(0, 10), todayISO()) <= 3 ? ' <span class="chip chip-warn">Baru</span>' : '';
  return '<article class="faq-i' + (open ? ' open' : '') + '" id="' + id + '" data-id="' + f.id + '"><h3 class="faq-h"><button type="button" class="faq-q" id="' + id + '_b" aria-expanded="' + open + '" aria-controls="' + id + '_a">'
    + '<span class="faq-qt"><span>' + ixHi(f.judul, q) + baru + '</span><small class="muted">' + fmtDT(f.dibuat) + ' · ' + esc(f.pembuat || '—') + '</small></span><i class="bi bi-chevron-down faq-ch" aria-hidden="true"></i></button></h3>'
    + '<div class="faq-a" id="' + id + '_a" role="region" aria-labelledby="' + id + '_b"><div class="faq-ai"><div class="faq-ans">' + ixRich(f.isi, '') + '</div>'
    + (up || (f.diubah && f.diubah !== f.dibuat) ? '<div class="faq-m"><span>' + (f.diubah && f.diubah !== f.dibuat ? 'Diubah ' + fmtDT(f.diubah) : '') + '</span>'
      + (up ? '<span class="acts"><button type="button" class="btn btn-sm btn-outline-navy" data-a="edit" data-id="' + f.id + '"><i class="bi bi-pencil" aria-hidden="true"></i> Ubah</button> <button type="button" class="btn btn-sm btn-outline-navy" data-a="del" data-id="' + f.id + '"><i class="bi bi-trash3" aria-hidden="true"></i> Hapus</button></span>' : '') + '</div>' : '')
    + '</div></div></article>';
}
function pgRender(el) {
  const st = pgst(), q = st.q.trim(), qq = ixNorm(q);
  const items = S.pengumuman.filter(f => !qq || ixNorm(f.judul).indexOf(qq) >= 0 || ixNorm(f.isi).indexOf(qq) >= 0);
  $('#pgCnt', el).textContent = S.pengumuman.length ? items.length + ' pengumuman' + (items.length !== S.pengumuman.length ? ' (dari ' + S.pengumuman.length + ')' : '') : '';
  const box = $('#pgList', el);
  if (!S.pengumuman.length) box.innerHTML = '<div class="card-s">' + emptyHTML('Belum ada pengumuman', can('pengumuman', 'u') ? 'Tambahkan pengumuman pertama.' : '', can('pengumuman', 'u') ? '<button type="button" class="btn btn-accent mt-2" data-a="add"><i class="bi bi-plus-lg" aria-hidden="true"></i> Tambah Pengumuman</button>' : '') + '</div>';
  else if (!items.length) box.innerHTML = '<div class="card-s">' + emptyHTML('Tidak ada pengumuman yang cocok', 'Coba kata kunci lain.') + '</div>';
  else box.innerHTML = items.map(f => pgItem(f, q)).join('');
  if (st.focus) {
    const n = $('#pg_' + st.focus, el);
    if (n) { n.scrollIntoView({ block: 'center', behavior: reduceMotion() ? 'auto' : 'smooth' }); n.classList.add('flash'); setTimeout(() => n.classList.remove('flash'), 1800); }
    st.focus = '';
  }
}
function pgModal(id) {
  const f = id ? S.pengumuman.find(x => x.id === id) : null;
  openModal({
    title: f ? 'Ubah Pengumuman' : 'Tambah Pengumuman', size: 'modal-lg',
    body: '<form id="pgF" novalidate><div class="row g-3">'
      + '<div class="col-12"><label class="lbl" for="pg_j">Judul Pengumuman <span class="req" aria-hidden="true">*</span></label><input class="form-control" id="pg_j" maxlength="300" autocomplete="off" value="' + esc(f ? f.judul : '') + '"><div class="fb" id="pg_je" role="alert"></div></div>'
      + '<div class="col-12"><label class="lbl" for="pg_i">Isi Pengumuman <span class="req" aria-hidden="true">*</span></label><textarea class="form-control" id="pg_i" rows="8" maxlength="5000">' + esc(f ? f.isi : '') + '</textarea><div class="hint">Tautan: ketik alamat langsung (mis. https://contoh.go.id) atau gunakan format [teks tautan](https://contoh.go.id).</div><div class="fb" id="pg_ie" role="alert"></div></div></div></form>',
    footer: [{ label: 'Batal', onClick: closeModal }, { label: '<i class="bi bi-check2" aria-hidden="true"></i> Simpan', cls: 'btn-accent', onClick: () => {
      const j = $('#pg_j').value.trim(), i = $('#pg_i').value.trim();
      $('#pg_je').textContent = j ? '' : 'Judul wajib diisi.'; $('#pg_ie').textContent = i ? '' : 'Isi wajib diisi.';
      if (!j || !i) return;
      const st = pgst(), now = nowStr(); let rec;
      if (f) { Object.assign(f, { judul: j, isi: i, diubah: now }); rec = f; }
      else { rec = { id: uid(), judul: j, isi: i, pembuatId: S.user.id, pembuat: S.user.nama, dibuat: now, diubah: now }; S.pengumuman.unshift(rec); st.q = ''; }
      st.open[rec.id] = true; st.focus = rec.id;
      closeModal(); markAllDirty(); refreshCurrent(); persist(); toast(f ? 'Pengumuman diperbarui.' : 'Pengumuman ditambahkan. Notifikasi dikirim ke pengguna.');
      enqueue('apiPengumumanSave', [{ id: rec.id, judul: j, isi: i }], srv => { if (srv) { const k = S.pengumuman.findIndex(x => x.id === srv.id); if (k >= 0) S.pengumuman[k] = srv; persist(); } });
    } }]
  });
}
function pgDelete(id) {
  const f = S.pengumuman.find(x => x.id === id); if (!f) return;
  confirmBox({
    title: 'Hapus pengumuman ini?', msg: '“' + f.judul.slice(0, 120) + '” akan dihapus dan tidak dapat dikembalikan.', okText: 'Hapus', danger: true,
    onOk() { S.pengumuman = S.pengumuman.filter(x => x.id !== id); delete pgst().open[id]; markAllDirty(); refreshCurrent(); persist(); toast('Pengumuman dihapus.'); enqueue('apiPengumumanDelete', [id]); }
  });
}
VIEWS.pengumuman = {
  title: () => 'Pengumuman',
  mount(el) {
    const st = pgst();
    el.innerHTML = '<div class="ph"><div><h1 class="h1">Pengumuman</h1><p class="sub">Klik judul untuk membaca isi pengumuman</p></div><div class="ph-act">'
      + (can('pengumuman', 'u') ? '<button type="button" class="btn btn-accent" data-a="add"><i class="bi bi-plus-lg" aria-hidden="true"></i><span>Tambah Pengumuman</span></button>' : '') + '</div></div>'
      + '<div class="card-s"><label class="lbl" for="pgQ">Cari pengumuman</label><div class="inp-ic"><i class="bi bi-search" aria-hidden="true"></i><input id="pgQ" type="search" class="form-control" placeholder="Cari judul atau isi" autocomplete="off" value="' + esc(st.q) + '"></div></div>'
      + '<div class="faq-tools"><span class="muted" id="pgCnt" role="status"></span></div><div id="pgList"></div>';
    const re = debounce(() => pgRender(el), 120);
    el.addEventListener('input', e => { if (e.target.id === 'pgQ') { st.q = e.target.value; re(); } });
    el.addEventListener('click', e => {
      const q = e.target.closest('.faq-q');
      if (q) { const it = q.closest('.faq-i'), o = it.classList.toggle('open'); q.setAttribute('aria-expanded', o); st.open[it.dataset.id] = o; return; }
      const a = e.target.closest('[data-a]'); if (!a) return;
      if (a.dataset.a === 'add') pgModal(); else if (a.dataset.a === 'edit') pgModal(a.dataset.id); else if (a.dataset.a === 'del') pgDelete(a.dataset.id);
    });
    pgRender(el);
  },
  update(el) { const inp = $('#pgQ', el), st = pgst(); if (inp && inp.value !== st.q) inp.value = st.q; pgRender(el); }
};

// ═══════════════════════════════════════════════════════════
// AGENT — daftar kategori agent beserta link (mendukung tautan).
// Super Admin: tambah/lihat/ubah/hapus. Peran lain: lihat saja.
// ═══════════════════════════════════════════════════════════
const agst = () => (S.ui.agent = S.ui.agent || { q: '' });
function agRender(el) {
  const st = agst(), qq = ixNorm(st.q.trim()), up = can('agent', 'u');
  const items = S.agent.filter(f => !qq || ixNorm(f.kategori + ' ' + f.link).indexOf(qq) >= 0).sort((a, b) => String(a.kategori).localeCompare(String(b.kategori), 'id'));
  $('#agCnt', el).textContent = S.agent.length ? items.length + ' agent' + (items.length !== S.agent.length ? ' (dari ' + S.agent.length + ')' : '') : '';
  const box = $('#agList', el);
  if (!S.agent.length) box.innerHTML = '<div class="card-s">' + emptyHTML('Belum ada agent', up ? 'Tambahkan agent pertama.' : '', up ? '<button type="button" class="btn btn-accent mt-2" data-a="add"><i class="bi bi-plus-lg" aria-hidden="true"></i> Tambah Agent</button>' : '') + '</div>';
  else if (!items.length) box.innerHTML = '<div class="card-s">' + emptyHTML('Tidak ada agent yang cocok', 'Coba kata kunci lain.') + '</div>';
  else box.innerHTML = '<div class="grid2">' + items.map(f => '<article class="card-s"><div class="card-h"><h2 class="h3"><i class="bi bi-robot" aria-hidden="true" style="color:var(--teal)"></i> ' + ixHi(f.kategori, st.q.trim()) + '</h2>'
    + (up ? '<span class="acts"><button type="button" class="ib" data-a="edit" data-id="' + f.id + '" aria-label="Ubah ' + esc(f.kategori) + '"><i class="bi bi-pencil" aria-hidden="true"></i></button><button type="button" class="ib ib-del" data-a="del" data-id="' + f.id + '" aria-label="Hapus ' + esc(f.kategori) + '"><i class="bi bi-trash3" aria-hidden="true"></i></button></span>' : '')
    + '</div><div class="faq-ans" style="padding:0">' + ixRich(f.link, '') + '</div></article>').join('') + '</div>';
}
function agModal(id) {
  const f = id ? S.agent.find(x => x.id === id) : null;
  openModal({
    title: f ? 'Ubah Agent' : 'Tambah Agent',
    body: '<form id="agF" novalidate><div class="row g-3">'
      + '<div class="col-12"><label class="lbl" for="ag_k">Kategori Agent <span class="req" aria-hidden="true">*</span></label><input class="form-control" id="ag_k" maxlength="150" autocomplete="off" value="' + esc(f ? f.kategori : '') + '"><div class="fb" id="ag_ke" role="alert"></div></div>'
      + '<div class="col-12"><label class="lbl" for="ag_l">Link Agent <span class="req" aria-hidden="true">*</span></label><textarea class="form-control" id="ag_l" rows="4" maxlength="3000" placeholder="https://…">' + esc(f ? f.link : '') + '</textarea><div class="hint">Ketik alamat tautan langsung atau gunakan format [teks tautan](https://contoh.go.id).</div><div class="fb" id="ag_le" role="alert"></div></div></div></form>',
    footer: [{ label: 'Batal', onClick: closeModal }, { label: '<i class="bi bi-check2" aria-hidden="true"></i> Simpan', cls: 'btn-accent', onClick: () => {
      const k = $('#ag_k').value.trim(), l = $('#ag_l').value.trim();
      $('#ag_ke').textContent = k ? '' : 'Kategori agent wajib diisi.'; $('#ag_le').textContent = l ? '' : 'Link agent wajib diisi.';
      if (!k || !l) return;
      const now = nowStr(); let rec;
      if (f) { Object.assign(f, { kategori: k, link: l, diubah: now }); rec = f; }
      else { rec = { id: uid(), kategori: k, link: l, pembuatId: S.user.id, pembuat: S.user.nama, dibuat: now, diubah: now }; S.agent.unshift(rec); agst().q = ''; }
      closeModal(); markAllDirty(); refreshCurrent(); persist(); toast(f ? 'Agent diperbarui.' : 'Agent ditambahkan.');
      enqueue('apiAgentSave', [{ id: rec.id, kategori: k, link: l }], srv => { if (srv) { const i = S.agent.findIndex(x => x.id === srv.id); if (i >= 0) S.agent[i] = srv; persist(); } });
    } }]
  });
}
function agDelete(id) {
  const f = S.agent.find(x => x.id === id); if (!f) return;
  confirmBox({
    title: 'Hapus agent ini?', msg: '“' + f.kategori.slice(0, 120) + '” akan dihapus dan tidak dapat dikembalikan.', okText: 'Hapus', danger: true,
    onOk() { S.agent = S.agent.filter(x => x.id !== id); markAllDirty(); refreshCurrent(); persist(); toast('Agent dihapus.'); enqueue('apiAgentDelete', [id]); }
  });
}
VIEWS.agent = {
  title: () => 'Agent',
  mount(el) {
    const st = agst();
    el.innerHTML = '<div class="ph"><div><h1 class="h1">Agent</h1><p class="sub">Daftar agent berdasarkan kategori beserta tautannya</p></div><div class="ph-act">'
      + (can('agent', 'u') ? '<button type="button" class="btn btn-accent" data-a="add"><i class="bi bi-plus-lg" aria-hidden="true"></i><span>Tambah Agent</span></button>' : '') + '</div></div>'
      + '<div class="card-s"><label class="lbl" for="agQ">Cari agent</label><div class="inp-ic"><i class="bi bi-search" aria-hidden="true"></i><input id="agQ" type="search" class="form-control" placeholder="Cari kategori atau link" autocomplete="off" value="' + esc(st.q) + '"></div></div>'
      + '<div class="faq-tools"><span class="muted" id="agCnt" role="status"></span></div><div id="agList"></div>';
    const re = debounce(() => agRender(el), 120);
    el.addEventListener('input', e => { if (e.target.id === 'agQ') { st.q = e.target.value; re(); } });
    el.addEventListener('click', e => {
      const a = e.target.closest('[data-a]'); if (!a) return;
      if (a.dataset.a === 'add') agModal(); else if (a.dataset.a === 'edit') agModal(a.dataset.id); else if (a.dataset.a === 'del') agDelete(a.dataset.id);
    });
    agRender(el);
  },
  update(el) { const inp = $('#agQ', el), st = agst(); if (inp && inp.value !== st.q) inp.value = st.q; agRender(el); }
};
