-- Owner requested daily full reconciliation. Dirty source edits retain minute processing.
BEGIN;
CREATE OR REPLACE FUNCTION public.claim_keycrm_price_sync(p_force boolean DEFAULT false) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE s public.keycrm_price_sync_state;
BEGIN
  SELECT * INTO s FROM public.keycrm_price_sync_state WHERE singleton FOR UPDATE;
  IF NOT s.enabled OR (s.locked_until IS NOT NULL AND s.locked_until>now()) THEN RETURN NULL; END IF;
  IF NOT p_force AND (s.next_attempt_at>now() OR
    (s.synced_revision>=s.revision AND s.last_success_at>now()-interval '24 hours')) THEN RETURN NULL; END IF;
  UPDATE public.keycrm_price_sync_state SET lease_id=gen_random_uuid(),locked_until=now()+interval '3 minutes',
    last_attempt_at=now(),next_attempt_at=now()+interval '1 minute' WHERE singleton RETURNING * INTO s;
  RETURN jsonb_build_object('lease_id',s.lease_id);
END $$;

CREATE OR REPLACE FUNCTION public.request_keycrm_price_sync(p_action text DEFAULT 'sync') RETURNS bigint
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE secret text; request_id bigint; s public.keycrm_price_sync_state;
BEGIN
  IF p_action NOT IN ('preview','sync','force') THEN RAISE EXCEPTION 'INVALID_PRICE_SYNC_ACTION'; END IF;
  SELECT * INTO s FROM public.keycrm_price_sync_state WHERE singleton;
  IF p_action='sync' AND (NOT s.enabled OR s.next_attempt_at>now()
    OR (s.locked_until IS NOT NULL AND s.locked_until>now())
    OR (s.synced_revision>=s.revision AND s.last_success_at>now()-interval '24 hours')) THEN RETURN NULL; END IF;
  SELECT decrypted_secret INTO secret FROM vault.decrypted_secrets WHERE name='carzo_keycrm_prices_worker_secret';
  IF secret IS NULL OR secret !~ '^[0-9a-f]{64}$' THEN RETURN NULL; END IF;
  SELECT net.http_post(url:='https://carzo.com.ua/api/keycrm/prices/sync',
    headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' || secret),
    body:=jsonb_build_object('action',p_action),timeout_milliseconds:=100000) INTO request_id;
  RETURN request_id;
END $$;
COMMIT;
