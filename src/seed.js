// Starting plants, the conker log entry and the seasonal notes. Added on first sign-in if the account has no plants yet.
// (The same rows are seeded for the owner in supabase/setup.sql, with fixed ids.)
export const PLANT_SEED = [
  { key: 'silver_torch', section: 'indoor', name: 'Silver torch cactus', species: 'Cleistocactus strausii', spot: 'South-facing window', kind: 'cactus', status: 'ok', height: '1.1 m on 20/11/2026', notes: null, sort_order: 1 },
  { key: 'other_cacti', section: 'indoor', name: 'Other cacti', species: null, spot: 'South-facing', kind: 'cactus', status: 'ok', height: null, notes: 'Group entry – edit as you like.', sort_order: 2 },
  { key: 'spider', section: 'indoor', name: 'Spider plants', species: null, spot: null, kind: 'spider plant', status: 'ok', height: null, notes: 'Group entry – edit as you like.', sort_order: 3 },
  { key: 'pothos', section: 'indoor', name: 'Kitchen pothos', species: null, spot: 'Kitchen', kind: 'pothos', status: 'struggling', height: null, notes: 'May be dead — replace in spring if so', sort_order: 4 },
  { key: 'balcony', section: 'outdoor', name: 'Balcony plants', species: null, spot: 'Balcony', kind: 'group', status: 'ok', height: null, notes: 'Group entry – edit as you like.', sort_order: 1 },
  { key: 'front_pots', section: 'outdoor', name: 'Front pots', species: null, spot: 'Front of house', kind: 'group', status: 'ok', height: null, notes: 'Group entry – edit as you like.', sort_order: 2 },
  { key: 'conker', section: 'outdoor', name: 'Horse chestnut (conker)', species: null, spot: 'In a pot, outdoors', kind: 'tree', status: 'ok', height: null, notes: 'Planted autumn 2026', sort_order: 3 },
];
export const LOG_SEED = [
  { plant: 'conker', kind: 'planted', log_date: '2026-10-01', date_label: 'Autumn 2026', note: 'Autumn 2026 — planted in pot outdoors' },
];
export const SEASONAL_SEED = [
  { title: 'Cacti winter dry rest', detail: 'Cacti winter dry rest — little to no water until the clocks go forward on 28/03/2027.', starts_on: null, ends_on: null, done: false, sort_order: 1 },
  { title: 'Spring refresh: prune', detail: 'Prune as needed.', starts_on: '2027-03-28', ends_on: null, done: false, sort_order: 2 },
  { title: 'Spring refresh: replace anything dead', detail: 'Replace anything dead, e.g. the kitchen pothos if it hasn’t recovered.', starts_on: '2027-03-28', ends_on: null, done: false, sort_order: 3 },
  { title: 'Spring refresh: arrange for summer', detail: 'Arrange things for summer.', starts_on: '2027-03-28', ends_on: null, done: false, sort_order: 4 },
];
