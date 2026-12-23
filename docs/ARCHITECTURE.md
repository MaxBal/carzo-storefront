# CARZO — архитектура

Сверено с `main` `7c10d9c`, 21 декабря 2026. Операционный статус отдельно:
[CURRENT_STATE](CURRENT_STATE.md). Причины решений: [DECISIONS](DECISIONS.md).

## Карта системы

```mermaid
flowchart LR
  Browser[Браузер / гостевая корзина] --> CF[Cloudflare proxy]
  CF --> App[Vercel / Next.js]
  App --> DB[Supabase Postgres]
  App --> NP[Нова пошта API]
  App --> CRM[keyCRM API]
  App --> TG[Telegram Bot API]
  App --> Meta[Meta Graph API]
  Browser --> R2[R2 / public media]
  App --> Storage[Supabase private Storage / B2B logos]
  Cron[Supabase Cron + pg_net + Vault] --> App
```

Приложение: Next.js 14.2.35 App Router, React 18.2, TypeScript, Tailwind/CSS,
Lucide. Основной runtime серверных интеграций — Node, не набор Supabase Edge Functions.
Клиенты Supabase server-only; браузер не получает service credentials.

## Структура и маршруты

| Область | Точка входа |
| --- | --- |
| Главная, о компании, CMS | `app/page.tsx`, `app/about/page.tsx`, `app/[...slug]/page.tsx` |
| Конфигуратор кейса | `app/case/design/[...slug]/page.tsx`, `components/ProductOptions.tsx` |
| Новые товары / накидки | `app/products/[slug]/page.tsx`, `components/SeatBackProtectorOptions.tsx` |
| Автоковрики / Lead | `app/catalog-carmat/page.tsx`, `app/actions/carmat-quote.ts` |
| Корпоративные заявки | `app/corporate/page.tsx`, `lib/corporate/`, `app/api/corporate/` |
| Оптовые заявки | `app/wholesale/page.tsx`, `lib/wholesale/`, `app/api/wholesale/` |
| Checkout и quote | `components/cart/`, `app/actions/checkout.ts`, `app/api/cart/quote/route.ts` |
| Нова пошта | `lib/nova-poshta.ts`, `app/api/nova-poshta/` |
| CRM / webhook | `lib/keycrm/`, `app/api/keycrm/webhook/route.ts` |
| Meta | `lib/meta/`, `components/MetaTrackingProvider.tsx`, `app/api/meta/` |
| Каталог Meta кейсов | `app/feeds/meta-cases.xml/route.ts`, `lib/meta/catalog.ts` |

Все пути таблицы относительны `product-page/`. Общие `Header`, `Footer`,
`ModalProvider`, `ProductGallery`, `ConfiguratorInfoButton` и cart context задают
повторно используемые границы. Корзина открывает checkout напрямую из покупки.
URL кейса — `/case/design/{size}/{design}/{brand?}`, размеры `s/m/l/xl` в нижнем
регистре. Brand URL не создаёт самостоятельную canonical страницу: canonical и
JSON-LD формируются для варианта без логотипа. У накидок собственные metadata.
Gallery media — discriminated union photo/video; видео кейса вставляется после
первого фото, тогда как накидка использует собственный порядок из PROJECT_CONTEXT.
Социальные и messenger URLs централизованы в `lib/links.ts` (`CARZO_LINKS`);
не размножать эти адреса в компонентах. Legacy `/api/directus-assets/[id]` остаётся
серверным proxy для Directus assets; его токен нельзя переносить в браузер.

## Слой данных и совместимость

`lib/data/{catalog,content,pages,orders,notifications,products}` отделяет интерфейсы,
Supabase и оставшиеся Directus adapters. Customer store находится в
`lib/cart/customer-store/`. Флаги `CATALOG_STORE`, `CONTENT_STORE`, `PAGE_STORE`,
`ORDER_STORE`, `CUSTOMER_STORE` выбирают backend; `NOTIFICATION_SETTINGS_STORE`
по умолчанию следует ORDER_STORE. **Отсутствие старых flags всё ещё означает
Directus**, неверное значение вызывает ошибку. Наличие SUPABASE_URL само по себе
не переключает весь runtime. См. `lib/data/config.ts` и `.env.example` (только имена переменных).

