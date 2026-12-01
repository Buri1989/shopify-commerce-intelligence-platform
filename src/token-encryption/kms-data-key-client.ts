import {
  DecryptCommand,
  GenerateDataKeyCommand,
  type KMSClient,
} from '@aws-sdk/client-kms';
import type { Env } from '../config/env.schema.js';

export type DataKey = { plainDataKey: Uint8Array; encryptedDataKey: string };

export class KmsDataKeyClient {
  constructor(
    private readonly kms: Pick<KMSClient, 'send'>,
    private readonly settings: Pick<Env, 'TOKEN_ENCRYPTION_KEY_ARN'>,
  ) {}

  async generateDataKey(storeId: number): Promise<DataKey> {
    const request = `GenerateDataKey for store ${storeId}`;
    const answer = await this.kms.send(
      new GenerateDataKeyCommand({
        KeyId: this.settings.TOKEN_ENCRYPTION_KEY_ARN,
        KeySpec: 'AES_256',
        EncryptionContext: { storeId: String(storeId) },
      }),
    );
    return {
      plainDataKey: requireAnswerField(answer.Plaintext, 'Plaintext', request),
      encryptedDataKey: Buffer.from(
        requireAnswerField(answer.CiphertextBlob, 'CiphertextBlob', request),
      ).toString('base64'),
    };
  }

  async decryptDataKey(
    storeId: number,
    encryptedDataKey: string,
  ): Promise<Uint8Array> {
    const answer = await this.kms.send(
      new DecryptCommand({
        CiphertextBlob: Buffer.from(encryptedDataKey, 'base64'),
        KeyId: this.settings.TOKEN_ENCRYPTION_KEY_ARN,
        EncryptionContext: { storeId: String(storeId) },
      }),
    );
    return requireAnswerField(
      answer.Plaintext,
      'Plaintext',
      `Decrypt for store ${storeId}`,
    );
  }
}

function requireAnswerField(
  value: Uint8Array | undefined,
  field: string,
  request: string,
): Uint8Array {
  if (value === undefined) {
    throw new Error(
      `KMS answered ${request} without ${field}. Check the request sent to KMS.`,
    );
  }
  return value;
}
