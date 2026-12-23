# CARZO — текущее состояние

**Срез: 21 декабря 2026.** Проверенный код до этого пакета документации:
`7c10d9cc878bb291b6093e3aaacf3de42ecb8c49` (`main`, PR #66).
Этот файл заменяет роль «текущего статуса» у старых migration/release-отчётов,
но не удаляет их. [Контекст](PROJECT_CONTEXT.md) · [Архитектура](ARCHITECTURE.md) ·
[История](CHANGELOG.md) · [Задачи](ROADMAP.md).

## Как читать достоверность

- **Код/Git:** просмотрены файлы и merged commits в указанном baseline.
- **Production-read:** безопасный SELECT/лог за указанную дату, без записи или отправки.
- **История проверки:** результат предыдущей задачи в доступном диалоге; не новый прогон.
- **Сообщение владельца:** внешний результат/интерфейс, который агент не проверял напрямую.
- **Открыто:** точного подтверждения нет. Существование кода/merge не равно live config.

## Что реализовано и выпущено

| Область | Факт / источник |
| --- | --- |
| Next.js storefront, Supabase backend, R2 media | Ноябрьский release baseline PR #13; активный код/adapters; реальные orders подтверждены чтением 21 декабря |
| Общая корзина кейсов и catalog items | PR #17, server quote, shared pricing/shipping/checkout |
| Оплата, лояльность, безопасный replay | Реализованы server-side; checkout success после durable order, side effects отложены |
| Конфигуратор кейса | Финальные кнопки/подсказка/иконки PR #38–43 в коде |
| Накидки 2.0 / 3.0 / 4.0 | PR #44–49; live published catalog проверен 21 декабря |
| `/corporate` | Страница, форма, private upload, durable Telegram delivery; навигация PR #51 |
| `/wholesale` | Страница, sample modal, форма, своя durable table; навигация PR #62 |
| Meta Pixel + queued Purchase CAPI | PR #28/#29 и последующие исправления; Cron активен; прошлые успешные отправки и Events Manager в истории |
| Исходный IPv6 | PR #63–65, успешная внешняя проверка IPv6/IPv4 18 декабря; рекомендация исчезла по сообщению владельца |
| Matching name/city | PR #66 опубликован 21 декабря; production deploy Ready подтверждён в предыдущей задаче |
| Каталог Meta кейсов | `/feeds/meta-cases.xml`, PR #37; это feed кейсов, не доказательство наличия всех иных SKU в Meta |
| Дополнительно | `/videocase`, rich media/video gallery, cookie settings, Microsoft Clarity присутствуют в истории/коде |

21 декабря владелец сообщил о росте Purchase match quality с **7.2 до 7.4/10**.
На его скриншоте fn/ln/ct/country покрывают 22,22%, IP/UA/phone/fbp — 100%, fbc —
88,89%. Production SELECT: после успешного деплоя PR #66 (14:24:57 UTC) доставлены
две покупки; семь из последних девяти были раньше. Это соответствует 2/9, но точное
окно агрегации Meta не доступно. Payload после доставки штатно очищается, поэтому
его пустота не означает отсутствие полей при отправке. Исторические события не
пересылались. [Подробный аудит](meta-matching-audit-2026-12-21.md).

Дополнение текущей задачи: CAPI Purchase получает hashed `external_id` из существующего
маркетингового cookie, с namespace версии и pixel ID. Это ID браузерной сессии,
не аккаунта и не доказательство личности. Новых cookies, формы и миграций нет.
Pixel пока не отправляет external_id; при будущей реализации в нём формат должен
в точности совпадать с CAPI. Статус выпуска: [PR #69](https://github.com/MaxBal/carzo-storefront/pull/69).
Локально: **27 Meta/IPv4/IPv6 tests**, включая SQL outbox, прошли; tsc/lint/build
прошли, lint имеет существующие `<img>` warnings. Новые реальные Purchase для
проверки не создавались; рост будущего балла не гарантируется.

## UTM рекламных переходов в заказах keyCRM

23 декабря 2026 реализована цепочка capture → cookie → серверный snapshot →
атомарная запись `orders.marketing_utm` → keyCRM. Поддержаны оба существующих
шаблона владельца: названия или ID кампании/группы/объявления. Скриншоты владельца
после PR #73 подтвердили native UTM у реальных заказов, включая paid_social.
По уточнению владельца автоматический рекламный блок из комментария менеджера
убран; `utm_id`, `ad_id`, `placement` остаются только в snapshot БД. Дополнительные
CRM fields создавать не нужно. Исторические заказы не пересылаются. При исходном
выпуске 133 focused tests, typecheck, lint (существующие image warnings) и build с локальной GET-only fixture прошли;
миграция `20261223100022_order_marketing_attribution.sql` применена, RLS/ACL
проверены SELECT. При удалении рекламного комментария прошли 45 focused tests,
typecheck/lint и build с локальной GET-only fixture. Подробные границы и статус
проверки — [контракт](keycrm-utm.md).

## Синхронизация цен Supabase → keyCRM

Реализован отдельный защищённый worker и SQL state/dirty triggers. Начальный
production snapshot даёт **53 уникальных SKU** (15 базовых + 38 доплат), конфликтов
цен нет. Выпущено [PR #70](https://github.com/MaxBal/carzo-storefront/pull/70), merge
`7a88fd6`, Vercel Production success 21 декабря 23:58:46 UTC. Миграция
`20261221234932_keycrm_catalog_price_sync.sql` применена; Vault capability настроен,
**enabled=true**, Cron active каждую минуту, latest run succeeded.

Начальная GET-only сверка выявила 12 старых case prices; они приведены к Supabase.
На 22 декабря **00:01:11 UTC**: `VERIFIED`, total=53, changed=0,
revision=synced_revision=1, failures=0, lease снята. Отдельная последующая GET-only
сверка также показала ноль различий. Реальные заказы/уведомления не создавались.

Источник цен — Supabase; canonical `brands.logo_extra` обновляет три связанные
logo choices накидок атомарно. CRM PUT содержит только ID и retail price; GET перед
и после записи, exact SKU checks, lease/revision/backoff, сверка раз в сутки.
При исходном выпуске 80 focused keyCRM/protector tests, typecheck/lint/build прошли.
Новых Vercel env и доступа к аккаунту не нужно; capability генерируется в Vault внутри БД. [Как менять цены / runbook](keycrm-price-sync.md).

22 декабря по уточнению владельца применена миграция
`20261222001204_keycrm_daily_price_reconciliation.sql`: полный audit — раз в 24 часа,
dirty revision по-прежнему обрабатывается поминутно. SQL regression прошёл
(23/25 часов, обе функции, новый edit внутри суток). Production SELECT подтвердил
суточный интервал, прежние ACL, enabled=true, failures=0 и активный минутный Cron;
цены и исходный last_success_at этим изменением не затронуты.

## Read-only срез production: накидки

Проверено 21 декабря 2026 в Supabase. Эти значения — снимок, **не новый источник цен**:

| Slug | SKU | Цена | Упаковка, см | Вес |
| --- | --- | --- | --- | --- |
| `seat-back-protector-2-0` | `SP2.0` | 849 ₴ | 45 × 10 × 10 | 1.5 кг |
| `seat-back-protector-3-0` | `SP3.0` | 849 ₴ | 45 × 10 × 10 | 1.5 кг |
| `seat-back-protector-4-0` | `SP4.0` | 849 ₴ | 45 × 10 × 10 | 1.5 кг |

Все три product и variant — published, in_stock. По 25 published logo choices,
доплата каждого 290 ₴. «Без лого» означает отсутствие платной опции, не ещё одну
choice за 290. В коде перечёркнутая базовая цена 1200 ₴; текущий offer берётся из БД.
CRM использует SKU и SKU платных options; CSV с первоначальной выгрузкой нельзя
восстановить по имени вложения. Не генерировать вместо него собственные IDs.

## Новые логотипы — media и привязки keyCRM (PR #68)

21 декабря 2026 UTC из `drafts/carzo/logo/` подготовлены девять PNG (1672×940).
WebP 1254×705, quality 90/method 6, без обрезки, загружены в существующий
`carzo-media/content/products/case/logo/brands/`. Каждый публичный GET вернул 200,
Content-Type image/webp, байты совпали с подготовленным файлом. Общий объём:
14 297 668 → 283 786 байт. Исходные PNG и остальные префиксы drafts не изменены.

| Slug / WebP filename | Название для списка | Страна | Размер, байт |
| --- | --- | --- | --- |
| `amg.webp` | AMG | 🇩🇪 Германия | 32552 |
| `acura.webp` | Acura | 🇯🇵 Япония | 29304 |
| `cadillac.webp` | Cadillac | 🇺🇸 США | 37990 |
| `chevrolet.webp` | Chevrolet | 🇺🇸 США | 30712 |
| `citroen.webp` | Citroën | 🇫🇷 Франция | 30840 |
| `infiniti.webp` | Infiniti | 🇯🇵 Япония | 30724 |
| `li-auto.webp` | Li Auto | 🇨🇳 Китай | 29772 |
| `opel.webp` | Opel | 🇩🇪 Германия | 31696 |
| `zeekr.webp` | Zeekr | 🇨🇳 Китай | 30196 |

Полный публичный prefix: `https://media.carzo.com.ua/content/products/case/logo/brands/`.
Исправления относятся к названиям файлов/меток (`Infinity` → `Infiniti`, `Li` →
`Li Auto`, `Citroen` → `Citroën`); изображённые надписи визуально проверены,
перерисовка не выполнялась.

Владелец предоставил CSV `KBoR27iDM9veLzJFOTSMlpJvtgdUlFf7.csv`: проверены
восемь дополнительных артикулов с ценой 290 ₴. Девятый — Acura, `ST-ACURA`, 290 ₴ —
подтверждён скриншотом владельца (product ID 308, variation ID 423). Исходная выгрузка
не изменялась.

| Slug | keyCRM SKU (регистр значим) |
| --- | --- |
| `amg` | `AMG-ST` |
| `acura` | `ST-ACURA` |
| `cadillac` | `ST-CADILLAC` |
| `chevrolet` | `ST-CHEVROLET` |
| `citroen` | `ST-CITROEN` |
| `infiniti` | `ST-Infiniti` |
| `li-auto` | `ST-LI` |
| `opel` | `ST-OPEL` |
| `zeekr` | `ST-ZEEKR` |

Все девять марок имеют подтверждённые SKU. Остальные позиции CSV без новых
фотографий (GMC, BYD и другие) не добавляются в рамках этой задачи.

PR #68 добавляет девять SKU в `lib/keycrm/sku.ts`, публичный безопасный preview
накидок и воспроизводимую операцию
[`new-brand-logos-2026-12-21.sql`](../supabase/operations/new-brand-logos-2026-12-21.sql).
Это additive DML: девять brands и 27 choices трёх дизайнов публикуются одной
транзакцией. Повторный запуск не создаёт дублей; несовпадающие существующие значения
прерывают транзакцию. Существующие марки/цены/артикулы не заменяются.

Порядок выпуска: сначала deploy CRM mapping, затем операция каталога. Нельзя
включать published brands заранее: legacy cases требуют `badgeSku`, а
`protectorOffer` проверяет наличие соответствующих published choices для всех brands.
Публичный каталог кешируется около 60 секунд, checkout читает актуальные данные.
После активации ожидаются 34 платные марки + `none`, по 34 logo choices на дизайн.
Статус публикации/production-проверки фиксируется в [PR #68](https://github.com/MaxBal/carzo-storefront/pull/68).

Проверено локально: 43 focused tests (SKU, case CRM payload, protector quote/payload
для всех брендов и трёх дизайнов, повторяемость операции, неизменность старых brands,
безопасный Preview, mixed commerce). Typecheck, lint и build прошли; lint содержит
существующие предупреждения об `<img>`. Тест каталога ограничен префиксом миграций
до commerce foundation: более поздние B2B/Meta миграции требуют platform schemas,
которых нет в plain PGlite. Реальные заказы и сообщения не отправлялись.

## Read-only срез production: scheduler

Запросил только `jobname`, `schedule`, `active` — без команд Cron, Vault и secrets.
На 21 декабря все перечисленные задачи **active=true**:

| Job | Schedule |
| --- | --- |
| `carzo-meta-delivery` | `* * * * *` |
| `carzo-corporate-deliver` | `* * * * *` |
| `carzo-corporate-cleanup` | `15 2 * * *` |
| `carzo-wholesale-deliver` | `* * * * *` |
| `carzo-wholesale-cleanup` | `35 2 * * *` |

Выражения показаны как сохранены в БД. Предыдущие runbooks задавали UTC; перед
перепланированием проверять настройки timezone. Active не доказывает успех каждого
HTTP-вызова. Отчёты `docs/corporate/*` и migration wholesale описывают первоначальное
создание jobs в paused state — повторно активировать/создавать их по этим отчётам нельзя.

## Открытый инцидент: обычный заказ не дошёл в Telegram

21 декабря заказ около **15:08 по Киеву** есть на сайте и, по словам владельца,
в CRM, но не в Telegram. Следующий около 15:18 дошёл в оба канала. ФИО, телефоны,
адреса и реальные payload намеренно не включены в постоянный контекст.

**Подтверждено production-read и кодом:** оба заказа сохранены; создание и два
чтения notification settings после каждого вернули 200. Канал Telegram включён,
один получатель, текущая settings-запись не обновлялась между заказами. Данные
первого сообщения короткие, без комментария; признаков лимита длины нет.

Ordinary sender выполняет одну попытку на чат с timeout 8 s, логирует ошибку и
возвращается; runner продолжает CRM. Нет durable Telegram outbox, message_id или
статуса доставки обычного order. Checkout replay намеренно не повторяет side effects.
Такой одиночный сбой не восстанавливается автоматически.

**Не установлено:** конкретный ответ/ошибка вызова Telegram. Runtime logs Vercel
вернули **403 Forbidden**; это не пустой журнал. Владельцу предложено предоставить
поле `error` из `Order notification setup failed` за 15:08–15:09 Киев / 13:08–13:09 UTC,
по ID заказа из своей админки. До этого нельзя утверждать «точно timeout/429».
Код не исправлялся, заказ не пересылался. Новые поля Meta опубликованы позже этих
двух заказов; патч PR #66 sender Telegram не изменяет.

## Известные ограничения и недопроверенные зоны

1. **Обычные уведомления/CRM — best-effort.** Не переносить на них гарантию из B2B/Meta.
   B2B `uncertain` требует ручной сверки; нельзя бездумно включить autoretry для всех.
2. **Vercel:** исходные production env и runtime logs сейчас не прочитаны этим подключением
   из-за ограничений доступа. Владелец ранее сам вносил env, подтвердил B2B flag=true;
   все конкретные live значения flags и META_DESTINATIONS перед изменением перепроверять.
3. **Privacy:** Meta использует автоматическое `enabled` без первого баннера, явное
   `granted` и `denied`; DNT/GPC запрещают tracking. Ранние отчёты «только opt-in»
   не описывают сегодняшнее поведение. Юридическая оценка модели не проводилась.
4. **Свободная строка имени:** нет надёжного распознавания обратного порядка/отчества.
   Сейчас первый token → fn, остальные → ln; country=ua зависит от украинской доставки.
5. **B2B mobile:** прежний viewport fix не помог на реальном Safari/Chrome/Telegram;
   окончательно переиспользован car-mat drawer (PR #61). Реальная iOS-клавиатура
   остаётся обязательной регрессионной зоной, emulator QA не выдавать за device QA.
6. **SEO copy:** visible corporate subtitle уже без «клієнтів», а description ещё
   упоминает клиентов. Wholesale H1/menu — «Гуртова співпраця», SEO title ещё
   «Гурт для партнерів», description — старое «тестового зразка». Это выявленное
   расхождение, не исправленное в документационной задаче.
7. **SQL harness:** ранее полный `meta-sql.test.ts`, применяющий все migrations,
   упирался в отсутствующие platform schemas Storage/Vault/Cron в PGlite. Это не
   доказательство production-ошибки; новые targeted tests не равны полному SQL suite.
8. **Контент/планы:** `SUPABASE_CURRENT_STATE.md` (октябрь), некоторые ADR и release
   handoffs исторические. В коде могут оставаться старые stage-comments.
9. **Новые товарные типы:** commerce foundation есть, готовой универсальной PDP или
   опубликованной линейки подушек этим не подтверждено. Wholesale prices из sample
   modal не являются автоматической скидочной схемой retail checkout.

## Последние проверки и пределы контекста

- PR #65: 79 focused network/Meta/checkout/B2B tests + typecheck/lint/build — история
  проверки; внешний IPv6/IPv4 через немецкий узел: 200, valid TLS, diagnostic 6/4.
- PR #66: 40 focused tests, typecheck/lint/build; mocked final CAPI payload; GET
  главной/накидки/диагностики после деплоя — 200. Не создавался fake Purchase.
- В этой документационной задаче заново прочитаны code/Git, scheduler metadata и
  catalog snapshot. Не выполняются покупки, тестовые заявки, импорты или live send.
  Typecheck, lint (прежние image warnings) и production build пройдены на неизменённом
  коде приложения с локальной GET-only фикстурой публичного контента. Проверены семь
  целевых файлов, 28 относительных ссылок и PR/commit mapping; новый test suite не запускался.
- Не вся прежняя история и содержимое pasted/CSV-вложений доступны. Временные
  `/workspace/outputs` — вспомогательные evidence, но безопасный смысл теперь в этих docs.
- Наличие checkout в одной Cloud-машине, подключений и secrets не гарантируется в
  следующем диалоге. Не чинить отсутствие доступа обходом guards/подстановкой credentials.
