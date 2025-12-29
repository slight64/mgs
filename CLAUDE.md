# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Stock-Hub is a NestJS-based stock/inventory management system that synchronizes inventory across multiple Russian marketplaces (Wildberries, Ozon, Yandex Market). It uses an event-sourcing approach for inventory tracking with idempotent event processing.

## Commands

```bash
# Start services (PostgreSQL + Redis)
docker-compose up -d

# Development
npm run start:dev        # Watch mode, port 3000

# Testing
npm run test             # Unit tests
npm run test:watch       # Watch mode
npm run test:cov         # With coverage
npm run test:e2e         # End-to-end tests

# Code quality
npm run lint             # ESLint with auto-fix
npm run format           # Prettier formatting

# Build
npm run build            # Compile to dist/
npm run start:prod       # Run production build

# Database
npx prisma migrate dev   # Run migrations
npx prisma studio        # Database GUI
```

## Architecture

### Directory Structure
- `src/core/` - Business logic modules (inventory, events, mapping)
- `src/connectors/` - Marketplace integrations (WB, Ozon, Yandex Market)
- `src/prisma/` - Global database service
- `src/jobs/` - Background job queue (Bull + Redis)
- `src/admin/` - Admin API endpoints

### Key Patterns

**Connector Registry** (`src/connectors/connector.types.ts`):
Plugin architecture for marketplace integrations. Each connector implements `MarketplaceConnector` interface with `fetchNewEvents()` and `pushStocks()` methods. Marketplaces are identified by enum: `WB`, `OZON`, `YM`.

**Inventory Event Processing** (`src/core/inventory/inventory.service.ts`):
Event-sourcing with idempotency checks via `eventId`. Events (SALE, CANCEL, RETURN) atomically update stock using Prisma transactions. Auto-creates Product/Stock records on first event. Calculates: `available = total - reserved - buffer`.

**Global Prisma Module** (`src/prisma/`):
Decorated with `@Global()` for app-wide availability. Auto-connects on bootstrap, handles graceful shutdown.

**Job Queue** (`src/jobs/jobs.module.ts`):
Bull queue named `push-stocks` backed by Redis for pushing stock updates to marketplaces.

### Data Flow
1. Events received via POST `/inventory/event`
2. InventoryService validates idempotency, updates stock atomically
3. PushTask records created for each marketplace
4. Background jobs process PushTask queue via connectors

## Environment

Required environment variables:
- `DATABASE_URL` - PostgreSQL connection (e.g., `postgresql://stock:stock@localhost:5432/stockhub`)
- `PORT` - Server port (default: 3000)

Docker services expose PostgreSQL on 5432 and Redis on 6379.

## Code Style

- Single quotes, trailing commas (Prettier)
- Feature-based module organization
- File naming: `*.controller.ts`, `*.service.ts`, `*.module.ts`, `*.types.ts`
- Tests: `*.spec.ts` (unit), `*.e2e-spec.ts` (integration)
