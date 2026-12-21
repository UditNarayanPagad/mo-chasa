# Runtime

## Hosted version

Vercel builds the frontend and a single Node function in api/[action].mjs. The Hono routes in cloud/app.mjs share input schemas and the forecast service with the local application. cloud/provider.mjs connects to the Supabase HTTPS APIs on the server. The SQL migration implements PostgreSQL transactions and per-user access checks. No SQLite files are needed. See [VERCEL.md](VERCEL.md).

## Local and Docker version

Node 24 hosts a same-origin Hono API. Vite supplies development assets. Preview and production serve the built dist directory. React handles the three languages, state-driven screens, calculators and accessible forms. Images and place search use local assets.

accounts.mjs handles local authentication, rate limiting and session lifecycle. commerce.mjs controls request transitions, stock movements and concurrency. transfer.mjs imports device records atomically. server.mjs controls database initialization, request validation, authorization, reports and static assets.

The database uses one local SQLite writer. Device-only records use IndexedDB with an explicit account copy action. The app reloads state after writes and periodically while visible. Offline support covers cached UI, calculators, local guides and device records. Online confirmation is required for shop requests.

Vite emits hashed bundles. version-sw.mjs fingerprints the build to change the worker cache version on release. public/sw.js caches the public shell, local artwork and place directory. It excludes API responses. Selected town forecasts have a separate expiring client cache.

weather-api.mjs handles the MET Norway connection. forecast.mjs aggregates intervals into seven Indian calendar days. mandi.mjs converts reviewed AGMARKNET files without sending account information or file metadata to an external service. See FREE_SERVICES.md.

## Dashboards

The public shell is served at / and /admin. The latter opens an administrator-only screen. Access to commercial operations is enforced on the server. The browser bundle contains no preconfigured accounts. The stock and accounting service uses one SQLite connection. The decision flow calls the ledger inside the same transaction for linked sales. Inventory updates carry a revision to reject stale writes. Paid statuses describe offline payments entered manually.

planner.tsx combines farm targets with dated tasks and exports individual events. reports.ts handles local downloads. Updates are in-app indicators derived from current records and device favourites. They refresh with app state. They do not send email, SMS or push messages.
