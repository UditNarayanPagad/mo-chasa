# Databases and recovery

## Vercel and Supabase

Use the [cloud setup](VERCEL.md) for a dedicated project. PostgreSQL stores Auth user UUIDs with application data in mo_private. No preview data is copied. Access is through the service-only public.mo_api function. The migration enables RLS and denies direct access from browser roles. Application functions filter records by owner and assigned operator role. An advisory transaction lock protects shop updates, holds and fulfilment across concurrent requests. Device transfers are idempotent by user, device and local record. Failed writes roll back.

Plan backups of PostgreSQL, operator assignments and Storage objects separately. Check the provider's current retention and test restores to an isolated project. Never run the SQLite backup or promotion commands against a cloud deployment.

## SQLite storage and recovery

The application opens farm.db in DATA_DIR with WAL journaling, a busy timeout and owner and record indexes. See SETUP.md for mode defaults. The bootstrap in server.mjs retains prior accounts. The preview catalogue migration retires matching unchanged sample offers and preserves edited listings. Back up first and inspect migrated products.

- users, sessions and recovery store local identity, token digests and recovery digests.
- records stores owner, kind, JSON, creation time and a unique integer ID. Date-only farm and rental values use Indian calendar dates. Creation timestamps are UTC.
- transfers maps device-local IDs to account records so repeated copies do not duplicate entries. A copy imports only new records. It never merges subsequent edits or deletes local originals.
- inventory_log stores the product, name, actor, stock change, balance, reason and timestamp. audit records account operations, operator decisions and role changes.
- Booking capacity and quantity adjustments use immediate SQLite transactions. Reservation approval checks available stock and price. Terminal transitions prevent double returns. Expiry is applied on subsequent API access.

## Backup

Use the same DATA_DIR and database user as the running process.

    DATA_DIR=/srv/mo-chasa/data node server.mjs backup

The command creates an owner-only timestamped SQLite snapshot via the online backup API and checks its integrity. Store the completed snapshot in encrypted access-controlled storage off the host. Schedule backups and test restoration regularly. It contains account and farm data. Never add it to Git.

## Restore drill

Copy a completed snapshot to a new, empty, restricted directory as farm.db. Never replace files underneath a live SQLite process or reuse unrelated WAL files. Verify integrity and invalidate all restored sessions and recovery codes before reconnecting any clients.

    export DATA_DIR=/srv/mo-chasa/restore-check
    node --input-type=module <<'JS'
    import { DatabaseSync } from 'node:sqlite'
    const db = new DatabaseSync(process.env.DATA_DIR + '/farm.db')
    if (db.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok') throw Error('Damaged backup')
    db.exec('BEGIN IMMEDIATE; DELETE FROM sessions; DELETE FROM recovery; COMMIT')
    db.close()
    JS
    PORT=5191 npm start

The example assumes the current schema. Check record counts, a known test login, ownership, operator roles and inventory privately. Coordinate a maintenance window and stop writes before any production cutover. Keep an intact rollback snapshot and have users regenerate their recovery codes. Device-only data needs a separate export.

## Shop book

The first start of the updated server adds shop_book and indexes to the existing database. A unique operation key protects against retries. A unique request ID prevents a fulfilled booking or reservation being posted twice. The app records future fulfilments starting with this release. Review historical records separately. Paper receipts and CSV downloads may include business information. Limit access, avoid unnecessary personal details in notes and set a retention policy.
