-- Keep the existing account identifier field for compatibility with older clients.
begin;
set local search_path=pg_catalog,mo_private,pg_temp;
create or replace function mo_private.login_id(person auth.users)
returns text language sql stable as $$
  select case when person.email_confirmed_at is not null and nullif(person.email,'') is not null
    then lower(person.email)
    when person.phone_confirmed_at is not null and ltrim(person.phone,'+') ~ '^91[6-9][0-9]{9}$'
    then '+' || ltrim(person.phone,'+') end
$$;
revoke all on function mo_private.login_id(auth.users) from public, anon, authenticated, service_role;
create or replace function mo_private.dispatch(op text, uid uuid, sid uuid, payload jsonb)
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
    delete from recovery c using auth.users u where u.id=c.account and mo_private.login_id(u)=payload->>'email'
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
    select mo_private.login_id(u),coalesce(o.role,'farmer') into actor_name,account_role
      from auth.users u join auth.sessions s on s.user_id=u.id
      left join operators o on o.account=u.id and o.granted_at<=s.created_at
      where u.id=uid and s.id=sid and mo_private.login_id(u) is not null;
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
          then jsonb_build_object('owner',mo_private.login_id(u)) else '{}'::jsonb end)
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

-- Invalidate saved recovery codes when an administrator changes a phone number.
create or replace function mo_private.invalidate_mobile_code()
returns trigger language plpgsql security definer
set search_path=pg_catalog,mo_private,pg_temp as $$
begin
  delete from recovery where account=old.id;
  return new;
end $$;
revoke all on function mo_private.invalidate_mobile_code() from public, anon, authenticated, service_role;
drop trigger if exists mo_mobile_change on auth.users;
create trigger mo_mobile_change after update of phone on auth.users
for each row when (old.phone is distinct from new.phone)
execute function mo_private.invalidate_mobile_code();
commit;
