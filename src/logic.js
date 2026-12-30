// Pure helpers (no DOM) - tested in tests/logic.test.js
export const TZ = 'Europe/Dublin';
export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
// Cacti winter dry rest lasts until the clocks go forward on 28/03/2027.
export const DRY_REST_END = '2027-03-28';
export const SECTIONS = [
  { key: 'indoor', label: 'Indoor', icon: '🪴' },
  { key: 'outdoor', label: 'Outdoor', icon: '🌿' },
];
// The bottom tabs: the two plant sections plus ad hoc tasks.
export const TABS = [...SECTIONS, { key: 'tasks', label: 'Ad hoc tasks', icon: '📋' }];
export const TASK_TAGS = [
  { key: 'indoor', label: 'Indoor' },
  { key: 'outdoor', label: 'Outdoor' },
  { key: 'general', label: 'General' },
];
export const isTag = (t) => TASK_TAGS.some((x) => x.key === t);
export const tagLabel = (t) => (TASK_TAGS.find((x) => x.key === t) || { label: '' }).label;
export const LIMITS_TASK = { title: 200, note: 1000 };
export const STATUSES = [
  { key: 'thriving', label: 'Thriving' },
  { key: 'ok', label: 'OK' },
  { key: 'struggling', label: 'Struggling' },
  { key: 'dead', label: 'Dead – replace' },
];
export const LOG_KINDS = [
  { key: 'watered', label: 'Watered', icon: '💧' },
  { key: 'fed', label: 'Fed', icon: '🌱' },
  { key: 'pruned', label: 'Pruned', icon: '✂️' },
  { key: 'repotted', label: 'Repotted', icon: '🪴' },
  { key: 'note', label: 'Note', icon: '📝' },
  { key: 'planted', label: 'Planted', icon: '🌰' },
];
export const QUICK_KINDS = ['watered', 'fed', 'pruned', 'repotted'];
export const LIMITS = { name: 120, species: 120, spot: 120, kind: 60, height: 60, notes: 1500, note: 1000, date_label: 60, title: 160, detail: 1000 };
export const isStatus = (s) => STATUSES.some((x) => x.key === s);
export const statusLabel = (s) => (STATUSES.find((x) => x.key === s) || STATUSES[1]).label;
export const isLogKind = (k) => LOG_KINDS.some((x) => x.key === k);
export const kindLabel = (k) => (LOG_KINDS.find((x) => x.key === k) || { label: k }).label;
export const kindIcon = (k) => (LOG_KINDS.find((x) => x.key === k) || { icon: '' }).icon;
export const isSection = (s) => SECTIONS.some((x) => x.key === s);

