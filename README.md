# Stock-Hub

Система управления инвентарём и CRM для синхронизации остатков между маркетплейсами Wildberries, Ozon и Яндекс Маркет.

**Возможности:**
- Отслеживание продаж и возвратов
- Учёт партий товаров с себестоимостью
- Расчёт рентабельности по методу FIFO
- Учёт комиссий маркетплейсов
- Синхронизация остатков между площадками

## Быстрый старт

```bash
# 1. Запустить PostgreSQL и Redis
docker-compose up -d

# 2. Установить зависимости
npm install

# 3. Сгенерировать Prisma клиент и применить миграции
npx prisma generate
npx prisma migrate dev --name init

# 4. Запустить сервер
npm run start:dev
```

Сервер запустится на http://localhost:3000

---

## Архитектура

```
src/
├── core/
│   ├── inventory/          # Управление остатками
│   ├── batch/              # Партии товаров (FIFO)
│   ├── sale/               # Продажи и рентабельность
│   ├── product/            # CRUD товаров
│   └── config/             # Настройки комиссий
├── connectors/             # Интеграции с маркетплейсами
│   ├── wb/                 # Wildberries
│   ├── ozon/               # Ozon
│   └── ymarket/            # Яндекс Маркет
├── jobs/                   # Фоновые задачи (Bull + Redis)
└── prisma/                 # Глобальный сервис базы данных
```

---

## Модули

### PrismaModule

**Путь:** `src/prisma/`

Глобальный модуль для работы с базой данных PostgreSQL через Prisma ORM.

| Файл | Описание |
|------|----------|
| `prisma.module.ts` | Модуль с декоратором `@Global()` — доступен везде без импорта |
| `prisma.service.ts` | Сервис-обёртка над PrismaClient |

#### PrismaService

Расширяет `PrismaClient` и управляет жизненным циклом подключения.

| Метод | Описание |
|-------|----------|
| `onModuleInit()` | Автоподключение к БД при старте приложения |
| `onModuleDestroy()` | Корректное отключение при завершении |

---

### InventoryModule

**Путь:** `src/core/inventory/`

Основной модуль бизнес-логики. Обрабатывает события инвентаря и управляет остатками товаров.

| Файл | Описание |
|------|----------|
| `inventory.module.ts` | Регистрация контроллера и сервиса |
| `inventory.controller.ts` | REST API эндпоинты |
| `inventory.service.ts` | Бизнес-логика обработки событий |

#### InventoryController

| Метод | Эндпоинт | Описание |
|-------|----------|----------|
| `POST` | `/inventory/event` | Применить событие инвентаря |

**Тело запроса (ApplyEventDto):**

```typescript
{
  eventId: string;      // Уникальный ID события (для идемпотентности)
  marketplace: 'WB' | 'OZON' | 'YM';  // Источник события
  type: 'SALE' | 'CANCEL' | 'RETURN'; // Тип события
  sku: string;          // Артикул товара
  qty: number;          // Количество
}
```

#### InventoryService

| Метод | Описание |
|-------|----------|
| `applyEvent(e: InventoryEvent)` | Применить событие к остаткам товара |
| `recalcAvailable(total, reserved, buffer)` | Пересчитать доступное количество |

**Логика `applyEvent`:**

1. **Проверка идемпотентности** — если `eventId` уже существует, возвращает `{ ok: true, skipped: true }`
2. **Upsert Product** — создаёт товар если не существует
3. **Upsert Stock** — создаёт запись остатков если не существует
4. **Расчёт нового total:**
   - `SALE` → `total - qty`
   - `CANCEL` / `RETURN` → `total + qty`
5. **Расчёт available:** `available = total - reserved - buffer` (минимум 0)
6. **Сохранение Event** в историю
7. **Создание PushTask** для каждого маркетплейса (WB, OZON, YM)

**Возвращает:**

```typescript
{ ok: true, skipped: false, sku: string, newTotal: number, newAvailable: number }
```

---

### ProductModule

**Путь:** `src/core/product/`

CRUD для управления товарами.

| Метод | Эндпоинт | Описание |
|-------|----------|----------|
| `POST` | `/product` | Создать товар |
| `GET` | `/product` | Список товаров (фильтры: category, search) |
| `GET` | `/product/:sku` | Получить товар с партиями и продажами |
| `PATCH` | `/product/:sku` | Редактировать товар |
| `DELETE` | `/product/:sku` | Удалить товар (если нет остатков) |

**Создание товара:**
```json
{
  "sku": "SKU-12345",
  "name": "Футболка белая",
  "barcode": "4600000000001",
  "category": "Одежда"
}
```

---

### BatchModule

**Путь:** `src/core/batch/`

Управление партиями товаров для учёта себестоимости по методу FIFO.

| Метод | Эндпоинт | Описание |
|-------|----------|----------|
| `POST` | `/batch` | Создать партию (добавить товар на склад) |
| `GET` | `/batch` | Список партий (фильтры: sku, from, to) |
| `GET` | `/batch/:id` | Получить партию |
| `PATCH` | `/batch/:id` | Редактировать партию |
| `DELETE` | `/batch/:id` | Удалить партию (если не продано) |

