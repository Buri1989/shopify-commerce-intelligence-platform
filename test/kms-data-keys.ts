import { randomBytes } from 'node:crypto';
import type {
  DecryptResponse,
  GenerateDataKeyResponse,
} from '@aws-sdk/client-kms';

const DATA_KEY_BYTES = 32;

export const KMS_KEY_ARN =
  'arn:aws:kms:eu-north-1:111122223333:key/1234abcd-12ab-34cd-56ef-1234567890ab';

export const ENCRYPTED_DATA_KEY = new TextEncoder().encode(
  'encrypted-data-key',
);

export function createGenerateDataKeyAnswer(): Required<
  Pick<GenerateDataKeyResponse, 'Plaintext' | 'CiphertextBlob'>
> {
  return {
    Plaintext: createPlainDataKey(),
    CiphertextBlob: ENCRYPTED_DATA_KEY,
  };
}

export function createDecryptAnswer(): Required<
  Pick<DecryptResponse, 'Plaintext'>
> {
  return { Plaintext: createPlainDataKey() };
}

export function createPlainDataKey(): Uint8Array {
  return Uint8Array.from(randomBytes(DATA_KEY_BYTES));
}
