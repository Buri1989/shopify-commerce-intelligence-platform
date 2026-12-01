import { DecryptCommand, GenerateDataKeyCommand } from '@aws-sdk/client-kms';
import {
  createDecryptAnswer,
  createGenerateDataKeyAnswer,
  ENCRYPTED_DATA_KEY,
  KMS_KEY_ARN,
} from '../../test/kms-data-keys.js';
import { KmsDataKeyClient } from './kms-data-key-client.js';

const STORE_ID = 7;
const ENCRYPTION_CONTEXT = { storeId: '7' };
const ENCRYPTED_DATA_KEY_BASE64 =
  Buffer.from(ENCRYPTED_DATA_KEY).toString('base64');

describe('KmsDataKeyClient', () => {
  const send = vi.fn();
  const client = new KmsDataKeyClient(
    { send },
    { TOKEN_ENCRYPTION_KEY_ARN: KMS_KEY_ARN },
  );

  afterEach(() => {
    send.mockReset();
  });

  describe('generateDataKey', () => {
    it("asks KMS for an AES-256 data key under the setting's key, labelled with the store id", async () => {
      send.mockResolvedValue(createGenerateDataKeyAnswer());

      await client.generateDataKey(STORE_ID);

      expect(send).toHaveBeenCalledExactlyOnceWith(
        expect.any(GenerateDataKeyCommand),
      );
      expect(send.mock.lastCall?.[0]).toHaveProperty('input', {
        KeyId: KMS_KEY_ARN,
        KeySpec: 'AES_256',
        EncryptionContext: ENCRYPTION_CONTEXT,
      });
    });

    it('returns the plain key as bytes and the encrypted key as base64', async () => {
      const answer = createGenerateDataKeyAnswer();
      send.mockResolvedValue(answer);

      expect(await client.generateDataKey(STORE_ID)).toStrictEqual({
        plainDataKey: Buffer.from(answer.Plaintext),
        encryptedDataKey: ENCRYPTED_DATA_KEY_BASE64,
      });
    });

    it('returns the plain key over the bytes KMS answered, so zeroing it leaves no copy', async () => {
      const answer = createGenerateDataKeyAnswer();
      send.mockResolvedValue(answer);

      const { plainDataKey } = await client.generateDataKey(STORE_ID);
      plainDataKey.fill(0);

      expect(answer.Plaintext).toStrictEqual(
        new Uint8Array(answer.Plaintext.length),
      );
    });

    it.each(['Plaintext', 'CiphertextBlob'])(
      'throws an error naming the store when KMS answers without %s',
      async (field) => {
        send.mockResolvedValue({
          ...createGenerateDataKeyAnswer(),
          [field]: undefined,
        });

        await expect(client.generateDataKey(STORE_ID)).rejects.toThrow(
          `KMS answered GenerateDataKey for store 7 without ${field}. Check the request sent to KMS.`,
        );
      },
    );
  });

  describe('decryptDataKey', () => {
    it("asks KMS to decrypt the encrypted key under the setting's key, labelled with the store id", async () => {
      send.mockResolvedValue(createDecryptAnswer());

      await client.decryptDataKey(STORE_ID, ENCRYPTED_DATA_KEY_BASE64);

      expect(send).toHaveBeenCalledExactlyOnceWith(expect.any(DecryptCommand));
      expect(send.mock.lastCall?.[0]).toHaveProperty('input', {
        CiphertextBlob: Buffer.from(ENCRYPTED_DATA_KEY),
        KeyId: KMS_KEY_ARN,
        EncryptionContext: ENCRYPTION_CONTEXT,
      });
    });

    it('returns the plain key as bytes', async () => {
      const answer = createDecryptAnswer();
      send.mockResolvedValue(answer);

      expect(
        await client.decryptDataKey(STORE_ID, ENCRYPTED_DATA_KEY_BASE64),
      ).toStrictEqual(Buffer.from(answer.Plaintext));
    });

    it('returns the plain key over the bytes KMS answered, so zeroing it leaves no copy', async () => {
      const answer = createDecryptAnswer();
      send.mockResolvedValue(answer);

      const plainDataKey = await client.decryptDataKey(
        STORE_ID,
        ENCRYPTED_DATA_KEY_BASE64,
      );
      plainDataKey.fill(0);

      expect(answer.Plaintext).toStrictEqual(
        new Uint8Array(answer.Plaintext.length),
      );
    });

    it('throws an error naming the store when KMS answers without Plaintext', async () => {
      send.mockResolvedValue({});

      await expect(
        client.decryptDataKey(STORE_ID, ENCRYPTED_DATA_KEY_BASE64),
      ).rejects.toThrow(
        'KMS answered Decrypt for store 7 without Plaintext. Check the request sent to KMS.',
      );
    });
  });
});
