import { createTokenEncryptionKey } from '../../test/token-encryption-keys.js';
import { TokenEncryptionService } from './token-encryption.service.js';

const STORE_ID = 7;
const OTHER_STORE_ID = 8;
const STORE_TOKENS = {
  accessToken: 'access-token',
  refreshToken: 'refresh-token',
};
const REFUSED_MESSAGE =
  'The keys of store 7 could not be decrypted. Check the cause: a stored value was changed or copied from another store, or TOKEN_ENCRYPTION_KEY changed.';

describe('TokenEncryptionService', () => {
  const service = new TokenEncryptionService({
    TOKEN_ENCRYPTION_KEY: createTokenEncryptionKey(),
  });

  it('returns the tokens it encrypted for the store', () => {
    const encrypted = service.encryptStoreTokens(STORE_ID, STORE_TOKENS);

    expect(service.decryptStoreTokens(STORE_ID, encrypted)).toStrictEqual(
      STORE_TOKENS,
    );
  });

  it("refuses tokens copied from another store's row, with the store named", () => {
    const copied = service.encryptStoreTokens(OTHER_STORE_ID, STORE_TOKENS);

    expect(() => service.decryptStoreTokens(STORE_ID, copied)).toThrow(
      REFUSED_MESSAGE,
    );
  });

  it('refuses tokens encrypted under another key, with the cipher error as its cause', () => {
    const otherKeyService = new TokenEncryptionService({
      TOKEN_ENCRYPTION_KEY: createTokenEncryptionKey(),
    });
    const encrypted = otherKeyService.encryptStoreTokens(
      STORE_ID,
      STORE_TOKENS,
    );

    expect(() => service.decryptStoreTokens(STORE_ID, encrypted)).toThrow(
      expect.objectContaining({
        message: REFUSED_MESSAGE,
        cause: expect.any(Error),
      }),
    );
  });
});
