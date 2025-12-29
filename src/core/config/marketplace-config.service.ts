import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { Marketplace } from '../../../generated/prisma/client';
import { Decimal } from '../../../generated/prisma/internal/prismaNamespace';

const DEFAULT_COMMISSIONS: Record<Marketplace, number> = {
  WB: 0.15,
  OZON: 0.12,
  YM: 0.1,
};

@Injectable()
export class MarketplaceConfigService {
  constructor(private prisma: PrismaService) {}

  async getAll() {
    const configs = await this.prisma.marketplaceConfig.findMany();

    const result: Record<string, { commissionRate: Decimal }> = {};
    for (const mp of ['WB', 'OZON', 'YM'] as Marketplace[]) {
      const config = configs.find((c) => c.marketplace === mp);
      result[mp] = {
        commissionRate:
          config?.commissionRate ?? new Decimal(DEFAULT_COMMISSIONS[mp]),
      };
    }
    return result;
  }

  async getCommission(marketplace: Marketplace): Promise<Decimal> {
    const config = await this.prisma.marketplaceConfig.findUnique({
      where: { marketplace },
    });
    return (
      config?.commissionRate ?? new Decimal(DEFAULT_COMMISSIONS[marketplace])
    );
  }

  async update(marketplace: Marketplace, commissionRate: number) {
    return this.prisma.marketplaceConfig.upsert({
      where: { marketplace },
      update: { commissionRate },
      create: { marketplace, commissionRate },
    });
  }
}
