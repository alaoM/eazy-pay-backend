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
exports.WalletsService = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const typeorm_2 = require("typeorm");
const wallet_entity_1 = require("./entities/wallet.entity");
const transaction_entity_1 = require("../transactions/entities/transaction.entity");
const user_entity_1 = require("../users/entities/user.entity");
let WalletsService = class WalletsService {
    constructor(walletRepository, transactionRepository, dataSource) {
        this.walletRepository = walletRepository;
        this.transactionRepository = transactionRepository;
        this.dataSource = dataSource;
    }
    async getOrCreateWallet(userId) {
        let wallet = await this.walletRepository.findOne({ where: { userId } });
        if (!wallet) {
            wallet = this.walletRepository.create({
                userId,
                balance: 10000.0,
                currency: 'NGN',
            });
            wallet = await this.walletRepository.save(wallet);
        }
        return wallet;
    }
    async topUp(userId, amount, idempotencyKey) {
        if (amount <= 0) {
            throw new common_1.BadRequestException('Top-up amount must be greater than zero.');
        }
        const key = idempotencyKey ||
            `TOPUP-${Date.now()}-${Math.floor(100000 + Math.random() * 900000)}`;
        return await this.dataSource.transaction(async (entityManager) => {
            let wallet = await entityManager.findOne(wallet_entity_1.Wallet, { where: { userId } });
            if (!wallet) {
                wallet = entityManager.create(wallet_entity_1.Wallet, {
                    userId,
                    balance: 0.0,
                    currency: 'NGN',
                });
                wallet = await entityManager.save(wallet_entity_1.Wallet, wallet);
            }
            wallet.balance = Number((wallet.balance + amount).toFixed(2));
            wallet.version = (wallet.version || 0) + 1;
            await entityManager.save(wallet_entity_1.Wallet, wallet);
            const user = await entityManager.findOne(user_entity_1.User, { where: { id: userId } });
            if (user) {
                user.balance = wallet.balance;
                await entityManager.save(user_entity_1.User, user);
            }
            const tx = entityManager.create(transaction_entity_1.Transaction, {
                idempotencyKey: key,
                type: 'TOP_UP',
                status: 'SUCCESS',
                amount,
                fee: 0.0,
                receiverWalletId: wallet.id,
                customerId: userId,
                nonce: Math.floor(100000 + Math.random() * 900000),
                timestamp: Date.now(),
                signature: 'WALLET_TOPUP',
            });
            const savedTx = await entityManager.save(transaction_entity_1.Transaction, tx);
            return {
                success: true,
                newBalance: wallet.balance,
                transactionId: savedTx.id,
            };
        });
    }
};
exports.WalletsService = WalletsService;
exports.WalletsService = WalletsService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, typeorm_1.InjectRepository)(wallet_entity_1.Wallet)),
    __param(1, (0, typeorm_1.InjectRepository)(transaction_entity_1.Transaction)),
    __metadata("design:paramtypes", [typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.DataSource])
], WalletsService);
//# sourceMappingURL=wallets.service.js.map