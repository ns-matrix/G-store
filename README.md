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

## Product and hamper 3D studio (v2)
- Eight transparent WebP cutouts are traced from the original credited Pexels photographs, with source photographs available in the product gallery. No synthetic product image is generated.
- The default product viewer builds a textured, shallow **3D relief** from each photo's alpha silhouette. It supports orbit, zoom, front and 3/4 views. This is not photogrammetry or a dimensionally accurate model; it deliberately does not fabricate the back of the object.
- The hamper builder renders a real 3D box, paper interior, ribbon and moving lid. Selected relief meshes or attached GLB models appear inside the box. Fit and dimensions are illustrative.
- In **Admin → Products & stock → Product photo & 3D studio**, upload up to four photos of the same object, preferably on a contrasting plain background. Background removal is edge-connected and optional; it may require a clean photo. Attach a self-contained, uncompressed glTF 2.0 binary (.glb, ≤25 MB) for accurate 360° viewing using the model's supplied geometry and textures. GLBs are stored in IndexedDB on the device, not in a shared database.
- Three.js r160.1 is pinned to jsDelivr; if WebGL or the module is unavailable the interactive CSS photo preview still works. All cutouts are bundled locally in `assets/cutouts.js`. No user photos or models are sent to a reconstruction service.

### Motion design
Inspired by the seven animation techniques in [Kairvin's motion-design reel](https://www.instagram.com/reel/DhDqFyqyyON/), adapted independently to HeartCraft's existing brand and photographic catalog:
- Photo-filled logo cutout and staggered letter-grid entry.
- A timed 0–100 opening counter (not a network-speed indicator), followed by a two-panel curtain reveal. First homepage visit per session; skip with the button or Escape, replay from the footer.
- Shared product-photo zoom transition on supported browsers, a short CSS entrance on others.
- Intersection-driven rapid photo reveals in the catalog and collections.
- Cinematic, silent, original 8.17s WebM montage assembled from existing credited product cutouts; an inline poster, play/pause/replay controls and no autoplay for reduced-motion users.

All media is illustrative, keeps original product photography, and does not change cart, checkout, or model storage. The visual motion uses lightweight CSS/JS rather than adding a third-party animation library. Run `python tests/test_motion.py` with the same local-server setup as the store smoke test.
