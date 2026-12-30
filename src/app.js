import {
  SECTIONS, TABS, TASK_TAGS, STATUSES, LOG_KINDS, QUICK_KINDS, LIMITS, dublinToday, fmtDate, isCactus, inDryRest, plantsIn, logsFor, lastDates, logDateText,
  normalisePlant, normaliseLog, normaliseSeasonal, sortSeasonal, splitTasks, taskCue, tagLabel, normaliseTask, seasonalWhen, statusLabel, kindLabel, kindIcon,
} from './logic.js?v=1';
import { makeBackend, seedIfEmpty, isMissingTable, T } from './data.js?v=1';

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const params = new URLSearchParams(location.search);
const localToday = () => params.get('today') || dublinToday();   // YYYY-MM-DD, Europe/Dublin
const PROJECT = 'rwbiizjwvyssdyxjuqan';
const DASH = 'https://supabase.com/dashboard/project/' + PROJECT;

const be = makeBackend();
const state = { db: null, conn: '', seeded: false, day: localToday(), section: ['outdoor', 'tasks'].includes(localStorage.getItem('plants.section')) ? localStorage.getItem('plants.section') : 'indoor', doneOpen: localStorage.getItem('plants.doneTasks') === 'open', seasonalOpen: localStorage.getItem('plants.seasonal') !== 'closed' };

// ---------- loading, offline cache, connection problems
let loadSeq = 0;
async function refresh() {
  const n = ++loadSeq; let db; state.day = localToday();
  try {
    if (be.kind !== 'mock' && !navigator.onLine) throw new Error('offline');
    db = await withTimeout(be.load());
    if (!state.seeded) { state.seeded = true; if (await seedIfEmpty(be, db)) db = await withTimeout(be.load()); }
  } catch (err) {
    if (n === loadSeq) {
      if (isMissingTable(err)) { state.conn = ''; renderSetup(); throw err; }
      state.conn = connProblem(err); if (state.db) render(); else renderUnreachable();
    }
    throw err;
  }
  if (n !== loadSeq) return;
  state.db = db; state.conn = ''; saveCache(db); render();
}
const withTimeout = (p) => Promise.race([p, new Promise((_, ko) => setTimeout(() => ko(new Error('Timed out reaching the database')), 15000))]);
const isNetErr = (err) => !navigator.onLine || /failed to fetch|networkerror|load failed|network|offline|fetch/i.test(String(err?.message || err));
const connProblem = (err) => (!navigator.onLine ? 'offline' : /jwt|token|not authenticated|auth session/i.test(String(err?.message || err)) ? 'auth' : 'unreachable');
const errMsg = (err) => (isNetErr(err) ? 'You’re offline or the database can’t be reached – not saved. Try again later.' : 'Couldn’t save – ' + (err?.message || err));
const offlineNow = () => be.kind !== 'mock' && !navigator.onLine;
function connMessage() {
  if (state.conn === 'offline') return '<b>You’re offline</b> – showing what was saved on this phone. Changes can’t be saved until you’re back online.';
  if (state.conn === 'auth') return '<b>Your sign-in has expired.</b> <button type="button" class="link" data-relogin>Sign in again</button>';
  return '<b>Can’t reach the database</b> – it may be paused (the free plan pauses after a week unused). Restore it at <a href="' + DASH + '" target="_blank" rel="noopener">supabase.com</a>, then tap Retry.';
}
const connBanner = () => (state.conn && state.conn !== 'updating' ? '<div class="banner conn" role="alert"><span>' + connMessage() + '</span><button type="button" class="ghost" data-retry>Retry</button></div>' : '');
function renderUnreachable() {
  if (!state.conn || state.conn === 'updating') state.conn = navigator.onLine ? 'unreachable' : 'offline';
  header();
  $('#view').innerHTML = '<div class="card conn-card" role="alert"><p>' + connMessage() + '</p><button type="button" class="primary wide" data-retry>Retry</button></div>';
}
function renderSetup() {
  header();
  $('#view').innerHTML = '<div class="card setup"><h2>One-time setup</h2>' +
    '<p>The plant tables aren’t in the database yet. This only touches the new <code>plant_</code> tables.</p>' +
    '<ol><li><button type="button" class="ghost" data-copy-sql>📋 Copy setup SQL</button> <a href="supabase/setup.sql" target="_blank" rel="noopener">(or open it)</a></li>' +
    '<li>Open the <a href="' + DASH + '/sql/new" target="_blank" rel="noopener">Supabase SQL Editor</a>, paste it and tap <b>Run</b>.</li>' +
    '<li>Come back here and tap <b>Retry</b>.</li></ol>' +
    '<button type="button" class="primary wide" data-retry>Retry</button></div>';
}
const cacheKey = () => (be.kind === 'supabase' && be.user?.id ? 'plants.cache.v1.' + be.user.id : null);
function saveCache(db) { const k = cacheKey(); if (k) try { localStorage.setItem(k, JSON.stringify({ saved_at: new Date().toISOString(), db })); } catch { /* full */ } }
function readCache() { const k = cacheKey(); try { return k ? JSON.parse(localStorage.getItem(k) || 'null') : null; } catch { return null; } }
const clearCaches = () => Object.keys(localStorage).filter((k) => k.startsWith('plants.cache.')).forEach((k) => localStorage.removeItem(k));
async function retry() {
  if (!be.ready) return location.reload();
  state.conn = 'updating'; if (state.db) render(); else $('#view').innerHTML = '<p class="empty">Loading…</p>';
  refresh().catch(console.error);
}
const fail = (err) => { console.error(err); toast(errMsg(err)); refresh().catch(() => {}); };
const plants = () => state.db?.[T.plants] || [];
const logs = () => state.db?.[T.logs] || [];
const seasonal = () => sortSeasonal(state.db?.[T.seasonal] || []);
const tasks = () => state.db?.[T.tasks] || [];
const plantById = (id) => plants().find((p) => p.id === id);

