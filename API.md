# Same-origin HTTP API

GET /healthz checks the process and database. GET /api/state returns public rows, user when signed in, role-scoped private rows, demo and shopConfigured. Administrators also receive the latest 100 inventory movements. API responses are not cached. Use JSON and X-Mo set to 1 on POST. Preserve the session cookie.

## Vercel differences

The cloud API uses Supabase Auth. A registration that needs email confirmation returns 202 and confirmation set to true. An unconfirmed login returns 412. After clicking the confirmation link, sign in again. GET /api/healthz checks the database function. GET /api/state includes cloud set to true. The tab ticket route is unavailable. POST /api/image takes a JPEG body up to 512 KiB with X-Mo and administrator cookies. It returns a public product image UUID in photo. Supply photo on product saves to retain the image. The built-in illustration remains available.

## Authentication

The existing email field accepts either an email or a 10-digit Indian mobile number. Mobile identifiers are normalized to +91 followed by ten digits. On Supabase, a 202 response with sms set to true requires a second POST to /api/auth with email (the same number) and smsCode. POST /api/resend with the same identifier requests another code.

- POST /api/auth takes email, password and a boolean register. Verify the matching account via GET /api/state before treating authentication as complete. Browser preview can exchange its temporary ticket once via POST /api/tab. Production does not expose this route.
- POST /api/resend is available on Supabase deployments. It accepts an email or mobile number and requests a fresh sign-up confirmation under the same rate limits as login. Success does not confirm that an account exists. Auth responses can include a safe reason such as mailLimit, mailUnavailable, authDisabled or passwordRejected.
- POST /api/logout revokes the current session.
- POST /api/security requires the current password and action code, revoke, change or delete. Change requires replacement. Delete requires confirmEmail. See SECURITY.md.
- POST /api/recover requires email, one-time code and a new password. Sign in again afterward.

## Records and requests

- POST /api/save accepts kind and flat fields, plus id to update. See schemas.mjs. POST /api/remove takes id. A farm accepts optional variety, soilType, waterSource, target and notes. Diary, expense, assessment and task records can reference a farm the same user owns with fieldId. Remove or unlink dependent records before deleting a field.
- POST /api/transfer accepts a UUID deviceId and an array of up to 500 device rows, subject to the 64 KiB body limit. A transaction maps local field references to account IDs and skips previously copied records.
- Product edits return the current revision in state. Resubmit that revision on edit. Set reservable to the string on to allow pickup of a non-machine product. Omit it to disable new reservations. Products support a local illustration index from 0 to 47 and pack. Categories equipment and partSale are for sale. Only machine accepts rentals.

Field diary activities also accept crop, variety, growth, material, conditions and numeric labour hours. Sowing, transplanting, weeding and spraying use event codes sowing, transplant, weeding and spray. Crop checks can store age, part, color, last and symptoms. Photos remain local previews.
- Enquiries require product and notes. Bookings require product and date in YYYY-MM-DD format. Reservations require product, quantity and the current revision. Submissions await review. A pickup request expires in 24 hours. Approval holds stock for 48 hours. Rental capacity is per machine listing and IST date. Unpriced listings cannot be approved until stocked.
- POST /api/decision takes id and status. Operators can mark requests accepted or declined. Accepting help or enquiry requires reply. The owner or operator can cancel pending requests and approved bookings or holds using cancelled. Only operators can mark approved bookings or holds fulfilled.

## Shop reports

POST /api/import takes kind market or weather and reports, an array of 1–50 objects. Exact duplicate reports are skipped. A market entry needs name with commodity, variety and unit, location, date, source and numeric price in rupees. Weather needs name, location, date, source and rain probability in percent.

Manage shop accepts a JSON array of reports. The market file picker also reads an AGMARKNET JSON array or records envelope. Fields are state, district, market, commodity, optional variety and grade, arrival_date in DD/MM/YYYY and modal_price in rupees per quintal. Check the original release, dates, unit and licence before confirming. Only normalized rows are submitted. File limit is 64,000 bytes. All published reports are public. Live forecasts are separate.

GET /api/weather accepts lat and lon in the Indian region with up to four decimal places and returns MET Norway Locationforecast data. See FREE_SERVICES.md for provider terms.

Common errors include 400 for invalid input, 401 for authentication failure, 403 for insufficient permissions, 404 for a missing item, 409 for a conflict, 413 for oversized bodies, 415 for missing JSON content type, 429 for rate limits and 503 for unavailable weather.

## Owner books

Only administrators can call these endpoints. Staff may fulfil requests, which writes the linked entry within the same stock transaction. Monetary amounts in the books are integer paise. Product prices elsewhere in the app are in rupees.

GET /api/books?month=YYYY-MM returns the selected month plus open sales and rental balances from other months. Dates default to the current Indian month. Exclude voidOn rows from reports and filter by day before adding up monthly amounts. Sales totals include unpaid amounts. Purchase and expense amounts are recorded costs. These are management reports and do not calculate accounting profit.

POST /api/books takes a type, a client-generated UUID key, date (no future entries) and an optional note of up to 180 characters. Reuse the key only when retrying the same operation.

- sale accepts product ID, current revision, integer quantity and paid boolean. The server uses the current catalogue price.
- purchase accepts product ID, revision, quantity and the total cost in paise. It adds stock.
- damage accepts product ID, revision, quantity and a required note. It deducts damaged or lost units.
- overhead accepts a total in paise and a required note. It does not affect inventory.
- settle and void instead require only type and the entry id. Settlement marks the full balance paid today. Voiding a manual entry reverses its stock change when the item still matches and stock permits. Request-linked entries cannot be voided from the ledger.

Product records accept description and an optional nonnegative integer reorder threshold. Only administrators see the threshold. The dashboard flags positive stock at or below that threshold, defaulting to five units. Farm records accept an optional positive budget in rupees.
