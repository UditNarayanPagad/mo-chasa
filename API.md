# Same-origin HTTP API

GET /healthz checks the process and database. GET /api/state returns public rows, user when signed in, role-scoped private rows, demo and shopConfigured. Administrators also receive the latest 100 inventory movements. API responses are not cached. Use JSON and X-Mo set to 1 on POST. Preserve the session cookie.

## Authentication

- POST /api/auth takes email, password and a boolean register. Verify the matching account via GET /api/state before treating authentication as complete. Browser preview can exchange its temporary ticket once via POST /api/tab. Production does not expose this route.
- POST /api/logout revokes the current session.
- POST /api/security requires the current password and action code, revoke, change or delete. Change requires replacement. Delete requires confirmEmail. See SECURITY.md.
- POST /api/recover requires email, one-time code and a new password. Sign in again afterward.

## Records and requests

- POST /api/save accepts kind and flat fields, plus id to update. See schemas in server.mjs. POST /api/remove takes id. A farm accepts optional variety, soilType, waterSource, target and notes. Diary, expense, assessment and task records can reference a farm the same user owns with fieldId. Remove or unlink dependent records before deleting a field.
- POST /api/transfer accepts a UUID deviceId and an array of up to 500 device rows, subject to the 64 KiB body limit. A transaction maps local field references to account IDs and skips previously copied records.
- Product edits return the current revision in state. Resubmit that revision on edit. Set reservable to the string on to allow pickup of a non-machine product. Omit it to disable new reservations. Products support a local illustration index and pack.
- Enquiries require product and notes. Bookings require product and date in YYYY-MM-DD format. Reservations require product, quantity and the current revision. Submissions await review. A pickup request expires in 24 hours. Approval holds stock for 48 hours. Rental capacity is per machine listing and IST date. Unpriced listings cannot be approved until stocked.
- POST /api/decision takes id and status. Operators can mark requests accepted or declined. Accepting help or enquiry requires reply. The owner or operator can cancel pending requests and approved bookings or holds using cancelled. Only operators can mark approved bookings or holds fulfilled.

## Shop reports

POST /api/import takes kind market or weather and reports, an array of 1–50 objects. Exact duplicate reports are skipped. A market entry needs name with commodity, variety and unit, location, date, source and numeric price in rupees. Weather needs name, location, date, source and rain probability in percent.

Manage shop accepts a JSON array of reports. The market file picker also reads an AGMARKNET JSON array or records envelope. Fields are state, district, market, commodity, optional variety and grade, arrival_date in DD/MM/YYYY and modal_price in rupees per quintal. Check the original release, dates, unit and licence before confirming. Only normalized rows are submitted. File limit is 64,000 bytes. All published reports are public. Live forecasts are separate.

GET /api/weather accepts lat and lon in the Indian region with up to four decimal places and returns MET Norway Locationforecast data. See FREE_SERVICES.md for provider terms.

Common errors include 400 for invalid input, 401 for authentication failure, 403 for insufficient permissions, 404 for a missing item, 409 for a conflict, 413 for oversized bodies, 415 for missing JSON content type, 429 for rate limits and 503 for unavailable weather.