**Создание партии:**
```json
{
  "sku": "SKU-12345",
  "quantity": 100,
  "costPrice": 500.00,
  "note": "Закупка от 01.01.2025"
}
```

**Ответ:**
```json
{
  "id": 1,
  "sku": "SKU-12345",
  "quantity": 100,
  "remaining": 100,
  "costPrice": 500.00,
  "totalCost": 50000.00,
  "arrivedAt": "2025-01-01T00:00:00.000Z"
}
```

#### BatchService методы

| Метод | Описание |
|-------|----------|
| `create(dto)` | Создать партию, обновить Stock.total |
| `consumeFIFO(sku, qty)` | Списать товары по FIFO, вернуть себестоимость |
| `restoreFIFO(items)` | Восстановить товары при возврате |

---

### SaleModule

**Путь:** `src/core/sale/`

Учёт продаж и расчёт рентабельности.

| Метод | Эндпоинт | Описание |
|-------|----------|----------|
| `GET` | `/sale` | Список продаж (фильтры: sku, marketplace, from, to) |
| `GET` | `/sale/:id` | Детали продажи с разбивкой по партиям |
| `GET` | `/sale/stats` | Статистика (выручка, прибыль, рентабельность) |

**Статистика продаж:**
```json
{
  "salesCount": 150,
  "totalQuantity": 245,
  "totalRevenue": 245000.00,
  "totalCost": 122500.00,
  "totalCommission": 36750.00,
  "totalProfit": 85750.00,
  "profitMargin": "35.00%"
}
```

#### Формула расчёта прибыли

```
profit = totalRevenue - costTotal - commission

где:
- totalRevenue = salePrice × quantity
- costTotal = сумма себестоимости по FIFO
- commission = totalRevenue × commissionRate
```

---

### ConfigModule

**Путь:** `src/core/config/`

Настройки комиссий маркетплейсов.

| Метод | Эндпоинт | Описание |
|-------|----------|----------|
| `GET` | `/config/marketplace` | Получить все комиссии |
| `PATCH` | `/config/marketplace/:mp` | Обновить комиссию |

**Комиссии по умолчанию:**
- WB: 15%
- OZON: 12%
- YM: 10%

**Обновить комиссию:**
```bash
PATCH /config/marketplace/WB
{ "commissionRate": 0.18 }
```

---

### ConnectorsModule

**Путь:** `src/connectors/`

Плагинная архитектура для интеграций с маркетплейсами.

| Файл | Описание |
|------|----------|
| `connector.types.ts` | Интерфейсы и реестр коннекторов |
| `wb/wb.connector.ts` | Коннектор Wildberries |
| `ozon/ozon.connector.ts` | Коннектор Ozon |
| `ymarket/ymarket.connector.ts` | Коннектор Яндекс Маркет |

#### MarketplaceConnector (интерфейс)

```typescript
interface MarketplaceConnector {
  fetchNewEvents(since: Date): Promise<Event[]>;  // Получить новые события
  pushStocks(items: PushStockItem[]): Promise<void>;  // Отправить остатки
}
```

#### ConnectorRegistry

Реестр для хранения и получения коннекторов по типу маркетплейса.

| Метод | Описание |
|-------|----------|
| `set(mp, connector)` | Зарегистрировать коннектор |
| `get(mp)` | Получить коннектор (выбрасывает ошибку если не найден) |

#### Коннекторы (WB, Ozon, Yandex Market)

Все коннекторы реализуют интерфейс `MarketplaceConnector`.

| Метод | Статус | Описание |
|-------|--------|----------|
| `fetchNewEvents(since)` | TODO | Получить события с API маркетплейса |
| `pushStocks(items)` | TODO | Отправить остатки на маркетплейс |

---

### JobsModule

**Путь:** `src/jobs/`

Модуль фоновых задач на базе Bull + Redis.

| Файл | Описание |
|------|----------|
| `jobs.module.ts` | Конфигурация очередей |

**Очереди:**

| Имя | Описание |
|-----|----------|
| `push-stocks` | Отправка обновлённых остатков на маркетплейсы |

---

## Модели данных

### Enums

```typescript
enum Marketplace {
  WB    // Wildberries
  OZON  // Ozon
  YM    // Яндекс Маркет
}

enum EventType {
  SALE    // Продажа (уменьшает остаток)
  CANCEL  // Отмена (возвращает остаток)
  RETURN  // Возврат (увеличивает остаток)
}

enum PushStatus {
  PENDING  // Ожидает отправки
  SENT     // Отправлено
  FAILED   // Ошибка отправки
}
```

### Таблицы

**Product**
| Поле | Тип | Описание |
|------|-----|----------|
| sku | string (PK) | Артикул товара |
| name | string? | Название |
| barcode | string? | Штрихкод |
| category | string? | Категория |

**Stock**
| Поле | Тип | Описание |
|------|-----|----------|
| sku | string (PK) | Артикул товара |
| total | int | Общее количество |
| reserved | int | Зарезервировано |
| buffer | int | Буфер безопасности |
| available | int | Доступно для продажи |