Новый generic product catalog (`lib/data/products/supabase.ts`) — Supabase-only;
старые flags выбирают adapters соответствующих legacy областей. Переключение
CATALOG_STORE не является готовым rollback всех новых product types в Directus.

Исторические `directus:setup`, `directus:validate`, `directus:verify` остаются в
`package.json`; setup сохраняет snapshots в `directus/snapshots/`. Не запускать их
как стандартную настройку Supabase. Прежнее ограничение количества коллекций
Directus/Railway относится к legacy контексту, а не к созданию таблиц в Supabase.

Контент: resolver для точного design/size, design/global текста и placeholder.
Rich-content шаблон общий, изображения привязаны к дизайну/блоку. Нельзя подставлять
фото другого дизайна/размера при отсутствии нужного (ADR-0001/0004).

Автокейсы сохраняют legacy identity (size/design/brand/fixation). Новые позиции:
`products`, `product_variants`, `product_option_groups`, `product_option_choices`.
В корзине catalog item передаёт productId/variantId/options/personalization/quantity,
а сервер формирует `catalogItem` snapshot с SKU, доплатами и shipping profile.
Фильтруется published-статус и родителя, и дочерних записей. Общая commerce foundation
не является универсальным редактором PDP: текущий `/products/[slug]` обслуживает накидки;
для нового product type может понадобиться новый layout/loader.

## Quote, заказ и доставка

1. `quoteCartItems` загружает свежие каталог/варианты/опции. Браузерная цена не доверенная.
2. Quantity discount считается по eligible quantity/subtotal, затем применяется лояльность.
3. Сервер проверяет ожидаемые суммы, membership, shipping profile, город/пункт/улицу НП.
4. `checkoutAttemptId` + fingerprint намерения защищают от повторного заказа и reuse
   одной попытки для другого содержимого. Цена не заменяет identity намерения.
5. Server snapshot атомарно сохраняет order + items через PostgreSQL RPC
   `create_order_with_items`; при разрешённой Meta-ветке — `create_order_with_meta`.
6. Durable receipt — граница успеха. Потеря ответа допускает replay той же попытки
   без повторного создания, Telegram или CRM push. `waitUntil` ускоряет ответ,
   но сам не является долговечной очередью.

Пакет: длина/ширина — максимальные по товарам, высота и вес суммируются с количеством.
DB shipping profile имеет приоритет; для размеров кейса есть согласованные fallback
profiles в `lib/cart/shipping.ts`. Не использовать их для выдуманного размера накидки.
Сравнение с лимитами возвращает `fits/exceeds/unknown`; `DenyToSelect` учитывается отдельно.
Для postomat действуют дополнительные ограничения; актуальную проверку читать в коде,
а старое ADR-0003 «только одна единица» не считать единственным правилом.

Телефон `+380…` канонизируется на сервере. Лояльность использует свой номер и
вычисляется в `loyalty-math.ts` / `checkout-pricing.ts`, без тихого fallback при
ошибке lookup. Order records не равны списку заслуживших скидку покупателей.

## CRM и уведомления: три разные гарантии

| Путь | Сохранение/повторы | Ограничение |
| --- | --- | --- |
| Обычный order → Telegram | Один send на чат; timeout 8 s; ошибки логируются | Нет durable queue, receipt или автоматического восстановления |
| Обычный order → keyCRM | Best-effort после notification; replay checkout не повторяет push | Наличие в CRM не доказывает доставку Telegram |
| Corporate / wholesale → Telegram | Собственные строки, lease, receipt, scheduler, bounded retry | `uncertain` требует сверки; exactly-once не обещается |

