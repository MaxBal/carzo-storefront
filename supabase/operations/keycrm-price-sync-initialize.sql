-- Run as owner after the migration. Generates/reuses a dedicated encrypted Vault
-- secret; only its verifier is stored in the service-role-only worker state.
-- Does not enable the worker. Never print or copy decrypted_secret.
DO $$
DECLARE worker_token text;
BEGIN
  IF (SELECT count(*) FROM vault.decrypted_secrets WHERE name='carzo_keycrm_prices_worker_secret')>1 THEN
    RAISE EXCEPTION 'DUPLICATE_PRICE_SYNC_SECRET';
  END IF;
  SELECT decrypted_secret INTO worker_token FROM vault.decrypted_secrets WHERE name='carzo_keycrm_prices_worker_secret';
  IF worker_token IS NULL THEN
    worker_token := encode(extensions.gen_random_bytes(32),'hex');
    PERFORM vault.create_secret(worker_token,'carzo_keycrm_prices_worker_secret','Dedicated CARZO keyCRM price worker capability');
  END IF;
  IF worker_token !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'INVALID_PRICE_SYNC_SECRET'; END IF;
  UPDATE public.keycrm_price_sync_state SET token_hash=encode(extensions.digest(worker_token,'sha256'),'hex') WHERE singleton;
END $$;
