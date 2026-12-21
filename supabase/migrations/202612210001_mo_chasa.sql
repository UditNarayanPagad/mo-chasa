-- Run once in the SQL editor of a NEW, dedicated Supabase project.
-- A failed installation rolls back, including permissions. Keep mo_private
-- out of the exposed schemas. No browser role can invoke the service RPC.
begin;
create schema mo_private;
revoke all on schema mo_private from public, anon, authenticated;
set local search_path = mo_private, pg_catalog;

create table operators (
  account uuid primary key references auth.users(id) on delete restrict,
  role text not null check(role in ('staff','admin')),
  granted_at timestamptz not null default now()
);
create table records (
  id bigint generated always as identity primary key,
  owner uuid references auth.users(id) on delete set null,
  kind text not null check(kind in ('product','brand','article','alert','scheme','market','weather',
    'farm','task','activity','expense','assessment','booking','reservation','help','enquiry')),
  data jsonb not null check(jsonb_typeof(data)='object'),
  created timestamptz not null default now()
);
create index record_owner on records(owner,kind);
create index record_type on records(kind);
create index request_product on records ((data->>'product')) where kind in ('reservation','booking','enquiry');
create index holds_due on records (((data->>'expires')::bigint)) where kind='reservation';
create table transfers(
  owner uuid references auth.users(id) on delete cascade,
  device uuid, local_id bigint, record_id bigint not null,
  primary key(owner,device,local_id)
);
create table inventory_log (
  id bigint generated always as identity primary key, actor text not null,
  product bigint not null, name text not null, delta bigint, balance bigint,
  reason text not null, created timestamp not null default timezone('UTC',now())
);
create table books (
  id bigint generated always as identity primary key,
  original jsonb, operation uuid unique, day date not null,
  type text not null check(type in ('purchase','damage','overhead','sale','rental')),
  product bigint, name text not null, pack text, quantity bigint,
  paise bigint not null check(paise between 0 and 9007199254740991),
  "paidOn" date, "voidOn" date, note text not null default '', "requestId" bigint unique
);
create index ledger_month on books(day);
create table recovery(
  account uuid primary key references auth.users(id) on delete cascade, code_hash text not null
);
create table limits(key text primary key, until_at timestamptz not null, hits int not null);
create table audit(
  id bigint generated always as identity primary key, actor uuid references auth.users(id) on delete set null,
  action text not null, record_id bigint, created timestamptz not null default now()
);
-- Deny direct Data API reads and writes, including for logged-in users.
alter table operators enable row level security;
alter table records enable row level security;
alter table transfers enable row level security;
alter table inventory_log enable row level security;
alter table books enable row level security;
alter table recovery enable row level security;
alter table limits enable row level security;
alter table audit enable row level security;
revoke all on all tables in schema mo_private from public, anon, authenticated;

create function fail(code int) returns void language plpgsql as $$
begin
  raise exception using errcode='MC'||code::text, message='Operation rejected';
end $$;

-- Run only from the project SQL editor after independently verifying ownership.
create function set_role(address text, new_role text) returns void language plpgsql
set search_path=pg_catalog,mo_private,pg_temp as $$
declare account_id uuid;
begin
  perform pg_advisory_xact_lock(81427301);
  select id into strict account_id from auth.users
    where lower(email)=lower(trim(address)) and email_confirmed_at is not null;
  if new_role='farmer' then
    delete from operators where account=account_id;
  else
    insert into operators(account,role) values(account_id,new_role)
      on conflict(account) do update set role=excluded.role,granted_at=now();
  end if;
  delete from recovery where account=account_id;
  insert into audit(actor,action) values(account_id,'SQL role '||new_role);
end $$;

create function can_delete(who uuid) returns void language plpgsql as $$
begin
  if exists(select 1 from operators where account=who) then perform fail(403); end if;
  if exists(select 1 from records where owner=who and kind in ('booking','reservation')
    and coalesce(data->>'status','pending') in ('pending','accepted')) then perform fail(409); end if;
end $$;

