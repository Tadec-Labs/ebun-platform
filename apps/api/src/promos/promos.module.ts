import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { AuthModule } from '../auth/auth.module';
import { FulfillmentModule } from '../fulfillment/fulfillment.module';
import { GiftsModule } from '../gifts/gifts.module';
import { ClaimController } from './claim.controller';
import { OpsPromosController } from './ops-promos.controller';
import { PromosRepository } from './promos.repository';
import { PromosService } from './promos.service';

/** Sponsored giveaways claimed by phone number (the Demo Day stand). */
@Module({
  imports: [AuditModule, AuthModule, FulfillmentModule, GiftsModule],
  controllers: [ClaimController, OpsPromosController],
  providers: [PromosRepository, PromosService],
})
export class PromosModule {}
