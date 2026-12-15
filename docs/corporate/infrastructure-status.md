# Корпоративные заявки: созданная инфраструктура

Согласование владельца получено 15 декабря 2026, Europe/Kyiv: создать отдельную
таблицу, приватное хранилище и две задачи в существующем проекте Carzo.
Одновременно подзаголовок Hero изменён на «Для ваших клієнтів, партнерів або команди.».

## Создано и проверено

Проект: `Carzo`, ref `kmhegysmtsjqtwwaacht`. Новый проект не создавался.

| Ресурс | Проверенное состояние |
| --- | --- |
| `corporate_requests` | RLS + FORCE RLS; anon/authenticated без доступа; server/service role CRUD |
| Три RPC | SECURITY INVOKER, пустой search_path, execute только service role |
| `corporate-logos` | Private, 10 MiB, PNG/JPEG/SVG/PDF/octet-stream; публичных Storage policies нет |
| `carzo-corporate-deliver` | Job 2, каждую минуту, **inactive**, запусков 0 |
| `carzo-corporate-cleanup` | Job 3, 02:15 UTC ежедневно, **inactive**, запусков 0 |
| Vault | Раздельные секреты доставки и хеширования; сгенерированы в БД, значения не выводились |

Миграции применены через Supabase MCP и совпадают с hosted history:
`20261214224709_corporate_quote_intake` и
`20261214224725_corporate_quote_scheduler_paused`.
Файлы создавались Supabase CLI, версии согласованы с фактической историей.

Проверка reserve → повторный reserve → activate → claim → повторный claim
выполнена под `service_role` в откатываемой транзакции. После проверки в таблице
0 заявок. Никаких Telegram HTTP-запросов из этой проверки не было.

Security advisor: новых WARNING/CRITICAL нет. Ожидаемый INFO
«[RLS Enabled No Policy](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy)»
для новой таблицы соответствует выбранной модели: клиентских политик нет,
anon/authenticated лишены привилегий, сервер использует service role.

25 локальных unit/SQL-тестов прошли, включая обе реальные миграции: приватность,
повторную доставку, отсутствие активных cron jobs и секретов в их SQL-командах.
TypeScript, ESLint и production build прошли. Проверены Hero и открытие формы
на 320, 375, 390, 430, 834 и 1440 px. Подзаголовок новый, переполнений нет.

## Что ещё выключено

Рабочий сайт не выпускался. `CORPORATE_REQUESTS_ENABLED` не включался.
Оба cron job созданы и приостановлены атомарно: они не вызывали отсутствующие
Production endpoints и не отправляли сообщения в рабочую группу.

Текущее подключение Vercel не имеет grant к команде `yevgens-projects` (403).
Для настройки server-only environment нужен consent этой команды на существующем
подключении. Новые секреты находятся только в Vault; в Vercel они ещё не перенесены.
После восстановления доступа можно закончить конфигурацию без повторного
согласования этих ресурсов. Production release и контрольное сообщение в рабочую
Telegram-группу требуют отдельного разрешения по исходному заданию.

Тест реального upload/download через Storage HTTP и доставки Telegram ещё не
выполнялся. Проверены hosted ACL/metadata/RPC и локальный mocked transport.
