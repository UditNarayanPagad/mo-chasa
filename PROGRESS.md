# Mo Chasa status

## Implemented and exercised

- Same-origin Node API, private SQLite records, React interface in English, Odia and Hindi, installable shell and device-only IndexedDB records.
- Registration, checked login, preview cookie fallback, logout, password change, recovery codes, session revocation, data download and farmer account deletion. Optional device-to-account copy preserves field links.
- Administrator and staff permissions, illustrated shop, search, comparison, favourites, enquiries, replies, rental approvals and opt-in stock reservations with cancellation, fulfilment, expiration and inventory history.
- Field diary, field-linked tasks, harvest and financial summaries, 17 calculators, guided symptom check, 16 illustrated crop guides, 9 scheme resources, bookmarks, read-aloud controls and search.
- MET Norway seven-day forecasts and town search. Personal price notebook, offer calculations, administrator reports and reviewed AGMARKNET JSON import.
- See TEST_REPORT.md for automated checks, live weather and the production restore drill.

## Owner setup and pending work

The operator must verify an account before promotion, publish real stock, supply business details and validate product restrictions. The preview does not confer staff privileges on any existing registration. Use SETUP.md and DEPLOYMENT.md.

Local authentication uses an email identifier. For Vercel, Supabase Auth, PostgreSQL and product photos require the separate setup in [VERCEL.md](VERCEL.md). OAuth, MFA, automatic mandi updates, official programme synchronization, payments, SMS, push, AI disease classification, cloud speech, expert case routing and public hosting are not configured. Some require credentials, licensed datasets, provider review or paid arrangements. No billing has been enabled.

Remaining engineering includes multi-store and batch inventory, advanced accounting, continuous offline sync with conflict resolution, large-dataset pagination and migration of existing SQLite data to managed services. Review weather limits, portal status, translations, crop guidance, privacy and accessibility with appropriate specialists before public rollout.

## Farmer and operator dashboard release

- The refreshed home screen includes a local forecast summary, product search under More, favourites in stock and reminders under Local updates. Field budgets, cost per acre, a weekly task and harvest planner, calendar downloads and filtered CSV exports are available with local and account records.
- /admin has an operator sidebar, stock alerts, request and rental views, sales totals, purchases, stock loss, shop expenses, payment status, printable receipts and inventory and book exports. Completion of new pickups and rentals posts a linked sale. Financial access requires the administrator role.
- The Compose setup runs a non-root Node service with a named SQLite volume, health check and a loopback host port. Configure a verified administrator on the deployment separately.
- Receipts acknowledge offline payments. Partial payments, refunds of fulfilled requests, tax calculations, automated billing and accounting profit are outside this release. Inventory tracks totals per listing. No automatic batch expiry or supplier reconciliation is included.