create function protect_account() returns trigger language plpgsql security definer
set search_path=pg_catalog,mo_private,pg_temp as $$
begin
  if tg_op='UPDATE' then
    if old.email is distinct from new.email or old.encrypted_password is distinct from new.encrypted_password then
      delete from recovery where account=old.id;
    end if;
    return new;
  end if;
  perform pg_advisory_xact_lock(81427301);
  perform can_delete(old.id);
  delete from records where owner=old.id and kind in
    ('farm','task','activity','assessment','expense','booking','reservation','enquiry','help');
  update inventory_log set actor='removed' where actor=old.email;
  return old;
end $$;
create trigger mo_account_guard before delete or update of email, encrypted_password on auth.users
for each row execute function protect_account();

-- The shared counter also works when Vercel sends each call to a different instance.
create function throttle(bucket text, seconds int, ceiling int) returns boolean language plpgsql as $$
declare hit_count int;
begin
  insert into limits as l values(bucket, now()+make_interval(secs=>seconds),1)
    on conflict(key) do update set hits=case when l.until_at<=now() then 1 else l.hits+1 end,
      until_at=case when l.until_at<=now() then excluded.until_at else l.until_at end
    returning hits into hit_count;
  return hit_count<=ceiling;
end $$;

create function change_stock(actor_name text, item_id bigint, change_by bigint, why text)
returns void language plpgsql as $$
declare item jsonb; remaining bigint;
begin
  select data into item from records where id=item_id and kind='product' for update;
  remaining=(item->>'stock')::bigint+change_by;
  if remaining is null or remaining not between 0 and 1000000000 or item->>'category'='machine' then
    perform fail(409);
  end if;
  update records set data=item||jsonb_build_object('stock',remaining,'revision',(item->>'revision')::bigint+1)
    where id=item_id;
  insert into inventory_log(actor,product,name,delta,balance,reason)
    values(actor_name,item_id,item->>'name',change_by,remaining,why);
end $$;

create function expire_holds() returns void language plpgsql as $$
declare rec records; ms bigint=floor(extract(epoch from now())*1000);
begin
  for rec in select * from records where kind='reservation' and (data->>'expires')::bigint<=ms
    and coalesce(data->>'status','pending') in ('pending','accepted') order by id for update loop
    if rec.data->>'status'='accepted' then
      perform change_stock('system',(rec.data->>'product')::bigint,(rec.data->>'quantity')::bigint,'holdExpired');
    end if;
    update records set data=(rec.data-'expires')||'{"status":"holdExpired"}'::jsonb where id=rec.id;
  end loop;
end $$;

create function save_record(who uuid, actor_name text, is_admin boolean, input jsonb, today date)
returns void language plpgsql as $$
declare
  k text=input->>'kind'; rid bigint=(input->>'id')::bigint; d jsonb=input->'data';
  item_id bigint=(d->>'product')::bigint; old_item jsonb; item jsonb; qty bigint;
  published boolean=k in ('product','alert','brand','weather','market','article','scheme');
