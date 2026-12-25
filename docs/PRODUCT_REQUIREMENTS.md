# HeartCraft Studio: PRD, TRD and design

25 Dec 2026 · @NitinKumar Chakrdahar Singh

## Part 1: Product requirements (PRD)

HeartCraft Studio is an India-first online store for romantic gifts. It should be taking orders by 18 January 2027, ahead of Valentine’s Day on 14 February 2027. HeartCraft Studio is a working name.

### 1.1 Goals and success measures

The targets below are proposed starting points to revise after two weeks of live data.

| Goal | Measure | Proposed target |
| --- | --- | --- |
| Sell | Visit-to-order conversion | 2% or higher |
| Raise order value | Average order value (AOV) | ₹1,100 or higher |
| Protect margin | Gross margin, assembled hampers | 45–60% |
| Protect margin | Gross margin, branded jewellery | 30–40% |
| Deliver as promised | Orders delivered on the chosen date | 95% or higher |
| Bring buyers back | Repeat orders within 90 days | 15% or higher |

### 1.2 Users

| User | Need | What the store must do |
| --- | --- | --- |
| Buyer aged 18–35 | A good gift that arrives on the date | Show delivery dates by PIN code before payment |
| Last-minute buyer | Same-day or next-day delivery | “Ready to Ship Today” filter and cut-off time |
| Phone or WhatsApp buyer | Order by saying a code | Search and order by SKU such as CH-01 |
| Corporate buyer | Many gifts, one invoice | Bulk enquiry form |
| Store admin | Run orders, stock and prices | Admin dashboard |

### 1.3 Scope

| Area | Launch (v1) | Later |
| --- | --- | --- |
| Catalog | 8 products, variants, 4 categories, occasion and budget filters | Custom hamper builder |
| Checkout | Guest checkout, UPI, coupons, add-ons | Cards, net banking, wallet credit, pay later |
| Delivery | PIN check, date and slot, status tracking | Live courier map |
| Messaging | Order updates by email and WhatsApp | Birthday and anniversary reminders |
| Sales channels | Website; SKU search; WhatsApp chat link | Voice assistant ordering |
| Admin | Products, stock, orders, coupons, PIN zones | Vendor portal |

Cash on delivery is left out of v1, because a refused perishable gift cannot be resold.

### 1.4 Catalog

| SKU | Product | Category | Variants and notes |
| --- | --- | --- | --- |
| CH-01 | Valentine Teddy & Truffle Treats Box | Chocolate & Teddy Hampers | Eggless cake, teddy, chocolates |
| CH-02 | Chocolate Gift Hamper | Chocolate & Teddy Hampers | Card, red rose, 5 chocolates, soft toy |
| CH-03 | Choco Charm Teddy & Rose Delight Basket | Chocolate & Teddy Hampers | Reusable woven basket |
| RB-01 | 6 Red Roses Teddy Bear & Chocolate Bar Bouquet | Rose & Teddy Bouquets | RB-01-F fresh, RB-01-A artificial |
| RB-02 | Special Surprise Arrangement | Rose & Teddy Bouquets | Roses, chocolates, teddy |
| JW-01 | Romantic Gift Box (Pendant & Golden Rose) | Jewellery & Keepsake Boxes | Card and teddy |
| JW-02 | Voylla Jewellery Gift Set | Jewellery & Keepsake Boxes | Verified supplier only |
| PL-01 | Gift Valentine Day Soft Teddy Bear | Plush & Add-ons | PL-01-12, -18, -24 (inches) |

The SKU format is category letters, two digits and an optional variant: `CH-01`, `RB-01-F`.

### 1.5 Functional requirements

P0 blocks launch. P1 should ship for Valentine’s. P2 can follow.

