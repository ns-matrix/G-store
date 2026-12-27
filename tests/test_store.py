"""Playwright smoke test against a locally served static checkout using mock public data.
Run: python -m http.server 8080, then python tests/test_store.py.
No real account, email, payment or order is created.
"""
import os
from playwright.sync_api import sync_playwright, expect
BASE = os.getenv("STORE_URL", "http://127.0.0.1:8080/")
def fixture(page):
    page.route("**/rest/v1/gstore_products?**", lambda r: r.fulfill(json=[],headers={"access-control-allow-origin":"*"}))
    page.route("**/rest/v1/gstore_settings?**", lambda r: r.fulfill(json=[{"id":1,"customer_auth_ready":True,"sample_mode":True,"requests_open":False}],headers={"access-control-allow-origin":"*"}))
with sync_playwright() as p:
    browser=p.chromium.launch(headless=True, **({"executable_path":os.environ["CHROMIUM_PATH"]} if os.getenv("CHROMIUM_PATH") else {}))
    desktop=browser.new_page(viewport={"width":1440,"height":900})
    fixture(desktop)
    errors=[]
    desktop.on("pageerror",lambda e:errors.append(str(e)))
    desktop.goto(BASE,wait_until="domcontentloaded")
    expect(desktop.locator(".hc-intro")).to_be_visible()
    desktop.keyboard.press("Escape")
    expect(desktop.locator(".hc-intro")).to_have_count(0)
    desktop.goto(BASE+"#shop")
    expect(desktop.locator(".product-card")).to_have_count(8)
    desktop.locator(".product-card .favorite").first.click()
    desktop.goto(BASE+"#wishlist")
    expect(desktop.locator(".product-card")).to_have_count(1)
    desktop.goto(BASE+"#shop")
    desktop.locator(".product-card .product-image").first.click()
    expect(desktop.locator(".product-studio")).to_be_visible()
    desktop.get_by_role("button",name="Zoom in",exact=True).click()
    desktop.get_by_role("button",name="View photograph 1").click()
    expect(desktop.locator(".original-gallery")).to_be_visible()
    desktop.get_by_role("button",name="Open 3D product studio").click()
    desktop.get_by_role("button",name="Add to bag",exact=False).click()
    desktop.goto(BASE+"#cart")
    expect(desktop.locator(".line-item")).to_have_count(1)
    desktop.goto(BASE+"#checkout")
    expect(desktop.get_by_text("Sample gifts are not available for real orders.",exact=False)).to_be_visible()
    desktop.goto(BASE+"#account")
    expect(desktop.get_by_role("button",name="Create an account")).to_be_visible()
    desktop.get_by_role("button",name="Create an account").click()
    expect(desktop.locator('input[autocomplete="name"]')).to_be_visible()
    desktop.locator('input[name=email]').fill('qa@example.invalid')
    desktop.locator('input[name=password]').fill('Example-test-password')
    desktop.get_by_role('button',name='Show password').click()
    expect(desktop.locator('input[name=password]')).to_have_attribute('type','text')
    desktop.get_by_role('button',name='Already have an account? Sign in').click()
    expect(desktop.locator('input[name=email]')).to_have_value('qa@example.invalid')
    desktop.get_by_role('button',name='Forgot password?').click()
    expect(desktop.locator('#cloud-forgot')).to_be_visible()
    desktop.goto(BASE+"#admin")
    expect(desktop.locator(".seller-auth")).to_be_visible()
    expect(desktop.get_by_role("button",name="Create an account")).to_have_count(0)
    expect(desktop.locator(".seller-shell")).to_have_count(0)
    for width in (320,390,768,1440):
        mobile=browser.new_page(viewport={"width":width,"height":844},reduced_motion="reduce")
        fixture(mobile)
        for route in ('','#shop','#account','#builder','#cart','#wishlist','#track','#admin'):
            mobile.goto(BASE+route,wait_until="domcontentloaded")
            expect(mobile.locator("#main h1").first).to_be_visible()
            assert mobile.evaluate("document.documentElement.scrollWidth <= window.innerWidth+1"), (width,route)
        mobile.close()
    assert not errors,errors
    browser.close()
    print("PASS: sample shopping, wishlist, bag, signup, autofill, password reveal, recovery, seller gate, responsive routes")
