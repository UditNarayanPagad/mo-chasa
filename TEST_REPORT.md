# Release checks

npm run prepare-deploy passed on Node 24.22.3 with Prettier, TypeScript, Vite and the Node test runner. The runner reported 34 passed results including five parent tests, zero failed and zero skipped. npm audit reported zero known vulnerabilities. The browser suites use local Chromium and temporary databases.

- Production tests cover private records, authorization, booking capacity, a pickup approval through the UI, stock history, field ownership, multilingual navigation, ten viewport widths, local photo preview, guided symptoms, offline calculators, device persistence and account transfer. All 17 calculators have example inputs. The mandi adapter tests dates, units, attribution and metadata exclusion.
- Preview tests strip cookies in both directions and repeat sign-in with browser storage denied. A pending rental continues after registration. With tab storage, reload retains the session. Other checks include login errors, one-time recovery, password changes, session invalidation, deletion, transfer retries and rollback, staff permissions, unpriced items, replies, two simultaneous approvals for one unit, stale edits, expiry, cancellation, fulfilment and online backup integrity.
- Explicit sample fixtures cover shop groups, search, image elements, favourites, price filtering, comparison, stop reading, bookmarks, schemes, crop guides, field diary, yield, tasks, expenses, market quotes, weather aggregation and fallback consent. Forecast tests use deterministic data. Browser speech is simulated.
- The dashboard tests in operations.test.mjs cover administrator-only access, purchases, losses, expenses, counter sales, retries, reversals, linked pickups and rentals, inventory and payment filters, CSV downloads, receipts, seasonal budgets, calendar export and small screens. A separate Chromium print check produced a single-page receipt PDF.

The Docker image built and ran as an unprivileged user. With an empty volume, the health endpoint and /admin responded, the catalogue command added 12 enquiry-only listings and the same listings were present after a container restart. Docker Compose configuration validation passed.

An independent clean install with production dependencies only was run on loopback. Registration issued an HttpOnly Secure cookie and no preview ticket. A test account and field persisted after a process restart. A backup restored in a separate directory passed integrity checks. Old sessions were cleared and the test login and field were verified again.

On port 5173, the shell, health endpoint and public state returned HTTP 200 through a non-loopback interface. A 375-pixel Chromium check showed all 12 enquiry cards and seven live MET Norway forecast days each for Bhubaneswar and Cuttack. Mobile home, sign-in and catalogue screenshots were inspected. The external owner-authenticated preview gateway was not tested end-to-end.

## Vercel and Supabase

The Vercel CLI completed a local production build with Node 24 project settings. The generated output included the Vite assets, admin rewrite and one Node 24 function. Its health and state handlers ran against test responses. No Supabase secret was bundled into the frontend.

The cloud suite runs the SQL migration on PGlite PostgreSQL with local fixtures for the Auth and Storage tables and HTTP endpoints. It checks database permissions and RLS, login, confirmation, refresh, revocation, recovery codes, account removal, private records, device copy rollback, stock, payments, rental capacity and admin uploads. Chromium exercised a mobile admin login, reload and product photo upload. These checks do not establish live hosted Auth delivery, production routing or storage permissions on a specific Supabase project. Verify those with [the deployment checklist](VERCEL.md).

Coverage is representative. Camera hardware, physical phones, live voice output, GPS, third-party government portals, public hosting, load tolerance and independent accessibility, security and agricultural reviews remain outstanding.
