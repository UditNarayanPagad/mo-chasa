# Local and private preview setup

For Vercel, use [the Supabase project and environment setup](VERCEL.md). The local commands below use a separate SQLite database.

Tested on Linux with Node 24.22.3, npm 11 and Chromium. Use a current patched Node 24 release. The test runner uses /usr/bin/chromium or CHROMIUM_PATH and needs free ports 5192, 5194, 5196, 5197 and 5198. Run from the checkout. No external account, paid service or API key is needed.

    npm ci
    npm run prepare-deploy
    npm run preview

Open localhost port 5173 or use the Cloud HTTPS preview for that port. Preview binds all interfaces. Keep the gateway private. Use the same preview origin and browser for device records. Restart npm run preview after a workspace shutdown. After updates, rebuild, restart the Node process and reload the page. For a stale installed app, close its windows and reopen it. Clearing site data erases local records.

## Modes

Command | Database directory | Initial inventory
---|---|---
npm run dev | .data/local | Enquiry cards
npm run preview | .data/dev | Enquiry cards, existing preview accounts retained
node server.mjs preview --demo | .data/samples | Explicit test data only
npm start | .data/live | Empty until configured

The sample command requires a build and a private, isolated origin. DATA_DIR overrides these paths. Never reuse a directory across modes. Use separate ports or origins for each. Shell environment variables are read directly. See .env.example.

## Provision a shop operator

1. On a private instance, create a farmer account and verify the person and registration independently. Email ownership is not automatically checked. No default user or public administrator signup exists.
2. Run one of the following commands on the server, substituting the verified registration. The first targets the default Cloud preview. The second targets the default production database. For a custom database use the exact DATA_DIR from that server.

       DATA_DIR=.data/dev node server.mjs promote owner@example.org
       NODE_ENV=production node server.mjs promote owner@example.org

3. Sign in again. Role changes revoke existing sessions and recovery codes. Generate a fresh code under Account security. Open /admin on the same origin. In Manage shop check the shop contact details, pack sizes, prices and counts. Enable reservations per product only after checking applicable sales rules.
4. Use the staff command instead of promote for request handling without catalogue editing. Use demote to return to the farmer role. Keep at least one verified administrator.

## Production starting point

    npm ci
    npm run prepare-deploy
    export DATA_DIR=/srv/mo-chasa/data
    NODE_ENV=production node server.mjs catalogue
    PORT=5190 npm start

Provision that directory for the service user first. The catalogue command is optional. It installs enquiry-only illustrations once. Run it again after upgrading from the original 12-item catalogue to add the new items. Keep one shopkeeper account. Skip it for an empty store. Review DEPLOYMENT.md before public access. Use HTTPS for production cookies. Plain HTTP on a remote IP will not retain a production session.
