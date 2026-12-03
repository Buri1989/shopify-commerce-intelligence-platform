import { createTokenEncryptionKey } from '../../test/token-encryption-keys.js';
import { StoreTokenCipher } from './store-token-cipher.js';

const STORE_ID = 7;
const OTHER_STORE_ID = 8;
const TOKEN = 'access-token';
const REFUSED_MESSAGE = 'Unsupported state or unable to authenticate data';

describe('StoreTokenCipher', () => {
  const key = Buffer.from(createTokenEncryptionKey(), 'base64');
  const cipher = new StoreTokenCipher(key, STORE_ID);

  it('decrypts what it encrypted', () => {
    expect(cipher.decrypt(cipher.encrypt(TOKEN))).toBe(TOKEN);
  });

  it('encrypts with fresh starting values, so the same token never encrypts the same way twice', () => {
    expect(cipher.encrypt(TOKEN)).not.toBe(cipher.encrypt(TOKEN));
  });

  it('refuses a changed value', () => {
    const changed = Buffer.from(cipher.encrypt(TOKEN), 'base64');
    changed[changed.length - 1] ^= 1;

    expect(() => cipher.decrypt(changed.toString('base64'))).toThrow(
      REFUSED_MESSAGE,
    );
  });

  it("refuses a value encrypted under another store's label", () => {
    const otherStoreCipher = new StoreTokenCipher(key, OTHER_STORE_ID);

    expect(() => cipher.decrypt(otherStoreCipher.encrypt(TOKEN))).toThrow(
      REFUSED_MESSAGE,
    );
  });
});
