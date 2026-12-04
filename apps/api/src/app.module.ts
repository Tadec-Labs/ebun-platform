import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { PromosModule } from './promos/promos.module';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { HealthController } from './health.controller';
import { OrdersModule } from './orders/orders.module';
import { SupabaseModule } from './supabase/supabase.module';
import { IdempotencyModule } from './idempotency/idempotency.module';
import { PaymentsModule } from './payments/payments.module';
import { RevealModule } from './reveal/reveal.module';
import { RedemptionsModule } from './redemptions/redemptions.module';
import { validateEnv } from './config/env.validation';
import { AuthModule } from './auth/auth.module';
import { VendorsModule } from './vendors/vendors.module';
import { DeliveriesModule } from './deliveries/deliveries.module';
import { OverviewModule } from './overview/overview.module';
import { JobsModule } from './jobs/jobs.module';
import { RefundsModule } from './refunds/refunds.module';
import { BusinessModule } from './business/business.module';
import { CorporateModule } from './corporate/corporate.module';
import { GroupGiftsModule } from './group-gifts/group-gifts.module';
import { EventsModule } from './events/events.module';
import { CitiesModule } from './cities/cities.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
    }),
    // Global default (OWASP ASVS baseline: rate limiting on public
    // endpoints). Reveal/redeem routes override this with their own
    // tighter @Throttle() given they're the app's most exposed surface
    // — see reveal.controller.ts / redemptions.controller.ts.
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 60 }]),
    SupabaseModule,
    OrdersModule,
    IdempotencyModule,
    PaymentsModule,
    RevealModule,
    RedemptionsModule,
    AuthModule,
    VendorsModule,
    DeliveriesModule,
    OverviewModule,
    JobsModule,
    RefundsModule,
    CorporateModule,
    BusinessModule,
    GroupGiftsModule,
    EventsModule,
    CitiesModule,
    PromosModule,
  ],
  controllers: [AppController, HealthController],
  providers: [AppService, { provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
