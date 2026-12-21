# Mo Chasa · ମୋ ଚାଷ

Mo Chasa is a multilingual farm record book and shop for Odisha. For hosting, follow the [Vercel + Supabase setup](VERCEL.md) for the PostgreSQL migration, environment variables and shopkeeper login. Local and Docker installs use Node 24 and SQLite. Start with the [setup guide](SETUP.md), then review [test coverage](TEST_REPORT.md), [progress](PROGRESS.md) and [public launch requirements](DEPLOYMENT.md).

    npm ci
    npm run build
    npm run preview

Use the private HTTPS preview on port 5173 or localhost on the same computer. Development with hot reload uses npm run dev and a different database.

## Updating a hosted shop

Install [the second migration](supabase/migrations/202612210002_supplies.sql) after the initial schema. See [hosted setup](VERCEL.md) for details. New products start as enquiries. Set a real price and stock in Inventory and enable reservations to offer pickup. Equipment for sale and spare parts are separate from rentals. Compare shows up to three items from this catalogue.

## For farmers

- Choose Odia, Hindi or English. Open Account and select Create account, or use Sign in for an existing registration on this server. Generate a one-time recovery code under Account security and keep it somewhere private. Password recovery requires that code.
- Choose My farm to record plots and sowing dates. Link tasks, income, costs, irrigation and harvests to a field. Record harvests in kg to see yield per acre. Use this device only stores farm data in the current browser. Account offers an explicit copy into a registered account.
- A four-digit PIN works in the same browser on a personal device. Use a long password across devices. For hosted accounts, use a reachable email and confirm it. Before clearing browser data or changing phones save a recovery code outside the browser.
- Weather starts with Bhubaneswar. Find Odisha postal localities by village name, district or PIN code. Check the district in the result. A PIN-area estimate uses the postal region when a location has no reliable coordinates. Search for another town or grant permission for a rounded location. Check dates and source before fieldwork.
- Browse fertilizers, seeds, supplies and rentals. Save favourites locally, compare up to three items, ask for availability or request a rental date. Only items the operator enables can be reserved for pickup. Check Requests for answers and status. No money is collected.
- Open the app once online and let it finish installing its offline files. Use Scan crop offline for guidance based on your answers. The photo is a private preview. Save checks on this device, then use Account to copy local records when connected. Open Field diary to select a plot, review its season and record inputs, soil conditions, work and harvest. Google links appear online and send the search only when opened.
- Find the field diary, schemes, local prices, bookmarks and crop library under More. Crop checks are symptom prompts. Photos stay on device. Read aloud switches to Stop reading during playback.

## For the operator

Follow [account provisioning](SETUP.md) before collecting requests. In Account → Manage shop, publish real inventory, shop contact details, reports, notices, schemes and articles. Use Requests to reply, approve, decline, cancel or record fulfilment. Check [data sources](FREE_SERVICES.md) and the [API and import format](API.md) before publishing. The 24 illustrated starter entries have no price or stock claim. All images are illustrative.

## New dashboard workflows

- The home screen combines a local weather estimate, humidity, wind, rain total, crop check and shop shortcuts. Search under More also finds products by crop name. Open Local updates for due work, request updates and in-stock favourites.
- Enter a season budget when adding or editing a field. Linked costs update spending per acre and the remaining budget. The weekly planner shows tasks and expected harvests. Use the calendar icon to download an all-day event to your calendar. Diary, task and expense lists support month filters and CSV downloads.
- Open **/admin** on the same host or select **Account → Manage shop**. A shop administrator sees pending requests, low stock, popular items, recent sales and the rental calendar. Use Inventory to set prices, descriptions, quantities and low stock thresholds. Stock counts represent available units after approved holds.
- Sales & expenses records purchases, stock losses, shop costs and over-the-counter sales. A completed reservation or rental produces one unpaid entry. Record payment when collected. Printable receipts acknowledge payment. Tax invoice generation and online payment processing are unavailable.
- See [deployment](DEPLOYMENT.md) for the Docker and Node options. A new installation has a separate database. The preview account and business records are excluded from the repository.

### Daily market prices

Open **Shop & updates → Market prices** in the administrator dashboard. Enter an optional district, mandi or crop and use **Search Google** to find the official reports. **Copy prompt** copies the requested AGMARKNET fields and JSON format for a search assistant with access to current sources. Both use today's Indian date. If official figures are unavailable, wait for publication.

Cross-check the source, licence, arrival date and modal price per quintal before publishing. Paste the JSON into the review box for up to 50 Odisha records dated today. Check every row and confirm publication. The existing file upload remains available for reviewed exports. Searches and publication are manual.

### Mobile accounts

Farmers can enter a 10-digit Indian mobile number instead of an email. Before using phone accounts on Vercel, follow the [Supabase migration and SMS instructions](VERCEL.md#mobile-registration). Store a recovery code securely. Local SQLite installations do not verify phone ownership.