Обычные side effects реализованы в `lib/cart/checkout-reliability.ts` и
`lib/order-notifications.ts`. Supabase settings задают канал и получателей,
токен — server env. Car-mat quote использует отдельный путь/настройки, не автоматически
бота заказов. Non-production отправляет только в явные test recipients;
shared production preview блокируется раньше отправки.

keyCRM использует стабильные SKU/номера, отдельные SKU платных опций и снимок состава.
`KEYCRM_SYNC_ENABLED` и production guard обязательны. Webhook проверяет secret,
событие/допустимый статус, повторно читает заказ через API и только затем регистрирует
клиента для лояльности. Конкретный payload и распределение сумм — `lib/keycrm/`,
не свободный пересчёт по тексту менеджера.

Рекламные метки сохраняются в host-only `carzo_utm_v1` на 30 суток при разрешённом
маркетинге. Сервер добавляет snapshot к order; новый service-only RPC атомарно
сохраняет `orders.marketing_utm` вместе с прежним order/items/Meta outbox. Пять
стандартных полей идут в `marketing` keyCRM; `utm_id`, `ad_id`, `placement`
сохраняются только в snapshot БД. По уточнению владельца рекламные параметры
в `manager_comment` не добавляются; это поле только для заметки менеджера. Replay не меняет
атрибуцию. [Контракт, privacy и проверки](keycrm-utm.md).

## B2B

Corporate: prepare/reserve → private signed upload → проверка оригинала → очередь →
Telegram text → document reply. Логотипы компаний находятся **в private Supabase
Storage `corporate-logos`**, а не в публичном R2. PNG/JPEG/SVG/PDF, лимит 10 MiB;
проверки находятся в `lib/corporate/logo.ts`. Capability и lease защищают retry.

Wholesale: отдельные `wholesale_requests`, submit/worker/cleanup; нет вызова CRM
adapter. Использует корпоративный transport/получателей и существующую B2B-конфигурацию.
Conditional validation удаляет неактивные поля до хранения/отправки.
Повтор подтверждённо отклонённой операции отличается от неизвестного результата:
`uncertain` не пересылается автоматически, иначе возможен дубль.

Хранение/права и операторские действия: [корпоративный механизм](corporate/README.md),
[оптовый механизм](wholesale-partner-form.md). Их release-статусы могут быть историческими.

## Каталожные цены keyCRM

Отдельный поток Supabase source edit → private revision trigger → минутный Cron →
защищённый Next.js price worker → GET/PUT/GET `/offers`. Outbound CRM credentials
уже находятся в server env; отдельный worker token хранится в Vault, SHA-256 verifier
в закрытой `keycrm_price_sync_state`. Новых env vars нет. RLS service-only,
security invoker, owner-only Vault dispatcher. В Preview/local worker запрещён.

Snapshot RPC читает источники одним SQL statement. SKU mapping тот же, что у orders;
общие SKU с разными ценами отклоняются. CRM offer ID разрешается по exact SKU перед
PUT; изменяется только retail price. Неподтверждённый 202 не считается успехом.
Revision/lease и backoff обеспечивают восстановление; раз в сутки полная сверка.
`brands.logo_extra` — canonical для связанных protector logo choices, которые
обновляются в том же source transaction. [Контракт и операции](keycrm-price-sync.md).

## Meta Pixel + CAPI

Браузерные события: PageView, ViewContent, AddToCart, InitiateCheckout,
Purchase из серверной квитанции, Lead формы ковриков по её success boundary.
CAPI Purchase собирается на сервере из authoritative order + исходного request context,
атомарно пишется в `meta_event_outbox`, затем claim → Graph API → finish/scrub.
Cron вызывает Next.js worker; Supabase Edge Function для этой цепочки не требуется.

- `event_id = purchase:<order_id>:<destination>` сохраняется при retry; браузер и CAPI
  используют одну identity. Stable ID и at-least-once не равны exactly-once.