begin
  if published and not is_admin then perform fail(403); end if;
  if d ? 'fieldId' and not exists(select 1 from records where id=(d->>'fieldId')::bigint
    and kind='farm' and owner=who) then perform fail(403); end if;
  if k='product' then
    if rid is not null then
      select data into old_item from records where id=rid and kind='product';
      if not found then perform fail(404); end if;
      if coalesce(old_item->>'revision','0')<>coalesce(d->>'revision','0') then perform fail(409); end if;
      if (old_item->>'category'<>d->>'category' or old_item->>'name'<>d->>'name' or
          (old_item->>'availability' is distinct from 'ask' and old_item->>'pack' is distinct from d->>'pack'))
        and exists(select 1 from records where kind in ('booking','enquiry','reservation')
          and data->>'product'=rid::text and (data->>'status' is null or
            (kind<>'enquiry' and data->>'status'='accepted'))) then perform fail(409); end if;
      if old_item->>'category'='machine' and exists(
        select 1 from records where kind='booking' and data->>'product'=rid::text and data->>'date'>=today::text
          and data->>'status' in ('accepted','fulfilled') group by data->>'date' having count(*)>(d->>'stock')::bigint
      ) then perform fail(409); end if;
    end if;
    if d->>'category'='machine' then d=d-'reservable'; end if;
    d=d||jsonb_build_object('revision',coalesce((old_item->>'revision')::bigint,0)+1);
  end if;
  if k in ('booking','help','reservation','enquiry') and rid is not null then perform fail(403); end if;
  if k in ('booking','reservation','enquiry') then
    select data into item from records where id=item_id and kind='product';
    if not found then perform fail(404); end if;
    d=d||jsonb_build_object('name',item->>'name');
    if k='booking' and (item->>'category'<>'machine' or (d->>'date')::date<today or
       (item->>'availability' is distinct from 'ask' and coalesce((item->>'stock')::bigint,0)<1))
      then perform fail(409); end if;
    if k='reservation' then
      qty=(d->>'quantity')::bigint;
      if item->>'category'='machine' or item->>'reservable' is distinct from 'on' or
        (item->>'stock')::bigint<qty or item->>'revision' is distinct from d->>'revision'
        then perform fail(409); end if;
      if (item->>'price')::numeric*100*qty>9007199254740991 then perform fail(400); end if;
      d=(d-'revision')||jsonb_strip_nulls(jsonb_build_object('price',item->'price','pack',item->'pack',
        'expires',floor(extract(epoch from now())*1000)::bigint+86400000));
    end if;
    if k in ('booking','reservation') and exists(select 1 from records where owner=who and kind=k
      and data->>'product'=item_id::text and coalesce(data->>'status','pending') in ('pending','accepted')
      and (k='reservation' or data->>'date'=d->>'date')) then perform fail(409); end if;
  end if;
  if rid is null then
    insert into records(owner,kind,data) values(who,k,d) returning id into rid;
  else
    update records set data=d where id=rid and kind=k and (owner=who or published);
    if not found then perform fail(403); end if;
  end if;
  if k='product' then
    qty=(d->>'stock')::bigint;
    insert into inventory_log(actor,product,name,delta,balance,reason)
      values(actor_name,rid,d->>'name',qty-coalesce((old_item->>'stock')::bigint,0),qty,
        case when old_item is null then 'add' else 'edit' end);
  end if;
end $$;

create function decide(who uuid, actor_name text, operator boolean, input jsonb, today date)
returns void language plpgsql as $$
declare
  r records; d jsonb; item jsonb; item_id bigint; qty bigint; total bigint;
  choice text=input->>'status'; msg text=nullif(input->>'reply','');
begin
  select * into r from records where id=(input->>'id')::bigint
    and kind in ('booking','reservation','enquiry','help') for update;
  if not found then perform fail(404); end if;
  if not operator and (r.owner is distinct from who or choice<>'cancelled') then perform fail(403); end if;
  d=r.data;
  if d ? 'status' then
    if d->>'status'<>'accepted' or r.kind not in ('booking','reservation') or choice not in ('cancelled','fulfilled')
      then perform fail(409); end if;
  elsif choice='fulfilled' then perform fail(409);
  end if;
  if r.kind in ('enquiry','help') and choice='accepted' and msg is null then perform fail(400); end if;
  item_id=(d->>'product')::bigint;
  qty=coalesce((d->>'quantity')::bigint,1);
  if choice='accepted' and r.kind in ('reservation','booking') then
    select data into item from records where id=item_id and kind='product' for update;
    if not found or item->>'availability'='ask' then perform fail(409); end if;
    if r.kind='reservation' then
      if item->>'reservable' is distinct from 'on' or item->'price' is distinct from d->'price'
        or item->'pack' is distinct from d->'pack' then perform fail(409); end if;
      perform change_stock(actor_name,item_id,-qty,'accepted');
      d=d||jsonb_build_object('expires',floor(extract(epoch from now())*1000)::bigint+172800000);
    else
      if item->>'category'<>'machine' or (d->>'date')::date<today or
        (select count(*) from records where kind='booking' and data->>'product'=item_id::text
          and data->>'date'=d->>'date' and data->>'status' in ('accepted','fulfilled'))>=coalesce((item->>'stock')::bigint,0)
        then perform fail(409); end if;
      d=d||jsonb_build_object('price',item->'price');
    end if;
  elsif r.kind='reservation' then
    if choice='cancelled' and d->>'status'='accepted' then
      perform change_stock(actor_name,item_id,qty,'cancelled');
    end if;
    d=d-'expires';
  end if;
  if choice='fulfilled' then
    total=round((d->>'price')::numeric*100)*qty;
    insert into books(day,type,product,name,pack,quantity,paise,"paidOn","requestId")
      values(today,case when r.kind='booking' then 'rental' else 'sale' end,
        item_id,d->>'name',d->>'pack',qty,total,case when total=0 then today end,r.id);
  end if;
  if msg is not null and choice<>'cancelled' then d=d||jsonb_build_object('reply',msg); end if;
  update records set data=d||jsonb_build_object('status',choice) where id=r.id;
  insert into audit(actor,action,record_id) values(who,choice,r.id);