let toastTimer;
function toast(msg, undo) {
  const t = $('#toast'); clearTimeout(toastTimer);
  t.innerHTML = '<span>' + esc(msg) + '</span>' + (undo ? '<button id="undo">Undo</button>' : '');
  t.hidden = false;
  if (undo) $('#undo').onclick = async () => { t.hidden = true; try { await undo(); } catch (err) { fail(err); } };
  toastTimer = setTimeout(() => (t.hidden = true), 7000);
}

function header() {
  $('#today').textContent = fmtDate(localToday(), { long: true }) + (be.kind === 'mock' ? ' · local mock' : '') + (state.conn === 'updating' ? ' · updating…' : '');
  $('#account').textContent = '⚙';
}

// ---------- seasonal notes
function seasonalCard() {
  const list = seasonal(), today = localToday();
  const openCount = list.filter((s) => !s.done).length;
  return '<section class="card seasonal" aria-label="Seasonal notes">' +
    '<button type="button" class="seasonal-head" data-toggle-seasonal aria-expanded="' + state.seasonalOpen + '"><h2>🍂 Seasonal notes</h2>' +
    '<span class="muted small">' + (list.length ? openCount + ' open' : '') + ' ' + (state.seasonalOpen ? '▾' : '▸') + '</span></button>' +
    (state.seasonalOpen ? '<ul class="seasonal-list">' + (list.length ? list.map((s) => {
      const when = seasonalWhen(s, today);
      return '<li class="seasonal-item' + (s.done ? ' is-done' : '') + '" data-seasonal="' + s.id + '">' +
        '<button type="button" class="tick' + (s.done ? ' done' : '') + '" data-tick-seasonal aria-pressed="' + !!s.done + '" aria-label="' + (s.done ? 'Mark not done: ' : 'Mark done: ') + esc(s.title) + '">✓</button>' +
        '<div class="body" role="button" tabindex="0" data-edit-seasonal aria-label="Edit ' + esc(s.title) + '">' +
        '<div class="name">' + esc(s.title) + (when ? ' <span class="chip c-opt">' + esc(when) + '</span>' : '') + '</div>' +
        (s.detail && s.detail !== s.title ? '<div class="detail">' + esc(s.detail) + '</div>' : '') + '</div></li>';
    }).join('') : '<li class="muted small empty-note">No seasonal notes yet.</li>') + '</ul>' +
    '<button type="button" class="link add-seasonal" data-add-seasonal>+ Add seasonal note</button>' : '') +
    '</section>';
}
function openSeasonal(id) {
  const s = id ? seasonal().find((x) => x.id === id) : null;
  const d = sheet(head(s ? 'Edit seasonal note' : 'Add seasonal note') +
    '<label class="field">Title<input id="s-title" maxlength="' + LIMITS.title + '" value="' + esc(s?.title || '') + '" autocomplete="off"></label>' +
    '<label class="field">Detail <small class="muted">optional</small><textarea id="s-detail" rows="3" maxlength="' + LIMITS.detail + '">' + esc(s?.detail || '') + '</textarea></label>' +
    '<div class="two"><label class="field">From <small class="muted">optional</small><input type="date" id="s-start" value="' + esc(s?.starts_on || '') + '"></label>' +
    '<label class="field">Until <small class="muted">optional</small><input type="date" id="s-end" value="' + esc(s?.ends_on || '') + '"></label></div>' +
    (s ? '<button type="button" class="link danger" data-remove-seasonal>Remove this note</button>' : '') + btns(), async (d) => {
    const patch = normaliseSeasonal({ title: $('#s-title', d).value, detail: $('#s-detail', d).value, starts_on: $('#s-start', d).value, ends_on: $('#s-end', d).value });
    if (!patch.title) { $('#e-err', d).textContent = 'Please give it a title.'; return false; }
    if (s) await be.updateSeasonal(s.id, patch); else await be.addSeasonal({ ...patch, sort_order: Math.max(0, ...seasonal().map((x) => x.sort_order || 0)) + 1 });
    return 'Saved';
  });
  const rm = $('[data-remove-seasonal]', d);
  if (rm) rm.onclick = async () => {
    if (!confirm('Remove “' + s.title + '”?')) return;
    try { await be.deleteSeasonal(s.id); d.close(); await refresh().catch(() => {}); toast('Removed'); } catch (err) { $('#e-err', d).textContent = errMsg(err); }
  };
}

