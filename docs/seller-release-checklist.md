# G-store seller release checklist · 29 December 2026

## Reproducible evidence

- [x] Order flow and dispatch persistence. The main state stays shipped while the delivery stage becomes out for delivery. The seller test reloads and reopens the order. The SQL fixture tests shipment, updates, code verification and COD collection. The live order was read only.
- [x] Guest and seller isolation. Anonymous tracking returns a selected status timeline. Short GT references require the checkout email. Tracking links use a random ID in the fragment. Private documents and delivery codes require authentication.
- [x] Campaign queue. Seller-only contact import, opt-in filtering, duplicate prevention, delayed release, failure, manual retry and suppression after unsubscribe are exercised in tests/test_campaign.sql. Run only against an isolated test project with outbound jobs disabled.
- [x] Templates. tests/test_campaign.js uses simulated SMTP to exercise product launch, tracking, invoice attachment and thank-you messages.
- [x] PDFs. tests/test_dispatch.js checks page count, format, COD balances, QR destinations, access control and Vercel file-pattern lengths. Print at actual size.
- [x] Store, billing and browser regression suites. Serve the checkout on localhost port 8080 and run tests/test_dispatch.py, test_seller_tracking.py, test_tracking.py, test_store.py, test_review_mobile.py and test_motion.py with Playwright Chromium. Use the JS suites for authentication, invoice, Razorpay, payment sync, SEO, settings, customer and seller behaviour.
- [x] Published capture records are protected both by the UI and a restrictive database DELETE policy. Removing an unpublished review deletes its record only and keeps storage objects intact.

## Operational checks still needed

- [ ] Supervised real checkout, bank settlement, Gmail inbox delivery and physical label print. Simulations do not certify provider delivery or printer calibration.
- [ ] Validate the complete live seller session including private uploads, stock adjustments, publishing and capture deletion with a disposable product. No real media or orders were altered for testing.
- [ ] Gmail campaign limit is set to 150 per rolling 24 hours. Verify delivery before retrying an ambiguous failure. A send accepted by SMTP is not proof it reached an inbox. Delivery status covers automatic notifications and campaigns.
- [ ] The seller list and table CSV use the most recent 500 loaded records. Server print runs use the complete selected period subject to Vercel response size. Split oversized exports by date or method.
- [ ] Returns are a separate record. Refunds and restocking require a seller decision.