end $$;

create function post_book(who uuid, actor_name text, input jsonb, today date)
returns jsonb language plpgsql as $$
declare
  entry books; item jsonb; k text=input->>'type'; rid bigint=(input->>'id')::bigint;
  item_id bigint=(input->>'product')::bigint; qty bigint=(input->>'quantity')::bigint;
  cost numeric=coalesce((input->>'paise')::numeric,0); entry_day date=(input->>'date')::date;
begin
  if k in ('void','settle') then
    select * into entry from books where id=rid and "voidOn" is null for update;
    if not found then perform fail(409); end if;
    if k='settle' then
      if entry."paidOn" is not null or entry.type not in ('sale','rental') then perform fail(409); end if;
      update books set "paidOn"=today where id=rid;
    else
      if entry."requestId" is not null then perform fail(409); end if;
      if entry.product is not null then
        select data into item from records where kind='product' and id=entry.product;
        if not found or item->>'name'<>entry.name or item->>'pack' is distinct from entry.pack
          then perform fail(409); end if;
        perform change_stock(actor_name,entry.product,
          case when entry.type='purchase' then -entry.quantity else entry.quantity end,'void');
      end if;
      update books set "voidOn"=today where id=rid;
    end if;
  else
    if entry_day>today then perform fail(400); end if;
    select * into entry from books where operation=(input->>'key')::uuid;
    if found then
      if entry.original<>input or entry."voidOn" is not null then perform fail(409); end if;
      return jsonb_build_object('id',entry.id);
    end if;
    if k<>'overhead' then
      select data into item from records where kind='product' and id=item_id for update;
      if not found or item->>'revision' is distinct from input->>'revision' or
        item->>'availability'='ask' or item->>'category'='machine' then perform fail(409); end if;
      if k='sale' then
        cost=round((item->>'price')::numeric*100)*qty;
        if cost not between 1 and 100000000000 then perform fail(400); end if;
      end if;
      perform change_stock(actor_name,item_id,case when k='purchase' then qty else -qty end,k);
    end if;
    insert into books(original,operation,day,type,product,name,pack,quantity,paise,"paidOn",note)
      values(input,(input->>'key')::uuid,entry_day,k,item_id,coalesce(item->>'name',''),item->>'pack',
        qty,cost,case when k in ('purchase','overhead') or input->>'paid'='true' then entry_day end,
        coalesce(input->>'note','')) returning id into rid;
  end if;
  insert into audit(actor,action,record_id) values(who,'book '||k,rid);
  return jsonb_build_object('id',rid);
end $$;

create function dispatch(op text, uid uuid, sid uuid, payload jsonb)
returns jsonb language plpgsql as $$
declare
  today date=timezone('Asia/Kolkata',now())::date; actor_name text; account_role text='farmer';
  is_admin boolean; operator boolean; who uuid; r records; d jsonb; row_data jsonb;
  rid bigint; field bigint; added int=0; device_id uuid; m text; result jsonb;
