# Supabase → keyCRM: розничные цены

Источник цен — опубликованный каталог Supabase. После установки миграции
`20261221234932_keycrm_catalog_price_sync.sql` механизм остаётся выключенным
до проверенного production deployment и начальной сверки. Статус выпуска — [PR #70](https://github.com/MaxBal/carzo-storefront/pull/70).

## Выпуск и начальная проверка

[PR #70](https://github.com/MaxBal/carzo-storefront/pull/70), merge `7a88fd6`,
Vercel Production success 21 декабря 2026 23:58:46 UTC. Миграция применена,
private Vault capability настроен, worker **включён**, Cron active каждую минуту.

Из 53 существующих offers у 12 автокейсов были старые цены. После синхронизации
и повторного GET все 53 совпадают с Supabase. Последний подтверждённый запуск
22 декабря **00:01:11 UTC**: `VERIFIED`, changed=0, revision=synced_revision=1,
failures=0, lease отсутствует. Initial `202` дал `VERIFY_PENDING`; успех был отмечен
только после фактического применения. Повторный запуск не повторял PUT.
Это dated verification, а не фиксация будущих коммерческих цен в документации.
Реальные заказы, сообщения Telegram и Meta-события для проверки не создавались.

22 декабря применена отдельная миграция
`20261222001204_keycrm_daily_price_reconciliation.sql`: контрольная сверка выполняется
раз в 24 часа от последнего успеха, изменения источников обрабатываются поминутно.
Production SELECT подтвердил обе проверки интервала и сохранение прежних ACL.

## Что менять в Supabase

| Цена | Источник |
| --- | --- |
| Автокейс без доплат | `variants.price`, нужный дизайн и размер |
| Накидка / другой catalog variant | `product_variants.price`, нужный SKU |
| Логотип | **`brands.logo_extra`** — один раз для марки |
| Платная фиксация | `fixation_size_extras.extra`, нужный размер; fallback `fixations.extra` |
| Другие платные catalog choices с SKU | `product_option_groups.price_extra + product_option_choices.price_extra` |

Для связанных логотипов накидок trigger в той же транзакции обновляет
`product_option_choices.price_extra`. Это относится только к группам `logo` типа
`choice`, с нулевой общей доплатой, у товаров `seat-back-protector`, связанных через
`brand_id`. Остальные группы не переписываются. Не редактировать эти три дубликата
цены логотипа отдельно. Если общий SKU имеет разные цены в других источниках,
синхронизация останавливается с `CONFLICTING_PRICE`, а не выбирает произвольную цену.

Синхронизируется текущая розничная `price` в гривнах за единицу. `old_price`
(зачёркнутая цена), скидки за количество/лояльность и индивидуальные доплаты без
отдельного SKU не являются базовой ценой каталога CRM. Заказ продолжает передавать
фактические цены и скидки своим прежним механизмом. Расчётные заявки на коврики
не имеют опубликованного SKU/фиксированной цены и в этот список не входят.

## Как работает

1. Изменение источников увеличивает приватную revision; запрос покупателя не ждёт CRM.
2. Cron каждую минуту проверяет dirty revision и вызывает защищённый Next.js worker.
3. SQL RPC возвращает единый согласованный snapshot. Код использует прежние точные
   `caseSku` / `badgeSku` / `paidFixationSku`, а новые товары — сохранённые CRM SKU.
4. Worker читает `GET /offers` по SKU, проверяет полный ответ, уникальность и цены.
   Нераспознанный/отсутствующий/дублированный SKU блокирует запись.
5. `PUT /offers` содержит **только `{id, price}`**, где ID заново найден по точному SKU.
   Отправляются лишь различия. Закупочная цена, остатки, вес, размеры, изображения,
   товары и существующие заказы этим вызовом не редактируются.
6. Ответ `202/status:true` означает принятие. Успех фиксируется только после GET,
   подтвердившего все текущие цены. При задержке — `VERIFY_PENDING` и повторная сверка.
7. Раз в сутки проводится полная сверка, даже если Supabase не менялся.
   Поэтому ручная правка цены в keyCRM будет заменена ценой Supabase.

Обычно изменение начинает обрабатываться в течение минуты; применение в keyCRM
может быть асинхронным. Сбой даёт backoff 1–30 минут; следующее чтение сравнивает
актуальные цены и не требует CSV. Новый edit источника сбрасывает задержку.
Lease на 3 минуты исключает штатный параллельный запуск; перед PUT проверяется
revision/lease. Прерванный запуск восстанавливается, запись цены идемпотентна.
Изменение Supabase во время внешнего PUT оставляет новую revision dirty, затем
повторная сверка приводит CRM к последнему источнику. Это eventual convergence,
не распределённая транзакция между Postgres и CRM.

Публичные страницы используют 60-секундный кеш каталога. Накидка при расхождении
кешированной цены логотипа с live choice перечитывает обе стороны без кеша, затем
снова проверяет все инварианты. Обычный путь не получает дополнительных запросов;
постоянная ошибка конфигурации по-прежнему останавливает некорректное предложение.

## Защита и запуск

- Route: `POST https://carzo.com.ua/api/keycrm/prices/sync`, только Vercel Production
  на основном домене; Preview/local не выполняют эту интеграцию.
- Отдельный случайный bearer хранится в encrypted Vault, verifier — в
  `keycrm_price_sync_state`. API-ключ keyCRM берётся из уже существующего server env.
- RLS и отсутствие anon/authenticated grants защищают state/snapshot/RPC. Invoker
  functions имеют фиксированный search_path. Vault dispatcher доступен только owner.
- Новых Vercel secrets не требуется. Скрипт initialize генерирует секрет внутри БД,
  не возвращает его и не включает worker. Не печатать `decrypted_secret`/`token_hash`.
- Нет вызовов из браузера, Telegram-уведомлений, тестовых заказов или Meta событий.

Порядок установки:

1. Миграции каталога и суточного интервала (dormant), затем `supabase/operations/keycrm-price-sync-initialize.sql`
   и `keycrm-price-sync-scheduler.sql`. При disabled Cron не делает HTTP-запросов.
2. Выпустить и проверить код Production.
3. `select public.request_keycrm_price_sync('preview');` — owner-only, CRM GET-only.
   Проверить результат в `net._http_response` по возвращённому ID: 53 ожидаемых SKU
   для текущего каталога, различия/ошибки. Сохранить безопасный before/after список цен.
4. Включить: `update public.keycrm_price_sync_state set enabled=true, next_attempt_at=now() where singleton;`.
5. Дождаться `last_result.code='VERIFIED'`, проверить revision и повторный no-op запуск.

`preview` не меняет цены и состояние lease; `force` пропускает период ожидания,
но не enabled gate и не живую lease. `sync` соблюдает расписание/backoff.
Endpoint не принимает цены, SKU или URL от вызывающей стороны.

## Наблюдение и остановка

Безопасный SQL без секрета:

```sql
select enabled, revision, synced_revision, last_attempt_at, last_success_at,
       failures, next_attempt_at, locked_until, last_result
from public.keycrm_price_sync_state;
```

Остановить новые запуски:

```sql
update public.keycrm_price_sync_state set enabled=false where singleton;
```

Уже принятый CRM PUT может завершиться. Остановка не переписывает исходные цены
и не меняет работающий checkout. Для отката цен изменить их в Supabase и снова
включить синхронизацию. Не возвращать CSV как второй конкурирующий источник.

## Проверки

80 focused keyCRM/protector tests прошли: прежние заказы/loyalty/webhook, новые mapping/конфликты,
CRM transport/202 verification, preview/no-op/retry/lease, private HTTP endpoint,
SQL snapshot 53 SKU и атомарное обновление трёх logo choices. Typecheck/lint/build
прошли; lint содержит существующие `<img>` warnings. Полный общий suite не заявлен.
Дополнительно после изменения интервала SQL regression прошёл: обе функции
не запускают audit на 23 часах, запускают после 25 часов; новый edit запускается
внутри суток. Для этой SQL/docs-правки приложение не менялось, предыдущие
typecheck/lint/build повторно не запускались.
Production ACL проверен SELECT: anon/authenticated не читают state/snapshot;
service_role не может вызвать Vault dispatcher. Security advisor сообщает INFO
`RLS enabled no policy` для закрытых service-only таблиц — это ожидаемое отсутствие
публичной политики, а не причина открыть таблицу.

Источники: [официальная схема keyCRM](https://docs.keycrm.app/api.yaml), `GET/PUT /offers`;
[Supabase pg_net](https://supabase.com/docs/guides/database/extensions/pg_net) и
[database webhooks](https://supabase.com/docs/guides/database/webhooks).