**Batch** (Партия)
| Поле | Тип | Описание |
|------|-----|----------|
| id | int (PK) | ID партии |
| sku | string | Артикул |
| quantity | int | Изначальное количество |
| remaining | int | Остаток (для FIFO) |
| costPrice | Decimal | Себестоимость за единицу |
| totalCost | Decimal | Общая стоимость партии |
| arrivedAt | DateTime | Дата поступления |
| note | string? | Примечание |

**Sale** (Продажа)
| Поле | Тип | Описание |
|------|-----|----------|
| id | int (PK) | ID продажи |
| eventId | string | Связь с Event |
| marketplace | Marketplace | Маркетплейс |
| sku | string | Артикул |
| quantity | int | Количество |
| salePrice | Decimal | Цена продажи |
| totalRevenue | Decimal | Выручка |
| commission | Decimal | Комиссия МП |
| costTotal | Decimal | Себестоимость |
| profit | Decimal | Прибыль |

**SaleItem** (Списание из партии)
| Поле | Тип | Описание |
|------|-----|----------|
| id | int (PK) | ID |
| saleId | int (FK) | ID продажи |
| batchId | int (FK) | ID партии |
| quantity | int | Списано из партии |
| costPrice | Decimal | Себестоимость |

**MarketplaceConfig** (Настройки МП)
| Поле | Тип | Описание |
|------|-----|----------|
| marketplace | Marketplace (PK) | Маркетплейс |
| commissionRate | Decimal | Ставка комиссии (0.15 = 15%) |

**Event**
| Поле | Тип | Описание |
|------|-----|----------|
| eventId | string (PK) | Уникальный ID события |
| marketplace | Marketplace | Источник |
| type | EventType | Тип события |
| sku | string | Артикул |
| qty | int | Количество |
| createdAt | DateTime | Время создания |
| appliedAt | DateTime | Время применения |

**PushTask**
| Поле | Тип | Описание |
|------|-----|----------|
| id | int (PK) | ID задачи |
| marketplace | Marketplace | Целевой маркетплейс |
| sku | string | Артикул |
| newAvailable | int | Новое доступное количество |
| status | PushStatus | Статус отправки |

---

## API

### Health Check

```http
GET /
```

**Ответ:** `Hello World!`

### Применить событие

```http
POST /inventory/event
Content-Type: application/json

{
  "eventId": "evt-001",
  "marketplace": "WB",
  "type": "SALE",
  "sku": "SKU-12345",
  "qty": 1
}
```

**Ответ (успех):**
```json
{
  "ok": true,
  "skipped": false,
  "sku": "SKU-12345",
  "newTotal": 99,
  "newAvailable": 94
}
```

**Ответ (дубликат):**
```json
{
  "ok": true,
  "skipped": true
}
```

---

## Поток данных

```
┌─────────────────┐
│  Маркетплейс    │
│  (WB/Ozon/YM)   │
└────────┬────────┘
         │ событие
         ▼
┌─────────────────┐
│ POST /inventory │
│     /event      │
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│InventoryService │
│  ┌───────────┐  │
│  │ Проверка  │  │
│  │idempotency│  │
│  └─────┬─────┘  │
│        ▼        │
│  ┌───────────┐  │
│  │  Upsert   │  │
│  │Product/   │  │
│  │  Stock    │  │
│  └─────┬─────┘  │
│        ▼        │
│  ┌───────────┐  │
│  │  Update   │  │
│  │  Stock    │  │
│  └─────┬─────┘  │
│        ▼        │
│  ┌───────────┐  │
│  │  Create   │  │
│  │ PushTasks │  │
│  └───────────┘  │
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│   Bull Queue    │
│  (push-stocks)  │
└────────┬────────┘
         │
    ┌────┼────┐
    ▼    ▼    ▼
┌────┐┌────┐┌────┐
│ WB ││Ozon││ YM │
└────┘└────┘└────┘
```

---

## Команды

| Команда | Описание |
|---------|----------|
| `npm run start:dev` | Запуск в режиме разработки |
| `npm run start:prod` | Запуск production сборки |
| `npm run build` | Сборка проекта |
| `npm run test` | Запуск тестов |
| `npm run test:cov` | Тесты с покрытием |
| `npm run lint` | Проверка кода ESLint |
| `npm run format` | Форматирование Prettier |
| `npx prisma studio` | GUI для базы данных |
| `npx prisma migrate dev` | Применить миграции |

---

## Переменные окружения

| Переменная | Описание | Пример |
|------------|----------|--------|
| `DATABASE_URL` | PostgreSQL connection string | `postgresql://stock:stock@localhost:5432/stockhub` |
| `PORT` | Порт сервера | `3000` |
| `REDIS_HOST` | Хост Redis | `localhost` |
| `REDIS_PORT` | Порт Redis | `6379` |

---

## Docker

```bash
# Запустить сервисы
docker-compose up -d

# Остановить сервисы
docker-compose down

# Логи PostgreSQL
docker logs stockhub-postgres

# Логи Redis
docker logs stockhub-redis
```

**Сервисы:**
- PostgreSQL: `localhost:5432`
- Redis: `localhost:6379`