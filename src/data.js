// Data layer: MockBackend (localStorage, this device only) and SupabaseBackend (vendored supabase-js, email code / link, RLS).
// Both expose: init(), user, signIn(email), verifyCode(email, code), signOut(), load() -> { [table]: rows },
//   addPlant(row) -> row, updatePlant(id, patch), deletePlant(id),
//   addLog(row) -> row, updateLog(id, patch), deleteLog(id),
//   addSeasonal(row) -> row, updateSeasonal(id, patch), deleteSeasonal(id),
//   addTask(row) -> row, updateTask(id, patch), deleteTask(id), seedAll(), onChange(cb)
import { PLANT_SEED, LOG_SEED, SEASONAL_SEED } from './seed.js?v=1';
export const T = { plants: 'plant_plants', logs: 'plant_logs', seasonal: 'plant_seasonal', tasks: 'plant_tasks' };
export const TABLES = Object.values(T);
export const isMissingTable = (err) => err?.code === 'PGRST205' || err?.code === '42P01' || /could not find the table|does not exist/i.test(String(err?.message || ''));
const AUTH_KEY = 'plants-auth';
const now = () => new Date().toISOString();
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Math.random().toString(36).slice(2) + Date.now());

// First sign-in on a new account: add the starting plants, the conker log entry and the seasonal notes,
// only if the account has no plants and no seasonal notes yet (so nothing already saved is ever touched).
export async function seedIfEmpty(be, db) {
  if ((db[T.plants] || []).length || (db[T.seasonal] || []).length) return false;
  await be.seedAll();
  return true;
}

export class MockBackend {
  constructor(key = 'plants.mock.v1') { this.key = key; this.kind = 'mock'; this.user = { email: 'local mock (this device only)' }; this.cbs = []; }
  async init() {
    try { this.db = JSON.parse(localStorage.getItem(this.key) || 'null'); } catch { this.db = null; }
    this.db ||= Object.fromEntries(TABLES.map((t) => [t, []]));
    this.save();
    window.addEventListener('storage', (e) => { if (e.key === this.key && e.newValue) { this.db = JSON.parse(e.newValue); this.cbs.forEach((f) => f()); } });
    return true;
  }
  save() { localStorage.setItem(this.key, JSON.stringify(this.db)); }
  async signIn() {} async verifyCode() {} async signOut() {}
  async load() { return structuredClone(this.db); }
  add(table, row) { const r = { id: uid(), created_at: now(), updated_at: now(), ...structuredClone(row) }; this.db[table].push(r); this.save(); return structuredClone(r); }
  upd(table, id, patch) { const r = this.db[table].find((x) => x.id === id); if (r) Object.assign(r, structuredClone(patch), { updated_at: now() }); this.save(); return structuredClone(r); }
  del(table, id) { this.db[table] = this.db[table].filter((x) => x.id !== id); this.save(); }
  async addPlant(row) { return this.add(T.plants, { status: 'ok', sort_order: 0, ...row }); }
  async updatePlant(id, patch) { return this.upd(T.plants, id, patch); }
  async deletePlant(id) { this.del(T.plants, id); this.db[T.logs] = this.db[T.logs].filter((l) => l.plant_id !== id); this.save(); }
  async addLog(row) { return this.add(T.logs, { date_label: null, note: null, ...row }); }
  async updateLog(id, patch) { return this.upd(T.logs, id, patch); }
  async deleteLog(id) { this.del(T.logs, id); }
  async addSeasonal(row) { return this.add(T.seasonal, { done: false, sort_order: 0, starts_on: null, ends_on: null, detail: null, ...row }); }
  async updateSeasonal(id, patch) { return this.upd(T.seasonal, id, patch); }
  async deleteSeasonal(id) { this.del(T.seasonal, id); }
  async addTask(row) { return this.add(T.tasks, { note: null, due_on: null, tag: null, done_on: null, ...row }); }
  async updateTask(id, patch) { return this.upd(T.tasks, id, patch); }
  async deleteTask(id) { this.del(T.tasks, id); }
  async seedAll() {
    const ids = {};
    for (const { key, ...p } of PLANT_SEED) ids[key] = this.add(T.plants, p).id;
    for (const { plant, ...l } of LOG_SEED) this.add(T.logs, { ...l, plant_id: ids[plant] });
    for (const s of SEASONAL_SEED) this.add(T.seasonal, s);
  }
  onChange(cb) { this.cbs.push(cb); }
  reset() { localStorage.removeItem(this.key); }
}

