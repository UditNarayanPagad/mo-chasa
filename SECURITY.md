# Security boundaries

## Four-digit farmer PIN

The browser accepts four decimal digits for a farmer PIN. A non-exportable, randomly generated Web Crypto key stored in IndexedDB binds the login to the browser profile and site origin. The browser sends a derived credential scoped to the email. The raw PIN is never sent to Supabase or saved. Portable passwords can contain 6–128 characters, including six digits. A six-digit password is easier to guess than a long unique password. The server rejects raw four-digit registrations. The shopkeeper should always use a strong password.

A PIN is unsuitable for shared devices. A person with access to the same browser can attempt guesses and local guest data is visible to users of that browser. Existing rate limits apply. Clearing site data, changing the domain or losing the browser key requires a saved recovery code or independently verified assistance. Save the code under Account security and store it separately. Email confirmation is required on Supabase when enabled. Guest farm records need no email.

## Vercel and Supabase

Store the Supabase secret only in trusted server environments. It bypasses RLS. The browser submits same-origin requests with an X-Mo header. HttpOnly Secure cookies carry access and refresh tokens. The server verifies the user with Auth and the database checks session membership before returning private rows. Only service_role may call the gateway. No application table has direct browser permissions. Roles are assigned in the SQL Editor for independently verified accounts. New operator permissions require a fresh sign-in. The recovery flow consumes a one-time code before requesting a password change from Auth. If the second step fails, the code remains consumed.

Do not expose the private schema, give production variables to untrusted preview code or log headers and request bodies. Only public product pictures belong in the mo-products bucket. Signed-in administrators can add them. The app does not upload crop check photos. Confirm email delivery, reviewed access, backups and project security before launch.

## Local and Docker installations

Mo Chasa runs as a single Node service with server-side authorization. SQLite is local to that service. Keep it on a restricted persistent volume outside the web root. The browser never receives database credentials.

## Identity

- Passwords require 6–128 characters on registration and reset. New hashes use scrypt with a unique salt, N 65536, r 8 and p 2. Older hashes are accepted for compatibility. Changing the password moves the account to current parameters.
- Sessions have a 24-hour lifetime. Only token digests are persisted. Production uses Secure, HttpOnly, SameSite=Lax cookies. Serve the frontend and API on the same HTTPS origin. Write requests require JSON and X-Mo. Cross-site browser writes are rejected. There are request size limits, bounded simultaneous password processing, account limits, process-local IP and user limits and a content security policy.
- Private preview alone offers a 45-second single-use exchange if its gateway prevents cookie persistence. This rotates the session token. The replacement is held in tab storage or memory and can be read by JavaScript on that origin. Never expose preview as the public service. When browser storage is entirely unavailable, a reload needs another sign-in.
- Generate a recovery code after authenticating with your password. Only its digest is stored. A new code replaces the previous one. Recovery and password changes revoke all sessions. A user with neither the password nor a saved code cannot self-reset. There is no automatic email recovery.
- Registration uses an email identifier without mailbox verification. Independently verify identity and registration before granting roles. Review privileged accounts and enable verified identity and MFA before opening registration to the public.

## Access and retention

Farm records are scoped to the owner. Staff and administrators can see submitted requests and sender email. Only administrators edit public data and see recent stock movements. The console controls role assignment. Never publish private data in reports or replies. Shop decisions and security events leave an audit trail.

Account offers a private JSON download. Farmer account removal requires the correct email, current password and confirmation. Active bookings and reservations must be settled or cancelled. Removal deletes private rows, requests, password, session and transfer records, and de-identifies the actor in shop history. Former operators' published content remains. Handle retention of archived backups, contact data in free text and browser copies separately.

Browser data can be accessible to other users of the same profile. Device records, bookmarks, selected towns and market quotes remain there after sign-out. Photos are local previews. External links and optional browser speech services have their own privacy terms.

Keep development private. Test browsers use isolated local fixtures with Chromium sandboxing disabled. Never use that configuration to browse third-party sites. Review proxy request limits, logging, privacy, CSRF protections, secrets and access controls independently before public release.

The /admin page shares the public frontend. The /api/books endpoint checks administrator permissions independently of the browser screen. Financial data is excluded from public state and from staff responses. Receipt printing, downloaded calendars and spreadsheets create separate local copies. Handle them as private data. Do not place passwords, keys, customer details or live databases inside the Docker build context. The checked-in Docker configuration uses an allowlist of source and public asset paths, runs as an unprivileged user and requires a protected persistent volume.
