-- HISTORICAL PROPOSAL: superseded by applied migrations 20261214224709 / 20261214224725.
-- Do not apply this file. Scheduler jobs already exist and are intentionally inactive.
-- REVIEW PROPOSAL ONLY. Never execute before separate owner approval and
-- deployment of the Production API. Existing pg_cron, pg_net and Vault are reused.
-- First store CORPORATE_DELIVERY_SECRET in Vault under corporate_delivery_secret
-- through an approved secure channel; the same secret must be server-only in Vercel.
-- No token/secret literal belongs in this file, Git or cron.job.command.
-- A controlled real Telegram test requires separate approval.

select cron.schedule('carzo-corporate-deliver', '* * * * *', $job$
  select net.http_post(
    url := 'https://carzo.com.ua/api/corporate/deliver',
    headers := jsonb_build_object('Content-Type','application/json','Authorization',
      'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name='corporate_delivery_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000
  );
$job$);

-- 02:15 UTC daily; retention uses UTC timestamps, not a fixed Kyiv offset.
select cron.schedule('carzo-corporate-cleanup', '15 2 * * *', $job$
  select net.http_post(
    url := 'https://carzo.com.ua/api/corporate/cleanup',
    headers := jsonb_build_object('Content-Type','application/json','Authorization',
      'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name='corporate_delivery_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000
  );
$job$);

-- Check HTTP status in the scheduler response/health monitoring. The intake must
-- not be enabled until both jobs, private bucket, table and server config work.
