import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { BatchService } from '../batch/batch.service';
import { MarketplaceConfigService } from '../config/marketplace-config.service';
import { Marketplace } from '../../../generated/prisma/client';
import { Decimal } from '../../../generated/prisma/internal/prismaNamespace';

export type RecordSaleDto = {
  eventId: string;
  marketplace: Marketplace;
  sku: string;
  quantity: number;
  salePrice: number;
};

@Injectable()
export class SaleService {
  constructor(
    private prisma: PrismaService,
    private batchService: BatchService,
    private configService: MarketplaceConfigService,
  ) {}

  async recordSale(dto: RecordSaleDto) {
    return this.prisma.$transaction(async (tx) => {
      const commissionRate = await this.configService.getCommission(
        dto.marketplace,
      );

      const fifoResult = await this.batchService.consumeFIFO(
        dto.sku,
        dto.quantity,
        tx,
      );

      const totalRevenue = new Decimal(dto.salePrice).mul(dto.quantity);
      const commission = totalRevenue.mul(commissionRate);
      const profit = totalRevenue.sub(fifoResult.totalCost).sub(commission);

      const sale = await tx.sale.create({
        data: {
          eventId: dto.eventId,
          marketplace: dto.marketplace,
          sku: dto.sku,
          quantity: dto.quantity,
          salePrice: dto.salePrice,
          totalRevenue,
          commission,
          costTotal: fifoResult.totalCost,
          profit,
        },
      });

      await tx.saleItem.createMany({
        data: fifoResult.items.map((item) => ({
          saleId: sale.id,
          batchId: item.batchId,
          quantity: item.quantity,
          costPrice: item.costPrice,
        })),
      });

      return sale;
    });
  }

  async recordReturn(eventId: string) {
    return this.prisma.$transaction(async (tx) => {
      const originalSale = await tx.sale.findFirst({
        where: {
          sku: { not: undefined },
          items: { some: {} },
        },
        include: { items: true },
        orderBy: { soldAt: 'desc' },
      });

      if (!originalSale) {
        return null;
      }

      await this.batchService.restoreFIFO(originalSale.items, tx);

      return { restored: true, saleId: originalSale.id };
    });
  }

  async findAll(filters?: {
    sku?: string;
    marketplace?: Marketplace;
    from?: Date;
    to?: Date;
  }) {
    return this.prisma.sale.findMany({
      where: {
        ...(filters?.sku && { sku: filters.sku }),
        ...(filters?.marketplace && { marketplace: filters.marketplace }),
        ...(filters?.from && { soldAt: { gte: filters.from } }),
        ...(filters?.to && { soldAt: { lte: filters.to } }),
      },
      include: { product: true, items: { include: { batch: true } } },
      orderBy: { soldAt: 'desc' },
    });
  }

  async findOne(id: number) {
    const sale = await this.prisma.sale.findUnique({
      where: { id },
      include: { product: true, items: { include: { batch: true } } },
    });
    if (!sale) throw new NotFoundException(`Sale #${id} not found`);
    return sale;
  }

  async getStats(filters?: {
    sku?: string;
    marketplace?: Marketplace;
    from?: Date;
    to?: Date;
  }) {
    const sales = await this.prisma.sale.findMany({
      where: {
        ...(filters?.sku && { sku: filters.sku }),
        ...(filters?.marketplace && { marketplace: filters.marketplace }),
        ...(filters?.from && { soldAt: { gte: filters.from } }),
        ...(filters?.to && { soldAt: { lte: filters.to } }),
      },
    });

    const totalRevenue = sales.reduce(
      (sum, s) => sum.add(s.totalRevenue),
      new Decimal(0),
    );
    const totalCost = sales.reduce(
      (sum, s) => sum.add(s.costTotal),
      new Decimal(0),
    );
    const totalCommission = sales.reduce(
      (sum, s) => sum.add(s.commission),
      new Decimal(0),
    );
    const totalProfit = sales.reduce(
      (sum, s) => sum.add(s.profit),
      new Decimal(0),
    );
    const totalQuantity = sales.reduce((sum, s) => sum + s.quantity, 0);

    const profitMargin = totalRevenue.gt(0)
      ? totalProfit.div(totalRevenue).mul(100)
      : new Decimal(0);

    return {
      salesCount: sales.length,
      totalQuantity,
      totalRevenue,
      totalCost,
      totalCommission,
      totalProfit,
      profitMargin: profitMargin.toFixed(2) + '%',
    };
  }
}
