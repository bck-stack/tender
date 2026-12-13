"""Capture Tender documentation screenshots from the live site (en-US, UTC).

Run after deploying UI changes (and applying migrations/0002_seller_name.sql):
    python scripts/capture_screenshots.py https://tender-invoice.vercel.app
"""

import json
import sys
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright

BASE_URL = (sys.argv[1] if len(sys.argv) > 1 else "https://tender-invoice.vercel.app").rstrip("/")
OUT_DIR = Path(__file__).resolve().parent.parent / "docs" / "screenshots"
SAMPLE_RECEIPT_ID = "inv_fde6f11e56"

SAMPLE_SELLER = "HrpmL7EYtaW7UAG6ix1WbpnaTZpmj2BVtVyBRAhJ7kYg"


def create_demo_invoice(base_url: str) -> str:
    payload = json.dumps({
        "fiatAmount": 12.5,
        "fiatCurrency": "EUR",
        "description": "Two flat whites",
        "sellerName": "Harbor Coffee",
        "sellerAddress": SAMPLE_SELLER,
        "settlementAsset": "USDC",
    }).encode("utf-8")
    req = urllib.request.Request(
        f"{base_url}/api/invoices",
        data=payload,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=20) as r:
        data = json.loads(r.read().decode("utf-8"))
    return data["invoice"]["id"]


def create_demo_bill(base_url: str) -> str:
    """A fresh split bill (database rows only, nothing is paid) so the screenshot shows an open bill."""
    payload = json.dumps({
        "fiatAmount": 48,
        "fiatCurrency": "EUR",
        "description": "Team dinner",
        "sellerAddress": SAMPLE_SELLER,
        "settlementAsset": "USDC",
        "shares": 4,
    }).encode("utf-8")
    req = urllib.request.Request(
        f"{base_url}/api/bills",
        data=payload,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=20) as r:
        data = json.loads(r.read().decode("utf-8"))
    return data["billId"]


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    bill_id = create_demo_bill(BASE_URL)
    pay_id = create_demo_invoice(BASE_URL)
    # (filename, path, mode, full_page)
    targets = [
        ("seller-desktop.png", "/", "desktop", True),
        ("seller-mobile.png", "/", "mobile", True),
        ("payer-desktop.png", f"/pay/{pay_id}", "desktop", True),
        ("payer-mobile.png", f"/pay/{pay_id}", "mobile", True),
        ("dashboard-desktop.png", f"/dashboard?seller={SAMPLE_SELLER}&hideExpired=1", "desktop", True),
        ("dashboard-mobile.png", f"/dashboard?seller={SAMPLE_SELLER}&hideExpired=1", "mobile", True),
        ("receipt-mobile.png", f"/receipt/{SAMPLE_RECEIPT_ID}", "mobile", True),
        ("counter-paid-desktop.png", f"/pos/{SAMPLE_RECEIPT_ID}", "desktop", True),
        ("bill-split-desktop.png", f"/bill/{bill_id}", "desktop", True),
    ]
    with sync_playwright() as p:
        browser = p.chromium.launch()
        iphone = dict(p.devices["iPhone 13"])
        iphone.pop("default_browser_type", None)
        iphone["viewport"] = {"width": 375, "height": 812}
        for filename, path, mode, full_page in targets:
            if mode == "mobile":
                ctx = browser.new_context(
                    **iphone,
                    locale="en-US",
                    timezone_id="UTC",
                )
            else:
                ctx = browser.new_context(
                    viewport={"width": 1280, "height": 900},
                    locale="en-US",
                    timezone_id="UTC",
                )
            page = ctx.new_page()
            page.goto(f"{BASE_URL}{path}", wait_until="networkidle", timeout=45000)
            page.wait_for_timeout(500)
            page.screenshot(path=str(OUT_DIR / filename), full_page=full_page)
            ctx.close()
            print(f"saved {OUT_DIR / filename}")
        browser.close()


if __name__ == "__main__":
    main()