begin
  if op='health' then return '{"status":"ok"}'::jsonb; end if;
  if op='limit' then
    delete from limits where until_at<=now();
    if not throttle('ip:'||(payload->>'ip'),60,300) or
       (payload->>'email' is not null and not throttle('auth:'||(payload->>'email'),300,15))
      then return 'false'::jsonb; end if;
    return 'true'::jsonb;
  end if;
  if op='recover' then
    delete from recovery c using auth.users u where u.id=c.account and lower(u.email)=payload->>'email'
      and c.code_hash=payload->>'code' returning c.account into who;
    if not found then perform fail(401); end if;
    insert into audit(actor,action) values(who,'claim recovery code');
    return to_jsonb(who);
  end if;
  -- One shop. Serialize mutations across serverless instances. Ordinary reads
  -- do not take the store lock unless a reservation needs releasing.
  if op not in ('state','books') or exists(select 1 from records where kind='reservation'
      and (data->>'expires')::bigint<=floor(extract(epoch from now())*1000)::bigint) then
    perform pg_advisory_xact_lock(81427301);
    perform expire_holds();
  end if;
  if uid is not null then
    select u.email,coalesce(o.role,'farmer') into actor_name,account_role
      from auth.users u join auth.sessions s on s.user_id=u.id
      left join operators o on o.account=u.id and o.granted_at<=s.created_at
      where u.id=uid and s.id=sid and u.email_confirmed_at is not null;
    if not found then perform fail(401); end if;
  end if;
  is_admin=account_role='admin';
  operator=account_role in ('admin','staff');
  if op='state' then
    select jsonb_build_object(
      'user',case when uid is not null then jsonb_build_object('email',actor_name,'role',account_role) end,
      'shopConfigured',exists(select 1 from operators),'demo',false,
      'rows',coalesce(jsonb_agg(
        (case when is_admin then rec.data else rec.data-'reorder' end)||
        jsonb_build_object('id',rec.id,'kind',rec.kind,'created',to_char(rec.created at time zone 'UTC','YYYY-MM-DD HH24:MI:SS'))||
        (case when rec.kind in ('booking','reservation','help','enquiry')
          then jsonb_build_object('owner',u.email) else '{}'::jsonb end)
        order by rec.id desc),'[]'::jsonb))
      into result from records rec left join auth.users u on u.id=rec.owner
      where rec.owner=uid or rec.kind in ('product','brand','weather','market','alert','article','scheme')
        or (operator and rec.kind in ('booking','reservation','help','enquiry'));
    if is_admin then
      result=result||jsonb_build_object('movements',coalesce((select jsonb_agg(to_jsonb(mv) order by mv.id desc)
        from (select * from inventory_log order by id desc limit 100) mv),'[]'::jsonb));
    end if;
    return result;
  end if;
  if op in ('books','book','import','image') and not is_admin then perform fail(403); end if;
  if uid is null then perform fail(401); end if;
  if op='books' then
    m=coalesce(payload->>'month',to_char(today,'YYYY-MM'));
    return jsonb_build_object('month',m,'records',coalesce((select jsonb_agg(to_jsonb(b)-'original'-'operation'
      order by b.day desc,b.id desc) from books b where
      (day>=(m||'-01')::date and day<(m||'-01')::date+interval '1 month')
      or ("paidOn" is null and "voidOn" is null and type in ('sale','rental'))),'[]'::jsonb));
  elsif op='book' then return post_book(uid,actor_name,payload,today);
  elsif op='save' then perform save_record(uid,actor_name,is_admin,payload,today);
  elsif op='decision' then perform decide(uid,actor_name,operator,payload,today);
  elsif op='remove' then
    rid=(payload->>'id')::bigint;
    select * into r from records where id=rid;
    if not found or not ((is_admin and r.kind in ('product','alert','article','brand','scheme','market','weather'))
        or (r.owner is not distinct from uid and r.kind in ('expense','task','farm','assessment','activity')))
      then perform fail(403); end if;
    if r.kind='product' then
      if exists(select 1 from records where kind in ('reservation','booking','enquiry') and data->>'product'=rid::text
        and (data->>'status' is null or (kind<>'enquiry' and data->>'status'='accepted'))) then perform fail(409); end if;
      insert into inventory_log(actor,product,name,delta,balance,reason)
        values(actor_name,rid,r.data->>'name',-coalesce((r.data->>'stock')::bigint,0),0,'remove');
    elsif r.kind='farm' and exists(select 1 from records where owner=uid and data->>'fieldId'=rid::text)
      then perform fail(409);
    end if;
    delete from records where id=rid;
  elsif op='import' then
    for d in select * from jsonb_array_elements(payload->'reports') loop
      if not exists(select 1 from records where kind=payload->>'kind' and data=d) then
        insert into records(owner,kind,data) values(uid,payload->>'kind',d);
        added=added+1;
      end if;
    end loop;
    return jsonb_build_object('added',added);
  elsif op='transfer' then
    device_id=(payload->>'deviceId')::uuid;
    for row_data in select * from jsonb_array_elements(payload->'rows') loop
      if exists(select 1 from transfers where owner=uid and device=device_id and local_id=(row_data->>'id')::bigint)
        then continue; end if;
      d=row_data->'data';
      if d ? 'fieldId' then
        select tr.record_id into field from transfers tr join records rec on rec.id=tr.record_id
          where tr.owner=uid and tr.device=device_id and tr.local_id=(d->>'fieldId')::bigint
            and rec.kind='farm' and rec.owner=uid;
        if not found then perform fail(409); end if;
        d=d||jsonb_build_object('fieldId',field);
      end if;
      insert into records(owner,kind,data) values(uid,row_data->>'kind',d) returning id into rid;
      insert into transfers values(uid,device_id,(row_data->>'id')::bigint,rid);
      added=added+1;
    end loop;
    return jsonb_build_object('added',added);
  elsif op='code' then
    insert into recovery values(uid,payload->>'code') on conflict(account) do update set code_hash=excluded.code_hash;
  elsif op='deleteCheck' then perform can_delete(uid);
  elsif op not in ('image','account') then perform fail(404);
  end if;
  return 'true'::jsonb;
