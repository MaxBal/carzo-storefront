-- Wholesale partner applications: separate from corporate requests, orders and CRM.
-- Only the server service role may access the intake or its RPCs.
create table public.wholesale_requests (
  id uuid primary key,
  capability_hash text not null check (capability_hash ~ '^[a-f0-9]{64}$'),
  fingerprint text not null check (fingerprint ~ '^[a-f0-9]{64}$'),
  ip_hash text not null check (ip_hash ~ '^[a-f0-9]{64}$'),
  input jsonb not null check (jsonb_typeof(input) = 'object' and octet_length(input::text) <= 16384),
  destination jsonb not null check (jsonb_typeof(destination) = 'object'),
  received_at timestamptz not null default clock_timestamp(),
  status text not null default 'pending' check (status in ('pending','sending_message','message_failed','delivered','uncertain')),
  message_id bigint check (message_id > 0),
  lease_token uuid,
  locked_until timestamptz,
  attempts integer not null default 0 check (attempts >= 0),
  next_attempt_at timestamptz not null default clock_timestamp(),
  last_error_code text check (last_error_code in ('delivery_unconfirmed','delivery_failed','lease_expired','retry_exhausted')),
  check ((lease_token is null) = (locked_until is null)),
  check (status <> 'sending_message' or lease_token is not null),
  check (status <> 'delivered' or message_id is not null)
);
alter table public.wholesale_requests enable row level security;
alter table public.wholesale_requests force row level security;
revoke all on public.wholesale_requests from public, anon, authenticated;
grant select, insert, update, delete on public.wholesale_requests to service_role;
create index wholesale_requests_due on public.wholesale_requests(next_attempt_at, received_at)
  where status in ('pending','message_failed');
create index wholesale_requests_fingerprint on public.wholesale_requests(fingerprint,received_at desc);
create index wholesale_requests_ip on public.wholesale_requests(ip_hash,received_at desc);
create index wholesale_requests_received on public.wholesale_requests(received_at);
create index wholesale_requests_expired_lease on public.wholesale_requests(locked_until) where status='sending_message';

create function public.reserve_wholesale_request(p_record jsonb,p_ip_hash text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare r public.wholesale_requests; existing public.wholesale_requests;
begin
  perform pg_advisory_xact_lock(940014);
  select * into r from public.wholesale_requests where id=(p_record->>'id')::uuid for update;
  if found then
    if r.capability_hash <> p_record->>'capability_hash' or r.fingerprint <> p_record->>'fingerprint' then
      return jsonb_build_object('kind','conflict');
    end if;
    return jsonb_build_object('kind','existing','row',to_jsonb(r));
  end if;
  select * into existing from public.wholesale_requests
    where fingerprint=p_record->>'fingerprint' and received_at>clock_timestamp()-interval '10 minutes'
    order by received_at desc limit 1;
  if found then return jsonb_build_object('kind','duplicate','delivered',existing.status='delivered'); end if;
  if (select count(*) from public.wholesale_requests where ip_hash=p_ip_hash and received_at>clock_timestamp()-interval '1 hour')>=10
    or (select count(*) from public.wholesale_requests where ip_hash=p_ip_hash and received_at>clock_timestamp()-interval '24 hours')>=30
    or (select count(*) from public.wholesale_requests where received_at>clock_timestamp()-interval '1 hour')>=500 then
    return jsonb_build_object('kind','rate_limited');
  end if;
  insert into public.wholesale_requests(id,capability_hash,fingerprint,ip_hash,input,destination)
    values((p_record->>'id')::uuid,p_record->>'capability_hash',p_record->>'fingerprint',p_ip_hash,p_record->'input',p_record->'destination')
    returning * into r;
  return jsonb_build_object('kind','created','row',to_jsonb(r));
end;
$$;

create function public.claim_wholesale_request(p_id uuid default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare r public.wholesale_requests;
begin
  -- A Telegram post without a confirmed receipt must not be replayed automatically.
  update public.wholesale_requests set status='uncertain',lease_token=null,locked_until=null,last_error_code='lease_expired'
    where status='sending_message' and locked_until<clock_timestamp() and (p_id is null or id=p_id);
  select * into r from public.wholesale_requests
    where status in ('pending','message_failed') and next_attempt_at<=clock_timestamp()
      and (locked_until is null or locked_until<clock_timestamp()) and (p_id is null or id=p_id)
    order by received_at for update skip locked limit 1;
  if not found then return null; end if;
  update public.wholesale_requests set lease_token=gen_random_uuid(),locked_until=clock_timestamp()+interval '180 seconds',attempts=attempts+1
    where id=r.id returning * into r;
  return to_jsonb(r);
end;
$$;

create function public.cleanup_wholesale_requests()
returns integer language plpgsql security invoker set search_path='' as $$
declare removed integer;
begin
  with batch as (
    select id from public.wholesale_requests where status='delivered' and received_at<clock_timestamp()-interval '30 days'
      order by received_at for update skip locked limit 100
  ) delete from public.wholesale_requests w using batch where w.id=batch.id;
  get diagnostics removed=row_count;
  return removed;
end;
$$;
revoke all on function public.reserve_wholesale_request(jsonb,text) from public,anon,authenticated;
revoke all on function public.claim_wholesale_request(uuid) from public,anon,authenticated;
revoke all on function public.cleanup_wholesale_requests() from public,anon,authenticated;
grant execute on function public.reserve_wholesale_request(jsonb,text) to service_role;
grant execute on function public.claim_wholesale_request(uuid) to service_role;
grant execute on function public.cleanup_wholesale_requests() to service_role;

-- Reuse the already provisioned corporate worker secret. No changes to its jobs.
-- New jobs stay paused until the corresponding Production endpoints are deployed.
do $migration$
declare delivery_job bigint; cleanup_job bigint;
begin
  if not exists(select 1 from vault.secrets where name='corporate_delivery_secret') then
    raise exception 'Existing B2B worker secret is unavailable';
  end if;
  if exists(select 1 from cron.job where jobname in ('carzo-wholesale-deliver','carzo-wholesale-cleanup')) then
    raise exception 'Wholesale jobs already exist; inspect before changing them';
  end if;
  delivery_job:=cron.schedule('carzo-wholesale-deliver','* * * * *',$job$
    select net.http_post(
      url:='https://carzo.com.ua/api/wholesale/deliver',
      headers:=jsonb_build_object('Content-Type','application/json','Authorization',
        'Bearer '||(select decrypted_secret from vault.decrypted_secrets where name='corporate_delivery_secret')),
      body:='{}'::jsonb,timeout_milliseconds:=55000
    );
  $job$);
  perform cron.alter_job(job_id:=delivery_job,active:=false);
  cleanup_job:=cron.schedule('carzo-wholesale-cleanup','35 2 * * *',$job$
    select net.http_post(
      url:='https://carzo.com.ua/api/wholesale/cleanup',
      headers:=jsonb_build_object('Content-Type','application/json','Authorization',
        'Bearer '||(select decrypted_secret from vault.decrypted_secrets where name='corporate_delivery_secret')),
      body:='{}'::jsonb,timeout_milliseconds:=55000
    );
  $job$);
  perform cron.alter_job(job_id:=cleanup_job,active:=false);
end;
$migration$;
