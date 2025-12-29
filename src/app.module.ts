import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './prisma/prisma.module';
import { InventoryModule } from './core/inventory/inventory.module';
import { BatchModule } from './core/batch/batch.module';
import { SaleModule } from './core/sale/sale.module';
import { ProductModule } from './core/product/product.module';
import { ConfigModule } from './core/config/config.module';
import { JobsModule } from './jobs/jobs.module';

@Module({
  imports: [
    BullModule.forRoot({
      connection: {
        host: process.env.REDIS_HOST || 'localhost',
        port: parseInt(process.env.REDIS_PORT || '6379'),
      },
    }),
    PrismaModule,
    InventoryModule,
    BatchModule,
    SaleModule,
    ProductModule,
    ConfigModule,
    JobsModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
