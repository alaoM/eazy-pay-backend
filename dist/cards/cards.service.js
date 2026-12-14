"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.CardsService = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const typeorm_2 = require("typeorm");
const card_entity_1 = require("./entities/card.entity");
const wallet_entity_1 = require("../wallets/entities/wallet.entity");
const user_entity_1 = require("../users/entities/user.entity");
const crypto_service_1 = require("../transactions/crypto.service");
let CardsService = class CardsService {
    constructor(cardRepository, walletRepository, tagCryptoService) {
        this.cardRepository = cardRepository;
        this.walletRepository = walletRepository;
        this.tagCryptoService = tagCryptoService;
    }
    async bindCard(userId, rawUid, pinThreshold = 5000.0) {
        const uid = rawUid.replace(/[^a-fA-F0-9]/g, '').toUpperCase();
        if (uid.length !== 14) {
            throw new common_1.BadRequestException('NTAG213 UID must be exactly 7 hex bytes (14 hexadecimal characters).');
        }
        const existing = await this.cardRepository.findOne({ where: { uid } });
        if (existing && existing.status === 'ACTIVE') {
            throw new common_1.ConflictException('This NFC card is already bound to an active wallet.');
        }
        let wallet = await this.walletRepository.findOne({ where: { userId } });
        const userRecord = await this.walletRepository.manager.findOne(user_entity_1.User, {
            where: { id: userId },
        });
        const userBalance = Number(userRecord?.balance || 0);
        if (!wallet) {
            wallet = this.walletRepository.create({
                userId,
                balance: userBalance,
                currency: 'NGN',
            });
            wallet = await this.walletRepository.save(wallet);
        }
        else if (userBalance > Number(wallet.balance)) {
            wallet.balance = userBalance;
            wallet = await this.walletRepository.save(wallet);
        }
        const cardSecret = this.tagCryptoService.deriveCardSecret(uid);
        const { issuedAt, tokenHex } = this.tagCryptoService.generateCardToken(uid, cardSecret);
        const { pwdHex, packHex } = this.tagCryptoService.generateNtagPassword(uid, cardSecret);
        let card = existing;
        if (card) {
            card.walletId = wallet.id;
            card.status = 'ACTIVE';
            card.secretSeed = cardSecret;
            card.lastTapCounter = 0;
            card.pinThreshold = pinThreshold;
        }
        else {
            card = this.cardRepository.create({
                uid,
                walletId: wallet.id,
                status: 'ACTIVE',
                secretSeed: cardSecret,
                lastTapCounter: 0,
                pinThreshold,
            });
        }
        const savedCard = await this.cardRepository.save(card);
        return {
            cardId: savedCard.id,
            uid,
            provisioningPayload: {
                tokenHex,
                pwdHex,
                packHex,
                issuedAt,
            },
        };
    }
    async updateCardStatus(userId, cardId, newStatus) {
        const card = await this.cardRepository.findOne({ where: { id: cardId } });
        if (!card) {
            throw new common_1.NotFoundException(`Card with ID ${cardId} not found.`);
        }
        const wallet = await this.walletRepository.findOne({
            where: { id: card.walletId },
        });
        if (!wallet || wallet.userId !== userId) {
            throw new common_1.BadRequestException('You do not have authorization to manage this card.');
        }
        card.status = newStatus;
        return await this.cardRepository.save(card);
    }
    async listCardsByWallet(userId) {
        const wallet = await this.walletRepository.findOne({ where: { userId } });
        if (!wallet)
            return [];
        return await this.cardRepository.find({ where: { walletId: wallet.id } });
    }
    async findByUid(uid) {
        return await this.cardRepository.findOne({
            where: { uid: uid.replace(/[^a-fA-F0-9]/g, '').toUpperCase() },
        });
    }
};
exports.CardsService = CardsService;
exports.CardsService = CardsService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, typeorm_1.InjectRepository)(card_entity_1.Card)),
    __param(1, (0, typeorm_1.InjectRepository)(wallet_entity_1.Wallet)),
    __metadata("design:paramtypes", [typeorm_2.Repository,
        typeorm_2.Repository,
        crypto_service_1.TagCryptoService])
], CardsService);
//# sourceMappingURL=cards.service.js.map