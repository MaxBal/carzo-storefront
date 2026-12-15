# CARZO — корпоративная форма и согласованная инфраструктура

[Draft PR #50](https://github.com/MaxBal/carzo-storefront/pull/50) ·
[Preview /corporate](https://carzo-storefront-git-codex-corporate-hero-yevgens-projects.vercel.app/corporate)

Форма реализована. Подзаголовок Hero теперь: **Для ваших клієнтів, партнерів або команди.**
Рабочий сайт не выпускался; существующая защита Preview может требовать входа Vercel.

## Интерфейс и обработка

Боковая панель использует стиль и CSS формы автоковриков, общий PhoneInput и
Calendar/Popover. Доступны все поля задания, multi-select размеров/дизайнов,
WhatsApp по умолчанию, украинский календарь, выбор/замена/удаление логотипа и drag/drop.
Поддержаны клиентская/серверная валидация, закреплённые header/footer, клавиатура,
неподвижный фон, сохранение данных после ошибок и защита от повторного клика.

Сервер отделён от orders/CRM: reserve → private upload → проверка оригинала →
очередь с lease → текст Telegram → sendDocument reply. При подтверждённой ошибке
документа повторяется только документ; неопределённое принятие Telegram требует
ручной сверки по UUID. Маршрут read-only сверён с настройками автокейсов:
TELEGRAM_BOT_TOKEN, группа -5209208543. Credentials ковриков не используются.

## Созданная инфраструктура

15 декабря 2026 (Киев) владелец отдельно разрешил создание ресурсов. В существующем
Supabase Carzo созданы таблица corporate_requests с RLS/FORCE RLS, три server-only
RPC, private bucket corporate-logos (10 MiB), два секрета Vault и две задачи Cron.
Обe задачи созданы **inactive**, запусков нет. Новые расширения/проекты не создавались.

Hosted миграции: 20261214224709_corporate_quote_intake и
20261214224725_corporate_quote_scheduler_paused. Проверены ACL, private bucket,
RPC и reserve/dedup/claim под service_role в откатываемой транзакции. Таблица пуста.
[Подробный статус и ограничения](infrastructure-status.md).

**Реальная отправка ещё выключена.** Подключение Vercel возвращает 403 для команды
yevgens-projects: нужен team consent для переноса новых секретов Vault в server-only
environment. Production release и контрольное сообщение в рабочую группу по
исходному заданию согласовываются отдельно. Полный HTTP upload/Telegram delivery
ещё не проверялся. Исторические proposed SQL повторно применять нельзя.

## Проверки

- 25 новых unit/SQL-тестов прошли; тестируются реальные файлы миграций, включая
  приватность, дедупликацию, retry документа, lease, inactive jobs и отсутствие
  значений секретов в командах планировщика.
- 115 регрессионных проверок checkout/формы ковриков/уведомлений прошли при реализации
  этапа 2. Их исходники и функциональность в текущем изменении не менялись.
- TypeScript, ESLint и production build прошли; lint сообщает шесть прежних img warnings.
- Текущая оптимизированная сборка: Hero, новый подзаголовок и открытие формы проверены
  на 320, 375, 390, 430, 834 и 1440 px, без переполнения и выхода CTA за первый экран.
- Полный набор UI-состояний этапа 2 проверен ранее на четырёх размерах с mock API:
  поля, файлы, календарь, ошибки, retry, успех, клавиатура и короткий visual viewport.
- Реальных сообщений Telegram и CRM-записей не создавалось. Существующие orders,
  форма ковриков, цены, checkout, отправители уведомлений и аналитика не менялись.

[Пример Telegram](telegram-example.txt) содержит синтетические данные и не отправлялся.
[Описание механизма и оставшихся шагов](README.md).

## Файлы формы (этап 2 и последующее создание ресурсов)

- `docs/corporate/README.md`
- `docs/corporate/implementation-report.md`
- `docs/corporate/infrastructure-status.md`
- `docs/corporate/proposed-infrastructure.sql`
- `docs/corporate/proposed-schedule.sql`
- `docs/corporate/telegram-example.txt`
- `product-page/.env.example`
- `product-page/app/api/corporate/cleanup/route.ts`
- `product-page/app/api/corporate/deliver/route.ts`
- `product-page/app/api/corporate/prepare/route.ts`
- `product-page/app/api/corporate/submit/route.ts`
- `product-page/app/corporate/corporate-quote.css`
- `product-page/app/corporate/page.tsx`
- `product-page/components/CorporateQuoteModal.tsx`
- `product-page/components/CorporateQuoteTrigger.tsx`
- `product-page/lib/corporate/client.ts`
- `product-page/lib/corporate/http.ts`
- `product-page/lib/corporate/logo.ts`
- `product-page/lib/corporate/notifications.ts`
- `product-page/lib/corporate/rate.ts`
- `product-page/lib/corporate/repository.ts`
- `product-page/lib/corporate/runtime.ts`
- `product-page/lib/corporate/service.ts`
- `product-page/lib/corporate/supabase.ts`
- `product-page/lib/corporate/types.ts`
- `product-page/lib/corporate/validation.ts`
- `product-page/lib/corporate/worker.ts`
- `product-page/package.json`
- `product-page/pnpm-lock.yaml`
- `product-page/tests/corporate-boundaries.test.ts`
- `product-page/tests/corporate-delivery.test.ts`
- `product-page/tests/corporate-sql.test.ts`
- `product-page/tests/corporate-validation.test.ts`
- `product-page/tests/helpers/corporate-memory.ts`
- `supabase/migrations/20261214224709_corporate_quote_intake.sql`
- `supabase/migrations/20261214224725_corporate_quote_scheduler_paused.sql`
