import { randomBytes } from 'node:crypto';

const TOKEN_ENCRYPTION_KEY_BYTES = 32;

export function createTokenEncryptionKey(): string {
  return randomBytes(TOKEN_ENCRYPTION_KEY_BYTES).toString('base64');
}
