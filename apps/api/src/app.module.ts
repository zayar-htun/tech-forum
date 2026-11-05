import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AdServingModule } from './ad-serving/ad-serving.module';
import { AdvertisersModule } from './advertisers/advertisers.module';
import { BillingModule } from './billing/billing.module';
import { CampaignsModule } from './campaigns/campaigns.module';
import { AuthModule } from './auth/auth.module';
import { CategoriesModule } from './categories/categories.module';
import { DatabaseModule } from './database/database.module';
import { MailModule } from './mail/mail.module';
import { NotificationsModule } from './notifications/notifications.module';
import { QuestionsModule } from './questions/questions.module';
import { StorageModule } from './storage/storage.module';
import { UsersModule } from './users/users.module';
import { TagsModule } from './tags/tags.module';

@Module({
  imports: [
    // Default rate limit for every route: 120 requests per minute per IP.
    // Stricter limits are set on the login/OTP routes with @Throttle.
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
    DatabaseModule,
    MailModule,
    StorageModule,
    NotificationsModule,
    AuthModule,
    UsersModule,
    AdvertisersModule,
    BillingModule,
    CampaignsModule,
    AdServingModule,
    CategoriesModule,
    TagsModule,
    QuestionsModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
