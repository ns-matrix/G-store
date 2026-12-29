# G-store

**Make every gift a little more you.**

![G-store](assets/brand/g-store-social-v2.webp)

[Brand and stationery](https://g-store-bice.vercel.app/assets/brand/kit/preview.html) · [Download the kit](https://g-store-bice.vercel.app/assets/brand/kit/g-store-brand-kit.zip)

Live preview: https://g-store-bice.vercel.app/  
Secure administration: https://g-store-bice.vercel.app/admin

G-store is an India-first gifting storefront with a hamper studio, seller inventory, verified checkout and private order tracking.

## Start locally

```sh
python -m http.server 8080
```

Use http://localhost:8080. Local static hosting uses hash routes; Vercel clean URLs and server-rendered SEO are implemented by `api/render.js` and `vercel.json`.

## Dedicated G-store Supabase setup

The restored former WACAM project is dedicated to the store. The migration in `supabase/migrations/20261225_giftoori.sql` adds the initial store tables, private admin allowlist, capture bucket and approved-media bucket; `20261225_seller_operations.sql` adds seller records. `20261225_giftoori_dedicated_project.sql` retires 37 legacy CRM tables, 40 functions, the old signup trigger and legacy storage policies. The existing verified administrator and all G-store records remain intact. The new customer signup trigger creates a store-only account record with owner/admin read isolation. The API key is publishable, never privileged.

Sign in at `/admin` using the authorized, verified store administrator account. Customers can register, sign in and resend verification from `/account`; customer email confirmation is configured in Supabase Auth. Auth signup and email confirmation are enabled. The Site URL is `https://g-store-bice.vercel.app` and the exact redirect URL `https://g-store-bice.vercel.app/account?confirmed=1` is authorized. Custom Gmail SMTP is enabled with the G-store sender name and port 587. On 27 Dec 2026 a Supabase magic-link email was sent to the authorized administrator and received in Gmail's inbox; no sign-in link was used or password changed. Branded signup confirmation and password reset templates have been saved. Gmail is suitable for initial low-volume testing; plan for a dedicated transactional sender as volume grows. Full external customer signup and the storefront password-recovery UI still require end-to-end verification and implementation respectively. Never put SMTP app passwords in this repository. All three empty retired CRM storage buckets have been deleted. Only `gstore-captures` (private) and `gstore-public` (public approved media) remain.

Customer registration and ordering are separate settings. Open requests only after configuring delivery ranges, support details and terms.

## Product capture workflow

1. Sign in to the secure admin. Choose **New product** and enter a unique SKU, real title, slug, price, stock, category and description.
2. Photograph the **same physical object** on a contrasting plain background. Keep camera height, lighting, distance and framing consistent. Capture front, 45°, right, rear 45°, back, left and optional top/bottom.
3. Upload real photos. Optional background removal removes only contiguous plain-background pixels; it does not invent missing sides. Original photos and processed cutouts remain in private storage. A product is saved as a draft.
4. Review the cutouts. If inaccurate, mark for retake; otherwise explicitly approve and publish. Approved media is copied to public storage and the shared product row becomes published. All visitors see the published product. Older public file URLs can remain accessible after unpublishing; do not upload private personal images.
5. Four or more side captures create an interactive **multi-angle photographic spin**. Eight evenly spaced captures look better. This is not a real mesh. For dimensionally accurate full-angle 3D, capture 30–80 overlapping photos from multiple heights and reconstruct using a genuine photogrammetry tool; export a self-contained glTF 2.0 GLB (max 25 MB) and attach it in the review workflow. Automatic dense reconstruction is not integrated or validated here. The studio renders the supplied real model.
6. The hamper builder renders packaging geometry; product fit and scale are illustrative until merchant dimensions are supplied.

Products are not pre-seeded as real stock. The original eight illustrative products are shown only while there are no published real products. Demo cart, simulated checkout and local admin are independent of shared records; local sandbox is #demo-admin (or /demo-admin) while the live catalog is empty.

## Seller studio (production admin)

Sign in at `/admin` using the existing authorized Supabase administrator. The seller workspace contains seven sections:

- **Overview:** real recorded orders, payments, inventory, fulfilment and restock summaries.
- **Catalog & inventory:** create and edit product drafts, adjust stock with conflict checking, unpublish or republish approved content.
- **Photo & 3D studio:** choose a saved product, preview processed photographs locally, submit private captures for review, or select a self-contained GLB and inspect the actual model before upload. The direct upload can publish updated model media on an already approved listing after confirmation. A new listing requires an approved front photo. Four or more side photographs support a multi-angle photo spin; dense mesh reconstruction is not automatic.
- **Customers:** seller-managed directory with editable contact, shipping and notes fields; archive rather than delete to preserve order history.
- **Orders:** record real phone, chat, in-person and other offline orders, choose published verified products, calculate totals and reserve stock in a single server transaction. Website customers choose COD or UPI after seller confirmation; admins review/quote requests, confirm orders, update packing/shipping/delivery and add shipment references. Customers see a 15-second auto-refreshing progress bar. Manual payment/refund recording remains seller-controlled.
- **Billing & print:** after completing the business profile, issue immutable numbered order bills or paid receipts; customers can print or save issued documents as PDF from order tracking. These are not GST tax invoices or courier-issued shipping labels.
- **Settings:** seller billing identity plus public support/delivery terms. Customer registration is enabled; order requests are independently gated, and online payment is not configured.

Database migration: `supabase/migrations/20261225_seller_operations.sql`. Adds private seller customers, business profile, sales ledger, events and issued bills; all new tables/RPCs are restricted to the existing G-store admin allowlist. The legacy CRM schema and signup trigger were retired; the existing merchant account was preserved. The seller records are not cached in local storage. Public payments and automated shipping are not connected. Manual actions record external events, not financial transfers.

Model geometry uses the supplied GLB via the pinned Three.js viewer and needs WebGL; original photographs remain the fallback. No uploaded photos, products or orders are invented. Overview and tables use the newest 500 records (events up to 1000); pagination is a future scaling improvement.

## SEO

- Clean /shop, /builder, /story, /gifts/:slug routes and server-rendered crawlable HTML.
- Product-specific title, description, canonical, Open Graph and Product JSON-LD for verified products; no fake ratings or sample product markup.
- Dynamic /sitemap.xml includes published verified products, not demo SKUs; robots.txt permits public landing pages.
- Admin, cart, requests and sample product detail pages are noindex. Search Console ownership, commercial name/trademark clearance and custom domain registration are not yet completed.
- The canonical host is the existing Vercel URL; update `cloud-config.js` and `robots.txt` after registering a branded domain.

## Launch gates

- Real inventory, merchant business/contact information, commercial policies, food/product disclosures, delivery coverage and final shipping prices.
- Sign-in SMTP is separate from the transactional sender. See the order email setup below.
- Admin password security/MFA, rate limiting, review of project security and end-to-end testing with the actual administrator.
- Verify Vercel commercial hosting eligibility; Hobby is personal/non-commercial. A Supabase Free project can pause with inactivity.
- No domain or hosting-plan purchase was made.

## Production readiness and payment gateway

See [the staged production readiness plan](docs/PRODUCTION_READINESS_PLAN.md) for acceptance criteria across the requested 30 security, reliability and UX controls. The plan distinguishes app code from host-level controls that require configuration and load/failover evidence.

Direct UPI uses the merchant address in Settings. The amber indicator means seller verification. The optional FamApp health probe is independent of checkout. A reference, screenshot, email or server health check cannot establish receipt of funds.

The client now discards a revoked Supabase session when `/auth/v1/user` or an authenticated REST request reports `Session not found`, and requests a fresh sign-in. This is the cause of the prior session-ID error: the JWT referred to a Supabase auth session row that no longer existed. Supabase's current security advisor still reports **Leaked Password Protection Disabled**; enable it in the Supabase Auth password security settings before a public signup launch.

The `20261227_rls_policy_plan.sql` migration combines public/admin product reads and wraps customer/admin identity lookups so Supabase can evaluate them once per query. It was applied to the dedicated G-store Supabase project and rechecked with the project advisor.

## Tests

```sh
node tests/test_seo.js
node tests/test_seller.js
node tests/test_customer_auth.js
node --check app.js
node --check cloud.js
node --check studio-ui.js
```

The Playwright scripts in tests/ cover the original demo flow and motion. Run with a local HTTP server and a working Chromium installation. The original design and supplied project specifications remain under docs/. The gift gallery uses generated illustrations. See docs/visibility.md for launch checks.

### G-store identity and email preferences (27 Dec 2026)
The supplied brand identity is applied across storefront, seller sign-in, admin/printed bills, favicon and email artwork: deep burgundy #782E42, ivory #FAF5EB, champagne gold #C5A46D, blush #E7C2C6 and espresso #292321. The brand banner and generated ribbon-G mark are optimized WebP/PNG files; app icons are generated in multiple PNG sizes. The local fonts are OFL-licensed (licenses in assets/fonts). Product cutouts now load as separate WebP assets, video and intro are opt-in, and Three.js is imported only when a product/hamper 3D studio or signed-in seller workspace is visible. Public HTML has a short CDN cache; private and failed catalog responses remain uncached.

The account screen supports forgot password using the Supabase Auth recovery flow. Allowlist the exact `https://g-store-bice.vercel.app/account?recovery=1` recovery redirect in Supabase; the callback clears the fragment, uses a memory-only recovery token, updates the Supabase password, and returns to sign-in. Test the flow with a dedicated QA account before public launch.

`supabase/migrations/20261227_giftoori_email_preferences.sql` adds optional marketing consent (default off). Only verified account owners can change their own subscription status. Customers can unsubscribe in My account and the admin can read consent status in the registered accounts table. Essential security and transactional email is separate. No promotional mailing campaign or newsletter sender has been connected. If one is added, respect consent and include an actual unsubscribe link and headers. The email HTML templates in `supabase/templates/` are for hosted Supabase Auth; their logo is served from the deployed G-store origin. Gmail remains an initial low-volume sender, not a high-volume transactional provider.

### Brand & stationery (approved ribbon G)

The Seller studio includes **Brand & stationery**: approved logo downloads (full colour, four mono variants, wordmark, website/email logos and favicon/app icons), preview and print-ready PDF downloads, custom A6 thank-you card printing, and order-aware thank-you, confirmation, dispatch, payment and delivery customer email drafts. The order-details page opens this workspace with the selected sale. Drafts are reviewed and sent manually; the existing Supabase Gmail SMTP integration handles account/security emails. The five auth templates use the new versioned email logo.

* Brand kit: `/assets/brand/kit/g-store-brand-kit.zip`
* Press artwork: 85 × 55 mm business card, 105 × 148 mm thank-you card, 50 × 80 mm gift tag (3 mm bleed, PDF TrimBox), A4 sticker sheet and letterhead, and brand guide.
* Print at 100%; gold is a digital colour, not a foil or CMYK separation. The current Vercel store URL is used; no invented contact details. Rebuild PDF artwork with `python scripts/generate_brand_print.py` (ReportLab and ImageMagick).
* Store-generated bills and paid receipts remain immutable historical data snapshots, not GST tax invoices. Private order details are never embedded into public kit files.
* Tests: `node tests/test_brand.js`, `node tests/test_seller.js`, `node tests/test_customer_auth.js`, `node tests/test_recovery.js`, `node tests/test_seo.js`.

## Customer delivery, bills and verified reviews
- Customers can save one delivery address/recipient/phone/PIN and optional coordinates in their verified account. Browser autofill is supported. Location is collected only on the customer's explicit click; no geocoding or background tracking.
- Seller studio → Delivery zones: add enabled six-digit PIN start/end and estimated day ranges. Perishable products require a fresh-enabled range. The public lookup returns only eligibility and estimated days; no ranges are seeded. Actual checkout validates the PIN on the server.
- Seller studio → Orders: review website requests, confirm a quote with the buyer, mark quoted and convert to an unpaid order with agreed shipping and discount. Stock is reserved using the existing atomic seller order workflow; the customer can view their linked order and print seller-issued bills/receipts from My orders. Bills are not GST invoices.
- Fully paid website purchases allow one review per product from the product page or My orders. A COD deposit alone does not qualify. Seller studio → Product reviews approves or rejects submissions. Only approved, anonymous verified-purchase reviews display publicly. No sample reviews are published.
- Buyers choose COD or UPI during checkout. Direct UPI supports automatic FamApp matching and manual review. The hosted worker runs without a tunnel.
- Migrations: `20261227_customer_delivery_reviews.sql`, `20261227_delivery_readiness.sql`. Test JavaScript with `node tests/test_customer_commerce.js`; SQL fixture `tests/test_customer_commerce.sql` is rollback-only on the dedicated store DB.

## Verified checkout and handover

Apply migrations through `20270107_packaging_totals.sql`. Keep signup email verification enabled. Stock, price, coverage, payment state and order ownership are checked on the server.

1. Default seller review. In Orders, agree delivery charges, set the request to Quoted, enter the agreed fee and approve for payment. The buyer has 24 hours to submit a UPI reference. For automatic checkout approval, open Settings, save a delivery fee in whole rupees, then enable automatic approval. Changing the fee switches back to seller review. Automatic reservations allow 60 minutes.
2. The buyer opens My orders and pays the full amount or just the delivery fee for COD. Pending UPI references stop expiry. Unsubmitted reservations expire on a five-minute sweep. Check bank credits promptly. Never accept screenshots as proof. If a late transfer arrives after expiry, reconcile it directly before any further payment.
3. For manual exceptions, match the exact amount and reference to a bank credit. Enter the reference and verify the fee or full payment. Reject a mismatch with a correction note. Check outstanding orders before changing the merchant payee.
4. Confirmation produces a printable invoice and a receipt for the amount verified. Mark Packing, Packed, then Shipped with a tracking reference. The signed-in buyer sees a private six-digit code. Collect the COD balance once and record it with a reference. Check the delivery code at handover. Never ask for a bank PIN or login code. Refund records require a separate external transfer.
5. In Orders, expand Delivery board to see active orders grouped by PIN. Map links use optional buyer-provided coordinates. The board covers the latest 500 orders.

### Order email setup

Set GMAIL_USER and a new GMAIL_APP_PASSWORD as sensitive production environment variables on Vercel, then redeploy. Do not put either credential in the repository. Seller actions can also trigger the /api/order-mail sender. It uses the seller session and a restricted RPC to claim queued events. It never takes addresses or contents from client input. The confirmation email includes one PDF with the invoice and payment reference, plus a tracking link. Dispatch links to the private tracking page. The handover code stays out of email.

If mail is unavailable the sale still commits. Orders → Order emails → Send queued emails processes up to four due events per call. Failed attempts become eligible after five minutes and retry on another eligible seller action or manual send. SMTP acceptance does not guarantee inbox delivery.

Run node tests/test_order_flow.js and node tests/test_customer_commerce.js. The SQL integration fixture tests/test_verified_checkout.sql uses synthetic data and rolls back. Run in a test database with an empty email queue.

### Regional checkout and payment providers

Apply the migrations through 20270112_product_reviews.sql. In Delivery zones edit a range, select automatic approval and optionally override the delivery fee. Only publish a business contact if you want customers with matching PINs to see it. In Settings save the default fee and enable automatic approval. The narrowest eligible range wins. Other enabled ranges require a seller quote. A postal range does not establish a district boundary.

Bank UPI is the default. For optional Razorpay deploy supabase/functions/order-gateway from this repository. The function checks Supabase users and signed raw Razorpay events internally. Set RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET in Edge Function secrets. Register payment.captured against https://usxrunyyvgvlvcfjgoyq.supabase.co/functions/v1/order-gateway and use automatic capture. In seller Settings enable Razorpay after setup. The server checks the signed callback, bound order, INR amount and captured state. Review exceptions in the merchant dashboard. New unbound orders return to QR when disabled. Existing Razorpay sessions stay linked to prevent a second charge. Review any late captures on cancelled orders and reconcile externally.

Buyers receive an unpaid pro forma invoice when payment is requested. A verified payment retains the individual accounting identifiers and displays a combined paid invoice. My orders downloads a private PDF, with printable HTML available if the PDF service is unavailable. Gmail sending requires the Vercel variables above. The scheduled worker retries eligible new events after five minutes, up to ten attempts. Use Orders for manual follow-up.

Test with Node 24 or newer using node tests/test_razorpay.js and node tests/test_order_flow.js. The rollback-only SQL fixture tests both manual and automatic confirmation paths.


### Automatic payment verification

In Seller studio → Settings → Payment gateway status, check Gmail or pause automatic verification. Automatic regional approval reserves inventory and opens payment. A separate verified credit confirms the order. Only the delivery fee is credited for COD. The cash balance stays due until the seller records collection.

The hosted worker runs from Supabase Cron through pg_net. Each invocation requires a short-lived ticket and an independent server credential. On a new installation set a random 32-byte or longer GSTORE_WORKER_KEY in Vercel Production. As database owner set the private payment_worker row's key_hash to the SHA-256 digest of that exact UTF-8 value (bytea), mailbox to the Gmail sender, payee to the receiving FamApp UPI ID, and enabled to true. Keep raw credentials out of migrations. Configure GMAIL_USER and GMAIL_APP_PASSWORD and redeploy. Use a merchant-only mailbox when possible. The app password permits mailbox access. Revoke it if exposed.

The read-only inbox scan checks up to 60 recent messages for new pending 12-digit references. It requires Gmail's authentication results for famapp.in, a matching recipient, incoming-credit subject, amount, timestamp, transaction ID and UTR. Direct UPI requires the buyer's UTR. Missing or ambiguous evidence stays with the seller. The worker never accepts screenshots or a buyer-supplied email. Email is an indirect payment signal. Reconcile with the bank before dispatching high-value orders. A network failure between SMTP acceptance and queue acknowledgement can cause redelivery.

Run npm ci, node tests/test_payment_sync.js and node tests/test_razorpay.js. Run tests/test_automatic_payments.sql only in an isolated test database with fixture accounts and an empty mail queue.