// ---------- plants
function plantCard(p) {
  const today = localToday();
  const last = lastDates(logs(), p.id);
  const cactusRest = isCactus(p) && inDryRest(today);
  const meta = [p.species ? '<i>' + esc(p.species) + '</i>' : '', p.spot ? esc(p.spot) : '', p.height ? esc(p.height) : ''].filter(Boolean).join(' · ');
  const st = p.status && p.status !== 'ok' ? '<span class="chip pst pst-' + p.status + '">' + esc(statusLabel(p.status)) + '</span>' : '';
  const n = logsFor(logs(), p.id).length;
  return '<section class="card plant" data-plant="' + p.id + '" aria-label="' + esc(p.name) + '">' +
    '<div class="plant-head"><div class="plant-title" role="button" tabindex="0" data-open-plant aria-label="Open log for ' + esc(p.name) + '">' +
    '<h3>' + esc(p.name) + '</h3>' + (meta ? '<div class="meta">' + meta + '</div>' : '') + '</div>' + st +
    '<button type="button" class="pencil" data-edit-plant aria-label="Edit ' + esc(p.name) + '">✎</button></div>' +
    (cactusRest ? '<div class="rest-banner">🌵 Dry rest until 28/03/2027 – little to no water</div>' : '') +
    (p.notes ? '<div class="plant-notes">' + esc(p.notes) + '</div>' : '') +
    '<dl class="lasts">' + QUICK_KINDS.map((k) => '<div><dt>' + kindLabel(k) + '</dt><dd' + (last[k] ? '' : ' class="none"') + '>' + (last[k] ? esc(logDateText(last[k])) : 'Not logged yet') + '</dd></div>').join('') + '</dl>' +
    '<div class="quick">' + QUICK_KINDS.map((k) => '<button type="button" class="qbtn" data-quick="' + k + '"><span aria-hidden="true">' + kindIcon(k) + '</span> ' + kindLabel(k) + '</button>').join('') + '</div>' +
    '<div class="plant-foot"><button type="button" class="link" data-log-other>+ Log another date or note</button>' +
    '<button type="button" class="link" data-open-plant>History (' + n + ') ›</button></div>' +
    '</section>';
}
function renderPlants() {
  const list = plantsIn(plants(), state.section);
  const label = SECTIONS.find((s) => s.key === state.section).label;
  return '<div class="sec-row"><h2>' + label + ' <small class="muted">' + list.length + (list.length === 1 ? ' plant' : ' plants') + '</small></h2>' +
    '<button type="button" class="ghost" data-add-plant>+ Add plant</button></div>' +
    (list.length ? list.map(plantCard).join('') : '<p class="empty">No ' + label.toLowerCase() + ' plants yet. Tap “+ Add plant”.</p>');
}
function renderTabs() {
  $('#tabs').innerHTML = TABS.map((s) => '<button type="button" role="tab" data-section="' + s.key + '" aria-selected="' + (state.section === s.key) + '"><span class="ico" aria-hidden="true">' + s.icon + '</span>' + s.label + '</button>').join('');
  $('#tabs').hidden = false;
}

