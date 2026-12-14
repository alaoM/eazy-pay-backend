import { BackendEncryptionService } from './encryption.service';

describe('BackendEncryptionService (E2E AES-256 Module)', () => {
  let service: BackendEncryptionService;

  beforeEach(() => {
    service = new BackendEncryptionService();
  });

  it('should encrypt a plaintext payload into AES-256 ciphertext starting with ENC_AES256_', () => {
    const plainText = 'customerId=EP-0047&amount=1500.00&vendor=MamaTeeKitchen';
    const encrypted = service.encryptPayload(plainText);

    expect(encrypted).toBeDefined();
    expect(encrypted.startsWith('ENC_AES256_')).toBe(true);
    expect(encrypted).not.toContain('EP-0047');
    expect(encrypted).not.toContain('1500.00');
  });

  it('should successfully decrypt an encrypted payload back into its exact original plaintext', () => {
    const originalText = 'txRef=TXN-FOOD-171800-4819&amount=650.00&pinHash=abcd';
    const encrypted = service.encryptPayload(originalText);

    const decrypted = service.decryptPayload(encrypted);
    expect(decrypted).toEqual(originalText);
  });

  it('should return unencrypted text unchanged if input is not encrypted', () => {
    const plainText = 'UNENCRYPTED_LEGACY_PAYLOAD';
    const result = service.decryptPayload(plainText);
    expect(result).toEqual(plainText);
  });

  it('should handle tampered ciphertext gracefully without crashing', () => {
    const tampered = 'ENC_AES256_00112233445566778899aabbccddeeffBAD_CIPHER_TEXT';
    const result = service.decryptPayload(tampered);
    expect(result).toEqual(tampered);
  });
});
