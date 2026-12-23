# CARZO — сводная история изменений

Восстановлено 21 декабря 2026 по first-parent Git history, коду и доступному диалогу.
Это **не полная** история проекта. Merge фиксирует код; live config/проверки указаны
отдельно в [CURRENT_STATE](CURRENT_STATE.md). Порядок однотипных UI-итераций намеренно
сжат; точные diff доступны в соответствующих PR.

## 2026-12-23

- По уточнению владельца рекламные параметры больше не добавляются в комментарий
  менеджера keyCRM. Native UTM остаются в штатном marketing-блоке; дополнительные
  параметры сохраняются в snapshot БД. Дополнительные CRM fields не требуются.
  Скриншоты владельца после PR #73 подтвердили native UTM реальных заказов.
  45 focused UTM/keyCRM tests прошли; миграций/новых CRM fields нет.

- UTM Meta сохраняются при переходе, при оформлении атомарно записываются вместе
  с заказом и передаются в native marketing fields keyCRM. Дополнительные `utm_id`,
  `ad_id`, `placement` из существующих шаблонов владельца сохраняются в заметке CRM.
  Last tagged visit / 30-day cookie, deny/DNT/GPC, неизменность replay; старые
  заказы не пересылаются. 133 focused tests, typecheck, lint и локальная build
  с GET-only public fixture прошли.
  [Контракт](keycrm-utm.md).

## 2026-12-22

- По уточнению владельца полный keyCRM price audit выполняется **раз в 24 часа**
  вместо 15 минут. Обновления dirty source, lease и retry/backoff сохраняются.
  Обе SQL-проверки (claim + dispatcher) обновлены новой additive migration;
  исходная применённая миграция не переписывалась. SQL regression проверяет
  отсутствие сверки на 23 часах, запуск после 25 часов и немедленную обработку
  новой цены внутри суток.

- **PR #70 выпущен и активирован**, merge `7a88fd6`, production success 21 декабря
  23:58:46 UTC. GET-only preview нашёл 53 offers и 12 старых цен автокейсов; цены
  синхронизированы. На 00:01:11 UTC: VERIFIED / total 53 / changed 0, revision
  synced, failures=0. Cron active, latest execution succeeded; повторный запуск
  не менял цены. Никаких новых Vercel env/заказов/сообщений/Meta событий.

## 2026-12-21