end $$;

-- This is the only exposed function. Plain user JWTs and publishable keys
-- cannot set uid, sid, roles or raw record fields through PostgREST.
create function public.mo_api(op text, uid uuid, sid uuid, payload jsonb)
returns jsonb language plpgsql security definer
set search_path=pg_catalog,mo_private,pg_temp as $$
declare result jsonb;
begin
  result=dispatch(op,uid,sid,payload);
  if op='limit' and result='false'::jsonb then return '{"status":429}'::jsonb; end if;
  return jsonb_build_object('status',200,'value',result);
exception
  when sqlstate 'MC400' or sqlstate 'MC401' or sqlstate 'MC403' or sqlstate 'MC404' or sqlstate 'MC409' then
    return jsonb_build_object('status',right(sqlstate,3)::int);
end $$;
revoke execute on all functions in schema mo_private from public, anon, authenticated, service_role;
revoke all on function public.mo_api(text,uuid,uuid,jsonb) from public, anon, authenticated;
grant execute on function public.mo_api(text,uuid,uuid,jsonb) to service_role;

-- Only published product pictures belong here. No client upload policies.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
  values('mo-products','mo-products',true,524288,array['image/jpeg']);
-- These are enquiries only. No demo prices, stock, accounts or passwords.
insert into records(kind,data)
  select 'product',jsonb_build_object('name',v.name,'category',v.category,'availability','ask')
  from (values ('Paddy seed','seed'),('Compost','fert'),('Power tiller','machine'),('Water pump','machine'),
    ('Urea','fert'),('DAP','fert'),('Potash','fert'),('Maize seed','seed'),('Mustard seed','seed'),
    ('Tomato seed','seed'),('Drip irrigation tube','other'),('Hand sickle','other')) v(name,category);
notify pgrst, 'reload schema';
commit;
