# Run: 2026-12-30 third run (open the target page right after sign-in).
# Records the Meta App Review screencasts as real, continuous browser video.
#
# Why: Meta rejects "a montage of static screenshots". Playwright records every frame
# of the browser while a script uses the console at human speed, so the reviewer sees
# the sign-in, each click and the result as one continuous recording.
#
# What it touches: only the Meta sandbox ad account (no real ads, no money) and our own
# test Page. It never opens pages that list client accounts. The sign-in e-mail is
# masked on screen and the password field is a normal password box.
# Videos are encrypted before they leave the runner (see the workflow).
import os, sys, time
from urllib.parse import quote
from playwright.sync_api import sync_playwright

BASE = "https://app.ur-team.com"
SANDBOX = "1672393597699830"   # Meta sandbox ad account used for App Review
PAGE_ID = "1606229362564228"   # our own test Page "UrTeam"
W, H = 1440, 810
OUT = sys.argv[1] if len(sys.argv) > 1 else "out"
EMAIL = os.environ["CONSOLE_EMAIL"]
PASSWORD = os.environ["CONSOLE_PASSWORD"]
STAMP = time.strftime("%m%d-%H%M")

OVERLAY = r"""
(cap) => {
  if (!document.getElementById('rv-style')) {
    const s = document.createElement('style'); s.id = 'rv-style';
    s.textContent = `#rv-cap{position:fixed;left:0;right:0;bottom:0;z-index:2147483647;background:rgba(17,24,39,.92);
      color:#fff;font:600 20px/1.45 system-ui,-apple-system,Segoe UI,sans-serif;padding:14px 28px;pointer-events:none}
      #rv-cur{position:fixed;z-index:2147483647;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;
      background:rgba(255,140,0,.55);border:2px solid #ff8c00;pointer-events:none;transition:transform .12s}
      #rv-cur.down{transform:scale(.7);background:rgba(255,140,0,.9)}
      input[type=email].rv-mask,input[name=login].rv-mask{-webkit-text-security:disc}
      body{padding-bottom:70px}`;
    document.head.appendChild(s);
    const c = document.createElement('div'); c.id = 'rv-cur'; document.body.appendChild(c);
    addEventListener('mousemove', e => { c.style.left = e.clientX + 'px'; c.style.top = e.clientY + 'px'; }, true);
    addEventListener('mousedown', () => c.classList.add('down'), true);
    addEventListener('mouseup', () => c.classList.remove('down'), true);
    const b = document.createElement('div'); b.id = 'rv-cap'; document.body.appendChild(b);
  }
  document.querySelectorAll('input[name=login],input[type=email]').forEach(i => i.classList.add('rv-mask'));
  document.getElementById('rv-cap').textContent = cap;
}
"""


def cap(page, text, wait=2.5):
    page.evaluate(OVERLAY, text)
    page.wait_for_timeout(int(wait * 1000))


def move_click(page, loc):
    loc.scroll_into_view_if_needed()
    box = loc.bounding_box()
    page.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2, steps=25)
    page.wait_for_timeout(400)
    loc.click()


def type_in(page, loc, text):
    move_click(page, loc)
    loc.press_sequentially(text, delay=70)
    page.wait_for_timeout(500)


def sign_in(page, intro, dest):
    # next= sends staff straight to the page being shown, so no other console page
    # (with client data) ever appears in the video.
    page.goto(BASE + "/login?next=" + quote(dest, safe=""))
    cap(page, intro, 4)
    cap(page, "UR-TEAM staff sign in to our own console with their UR-TEAM account. There is no Facebook Login.", 3)
    type_in(page, page.locator("input[name=login]"), EMAIL)
    type_in(page, page.locator("input[name=password]"), PASSWORD)
    move_click(page, page.get_by_role("button", name="로그인"))
    page.wait_for_load_state("networkidle")
    cap(page, "Signed in. Our server calls the Meta Marketing API with this app's access token.", 3)


def sign_out(page):
    page.goto(BASE + "/account")
    btn = page.get_by_role("button", name="로그아웃").first
    if btn.count():
        btn.click()
        page.wait_for_timeout(800)


