# HeartCraft Studio — G-store
A complete test-mode, responsive gifting storefront with the eight planned SKUs, variant selection, search, combined filters, gift-builder, bag, coupon, test checkout, simulated UPI review, tracking, reviews, and demo administration.

**Live test storefront**: https://g-store-bice.vercel.app

## Start locally
```sh
python -m http.server 8080
```
Visit http://localhost:8080. No build step or dependencies are required for the storefront; static hosting is compatible with Vercel and GitHub Pages.

## Test the complete order flow
1. Add a gift or make a custom hamper.
2. Try sample PINs 400001 (Mumbai, fresh and non-perishable), 110001 (Delhi), 560001 (Bengaluru), 411001 (Pune).
3. Use demo coupon HEART10 and the displayed sample phone 9999999999. Test OTP: 123456.
4. Pick a delivery date/slot, provide a test gift note or choose no card, then submit simulated payment. No payment URL/UPI address/SMS is generated.
5. Copy the order number. Open #admin, verify the test payment, then advance through packing, shipped and delivered.
6. Use #track with the order number and simulated OTP to see updates or write a demo delivered-order review.

## Design and content
- docs/PRODUCT_REQUIREMENTS.md — original PRD, TRD and design supplied by project owner.
- docs/DESIGN.md — original design tokens.
- docs/admin-orders-reference.html — original supplied admin reference. The interactive admin is at #admin.
- Pexels free stock reference photos are explicitly labelled. The Photo credits page lists sources. Replace them with verified merchant product images.
- Admin can edit demo price, stock, coupons and PIN zones, add catalog products, and upload up to four real product reference views in each browser.
- Local storage persists demo catalog, bag and sample orders. No real customer records or real payment processing are supported.

## Production launch gates
A public preview is not a production ecommerce system. Never use this local-storage demo to accept actual orders. Required before commercial launch:
- Separate database instance, server-authoritative pricing and transactional stock/slot reservation, admin MFA and role permissions.
- Authenticated guest OTP provider with rate limiting and actual order tracking authorization.
- Approved payment gateway and reconciliation webhook/verification flow. No payment should become paid based only on a notification.
- Approved shipping zones and capacity, verified product photos, supplier and pricing data, contact/returns/privacy/food business disclosures.
- Server-side notification delivery, idempotency, concurrency tests and security review.

## Test
Python Playwright smoke tests in tests/test_store.py. Start the local server, install Playwright and its Chromium browser, then run `python tests/test_store.py`.
