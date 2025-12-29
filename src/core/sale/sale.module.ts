import { Module } from '@nestjs/common';
import { SaleService } from './sale.service';
import { SaleController } from './sale.controller';
import { BatchModule } from '../batch/batch.module';
import { ConfigModule } from '../config/config.module';

@Module({
  imports: [BatchModule, ConfigModule],
  controllers: [SaleController],
  providers: [SaleService],
  exports: [SaleService],
})
export class SaleModule {}
