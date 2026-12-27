# Giftoori production readiness plan

This is the delivery plan and current evidence for the requested 30 controls. It avoids treating a UI label, an HTTP 200 health response, or a database migration as proof that an external service is secure and operational.

## Current release decision

**Not ready for public commerce or real online payment.** The Vercel storefront can be deployed as a pre-launch catalogue, customer account and seller workflow. Public order requests are gated by delivery configuration. FamApp reports process health only; it does not provide a verified payment callback to Giftoori. Do not show a payment as paid from an email notification or gateway health response.

## Work completed in this pass

| Check or fix | Result |
|---|---|
| Revoked-session recovery | Supabase auth logs showed `/auth/v1/user` returning 403 `Session not found`; the stale client session is now cleared and the customer is asked to sign in again. |
| Login text | Wrong credentials, unverified account and a non-admin account at `/admin` now share a generic sign-in failure message. |
| Gateway health | Fixed destination, no caller-controlled URL, redirect rejection, 3.5 second timeout, `private, no-store`, JSON-only health interpretation; health never sets `paymentVerification` true. |
| Public indicator | Verbose catalogue/order panel removed. It is green only for reachable + verified, yellow for reachable but unverified, and red when unavailable. Current live result is yellow. |
| Supabase RLS query plan | Combined public/admin product read and wrapped auth identity checks. Migration applied to the dedicated Giftoori project; the two matching performance warnings cleared. |
| Supabase current issues | Leaked password protection remains disabled. No other warning appeared in the post-migration advisor result. |
| Automated checks | All 10 JavaScript tests pass; six application JavaScript files pass `node --check`. Python tests compile, but browser execution is blocked here because Chromium is not installed. |
| Live responsive QA | Vercel QA page reports no horizontal overflow and no broken loaded images for home at 305px, shop at 305px, admin at 320px and builder at 1009px, admin at 320px and 1440px. |
| Deploy | Commit `22c6f5c5d15b0ac8105d6cc60a8fe5cfbeaf04cc` deployed to production and reached `READY`; canonical alias is `g-store-bice.vercel.app`. |
| Customer order journey | Checkout records COD or UPI-after-confirmation as a preference; it never marks payment paid. Admin status changes move request/order milestones, and customer tracking polls every 15 seconds while open. |
| Digital documents | Customers can print/save seller-issued order bills and paid receipts from their own order page. Admin still issues documents from the billing panel. |
| Transactional email | Not yet connected. The configured Gmail SMTP is for Supabase Auth templates; the app has no server-side sender credential or deployed order-notification function. Order and billing email automation stays gated until a server-side Gmail credential is configured. |
| Database integration | Added payment-method and request update-time fields, transferred preference on seller conversion, and exposed owner-safe tracking/payment/shipping fields. Rollback-only Supabase integration fixture passed. |
| UI checks | Commerce and seller JS tests pass with progress, payment preference, status and shipment-reference assertions. |

## Delivery phases and acceptance criteria

### Phase 0 — contain and verify (this release)

- Keep order requests gated until the seller enters real delivery ranges, support contact and terms.
- Make the public payment indicator green only when a future integration reports verified payment capability; yellow means gateway reachable without verification; red means unavailable.
- Use one generic sign-in failure message. Clear stale refresh-token sessions and ask the customer to sign in again.
- Keep gateway health fixed-purpose, read-only, uncached, timed out and unable to accept a caller-supplied URL.
- Run source tests, the SQL integration checks where project access permits, and desktop/mobile browser checks on the deployed URL.

### Phase 1 — edge, identity, and sensitive data

1. **WAF:** enable managed rules and rate limits at Vercel/edge; acceptance: deploy a staging policy, confirm known attack payloads are blocked and normal checkout/admin routes still work.
2. **DDoS:** use the hosting provider's edge mitigation and per-route quotas; acceptance: load test staging, document thresholds and confirm edge 429/blocked events without origin saturation.
3. **SSRF:** accept no arbitrary URL in the app today. If link previews are added, use an allowlist, HTTPS only, reject IP literals/private/reserved ranges after DNS resolution, revalidate every redirect, cap bytes/time, and test DNS rebinding/redirect cases.
4. **Field encryption:** Supabase already encrypts transport/storage at platform level. For extra sensitive fields, define a threat model and key custody first; use envelope encryption in a server-side function/KMS, then test rotation, access, backups and recovery. Do not encrypt fields in browser JavaScript with a shipped key.
5. **mTLS:** not applicable between the current single Vercel app and Supabase browser API. Introduce only for a real private service-to-service path with managed client cert rotation and expiry tests.
6. **Signed URLs:** keep private capture objects private; issue short-lived signed URLs from a server-side function for authorized review/download. Public approved product media does not need a signed URL.
7. **Uniform login failures:** same public response for wrong password, unknown account and unverified account; log only a safe reason code server-side.
8. **Logged-in devices:** add a sessions page backed by Supabase Auth session management or a server-owned session registry, with revoke-one/revoke-all; verify that a revoked token cannot call protected RPCs.
9. **Admin gateway:** put `/admin` behind Vercel Access or equivalent, plus the existing Supabase admin allowlist and MFA. Test direct route, API/RPC access and expired access sessions.
10. **Egress:** apply host-level outbound allowlist for production functions; the app's current health probe is fixed to the FamApp health origin. Verify denied destinations from staging.
11. **Tamper-evident audit:** current seller events are an operational history, not tamper-proof. Stream append-only DB events to an independently permissioned sink with sequence/hash verification and retention; test alteration detection and replay.

