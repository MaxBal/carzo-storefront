-- Initial seat-back protector catalog. Owner confirmed SKU/price via KeyCRM export
-- and overrode the export's shipping fields with 45 x 10 x 10 cm / 1.5 kg.
-- Additive seed only: reruns do not replace existing commercial values.
BEGIN;
INSERT INTO public.products(slug,name,product_type,layout_key,quantity_discount_eligible,status)
SELECT 'seat-back-protector-' || slug, 'Накидка для спинки сидіння Carzo ' || version,
  'seat-back-protector','seat-back-protector',true,'published'
FROM (VALUES ('2-0','2.0'),('3-0','3.0'),('4-0','4.0')) AS incoming(slug,version)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.product_variants(product_id,label,sku,price,in_stock,attributes,design_id,media_url,
  shipping_length_cm,shipping_width_cm,shipping_height_cm,shipping_weight_kg,status)
SELECT p.id, 'Дизайн ' || v.version, v.sku, 849, true,
  jsonb_build_object('design',v.slug,'crm_product_id',v.crm_product_id,'crm_offer_id',v.crm_offer_id),
  d.id, 'https://media.carzo.com.ua/content/products/seat-back-protector/design-' || v.version || '/01.webp',
  45,10,10,1.5,'published'
FROM (VALUES ('2-0','2.0','SP2.0','239','354'),('3-0','3.0','SP3.0','240','355'),('4-0','4.0','SP4.0','241','356'))
  AS v(slug,version,sku,crm_product_id,crm_offer_id)
JOIN public.products p ON p.slug = 'seat-back-protector-' || v.slug
JOIN public.designs d ON d.slug = v.slug
ON CONFLICT (sku) DO NOTHING;

INSERT INTO public.product_option_groups(product_id,key,label,input_type,required,price_extra,status)
SELECT id,'logo','Логотип','choice',false,0,'published' FROM public.products
WHERE slug IN ('seat-back-protector-2-0','seat-back-protector-3-0','seat-back-protector-4-0')
ON CONFLICT (product_id,key) DO NOTHING;

-- Badge SKUs use the same explicit mapping as product-page/lib/keycrm/sku.ts.
WITH badge_skus(slug,sku) AS (VALUES
    ('audi', 'AUDI-ST'),
    ('bmw', 'BMW-ST'),
    ('toyota', 'TOYOTA-ST'),
    ('tesla', 'TESLA-ST'),
    ('kia', 'KIA-ST'),
    ('rr', 'RANGEROVER-ST'),
    ('renault', 'RENAULT-ST'),
    ('alfa', 'ALFAROMEO-ST'),
    ('volvo', 'VOLVO-ST'),
    ('bmw-m', 'BMWM-ST'),
    ('ford', 'FORD-ST'),
    ('honda', 'HONDA-ST'),
    ('hyundai', 'HYUNDAI-ST'),
    ('jeep', 'JEEP-ST'),
    ('land-rover', 'LANDROVER-ST'),
    ('lexus', 'LEXUS-ST'),
    ('mazda', 'MAZDA-ST'),
    ('mercedes', 'MERCEDES-ST'),
    ('mitsubishi', 'MITSUBISHI-ST'),
    ('nissan', 'NISSAN-ST'),
    ('peugeot', 'PEUGEOT-ST'),
    ('porsche', 'PORSCHE-ST'),
    ('s-line', 'SLINE-ST'),
    ('subaru', 'SUBARU-ST'),
    ('volkswagen', 'VOLKSWAGEN-ST')
)
INSERT INTO public.product_option_choices(group_id,key,label,price_extra,crm_sku,brand_id,sort,status)
SELECT g.id,b.slug,b.name,b.logo_extra,s.sku,b.id,b.sort,'published'
FROM public.product_option_groups g
JOIN public.products p ON p.id=g.product_id
CROSS JOIN public.brands b
JOIN badge_skus s ON s.slug=b.slug
WHERE p.slug IN ('seat-back-protector-2-0','seat-back-protector-3-0','seat-back-protector-4-0')
  AND g.key='logo' AND b.status='published'
ON CONFLICT (group_id,key) DO NOTHING;
COMMIT;
