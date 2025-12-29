import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const dirs = [
  "src/prisma",
  "src/core/inventory",
  "src/core/events",
  "src/core/mapping",
  "src/connectors",
  "src/connectors/wb",
  "src/connectors/ozon",
  "src/connectors/ymarket",
  "src/jobs",
  "src/admin/api",
];

const files = [
  [
    "src/prisma/prisma.module.ts",
    `import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service';

@Global()
@Module({
  providers: [PrismaService],
  exports: [PrismaService],
})
export class PrismaModule {}
`,
  ],
  [
    "src/prisma/prisma.service.ts",
    `import { INestApplication, Injectable, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit {
  async onModuleInit() {
    await this.$connect();
  }

  async enableShutdownHooks(app: INestApplication) {
    this.$on('beforeExit', async () => {
      await app.close();
    });
  }
}
`,
  ],
  [
    "src/connectors/connector.types.ts",
    `export type PushStockItem = { offerId: string; available: number };

export interface MarketplaceConnector {
  fetchNewEvents(since: Date): Promise<Array<{
    eventId: string;
    type: 'SALE' | 'CANCEL' | 'RETURN';
    sku: string;
    qty: number;
    createdAt: Date;
  }>>;
  pushStocks(items: PushStockItem[]): Promise<void>;
}

export class ConnectorRegistry {
  private map = new Map<'WB'|'OZON'|'YM', MarketplaceConnector>();
  set(mp: 'WB'|'OZON'|'YM', c: MarketplaceConnector) { this.map.set(mp, c); }
  get(mp: 'WB'|'OZON'|'YM') {
    const c = this.map.get(mp);
    if (!c) throw new Error(\`No connector for \${mp}\`);
    return c;
  }
}
`,
  ],
  [
    "src/connectors/wb/wb.connector.ts",
    `import { MarketplaceConnector, PushStockItem } from '../connector.types';

export class WbConnector implements MarketplaceConnector {
  async fetchNewEvents(_since: Date) { return []; }
  async pushStocks(_items: PushStockItem[]) { /* TODO */ }
}
`,
  ],
  [
    "src/connectors/ozon/ozon.connector.ts",
    `import { MarketplaceConnector, PushStockItem } from '../connector.types';

export class OzonConnector implements MarketplaceConnector {
  async fetchNewEvents(_since: Date) { return []; }
  async pushStocks(_items: PushStockItem[]) { /* TODO */ }
}
`,
  ],
  [
    "src/connectors/ymarket/ymarket.connector.ts",
    `import { MarketplaceConnector, PushStockItem } from '../connector.types';

export class YmarketConnector implements MarketplaceConnector {
  async fetchNewEvents(_since: Date) { return []; }
  async pushStocks(_items: PushStockItem[]) { /* TODO */ }
}
`,
  ],
  [
    "src/core/inventory/inventory.module.ts",
    `import { Module } from '@nestjs/common';
import { InventoryService } from './inventory.service';

@Module({
  providers: [InventoryService],
  exports: [InventoryService],
})
export class InventoryModule {}
`,
  ],
  [
    "src/core/inventory/inventory.service.ts",
    `import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { EventType, Marketplace, PushStatus } from '@prisma/client';

export type InventoryEvent = {
  eventId: string;
  marketplace: Marketplace;
  type: EventType;
  sku: string;
  qty: number;
  createdAt?: Date;
};

@Injectable()
export class InventoryService {
  constructor(private prisma: PrismaService) {}

  private recalcAvailable(total: number, reserved: number, buffer: number) {
    const available = total - reserved - buffer;
    return available < 0 ? 0 : available;
  }

  async applyEvent(e: InventoryEvent) {
    return this.prisma.$transaction(async (tx) => {
      const exists = await tx.event.findUnique({ where: { eventId: e.eventId } });
      if (exists) return { ok: true, skipped: true };

      await tx.product.upsert({
        where: { sku: e.sku },
        update: {},
        create: { sku: e.sku },
      });

      const stock = await tx.stock.upsert({
        where: { sku: e.sku },
        update: {},
        create: { sku: e.sku, total: 0, reserved: 0, buffer: 0, available: 0 },
      });

      let newTotal = stock.total;
      if (e.type === 'SALE') newTotal = stock.total - e.qty;
      if (e.type === 'CANCEL' || e.type === 'RETURN') newTotal = stock.total + e.qty;
      if (newTotal < 0) newTotal = 0;

      const newAvailable = this.recalcAvailable(newTotal, stock.reserved, stock.buffer);

      await tx.event.create({
        data: {
          eventId: e.eventId,
          marketplace: e.marketplace,
          type: e.type,
          sku: e.sku,
          qty: e.qty,
          createdAt: e.createdAt ?? new Date(),
          appliedAt: new Date(),
        },
      });

      await tx.stock.update({
        where: { sku: e.sku },
        data: { total: newTotal, available: newAvailable },
      });

      const marketplaces: Marketplace[] = ['WB', 'OZON', 'YM'];
      await tx.pushTask.createMany({
        data: marketplaces.map((mp) => ({
          marketplace: mp,
          sku: e.sku,
          newAvailable,
          status: PushStatus.PENDING,
        })),
      });

      return { ok: true, skipped: false, sku: e.sku, newTotal, newAvailable };
    });
  }
}
`,
  ],
  [
    "src/jobs/jobs.module.ts",
    `import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ScheduleModule } from '@nestjs/schedule';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    BullModule.registerQueue({ name: 'push-stocks' }),
  ],
})
export class JobsModule {}
`,
  ],
];

for (const d of dirs) {
  const p = join(process.cwd(), d);
  if (!existsSync(p)) mkdirSync(p, { recursive: true });
}

for (const [path, content] of files) {
  const p = join(process.cwd(), path);
  if (!existsSync(p)) writeFileSync(p, content, "utf8");
}

console.log("✅ Structure generated");