| ID | Requirement | Priority | Done when |
| --- | --- | --- | --- |
| F1 | Home with seasonal banner, categories, best-sellers, ready-today strip, reviews | P0 | Every block is editable by admin |
| F2 | Browse by category, occasion and budget | P0 | Filters combine and survive page reload |
| F3 | Search by name or SKU | P0 | `ch01`, `CH 01` and `CH-01` find the same item |
| F4 | Product page with variants, contents, shelf life, add-ons | P0 | Price and stock follow the variant |
| F5 | PIN code, delivery date and slot | P0 | Unservable dates cannot be picked |
| F6 | Gift message, up to 200 characters | P0 | Checkout needs a message or an explicit “no card” tick |
| F7 | Guest checkout with phone OTP | P0 | No password needed |
| F8 | Online payment | P0 | Order confirms only after an admin matches the money received |
| F9 | Order tracking | P0 | Order number plus phone OTP shows status |
| F10 | Admin: catalog, stock, orders, packing slip and card print | P0 | A day’s orders can be packed from one screen |
| F11 | Coupons, including 10% repeat-buyer code | P1 | Limits and expiry are enforced |
| F12 | Verified-buyer reviews | P1 | Only delivered orders can review |
| F13 | Bulk and corporate enquiry | P1 | Enquiry reaches admin |
| F14 | Occasion reminders, opt-in only | P2 | One-click opt-out works |

### 1.6 Business rules

- Price bands: under ₹500, ₹500–999, ₹1,000–1,999, ₹2,000 and above.
- Shipping is free for subtotals above ₹999. A proposed ₹79 fee applies otherwise.
- Add-ons cost ₹99–249: greeting card, LED fairy lights, extra chocolates.
- Cake and fresh-rose items sell only in PIN codes with a local partner.
- Proposed same-day cut-off is 1:00 pm IST.
- Cancellation is free until packing starts. Perishables are refunded for damage reported with a photo within 24 hours.

### 1.7 Launch plan

*Chart: Store goes live four weeks before Valentine's Day (launch timeline, Dec 2026 to Feb 2027)*

+ Build · 28 Dec to 10 Jan
+ Test orders and fixes · 11 Jan to 17 Jan
+ Store live · 18 Jan
+ Meta Ads running · 24 Jan to 12 Feb
+ Valentine's Day · 14 Feb

The build window is two weeks, so P0 items come first. Instagram Reels and YouTube Shorts of hamper assembly can start during the build. At checkout, collect consent for reminders and the 10% repeat-buyer coupon.

### 1.8 Legal and trust requirements

These need confirmation from a chartered accountant or lawyer before launch.

