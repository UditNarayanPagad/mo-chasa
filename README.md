# Mo Chasa · ମୋ ଚାଷ

Mo Chasa is a multilingual farm record book and shop for Odisha. For hosting, follow the [Vercel + Supabase setup](VERCEL.md) for the PostgreSQL migration, environment variables and shopkeeper login. Local and Docker installs use Node 24 and SQLite. Start with the [setup guide](SETUP.md), then review [test coverage](TEST_REPORT.md), [progress](PROGRESS.md) and [public launch requirements](DEPLOYMENT.md).

    npm ci
    npm run build
    npm run preview

Use the private HTTPS preview on port 5173 or localhost on the same computer. Development with hot reload uses npm run dev and a different database.

## For farmers

- Choose Odia, Hindi or English. Open Account and select Create account, or use Sign in for an existing registration on this server. Generate a one-time recovery code under Account security and keep it somewhere private. Password recovery requires that code.
- Choose My farm to record plots and sowing dates. Link tasks, income, costs, irrigation and harvests to a field. Record harvests in kg to see yield per acre. Use this device only stores farm data in the current browser. Account offers an explicit copy into a registered account.
- Weather starts with Bhubaneswar. Search for another town or grant permission for a rounded location. Check dates and source before fieldwork.
- Browse fertilizers, seeds, supplies and rentals. Save favourites locally, compare up to three items, ask for availability or request a rental date. Only items the operator enables can be reserved for pickup. Check Requests for answers and status. No money is collected.
- Find the field diary, schemes, local prices, bookmarks and crop library under More. Crop checks are symptom prompts. Photos stay on device. Read aloud switches to Stop reading during playback.

## For the operator

Follow [account provisioning](SETUP.md) before collecting requests. In Account → Manage shop, publish real inventory, shop contact details, reports, notices, schemes and articles. Use Requests to reply, approve, decline, cancel or record fulfilment. Check [data sources](FREE_SERVICES.md) and the [API and import format](API.md) before publishing. The 12 illustrated starter entries have no price or stock claim. All images are illustrative.

## New dashboard workflows

- The home screen combines a local weather estimate, humidity, wind, rain total, crop check and shop shortcuts. Search under More also finds products by crop name. Open Local updates for due work, request updates and in-stock favourites.
- Enter a season budget when adding or editing a field. Linked costs update spending per acre and the remaining budget. The weekly planner shows tasks and expected harvests. Use the calendar icon to download an all-day event to your calendar. Diary, task and expense lists support month filters and CSV downloads.
- Open **/admin** on the same host or select **Account → Manage shop**. A shop administrator sees pending requests, low stock, popular items, recent sales and the rental calendar. Use Inventory to set prices, descriptions, quantities and low stock thresholds. Stock counts represent available units after approved holds.
- Sales & expenses records purchases, stock losses, shop costs and over-the-counter sales. A completed reservation or rental produces one unpaid entry. Record payment when collected. Printable receipts acknowledge payment. Tax invoice generation and online payment processing are unavailable.
- See [deployment](DEPLOYMENT.md) for the Docker and Node options. A new installation has a separate database. The preview account and business records are excluded from the repository.
