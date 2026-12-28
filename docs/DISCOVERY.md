# SNEHFETTI discovery and search monitoring

## Publish genuine listings

Use Admin → Catalog & inventory to edit a product. Add accurate contents, dimensions, customisation limits, price, stock and original photos. Review the generated title and description in SEO settings. Read the live detail page after publishing. Explicit test descriptions and sample listings stay out of the sitemap. Removing test language only makes sense once the product is ready to order.

The homepage and the gift guide link to the shop. Keep a stable product slug. Check that the public URL loads with a single heading, its own canonical URL and the same price and availability shown in the shop. Only open order requests when the store can fulfil them.

## Verify ownership

1. In Google Search Console, add the URL-prefix property https://g-store-bice.vercel.app/ using the business owner's Google account. Select HTML tag verification.
2. In Bing Webmaster Tools add the same store address and choose HTML meta tag verification, or import a verified Search Console property.
3. Save only the public content values of the two tags as GOOGLE_SITE_VERIFICATION and BING_SITE_VERIFICATION in the Vercel project's production environment. Use the account owner's own codes. Do not publish passwords, access tokens or complete tags.
4. Redeploy and verify the homepage in the two tools. Keep verification active. Submit https://g-store-bice.vercel.app/sitemap.xml and inspect the homepage, shop, guide and each real product URL.
5. Check the rich results report after Google crawls a published product. Review field data for mobile loading, interactivity and layout shift as it becomes available.

## Measure progress

- First 30 days — save the baseline for indexed URLs, impressions, clicks, CTR, average position and actual orders. Check coverage and fix broken internal links. Keep private pages out of the sitemap.
- Days 31–60 — export Search Console Performance → Search results as CSV and unzip. Load Queries.csv in Admin → Marketing insights. Review the queries at positions 4–20 with the most impressions. Compare each with the page Google selected. Address missing product facts, delivery questions and accurate photos. Compare the same time range and country on each export.
- Days 61–90 — compare clicks and fulfilled orders with the baseline. Review competing public pages for questions the store can answer from experience. Seek genuine supplier or local collaborations. Only claim an eligible business profile using verified business information.

The CSV is processed inside the seller tab. No analytics or advertising account is connected by the code. The optional recently viewed shelf stores up to four product IDs on the current device and clears them on opt-out. The llms.txt file provides a public navigation summary. It offers no indexing guarantee.
