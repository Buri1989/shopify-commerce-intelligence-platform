import type { Env } from '../config/env.schema.js';
import { StoreTokenCipher } from './store-token-cipher.js';

export interface StoreTokens {
  readonly accessToken: string;
  readonly refreshToken: string;
}
export interface EncryptedStoreTokens {
  readonly encryptedAccessToken: string;
  readonly encryptedRefreshToken: string;
}

export class TokenEncryptionService {
  private readonly key: Buffer;

  constructor(settings: Pick<Env, 'TOKEN_ENCRYPTION_KEY'>) {
    this.key = Buffer.from(settings.TOKEN_ENCRYPTION_KEY, 'base64');
  }

  encryptStoreTokens(
    storeId: number,
    tokens: StoreTokens,
  ): EncryptedStoreTokens {
    const cipher = new StoreTokenCipher(this.key, storeId);
    return {
      encryptedAccessToken: cipher.encrypt(tokens.accessToken),
      encryptedRefreshToken: cipher.encrypt(tokens.refreshToken),
    };
  }

  decryptStoreTokens(
    storeId: number,
    encrypted: EncryptedStoreTokens,
  ): StoreTokens {
    const cipher = new StoreTokenCipher(this.key, storeId);
    try {
      return {
        accessToken: cipher.decrypt(encrypted.encryptedAccessToken),
        refreshToken: cipher.decrypt(encrypted.encryptedRefreshToken),
      };
    } catch (error) {
      throw new Error(
        `The keys of store ${storeId} could not be decrypted. Check the cause: a stored value was changed or copied from another store, or TOKEN_ENCRYPTION_KEY changed.`,
        { cause: error },
      );
    }
  }
}
