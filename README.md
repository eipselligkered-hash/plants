# Plant Care

A small, calm, mobile-friendly checklist for Derek's plants: <https://eipselligkered-hash.github.io/plants/>

Same setup as the Travel 2027 and Social Plans apps: static files on GitHub Pages, data in the Chores Supabase project (`rwbiizjwvyssdyxjuqan`), same sign-in (emailed 6-digit code). The saved sign-in uses its own key (`plants-auth`), so signing in or out here doesn't affect the other apps.

## Tabs
- **Indoor** / **Outdoor**: one card per plant. Quick buttons **Watered**, **Fed**, **Pruned**, **Repotted** log today (Irish time) with Undo. **+ Log another date or note** picks another date, a note, or a free **Note** entry. Each card shows the last date for each action. Tap a plant's name to see its full log history (newest first) and edit or delete entries. ✎ edits a plant (name, section, spot, type, species, height, status, notes); **Remove this plant** asks for confirmation and removes its log too.
- **Ad hoc tasks**: one-off jobs, e.g. from a gardening book or magazine. Title (required), optional note/source, optional due date, optional tag (Indoor / Outdoor / General). Open tasks come first, soonest due first, undated after. Ticking records today's date (editable, with Undo). Done tasks sit in a collapsible **Done** list with the done date. Gentle muted "due soon" / "past due" labels only.
- **Seasonal notes** card at the top: tickable notes, editable, with optional from/until dates.

Cactus plants show a calm "Dry rest until 28/03/2027" banner until 28/03/2027. Tapping **Watered** on a cactus during the rest still logs it, with a gentle reminder.

## Files
- `index.html`, `styles.css`, `config.js` (Supabase URL + public anon key; never the service key)
- `src/app.js` UI, `src/data.js` Supabase/mock data layer, `src/logic.js` pure helpers, `src/seed.js` starting data for new accounts
- `sw.js` offline shell, `manifest.webmanifest` + `icons/` for Add to Home Screen
- `supabase/setup.sql` tables, RLS and starting rows (already applied)

## Database
`plant_plants`, `plant_logs`, `plant_seasonal`, `plant_tasks`. Row-level security: owner only (`owner_id = (select auth.uid())`); `anon` has no access.

## Tests
```
python3 -m http.server 8796 &
/workspace/.venv-pw/bin/python tests/smoke_ui.py            # local, mock backend
/workspace/.venv-pw/bin/python tests/smoke_ui.py https://eipselligkered-hash.github.io/plants/
```
Add `?backend=mock` to use local mock data (this device only).
