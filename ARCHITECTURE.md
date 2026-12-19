# Runtime

Node 24 hosts a same-origin Hono API. Vite supplies development assets. Preview and production serve the built dist directory. React handles the three languages, state-driven screens, calculators and accessible forms. Images and place search use local assets.

accounts.mjs handles local authentication, rate limiting and session lifecycle. commerce.mjs controls request transitions, stock movements and concurrency. transfer.mjs imports device records atomically. server.mjs controls database initialization, request validation, authorization, reports and static assets.

The database uses one local SQLite writer. Device-only records use IndexedDB with an explicit account copy action. The app reloads state after writes and periodically while visible. Offline support covers cached UI, calculators, local guides and device records. Online confirmation is required for shop requests.

Vite emits hashed bundles. version-sw.mjs fingerprints the build to change the worker cache version on release. public/sw.js caches the public shell, local artwork and place directory. It excludes API responses. Selected town forecasts have a separate expiring client cache.

weather-api.mjs handles the MET Norway connection. forecast.mjs aggregates intervals into seven Indian calendar days. mandi.mjs converts reviewed AGMARKNET files without sending account information or file metadata to an external service. See FREE_SERVICES.md.
