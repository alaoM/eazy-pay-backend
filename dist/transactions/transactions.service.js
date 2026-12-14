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
exports.TransactionsService = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const typeorm_2 = require("typeorm");
const transaction_entity_1 = require("./entities/transaction.entity");
const user_entity_1 = require("../users/entities/user.entity");
const merchant_entity_1 = require("../merchants/entities/merchant.entity");
const wallet_entity_1 = require("../wallets/entities/wallet.entity");
const card_entity_1 = require("../cards/entities/card.entity");
const crypto_service_1 = require("./crypto.service");
const crypto = require("crypto");
const bcrypt = require("bcrypt");
let TransactionsService = class TransactionsService {
    constructor(transactionRepository, cardRepository, walletRepository, dataSource, tagCryptoService) {
        this.transactionRepository = transactionRepository;
        this.cardRepository = cardRepository;
        this.walletRepository = walletRepository;
        this.dataSource = dataSource;
        this.tagCryptoService = tagCryptoService;
    }
    async chargePayment(merchantUserId, dto, idempotencyKey) {
        if (!idempotencyKey) {
            throw new common_1.BadRequestException('Idempotency-Key header is mandatory.');
        }
        if (dto.amount <= 0) {
            throw new common_1.BadRequestException('Transaction amount must be greater than zero.');
        }
        const sanitizedUid = dto.cardUid.replace(/[^a-fA-F0-9]/g, '').toUpperCase();
        const existingTx = await this.transactionRepository.findOne({
            where: { idempotencyKey },
        });
        if (existingTx) {
            return {
                idempotentReplay: true,
                transactionId: existingTx.id,
                status: existingTx.status,
                amount: existingTx.amount,
                createdAt: existingTx.syncedAt,
            };
        }
        return await this.dataSource.transaction(async (entityManager) => {
            const card = await entityManager.findOne(card_entity_1.Card, {
                where: { uid: sanitizedUid },
            });
            if (!card || card.status !== 'ACTIVE') {
                throw new common_1.BadRequestException(`Card ${sanitizedUid} is not active (Status: ${card ? card.status : 'NOT_FOUND'}).`);
            }
            if (dto.tapCounter <= card.lastTapCounter && dto.tapCounter > 0) {
                throw new common_1.ConflictException(`Counter replay detected: reported counter (${dto.tapCounter}) must be strictly greater than last recorded (${card.lastTapCounter}).`);
            }
            const isTokenValid = this.tagCryptoService.verifyCardToken(sanitizedUid, dto.tokenHex, card.secretSeed);
            if (!isTokenValid) {
                throw new common_1.UnauthorizedException('Cryptographic tag authentication failed. Card signature is invalid or tampered.');
            }
            let customerWallet = await entityManager.findOne(wallet_entity_1.Wallet, {
                where: { id: card.walletId },
            });
            if (!customerWallet) {
                throw new common_1.NotFoundException('Customer wallet not found.');
            }
            const customerUser = await entityManager.findOne(user_entity_1.User, {
                where: { id: customerWallet.userId },
            });
            if (dto.amount > card.pinThreshold) {
                if (!dto.pin) {
                    throw new common_1.BadRequestException(`Transaction amount (₦${dto.amount.toFixed(2)}) exceeds card PIN threshold (₦${card.pinThreshold.toFixed(2)}). Customer PIN is required.`);
                }
                if (customerUser && customerUser.transactionPinHash) {
                    const isPinValid = await bcrypt.compare(dto.pin, customerUser.transactionPinHash);
                    if (!isPinValid) {
                        customerUser.pinFailures = (customerUser.pinFailures || 0) + 1;
                        if (customerUser.pinFailures >= 3) {
                            customerUser.isLockedOut = true;
                            card.status = 'FROZEN';
                            await entityManager.save(card_entity_1.Card, card);
                        }
                        await entityManager.save(user_entity_1.User, customerUser);
                        throw new common_1.UnauthorizedException(customerUser.pinFailures >= 3
                            ? 'Card has been frozen due to 3 consecutive incorrect PIN attempts.'
                            : 'Incorrect transaction PIN entered.');
                    }
                }
            }
            const availableCustomerBalance = customerUser
                ? Math.max(Number(customerWallet.balance), Number(customerUser.balance))
                : Number(customerWallet.balance);
            if (availableCustomerBalance < dto.amount) {
                throw new common_1.BadRequestException(`Insufficient funds. Current balance: ₦${availableCustomerBalance.toFixed(2)}, Charge: ₦${dto.amount.toFixed(2)}.`);
            }
            const merchant = await entityManager.findOne(merchant_entity_1.Merchant, {
                where: { id: merchantUserId },
            });
            let merchantWallet = await entityManager.findOne(wallet_entity_1.Wallet, {
                where: { userId: merchantUserId },
            });
            const currentMerchantBalance = merchant
                ? Math.max(Number(merchant.balance || 0), Number(merchantWallet?.balance || 0))
                : Number(merchantWallet?.balance || 0);
            if (!merchantWallet) {
                merchantWallet = entityManager.create(wallet_entity_1.Wallet, {
                    userId: merchantUserId,
                    balance: currentMerchantBalance,
                    currency: 'NGN',
                });
                merchantWallet = await entityManager.save(wallet_entity_1.Wallet, merchantWallet);
            }
            const feeRate = 0.015;
            const fee = Number((dto.amount * feeRate).toFixed(2));
            const netMerchantCredit = Number((dto.amount - fee).toFixed(2));
            const nextCustomerBalance = Number((availableCustomerBalance - dto.amount).toFixed(2));
            const nextMerchantBalance = Number((currentMerchantBalance + netMerchantCredit).toFixed(2));
            customerWallet.balance = nextCustomerBalance;
            merchantWallet.balance = nextMerchantBalance;
            await entityManager.save(wallet_entity_1.Wallet, customerWallet);
            await entityManager.save(wallet_entity_1.Wallet, merchantWallet);
            if (customerUser) {
                customerUser.balance = nextCustomerBalance;
                await entityManager.save(user_entity_1.User, customerUser);
            }
            if (merchant) {
                merchant.balance = nextMerchantBalance;
                await entityManager.save(merchant_entity_1.Merchant, merchant);
            }
            card.lastTapCounter = dto.tapCounter > 0 ? dto.tapCounter : card.lastTapCounter + 1;
            await entityManager.save(card_entity_1.Card, card);
            const transaction = entityManager.create(transaction_entity_1.Transaction, {
                idempotencyKey,
                type: 'PURCHASE',
                status: 'SUCCESS',
                amount: dto.amount,
                fee,
                senderWalletId: customerWallet.id,
                receiverWalletId: merchantWallet.id,
                cardId: card.id,
                customerId: customerWallet.userId,
                vendorId: merchantUserId,
                hardwareCounter: dto.tapCounter,
                nonce: Math.floor(100000 + Math.random() * 900000),
                timestamp: Date.now(),
                signature: dto.tokenHex ? dto.tokenHex.substring(0, 32) : 'NFC_POS_TAP',
            });
            const savedTx = await entityManager.save(transaction_entity_1.Transaction, transaction);
            return {
                success: true,
                transactionId: savedTx.id,
                amount: dto.amount,
                fee,
                netMerchantAmount: netMerchantCredit,
                newMerchantBalance: nextMerchantBalance,
                customerName: customerUser ? customerUser.name : 'Customer',
                timestamp: savedTx.syncedAt,
            };
        });
    }
    async chargeQrPayment(merchantUserId, dto, idempotencyKey) {
        if (!idempotencyKey) {
            throw new common_1.BadRequestException('Idempotency-Key header is mandatory.');
        }
        if (!dto.amount || dto.amount <= 0) {
            throw new common_1.BadRequestException('Transaction amount must be greater than zero.');
        }
        if (!dto.customerId && !dto.customerPhone) {
            throw new common_1.BadRequestException('QR payload must include customerId or customerPhone.');
        }
        const existingByKey = await this.transactionRepository.findOne({
            where: { idempotencyKey },
        });
        if (existingByKey) {
            return {
                idempotentReplay: true,
                success: true,
                transactionId: existingByKey.id,
                status: existingByKey.status,
                amount: existingByKey.amount,
                createdAt: existingByKey.syncedAt,
            };
        }
        const ageMs = Math.abs(Date.now() - (dto.timestamp || 0));
        if (dto.timestamp && ageMs > 5 * 60 * 1000) {
            throw new common_1.BadRequestException('QR payment code has expired. Please refresh QR and try again.');
        }
        return await this.dataSource.transaction(async (entityManager) => {
            const whereConditions = [];
            if (dto.customerId)
                whereConditions.push({ id: dto.customerId });
            if (dto.customerPhone)
                whereConditions.push({ phone: dto.customerPhone });
            const customerUser = await entityManager.findOne(user_entity_1.User, {
                where: whereConditions,
            });
            if (!customerUser) {
                throw new common_1.NotFoundException('Customer account not found for this QR code.');
            }
            if (dto.nonce) {
                const existingNonce = await entityManager.findOne(transaction_entity_1.Transaction, {
                    where: { customerId: customerUser.id, nonce: dto.nonce },
                });
                if (existingNonce) {
                    throw new common_1.ConflictException('This QR payment code has already been used (replay rejected).');
                }
            }
            const plainText = `${customerUser.id}|${dto.nonce}|${dto.timestamp}|${Number(dto.amount).toFixed(2)}`;
            const isVerified = this.verifyEcdsaSignature(plainText, dto.signature, customerUser.publicKeyBase64 || '');
            if (!isVerified) {
                throw new common_1.UnauthorizedException('Invalid ECDSA P-256 QR payment signature.');
            }
            let customerWallet = await entityManager.findOne(wallet_entity_1.Wallet, {
                where: { userId: customerUser.id },
            });
            const availableBalance = customerWallet
                ? Math.max(Number(customerWallet.balance), Number(customerUser.balance))
                : Number(customerUser.balance);
            if (availableBalance < dto.amount) {
                throw new common_1.BadRequestException(`Insufficient funds. Current balance: ₦${availableBalance.toFixed(2)}, Charge: ₦${dto.amount.toFixed(2)}.`);
            }
            if (!customerWallet) {
                customerWallet = entityManager.create(wallet_entity_1.Wallet, {
                    userId: customerUser.id,
                    balance: availableBalance,
                    currency: 'NGN',
                });
            }
            let merchantWallet = await entityManager.findOne(wallet_entity_1.Wallet, {
                where: { userId: merchantUserId },
            });
            if (!merchantWallet) {
                merchantWallet = entityManager.create(wallet_entity_1.Wallet, {
                    userId: merchantUserId,
                    balance: 0.0,
                    currency: 'NGN',
                });
                merchantWallet = await entityManager.save(wallet_entity_1.Wallet, merchantWallet);
            }
            const feeRate = 0.015;
            const fee = Number((dto.amount * feeRate).toFixed(2));
            const netMerchantCredit = Number((dto.amount - fee).toFixed(2));
            const newCustomerBalance = Number((availableBalance - dto.amount).toFixed(2));
            customerWallet.balance = newCustomerBalance;
            customerUser.balance = newCustomerBalance;
            merchantWallet.balance = Number((Number(merchantWallet.balance) + netMerchantCredit).toFixed(2));
            await entityManager.save(wallet_entity_1.Wallet, customerWallet);
            await entityManager.save(user_entity_1.User, customerUser);
            await entityManager.save(wallet_entity_1.Wallet, merchantWallet);
            const merchant = await entityManager.findOne(merchant_entity_1.Merchant, {
                where: { id: merchantUserId },
            });
            if (merchant) {
                merchant.balance = merchantWallet.balance;
                await entityManager.save(merchant_entity_1.Merchant, merchant);
            }
            const transaction = entityManager.create(transaction_entity_1.Transaction, {
                idempotencyKey,
                type: 'QR_PURCHASE',
                status: 'SUCCESS',
                amount: dto.amount,
                fee,
                senderWalletId: customerWallet.id,
                receiverWalletId: merchantWallet.id,
                customerId: customerUser.id,
                vendorId: merchantUserId,
                nonce: dto.nonce || Math.floor(100000 + Math.random() * 900000),
                timestamp: dto.timestamp || Date.now(),
                signature: (dto.signature || 'QR_SIG').substring(0, 64),
            });
            const savedTx = await entityManager.save(transaction_entity_1.Transaction, transaction);
            return {
                success: true,
                transactionId: savedTx.id,
                amount: dto.amount,
                fee,
                netMerchantAmount: netMerchantCredit,
                customerName: customerUser.name,
                customerBalance: newCustomerBalance,
                timestamp: savedTx.syncedAt,
            };
        });
    }
    async payMerchantQr(customerUserId, dto, idempotencyKey) {
        if (!idempotencyKey) {
            throw new common_1.BadRequestException('Idempotency-Key header is mandatory.');
        }
        if (!dto.amount || dto.amount <= 0) {
            throw new common_1.BadRequestException('Payment amount must be greater than zero.');
        }
        if (!dto.vendorId && !dto.vendorPhone) {
            throw new common_1.BadRequestException('Merchant QR must include vendorId or vendorPhone.');
        }
        const existingByKey = await this.transactionRepository.findOne({
            where: { idempotencyKey },
        });
        if (existingByKey) {
            return {
                idempotentReplay: true,
                success: true,
                transactionId: existingByKey.id,
                status: existingByKey.status,
                amount: existingByKey.amount,
                createdAt: existingByKey.syncedAt,
            };
        }
        if (dto.timestamp && Math.abs(Date.now() - dto.timestamp) > 10 * 60 * 1000) {
            throw new common_1.BadRequestException('Merchant QR code has expired. Ask the vendor to refresh.');
        }
        return await this.dataSource.transaction(async (entityManager) => {
            const customerUser = await entityManager.findOne(user_entity_1.User, {
                where: { id: customerUserId },
            });
            if (!customerUser) {
                throw new common_1.NotFoundException('Customer account not found.');
            }
            if (dto.pin && customerUser.transactionPinHash) {
                const isPinMatch = await bcrypt.compare(dto.pin, customerUser.transactionPinHash);
                if (!isPinMatch) {
                    throw new common_1.UnauthorizedException('Incorrect 4-digit transaction PIN.');
                }
            }
            const merchantWhere = [];
            if (dto.vendorId)
                merchantWhere.push({ id: dto.vendorId });
            if (dto.vendorPhone)
                merchantWhere.push({ phone: dto.vendorPhone });
            const merchant = await entityManager.findOne(merchant_entity_1.Merchant, {
                where: merchantWhere,
            });
            if (!merchant) {
                throw new common_1.NotFoundException('Merchant account not found for this QR code.');
            }
            let customerWallet = await entityManager.findOne(wallet_entity_1.Wallet, {
                where: { userId: customerUser.id },
            });
            const availableBalance = customerWallet
                ? Math.max(Number(customerWallet.balance), Number(customerUser.balance))
                : Number(customerUser.balance);
            if (availableBalance < dto.amount) {
                throw new common_1.BadRequestException(`Insufficient funds. Available: ₦${availableBalance.toFixed(2)}, Required: ₦${dto.amount.toFixed(2)}.`);
            }
            if (!customerWallet) {
                customerWallet = entityManager.create(wallet_entity_1.Wallet, {
                    userId: customerUser.id,
                    balance: availableBalance,
                    currency: 'NGN',
                });
            }
            let merchantWallet = await entityManager.findOne(wallet_entity_1.Wallet, {
                where: { userId: merchant.id },
            });
            if (!merchantWallet) {
                merchantWallet = entityManager.create(wallet_entity_1.Wallet, {
                    userId: merchant.id,
                    balance: Number(merchant.balance) || 0.0,
                    currency: 'NGN',
                });
                merchantWallet = await entityManager.save(wallet_entity_1.Wallet, merchantWallet);
            }
            const fee = Number((dto.amount * 0.015).toFixed(2));
            const netMerchantCredit = Number((dto.amount - fee).toFixed(2));
            const newCustomerBalance = Number((availableBalance - dto.amount).toFixed(2));
            const newMerchantBalance = Number((Number(merchantWallet.balance) + netMerchantCredit).toFixed(2));
            customerWallet.balance = newCustomerBalance;
            customerUser.balance = newCustomerBalance;
            merchantWallet.balance = newMerchantBalance;
            merchant.balance = newMerchantBalance;
            await entityManager.save(wallet_entity_1.Wallet, customerWallet);
            await entityManager.save(user_entity_1.User, customerUser);
            await entityManager.save(wallet_entity_1.Wallet, merchantWallet);
            await entityManager.save(merchant_entity_1.Merchant, merchant);
            const transaction = entityManager.create(transaction_entity_1.Transaction, {
                idempotencyKey,
                type: 'QR_PURCHASE',
                status: 'SUCCESS',
                amount: dto.amount,
                fee,
                senderWalletId: customerWallet.id,
                receiverWalletId: merchantWallet.id,
                customerId: customerUser.id,
                vendorId: merchant.id,
                nonce: Math.floor(100000 + Math.random() * 900000),
                timestamp: Date.now(),
                signature: (dto.signature || 'MERCHANT_QR_PAY').substring(0, 64),
            });
            const savedTx = await entityManager.save(transaction_entity_1.Transaction, transaction);
            return {
                success: true,
                transactionId: savedTx.id,
                amount: dto.amount,
                fee,
                netMerchantAmount: netMerchantCredit,
                vendorName: merchant.name,
                newCustomerBalance,
                timestamp: savedTx.syncedAt,
            };
        });
    }
    async syncBatch(dtoList) {
        const results = [];
        for (const dto of dtoList) {
            try {
                const result = await this.syncSingleTransaction(dto);
                results.push({
                    customerId: dto.customerId,
                    nonce: dto.nonce,
                    status: 'SUCCESS',
                    id: result.id,
                });
            }
            catch (e) {
                results.push({
                    customerId: dto.customerId,
                    nonce: dto.nonce,
                    status: 'FAILED',
                    reason: e.message,
                });
            }
        }
        return results;
    }
    async syncSingleTransaction(dto) {
        if (dto.cardUid && dto.tokenHex) {
            const idempotencyKey = `OFFLINE-NFC-${dto.cardUid.toUpperCase()}-${dto.tapCounter || dto.nonce}`;
            const res = await this.chargePayment(dto.vendorId, {
                cardUid: dto.cardUid,
                tokenHex: dto.tokenHex,
                tapCounter: Number(dto.tapCounter || 0),
                amount: Number(dto.amount),
            }, idempotencyKey);
            const tx = await this.transactionRepository.findOne({
                where: { id: res.transactionId },
            });
            if (tx)
                return tx;
        }
        return await this.dataSource.transaction(async (entityManager) => {
            const user = await entityManager.findOne(user_entity_1.User, {
                where: [{ id: dto.customerId }, { phone: dto.customerId }],
            });
            if (!user) {
                throw new common_1.BadRequestException(`User ${dto.customerId} not found.`);
            }
            const existing = await entityManager.findOne(transaction_entity_1.Transaction, {
                where: { customerId: user.id, nonce: dto.nonce },
            });
            if (existing) {
                return existing;
            }
            const merchant = await entityManager.findOne(merchant_entity_1.Merchant, {
                where: [{ id: dto.vendorId }, { phone: dto.vendorId }],
            });
            if (!merchant) {
                throw new common_1.BadRequestException(`Merchant ${dto.vendorId} not found.`);
            }
            if (user.isLockedOut) {
                throw new common_1.UnauthorizedException('Customer account is frozen due to a prior security/overdraft alert.');
            }
            if (dto.amount > 5000) {
                throw new common_1.BadRequestException('Offline transaction exceeds maximum allowed offline ceiling (₦5,000).');
            }
            const plainText = `${user.id}|${dto.nonce}|${dto.timestamp}|${Number(dto.amount).toFixed(2)}`;
            const isVerified = this.verifyEcdsaSignature(plainText, dto.signature, user.publicKeyBase64 || '');
            if (!isVerified) {
                throw new common_1.UnauthorizedException('Cryptographic ECDSA P-256 signature verification failed.');
            }
            const customerWallet = await entityManager.findOne(wallet_entity_1.Wallet, {
                where: { userId: user.id },
            });
            const availableBalance = customerWallet
                ? Math.max(Number(customerWallet.balance), Number(user.balance))
                : Number(user.balance);
            if (availableBalance < dto.amount) {
                user.isLockedOut = true;
                await entityManager.save(user_entity_1.User, user);
                console.error(`🚨 [SECURITY ALERT] Offline overdraft / balance tampering detected for user ${user.id} (${user.phone}). Account frozen automatically.`);
                throw new common_1.BadRequestException('Insufficient balance during offline sync. Account has been frozen for security review.');
            }
            const newCustomerBal = Number((availableBalance - dto.amount).toFixed(2));
            const newMerchantBal = Number((Number(merchant.balance) + dto.amount).toFixed(2));
            user.balance = newCustomerBal;
            merchant.balance = newMerchantBal;
            await entityManager.save(user_entity_1.User, user);
            await entityManager.save(merchant_entity_1.Merchant, merchant);
            if (customerWallet) {
                customerWallet.balance = newCustomerBal;
                await entityManager.save(wallet_entity_1.Wallet, customerWallet);
            }
            let merchantWallet = await entityManager.findOne(wallet_entity_1.Wallet, {
                where: { userId: merchant.id },
            });
            if (!merchantWallet) {
                merchantWallet = entityManager.create(wallet_entity_1.Wallet, {
                    userId: merchant.id,
                    balance: newMerchantBal,
                    currency: 'NGN',
                });
            }
            else {
                merchantWallet.balance = newMerchantBal;
            }
            await entityManager.save(wallet_entity_1.Wallet, merchantWallet);
            const transaction = entityManager.create(transaction_entity_1.Transaction, {
                type: 'QR_PURCHASE',
                status: 'SUCCESS',
                customerId: user.id,
                vendorId: merchant.id,
                amount: dto.amount,
                nonce: dto.nonce,
                timestamp: dto.timestamp,
                signature: dto.signature,
            });
            return await entityManager.save(transaction_entity_1.Transaction, transaction);
        });
    }
    verifyEcdsaSignature(data, signatureBase64, publicKeyBase64) {
        if (!signatureBase64 || !publicKeyBase64) {
            return false;
        }
        try {
            const cleanPub = publicKeyBase64.replace(/\s+/g, '');
            const pemKey = `-----BEGIN PUBLIC KEY-----\n${cleanPub}\n-----END PUBLIC KEY-----`;
            const verify = crypto.createVerify('SHA256');
            verify.update(data);
            verify.end();
            return verify.verify(pemKey, Buffer.from(signatureBase64, 'base64'));
        }
        catch {
            return false;
        }
    }
    async findAll() {
        return await this.transactionRepository.find({
            order: { syncedAt: 'DESC' },
        });
    }
    async findForAccount(accountId) {
        const txs = await this.transactionRepository.find({
            where: [
                { customerId: accountId },
                { vendorId: accountId },
                { vendorId: `USER_${accountId}` },
            ],
            order: { syncedAt: 'DESC' },
            take: 100,
        });
        const userRepo = this.dataSource.getRepository(user_entity_1.User);
        const merchantRepo = this.dataSource.getRepository(merchant_entity_1.Merchant);
        const enriched = [];
        for (const tx of txs) {
            const isPayer = tx.customerId === accountId && tx.type !== 'TOP_UP';
            const isTopUp = tx.type === 'TOP_UP';
            let counterpartyName = 'EazyPay Wallet';
            if (isTopUp) {
                counterpartyName = 'Wallet Top-Up';
            }
            else if (isPayer && tx.vendorId) {
                if (tx.vendorId.startsWith('USER_')) {
                    const u = await userRepo.findOne({ where: { id: tx.vendorId.replace('USER_', '') } });
                    counterpartyName = u?.name || 'Student Transfer';
                }
                else {
                    const m = await merchantRepo.findOne({ where: { id: tx.vendorId } });
                    counterpartyName = m?.name || 'Campus Vendor';
                }
            }
            else if (!isPayer && tx.customerId) {
                const c = await userRepo.findOne({ where: { id: tx.customerId } });
                counterpartyName = c?.name || 'Customer';
            }
            const title = isTopUp
                ? 'Wallet Top-Up'
                : isPayer
                    ? `Paid ${counterpartyName}`
                    : `Received from ${counterpartyName}`;
            enriched.push({
                id: tx.id,
                title,
                category: isTopUp ? 'topup' : 'food',
                type: tx.type,
                amount: Number(tx.amount),
                fee: Number(tx.fee || 0),
                isDebit: isPayer,
                syncStatus: tx.status === 'PENDING' ? 'Pending' : 'Synced',
                timestamp: Number(tx.timestamp) || new Date(tx.syncedAt).getTime(),
                txRef: tx.idempotencyKey || `TXN-${tx.id.slice(0, 8).toUpperCase()}`,
                nonce: tx.nonce,
                customerId: tx.customerId,
                vendorId: tx.vendorId,
                signature: tx.signature || 'VERIFIED_ECDSA',
                hash: tx.id,
                prevHash: 'LEDGER',
            });
        }
        return enriched;
    }
    async getInvoiceStatus(ref) {
        const tx = await this.transactionRepository.findOne({
            where: { idempotencyKey: ref },
        });
        if (!tx) {
            return { paid: false, status: 'PENDING' };
        }
        let customerName = 'Customer';
        if (tx.customerId) {
            const customer = await this.dataSource.getRepository(user_entity_1.User).findOne({
                where: { id: tx.customerId },
            });
            if (customer?.name)
                customerName = customer.name;
        }
        const netMerchantAmount = Number((Number(tx.amount) - Number(tx.fee || 0)).toFixed(2));
        return {
            paid: tx.status === 'SUCCESS',
            status: tx.status,
            transactionId: tx.id,
            amount: tx.amount,
            fee: tx.fee || 0,
            netMerchantAmount,
            customerName,
            timestamp: tx.syncedAt,
        };
    }
};
exports.TransactionsService = TransactionsService;
exports.TransactionsService = TransactionsService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, typeorm_1.InjectRepository)(transaction_entity_1.Transaction)),
    __param(1, (0, typeorm_1.InjectRepository)(card_entity_1.Card)),
    __param(2, (0, typeorm_1.InjectRepository)(wallet_entity_1.Wallet)),
    __metadata("design:paramtypes", [typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.Repository,
        typeorm_2.DataSource,
        crypto_service_1.TagCryptoService])
], TransactionsService);
//# sourceMappingURL=transactions.service.js.map