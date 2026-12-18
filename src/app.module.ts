import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';
import { BullModule } from '@nestjs/bullmq';
import { ScheduleModule } from '@nestjs/schedule';
import { GET_ENV_VARIABLE } from './common/utils';
import { AuthModule } from './modules/auth/auth.module';
import { UserModule } from './modules/user/user.module';
import { PointOfSaleModule } from './modules/point-of-sale/point-of-sale.module';
import { HealthModule } from './modules/health/health.module';
import { DB_CONFIG } from './infrastructure/database/config/database.config';
import { StoreModule } from './modules/store/store.module';
import { InventoryModule } from './modules/inventory/inventory.module';
import { RedisProviderModule } from './infrastructure/redis-provider/redis-provider.module';
import { S3ProviderModule } from './infrastructure/s3-provider/s3-provider.module';
import { WinstonModule } from 'nest-winston';
import { WinstonConfig } from './common/config/winston.config';
import { HttpExceptionFilter } from './common/utils/http-exception.filter';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { FileStorageModule } from './modules/file-storage/file-storage.module';
import { StoreSettingModule } from './modules/store-setting/store-setting.module';

@Module({
  imports: [
    SequelizeModule.forRoot({
      ...DB_CONFIG
    }),
    BullModule.forRoot({
      connection: {
        url: GET_ENV_VARIABLE('REDIS_HOST'),
      },
    }),
    WinstonModule.forRoot({
      ...WinstonConfig
    }),
    ScheduleModule.forRoot(),
    ThrottlerModule.forRoot([
      {
        ttl: 60_000,
        limit: 120,
      },
    ]),
    UserModule,
    AuthModule,
    PointOfSaleModule,
    HealthModule,
    InventoryModule,
    StoreModule,
    RedisProviderModule,
    DashboardModule,
    S3ProviderModule,
    FileStorageModule,
    StoreSettingModule,
  ],
  providers: [
    {
      provide: APP_FILTER,
      useClass: HttpExceptionFilter
    },
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ]
})
export class AppModule { }
