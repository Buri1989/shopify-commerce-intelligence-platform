import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { AccessTokensModule } from './access-tokens/access-tokens.module.js';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter.js';
import { LoggingModule } from './common/logging/logging.module.js';
import { AppConfigModule } from './config/config.module.js';
import { HealthModule } from './health/health.module.js';
import { InstallationModule } from './installation/installation.module.js';
import { OrdersModule } from './orders/orders.module.js';
import { ProductsModule } from './products/products.module.js';
import { RetrievalModule } from './retrieval/retrieval.module.js';
import { StoresModule } from './stores/stores.module.js';
import { TokenEncryptionModule } from './token-encryption/token-encryption.module.js';

@Module({
  imports: [
    AppConfigModule,
    LoggingModule,
    HealthModule,
    StoresModule,
    ProductsModule,
    OrdersModule,
    AccessTokensModule,
    RetrievalModule,
    InstallationModule,
    TokenEncryptionModule,
  ],
  controllers: [],
  providers: [{ provide: APP_FILTER, useClass: AllExceptionsFilter }],
})
export class AppModule {}
