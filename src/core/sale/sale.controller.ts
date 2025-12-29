import { Controller, Get, Param, Query, ParseIntPipe } from '@nestjs/common';
import { SaleService } from './sale.service';
import { Marketplace } from '../../../generated/prisma/client';

@Controller('sale')
export class SaleController {
  constructor(private readonly saleService: SaleService) {}

  @Get()
  findAll(
    @Query('sku') sku?: string,
    @Query('marketplace') marketplace?: Marketplace,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.saleService.findAll({
      sku,
      marketplace,
      from: from ? new Date(from) : undefined,
      to: to ? new Date(to) : undefined,
    });
  }

  @Get('stats')
  getStats(
    @Query('sku') sku?: string,
    @Query('marketplace') marketplace?: Marketplace,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.saleService.getStats({
      sku,
      marketplace,
      from: from ? new Date(from) : undefined,
      to: to ? new Date(to) : undefined,
    });
  }

  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.saleService.findOne(id);
  }
}