export class SupabaseBackend {
  constructor(url, anonKey) { this.url = url; this.anonKey = anonKey; this.kind = 'supabase'; this.user = null; }
  async init() {
    const { createClient } = await loadSupabase();
    // own storage key, so signing in or out here doesn't affect the other apps on the same site
    this.sb = createClient(this.url, this.anonKey, { auth: { persistSession: true, detectSessionInUrl: true, flowType: 'pkce', storageKey: AUTH_KEY } });
    const h = new URLSearchParams(location.hash.slice(1));
    if (h.get('access_token') && h.get('refresh_token')) {
      await this.sb.auth.setSession({ access_token: h.get('access_token'), refresh_token: h.get('refresh_token') });
      history.replaceState(null, '', location.pathname + location.search);
    }
    const { data, error } = await this.sb.auth.getSession();
    this.user = data.session?.user || null;
    if (!this.user && error) this.user = savedSessionUser();
    this.sb.auth.onAuthStateChange((_e, s) => { const was = !!this.user; this.user = s?.user || null; if (was !== !!this.user) location.reload(); });
    return !!this.user;
  }
  async signIn(email) {
    const { error } = await this.sb.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin + location.pathname, shouldCreateUser: false } });
    if (error) throw error;
  }
  async verifyCode(email, token) { const { error } = await this.sb.auth.verifyOtp({ email, token, type: 'email' }); if (error) throw error; }
  async signOut() { await this.sb.auth.signOut(); }
  async q(p) { const { data, error } = await p; if (error) throw error; return data; }
  async load() {
    const [plants, logs, seasonal, tasks] = await Promise.all([
      this.q(this.sb.from(T.plants).select('*').order('sort_order').order('created_at')),
      this.q(this.sb.from(T.logs).select('*').order('log_date', { ascending: false }).order('created_at', { ascending: false })),
      this.q(this.sb.from(T.seasonal).select('*').order('sort_order').order('created_at')),
      this.q(this.sb.from(T.tasks).select('*').order('created_at')),
    ]);
    return { [T.plants]: plants, [T.logs]: logs, [T.seasonal]: seasonal, [T.tasks]: tasks };
  }
  ins(table, row) { return this.q(this.sb.from(table).insert({ ...row, owner_id: this.user?.id }).select().single()); }
  up(table, id, patch) { return this.q(this.sb.from(table).update(patch).eq('id', id).select().maybeSingle()); }
  rm(table, id) { return this.q(this.sb.from(table).delete().eq('id', id)); }
  async addPlant(row) { return this.ins(T.plants, row); }
  async updatePlant(id, patch) { return this.up(T.plants, id, patch); }
  async deletePlant(id) { return this.rm(T.plants, id); }
  async addLog(row) { return this.ins(T.logs, row); }
  async updateLog(id, patch) { return this.up(T.logs, id, patch); }
  async deleteLog(id) { return this.rm(T.logs, id); }
  async addSeasonal(row) { return this.ins(T.seasonal, row); }
  async updateSeasonal(id, patch) { return this.up(T.seasonal, id, patch); }
  async deleteSeasonal(id) { return this.rm(T.seasonal, id); }
  async addTask(row) { return this.ins(T.tasks, row); }
  async updateTask(id, patch) { return this.up(T.tasks, id, patch); }
  async deleteTask(id) { return this.rm(T.tasks, id); }
  async seedAll() {
    const ids = {};
    for (const { key, ...p } of PLANT_SEED) ids[key] = (await this.ins(T.plants, p)).id;
    for (const { plant, ...l } of LOG_SEED) await this.ins(T.logs, { ...l, plant_id: ids[plant] });
    for (const s of SEASONAL_SEED) await this.ins(T.seasonal, s);
  }
  onChange(cb) {
    const ch = this.sb.channel('plant-care');
    TABLES.forEach((table) => ch.on('postgres_changes', { event: '*', schema: 'public', table }, () => cb()));
    ch.subscribe();
  }
}

function loadSupabase() {
  if (window.supabase?.createClient) return Promise.resolve(window.supabase);
  return new Promise((ok, ko) => {
    const s = document.createElement('script'); s.src = new URL('../vendor/supabase.js?v=1', import.meta.url).href;
    s.onload = () => (window.supabase?.createClient ? ok(window.supabase) : ko(new Error('supabase-js did not load')));
    s.onerror = () => ko(new Error('Could not load supabase-js (offline?)'));
    document.head.appendChild(s);
  });
}
function savedSessionUser() {
  try { const v = JSON.parse(localStorage.getItem(AUTH_KEY) || 'null'); return v?.user || v?.currentSession?.user || null; } catch { return null; }
}

export function makeBackend(cfg = window.PC_CONFIG || {}) {
  const filled = cfg.supabaseUrl && !cfg.supabaseUrl.includes('YOUR-') && cfg.supabaseAnonKey && !cfg.supabaseAnonKey.includes('YOUR-');
  const mode = new URLSearchParams(location.search).get('backend') || cfg.backend || 'auto';
  if (mode === 'supabase' || (mode === 'auto' && filled)) return new SupabaseBackend(cfg.supabaseUrl, cfg.supabaseAnonKey);
  return new MockBackend();
}
