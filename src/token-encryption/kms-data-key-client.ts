import {
  DecryptCommand,
  GenerateDataKeyCommand,
  type KMSClient,
} from '@aws-sdk/client-kms';
import type { Env } from '../config/env.schema.js';

export type DataKey = { plainDataKey: Buffer; encryptedDataKey: string };

export class KmsDataKeyClient {
  constructor(
    private readonly kms: Pick<KMSClient, 'send'>,
    private readonly settings: Pick<Env, 'TOKEN_ENCRYPTION_KEY_ARN'>,
  ) {}

  async generateDataKey(storeId: number): Promise<DataKey> {
    const answer = await this.kms.send(
      new GenerateDataKeyCommand({
        KeyId: this.settings.TOKEN_ENCRYPTION_KEY_ARN,
        KeySpec: 'AES_256',
        EncryptionContext: { storeId: String(storeId) },
      }),
    );
    return {
      plainDataKey: requireAnswerBytes(
        answer.Plaintext,
        `GenerateDataKey for store ${storeId} without Plaintext`,
      ),
      encryptedDataKey: requireAnswerBytes(
        answer.CiphertextBlob,
        `GenerateDataKey for store ${storeId} without CiphertextBlob`,
      ).toString('base64'),
    };
  }

  async decryptDataKey(
    storeId: number,
    encryptedDataKey: string,
  ): Promise<Buffer> {
    const answer = await this.kms.send(
      new DecryptCommand({
        CiphertextBlob: Buffer.from(encryptedDataKey, 'base64'),
        KeyId: this.settings.TOKEN_ENCRYPTION_KEY_ARN,
        EncryptionContext: { storeId: String(storeId) },
      }),
    );
    return requireAnswerBytes(
      answer.Plaintext,
      `Decrypt for store ${storeId} without Plaintext`,
    );
  }
}

function requireAnswerBytes(
  bytes: Uint8Array | undefined,
  missing: string,
): Buffer {
  if (bytes === undefined) {
    throw new Error(`KMS answered ${missing}. Check the request sent to KMS.`);
  }
  return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}
