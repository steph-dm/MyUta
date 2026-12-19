"""Run via qa.ps1 matrix. This edits only the disposable demo profile language."""
import os
import re
from pathlib import Path

from playwright.sync_api import sync_playwright

BASE = "http://127.0.0.1:3197"
AXE = Path(os.environ["AXE_JS_PATH"]).resolve(strict=True)
WIDTHS = (320, 375, 390, 430, 768, 1024, 1280, 1440, 844)
if not re.fullmatch("utaqa[a-f0-9]{8}", os.environ.get("MYUTA_QA_PROJECT", "")):
    raise RuntimeError("Use qa.ps1 matrix after checking the disposable project")


def language(page, lang):
    response = page.request.post(
        BASE + "/graphql", headers={"X-MyUta-Client": "web"},
        data={"query": "mutation{updateProfile(input:{language:" + lang + "}){language}}"},
    ).json()
    assert response["data"]["updateProfile"]["language"] == lang


def inspect(page, engine, locale, name):
    page.wait_for_load_state("networkidle")
    overflow = []
    for width in WIDTHS:
        page.set_viewport_size({"width": width, "height": 390 if width == 844 else 844})
        page.wait_for_timeout(150)
        if page.evaluate("document.documentElement.scrollWidth > innerWidth + 1"):
            overflow.append(width)
    page.set_viewport_size({"width": 390, "height": 844})
    issues = []
    if engine == "chromium":
        if not page.evaluate("!!window.axe"):
            page.add_script_tag(path=str(AXE))
        issues = page.evaluate("""async () => (await axe.run({
          runOnly: {type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}
        })).violations.map(v=>[v.id,v.nodes.length,v.nodes[0].target])""")
    print(engine, locale, name, "overflow", overflow, "violations", issues, flush=True)
    return bool(overflow or issues)


def journey(browser, engine, locale, theme):
    page = browser.new_page(
        locale=locale, color_scheme=theme, service_workers="block",
        viewport={"width": 390, "height": 844}, bypass_csp=engine == "chromium",
    )
    page.set_default_timeout(10000)
    errors = []
    page.route("**/*", lambda r: r.continue_() if r.request.url.startswith(BASE + "/") else r.abort())
    page.on("pageerror", lambda _: errors.append("page error"))
    page.on("response", lambda r: errors.append(r.status) if r.status >= 400 else None)
    page.goto(BASE + "/")
    failed = inspect(page, engine, locale, "landing")
    page.goto(BASE + "/login")
    failed |= inspect(page, engine, locale, "login")
    page.locator("input[type=email]").fill("taro.tanaka@example.com")
    page.locator("input[type=password]").fill("Demo-karaoke-2026")
    page.locator("button[type=submit]").click()
    page.wait_for_url("**/dashboard")
    page.locator("main h1").first.wait_for()
    try:
        language(page, locale)
        page.reload()
        page.locator("main h1").first.wait_for()
        page.wait_for_load_state("networkidle")
        assert page.locator("html").get_attribute("lang") == locale
        failed |= inspect(page, engine, locale, "dashboard")
        page.locator("main button").first.click()
        page.get_by_role("radio", name="K-STAGE").click()
        failed |= inspect(page, engine, locale, "kstage")
        page.keyboard.press("Escape")
        page.goto(BASE + "/profile")
        page.locator("main h1").first.wait_for()
        failed |= inspect(page, engine, locale, "profile")
    finally:
        language(page, "ja")
        page.close()
    if errors:
        print("Browser errors", errors)
    return failed or bool(errors)


with sync_playwright() as playwright:
    failures = 0
    for name in ("chromium", "firefox", "webkit"):
        instance = getattr(playwright, name).launch()
        for lang, scheme in (("ja", "light"), ("en", "dark")):
            failures += journey(instance, name, lang, scheme)
        instance.close()
    if failures:
        raise SystemExit(f"{failures} journeys with failures")
