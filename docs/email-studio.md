# G-store email operations

## Send a buyer email

Open Orders, select the order, expand Email buyer and choose an eligible template. Preview email opens a sandboxed desktop or phone-width view. For an order note, add the message and choose Update preview. Open the invoice link to inspect the PDF when present. Test to store inbox includes real customer details and goes to the configured Gmail sender. Send to buyer asks for confirmation. A changed order or note needs a fresh preview.

## Create an automation

In Email Studio choose Automations. Drag choices into the matching steps or use each menu. For example, choose Order delivered, Opted-in buyers, 1 day and Review request. Preview example uses sample data. Save paused workflow, check its summary and activate only when ready. Pausing cancels scheduled messages. It cannot recall a message already in progress.

Triggers cover order requests, confirmations, shipments, deliveries, cancellations and refunds. Match requests, cancellations and refunds with their respective templates. Tracking requires a parcel code. Payment notes require recorded payment. Review requests require a delivered order and verified marketing consent. Use Email & Marketing for promotions and subscriber campaigns.

The worker processes due mail on its next available run. The delay is a minimum. The first matching rule for a given automated template and order wins. Existing transactional notifications run independently. Avoid adding another message that duplicates a built-in notification.

## Read history

Email Studio lists order notifications, direct messages, workflow events and individual campaign records in pages of 50. Search applies to the current page. View email opens stored HTML for new manual and workflow messages. Other entries are event records. Attachments are not retained here. Login codes, recovery links and Supabase Auth messages are excluded. Accepted means the mail service accepted the send, not confirmed inbox delivery. For an unconfirmed or stalled send, check Gmail Sent before manually sending again. The worker does not automatically repeat uncertain workflow sends.

## Code path

- seller.js connects order actions and seller navigation to email-desk.js. records.css controls the layout.
- cloud.js supplies the signed-in session. api/order-mail.js checks seller access. server/direct-mail.js loads the order and issued bill, renders via brand-studio.js and compares the approved preview fingerprint before sending. Each direct request reserves a unique ID.
- Supabase migrations define private rules, scheduled jobs, the seller-only history API and triggers. api/payment-sync.js uses the existing worker ticket to claim due jobs, check eligibility and record results. Keep the worker running.
- mail-studio.js manages marketing audiences and campaigns. Standard operational emails still use api/order-mail.js.
- Google sign-in uses Supabase OAuth with PKCE. Register the Supabase callback URL in Google Cloud. Configure the web client ID and secret in Supabase Authentication > Sign In / Providers > Google. Allow the G-store account redirect ending in /account?confirmed=1. Keep secrets out of GitHub. The customer button appears only when the provider is enabled. Test a new and returning account before advertising availability.
