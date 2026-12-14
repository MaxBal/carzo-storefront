-- Corporate intake infrastructure authorized by the owner on 2026-12-15 (Kyiv).
-- Existing pg_cron/pg_net/Vault; no extension or existing job changes.
-- Jobs are created inactive in this transaction: no outbound requests are made.
-- Activate only after the Production endpoints and server secrets are configured.

do $migration$
declare deliver_job bigint; cleanup_job bigint;
begin
  if exists (select 1 from cron.job where jobname in ('carzo-corporate-deliver','carzo-corporate-cleanup')) then
    raise exception 'Corporate scheduler jobs already exist; inspect before changing them';
  end if;
  if not exists (select 1 from vault.secrets where name='corporate_delivery_secret') then
    perform vault.create_secret(replace(gen_random_uuid()::text || gen_random_uuid()::text,'-',''),
      'corporate_delivery_secret','CARZO corporate worker Bearer secret; sync to Vercel server env before activation');
  end if;
  if not exists (select 1 from vault.secrets where name='corporate_request_secret') then
    perform vault.create_secret(replace(gen_random_uuid()::text || gen_random_uuid()::text,'-',''),
      'corporate_request_secret','CARZO corporate request hashing secret; server-only Vercel env');
  end if;

  deliver_job := cron.schedule('carzo-corporate-deliver', '* * * * *', $job$
    select net.http_post(
      url := 'https://carzo.com.ua/api/corporate/deliver',
      headers := jsonb_build_object('Content-Type','application/json','Authorization',
        'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name='corporate_delivery_secret')),
      body := '{}'::jsonb,
      timeout_milliseconds := 55000
    );
  $job$);
  perform cron.alter_job(job_id := deliver_job, active := false);

  -- 02:15 UTC daily; no fixed local DST offset is assumed.
  cleanup_job := cron.schedule('carzo-corporate-cleanup', '15 2 * * *', $job$
    select net.http_post(
      url := 'https://carzo.com.ua/api/corporate/cleanup',
      headers := jsonb_build_object('Content-Type','application/json','Authorization',
        'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name='corporate_delivery_secret')),
      body := '{}'::jsonb,
      timeout_milliseconds := 55000
    );
  $job$);
  perform cron.alter_job(job_id := cleanup_job, active := false);
end;
$migration$;