- Destinations фильтруют product types. Case catalog ID — `case:<design>:<size lower>`;
  новые товары используют SKU. Feed `meta-cases.xml` не универсален для всех категорий.
- Стоимость/UAH/content_ids/content_type берутся из snapshot, не из формы или размера депозита.
- `ph`, `fn`, `ln`, `ct`, `country` — SHA-256 после нормализации. UA/cookies/IP не хешируются.
  `fn/ln` выводятся из порядка общей строки формы; `ct` — проверенный город; `country=ua`
  допустим для текущей украинской доставки. В браузерную receipt matching data не возвращается.
- CAPI-only `external_id` — SHA-256 от versioned namespace + pixel ID + lowercase
  валидного `carzo_marketing_id`. Стабилен для того же cookie и dataset, меняется
  при новой маркетинговой сессии; не выводится из телефона, loyalty или order ID.
  Это внешний cookie ID, не customer/account ID. Новых cookies/хранилищ нет.
  Отказ по-прежнему запрещает enqueue, отзыв отменяет pending payload. В Pixel
  поле не добавлено; будущее добавление должно использовать тот же формат.
- **Текущая privacy-модель:** без первоначального баннера устанавливается `enabled`,
  явный выбор включения — `granted`; оба разрешают tracking. Предыдущий `denied`,
  DNT или GPC запрещают его. `enabled` нельзя описывать как явный opt-in. Это описание
  реализованного поведения, не юридическое заключение о compliance.
- Revocation отменяет pending events, но не отзывает уже принятый Meta запрос.
  Lease/retry/retention: [meta-pixel-capi.md](meta-pixel-capi.md).

Исходный IP читается общим `lib/network/client-ip.ts`: доверие к CF-Connecting-IP
устанавливается только в Vercel через платформенный peer header и официальный
Cloudflare CIDR allowlist. Нативные IPv4/IPv6 сохраняются; proxy/invalid/Pseudo IP
не подставляются. Нельзя доверять CF header от произвольного direct client.
GET `/api/network/ip-version` и `/.well-known/globalping-ip-version` показывают
только семейство IP, не пишут адрес и не создают события; [runbook IPv6](ipv6-ingress.md).

## Кеширование и медиа

- Public catalog/content/pages adapters допускают tagged revalidation ~60 s;
  draft/private и checkout/quote — `no-store`. Generic product/option prices тоже live.
- Read-only preview snapshots накидок показывают public content без доступа к рабочей
  БД и без checkout; наличие snapshot не разрешает записывать заказы из preview.
- R2 originals сохраняются, локальные derivatives накидок — `public/media/seat-back-protector/`
  + `lib/content/protector-image-variants.json`. `scripts/build-protector-images.py`
  запускается при обслуживании медиа, не как сетевой шаг каждого build.
- При замене одинаковых R2 filenames согласованно обновить IMAGE_VERSION и derivatives.
  Локальные hash filenames имеют immutable cache; не отключать кеширование всего сайта
  ради одного изменённого изображения. Next image hosts/widths — `next.config.js`.
- Cloudflare site-cache bypass и Vercel/Next caches — разные слои. Не включать
  Cache Everything на checkout/API. Preview/staging robots/noindex проверяются отдельно.

## Среды и конфигурация

`lib/supabase/environment.ts` и `lib/production-integrations.ts` задают границы.
Production допускается по VERCEL_ENV; non-production — только разрешённый local/
isolated target либо явно opt-in shared preview. Последний остаётся рабочей БД
и отдельно блокируется в senders/B2B. Не обходить эти границы подстановкой флагов.

Имена переменных доступны в `.env.example`: store flags, Supabase server credentials,
НП, Telegram/test recipients, keyCRM, Meta, B2B request/delivery secrets, preview/SEO.
Значения в документации не хранятся. Старые активационные runbooks не являются
инструкцией генерировать новые secrets или повторно запускать уже применённый DDL.