const pad = (n) => String(n).padStart(2, '0');
const parse = (iso) => { const [y, m, d] = iso.slice(0, 10).split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
// today's date (YYYY-MM-DD) in Ireland, whatever the phone's own time zone is set to
export function dublinToday(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}
export function fmtDate(isoStr, { long = false } = {}) {
  if (!isoStr) return '';
  const d = parse(isoStr), s = `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
  return long ? `${DAYS[d.getUTCDay()]} ${s}` : s;
}
export const isIsoDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(parse(s).getTime());
const clean = (v) => (v == null ? '' : String(v).trim());

// A cactus: kind or name mentions cactus / cacti.
export const isCactus = (p) => /cact(us|i)/i.test(`${p?.kind || ''} ${p?.name || ''} ${p?.species || ''}`);
export const inDryRest = (today) => today < DRY_REST_END;

// Plants of one section, in sort order then name.
export function plantsIn(plants, section) {
  return (plants || []).filter((p) => p.section === section)
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || clean(a.name).localeCompare(clean(b.name)) || String(a.created_at || '').localeCompare(String(b.created_at || '')));
}
// Newest first: by log date, then by when it was recorded.
export function logsFor(logs, plantId) {
  return (logs || []).filter((l) => l.plant_id === plantId)
    .sort((a, b) => String(b.log_date).localeCompare(String(a.log_date)) || String(b.created_at || '').localeCompare(String(a.created_at || '')));
}
// Latest date for each quick kind, or null.
export function lastDates(logs, plantId) {
  const out = {};
  for (const k of QUICK_KINDS) out[k] = null;
  for (const l of logsFor(logs, plantId)) if (l.kind in out && !out[l.kind]) out[l.kind] = l;
  return out;
}
// How a log entry's date reads: the free-text label if there is one (e.g. "Autumn 2026"), otherwise dd/mm/yyyy.
export const logDateText = (l) => clean(l?.date_label) || fmtDate(l?.log_date);

export function normalisePlant(input) {
  const t = (v, max) => { const s = clean(v).slice(0, max); return s || null; };
  return {
    name: clean(input.name).slice(0, LIMITS.name),
    section: isSection(input.section) ? input.section : 'indoor',
    species: t(input.species, LIMITS.species),
    spot: t(input.spot, LIMITS.spot),
    kind: t(input.kind, LIMITS.kind),
    height: t(input.height, LIMITS.height),
    notes: t(input.notes, LIMITS.notes),
    status: isStatus(input.status) ? input.status : 'ok',
  };
}
export function normaliseLog(input) {
  const t = (v, max) => { const s = clean(v).slice(0, max); return s || null; };
  return {
    kind: isLogKind(input.kind) ? input.kind : 'note',
    log_date: isIsoDate(input.log_date) ? input.log_date : null,
    date_label: t(input.date_label, LIMITS.date_label),
    note: t(input.note, LIMITS.note),
  };
}
export function normaliseSeasonal(input) {
  const t = (v, max) => { const s = clean(v).slice(0, max); return s || null; };
  return {
    title: clean(input.title).slice(0, LIMITS.title),
    detail: t(input.detail, LIMITS.detail),
    starts_on: isIsoDate(input.starts_on) ? input.starts_on : null,
    ends_on: isIsoDate(input.ends_on) ? input.ends_on : null,
  };
}
export const sortSeasonal = (rows) => (rows || []).slice().sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || String(a.created_at || '').localeCompare(String(b.created_at || '')));
// Small calm label for a seasonal item's timing.
export function seasonalWhen(s, today) {
  if (s.starts_on && today < s.starts_on) return 'from ' + fmtDate(s.starts_on);
  if (s.ends_on && today <= s.ends_on) return 'until ' + fmtDate(s.ends_on);
  return '';
}

const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / 86400000);
// Open tasks first: soonest due first, undated after (oldest added first). Done tasks: most recently done first.
export function splitTasks(rows) {
  const all = rows || [];
  const open = all.filter((t) => !t.done_on).sort((a, b) => {
    if (!!a.due_on !== !!b.due_on) return a.due_on ? -1 : 1;
    if (a.due_on && b.due_on && a.due_on !== b.due_on) return String(a.due_on).localeCompare(String(b.due_on));
    return String(a.created_at || '').localeCompare(String(b.created_at || ''));
  });
  const done = all.filter((t) => t.done_on).sort((a, b) => String(b.done_on).localeCompare(String(a.done_on)) || String(b.updated_at || '').localeCompare(String(a.updated_at || '')));
  return { open, done };
}
// Calm cue for an open task with a due date: '' | 'due soon' (within 7 days, including today) | 'past due'.
export function taskCue(t, today) {
  if (!t?.due_on || t.done_on) return '';
  const d = daysBetween(today, t.due_on);
  if (d < 0) return 'past due';
  if (d <= 7) return 'due soon';
  return '';
}
export function normaliseTask(input) {
  const t = (v, max) => { const s = clean(v).slice(0, max); return s || null; };
  return {
    title: clean(input.title).slice(0, LIMITS_TASK.title),
    note: t(input.note, LIMITS_TASK.note),
    due_on: isIsoDate(input.due_on) ? input.due_on : null,
    tag: isTag(input.tag) ? input.tag : null,
    done_on: isIsoDate(input.done_on) ? input.done_on : null,
  };
}
