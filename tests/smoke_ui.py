"""UI smoke test (local mock backend, phone viewport) + screenshots.
usage: (python3 -m http.server 8796 &) ; /workspace/.venv-pw/bin/python tests/smoke_ui.py [base_url]
Pass a live URL to run the same checks against the deployed page (mock backend, so no real data is touched)."""
import sys, os
from playwright.sync_api import sync_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8796/"
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "screenshots")
os.makedirs(OUT, exist_ok=True)
errors, results = [], []
def ok(name, cond): results.append((name, bool(cond))); print(("PASS " if cond else "FAIL ") + name)
def plant(pg, name): return pg.locator(".plant", has=pg.locator("h3", has_text=name)).first
def tap_dialog_button(pg, text):
    pg.once("dialog", lambda d: d.accept() if text else d.dismiss())
HARSH = ["overdue", "missed", "streak", "behind", "guilt"]
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True)
    ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale="en-IE", timezone_id="Europe/Dublin", service_workers="block")
    pg = ctx.new_page()
    pg.on("console", lambda m: m.type == "error" and errors.append(m.text)); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.on("dialog", lambda d: d.accept())
    U = BASE + "?backend=mock&today=2026-12-30"
    pg.goto(U); pg.evaluate("localStorage.clear()"); pg.goto(U); pg.wait_for_selector(".plant")
    ok("title", pg.title() == "Plant Care")
    ok("header date dd/mm/yyyy", "Wednesday 30/12/2026" in pg.inner_text("#today"))
    tabs = pg.locator("#tabs button").all_inner_texts()
    ok("tabs Indoor / Outdoor / Ad hoc tasks", [t.replace("📋", "").strip() for t in tabs][2:] == ["Ad hoc tasks"] and len(tabs) == 3 and tabs[0].endswith("Indoor") and tabs[1].endswith("Outdoor"))
    names = pg.locator(".plant h3").all_inner_texts()
    ok("indoor plants seeded", names == ["Silver torch cactus", "Other cacti", "Spider plants", "Kitchen pothos"])
    st = pg.inner_text(".seasonal")
    ok("seasonal notes at top", "Cacti winter dry rest" in st and st.count("from 28/03/2027") == 3)
    ok("dry rest banner on both cactus cards", pg.locator(".plant .rest-banner").count() == 2)
    ok("pothos struggling chip", "Struggling" in plant(pg, "Kitchen pothos").inner_text())
    ok("silver torch details", "Cleistocactus strausii" in plant(pg, "Silver torch cactus").inner_text() and "1.1 m on 20/11/2026" in plant(pg, "Silver torch cactus").inner_text())
    ok("not logged yet", plant(pg, "Spider plants").inner_text().count("Not logged yet") == 4)
    ok("no harsh wording", not any(w in pg.inner_text("#view").lower() for w in HARSH))
    ok("no horizontal overflow", pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth"))
    pg.screenshot(path=f"{OUT}/indoor.png", full_page=True)

    # quick log + undo
    sp = plant(pg, "Spider plants")
    sp.locator('[data-quick="watered"]').tap(); pg.wait_for_timeout(400)
    ok("quick watered logs today", "30/12/2026" in plant(pg, "Spider plants").locator(".lasts").inner_text())
    ok("undo button in toast", pg.locator("#toast #undo").is_visible())
    pg.locator("#toast #undo").tap(); pg.wait_for_timeout(400)
    ok("undo removes the log", plant(pg, "Spider plants").locator(".lasts").inner_text().count("Not logged yet") == 4)
    sp = plant(pg, "Spider plants")
    for k in ["watered", "fed", "pruned", "repotted"]:
        sp.locator(f'[data-quick="{k}"]').tap(); pg.wait_for_timeout(350)
    ok("all four quick logs", plant(pg, "Spider plants").locator(".lasts").inner_text().count("30/12/2026") == 4)

    # cactus watered hint, not blocked
    plant(pg, "Silver torch cactus").locator('[data-quick="watered"]').tap(); pg.wait_for_timeout(400)
    tt = pg.inner_text("#toast")
    ok("gentle dry-rest hint when watering a cactus", "dry rest" in tt and "28/03/2027" in tt)
    ok("watering not blocked", "30/12/2026" in plant(pg, "Silver torch cactus").locator(".lasts").inner_text())

    # custom date + note
    plant(pg, "Kitchen pothos").locator("[data-log-other]").tap(); pg.wait_for_selector("#l-date")
    ok("log sheet dd/mm/yyyy hint", "dd/mm/yyyy" in pg.inner_text("#edit-sheet"))
    pg.locator('input[name=kind][value=fed]').check(force=True)
    pg.fill("#l-date", "2026-12-20"); pg.fill("#l-note", "Half strength feed")
    pg.locator("#edit-sheet button.primary").tap(); pg.wait_for_timeout(500)
    ok("custom-date log saved", "20/12/2026" in plant(pg, "Kitchen pothos").locator(".lasts").inner_text())

    # history edit / delete
    plant(pg, "Kitchen pothos").locator(".plant-title").tap(); pg.wait_for_selector("#history[open]")
    h = pg.inner_text("#history")
    ok("history shows entry with note", "Fed" in h and "20/12/2026" in h and "Half strength feed" in h)
    pg.screenshot(path=f"{OUT}/history.png")
    pg.locator("#history [data-edit-log]").first.tap(); pg.wait_for_selector("#l-note")
    pg.fill("#l-note", "Light feed"); pg.locator("#edit-sheet button.primary").tap(); pg.wait_for_timeout(500)
    ok("history entry edited", "Light feed" in pg.inner_text("#history"))
    pg.locator("#history [data-del-log]").first.tap(); pg.wait_for_timeout(500)
    ok("history entry deleted", "Nothing logged yet" in pg.inner_text("#history"))
    pg.locator("#history [data-close]").tap(); pg.wait_for_timeout(200)

    # add / edit plant
    pg.locator("[data-add-plant]").tap(); pg.wait_for_selector("#p-name")
    pg.fill("#p-name", "Test fern"); pg.fill("#p-kind", "fern"); pg.fill("#p-spot", "Hall")
    pg.locator("#edit-sheet button.primary").tap(); pg.wait_for_timeout(500)
    ok("plant added", "Test fern" in pg.locator(".plant h3").all_inner_texts())
    plant(pg, "Test fern").locator("[data-edit-plant]").tap(); pg.wait_for_selector("#p-name")
    pg.fill("#p-name", "Boston fern"); pg.locator('input[name=status][value=thriving]').check(force=True)
    pg.locator('input[name=section][value=outdoor]').check(force=True)
    pg.locator("#edit-sheet button.primary").tap(); pg.wait_for_timeout(500)
    ok("plant edited and moved to Outdoor", "Boston fern" in pg.locator(".plant h3").all_inner_texts() and "Thriving" in plant(pg, "Boston fern").inner_text())

    # outdoor tab
    pg.locator('#tabs [data-section="outdoor"]').tap(); pg.wait_for_timeout(300)
    names = pg.locator(".plant h3").all_inner_texts()
    ok("outdoor plants seeded", names[:3] == ["Balcony plants", "Front pots", "Horse chestnut (conker)"])
    ok("no dry rest banner outdoors", pg.locator(".plant .rest-banner").count() == 0)
    pg.screenshot(path=f"{OUT}/outdoor.png", full_page=True)
    plant(pg, "Horse chestnut (conker)").locator(".plant-title").tap(); pg.wait_for_selector("#history[open]")
    h = pg.inner_text("#history")
    ok("conker planted entry reads Autumn 2026", "Planted" in h and "Autumn 2026" in h and "planted in pot outdoors" in h and "01/10/2026" not in h)
    pg.locator("#history [data-close]").tap()

    # remove plant with confirmation
    plant(pg, "Boston fern").locator("[data-edit-plant]").tap(); pg.wait_for_selector("[data-remove-plant]")
    pg.locator("[data-remove-plant]").tap(); pg.wait_for_timeout(500)
    ok("plant removed", "Boston fern" not in pg.locator(".plant h3").all_inner_texts())

    # seasonal tick + persisted after reload
    pg.locator(".seasonal-item").nth(1).locator("[data-tick-seasonal]").tap(); pg.wait_for_timeout(400)
    ok("seasonal tick", "is-done" in pg.locator(".seasonal-item").nth(1).get_attribute("class"))
    pg.reload(); pg.wait_for_selector(".plant")
    ok("seasonal tick persists", "is-done" in pg.locator(".seasonal-item").nth(1).get_attribute("class"))
    ok("outdoor tab remembered", pg.locator('#tabs [data-section="outdoor"]').get_attribute("aria-selected") == "true")
    pg.locator(".seasonal-item").nth(1).locator("[data-edit-seasonal]").tap(); pg.wait_for_selector("#s-title")
    pg.fill("#s-title", "Spring refresh: prune lightly"); pg.locator("#edit-sheet button.primary").tap(); pg.wait_for_timeout(400)
    ok("seasonal note edited", "Spring refresh: prune lightly" in pg.inner_text(".seasonal"))


    # ---- ad hoc tasks
    pg.locator('#tabs [data-section="tasks"]').tap(); pg.wait_for_timeout(300)
    ok("ad hoc tasks starts empty", "No open tasks" in pg.inner_text("#view") and pg.locator(".task").count() == 0)
    def add_task(title, note="", due="", tag=""):
        pg.locator("[data-add-task]").tap(); pg.wait_for_selector("#t-title")
        pg.fill("#t-title", title)
        if note: pg.fill("#t-note", note)
        if due: pg.fill("#t-due", due)
        pg.locator(f'input[name=tag][value="{tag}"]').check(force=True)
        pg.locator("#edit-sheet button.primary").tap(); pg.wait_for_timeout(400)
    pg.locator("[data-add-task]").tap(); pg.wait_for_selector("#t-title")
    ok("task sheet dd/mm/yyyy hint", "dd/mm/yyyy" in pg.inner_text("#edit-sheet"))
    pg.locator("#edit-sheet button.primary").tap(); pg.wait_for_timeout(300)
    ok("title required", "Please give the task a title" in pg.inner_text("#edit-sheet") and pg.locator("#edit-sheet").evaluate("d => d.open"))
    pg.locator("#edit-sheet [data-close]").first.tap(); pg.wait_for_timeout(200)
    add_task("Sow sweet peas", "Magazine, page 12", "", "outdoor")
    add_task("Repot the fern", "", "2027-01-20", "indoor")
    add_task("Sharpen secateurs", "", "2027-01-03", "general")
    add_task("Order compost", "", "2026-12-28")
    titles = pg.locator(".tasks:not(.done-list) .task .name").all_inner_texts()
    ok("open tasks: soonest due first, undated after", titles == ["Order compost", "Sharpen secateurs", "Repot the fern", "Sow sweet peas"])
    row = lambda t: pg.locator(".task", has=pg.locator(".name", has_text=t)).first
    ok("past due cue (muted)", "past due" in row("Order compost").inner_text() and "Due 28/12/2026" in row("Order compost").inner_text())
    ok("due soon cue", "due soon" in row("Sharpen secateurs").inner_text())
    ok("later due: no cue", "due soon" not in row("Repot the fern").inner_text() and "past due" not in row("Repot the fern").inner_text())
    ok("note/source and tag shown", "Magazine, page 12" in row("Sow sweet peas").inner_text() and "Outdoor" in row("Sow sweet peas").inner_text())
    ok("no harsh red on tasks", pg.locator(".task .c-over, .task .c-crit").count() == 0)
    pg.screenshot(path=f"{OUT}/tasks.png", full_page=True)
    # tick off -> done today, undo
    row("Sharpen secateurs").locator("[data-tick-task]").tap(); pg.wait_for_timeout(400)
    ok("tick records today", "Done – Sharpen secateurs – 30/12/2026" in pg.inner_text("#toast"))
    ok("ticked task leaves open list", "Sharpen secateurs" not in pg.locator(".tasks:not(.done-list) .task .name").all_inner_texts())
    pg.locator("#toast #undo").tap(); pg.wait_for_timeout(400)
    ok("undo reopens task", "Sharpen secateurs" in pg.locator(".tasks:not(.done-list) .task .name").all_inner_texts())
    row("Sharpen secateurs").locator("[data-tick-task]").tap(); pg.wait_for_timeout(400)
    ok("done list collapsed by default", "Done (1)" in pg.inner_text("#view") and pg.locator(".done-list").count() == 0)
    pg.wait_for_selector("#toast", state="hidden", timeout=10000)
    pg.locator("[data-toggle-done]").tap(); pg.wait_for_timeout(200)
    ok("done list shows done date", "Done 30/12/2026" in pg.locator(".done-list").inner_text())
    # edit done date
    pg.locator(".done-list .task .pencil").first.tap(); pg.wait_for_selector("#t-done")
    pg.fill("#t-done", "2026-12-29"); pg.locator("#edit-sheet button.primary").tap(); pg.wait_for_timeout(400)
    ok("done date editable", "Done 29/12/2026" in pg.locator(".done-list").inner_text())
    # edit open task
    row("Sow sweet peas").locator(".pencil").tap(); pg.wait_for_selector("#t-title")
    pg.fill("#t-title", "Sow sweet peas in pots"); pg.fill("#t-due", "2027-02-01")
    pg.locator("#edit-sheet button.primary").tap(); pg.wait_for_timeout(400)
    ok("task edited", "Due 01/02/2027" in row("Sow sweet peas in pots").inner_text())
    pg.reload(); pg.wait_for_selector(".tasks, .empty")
    ok("tasks persist after reload", "Sow sweet peas in pots" in pg.inner_text("#view") and pg.locator('#tabs [data-section="tasks"]').get_attribute("aria-selected") == "true")
    # delete
    row("Order compost").locator(".pencil").tap(); pg.wait_for_selector("[data-remove-task]")
    pg.locator("[data-remove-task]").tap(); pg.wait_for_timeout(400)
    ok("task deleted", pg.locator(".task .name", has_text="Order compost").count() == 0)
    pg.screenshot(path=f"{OUT}/tasks-done.png", full_page=True)
    ok("no horizontal overflow on tasks", pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth"))

    # after dry rest ends
    pg.goto(BASE + "?backend=mock&today=2027-03-28"); pg.wait_for_selector("#tabs button")
    pg.locator('#tabs [data-section="indoor"]').tap(); pg.wait_for_selector(".plant")
    pg.locator('#tabs [data-section="indoor"]').tap(); pg.wait_for_timeout(300)
    ok("dry rest banner gone from 28/03/2027", pg.locator(".plant .rest-banner").count() == 0)

    # settings
    pg.locator("#account").tap(); pg.wait_for_selector("#settings[open]")
    s = pg.inner_text("#settings")
    ok("settings has backup + reset + home screen hint", "Download backup" in s and "Add to Home Screen" in s)
    pg.screenshot(path=f"{OUT}/settings.png")
    ok("no page errors", not errors)
    if errors: print(errors)
    b.close()
fails = [n for n, c in results if not c]
print(f"{len(results) - len(fails)}/{len(results)} passed" + (f"; FAILED: {fails}" if fails else ""))
sys.exit(1 if fails else 0)
