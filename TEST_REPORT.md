# Release checks

The production build and formatting checks on changed files passed. The four test runs reported 40 passing results including parent tests, zero failures and zero skips. The browser suites use local Chromium and temporary databases.

The phone tests covered Indian mobile number normalization, PIN login, SMS verification and resend, invalid codes, account recovery and deletion. The cloud tests used simulated SMS and an isolated PostgreSQL database. Real SMS delivery needs a configured provider.

The shop dashboard test checked the date and filter in the Google URL, clipboard contents, JSON validation, price review, the 375-pixel layout and confirmed import. The test used a sample price and did not verify live Google results.

- Production tests cover private records, authorization, booking capacity, a pickup approval through the UI, stock history, field ownership, multilingual navigation, ten viewport widths, local photo preview, guided symptoms, offline calculators, device persistence and account transfer. All 17 calculators have example inputs. The mandi adapter tests dates, units, attribution and metadata exclusion.
- Preview tests strip cookies in both directions and repeat sign-in with browser storage denied. A pending rental continues after registration. With tab storage, reload retains the session. Other checks include login errors, one-time recovery, password changes, session invalidation, deletion, transfer retries and rollback, staff permissions, unpriced items, replies, two simultaneous approvals for one unit, stale edits, expiry, cancellation, fulfilment and online backup integrity.
- Explicit sample fixtures cover shop groups, search, image elements, favourites, price filtering, comparison, stop reading, bookmarks, schemes, crop guides, field diary, yield, tasks, expenses, market quotes, weather aggregation and fallback consent. Forecast tests use deterministic data. Browser speech is simulated.
- The dashboard tests in operations.test.mjs cover administrator-only access, purchases, losses, expenses, counter sales, retries, reversals, linked pickups and rentals, inventory and payment filters, CSV downloads, receipts, seasonal budgets, calendar export and small screens. A separate Chromium print check produced a single-page receipt PDF.

In the earlier 12-item release, the Docker image built and ran as an unprivileged user. With an empty volume, the health endpoint and /admin responded, the catalogue command added 12 enquiry-only listings and the same listings were present after a container restart. Docker Compose configuration validation passed.

An independent clean install with production dependencies only was run on loopback. Registration issued an HttpOnly Secure cookie and no preview ticket. A test account and field persisted after a process restart. A backup restored in a separate directory passed integrity checks. Old sessions were cleared and the test login and field were verified again.

In the earlier 12-item release on port 5173, the shell, health endpoint and public state returned HTTP 200 through a non-loopback interface. A 375-pixel Chromium check showed all 12 enquiry cards and seven live MET Norway forecast days each for Bhubaneswar and Cuttack. Mobile home, sign-in and catalogue screenshots were inspected. The external owner-authenticated preview gateway was not tested end-to-end.

## Odisha search, shop and fieldwork update

Live MET Norway queries from the server returned HTTP 200 and seven forecast days for Balianta (Khordha), Banjipali (Balangir, PIN area estimate) and Kakatpur (Puri). The directory has 8,845 entries across 30 districts. Coordinate accuracy has not been independently checked for every location.

The Chromium production test disables networking after service worker installation. It saves an entry with crop, variety, growth stage, material, conditions and labour, runs a guided check with a local photo and saves the result. It verifies both records after a reload, searches for Balianta by an Odia PIN code offline, checks the Google link after reconnecting and transfers device records into an account. Separate tests cover registration with a four-digit PIN, wrong PIN handling, same-browser login, missing device key, new product categories, guidance and comparison.

The second Supabase migration is applied twice in the isolated PostgreSQL suite. Tests check the 24-item catalogue, single owner constraint, stock-linked sprayer and spare part sales and rejection of rental requests for those items. The SQLite preview catalogue upgrade also produced 24 listings after running twice.

## Sign-in and recovery

Chromium blocked a five-digit registration before submission and signed in with a six-digit password from a second browser profile. The four-digit PIN remained browser-specific. The preview shopkeeper login was also verified on a mobile viewport through dashboard reload and logout.

The cloud suite passed again after adding revoked-session cleanup. It exercised confirmation resend with simulated mail delivery, six-digit password changes, the project-owner recovery SQL, single-use codes, expired sessions and error messages for provider restrictions. No live customer account or hosted email provider was used in these tests.

## Vercel and Supabase

The Vercel CLI completed a local production build with Node 24 project settings. The generated output included the Vite assets, admin rewrite and one Node 24 function. Its health and state handlers ran against test responses. No Supabase secret was bundled into the frontend.

The cloud suite runs the SQL migration on PGlite PostgreSQL with local fixtures for the Auth and Storage tables and HTTP endpoints. It checks database permissions and RLS, login, confirmation, refresh, revocation, recovery codes, account removal, private records, device copy rollback, stock, payments, rental capacity and admin uploads. Chromium exercised a mobile admin login, reload and product photo upload. These checks do not establish live hosted Auth delivery, production routing or storage permissions on a specific Supabase project. Verify those with [the deployment checklist](VERCEL.md).

Coverage is representative. Camera hardware, physical phones, live voice output, GPS, third-party government portals, public hosting, load tolerance and independent accessibility, security and agricultural reviews remain outstanding.
