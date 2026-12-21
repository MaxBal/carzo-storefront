-- Owner-authorized one-way retail price synchronization. Dormant until enabled.
BEGIN;
CREATE TABLE public.keycrm_price_sync_state (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  enabled boolean NOT NULL DEFAULT false,
  token_hash text CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  revision bigint NOT NULL DEFAULT 1 CHECK (revision > 0),
  synced_revision bigint NOT NULL DEFAULT 0 CHECK (synced_revision >= 0),
  lease_id uuid,
  locked_until timestamptz,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  last_attempt_at timestamptz,
  last_success_at timestamptz,
  failures integer NOT NULL DEFAULT 0,
  last_result jsonb NOT NULL DEFAULT '{}'::jsonb,
  CHECK ((lease_id IS NULL) = (locked_until IS NULL))
);
ALTER TABLE public.keycrm_price_sync_state ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.keycrm_price_sync_state FROM PUBLIC, anon, authenticated;
GRANT SELECT, UPDATE ON public.keycrm_price_sync_state TO service_role;
INSERT INTO public.keycrm_price_sync_state(singleton) VALUES(true);
-- Required by the invoker trigger when a backend updates the canonical logo price.
GRANT UPDATE (price_extra) ON public.product_option_choices TO service_role;

CREATE FUNCTION public.mark_keycrm_prices_dirty() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  UPDATE public.keycrm_price_sync_state SET revision=revision+1, failures=0,
    next_attempt_at=now() WHERE singleton;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.mark_keycrm_prices_dirty() FROM PUBLIC, anon, authenticated;

-- These options use the same logos/prices as cases. One canonical edit in brands
-- updates linked protector choices in the same source transaction.
CREATE FUNCTION public.propagate_protector_logo_price() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  UPDATE public.product_option_choices c SET price_extra=NEW.logo_extra
  FROM public.product_option_groups g JOIN public.products p ON p.id=g.product_id
  WHERE c.group_id=g.id AND c.brand_id=NEW.id AND p.product_type='seat-back-protector'
    AND g.key='logo' AND g.input_type='choice' AND g.price_extra=0
    AND c.price_extra IS DISTINCT FROM NEW.logo_extra;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.propagate_protector_logo_price() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER keycrm_protector_logo_price AFTER UPDATE OF logo_extra ON public.brands
FOR EACH ROW WHEN (OLD.logo_extra IS DISTINCT FROM NEW.logo_extra)
EXECUTE FUNCTION public.propagate_protector_logo_price();

DO $$ DECLARE source_table text; BEGIN
  FOREACH source_table IN ARRAY ARRAY['variants','designs','sizes','brands','fixations','fixation_size_extras','products','product_variants','product_option_groups','product_option_choices'] LOOP
    EXECUTE format('CREATE TRIGGER keycrm_prices_dirty AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.%I FOR EACH STATEMENT EXECUTE FUNCTION public.mark_keycrm_prices_dirty()', source_table);
  END LOOP;
END $$;

-- A single statement gives a coherent versioned source snapshot, never PII.
CREATE FUNCTION public.keycrm_price_snapshot() RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
SELECT jsonb_build_object(
  'revision', (SELECT revision FROM public.keycrm_price_sync_state WHERE singleton),
  'cases', coalesce((SELECT jsonb_agg(jsonb_build_object('size',s.code,'design',d.slug,'price',v.price))
    FROM public.variants v JOIN public.sizes s ON s.id=v.size_id JOIN public.designs d ON d.id=v.design_id
    WHERE v.status='published' AND s.status='published' AND d.status='published'), '[]'),
  'brands', coalesce((SELECT jsonb_agg(jsonb_build_object('slug',slug,'price',logo_extra))
    FROM public.brands WHERE status='published'), '[]'),
  'fixations', coalesce((SELECT jsonb_agg(jsonb_build_object('size',s.code,'key',f.key,'price',coalesce(e.extra,f.extra)))
    FROM public.fixations f CROSS JOIN public.sizes s
    LEFT JOIN public.fixation_size_extras e ON e.fixation_id=f.id AND e.size_id=s.id
    WHERE f.status='published' AND s.status='published'), '[]'),
  'products', coalesce((SELECT jsonb_agg(jsonb_build_object('sku',v.sku,'price',v.price))
    FROM public.product_variants v JOIN public.products p ON p.id=v.product_id
    WHERE v.status='published' AND p.status='published'), '[]'),
  'choices', coalesce((SELECT jsonb_agg(jsonb_build_object('sku',c.crm_sku,'price',c.price_extra+g.price_extra))
    FROM public.product_option_choices c JOIN public.product_option_groups g ON g.id=c.group_id
    JOIN public.products p ON p.id=g.product_id WHERE c.status='published' AND g.status='published'
      AND p.status='published' AND g.input_type='choice'), '[]'));
