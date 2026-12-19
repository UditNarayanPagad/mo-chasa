# Single-host deployment

The current release targets a private, single-shop installation. Public access needs the review below. Cloud preview is temporary and owner-only. A repository push does not start a hosted service.

1. Build with a current Node 24 release, npm and Chromium using the commands in SETUP.md. Keep production data outside the checkout. Back up before updating.
2. On a persistent Linux host, run as an unprivileged account with a private data directory. A minimal release needs dist, package.json, package-lock.json, server.mjs, accounts.mjs, commerce.mjs, transfer.mjs, weather-api.mjs and forecast.mjs. Install dependencies with npm ci --omit=dev. Keep all paths relative to the release working directory.
3. Serve one process under a supervisor. Export DATA_DIR and PORT as shown below. Use the optional catalogue command in SETUP.md only if the operator wants unpriced enquiry cards.

       DATA_DIR=/srv/mo-chasa/data PORT=5190 npm start

4. Use a same-origin HTTPS reverse proxy forwarding to loopback port 5190. Preserve cookies, custom headers and request bodies. Do not cache /api or log passwords, tickets, cookies, private bodies or GPS coordinates. Rate-limit requests at the edge. Allow outbound HTTPS to api.met.no and configure a reachable contact in weather-api.mjs.
5. Monitor GET /healthz, API latency, rejected requests, weather availability, disk space and backups. Check registration, sign-in after a reload, sign-out, an isolated farm record, private requests, stock counts, weather, service worker updates and a real mobile install before opening traffic.
6. Keep a previous release and a pre-upgrade snapshot. For rollback stop writes, verify schema compatibility and restore only if needed following DATABASE.md. Preserve intervening user changes.

## Public launch requirements

Verify shop ownership and staff roles, contact details, pricing, inventory, licensing and sales restrictions. Set retention and privacy policies. Establish verified account ownership, recovery support and MFA for operators. Review proxy limits, monitor abuse, schedule off-host backups and run independent security, accessibility, restore, load and physical-device tests. Validate advice with local agricultural experts, have native speakers review translations and recheck all government links. Follow FREE_SERVICES.md before scaling.

Static Cloudflare Pages alone cannot run the Node and SQLite API. A managed identity or multi-host migration requires a separate project, verified provider terms, schema and data migration, row-level authorization tests and rollout approval. No public host, paid service or provider account is provisioned.