function plantForm(p) {
  const sec = p?.section || state.section;
  return '<label class="field">Name<input id="p-name" maxlength="' + LIMITS.name + '" value="' + esc(p?.name || '') + '" autocomplete="off"></label>' +
    '<fieldset class="field statuses"><legend>Section</legend><div class="status-opts">' + SECTIONS.map((s) =>
      '<label class="status-opt"><input type="radio" name="section" value="' + s.key + '"' + (sec === s.key ? ' checked' : '') + '><span>' + s.label + '</span></label>').join('') + '</div></fieldset>' +
    '<label class="field">Location / spot <small class="muted">optional</small><input id="p-spot" maxlength="' + LIMITS.spot + '" value="' + esc(p?.spot || '') + '" placeholder="e.g. South-facing window" autocomplete="off"></label>' +
    '<div class="two"><label class="field">Type <small class="muted">optional</small><input id="p-kind" maxlength="' + LIMITS.kind + '" value="' + esc(p?.kind || '') + '" placeholder="e.g. cactus" autocomplete="off"></label>' +
    '<label class="field">Height <small class="muted">optional</small><input id="p-height" maxlength="' + LIMITS.height + '" value="' + esc(p?.height || '') + '" placeholder="e.g. 1.1 m" autocomplete="off"></label></div>' +
    '<label class="field">Species <small class="muted">optional</small><input id="p-species" maxlength="' + LIMITS.species + '" value="' + esc(p?.species || '') + '" autocomplete="off"></label>' +
    '<fieldset class="field statuses"><legend>Status</legend><div class="status-opts">' + STATUSES.map((s) =>
      '<label class="status-opt"><input type="radio" name="status" value="' + s.key + '"' + ((p?.status || 'ok') === s.key ? ' checked' : '') + '><span>' + s.label + '</span></label>').join('') + '</div></fieldset>' +
    '<label class="field">Notes <small class="muted">optional</small><textarea id="p-notes" rows="3" maxlength="' + LIMITS.notes + '">' + esc(p?.notes || '') + '</textarea></label>';
}
function readPlantForm(d) {
  return normalisePlant({
    name: $('#p-name', d).value, section: ($('input[name=section]:checked', d) || {}).value, spot: $('#p-spot', d).value,
    kind: $('#p-kind', d).value, height: $('#p-height', d).value, species: $('#p-species', d).value,
    status: ($('input[name=status]:checked', d) || {}).value, notes: $('#p-notes', d).value,
  });
}
function openPlantEdit(id) {
  const p = id ? plantById(id) : null;
  const d = sheet(head(p ? 'Edit plant' : 'Add plant') + plantForm(p) +
    (p ? '<button type="button" class="link danger" data-remove-plant>Remove this plant</button>' : '') + btns(), async (d) => {
    const patch = readPlantForm(d);
    if (!patch.name) { $('#e-err', d).textContent = 'Please give the plant a name.'; return false; }
    if (p) await be.updatePlant(p.id, patch);
    else {
      const sib = plantsIn(plants(), patch.section);
      await be.addPlant({ ...patch, sort_order: Math.max(0, ...sib.map((x) => x.sort_order || 0)) + 1 });
    }
    if (patch.section !== state.section) setSection(patch.section);
    return 'Saved ' + patch.name;
  });
  const rm = $('[data-remove-plant]', d);
  if (rm) rm.onclick = () => removePlant(p, d);
}
async function removePlant(p, d) {
  const n = logsFor(logs(), p.id).length;
  if (!confirm('Remove ' + p.name + '?' + (n ? ' Its ' + n + ' log ' + (n === 1 ? 'entry' : 'entries') + ' will be removed too.' : ''))) return;
  if (offlineNow()) { toast(errMsg(new Error('offline'))); return; }
  try {
    await be.deletePlant(p.id);
    document.querySelectorAll('dialog[open]').forEach((x) => x.close());
    await refresh().catch(() => {}); toast('Removed ' + p.name);
  } catch (err) { fail(err); }
}

// ---------- logging
async function quickLog(p, kind) {
  if (offlineNow()) { toast(errMsg(new Error('offline'))); return; }
  try {
    const row = await be.addLog({ plant_id: p.id, kind, log_date: localToday(), date_label: null, note: null });
    await refresh().catch(() => {});
    const hint = kind === 'watered' && isCactus(p) && inDryRest(localToday()) ? ' · just a gentle note: cacti are on their dry rest until 28/03/2027' : '';
    toast(kindLabel(kind) + ' – ' + p.name + ' – ' + fmtDate(row.log_date) + hint, async () => {
      await be.deleteLog(row.id); await refresh().catch(() => {}); toast('Undone');
    });
  } catch (err) { fail(err); }
}
function logForm(l, defaultKind) {
  const kind = l?.kind || defaultKind || 'watered';
  return '<fieldset class="field statuses"><legend>What</legend><div class="status-opts kinds">' + LOG_KINDS.map((k) =>
    '<label class="status-opt"><input type="radio" name="kind" value="' + k.key + '"' + (kind === k.key ? ' checked' : '') + '><span>' + k.icon + ' ' + k.label + '</span></label>').join('') + '</div></fieldset>' +
    '<label class="field">Date <small class="muted">dd/mm/yyyy</small><input type="date" id="l-date" value="' + esc(l?.log_date || localToday()) + '"></label>' +
    '<label class="field">Date label <small class="muted">optional – free text shown instead of the date, e.g. Autumn 2026</small><input id="l-label" maxlength="' + LIMITS.date_label + '" value="' + esc(l?.date_label || '') + '" autocomplete="off"></label>' +
    '<label class="field">Note <small class="muted">optional</small><textarea id="l-note" rows="3" maxlength="' + LIMITS.note + '">' + esc(l?.note || '') + '</textarea></label>';
}
function readLogForm(d) {
  return normaliseLog({ kind: ($('input[name=kind]:checked', d) || {}).value, log_date: $('#l-date', d).value, date_label: $('#l-label', d).value, note: $('#l-note', d).value });
}
function openLogEdit(plantId, logId, defaultKind) {
  const p = plantById(plantId); if (!p) return;
  const l = logId ? logs().find((x) => x.id === logId) : null;
  const d = sheet(head((l ? 'Edit log entry' : 'Log') + ' – ' + esc(p.name)) + logForm(l, defaultKind) +
    (l ? '<button type="button" class="link danger" data-remove-log>Delete this entry</button>' : '') + btns(), async (d) => {
    const patch = readLogForm(d);
    if (!patch.log_date) { $('#e-err', d).textContent = 'Please pick a date.'; return false; }
    if (l) { await be.updateLog(l.id, patch); return 'Saved'; }
    const row = await be.addLog({ ...patch, plant_id: p.id });
    return { msg: kindLabel(patch.kind) + ' – ' + p.name + ' – ' + logDateText(row), undo: async () => { await be.deleteLog(row.id); await refresh().catch(() => {}); toast('Undone'); } };
  });
  const rm = $('[data-remove-log]', d);
  if (rm) rm.onclick = async () => {
    if (!confirm('Delete this log entry?')) return;
    try { await be.deleteLog(l.id); d.close(); await refresh().catch(() => {}); if ($('#history').open) openHistory(p.id); toast('Deleted'); } catch (err) { $('#e-err', d).textContent = errMsg(err); }
  };
}

