-- Requires reviewed migration, pg_cron, pg_net, Vault and Production deployment.
-- Run as database owner; no credentials are embedded in the function/job.
SELECT cron.schedule('carzo-keycrm-price-sync','* * * * *',
  'select public.request_keycrm_price_sync();');
