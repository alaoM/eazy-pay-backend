"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.TagCryptoService = void 0;
const common_1 = require("@nestjs/common");
const crypto = require("crypto");
let TagCryptoService = class TagCryptoService {
    get masterKey() {
        return (process.env.HMAC_MASTER_KEY ||
            'eazypay_prod_master_hmac_secret_2026_x89f_ntag213');
    }
    deriveCardSecret(uid) {
        const cleanUid = uid.replace(/[^a-fA-F0-9]/g, '').toUpperCase();
        return crypto
            .createHmac('sha256', this.masterKey)
            .update(`DERIVE_CARD_${cleanUid}`)
            .digest('hex');
    }
    generateCardToken(uid, cardSecret) {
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
    verifyCardToken(uid, tokenHex, cardSecret) {
        try {
            const cleanUid = uid.replace(/[^a-fA-F0-9]/g, '').toUpperCase();
            const buffer = Buffer.from(tokenHex, 'hex');
            if (buffer.length !== 48)
                return false;
            const bufferA = buffer.subarray(0, 16);
            const signature = buffer.subarray(16, 48);
            const expectedHmac = crypto
                .createHmac('sha256', Buffer.from(cardSecret, 'hex'))
                .update(Buffer.concat([Buffer.from(cleanUid, 'hex'), bufferA]))
                .digest();
            return crypto.timingSafeEqual(signature, expectedHmac);
        }
        catch {
            return false;
        }
    }
    generateNtagPassword(uid, cardSecret) {
        const cleanUid = uid.replace(/[^a-fA-F0-9]/g, '').toUpperCase();
        const hash = crypto
            .createHmac('sha256', Buffer.from(cardSecret, 'hex'))
            .update(`PWD_${cleanUid}`)
            .digest();
        const pwdHex = hash.subarray(0, 4).toString('hex');
        const packHex = hash.subarray(4, 6).toString('hex');
        return { pwdHex, packHex };
    }
};
exports.TagCryptoService = TagCryptoService;
exports.TagCryptoService = TagCryptoService = __decorate([
    (0, common_1.Injectable)()
], TagCryptoService);
//# sourceMappingURL=crypto.service.js.map