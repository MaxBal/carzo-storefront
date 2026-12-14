# CARZO — корпоративная форма, этап 2

Форма реализована в draft PR [#50](https://github.com/MaxBal/carzo-storefront/pull/50).
[Preview /corporate](https://carzo-storefront-git-codex-corporate-hero-yevgens-projects.vercel.app/corporate).
Доступ к Preview может требовать входа Vercel согласно существующей защите проекта.
Production не развёрнут. Реальная отправка выключена до согласования инфраструктуры.

## Что сделано

CTA открывает боковую панель в стиле формы автоковриков: те же размеры, переход,
затемнение, поля, чекбоксы и закреплённые верхняя/нижняя панели. Переиспользованы
PhoneInput, Calendar/Popover, CSS .cm-quote-* и серверный Supabase client.
Добавлены все десять полей из задания, выбор нескольких размеров/дизайнов,
синхронизация «все размеры»/«не определился», WhatsApp по умолчанию, украинский
календарь с актуальной датой Киева, загрузка/замена/удаление логотипа и drag-and-drop.
Валидация есть на клиенте и сервере; только имя и телефон обязательны.

Отдельный серверный intake: резервирование → приватный upload → проверка содержимого
и SHA-256 → durable очередь → Telegram. Существующая маршрутизация автокейсов
read-only сверена: bot TELEGRAM_BOT_TOKEN, группа -5209208543. Credentials ковриков
не используются. Файл идёт исходным sendDocument reply к сообщению заявки.
Повтор документа не повторяет текст; lease и fingerprint защищают от дублей.
Неопределённый результат Telegram требует ручной проверки по UUID; exactly-once
не обещается. Ошибка не очищает форму и не показывает ложный успех.

Инфраструктура и включение подробно описаны в [README](README.md).
[SQL таблицы/приватного bucket](proposed-infrastructure.sql) и
[расписания](proposed-schedule.sql) — только предложения, не применённые миграции.
Нужны согласование таблицы, приватного bucket и двух jobs существующего Supabase Cron.
Для hosted-интеграционного теста нужен изолированный тестовый Supabase target;
общий production Preview для корпоративной записи блокируется.

Hero: тексты/фото/градиенты этапа 1 не менялись; на четырёх контрольных ширинах
геометрия, шрифты и текст совпали с исходным Hero. CRM, checkout, цены, Meta/GA,
существующая форма ковриков и текущие отправители уведомлений не изменены.

## Проверка

- 24 новых unit/SQL-теста: обязательные поля, телефон/количество/даты, выборы,
  форматы/тип/содержимое/размер файла, приватность, недоступная БД, повторная отправка,
  конкуренция, подпись документа, неоднозначный ответ, потеря receipt, RLS/SQL limits,
  очистка старых черновиков и сохранение необработанных заявок.
- 115 регрессионных тестов: форма ковриков, checkout, уведомления и Preview guards.
- TypeScript, ESLint и production build прошли. ESLint: шесть прежних предупреждений
  о <img> в существующих файлах, новых ошибок нет.
- Chromium на оптимизированной локальной сборке: 1440×900, 834×1112, 390×844,
  320×568; поля/контакты, accordion choices, все форматы файлов, drag/drop,
  замена/удаление/ошибки, календарь/очистка/прошедшие даты, двойной клик, сохранение
  данных после ошибки и закрытия, повтор с тем же ID, focus trap/Escape/scroll lock,
  короткая область над экранной клавиатурой. Наложений и горизонтального скролла нет.
- Отдельно без mock API: выключенный intake возвращает 503, поля сохраняются,
  успех не появляется. У формы ковриков остались её default Telegram/поля/аккордеон.

Все проверки доставки использовали mock Telegram. Реальных сообщений,
CRM-записей, hosted migration, Storage bucket или cron jobs не создавалось.
В Preview можно проверить интерфейс; реальная отправка отключена, успешные
состояния на скриншотах получены с mock API. Скриншоты лежат в артефактах задачи
`/workspace/outputs/carzo-corporate-form/`.

[Пример сформированного Telegram-сообщения](telegram-example.txt) содержит
только синтетические данные и никому не отправлялся.

## Файлы этапа 2

- `docs/corporate/README.md`
- `docs/corporate/implementation-report.md`
- `docs/corporate/proposed-infrastructure.sql`
- `docs/corporate/proposed-schedule.sql`
- `docs/corporate/telegram-example.txt`
- `product-page/app/api/corporate/cleanup/route.ts`
- `product-page/app/api/corporate/deliver/route.ts`
- `product-page/app/api/corporate/prepare/route.ts`
- `product-page/app/api/corporate/submit/route.ts`
- `product-page/app/corporate/corporate-quote.css`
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
- `product-page/tests/corporate-boundaries.test.ts`
- `product-page/tests/corporate-delivery.test.ts`
- `product-page/tests/corporate-sql.test.ts`
- `product-page/tests/corporate-validation.test.ts`
- `product-page/tests/helpers/corporate-memory.ts`
- `product-page/.env.example`
- `product-page/app/corporate/page.tsx`
- `product-page/package.json`
- `product-page/pnpm-lock.yaml`