- **FSSAI:** e-commerce food businesses are listed under a Central Licence regardless of turnover ([FoSCoS eligibility table](https://foscos.fssai.gov.in/assets/docs/Revised_2ndApril2026KindofBusinessEligibility.pdf)). Apply in the first week, and show the licence number on the site.
- **Data protection:** the main duties under the DPDP Rules apply from [May 2027](https://www.mondaq.com/dpdp-act-and-rules-2025-the-2026-compliance-milestones-businesses-cant-afford-to-miss/1830402). Build consent, a privacy notice and data deletion now.
- **E-commerce disclosures:** seller name and address, grievance contact, refund policy, full price and country of origin.
- **Tax:** GST registration, HSN codes and GST invoices, including how mixed hampers are taxed.
- **Brands:** written proof that the Voylla supplier may resell the set.

### 1.9 Risks and open decisions

| Risk or decision | Proposed handling |
| --- | --- |
| FSSAI licence not issued by 18 January | Launch non-food items first |
| Chocolate melts or cake spoils | Gel packs, local bakery, metro-only PIN list |
| Valentine’s order spike | Daily capacity limit per delivery slot |
| Which cities launch first? | Start with one city that has a bakery and florist partner |
| Final brand name | Check trademark and domain before printing packaging |

## Part 2: Technical requirements (TRD)

Build one TypeScript application with Next.js, backed by Supabase Postgres and a self-hosted UPI gateway. This keeps a two-week build small enough for one developer.

### 2.1 Architecture

*Diagram: One Next.js app talks to the database and outside services (system architecture)*

+ Buyer and admin · Mobile-first web
+ Next.js app on Vercel (highlighted) · Pages and server API
+ UPI gateway · famapp, admin verified
+ Messaging · SMS OTP, WhatsApp, email
+ Analytics and ads · GA4, Meta, after consent
+ Supabase, Mumbai region · Postgres, Auth, Storage
+ Buyer and admin ↔ Next.js app on Vercel
+ Next.js app on Vercel → UPI gateway
+ Next.js app on Vercel ↔ Messaging
+ Next.js app on Vercel → Analytics and ads
+ Next.js app on Vercel → Supabase, Mumbai region

Prices, stock and payment status are decided on the server only.

| Layer | Choice | Reason |
| --- | --- | --- |
| Web and API | Next.js App Router, TypeScript | Search-friendly pages and API in one codebase |
| Styling | Tailwind CSS | Fast to apply the design tokens in Part 3 |
| Data | Supabase Postgres with row-level security | Transactions for stock; managed backups on paid plans |
| Admin login | Supabase Auth with a second factor | Protects prices and customer data |
| Payments | famapp-gateway, UPI only | Chosen gateway; every payment is verified by an admin (2.7) |
| Messaging | Transactional SMS, WhatsApp Business API, email providers | SMS templates need DLT registration, so start early |
| Hosting | Vercel commercial plan | Previews and simple rollback |

### 2.2 Data model

All money is stored as integer paise.

| Table | Key fields |
| --- | --- |
| `products` | id, slug, name, category, occasions, description, food flag, status |
| `variants` | id, product\_id, sku (unique), price\_paise, cost\_paise, stock, perishable |
| `addons` | id, name, price\_paise, stock |
| `pincodes` | pincode, city, perishable\_ok, fee\_paise, lead\_days |
| `slots` | date, slot, city, capacity, booked |
| `customers` | id, phone, email, marketing\_consent\_at |
| `orders` | id, order\_no, customer\_id, status, totals, address, date, slot, gift\_message, idempotency\_key |
| `order_items` | order\_id, variant\_id or addon\_id, qty, unit\_price\_paise, hsn, tax\_rate |
| `payments` | order\_id, gateway\_order\_id, utr (unique), status, verified\_by |
| `coupons` | code, type, value, minimum, expiry, use limit |
| `reviews` | order\_item\_id, rating, text, approved |
| `order_events` | order\_id, from, to, actor, time |

### 2.3 API

| Method and path | Purpose |
| --- | --- |
| `GET /api/products` | List with category, occasion, budget, search |
| `GET /api/products/{slug}` | Product detail |
| `GET /api/delivery?pincode=&sku=` | Valid dates, slots and fee |
| `POST /api/cart/quote` | Server-priced total with coupon and shipping |
| `POST /api/otp/send`, `POST /api/otp/verify` | Guest verification, rate limited |
| `POST /api/orders` | Reserve stock and slot, create payment session |
| `POST /api/webhooks/upi` | Move the order to payment review |
| `GET /api/orders/{order_no}` | Tracking for a verified phone |
| `/api/admin/*` | Catalog, orders, coupons, PIN zones; admin role only |

### 2.4 Order and payment rules

1. Status runs `pending_payment` → `paid` → `packing` → `shipped` → `delivered`. Side states are `expired`, `cancelled` and `refunded`.
2. Placing an order locks the stock and slot rows in one transaction and holds them for 15 minutes.
3. A gateway match only moves an order to payment\_review. An admin marks it paid after finding the same amount and UTR in the FamApp history.
4. Repeated webhooks and double clicks change nothing, using the payment id and idempotency key.
5. A payment that arrives after expiry is re-reserved if stock remains, otherwise refunded.

### 2.5 Non-functional requirements

| Area | Target |
| --- | --- |
| Speed | Largest contentful paint under 2.5 s on a mid-range phone on 4G |
| Load | 200 concurrent shoppers, API p95 under 500 ms |
| Uptime | 99.9% from 1 to 14 February |
| Security | HTTPS, row-level security, rate limits, no card data stored |
| Privacy | Separate opt-in for marketing; export and delete on request |
| Accessibility | WCAG 2.1 AA |
| Search | Server-rendered pages, sitemap, product structured data |
| Recovery | Daily backup, one restore tested before 1 February |

### 2.6 Build order and acceptance tests

| Days | Deliverable |
| --- | --- |
| 1–3 | Schema, seed the 8 products, catalog pages |
| 4–7 | Cart, PIN and slot, checkout, payments |
| 8–10 | Admin, notifications, tracking |
| 11–14 | Coupons, reviews, bulk enquiry, polish |
| 15–21 | Real test orders, load test, fixes |

- [ ] Two buyers cannot both buy the last unit.
- [ ] A closed browser after payment still produces a paid order.
- [ ] A fake payment email never marks an order paid.
- [ ] A cake cannot be ordered to a non-perishable PIN code.
- [ ] A changed price in the browser does not change the charge.

### 2.7 UPI gateway: famapp-gateway

[famapp-gateway](https://github.com/UmangSattawan/famapp-gateway) is a small Node.js server for a personal FamApp account. It creates a UPI link, then looks for the payment in Gmail or in Android notifications. It does not confirm anything with a bank.

**Its “paid” status must not be trusted on its own.** The email check does not verify who sent a message, and it also reads Spam. A buyer could send a fake credit email and be marked as paid.

Flow: checkout creates a session → buyer pays by UPI → gateway reports a match → order waits in `payment_review` → admin checks FamApp → `paid`.

Required changes before launch:

- [ ] Accept email only from FamApp’s real sender, with a passing DKIM check.
- [ ] Require the API key on every route, including cancel, and refuse to start without one.
- [ ] Turn the AI fallback off; it sends payment messages to a third-party service.
- [ ] Store sessions in Postgres instead of the `db.json` file.
- [ ] Run it on an always-on server, separate from Vercel.
- [ ] Hold stock during review, and set a review time limit buyers can see.

Other limits: UPI only, no refund API, and no licence file in the repository, so ask the author for permission. Check that FamApp’s terms allow business collections on a personal account. If any of this fails, use a registered payment gateway such as [Razorpay](https://razorpay.com/blog/razorpay-payment-gateway-pricing-explained/) at about 2.36% per payment.

## Part 3: Design specification

The store should feel like a wrapped gift: warm cream pages, deep rose accents and large product photos, designed for phones first.

### 3.1 Colour and type

| Token | Value | Use |
| --- | --- | --- |
| Wine | `#5B1630` | Headings, header, footer |
| Rose | `#B4234F` | Primary buttons, links, price highlights |
| Blush | `#F8DCE1` | Section bands, selected chips |
| Cream | `#FFF8F3` | Page background |
| Ink | `#2A1A1F` | Body text |
| Gold | `#B8893B` | Ribbon details only, never small text |
| Leaf | `#2F6B4F` | Ready-today and success states |

Headings use Fraunces and body text uses DM Sans. Body text is at least 16 px. Spacing follows an 8 px grid, cards have a 14 px radius, and tap targets are at least 44 px.

### 3.2 Site map

- Home
- Shop: by category, occasion or budget, plus search
- Product → Cart → Checkout → Confirmation
- Track order
- Bulk and corporate gifting
- Our story, support and policies
- Admin: orders, products, coupons, PIN zones

### 3.3 Screens

| Screen | Order of content | Main action |
| --- | --- | --- |
| Home | Hero, PIN check, categories, ready today, best-sellers, budgets, promise, reviews | Shop Valentine’s gifts |
| Listing | Filter chips, sort, two-column product grid | Open a product |
| Product | Photos, price, SKU, variant, delivery check, add-ons, contents, reviews | Add to cart |
| Cart | Items, add-ons, free-shipping progress, coupon, total | Checkout |
| Checkout | Phone OTP, recipient, date and slot, gift message, payment | Pay |
| Tracking | Order number and OTP, status steps, support link | Get help |
| Admin orders | Orders by delivery date, filters, print slip and card | Move to next status |

### 3.4 States and wording

| Situation | What the buyer sees |
| --- | --- |
| PIN not served | “We don’t deliver this gift there yet. Try a non-perishable gift.” |
| Same-day cut-off passed | “Today’s deliveries are closed. Earliest date: tomorrow.” |
| Out of stock | Disabled button and two similar gifts |
| Payment failed | “Payment didn’t go through. Your cart is saved.” |
| Empty cart | Link to best-sellers |

Use real photos of the assembled hampers, shot on one background, with a hand or ruler shot for scale.

Screen mockups for home, product, checkout and admin: [HeartCraft Studio screens](https://claude.ai/artifact/BYrdZa56EFax1dKMV6gVCC).