// ---------- history
function openHistory(id) {
  const p = plantById(id); const d = $('#history');
  if (!p) { if (d.open) d.close(); return; }
  const list = logsFor(logs(), p.id);
  const meta = [p.species ? '<i>' + esc(p.species) + '</i>' : '', p.spot ? esc(p.spot) : '', p.height ? esc(p.height) : '', p.status !== 'ok' ? esc(statusLabel(p.status)) : ''].filter(Boolean).join(' · ');
  d.dataset.plant = p.id;
  d.innerHTML = head(esc(p.name)) + (meta ? '<p class="muted small">' + meta + '</p>' : '') + (p.notes ? '<p class="plant-notes">' + esc(p.notes) + '</p>' : '') +
    (isCactus(p) && inDryRest(localToday()) ? '<div class="rest-banner">🌵 Dry rest until 28/03/2027 – little to no water</div>' : '') +
    '<div class="row-btns hist-actions"><button type="button" class="ghost" data-hist-log>+ Add log entry</button><button type="button" class="ghost" data-hist-edit>✎ Edit plant</button></div>' +
    '<h3 class="hist-title">Log history <small class="muted">newest first</small></h3>' +
    (list.length ? '<ul class="hist-list">' + list.map((l) => '<li class="hist-row" data-log="' + l.id + '">' +
      '<div class="h-main"><div><span class="h-kind">' + kindIcon(l.kind) + ' ' + esc(kindLabel(l.kind)) + '</span> <span class="h-date">' + esc(logDateText(l)) + '</span></div>' +
      (l.note && l.note !== l.date_label ? '<div class="h-note">' + esc(l.note) + '</div>' : '') + '</div>' +
      '<button type="button" class="pencil" data-edit-log aria-label="Edit entry">✎</button>' +
      '<button type="button" class="pencil del" data-del-log aria-label="Delete entry">🗑</button></li>').join('') + '</ul>' : '<p class="muted small">Nothing logged yet.</p>') +
    '<button type="button" class="link danger" data-hist-remove>Remove this plant</button>';
  $('[data-close]', d).onclick = () => d.close();
  $('[data-hist-log]', d).onclick = () => openLogEdit(p.id, null, 'note');
  $('[data-hist-edit]', d).onclick = () => openPlantEdit(p.id);
  $('[data-hist-remove]', d).onclick = () => removePlant(p, d);
  d.querySelectorAll('[data-edit-log]').forEach((b) => (b.onclick = () => openLogEdit(p.id, b.closest('[data-log]').dataset.log)));
  d.querySelectorAll('[data-del-log]').forEach((b) => (b.onclick = async () => {
    const lid = b.closest('[data-log]').dataset.log;
    if (!confirm('Delete this log entry?')) return;
    try { await be.deleteLog(lid); await refresh().catch(() => {}); openHistory(p.id); toast('Deleted'); } catch (err) { fail(err); }
  }));
  if (!d.open) d.showModal();
}