$$;

CREATE FUNCTION public.claim_keycrm_price_sync(p_force boolean DEFAULT false) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE s public.keycrm_price_sync_state;
BEGIN
  SELECT * INTO s FROM public.keycrm_price_sync_state WHERE singleton FOR UPDATE;
  IF NOT s.enabled OR (s.locked_until IS NOT NULL AND s.locked_until>now()) THEN RETURN NULL; END IF;
  IF NOT p_force AND (s.next_attempt_at>now() OR
    (s.synced_revision>=s.revision AND s.last_success_at>now()-interval '15 minutes')) THEN RETURN NULL; END IF;
  UPDATE public.keycrm_price_sync_state SET lease_id=gen_random_uuid(),locked_until=now()+interval '3 minutes',
    last_attempt_at=now(),next_attempt_at=now()+interval '1 minute' WHERE singleton RETURNING * INTO s;
  RETURN jsonb_build_object('lease_id',s.lease_id);
END $$;

CREATE FUNCTION public.keycrm_price_sync_current(p_lease uuid,p_revision bigint) RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
SELECT EXISTS(SELECT 1 FROM public.keycrm_price_sync_state WHERE singleton AND enabled
  AND lease_id=p_lease AND locked_until>now() AND revision=p_revision);
$$;

CREATE FUNCTION public.finish_keycrm_price_sync(p_lease uuid,p_revision bigint,p_success boolean,p_summary jsonb) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF jsonb_typeof(p_summary) IS DISTINCT FROM 'object' OR octet_length(p_summary::text)>32000
    OR coalesce(p_summary->>'code','') !~ '^[A-Z_]{1,64}$' OR p_revision<0 THEN
    RAISE EXCEPTION 'INVALID_SYNC_RESULT';
  END IF;
  UPDATE public.keycrm_price_sync_state SET lease_id=NULL,locked_until=NULL,last_result=p_summary,
    synced_revision=CASE WHEN p_success THEN greatest(synced_revision,least(p_revision,revision)) ELSE synced_revision END,
    last_success_at=CASE WHEN p_success THEN now() ELSE last_success_at END,
    failures=CASE WHEN p_success THEN 0 ELSE failures+1 END,
    next_attempt_at=CASE WHEN p_success THEN now() ELSE now()+make_interval(secs=>least(1800,60*power(2,least(failures,5)))::integer) END
  WHERE singleton AND lease_id=p_lease;
END $$;

REVOKE ALL ON FUNCTION public.keycrm_price_snapshot(), public.claim_keycrm_price_sync(boolean),
  public.keycrm_price_sync_current(uuid,bigint), public.finish_keycrm_price_sync(uuid,bigint,boolean,jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.keycrm_price_snapshot(), public.claim_keycrm_price_sync(boolean),
  public.keycrm_price_sync_current(uuid,bigint), public.finish_keycrm_price_sync(uuid,bigint,boolean,jsonb)
  TO service_role;
CREATE OR REPLACE FUNCTION public.request_keycrm_price_sync(p_action text DEFAULT 'sync') RETURNS bigint
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE secret text; request_id bigint; s public.keycrm_price_sync_state;
BEGIN
  IF p_action NOT IN ('preview','sync','force') THEN RAISE EXCEPTION 'INVALID_PRICE_SYNC_ACTION'; END IF;
  SELECT * INTO s FROM public.keycrm_price_sync_state WHERE singleton;
  IF p_action='sync' AND (NOT s.enabled OR s.next_attempt_at>now()
    OR (s.locked_until IS NOT NULL AND s.locked_until>now())
    OR (s.synced_revision>=s.revision AND s.last_success_at>now()-interval '15 minutes')) THEN RETURN NULL; END IF;
  SELECT decrypted_secret INTO secret FROM vault.decrypted_secrets WHERE name='carzo_keycrm_prices_worker_secret';
  IF secret IS NULL OR secret !~ '^[0-9a-f]{64}$' THEN RETURN NULL; END IF;
  SELECT net.http_post(url:='https://carzo.com.ua/api/keycrm/prices/sync',
    headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' || secret),
    body:=jsonb_build_object('action',p_action),timeout_milliseconds:=100000) INTO request_id;
  RETURN request_id;
END $$;
-- Owner-only: service_role cannot retrieve Vault credentials through this function.
REVOKE ALL ON FUNCTION public.request_keycrm_price_sync(text) FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