### Phase 2 — capacity and recoverability

12. **Multi-region:** configure edge delivery plus a documented database failover/replication plan; test failover, consistency, restore time and recovery point. Do not claim multi-region because the CDN has global POPs.
13. **Per-customer limits:** use authenticated user ID plus route-specific quotas in an edge/Redis counter; acceptance: parallel request tests enforce limits consistently across instances.
14. **Cache stampedes:** use stale-while-revalidate and distributed single-flight/locking for expensive shared reads; load test cold cache with concurrent requests.
15. **Job priority:** define queue classes and starvation limits, then test priority ordering under mixed load.
16. **Event streaming:** add only for operational need; durable outbox + idempotent consumers, replay and dead-letter tests.
17. **Archiving:** define retention/legal deletion rules first; archive and restore a sample without breaking customer orders or bills.
18. **Service discovery:** no service mesh exists today. Use platform service bindings/DNS for introduced services, health checks and fail-closed behavior.
19. **Per-job pools:** configure concurrency/resource pools once background jobs exist; test exhaustion isolation and retries.
20. **Materialized views:** add only after measured read bottlenecks; refresh concurrently and compare totals against source tables.

### Phase 3 — seller and customer UX

21. **Ctrl+K:** add keyboard-accessible command palette with focus trap, Escape, search, and role-aware destinations.
22. **Onboarding:** guided seller setup with skip/replay and keyboard/screen-reader support; test desktop and narrow viewport.
23. **Progressive disclosure:** hide advanced settings behind labelled disclosures without hiding safety-critical status.
24. **Draft recovery:** autosave product/order drafts locally with expiry and schema version; exclude passwords, tokens, payment data and customer PII; test restore after refresh and schema upgrade.
25. **Multi-step forms:** divide product creation/checkout into labelled steps, preserve values, and test validation/back navigation on mobile.
26. **Search filters:** combine text, status, price, stock and category filters; test URL persistence and empty results.
27. **Deep links:** stable links for products and seller screens; admin links must re-check authorization on every load.
28. **Tooltips:** add accessible descriptions for non-obvious actions; ensure touch devices can access explanations.
29. **Bulk actions:** preview affected rows, require confirmation, enforce per-row permissions and report partial failures.
30. **Locale formatting:** use `Intl` for dates and currency and store money as integer minor units plus ISO currency; verify INR and another locale with timezone boundaries.

## Payment integration gate (FamApp)

The referenced `UmangSattawan/famapp-gateway` describes Gmail/Spam and Android notification parsing with local JSON state. The inspected source has an empty API key as its default, in which case its key check bypasses authentication; order reads and cancellation are exposed without authentication. It also does not document a bank/acquirer-signed webhook. The provided ngrok `/health` response confirms only that an Express process answered a health request.

Before any payment integration, the gateway owner must add authentication to every order route, disable the empty-key bypass, restrict CORS, authenticate webhook signatures from a payment provider, persist idempotently, and expose a signed payment-status callback. Giftoori must verify the callback server-side, bind amount/currency/order ID, reject replay, and reconcile refunds. Until then, only manual offline payment recording is permitted and must require an admin-entered reference after external verification.

## Staging test matrix

| Area | Evidence required to pass |
|---|---|
| Storefront and responsiveness | Home/shop/product/builder/cart/account/admin at 360px, tablet and desktop; no horizontal overflow, keyboard controls usable, real navigation works |
| Auth | Register/verify/sign in/sign out/password reset, expired and revoked session, generic errors, unauthorized admin denied |
| Catalog/admin | Create draft, upload/preview/approve, publish, edit, stock conflict, archive sample products, verify public SEO and image behavior |
| Delivery | Inside/outside/admin-only range, missing location, coordinate boundary, privacy (no exposed exact range), no request when unconfigured |
| Billing | Manual order, stock deduction/cancel restore, payment reference, bill/receipt gates, print preview; never issue paid receipt before paid state |
| Gateway/API | Health reachable/unreachable/timeout/malformed response/redirect/method rejection; no caller-controlled target; health never implies payment verified |
| Security | RLS/RPC role tests, CSP and security headers, WAF and rate-limit staging probes, no secrets in client bundle/logs, dependency audit, backup restore |
| Reliability | cold-cache concurrency, idempotency/retry, database restore, egress denial, alert delivery and rollback |

## Current external launch blockers

- Actual delivery PIN ranges and any exclusions have not been entered; there is no basis to claim delivery across all Mumbai Suburban District.
- The FamApp service has no verified payment integration or authenticated callback contract.
- Provider-level WAF/DDoS, admin access gateway, egress rules, multi-region failover and independent audit sink require hosting/service configuration and evidence.
- A live admin/customer end-to-end payment test must use provider sandbox credentials and test orders; no such credentials are in the repo.
