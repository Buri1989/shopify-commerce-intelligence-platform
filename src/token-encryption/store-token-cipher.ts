import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const CIPHER = 'aes-256-gcm';
const IV_BYTES = 12;
const AUTH_TAG_BYTES = 16;
const ENCRYPTED_TEXT_START = IV_BYTES + AUTH_TAG_BYTES;

export class StoreTokenCipher {
  private readonly label: Buffer;

  constructor(
    private readonly plainDataKey: Uint8Array,
    storeId: number,
  ) {
    this.label = Buffer.from(String(storeId));
  }

  encrypt(token: string): string {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv(CIPHER, this.plainDataKey, iv).setAAD(
      this.label,
    );
    const encryptedText = Buffer.concat([cipher.update(token), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), encryptedText]).toString(
      'base64',
    );
  }

  decrypt(encryptedToken: string): string {
    const packed = Buffer.from(encryptedToken, 'base64');
    const decipher = createDecipheriv(
      CIPHER,
      this.plainDataKey,
      packed.subarray(0, IV_BYTES),
      { authTagLength: AUTH_TAG_BYTES },
    )
      .setAAD(this.label)
      .setAuthTag(packed.subarray(IV_BYTES, ENCRYPTED_TEXT_START));
    return Buffer.concat([
      decipher.update(packed.subarray(ENCRYPTED_TEXT_START)),
      decipher.final(),
    ]).toString();
  }
}
