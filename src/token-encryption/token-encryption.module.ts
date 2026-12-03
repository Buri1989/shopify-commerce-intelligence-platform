import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.schema.js';
import { TokenEncryptionService } from './token-encryption.service.js';

@Module({
  providers: [
    {
      provide: TokenEncryptionService,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) =>
        new TokenEncryptionService({
          TOKEN_ENCRYPTION_KEY: config.get('TOKEN_ENCRYPTION_KEY'),
        }),
    },
  ],
  exports: [TokenEncryptionService],
})
export class TokenEncryptionModule {}
