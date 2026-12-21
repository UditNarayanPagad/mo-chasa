# Deploy Mo Chasa with Vercel and Supabase

Use this guide for a new hosted shop. The web frontend and Node 24 API deploy together from GitHub. Supabase provides PostgreSQL, password authentication and public product photos. No Docker installation or database connection string is required. Existing SQLite users, shop records and preview passwords stay on their original server. Local guest records are specific to the browser and site origin.

Check [Vercel plan eligibility](https://vercel.com/docs/plans/hobby) before deploying. Hobby is for personal, non-commercial use. A business shop should use a plan that allows commercial use. Check [Supabase quotas](https://supabase.com/pricing) and backup requirements. This repository does not purchase any services.

## Mobile registration

After the first two migrations, run [202612210003_mobile.sql](supabase/migrations/202612210003_mobile.sql) once in the Supabase SQL Editor. Existing email logins remain valid. The new migration accepts confirmed Indian phone identities and invalidates recovery codes after phone changes.

Under **Authentication → Sign In / Providers → Phone**, enable phone sign-up, configure a [supported SMS provider](https://supabase.com/docs/guides/auth/phone-login), and require phone confirmation. Check India SMS template and sender requirements with your provider. SMS charges may apply. Configure SMS rate limits before enabling registrations. Verify delivery on a number you control.

Farmers can use an Indian mobile number with or without +91 instead of email. Choose a password or a device PIN, verify the SMS code, and save a recovery code under Account security. Phone users share their number with the shop when submitting requests. Shop administrator setup still requires a confirmed email. The standalone SQLite installation accepts mobile numbers as unverified usernames and never sends SMS.

## Existing Supabase project

If you already installed 202612210001_mo_chasa.sql, first apply [202612210002_supplies.sql](supabase/migrations/202612210002_supplies.sql) in SQL Editor if still pending. Then apply the mobile migration above. The supplies migration adds missing sprayers, parts and fertilizer listings, preserves existing stock and limits the shop to one administrator. It never deletes users. If more than one administrator already exists, review the roles before proceeding. Use a trusted administrator account with a long password. Redeploy the latest main branch on Vercel if automatic deployments are off.

To review old test accounts, first confirm the owner's email and UUID under **Authentication → Users**. Remove only the intended test accounts through the Supabase dashboard, one at a time. Keep the verified shopkeeper. Account deletion permanently removes linked private farm data. Resolve any open reservations or rentals first. No migration deletes user accounts, including on repeat deployments.

### Sign-in and registration checks

- In **Authentication → Providers → Email**, enable email sign-up. Set the minimum password length to **6** and allow all character types if you want six digits alone to work. Stricter project settings can still reject a password. Use a long unique password for the shopkeeper.
- With email confirmation enabled, use a mailbox you control. Check the Site URL and SMTP setup below. For a pending or expired confirmation, use **Resend confirmation email** from the sign-in screen after the prompt. Open the newest link and sign in. Four-digit PINs work only in the browser profile that created them.
- A preview account exists only in its local database. Check **Authentication → Users** in the Supabase project connected to Vercel. If the shopkeeper is missing, use step 3 below. Never assign administrator rights to an address you do not control.

### Reset an existing shopkeeper password

1. Verify the exact confirmed shopkeeper email and UUID in **Authentication → Users**. In **SQL Editor** run [shop-recovery.sql](supabase/maintenance/shop-recovery.sql) manually as the project owner. This replaces the sole administrator's previous recovery code. No rows means there is no single confirmed administrator to reset. Check step 3. The script grants no permissions.
2. Keep the result private. On your website, choose **Sign in → Reset password**. Enter the returned email, the one-time code and a new unique password. Use the code immediately, as it stays valid until used, replaced or invalidated by an account change. If Auth rejects a password after the code was consumed, run the query again.
3. Sign in at **/admin** with the new password. Generate and store a fresh recovery code under **Account security**. Keep the SQL helper out of automated deployment and migrations.

## 1. Prepare Supabase

1. Open [Supabase](https://supabase.com/dashboard) and create a **new, dedicated project**. Choose a nearby available region and save the database password in a password manager.
2. Leave the Data API enabled with the public schema exposed. Keep **mo_private** out of the exposed schemas. In **SQL Editor → New query**, paste the entire [migration](supabase/migrations/202612210001_mo_chasa.sql) from GitHub using the copy raw file button. Run once as the project owner. The SQL creates eight protected tables, Auth triggers, a restricted API function, the public mo-products image bucket and 12 enquiry listings. Then run the [supplies migration](supabase/migrations/202612210002_supplies.sql) in a new query for another 12 items and the single administrator limit. No sales, stock quantities, prices or accounts are seeded.
3. To check the installation, run the following in a separate query. Expect a status of 200 and a value containing "ok".

       select public.mo_api('health', null, null, '{}'::jsonb);

   For a CLI-managed project, use **either** the SQL Editor step **or** the following commands from the repository. Inspect the project and proposed migration before applying it.

       supabase login
       supabase link --project-ref YOUR_PROJECT_REF
       supabase db push

4. In **Authentication → Providers** enable email and password sign-up and keep **Confirm email** enabled. Use the [email delivery guidance](https://supabase.com/docs/guides/auth/auth-smtp) before inviting farmers. Supabase's default email sender is rate limited and may only deliver to project team addresses. Use your team email for the first test. Configure your own SMTP sender for other users.
5. Get the **Project URL** from Connect or project settings. Open **Settings → API Keys** for a publishable key and a server secret key. If needed create a dedicated secret key. Use the current key formats below.

## 2. Import into Vercel

1. On [Vercel](https://vercel.com/new), choose **Import Git Repository**, connect GitHub and select **UditNarayanPagad/mo-chasa**. Use branch **main**, root directory **./**, framework **Vite** and Node **24.x**. The repository sets the build command and output folder. Leave the root at the project level so Vercel sees the api folder.
2. Under **Environment Variables** add the following three values for **Production**. Use a separate test project for preview builds. Never add the production secret to a branch running untrusted code.

| Name | Value from the same Supabase project |
| --- | --- |
| SUPABASE_URL | https://YOUR_PROJECT_REF.supabase.co |
| SUPABASE_PUBLISHABLE_KEY | Key starting with sb_publishable_ |
| SUPABASE_SECRET_KEY | Key starting with sb_secret_ |

Mark the secret as sensitive. Never prefix these names with VITE_, commit the values or share them in chat. The secret can bypass row security. Rotate it immediately if exposed.

3. Click **Deploy** and copy the stable HTTPS production address. Check **/api/healthz** on that domain. Expect {"status":"ok"}. A successful frontend build alone does not check the Supabase connection.
4. In **Supabase → Authentication → URL Configuration**, set **Site URL** to the stable HTTPS address including https://. Save changes. Update it if you switch to a custom domain.

## 3. Create the shopkeeper

Register through **Account → Create account** on the deployed site. Use an email you own, a unique password of 6–128 characters and the link in your confirmation email. If your email sender is unavailable, the project owner can create their own independently verified account under **Authentication → Users → Add user → Create new user** with Auto Confirm. Never auto-confirm an unverified customer. Check the exact email and UUID in Authentication → Users before granting access.

In the Supabase SQL Editor replace the example email with that confirmed address and run this once.

    select mo_private.set_role('owner@example.org', 'admin');

Sign out, sign in again, and visit **/admin**. A session issued before the promotion keeps farmer access. Check your shop details, prices, quantities, units, reorder thresholds and availability before enabling reservations. Use **Account → Account security** to generate a one-time recovery code and save it securely.

For an independently verified employee, replace admin with staff. To remove privileges use farmer. Role changes remove saved recovery codes. Generate a new code after a role change.

## 4. Verify before launch

- Open **/api/state** in a signed-out browser. Expect the starter catalogue, cloud set to true and no private records. Anonymous **/api/books** must return 403.
- Create an ordinary farmer account, add a field and reload. Confirm the field stays private. Send a test enquiry and reply under **/admin**. Verify receipt from the farmer account.
- Upload a non-sensitive product image, test reservations using separate accounts, check stock and cancellations, test weather and sign out. The image bucket is public. Anyone with the URL can view a photo. Replacing a photo or abandoning a save can leave an unused file. Remove unreferenced images manually from Storage.
- Keep Auth email confirmation on. Review administrator access, MFA, email quotas, provider limits, backups including Storage, recovery, shop licensing and privacy before opening access. See [security](SECURITY.md) and [launch checks](DEPLOYMENT.md).

## Troubleshooting

- **503** on /api/healthz — check all three variable names, project URL, secret, project status, Data API and SQL installation. Redeploy after changing Vercel variables. The service does not fall back to a temporary SQLite file.
- **404** on /api/state — confirm the repository root and production branch. Redeploy the latest commit with vercel.json and api/[action].mjs present.
- **Sign-in fails** — verify the publishable key, email confirmation, URL configuration and HTTPS cookies. Check Auth logs. An expired or already used email link may need a new confirmation. Watch for SMTP restrictions and rate limits. No preview login is preconfigured.
- **Admin screen denies access** — confirm you promoted the correct email in the same project, then sign out and sign in again. The role is assigned by the SQL helper, never by editing profile metadata.
- **Later updates** — back up first. Apply only new SQL migrations. GitHub pushes can trigger Vercel builds, but SQL changes are applied separately. Avoid rerunning the first migration or resetting a live database.
