import { Injectable } from '@nestjs/common';
import * as crypto from 'crypto';

@Injectable()
export class TagCryptoService {
  private get masterKey(): string {
    return (
      process.env.HMAC_MASTER_KEY ||
      'eazypay_prod_master_hmac_secret_2026_x89f_ntag213'
    );
  }

  /**
   * Generates a 32-byte deterministic card-specific key derived from the Master Key and Tag UID.
   */
  deriveCardSecret(uid: string): string {
    const cleanUid = uid.replace(/[^a-fA-F0-9]/g, '').toUpperCase();
    return crypto
      .createHmac('sha256', this.masterKey)
      .update(`DERIVE_CARD_${cleanUid}`)
      .digest('hex');
  }

  /**
   * Creates an authentication payload string to be written across NTAG213 user memory pages.
   * Total 48 bytes (exactly 12 pages * 4 bytes/page on Pages 0x04 through 0x0F):
   * - Block A (16 bytes): [IssuedAt (8B uint64 BE) | CardSeed (8B)]
   * - Block B (32 bytes): HMAC-SHA256(UID + Block A)
   */
  generateCardToken(
    uid: string,
    cardSecret: string,
  ): { issuedAt: number; tokenHex: string } {
    const cleanUid = uid.replace(/[^a-fA-F0-9]/g, '').toUpperCase();
    const issuedAt = Date.now();
    const bufferA = Buffer.alloc(16);
    bufferA.writeBigUInt64BE(BigInt(issuedAt), 0);
    Buffer.from(cardSecret.substring(0, 16), 'hex').copy(bufferA, 8, 0, 8);

    const hmac = crypto
      .createHmac('sha256', Buffer.from(cardSecret, 'hex'))
      .update(Buffer.concat([Buffer.from(cleanUid, 'hex'), bufferA]))
      .digest();

    const fullPayload = Buffer.concat([bufferA, hmac]);
    return {
      issuedAt,
      tokenHex: fullPayload.toString('hex'),
    };
  }

  /**
   * Verifies the authenticity of the card token presented by POS terminal.
   */
  verifyCardToken(
    uid: string,
    tokenHex: string,
    cardSecret: string,
  ): boolean {
    try {
      const cleanUid = uid.replace(/[^a-fA-F0-9]/g, '').toUpperCase();
      const buffer = Buffer.from(tokenHex, 'hex');
      if (buffer.length !== 48) return false;

      const bufferA = buffer.subarray(0, 16);
      const signature = buffer.subarray(16, 48);

      const expectedHmac = crypto
        .createHmac('sha256', Buffer.from(cardSecret, 'hex'))
        .update(Buffer.concat([Buffer.from(cleanUid, 'hex'), bufferA]))
        .digest();

      return crypto.timingSafeEqual(signature, expectedHmac);
    } catch {
      return false;
    }
  }

  /**
   * Calculates dynamic 32-bit PWD for NTAG213 lock from UID + CardSecret.
   */
  generateNtagPassword(
    uid: string,
    cardSecret: string,
  ): { pwdHex: string; packHex: string } {
    const cleanUid = uid.replace(/[^a-fA-F0-9]/g, '').toUpperCase();
    const hash = crypto
      .createHmac('sha256', Buffer.from(cardSecret, 'hex'))
      .update(`PWD_${cleanUid}`)
      .digest();

    const pwdHex = hash.subarray(0, 4).toString('hex');
    const packHex = hash.subarray(4, 6).toString('hex');
    return { pwdHex, packHex };
  }
}