// ---------- ad hoc tasks
function taskRow(t, done) {
  const today = localToday();
  const cue = taskCue(t, today);
  const meta = [t.tag ? '<span class="chip c-opt">' + esc(tagLabel(t.tag)) + '</span>' : '',
    t.due_on && !done ? '<span>Due ' + fmtDate(t.due_on) + '</span>' : '',
    cue ? '<span class="chip cue">' + cue + '</span>' : '',
    done ? '<span>Done ' + fmtDate(t.done_on) + '</span>' : ''].filter(Boolean).join(' ');
  return '<li class="task' + (done ? ' is-done' : '') + '" data-task="' + t.id + '">' +
    '<button type="button" class="tick' + (done ? ' done' : '') + '" data-tick-task aria-pressed="' + !!done + '" aria-label="' + (done ? 'Reopen: ' : 'Mark done: ') + esc(t.title) + '">✓</button>' +
    '<div class="body" role="button" tabindex="0" data-edit-task aria-label="Edit ' + esc(t.title) + '"><div class="name">' + esc(t.title) + '</div>' +
    (t.note ? '<div class="detail">' + esc(t.note) + '</div>' : '') + (meta ? '<div class="meta">' + meta + '</div>' : '') + '</div>' +
    '<button type="button" class="pencil" data-edit-task aria-label="Edit ' + esc(t.title) + '">✎</button></li>';
}
function renderTasks() {
  const { open, done } = splitTasks(tasks());
  return '<div class="sec-row"><h2>Ad hoc tasks <small class="muted">' + open.length + ' open</small></h2>' +
    '<button type="button" class="ghost" data-add-task>+ Add task</button></div>' +
    '<p class="muted small tasks-intro">One-off jobs, e.g. from your gardening book or magazine. Tick one off when it’s done.</p>' +
    (open.length ? '<ul class="list tasks">' + open.map((t) => taskRow(t, false)).join('') + '</ul>' : '<p class="empty">No open tasks. Tap “+ Add task” to add one.</p>') +
    (done.length ? '<button type="button" class="done-toggle" data-toggle-done aria-expanded="' + state.doneOpen + '">' + (state.doneOpen ? '▾' : '▸') + ' Done (' + done.length + ')</button>' +
      (state.doneOpen ? '<ul class="list tasks done-list">' + done.map((t) => taskRow(t, true)).join('') + '</ul>' : '') : '');
}
function openTaskEdit(id) {
  const t = id ? tasks().find((x) => x.id === id) : null;
  const d = sheet(head(t ? 'Edit task' : 'Add task') +
    '<label class="field">Task<input id="t-title" maxlength="200" value="' + esc(t?.title || '') + '" placeholder="e.g. Divide the hostas" autocomplete="off"></label>' +
    '<label class="field">Note or source <small class="muted">optional – e.g. book or magazine page</small><textarea id="t-note" rows="2" maxlength="1000">' + esc(t?.note || '') + '</textarea></label>' +
    '<label class="field">Due date <small class="muted">optional – dd/mm/yyyy</small><input type="date" id="t-due" value="' + esc(t?.due_on || '') + '"></label>' +
    '<fieldset class="field statuses"><legend>Tag <small class="muted">optional</small></legend><div class="status-opts">' +
    '<label class="status-opt"><input type="radio" name="tag" value=""' + (!t?.tag ? ' checked' : '') + '><span>None</span></label>' +
    TASK_TAGS.map((g) => '<label class="status-opt"><input type="radio" name="tag" value="' + g.key + '"' + (t?.tag === g.key ? ' checked' : '') + '><span>' + g.label + '</span></label>').join('') + '</div></fieldset>' +
    (t?.done_on ? '<label class="field">Done on <small class="muted">dd/mm/yyyy</small><input type="date" id="t-done" value="' + esc(t.done_on) + '"></label>' : '') +
    (t ? '<button type="button" class="link danger" data-remove-task>Delete this task</button>' : '') + btns(), async (d) => {
    const patch = normaliseTask({ title: $('#t-title', d).value, note: $('#t-note', d).value, due_on: $('#t-due', d).value, tag: ($('input[name=tag]:checked', d) || {}).value });
    if (!patch.title) { $('#e-err', d).textContent = 'Please give the task a title.'; return false; }
    if (t) {
      if (t.done_on) { const dn = $('#t-done', d).value; if (!dn) { $('#e-err', d).textContent = 'Please pick the date it was done, or untick it first.'; return false; } patch.done_on = dn; }
      await be.updateTask(t.id, patch);
    } else await be.addTask(patch);
    return 'Saved';
  });
  const rm = $('[data-remove-task]', d);
  if (rm) rm.onclick = async () => {
    if (!confirm('Delete “' + t.title + '”?')) return;
    try { await be.deleteTask(t.id); d.close(); await refresh().catch(() => {}); toast('Deleted'); } catch (err) { $('#e-err', d).textContent = errMsg(err); }
  };
}
async function tickTask(id) {
  const t = tasks().find((x) => x.id === id); if (!t) return;
  if (offlineNow()) return toast(errMsg(new Error('offline')));
  const was = t.done_on;
  try {
    await be.updateTask(id, { done_on: was ? null : localToday() });
    await refresh().catch(() => {});
    toast(was ? 'Reopened – ' + t.title : 'Done – ' + t.title + ' – ' + fmtDate(localToday()), async () => {
      await be.updateTask(id, { done_on: was || null }); await refresh().catch(() => {}); toast('Undone');
    });
  } catch (err) { fail(err); }
}

