"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var BackendEncryptionService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.BackendEncryptionService = void 0;
const common_1 = require("@nestjs/common");
const crypto = require("crypto");
let BackendEncryptionService = BackendEncryptionService_1 = class BackendEncryptionService {
    constructor() {
        this.logger = new common_1.Logger(BackendEncryptionService_1.name);
    }
    get encryptionKey() {
        const rawKey = process.env.E2E_PAYLOAD_ENCRYPTION_KEY ||
            'EAZYPAY_256BIT_SECRET_ENCRYPTION_KEY_2026';
        return crypto.createHash('sha256').update(rawKey).digest();
    }
    decryptPayload(encryptedData) {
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
        }
        catch (e) {
            this.logger.error(`[E2E DECRYPTION ERROR] Failed to decrypt payload: ${e.message}`);
            return encryptedData;
        }
    }
    encryptPayload(plainText) {
        const iv = crypto.randomBytes(16);
        const cipher = crypto.createCipheriv('aes-256-cbc', this.encryptionKey, iv);
        let encrypted = cipher.update(plainText, 'utf8', 'hex');
        encrypted += cipher.final('hex');
        return `ENC_AES256_${iv.toString('hex')}${encrypted}`;
    }
};
exports.BackendEncryptionService = BackendEncryptionService;
exports.BackendEncryptionService = BackendEncryptionService = BackendEncryptionService_1 = __decorate([
    (0, common_1.Injectable)()
], BackendEncryptionService);
//# sourceMappingURL=encryption.service.js.map