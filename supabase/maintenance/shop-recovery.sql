-- Project owner only. Run manually in Supabase SQL Editor after verifying the
-- shopkeeper under Authentication > Users. Treat the result like a password.
-- Replaces only the sole confirmed administrator's previous recovery code.
with target as (
  select u.id, u.email
  from auth.users u
  join mo_private.operators o on o.account = u.id
  where o.role = 'admin' and u.email_confirmed_at is not null
    and (select count(*) from mo_private.operators where role = 'admin') = 1
), issued as materialized (
  select id, email, replace(gen_random_uuid()::text, '-', '') as code
  from target
), saved as (
  insert into mo_private.recovery (account, code_hash)
  select id, encode(sha256(convert_to(code, 'UTF8')), 'hex') from issued
  on conflict (account) do update set code_hash = excluded.code_hash
  returning account
), logged as (
  insert into mo_private.audit (actor, action)
  select account, 'SQL issue shop recovery code' from saved
  returning actor
)
select email, code as one_time_recovery_code
from issued join logged on logged.actor = issued.id;
