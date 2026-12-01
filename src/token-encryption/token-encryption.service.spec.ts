import { createPlainDataKey } from '../../test/kms-data-keys.js';
import type { KmsDataKeyClient } from './kms-data-key-client.js';
import {
  type EncryptedStoreTokens,
  TokenEncryptionService,
} from './token-encryption.service.js';

const STORE_ID = 7;
const OTHER_STORE_ID = 8;
const ENCRYPTED_DATA_KEY = 'encrypted-data-key';
const PLAIN_DATA_KEY = createPlainDataKey();
const ZEROED_DATA_KEY = new Uint8Array(PLAIN_DATA_KEY.length);
const STORE_TOKENS = {
  accessToken: 'access-token',
  refreshToken: 'refresh-token',
};
const REFUSED_MESSAGE =
  'The keys of store 7 could not be decrypted. Check the cause: KMS failed, or a stored value was changed or copied from another store.';

describe('TokenEncryptionService', () => {
  const kms = {
    generateDataKey: vi.fn<KmsDataKeyClient['generateDataKey']>(),
    decryptDataKey: vi.fn<KmsDataKeyClient['decryptDataKey']>(),
  };
  const service = new TokenEncryptionService(kms);

  beforeEach(() => {
    kms.generateDataKey.mockImplementation(() =>
      Promise.resolve({
        plainDataKey: new Uint8Array(PLAIN_DATA_KEY),
        encryptedDataKey: ENCRYPTED_DATA_KEY,
      }),
    );
  });

  afterEach(() => {
    kms.generateDataKey.mockReset();
    kms.decryptDataKey.mockReset();
  });

  describe('encryptStoreTokens', () => {
    it('asks KMS for a fresh data key for the store on every call', async () => {
      await service.encryptStoreTokens(STORE_ID, STORE_TOKENS);
      await service.encryptStoreTokens(STORE_ID, STORE_TOKENS);

      expect(kms.generateDataKey.mock.calls).toStrictEqual([
        [STORE_ID],
        [STORE_ID],
      ]);
    });

    it('zeroes the plain data key', async () => {
      const plainDataKey = new Uint8Array(PLAIN_DATA_KEY);
      kms.generateDataKey.mockResolvedValueOnce({
        plainDataKey,
        encryptedDataKey: ENCRYPTED_DATA_KEY,
      });

      await service.encryptStoreTokens(STORE_ID, STORE_TOKENS);

      expect(plainDataKey).toStrictEqual(ZEROED_DATA_KEY);
    });
  });

  describe('decryptStoreTokens', () => {
    let decryptedDataKey: Uint8Array;
    let encrypted: EncryptedStoreTokens;

    beforeEach(async () => {
      decryptedDataKey = new Uint8Array(PLAIN_DATA_KEY);
      kms.decryptDataKey.mockResolvedValue(decryptedDataKey);
      encrypted = await service.encryptStoreTokens(STORE_ID, STORE_TOKENS);
    });

    it('returns the tokens encrypted for the store, with its data key decrypted by KMS', async () => {
      expect(
        await service.decryptStoreTokens(STORE_ID, encrypted),
      ).toStrictEqual(STORE_TOKENS);
      expect(kms.decryptDataKey).toHaveBeenCalledExactlyOnceWith(
        STORE_ID,
        ENCRYPTED_DATA_KEY,
      );
    });

    it("refuses tokens copied from another store's row, with the store named", async () => {
      const copied = await service.encryptStoreTokens(
        OTHER_STORE_ID,
        STORE_TOKENS,
      );

      await expect(
        service.decryptStoreTokens(STORE_ID, copied),
      ).rejects.toThrow(REFUSED_MESSAGE);
    });

    it('refuses a changed data key, with the store named', async () => {
      kms.decryptDataKey.mockResolvedValueOnce(createPlainDataKey());

      await expect(
        service.decryptStoreTokens(STORE_ID, encrypted),
      ).rejects.toThrow(REFUSED_MESSAGE);
    });

    it('refuses a KMS failure, with the store named and the KMS error as its cause', async () => {
      const kmsError = new Error('KMS refused the request');
      kms.decryptDataKey.mockRejectedValueOnce(kmsError);

      await expect(
        service.decryptStoreTokens(STORE_ID, encrypted),
      ).rejects.toMatchObject({ message: REFUSED_MESSAGE, cause: kmsError });
    });

    it('zeroes the plain data key', async () => {
      await service.decryptStoreTokens(STORE_ID, encrypted);

      expect(decryptedDataKey).toStrictEqual(ZEROED_DATA_KEY);
    });

    it('zeroes the plain data key after a refused decryption', async () => {
      const copied = await service.encryptStoreTokens(
        OTHER_STORE_ID,
        STORE_TOKENS,
      );

      await expect(
        service.decryptStoreTokens(STORE_ID, copied),
      ).rejects.toThrow(REFUSED_MESSAGE);
      expect(decryptedDataKey).toStrictEqual(ZEROED_DATA_KEY);
    });
  });
});
