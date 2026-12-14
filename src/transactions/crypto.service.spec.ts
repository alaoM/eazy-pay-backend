import { TagCryptoService } from './crypto.service';

describe('TagCryptoService (NTAG213 Embedded Cryptography)', () => {
  let service: TagCryptoService;

  beforeEach(() => {
    service = new TagCryptoService();
  });

  it('should derive deterministic 64-char hex secret seed from 7-byte tag UID', () => {
    const uid = '04A1B2C3D4E5F6';
    const seed1 = service.deriveCardSecret(uid);
    const seed2 = service.deriveCardSecret(uid);

    expect(seed1).toBeDefined();
    expect(seed1.length).toEqual(64);
    expect(seed1).toEqual(seed2); // Deterministic
  });

  it('should generate a 48-byte (96 hex char) authenticated token for NTAG213 user pages', () => {
    const uid = '04A1B2C3D4E5F6';
    const seed = service.deriveCardSecret(uid);
    const { issuedAt, tokenHex } = service.generateCardToken(uid, seed);

    expect(issuedAt).toBeGreaterThan(0);
    expect(tokenHex.length).toEqual(96); // 48 bytes * 2 hex chars = 96
  });

  it('should successfully verify authentic token generated for the tag', () => {
    const uid = '04A1B2C3D4E5F6';
    const seed = service.deriveCardSecret(uid);
    const { tokenHex } = service.generateCardToken(uid, seed);

    const isValid = service.verifyCardToken(uid, tokenHex, seed);
    expect(isValid).toBe(true);
  });

  it('should reject token if UID is cloned onto a different physical tag', () => {
    const originalUid = '04A1B2C3D4E5F6';
    const clonedUid = '04998877665544';
    const seed = service.deriveCardSecret(originalUid);
    const { tokenHex } = service.generateCardToken(originalUid, seed);

    // Cloned card presents token under a different physical UID
    const isValid = service.verifyCardToken(clonedUid, tokenHex, seed);
    expect(isValid).toBe(false);
  });

  it('should reject tampered token payload', () => {
    const uid = '04A1B2C3D4E5F6';
    const seed = service.deriveCardSecret(uid);
    const { tokenHex } = service.generateCardToken(uid, seed);

    // Tamper one byte
    const tampered =
      tokenHex.substring(0, 10) + 'FF' + tokenHex.substring(12);

    const isValid = service.verifyCardToken(uid, tampered, seed);
    expect(isValid).toBe(false);
  });

  it('should generate 32-bit PWD (8 hex) and 16-bit PACK (4 hex) for NTAG213 hardware lock', () => {
    const uid = '04A1B2C3D4E5F6';
    const seed = service.deriveCardSecret(uid);
    const { pwdHex, packHex } = service.generateNtagPassword(uid, seed);

    expect(pwdHex.length).toEqual(8); // 4 bytes = 32 bits = 8 hex chars
    expect(packHex.length).toEqual(4); // 2 bytes = 16 bits = 4 hex chars
  });
});
