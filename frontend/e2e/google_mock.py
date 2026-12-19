"""Run only through TestGoogleFlow. No connection to Google or live app."""
from pathlib import Path
import sys
from urllib.parse import parse_qs, urlsplit, urlencode
from playwright.sync_api import sync_playwright

base = sys.argv[1]
assert urlsplit(base).hostname == "127.0.0.1"
root = Path(__file__).resolve().parents[1] / "build"
out = root.parents[1] / "docs" / "qa"
out.mkdir(exist_ok=True)


def route(request):
    url = urlsplit(request.request.url)
    if url.hostname == "accounts.google.com":
        q = parse_qs(url.query)
        code = ".".join([q["nonce"][0], q["code_challenge"][0], "browser"])
        params = urlencode({"state": q["state"][0], "code": code})
        request.fulfill(status=302, headers={"Location": base + "/api/auth/google/callback?" + params})
    elif not request.request.url.startswith(base + "/"):
        request.abort()
    elif url.path.startswith(("/api/", "/graphql")):
        request.continue_()
    else:
        asset = (root / url.path.lstrip("/")).resolve()
        assert asset.is_relative_to(root)
        request.fulfill(path=asset if asset.is_file() else root / "index.html")


with sync_playwright() as p:
    browser = p.chromium.launch()
    for locale, label in [("ja", "Google でログイン"), ("en", "Sign in with Google")]:
        page = browser.new_page(locale=locale, service_workers="block",
                                viewport={"width": 390, "height": 844})
        page.set_default_timeout(10000)
        page.route("**/*", route)
        page.goto(base + "/login")
        button = page.get_by_role("button", name=label)
        button.wait_for()
        page.wait_for_load_state("networkidle")
        page.screenshot(path=out / ("mock-login-" + locale + ".png"))
        button.click()
        page.wait_for_url("**/profile?google=welcome" if locale == "ja" else "**/dashboard")
        if locale == "ja":
            verify = page.get_by_role("button", name="Google で本人確認")
            verify.wait_for()
            verify.scroll_into_view_if_needed()
            page.wait_for_load_state("networkidle")
            verify.locator("xpath=..").screenshot(path=out / "mock-google-profile.png")
            verify.click()
            page.wait_for_url("**/profile?google=done")
            page.get_by_text("本人確認済みです。", exact=False).wait_for()
            password = "Synthetic-browser-QA-2026"
            fields = page.locator('input[autocomplete="new-password"]')
            fields.first.fill(password)
            fields.last.fill(password)
            fields.last.press("Enter")
            page.wait_for_url(base + "/profile")
            methods = page.get_by_role("region", name="ログイン方法")
            disconnect = methods.get_by_role("button", name="Google 連携を解除")
            disconnect.wait_for()
            methods.screenshot(path=out / "mock-linked.png")
            methods.locator("input").fill(password)
            disconnect.click()
            page.wait_for_url(base + "/login")
            page.locator("input[type=email]").fill("browser@example.com")
            page.locator("input[type=password]").fill(password)
            page.locator("button[type=submit]").click()
            page.wait_for_url(base + "/dashboard")
            page.goto(base + "/profile")
            link = methods.get_by_role("button", name="Google アカウントを連携")
            link.wait_for()
            methods.screenshot(path=out / "mock-connect.png")
            methods.locator("input").fill(password)
            link.click()
            page.wait_for_url("**/profile?google=done")
            disconnect.wait_for()
        assert "code=" not in page.url and "state=" not in page.url
        assert not page.evaluate("""() => /id_token|access_token|myuta_session|code_verifier/.test(
            JSON.stringify([localStorage, sessionStorage, document.cookie]))""")
        page.close()
    browser.close()