// ---------- main render
function setSection(s) { state.section = s; try { localStorage.setItem('plants.section', s); } catch { /* ignore */ } }
function render() {
  header(); renderTabs();
  $('#view').innerHTML = connBanner() + seasonalCard() + (state.section === 'tasks' ? renderTasks() : renderPlants());
  const h = $('#history');
  if (h.open) openHistory(h.dataset.plant);
}

// ---------- sign-in (email code, or the link in the same email)
function renderLogin(msg = '', sentTo = '') {
  header(); $('#account').textContent = ''; $('#tabs').hidden = true;
  $('#view').innerHTML = '<div class="card login"><h2>Sign in</h2><p class="muted">Same account as the Chores app. We’ll email you a sign-in code – no password needed.</p>' +
    '<form id="login"><input type="email" id="email" required placeholder="you@example.com" autocomplete="email" value="' + esc(sentTo) + '"><button class="' + (sentTo ? 'ghost wide' : 'primary') + '">' + (sentTo ? 'Send again' : 'Send sign-in email') + '</button></form>' +
    (sentTo ? '<form id="code-form"><label class="field">Code from the email <input id="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6,10}" maxlength="10" required placeholder="6-digit code"></label>' +
      '<button class="primary wide">Sign in</button></form><p class="muted small">Or open the link in the email on this phone.</p>' : '') +
    '<p class="' + (/Could not|wrong|expired|invalid/i.test(msg) ? 'err' : '') + '">' + esc(msg) + '</p></div>';
  $('#login').onsubmit = async (e) => {
    e.preventDefault(); const email = $('#email').value.trim();
    try { await be.signIn(email); renderLogin('Email sent to ' + email + '.', email); $('#code')?.focus(); } catch (err) { renderLogin('Could not send: ' + err.message, sentTo); }
  };
  const cf = $('#code-form');
  if (cf) cf.onsubmit = async (e) => {
    e.preventDefault(); const code = $('#code').value.replace(/\s+/g, '');
    try { await be.verifyCode(sentTo, code); location.reload(); }
    catch (err) { renderLogin(/expired|invalid/i.test(err.message) ? 'That code is wrong or has expired – check the latest email, or send a new one.' : 'Could not sign in: ' + err.message, sentTo); }
  };
}

// ---------- sheets: edit
function sheet(html, onSubmit) {
  const d = $('#edit-sheet');
  d.innerHTML = '<form id="edit-form" novalidate>' + html + '<p class="err" id="e-err"></p></form>';
  d.querySelectorAll('[data-close]').forEach((b) => (b.onclick = () => d.close()));
  $('#edit-form', d).onsubmit = async (e) => {
    e.preventDefault();
    if (offlineNow()) { $('#e-err', d).textContent = errMsg(new Error('offline')); return; }
    try {
      const res = await onSubmit(d); if (res === false) return; d.close(); await refresh().catch(() => {});
      const h = $('#history'); if (h.open) openHistory(h.dataset.plant);
      if (typeof res === 'string') toast(res); else if (res) toast(res.msg, res.undo);
    } catch (err) { $('#e-err', d).textContent = errMsg(err); }
  };
  if (!d.open) d.showModal();
  return d;
}
const head = (t) => '<div class="sheet-head"><h2>' + t + '</h2><button type="button" class="x" data-close aria-label="Close">✕</button></div>';
const btns = () => '<div class="row-btns"><button type="button" class="ghost" data-close>Cancel</button><button class="primary">Save</button></div>';

