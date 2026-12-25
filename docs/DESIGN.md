---
name: HeartCraft Studio
colors:
  wine: "#5B1630"
  rose: "#B4234F"
  blush: "#F8DCE1"
  cream: "#FFF8F3"
  surface: "#FFFFFF"
  ink: "#2A1A1F"
  muted: "#6B4A53"
  input-border: "#8A6A73"
  card-border: "#F0D5DA"
  gold: "#B8893B"
  leaf: "#2F6B4F"
typography:
  display: { fontFamily: Fraunces, fontSize: 56px, fontWeight: 600, lineHeight: 1.1 }
  h1: { fontFamily: Fraunces, fontSize: 34px, fontWeight: 600, lineHeight: 1.15 }
  h2: { fontFamily: Fraunces, fontSize: 24px, fontWeight: 600, lineHeight: 1.25 }
  body: { fontFamily: DM Sans, fontSize: 16px, fontWeight: 400, lineHeight: 1.5 }
  label: { fontFamily: DM Sans, fontSize: 14px, fontWeight: 500, lineHeight: 1.4 }
spacing: { xs: 4px, sm: 8px, md: 16px, lg: 24px, xl: 48px }
rounded: { input: 10px, card: 14px, pill: 999px }
components:
  button-primary: { backgroundColor: "{colors.rose}", textColor: "#FFFFFF", rounded: "{rounded.pill}", height: 52px }
  button-secondary: { backgroundColor: "{colors.wine}", textColor: "#FFFFFF", rounded: "{rounded.card}", height: 48px }
  input: { backgroundColor: "{colors.surface}", rounded: "{rounded.input}", height: 48px }
  product-card: { backgroundColor: "{colors.surface}", rounded: "{rounded.card}", padding: 12px }
---

# HeartCraft Studio design system

## Overview
A romantic gifting store for India that should feel like a wrapped gift: warm, calm and easy to buy from on a phone. Buyers are mostly 18 to 35 and often ordering close to the date.

## Colors
- Wine: headings, header, footer.
- Rose: the one primary action on each screen, and prices.
- Blush: section bands, selected options, order summary.
- Cream: page background. White: cards and inputs.
- Gold: ribbon decoration only, never text.
- Leaf: delivery availability and success.

## Typography
Fraunces for headings, DM Sans for everything else. Body text is never below 16px. Labels and SKUs may be 14px.

## Layout
Design for 390px first. Phone: one column, two-column product grid, 20px side padding. Desktop: 5% side padding, four-column product grid. Spacing follows an 8px grid.

## Elevation and depth
Flat. Separate surfaces with colour and a 1px card border, not shadows.

## Shapes
14px cards, 10px inputs, pill-shaped primary buttons.

## Components
- **Header:** wine, brand name left, cart right. Back link on inner screens.
- **Product card:** photo, name, price. The whole card is the link.
- **Variant picker:** two equal buttons; selected has a rose border and blush fill.
- **Delivery check:** PIN input, then earliest date and slot in leaf.
- **Order summary:** blush card with items, delivery and total.
- **Status steps:** Placed, Payment check, Packing, Shipped, Delivered.
- **Payment (UPI):** amount, "Open UPI app" button, QR, session code and countdown. After payment show "We're checking your payment", never "Paid" until an admin confirms.

## Screens
| Screen | Order of content | Main action |
| --- | --- | --- |
| Home | Hero, PIN check, categories, ready today, budgets, footer | Shop gifts |
| Listing | Filter chips, sort, product grid | Open product |
| Product | Photo, SKU, price, variant, PIN, add-ons, contents, reviews | Add to cart |
| Cart | Items, free-delivery progress, coupon, total | Checkout |
| Checkout | Mobile, recipient, date, slot, card message, summary | Pay by UPI |
| Payment | Amount, UPI button, QR, countdown, status | Open UPI app |
| Tracking | Order number, OTP, status steps, support | Get help |
| Admin orders | Payments to verify, orders by date, print slips | Verify payment |

## Do's and don'ts
- Do show the delivery date before payment.
- Do use real photos of the assembled gift on one background.
- Do keep tap targets at least 44px and text contrast at least 4.5:1.
- Don't invent prices, ratings, reviews or stock counts.
- Don't use countdown timers to pressure buyers; the payment expiry is the only timer.
- Don't put two primary buttons on one screen.

## Prompts for Google Stitch
Attach this file in Stitch, then run one prompt at a time.
1. Mobile home screen for HeartCraft Studio, following the Home row.
2. Mobile product screen for SKU RB-01 with a fresh or artificial rose picker.
3. Mobile checkout, then the UPI payment screen with a "checking your payment" state.
4. Mobile listing, cart and order tracking screens.
5. Desktop admin orders screen with a "payments to verify" queue.
