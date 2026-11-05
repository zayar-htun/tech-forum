import { Module } from '@nestjs/common';
import { BillingModule } from '../billing/billing.module';
import { AdServingController } from './ad-serving.controller';
import { AdServingService } from './ad-serving.service';

@Module({
  imports: [BillingModule],
  controllers: [AdServingController],
  providers: [AdServingService],
})
export class AdServingModule {}