// ---------- settings
async function downloadBackup() {
  let db = state.db, note = '';
  try { db = await be.load(); } catch { note = ' (from the copy on this phone – offline)'; }
  const data = { app: 'plant-care', format: 1, exported_at: new Date().toISOString(), account: be.user?.email || null, ...db };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }));
  a.download = 'plants-backup-' + localToday() + '.json'; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  toast('Backup saved: ' + a.download + note);
}
function openSettings() {
  const d = $('#settings');
  d.innerHTML = '<div class="sheet-head"><h2>Settings</h2><button type="button" class="x" data-close aria-label="Close">✕</button></div>' +
    '<h3>Backup</h3><p class="muted small">A file with your plants, logs, seasonal notes and ad hoc tasks.</p>' +
    '<button type="button" class="ghost wide" id="backup" ' + (state.db ? '' : 'disabled') + '>⬇ Download backup</button>' +
    '<h3>Account</h3><p class="muted small">' + (be.kind === 'mock' ? 'Local mock data (this device only).' : 'Signed in as ' + esc(be.user?.email || '')) + '</p>' +
    '<button type="button" class="ghost wide" id="acct">' + (be.kind === 'mock' ? 'Reset mock data' : 'Sign out') + '</button>' +
    '<p class="muted small">Add to Home Screen: iPhone Safari → Share → Add to Home Screen; Android Chrome → ⋮ → Add to Home screen / Install app.</p>';
  $('[data-close]', d).onclick = () => d.close();
  $('#backup', d).onclick = downloadBackup;
  $('#acct', d).onclick = async () => {
    if (be.kind === 'mock') { if (confirm('Reset the local mock data?')) { be.reset(); location.reload(); } return; }
    if (confirm('Sign out on this phone?')) { clearCaches(); await be.signOut().catch(() => {}); location.reload(); }
  };
  if (!d.open) d.showModal();
}

// ---------- events
const view = $('#view');
view.addEventListener('click', async (e) => {
  const b = e.target.closest('button'), ds = b?.dataset || {};
  if (ds.retry !== undefined) return retry();
  if (ds.relogin !== undefined) { clearCaches(); await be.signOut().catch(() => {}); return location.reload(); }
  if (ds.copySql !== undefined) {
    try { const sql = await (await fetch('supabase/setup.sql', { cache: 'no-cache' })).text(); await navigator.clipboard.writeText(sql); toast('Copied – now paste it in the SQL Editor'); }
    catch { window.open('supabase/setup.sql', '_blank'); }
    return;
  }
  if (!state.db) return;
  if (ds.toggleSeasonal !== undefined) { state.seasonalOpen = !state.seasonalOpen; try { localStorage.setItem('plants.seasonal', state.seasonalOpen ? 'open' : 'closed'); } catch { /* ignore */ } return render(); }
  if (ds.addSeasonal !== undefined) return openSeasonal(null);
  const sItem = e.target.closest('[data-seasonal]');
  if (sItem && ds.tickSeasonal !== undefined) {
    const s = seasonal().find((x) => x.id === sItem.dataset.seasonal); if (!s) return;
    if (offlineNow()) return toast(errMsg(new Error('offline')));
    try { await be.updateSeasonal(s.id, { done: !s.done }); await refresh().catch(() => {}); } catch (err) { fail(err); }
    return;
  }
  if (sItem && e.target.closest('[data-edit-seasonal]')) return openSeasonal(sItem.dataset.seasonal);
  if (ds.addPlant !== undefined) return openPlantEdit(null);
  if (ds.addTask !== undefined) return openTaskEdit(null);
  if (ds.toggleDone !== undefined) { state.doneOpen = !state.doneOpen; try { localStorage.setItem('plants.doneTasks', state.doneOpen ? 'open' : 'closed'); } catch { /* ignore */ } return render(); }
  const tItem = e.target.closest('[data-task]');
  if (tItem && ds.tickTask !== undefined) return tickTask(tItem.dataset.task);
  if (tItem && e.target.closest('[data-edit-task]')) return openTaskEdit(tItem.dataset.task);
  const card = e.target.closest('[data-plant]');
  if (!card) return;
  const p = plantById(card.dataset.plant); if (!p) return;
  if (ds.quick) return quickLog(p, ds.quick);
  if (ds.logOther !== undefined) return openLogEdit(p.id, null, 'watered');
  if (ds.editPlant !== undefined) return openPlantEdit(p.id);
  if (e.target.closest('[data-open-plant]')) return openHistory(p.id);
});
view.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[role=button]')) { e.preventDefault(); e.target.click(); } });
$('#tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-section]'); if (!b) return; setSection(b.dataset.section); render(); window.scrollTo(0, 0); });
$('#account').onclick = () => openSettings();

(async () => {
  try {
    const ok = await be.init();
    be.ready = true;
    if (!ok) return renderLogin();
    const cached = readCache();
    if (cached?.db) { state.db = cached.db; state.conn = 'updating'; render(); }
    let rt; be.onChange(() => { clearTimeout(rt); rt = setTimeout(() => refresh().catch(console.error), 400); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden && state.db) refresh().catch(console.error); });
    window.addEventListener('online', () => { if (state.conn) retry(); });
    window.addEventListener('offline', () => { if (state.db && be.kind !== 'mock') { state.conn = 'offline'; render(); } });
    setInterval(() => { if (state.db && localToday() !== state.day && !$('dialog[open]')) refresh().catch(console.error); }, 30000);
    await refresh().catch(console.error);
  } catch (err) { console.error(err); state.conn = connProblem(err); renderUnreachable(); }
  finally {
    if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((r) => r.update()).catch(() => {});
  }
})();
