"""Check retry after losing a successful server response, then intentional repeats."""
import os
import re
import uuid
from playwright.sync_api import sync_playwright

if not re.fullmatch("utaqa[a-f0-9]{8}", os.environ.get("MYUTA_QA_PROJECT", "")):
    raise RuntimeError("Run via qa.ps1 record")
base = "http://127.0.0.1:3197"
with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(locale="en-US", viewport={"width": 375, "height": 812},
                            service_workers="block", color_scheme="dark")
    page.set_default_timeout(8000)
    attempts = []

    def intercept(route):
        request = route.request
        if not request.url.startswith(base + "/"):
            return route.abort()
        if request.url.endswith("/graphql") and "LogReview" in (request.post_data or ""):
            attempts.append(request.post_data_json["variables"]["song"]["requestId"])
            if len(attempts) == 1:
                assert route.fetch().json()["data"]["logReview"]["id"]
                return route.abort("connectionreset")
        route.continue_()

    page.route("**/*", intercept)

    def api(query, variables=None):
        response = page.request.post(base + "/graphql", headers={"X-MyUta-Client": "web"},
                                     data={"query": query, "variables": variables or {}}).json()
        assert "errors" not in response
        return response["data"]

    api("mutation($in:RegisterInput!){register(input:$in){id}}", {"in": {
        "email": uuid.uuid4().hex + "@example.invalid", "name": "QA",
        "password": "Demo-karaoke-2026"}})
    api('mutation{logReview(song:{song:{artistName:"夜",title:"Song",genres:[ANIME]}},'
        'review:{date:"2026-01-01",score:87.5,machineType:DAM,issues:[]}){id}}')
    page.goto(base + "/dashboard")
    page.get_by_role("button", name="Log a take").click()
    dialog = page.get_by_role("dialog")
    for index in (0, 1):
        dialog.get_by_role("combobox").nth(index).click()
        page.locator("[cmdk-item]").first.click()
    score = dialog.locator('input[id$="-score"]')
    variant = dialog.locator('input[id$="-variant"]')
    for i, machine in enumerate(["DAM", "JOYSOUND", "K-STAGE", "K-STAGE"]):
        dialog.get_by_role("radio", name=machine).click()
        score.fill("0" if i == 0 else "92.375")
        if i == 2:
            variant.fill("Hard")
        if i == 3:
            assert variant.input_value() == "Hard"
        save = dialog.get_by_role("button", name="Save & sing again" if i < 3 else "Save take")
        if i == 0:
            with page.expect_event("requestfailed", predicate=lambda r: "LogReview" in (r.post_data or "")):
                save.click()
            save.wait_for()
            assert score.input_value() == "0"
        with page.expect_response(lambda r: r.url.endswith("/graphql") and
                                  "LogReview" in (r.request.post_data or "")) as result:
            save.click()
        assert "errors" not in result.value.json()
        if i < 3:
            page.wait_for_function("(el) => el.value === '' && el === document.activeElement",
                                   arg=score.element_handle())
    assert attempts[0] == attempts[1] and len(set(attempts)) == 4
    reviews = api("{reviews{totalCount items{machineType score variant}}}")["reviews"]
    assert reviews["totalCount"] == 5
    assert sum(t["machineType"] == "KSTAGE" and t["variant"] == "Hard" and
               t["score"] == 92.375 for t in reviews["items"]) == 2
    assert any(t["score"] == 0 for t in reviews["items"])
    api("mutation{logoutEverywhere}")
    assert api("{me{id}}")["me"] is None
    print("PASS: lost response, retry, four intentional saves, zero, variant, focus and logout")
    browser.close()
