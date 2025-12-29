import { Module } from '@nestjs/common';
import { MarketplaceConfigService } from './marketplace-config.service';
import { MarketplaceConfigController } from './marketplace-config.controller';

@Module({
  controllers: [MarketplaceConfigController],
  providers: [MarketplaceConfigService],
  exports: [MarketplaceConfigService],
})
export class ConfigModule {}
