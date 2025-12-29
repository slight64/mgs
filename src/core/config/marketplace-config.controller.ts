import { Controller, Get, Patch, Param, Body } from '@nestjs/common';
import { MarketplaceConfigService } from './marketplace-config.service';
import { Marketplace } from '../../../generated/prisma/client';

class UpdateCommissionDto {
  commissionRate!: number;
}

@Controller('config/marketplace')
export class MarketplaceConfigController {
  constructor(private readonly configService: MarketplaceConfigService) {}

  @Get()
  getAll() {
    return this.configService.getAll();
  }

  @Patch(':marketplace')
  update(
    @Param('marketplace') marketplace: Marketplace,
    @Body() dto: UpdateCommissionDto,
  ) {
    return this.configService.update(marketplace, dto.commissionRate);
  }
}