def ads_management(page):
    sign_in(page, "ads_management: create a new campaign from the connected ad account (Meta sandbox ad account, no real ads run).", f"/super/meta/{SANDBOX}/campaigns")
    page.wait_for_load_state("networkidle")
    cap(page, "Meta Ads > Campaigns for the connected ad account act_" + SANDBOX + ". The list is read live from GET /act_{id}/campaigns.", 4)
    name = page.locator("form.ads-form input[name=name]").first
    cap(page, "Staff type a campaign name and pick an objective.", 1.5)
    type_in(page, name, f"Spring promo - traffic {STAMP}")
    sel = page.locator("select[name=objective]").first
    move_click(page, sel)
    sel.select_option("OUTCOME_TRAFFIC")
    page.wait_for_timeout(800)
    cap(page, "Pressing \"Create paused campaign\" calls POST /act_{id}/campaigns with status PAUSED and no budget.", 2.5)
    move_click(page, page.get_by_role("button", name="Create paused campaign"))
    page.wait_for_load_state("networkidle")
    cap(page, "Success: Meta returned the new campaign ID, shown in the message at the bottom.", 4)
    row = page.locator("tr", has_text=f"Spring promo - traffic {STAMP}").first
    if row.count():
        row.scroll_into_view_if_needed()
        box = row.bounding_box()
        page.mouse.move(box["x"] + 120, box["y"] + box["height"] / 2, steps=30)
    cap(page, "The new campaign is listed in our UI as PAUSED, read back live from the Marketing API. A person turns it on later in Ads Manager.", 6)


def pages_manage_ads(page):
    sign_in(page, "pages_manage_ads: create a lead form (Instant Form) on a Page for the client's lead ads. This is our own test Page, UrTeam.", f"/super/meta/{SANDBOX}/campaigns")
    page.goto(f"{BASE}/super/meta/leads?page={PAGE_ID}")
    page.wait_for_load_state("networkidle")
    cap(page, "Meta Ads > Leads. The Page and its lead forms are read live with GET /{page-id}/leadgen_forms.", 4)
    cap(page, "Staff type the form name and the client's privacy policy URL.", 1.5)
    type_in(page, page.locator("input[name=name]").first, f"New year consultation {STAMP}")
    type_in(page, page.locator("input[name=privacy]").first, "https://app.ur-team.com/privacy")
    cap(page, "Pressing \"Create lead form\" calls POST /{page-id}/leadgen_forms with the Page access token.", 2.5)
    move_click(page, page.get_by_role("button", name="Create lead form"))
    page.wait_for_load_state("networkidle")
    cap(page, "Success: the new form ID is shown, and the form is listed below, marked New.", 3)
    row = page.locator("tr", has_text=f"New year consultation {STAMP}").first
    if row.count():
        row.scroll_into_view_if_needed()
        box = row.bounding_box()
        page.mouse.move(box["x"] + 150, box["y"] + box["height"] / 2, steps=30)
    cap(page, "The form stays unseen by anyone until staff attach it to a lead ad. Nothing is posted to the Page feed.", 6)


def leads_retrieval(page):
    sign_in(page, "leads_retrieval: read the leads sent to a Page lead form so the client can call people back. Test lead from Meta's Lead Ads Testing Tool.", f"/super/meta/{SANDBOX}/campaigns")
    page.goto(f"{BASE}/super/meta/leads?page={PAGE_ID}")
    page.wait_for_load_state("networkidle")
    cap(page, "Meta Ads > Leads. Staff press \"View leads\" for the form that received the test lead.", 3)
    link = page.locator("tr", has_text="App Review test").get_by_role("link", name="View leads").first
    move_click(page, link)
    page.wait_for_load_state("networkidle")
    cap(page, "GET /{form-id}/leads returns the lead. Our UI shows when it came in and the answers.", 3)
    tbl = page.get_by_role("heading", name="Latest leads").first
    if tbl.count():
        tbl.scroll_into_view_if_needed()
        box = tbl.bounding_box()
        page.mouse.move(box["x"] + 200, box["y"] + 80, steps=30)
    cap(page, "Lead details are shown on screen only for the client's staff. The console does not store, sell or reuse them.", 6)


with sync_playwright() as p:
    browser = p.chromium.launch()
    for name, fn in [("ads_management", ads_management), ("pages_manage_ads", pages_manage_ads), ("leads_retrieval", leads_retrieval)]:
        ctx = browser.new_context(viewport={"width": W, "height": H}, record_video_dir=f"{OUT}/{name}",
                                  record_video_size={"width": W, "height": H}, locale="en-US")
        page = ctx.new_page()
        try:
            fn(page)
            print(f"{name}: done")
        except Exception as e:
            # Only the step type is printed, never page text (the log is public).
            print(f"{name}: failed ({type(e).__name__})")
        finally:
            ctx.close()
    browser.close()
