import { Injectable } from '@nestjs/common';
import { PrismaService } from '@/prisma/prisma.service';
import {
  EventType,
  Marketplace,
  PrismaClient,
  PushStatus,
} from '../../../generated/prisma/client';

type TransactionClient = Omit<
  PrismaClient,
  '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'
>;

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
    return await this.prisma.$transaction(async (tx: TransactionClient) => {
      const exists = await tx.event.findUnique({
        where: { eventId: e.eventId },
      });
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
      if (e.type === 'CANCEL' || e.type === 'RETURN')
        newTotal = stock.total + e.qty;
      if (newTotal < 0) newTotal = 0;

      const newAvailable = this.recalcAvailable(
        newTotal,
        stock.reserved,
        stock.buffer,
      );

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
