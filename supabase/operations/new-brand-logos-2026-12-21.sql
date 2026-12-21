-- Nine badges verified against owner-provided keyCRM CSV + Acura screenshot, 2026-12-21.
-- Deploy the matching lib/keycrm/sku.ts first, then run this complete transaction.
-- Additive and rerunnable; conflicting commercial values fail rather than being overwritten.
BEGIN;
DO $logos$
DECLARE
  logo record;
  logo_group record;
  brand_uuid uuid;
BEGIN
  IF (SELECT count(*) FROM public.product_option_groups g
      JOIN public.products p ON p.id=g.product_id
      WHERE p.slug IN ('seat-back-protector-2-0','seat-back-protector-3-0','seat-back-protector-4-0')
        AND p.status='published' AND g.key='logo' AND g.status='published') <> 3 THEN
    RAISE EXCEPTION 'Expected three published protector logo groups';
  END IF;
  FOR logo IN SELECT * FROM jsonb_to_recordset('[
  {
    "slug": "amg",
    "name": "AMG",
    "country": "DE",
    "flag": "🇩🇪",
    "logo_extra": 290,
    "logo_image_url": "https://media.carzo.com.ua/content/products/case/logo/brands/amg.webp",
    "crm_sku": "AMG-ST",
    "sort": 26
  },
  {
    "slug": "acura",
    "name": "Acura",
    "country": "JP",
    "flag": "🇯🇵",
    "logo_extra": 290,
    "logo_image_url": "https://media.carzo.com.ua/content/products/case/logo/brands/acura.webp",
    "crm_sku": "ST-ACURA",
    "sort": 27
  },
  {
    "slug": "cadillac",
    "name": "Cadillac",
    "country": "US",
    "flag": "🇺🇸",
    "logo_extra": 290,
    "logo_image_url": "https://media.carzo.com.ua/content/products/case/logo/brands/cadillac.webp",
    "crm_sku": "ST-CADILLAC",
    "sort": 28
  },
  {
    "slug": "chevrolet",
    "name": "Chevrolet",
    "country": "US",
    "flag": "🇺🇸",
    "logo_extra": 290,
    "logo_image_url": "https://media.carzo.com.ua/content/products/case/logo/brands/chevrolet.webp",
    "crm_sku": "ST-CHEVROLET",
    "sort": 29
  },
  {
    "slug": "citroen",
    "name": "Citroën",
    "country": "FR",
    "flag": "🇫🇷",
    "logo_extra": 290,
    "logo_image_url": "https://media.carzo.com.ua/content/products/case/logo/brands/citroen.webp",
    "crm_sku": "ST-CITROEN",
    "sort": 30
  },
  {
    "slug": "infiniti",
    "name": "Infiniti",
    "country": "JP",
    "flag": "🇯🇵",
    "logo_extra": 290,
    "logo_image_url": "https://media.carzo.com.ua/content/products/case/logo/brands/infiniti.webp",
    "crm_sku": "ST-Infiniti",
    "sort": 31
  },
  {
    "slug": "li-auto",
    "name": "Li Auto",
    "country": "CN",
    "flag": "🇨🇳",
    "logo_extra": 290,
    "logo_image_url": "https://media.carzo.com.ua/content/products/case/logo/brands/li-auto.webp",
    "crm_sku": "ST-LI",
    "sort": 32
  },
  {
    "slug": "opel",
    "name": "Opel",
    "country": "DE",
    "flag": "🇩🇪",
    "logo_extra": 290,
    "logo_image_url": "https://media.carzo.com.ua/content/products/case/logo/brands/opel.webp",
    "crm_sku": "ST-OPEL",
    "sort": 33
  },
  {
    "slug": "zeekr",
    "name": "Zeekr",
    "country": "CN",
    "flag": "🇨🇳",
    "logo_extra": 290,
    "logo_image_url": "https://media.carzo.com.ua/content/products/case/logo/brands/zeekr.webp",
    "crm_sku": "ST-ZEEKR",
    "sort": 34
  }
]'::jsonb)
    AS incoming(slug text, name text, flag text, logo_extra integer, logo_image_url text, crm_sku text, sort integer)
  LOOP
    INSERT INTO public.brands(slug,name,flag,logo_extra,logo_image_url,sort,status)
    VALUES (logo.slug,logo.name,logo.flag,logo.logo_extra,logo.logo_image_url,logo.sort,'published')
    ON CONFLICT (slug) DO NOTHING;
    SELECT b.id INTO brand_uuid FROM public.brands b
    WHERE b.slug=logo.slug AND b.name=logo.name AND b.flag=logo.flag
      AND b.logo_extra=logo.logo_extra AND b.logo_image_url=logo.logo_image_url
      AND b.sort=logo.sort AND b.status='published';
    IF NOT FOUND THEN RAISE EXCEPTION 'Conflicting brand: %', logo.slug; END IF;
    FOR logo_group IN SELECT g.id FROM public.product_option_groups g
      JOIN public.products p ON p.id=g.product_id
      WHERE p.slug IN ('seat-back-protector-2-0','seat-back-protector-3-0','seat-back-protector-4-0')
        AND p.status='published' AND g.key='logo' AND g.status='published'
    LOOP
      INSERT INTO public.product_option_choices(group_id,key,label,price_extra,crm_sku,brand_id,sort,status)
      VALUES (logo_group.id,logo.slug,logo.name,logo.logo_extra,logo.crm_sku,brand_uuid,logo.sort,'published')
      ON CONFLICT (group_id,key) DO NOTHING;
      IF NOT EXISTS (SELECT 1 FROM public.product_option_choices c
          WHERE c.group_id=logo_group.id AND c.key=logo.slug AND c.label=logo.name
            AND c.price_extra=logo.logo_extra AND c.crm_sku=logo.crm_sku
            AND c.brand_id=brand_uuid AND c.sort=logo.sort AND c.status='published') THEN
        RAISE EXCEPTION 'Conflicting protector logo: % / %', logo.slug, logo_group.id;
      END IF;
    END LOOP;
  END LOOP;
END $logos$;
COMMIT;