- **Supabase → keyCRM retail prices:** отдельный price worker, source revision/lease,
  минутная обработка и 15-минутная сверка, GET/PUT/GET exact offers, только price по ID.
  Canonical logo price атомарно обновляет связанные protector choices. Подготовлены
  dedicated Vault token и private SQL state (dormant до сверки); миграция применена.
  80 focused keyCRM/protector tests и tsc/lint/build прошли. [Runbook](keycrm-price-sync.md);
  статус включения и CRM-проверки — [PR #70](https://github.com/MaxBal/carzo-storefront/pull/70).

- **Meta matching audit / external_id:** подтверждены две доставленные покупки после
  PR #66 и семь более старых из последних девяти; 22,22% соответствует 2/9, точное
  окно Meta неизвестно. Владелец сообщил score 7.4. Добавлен CAPI-only hashed cookie
  external_id без новых полей/хранилищ; scoped per dataset, действует в существующей
  privacy-ветке. 27 Meta/network tests и tsc/lint/build прошли; Meta SQL harness
  ограничен относящимися к нему миграциями. Статус выпуска — [PR #69](https://github.com/MaxBal/carzo-storefront/pull/69).
  Подробности: [аудит](meta-matching-audit-2026-12-21.md).

- **PR #68 — новые logo assets и keyCRM mapping:** девять PNG из `drafts/carzo/logo/`
  подготовлены в WebP 1254×705 quality 90 и загружены в production media prefix
  (суммарно 14.3 MB → 284 KB). Восемь артикулов/цен 290 ₴ подтверждены CSV владельца, Acura — отдельным скриншотом;
  добавлены mapping, public Preview и атомарная операция для brands/choices накидок.
  Все девять SKU подтверждены. Порядок активации и проверки — CURRENT_STATE;
  статус выпуска — PR. Реальные заказы для проверки не создавались.

- **PR #66, merge `7c10d9c`** — fn/ln/ct/country в CAPI Purchase из существующего order,
  нормализация UTF-8/NFC и SHA-256, отсутствие raw matching data в browser receipt.
  40 focused tests, typecheck/lint/build; production deploy Ready в истории задачи.
- **Диагностика ordinary Telegram, без изменения кода:** один заказ 15:08 не дошёл,
  следующий 15:18 дошёл по сообщению владельца. DB/notification reads — 200;
  обнаружено отсутствие durable retry. Конкретная runtime-ошибка не получена из-за
  Vercel 403. Инцидент не помечен исправленным; ручной пересылки не было.
- **Пакет постоянного контекста:** обновлён AGENTS, добавлены PROJECT_CONTEXT,
  ARCHITECTURE, DECISIONS, CURRENT_STATE, CHANGELOG, ROADMAP. Изменения только docs;
  подготовка PR не означает production release.
  Перед слиянием PR #67 сравнён прежний AGENTS: явно восстановлены защита архивов
  и CRM-выгрузок, рабочий ритм, CSS isolation и правила permanent checkout/веток.

## 2026-12-18

- **PR #63 → `49f2416`**, **#64 → `5bd01de`**, **#65 → `db2ba8b`** — IP reader,
  безопасная family-only диагностика, внешний `.well-known` endpoint, затем
  исправление реальной потери исходного IPv6 на Cloudflare → Vercel. Source IP
  проверяется по доверенному peer; существующие per-IP limits используют тот же reader.
  Внешняя IPv6/IPv4-проверка после #65 — 6/4; фиктивных Purchase не было.
- Владелец настроил Cloudflare: apex/www proxied, IPv6 compatibility on,
  Pseudo IPv4 off, Full (strict), hostname-scoped bypass site cache. Это
  подтверждение сессии, не команда повторить DNS/TLS-настройки в новом диалоге.
- **PR #52–57** — wholesale hero, sample/repeat-order terms, компактный первый
  mobile экран, видимый органайзер, плавный нижний gradient, окончательные тексты.
- **PR #58 → `035d065`, #59 → `310755e`** — wholesale application + кнопка
  `Відправити дані`, чёрный фон/белый текст. Владелец сообщил об успешной тестовой заявке.
- **PR #60 → `ad5a2f4`, #61 → `cc59d75`** — B2B mobile keyboard; первый подход оказался
  недостаточным, затем parity с car-mat drawer. Не возвращать промежуточный вариант.
- **PR #62 → `8701ee7`** — «Гуртова співпраця» в header/footer и отступ под H1.

## 2026-12-15

- **PR #50 → `359681f`** — corporate hero/form, отдельный intake, private logo Storage,
  lease/receipt и scheduler, исходно paused. Владелец отдельно разрешил создание
  ресурсов, затем вручную сохранил Vercel secrets/flag и подтвердил включение.
- **PR #51 → `1f0c235`** — corporate link в меню/footer, зелёный subtitle.
  Последняя visible редакция текста сокращена до «Для ваших партнерів або команди.».

## 2026-12-10

- **PR #44 → `4dc3b9d`** — три PDP накидок, shared cart/discounts/logo photos,
  catalog + CRM SKU wiring. Server-side preview exception устранялся public snapshot
  без неявного доступа preview к рабочей БД и с disabled checkout.
- **PR #45 → `75a7b7e`** — собственные sharing metadata, отсутствие sticky buy
  накидки, видимые зелёные selection borders. Видео-отзывы убраны, статистический
  marketing block оставлен; mobile gallery без внешних полей.
- **PR #46 → `e327e12`** — сжатые originals под теми же именами и image version;
  общий `size.webp` заменён владельцем на `sizeuniversal.webp`.
- **PR #47 → `b675839`, #48 → `257e3b1`** — производительность: local image derivatives,
  responsive image path и кеширование публичного контента при сохранении live prices.
  Конкретные сегодняшние LCP/скорости здесь не измерялись и не обещаются.
- **PR #49 → `01918a3`** — ссылки на накидки в header/footer; mobile design-change
  scroll с примерно 20% скрытой верхней части фото.

## 2026-12-08

- **PR #38–43** — последовательные правки конфигуратора: заметные info controls,
  короткие lowercase labels, graphite → final outline style, двухцветные камеры,
  затем enlarged/static камеры, logo hint/info icon, graphite circles магнита/щита.
  Финальная UI-спецификация — PROJECT_CONTEXT; не применять все промежуточные дизайны.

## 2026-12-01 — 2026-12-07

- **PR #31/#35/#36** — rich/gallery video, `/videocase`, уточнения страницы сборки.
- **PR #32 → `dfe083b`** — Microsoft Clarity tracking.
- **PR #33 → `5fe767c`** — structured Telegram order copy с payment requisites.
- **PR #34 → `6b5e368`** — порядок вариантов фиксации.
- **PR #37 → `777248c`** — case catalog feed Meta.

## 2026-11-19 — 2026-11-28

- **PR #13 → `7192b10`** — verified prelaunch release baseline. Старое описание
  Tilda/Directus как неизменяемого текущего production не переносить на новые задачи.
- **PR #14–16** — R2 homepage media, framing, быстрый checkout acknowledgement/feedback.
- **PR #17 → `3e4fdb3`** — shared commerce foundation для mixed products.
- **PR #18–24** — homepage proportions, quantity UI и characteristics typography.
- **PR #25 → `2a4787d`** — checkout interactions и labels 16 px.
- **PR #26 → `bd6db6c`** — progressive bundle discounts и product hints.
- **PR #27 → `1c02dfd`** — bundle messaging и warranty headline.
- **PR #28 → `c762b7e`** — Meta Pixel + durable Purchase outbox.
- **PR #29 → `192097c`** — tracking без первого cookie-баннера: automatic enabled
  отдельно от explicit granted; настройки/denied/DNT/GPC сохранены.
- **PR #30 → `4df98f8`** — уточнение Telegram order heading.

## Ранее

Октябрь–ноябрь: Supabase/RLS/customer import и отказ от customer-only конечной
архитектуры; атомарный orders RPC и fingerprint; shipping/NP; payment options,
CRM composition/webhook, отдельные car-mat leads, preview isolation. Детализация:
[архитектурные ADR](adr/), `SUPABASE_STAGE*` и исторические `docs/agent-work/`.
Импортированные ранее реальные контакты/секреты не включаются в новый контекст.
