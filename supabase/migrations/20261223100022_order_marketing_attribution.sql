-- Keep original order/Meta RPC signatures and idempotency behavior intact.
BEGIN;
ALTER TABLE public.orders ADD COLUMN marketing_utm jsonb
  CONSTRAINT orders_marketing_utm_object CHECK (marketing_utm IS NULL OR jsonb_typeof(marketing_utm) = 'object');

CREATE FUNCTION public.create_order_with_attribution(
  p_order jsonb, p_marketing jsonb, p_events jsonb DEFAULT '[]'::jsonb, p_consent_id uuid DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE result jsonb; field record;
BEGIN
  IF jsonb_typeof(p_marketing) IS DISTINCT FROM 'object' OR p_marketing = '{}'::jsonb
    OR octet_length(p_marketing::text) > 4096 THEN
    RAISE EXCEPTION 'INVALID_ORDER_ATTRIBUTION' USING ERRCODE='22023';
  END IF;
  FOR field IN SELECT key, value FROM jsonb_each(p_marketing) LOOP
    IF field.key NOT IN ('utm_source','utm_medium','utm_campaign','utm_term','utm_content','utm_id','ad_id','placement')
      OR jsonb_typeof(field.value) IS DISTINCT FROM 'string'
      OR char_length(field.value #>> '{}') NOT BETWEEN 1 AND 255
      OR (field.value #>> '{}') ~ '[[:cntrl:]<>{}]' THEN
      RAISE EXCEPTION 'INVALID_ORDER_ATTRIBUTION' USING ERRCODE='22023';
    END IF;
  END LOOP;
  IF jsonb_typeof(p_events) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'INVALID_META_EVENTS' USING ERRCODE='22023';
  END IF;
  IF jsonb_array_length(p_events) > 0 THEN
    result := public.create_order_with_meta(p_order, p_events, p_consent_id);
  ELSE
  result := public.create_order_with_items(
    p_checkout_attempt_id => (p_order->>'p_checkout_attempt_id')::uuid,
    p_request_fingerprint => p_order->>'p_request_fingerprint',
    p_customer_name => p_order->>'p_customer_name',
    p_customer_phone => p_order->>'p_customer_phone',
    p_customer_comment => p_order->>'p_customer_comment',
    p_contact_method => (p_order->>'p_contact_method')::public.contact_method,
    p_delivery_method => (p_order->>'p_delivery_method')::public.delivery_method,
    p_delivery_city_ref => p_order->>'p_delivery_city_ref',
    p_delivery_city_name => p_order->>'p_delivery_city_name',
    p_delivery_point_ref => p_order->>'p_delivery_point_ref',
    p_delivery_point_number => p_order->>'p_delivery_point_number',
    p_delivery_point_name => p_order->>'p_delivery_point_name',
    p_delivery_point_address => p_order->>'p_delivery_point_address',
    p_delivery_point_type => p_order->>'p_delivery_point_type',
    p_delivery_street_ref => p_order->>'p_delivery_street_ref',
    p_delivery_street_name => p_order->>'p_delivery_street_name',
    p_delivery_street_type => p_order->>'p_delivery_street_type',
    p_delivery_house => p_order->>'p_delivery_house',
    p_delivery_apartment => p_order->>'p_delivery_apartment',
    p_items_quantity => (p_order->>'p_items_quantity')::integer,
    p_subtotal => (p_order->>'p_subtotal')::integer,
    p_quantity_discount => (p_order->>'p_quantity_discount')::integer,
    p_loyalty_phone => p_order->>'p_loyalty_phone',
    p_loyalty_eligible => (p_order->>'p_loyalty_eligible')::boolean,
    p_loyalty_discount_percent => (p_order->>'p_loyalty_discount_percent')::integer,
    p_loyalty_discount_amount => (p_order->>'p_loyalty_discount_amount')::integer,
    p_loyalty_phone_mismatch => (p_order->>'p_loyalty_phone_mismatch')::boolean,
    p_total => (p_order->>'p_total')::integer,
    p_discount_tier_key => p_order->>'p_discount_tier_key',
    p_manager_note => p_order->>'p_manager_note',
    p_items => p_order->'p_items',
    p_payment_option => p_order->>'p_payment_option'
  );
  END IF;
  -- In the same transaction as order/items/outbox. Replays preserve the first snapshot.
  IF (result->>'created')::boolean THEN
    UPDATE public.orders SET marketing_utm=p_marketing WHERE id=(result->>'id')::uuid;
  END IF;
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.create_order_with_attribution(jsonb,jsonb,jsonb,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_order_with_attribution(jsonb,jsonb,jsonb,uuid) TO service_role;
COMMIT;
