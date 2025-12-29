import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateBatchDto } from './dto/create-batch.dto';
import { UpdateBatchDto } from './dto/update-batch.dto';
import { Decimal } from '../../../generated/prisma/internal/prismaNamespace';

export type FifoResult = {
  totalCost: Decimal;
  items: Array<{ batchId: number; quantity: number; costPrice: Decimal }>;
};

@Injectable()
export class BatchService {
  constructor(private prisma: PrismaService) {}

  async create(dto: CreateBatchDto) {
    const totalCost = dto.quantity * dto.costPrice;

    return this.prisma.$transaction(async (tx) => {
      await tx.product.upsert({
        where: { sku: dto.sku },
        update: {},
        create: { sku: dto.sku },
      });

      await tx.stock.upsert({
        where: { sku: dto.sku },
        update: {
          total: { increment: dto.quantity },
          available: { increment: dto.quantity },
        },
        create: {
          sku: dto.sku,
          total: dto.quantity,
          reserved: 0,
          buffer: 0,
          available: dto.quantity,
        },
      });

      return tx.batch.create({
        data: {
          sku: dto.sku,
          quantity: dto.quantity,
          remaining: dto.quantity,
          costPrice: dto.costPrice,
          totalCost,
          arrivedAt: dto.arrivedAt ?? new Date(),
          note: dto.note,
        },
      });
    });
  }

  async findAll(filters?: { sku?: string; from?: Date; to?: Date }) {
    return this.prisma.batch.findMany({
      where: {
        ...(filters?.sku && { sku: filters.sku }),
        ...(filters?.from && { arrivedAt: { gte: filters.from } }),
        ...(filters?.to && { arrivedAt: { lte: filters.to } }),
      },
      include: { product: true },
      orderBy: { arrivedAt: 'desc' },
    });
  }

  async findOne(id: number) {
    const batch = await this.prisma.batch.findUnique({
      where: { id },
      include: { product: true, saleItems: true },
    });
    if (!batch) throw new NotFoundException(`Batch #${id} not found`);
    return batch;
  }

  async update(id: number, dto: UpdateBatchDto) {
    const batch = await this.findOne(id);

    if (dto.quantity !== undefined) {
      const soldQty = batch.quantity - batch.remaining;
      if (dto.quantity < soldQty) {
        throw new BadRequestException(
          `Cannot reduce quantity below sold amount (${soldQty})`,
        );
      }

      const diff = dto.quantity - batch.quantity;
      const newRemaining = batch.remaining + diff;
      const newTotalCost =
        dto.quantity * (dto.costPrice ?? Number(batch.costPrice));

      return this.prisma.$transaction(async (tx) => {
        await tx.stock.update({
          where: { sku: batch.sku },
          data: {
            total: { increment: diff },
            available: { increment: diff },
          },
        });

        return tx.batch.update({
          where: { id },
          data: {
            quantity: dto.quantity,
            remaining: newRemaining,
            costPrice: dto.costPrice ?? batch.costPrice,
            totalCost: newTotalCost,
            arrivedAt: dto.arrivedAt,
            note: dto.note,
          },
        });
      });
    }

    return this.prisma.batch.update({
      where: { id },
      data: {
        costPrice: dto.costPrice,
        arrivedAt: dto.arrivedAt,
        note: dto.note,
      },
    });
  }

  async remove(id: number) {
    const batch = await this.findOne(id);

    if (batch.remaining !== batch.quantity) {
      throw new BadRequestException(
        'Cannot delete batch with sold items. Remaining must equal quantity.',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.stock.update({
        where: { sku: batch.sku },
        data: {
          total: { decrement: batch.quantity },
          available: { decrement: batch.quantity },
        },
      });

      return tx.batch.delete({ where: { id } });
    });
  }

  async consumeFIFO(
    sku: string,
    qty: number,
    tx?: Parameters<Parameters<typeof this.prisma.$transaction>[0]>[0],
  ): Promise<FifoResult> {
    const prisma = tx ?? this.prisma;

    const batches = await prisma.batch.findMany({
      where: { sku, remaining: { gt: 0 } },
      orderBy: { arrivedAt: 'asc' },
    });

    let remaining = qty;
    let totalCost = new Decimal(0);
    const items: FifoResult['items'] = [];

    for (const batch of batches) {
      if (remaining <= 0) break;

      const take = Math.min(remaining, batch.remaining);
      totalCost = totalCost.add(batch.costPrice.mul(take));

      items.push({
        batchId: batch.id,
        quantity: take,
        costPrice: batch.costPrice,
      });

      await prisma.batch.update({
        where: { id: batch.id },
        data: { remaining: { decrement: take } },
      });

      remaining -= take;
    }

    if (remaining > 0) {
      throw new BadRequestException(
        `Not enough stock in batches. Missing ${remaining} units for SKU ${sku}`,
      );
    }

    return { totalCost, items };
  }

  async restoreFIFO(
    saleItems: Array<{ batchId: number; quantity: number }>,
    tx?: Parameters<Parameters<typeof this.prisma.$transaction>[0]>[0],
  ) {
    const prisma = tx ?? this.prisma;

    for (const item of saleItems) {
      await prisma.batch.update({
        where: { id: item.batchId },
        data: { remaining: { increment: item.quantity } },
      });
    }
  }
}
