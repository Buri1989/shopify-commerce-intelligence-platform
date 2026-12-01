import { Inject, Injectable } from '@nestjs/common';
import { KmsDataKeyClient } from './kms-data-key-client.js';
import { StoreTokenCipher } from './store-token-cipher.js';

export interface StoreTokens {
  readonly accessToken: string;
  readonly refreshToken: string;
}
export interface EncryptedStoreTokens {
  readonly encryptedDataKey: string;
  readonly encryptedAccessToken: string;
  readonly encryptedRefreshToken: string;
}

@Injectable()
export class TokenEncryptionService {
  constructor(
    @Inject(KmsDataKeyClient)
    private readonly kms: Pick<
      KmsDataKeyClient,
      'generateDataKey' | 'decryptDataKey'
    >,
  ) {}

  async encryptStoreTokens(
    storeId: number,
    tokens: StoreTokens,
  ): Promise<EncryptedStoreTokens> {
    const { plainDataKey, encryptedDataKey } =
      await this.kms.generateDataKey(storeId);
    try {
      const cipher = new StoreTokenCipher(plainDataKey, storeId);
      return {
        encryptedDataKey,
        encryptedAccessToken: cipher.encrypt(tokens.accessToken),
        encryptedRefreshToken: cipher.encrypt(tokens.refreshToken),
      };
    } finally {
      plainDataKey.fill(0);
    }
  }

  async decryptStoreTokens(
    storeId: number,
    encrypted: EncryptedStoreTokens,
  ): Promise<StoreTokens> {
    let plainDataKey: Uint8Array | undefined;
    try {
      plainDataKey = await this.kms.decryptDataKey(
        storeId,
        encrypted.encryptedDataKey,
      );
      const cipher = new StoreTokenCipher(plainDataKey, storeId);
      return {
        accessToken: cipher.decrypt(encrypted.encryptedAccessToken),
        refreshToken: cipher.decrypt(encrypted.encryptedRefreshToken),
      };
    } catch (error) {
      throw new Error(
        `The keys of store ${storeId} could not be decrypted. Check the cause: KMS failed, or a stored value was changed or copied from another store.`,
        { cause: error },
      );
    } finally {
      plainDataKey?.fill(0);
    }
  }
}
