import { Injectable, Logger } from '@nestjs/common';
import * as crypto from 'crypto';

@Injectable()
export class BackendEncryptionService {
  private readonly logger = new Logger(BackendEncryptionService.name);

  private get encryptionKey(): Buffer {
    const rawKey =
      process.env.E2E_PAYLOAD_ENCRYPTION_KEY ||
      'EAZYPAY_256BIT_SECRET_ENCRYPTION_KEY_2026';
    return crypto.createHash('sha256').update(rawKey).digest();
  }

  /**
   * Decrypts an E2E AES-256 encrypted payload sent from mobile devices over HTTPS.
   */
  decryptPayload(encryptedData: string): string {
    if (!encryptedData || !encryptedData.startsWith('ENC_AES256_')) {
      return encryptedData;
    }

    try {
      const hexData = encryptedData.replace('ENC_AES256_', '');
      const iv = Buffer.from(hexData.substring(0, 32), 'hex');
      const ciphertext = hexData.substring(32);

      const decipher = crypto.createDecipheriv('aes-256-cbc', this.encryptionKey, iv);
      let decrypted = decipher.update(ciphertext, 'hex', 'utf8');
      decrypted += decipher.final('utf8');
      return decrypted;
    } catch (e) {
      this.logger.error(`[E2E DECRYPTION ERROR] Failed to decrypt payload: ${e.message}`);
      return encryptedData;
    }
  }

  /**
   * Encrypts a payload string using AES-256-CBC.
   */
  encryptPayload(plainText: string): string {
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv('aes-256-cbc', this.encryptionKey, iv);
    let encrypted = cipher.update(plainText, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    return `ENC_AES256_${iv.toString('hex')}${encrypted}`;
  }
}
