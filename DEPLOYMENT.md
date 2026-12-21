# Deployment options

Follow [VERCEL.md](VERCEL.md) to deploy the Vite frontend and Node function on Vercel with Supabase Auth, PostgreSQL and Storage. Use the instructions below for a persistent SQLite host. Review the public launch requirements for both options.

## Single-host deployment

The current release targets a private, single-shop installation. Public access needs the review below. Cloud preview is temporary and owner-only. A repository push does not start a hosted service.

## Docker Compose

Run the following on a private Linux host with Docker Compose v2. The web app binds to loopback port 5190 on the host. Its SQLite database is kept on the named shop-data volume at /var/lib/mo-chasa. Keep a single replica, the same Compose project name and persistent storage across releases.

    docker compose up -d --build
    curl --fail http://127.0.0.1:5190/healthz
    docker compose exec shop node server.mjs catalogue

The last command is optional. It creates 24 enquiry-only listings with no stock claims. A fresh database has no users. The preview credentials are specific to that preview.

1. With registration still private, open the site on localhost or through your own HTTPS proxy. Register and independently verify the intended shop owner's email and account. Replace the example address in the following command.
2. Grant the role from the server console. Sign in again at /admin. Enter real prices, available quantities, business details and reorder levels. Confirm the operational and legal requirements below before accepting requests.

       docker compose exec shop node server.mjs promote owner@example.org

3. Back up before upgrades. Copy the reported snapshot to protected storage off the host. Never delete the data volume when updating.

       docker compose exec shop node server.mjs backup

For other Docker hosts, build the Dockerfile and attach a persistent writable volume at /var/lib/mo-chasa owned by the node user (UID 1000). Set PORT to the internal port your host expects. Configure HTTPS and forward all paths, including /admin and /api. An ephemeral filesystem loses accounts and shop records on replacement. For a trusted corporate proxy that re-signs npm connections, the optional BuildKit secret npm_ca supplies a CA certificate only during npm ci. Keep TLS verification enabled.

## Direct Node install and hosting checks

1. Build with a current Node 24 release, npm and Chromium using the commands in SETUP.md. Keep production data outside the checkout. Back up before updating.
2. On a persistent Linux host, run as an unprivileged account with a private data directory. A minimal release needs dist, package.json, package-lock.json, server.mjs, mobile.mjs, schemas.mjs, supplies.mjs, accounts.mjs, commerce.mjs, ledger.mjs, transfer.mjs, weather-api.mjs and forecast.mjs. Install dependencies with npm ci --omit=dev. Keep all paths relative to the release working directory.
3. Serve one process under a supervisor. Export DATA_DIR and PORT as shown below. Use the optional catalogue command in SETUP.md only if the operator wants unpriced enquiry cards.

       DATA_DIR=/srv/mo-chasa/data PORT=5190 npm start

4. Use a same-origin HTTPS reverse proxy forwarding to loopback port 5190. Preserve cookies, custom headers and request bodies. Do not cache /api or log passwords, tickets, cookies, private bodies or GPS coordinates. Rate-limit requests at the edge. Allow outbound HTTPS to api.met.no and configure a reachable contact in weather-api.mjs.
5. Monitor GET /healthz, API latency, rejected requests, weather availability, disk space and backups. Check registration, sign-in after a reload, sign-out, an isolated farm record, private requests, stock counts, weather, service worker updates and a real mobile install before opening traffic.
6. Keep a previous release and a pre-upgrade snapshot. For rollback stop writes, verify schema compatibility and restore only if needed following DATABASE.md. Preserve intervening user changes.

## Public launch requirements

Verify shop ownership and staff roles, contact details, pricing, inventory, licensing and sales restrictions. Set retention and privacy policies. Establish verified account ownership, recovery support and MFA for operators. Review proxy limits, monitor abuse, schedule off-host backups and run independent security, accessibility, restore, load and physical-device tests. Validate advice with local agricultural experts, have native speakers review translations and recheck all government links. Follow FREE_SERVICES.md before scaling.

Static Cloudflare Pages alone cannot run the Node and SQLite API. Moving existing SQLite accounts or business data to a new cloud project requires a separate data migration. No public host, paid service or provider account is provisioned.
