import { Body, Controller, Post } from '@nestjs/common';
import { InventoryService } from './inventory.service';
import { Marketplace, EventType } from '../../../generated/prisma/client';

class ApplyEventDto {
  eventId!: string;
  marketplace!: Marketplace; // 'WB' | 'OZON' | 'YM'
  type!: EventType; // 'SALE' | 'CANCEL' | 'RETURN'
  sku!: string;
  qty!: number;
}

@Controller('inventory')
export class InventoryController {
  constructor(private readonly inventory: InventoryService) {}

  @Post('event')
  async apply(@Body() dto: ApplyEventDto) {
    return this.inventory.applyEvent(dto);
  }
}
