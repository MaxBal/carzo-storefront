# Meta Purchase matching — 21 декабря 2026

Baseline: `main` `5fcb3c5`, предыдущая реализация name/city — PR #66 (`7c10d9c`).
Ниже разделены данные интерфейса Meta, безопасные production reads и локальные проверки.

## Что показала диагностика

Владелец сообщил рост оценки с 7.2 до **7.4/10**. На скриншоте:

| Поля | Покрытие Meta |
| --- | --- |
| IP / User-Agent / phone / fbp | 100% |
| fn / ln / ct / country | 22,22% |
| fbc | 88,89% |

Успешный production deployment PR #66 отмечен Vercel 21 декабря в **14:24:57 UTC**.
Read-only агрегаты `meta_event_outbox` + `orders` показали:

| Когорта | Из последних 9 Purchase | Доставлены | Имя, город, валидный UA-телефон в заказе |
| --- | --- | --- | --- |
| До деплоя PR #66 | 7 | 7 | Присутствуют |
| После деплоя PR #66 | 2 | 2 | Присутствуют, имя состоит из нескольких слов |

2/9 = 22,22%. Результат согласуется со смесью старых и новых событий, а не доказывает
пропуск полей в новых покупках. Точное окно расчёта Meta из скриншота неизвестно;
мы не можем объявлять именно эти девять заказов её точной выборкой. Meta получила
два события после выпуска. Очередь уже очищает `payload` сразу после успешной
отправки — восстанавливать по ней фактические matching-поля доставленных запросов
нельзя. Нулевой счётчик полей в очищенном payload не является ошибкой отправки.

В проекте нет Edge Functions; цепочка идёт через Next.js → atomic SQL outbox →
Next.js worker/Graph API. Live SQL `create_order_with_meta` передаёт user_data JSON
целиком. Health advisor не вернул замечаний. В рамках аудита выполнялись только
SELECT: без запуска delivery worker, переотправки старых событий или новых заказов.

## Что изменено

Purchase CAPI дополнен `user_data.external_id`: хеш существующего first-party
маркетингового cookie `carzo_marketing_id`, с namespace версии и pixel ID.
Алгоритм и ограничения описаны в [Meta runbook](meta-pixel-capi.md).

- Ключ стабилен между покупками того же посетителя в одной маркетинговой сессии.
- Разные datasets и новые сессии получают разные ключи; невалидный UUID пропускается.
- Это cookie ID браузера, а не аккаунт, доказательство личности или cross-device ID.
- Сырой UUID, contact/loyalty phone и order ID не используются как отправляемый ID.
- Нет новых полей формы, cookies, SQL migrations, таблиц, Edge Functions или env vars.
- В Pixel поле пока не добавляется. Не подставлять там другое представление ID:
  если канал расширяется, формат обязан совпасть с CAPI.
- Остаются прежние tracking gates, opt-out/DNT/GPC, revocation, retry и scrub.
  В браузер возвращаются только существующие event identity и commerce data.

fn/ln/ct/country уже реализованы PR #66 и не переписываются. fbc сохраняется, когда
есть настоящий рекламный click ID; отсутствие у органического посетителя нормально.
Email, дата рождения и пол не собираются текущей формой, поэтому не генерируются.
Город/регион/индекс нельзя угадывать по IP или адресу отделения ради оценки.

## Проверки и пределы результата

**27 тестов Meta + network прошли**, включая:

- Полный путь draft → mocked order RPC → локальный SQL outbox → claim → mocked Meta.
- Стабильность external_id, разные datasets/сессии, отсутствие/невалидный ID.
- Прежние телефоны/name/city hashes, native IPv4/IPv6, cookies и privacy gates.
- Сохранение event_id/time при retry, дедупликация browser/server receipts, цены,
  UAH, content_ids/content_type, discounts и разделение разных owners.
- Запрет public SQL access, rollback order при сбое outbox, lease и scrubbing.

Для SQL теста теперь применяется относящийся к Meta префикс миграций; поздние B2B
миграции требуют отсутствующих в plain PGlite Storage/Vault schemas. Production DDL
не менялся. Typecheck/lint/build прошли; lint содержит существующие `<img>` warnings.
Сеть Meta в тестах заменена локальным transport stub, реальная аналитика не затронута.

Статус merge/deployment: [PR #69](https://github.com/MaxBal/carzo-storefront/pull/69). После выпуска нужны **естественные
новые покупки и пересчёт Meta**, а не нажатие «Начать» или replay старых событий.
Будущая оценка не гарантируется. Не изменять retention и не хранить PII/payload
дольше ради доказательства балла. Если показатели останутся низкими после новых
событий, сравнить окно Meta с моментом выпуска и свежие агрегаты, не угадывать причину.

## Официальные источники, просмотренные в этой задаче

- [Meta: customer information parameters](https://developers.facebook.com/docs/marketing-api/conversions-api/parameters/customer-information-parameters/) — SHA-256, UTF-8, IP/UA/fbp/fbc.
- [Meta: External ID](https://developers.facebook.com/documentation/ads-commerce/conversions-api/parameters/external-id) — внешний cookie ID допустим; hashing рекомендован, формат между каналами должен совпадать.
- [Supabase: database functions](https://supabase.com/docs/guides/database/functions) — RPC, JSON arguments и invoker permissions.
- [Supabase changelog](https://supabase.com/changelog.md) — проверен, относящихся к этой additive JSON-передаче breaking changes не найдено.
