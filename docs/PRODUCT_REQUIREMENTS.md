# HeartCraft Studio — Product and technical implementation plan

The full PRD/TRD is supplied separately. Launch scope: eight SKU products; listing/search; delivery PIN validation; guest OTP; server-side order quotes; UPI payment review; admin verification; tracking. Planned architecture: Next.js TypeScript, Supabase Postgres with RLS, Vercel. Payment confirmations require human verification; payment gateway emails must never establish payment success alone. No real ordering is active in this preview.

## Launch gates
- Real stock and slot inventory with transactions.
- Admin 2FA, order/price authorization, OTP rate limiting.
- Verified payment collection and reconciliation, refunds and notices.
- Privacy, compliance and operational checks.

## Current scope
`index.html` is a coming-soon entry point; design source will live under `admin-orders.html` when uploaded.