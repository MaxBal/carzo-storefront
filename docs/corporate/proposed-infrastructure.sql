-- HISTORICAL PROPOSAL: superseded by applied migrations 20261214224709 / 20261214224725.
-- Do not apply this file. Scheduler jobs already exist and are intentionally inactive.
-- REVIEW PROPOSAL ONLY. Not a migration and not applied to any hosted database.
-- Owner approval is required by section 9 of the corporate form brief.
begin;

create table public.corporate_requests (
  id uuid primary key,
  capability_hash text not null check (capability_hash ~ '^[a-f0-9]{64}$'),
  fingerprint text not null check (fingerprint ~ '^[a-f0-9]{64}$'),
  ip_hash text not null check (ip_hash ~ '^[a-f0-9]{64}$'),
  input jsonb not null check (jsonb_typeof(input) = 'object' and octet_length(input::text) <= 16384),
  logo jsonb check (logo is null or jsonb_typeof(logo) = 'object'),
  destination jsonb not null check (jsonb_typeof(destination) = 'object'),
  received_at timestamptz not null default clock_timestamp(),
  status text not null default 'draft' check (status in (
    'draft','pending','sending_message','message_failed','message_sent',
    'sending_document','document_failed','delivered','uncertain','rejected')),
  message_id bigint check (message_id > 0),
  document_message_id bigint check (document_message_id is null or document_message_id > 0 and message_id is not null),
  lease_token uuid,
  locked_until timestamptz,
  attempts integer not null default 0 check (attempts >= 0),
  next_attempt_at timestamptz not null default clock_timestamp(),
  last_error_code text check (last_error_code in ('logo_invalid','delivery_unconfirmed','delivery_failed','lease_expired','retry_exhausted','expired')),
  check ((lease_token is null) = (locked_until is null)),
  check (status not in ('sending_message','sending_document') or lease_token is not null),
  check (status <> 'delivered' or message_id is not null)
);
alter table public.corporate_requests enable row level security;
alter table public.corporate_requests force row level security;
revoke all on public.corporate_requests from public, anon, authenticated;
grant select, insert, update, delete on public.corporate_requests to service_role;

create index corporate_requests_due on public.corporate_requests (next_attempt_at, received_at)
  where status in ('pending','message_failed','message_sent','document_failed');
create index corporate_requests_fingerprint on public.corporate_requests (fingerprint, received_at desc);
create index corporate_requests_ip on public.corporate_requests (ip_hash, received_at desc);
create index corporate_requests_received on public.corporate_requests (received_at);
create index corporate_requests_expired_lease on public.corporate_requests (locked_until)
  where status in ('sending_message','sending_document');

create function public.reserve_corporate_request(p_record jsonb, p_ip_hash text)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare r public.corporate_requests; existing public.corporate_requests;
begin
  -- A low-volume intake: serializing reservation makes limits and dedup atomic.
  perform pg_advisory_xact_lock(940013);
  select * into r from public.corporate_requests where id = (p_record->>'id')::uuid for update;
  if found then
    if r.capability_hash <> p_record->>'capability_hash' or r.fingerprint <> p_record->>'fingerprint' then
      return jsonb_build_object('kind','conflict');
    end if;
    return jsonb_build_object('kind','existing','row',to_jsonb(r));
  end if;
  select * into existing from public.corporate_requests
    where fingerprint = p_record->>'fingerprint' and received_at > clock_timestamp() - interval '10 minutes'
      and status not in ('draft','rejected') order by received_at desc limit 1;
  if found then return jsonb_build_object('kind','duplicate','delivered',existing.status = 'delivered'); end if;
  if (select count(*) from public.corporate_requests where ip_hash=p_ip_hash and received_at > clock_timestamp()-interval '1 hour') >= 10
    or (select count(*) from public.corporate_requests where ip_hash=p_ip_hash and received_at > clock_timestamp()-interval '24 hours') >= 30
    or (select count(*) from public.corporate_requests where received_at > clock_timestamp()-interval '1 hour') >= 500 then
    return jsonb_build_object('kind','rate_limited');
  end if;
  insert into public.corporate_requests(id,capability_hash,fingerprint,ip_hash,input,logo,destination)
  values ((p_record->>'id')::uuid,p_record->>'capability_hash',p_record->>'fingerprint',p_ip_hash,
    p_record->'input',nullif(p_record->'logo','null'::jsonb),p_record->'destination') returning * into r;
  return jsonb_build_object('kind','created','row',to_jsonb(r));
end;
$$;

create function public.claim_corporate_request(p_id uuid default null)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare r public.corporate_requests;
begin
  -- Telegram has no idempotency key. Expired in-flight posts require review,
  -- rather than an automatic replay that could duplicate a delivered message.
  update public.corporate_requests set status='uncertain', lease_token=null, locked_until=null, last_error_code='lease_expired'
    where status in ('sending_message','sending_document') and locked_until < clock_timestamp()
      and (p_id is null or id=p_id);
  select * into r from public.corporate_requests
    where status in ('pending','message_failed','message_sent','document_failed')
      and next_attempt_at <= clock_timestamp() and (locked_until is null or locked_until < clock_timestamp())
      and (p_id is null or id=p_id)
    order by received_at for update skip locked limit 1;
  if not found then return null; end if;
  update public.corporate_requests set lease_token=gen_random_uuid(), locked_until=clock_timestamp()+interval '180 seconds', attempts=attempts+1
    where id=r.id returning * into r;
  return to_jsonb(r);
end;
$$;
revoke all on function public.reserve_corporate_request(jsonb,text) from public, anon, authenticated;
revoke all on function public.claim_corporate_request(uuid) from public, anon, authenticated;
grant execute on function public.reserve_corporate_request(jsonb,text) to service_role;
grant execute on function public.claim_corporate_request(uuid) to service_role;

-- Atomically retire abandoned drafts before deleting their objects. Activation
-- races cannot turn a purged draft into an accepted request with a missing file.
create function public.collect_corporate_cleanup()
returns table(request_id uuid, object_path text)
language sql security invoker set search_path = '' as $$
  with batch as (
    select c.id from public.corporate_requests c
    where (c.status in ('draft','rejected') and c.received_at < clock_timestamp()-interval '24 hours')
       or (c.status='delivered' and c.received_at < clock_timestamp()-interval '30 days')
    order by c.received_at for update skip locked limit 20
  )
  update public.corporate_requests c set status='rejected', last_error_code='expired',lease_token=null,locked_until=null
    from batch where c.id=batch.id returning c.id,c.logo->>'path';
$$;
revoke all on function public.collect_corporate_cleanup() from public, anon, authenticated;
grant execute on function public.collect_corporate_cleanup() to service_role;

-- Private, distinct from the public R2 media bucket. No anonymous Storage policies.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('corporate-logos','corporate-logos',false,10485760,
  array['image/png','image/jpeg','image/svg+xml','application/pdf','application/octet-stream']);

commit;
