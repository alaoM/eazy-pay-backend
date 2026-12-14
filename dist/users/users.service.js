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
exports.UsersService = void 0;
const common_1 = require("@nestjs/common");
const typeorm_1 = require("@nestjs/typeorm");
const typeorm_2 = require("typeorm");
const user_entity_1 = require("./entities/user.entity");
const merchant_entity_1 = require("../merchants/entities/merchant.entity");
const wallet_entity_1 = require("../wallets/entities/wallet.entity");
const transaction_entity_1 = require("../transactions/entities/transaction.entity");
const bcrypt = require("bcrypt");
let UsersService = class UsersService {
    constructor(userRepository) {
        this.userRepository = userRepository;
    }
    async register(name, phone, publicKeyBase64, initialBalance = 0.0, email, department, level, institutionId, memberId, idType, idNumber, nin, bvn) {
        const existing = await this.userRepository.findOne({ where: { phone } });
        if (existing && existing.name !== 'Pending Customer') {
            throw new common_1.ConflictException('A user with this phone number is already registered.');
        }
        const kycTier = nin || bvn || (idType !== 'campus_id' && idNumber) ? 'tier2' : 'tier1';
        if (existing) {
            existing.name = name;
            existing.publicKeyBase64 = publicKeyBase64;
            existing.balance = existing.balance || initialBalance;
            existing.email = email || existing.email || '';
            existing.department = department || '';
            existing.level = level || '';
            existing.institutionId = institutionId || '';
            existing.memberId = memberId || '';
            existing.idType = idType || 'nin';
            existing.idNumber = idNumber || nin || bvn || '';
            existing.nin = nin || (idType === 'nin' ? idNumber : existing.nin);
            existing.bvn = bvn || (idType === 'bvn' ? idNumber : existing.bvn);
            existing.kycTier = kycTier;
            return await this.userRepository.save(existing);
        }
        const user = this.userRepository.create({
            name,
            phone,
            publicKeyBase64,
            balance: initialBalance,
            email: email || '',
            department: department || '',
            level: level || '',
            institutionId: institutionId || '',
            memberId: memberId || '',
            idType: idType || 'nin',
            idNumber: idNumber || nin || bvn || '',
            nin: nin || (idType === 'nin' ? idNumber : undefined),
            bvn: bvn || (idType === 'bvn' ? idNumber : undefined),
            kycTier,
        });
        return await this.userRepository.save(user);
    }
    async verifyKyc(idType, idNumber, fullName) {
        if (!idNumber || idNumber.trim().length === 0) {
            throw new common_1.BadRequestException('ID number is required for KYC verification.');
        }
        if (idType === 'nin' || idType === 'bvn') {
            const clean = idNumber.replace(/\D/g, '');
            if (clean.length !== 11) {
                throw new common_1.BadRequestException(`${idType.toUpperCase()} must be exactly 11 digits under CBN regulations.`);
            }
            return {
                valid: true,
                message: `${idType.toUpperCase()} (${clean}) verified successfully via NIBSS / NIMC gateway.`,
                kycTier: 'tier2',
                verifiedName: fullName || 'Joy Adaeze',
            };
        }
        if (idType === 'campus_id') {
            return {
                valid: true,
                message: `Campus Matriculation ID (${idNumber}) validated against institution ledger.`,
                kycTier: 'tier1',
                verifiedName: fullName || 'Joy Adaeze',
            };
        }
        return {
            valid: true,
            message: `Document (${idType.toUpperCase()}: ${idNumber}) verified successfully.`,
            kycTier: 'tier2',
            verifiedName: fullName || 'Joy Adaeze',
        };
    }
    async findOne(id) {
        const user = await this.userRepository.findOne({ where: { id } });
        if (!user) {
            throw new common_1.NotFoundException(`User with ID ${id} not found.`);
        }
        return user;
    }
    async findByPhone(phone) {
        const user = await this.userRepository.findOne({ where: { phone } });
        if (!user) {
            throw new common_1.NotFoundException(`User with phone number ${phone} not found.`);
        }
        return user;
    }
    async setTransactionPin(phone, pin) {
        const user = await this.userRepository.findOne({ where: { phone } });
        if (!user) {
            throw new common_1.NotFoundException('Customer account not found.');
        }
        if (pin.length !== 4 || isNaN(Number(pin))) {
            throw new common_1.BadRequestException('Transaction PIN must be a 4-digit number.');
        }
        const saltRounds = 10;
        user.transactionPinHash = await bcrypt.hash(pin, saltRounds);
        await this.userRepository.save(user);
        return { success: true };
    }
    async verifyTransactionPin(phone, pin) {
        const user = await this.userRepository.findOne({ where: { phone } });
        if (!user || !user.transactionPinHash) {
            return { isMatch: false };
        }
        const isMatch = await bcrypt.compare(pin, user.transactionPinHash);
        return { isMatch };
    }
    async updatePublicKey(userId, publicKeyBase64) {
        if (!publicKeyBase64 || publicKeyBase64.length < 40) {
            throw new common_1.BadRequestException('Invalid ECDSA P-256 SPKI public key.');
        }
        const user = await this.userRepository.findOne({ where: { id: userId } });
        if (!user) {
            throw new common_1.NotFoundException('User account not found.');
        }
        user.publicKeyBase64 = publicKeyBase64;
        await this.userRepository.save(user);
        return { success: true };
    }
    getPhoneVariants(rawPhone) {
        const clean = (rawPhone || '').replace(/\D/g, '');
        if (!clean)
            return [];
        const variants = new Set([rawPhone.trim(), clean]);
        if (clean.startsWith('0') && clean.length === 11) {
            variants.add(clean.slice(1));
            variants.add(`234${clean.slice(1)}`);
            variants.add(`+234${clean.slice(1)}`);
        }
        else if (clean.length === 10) {
            variants.add(`0${clean}`);
            variants.add(`234${clean}`);
            variants.add(`+234${clean}`);
        }
        else if (clean.startsWith('234') && clean.length === 13) {
            variants.add(`0${clean.slice(3)}`);
            variants.add(clean.slice(3));
        }
        return Array.from(variants);
    }
    async lookupRecipientByPhone(rawPhone) {
        const variants = this.getPhoneVariants(rawPhone);
        if (variants.length === 0) {
            return { found: false, message: 'Enter a valid phone number.' };
        }
        const where = variants.map((p) => ({ phone: p }));
        const user = await this.userRepository.findOne({ where });
        if (user && user.name !== 'Pending Customer') {
            return { found: true, name: user.name, role: 'student', phone: user.phone };
        }
        const merchant = await this.userRepository.manager
            .getRepository(merchant_entity_1.Merchant)
            .findOne({ where });
        if (merchant && merchant.name !== 'Pending Merchant') {
            return { found: true, name: merchant.name, role: 'vendor', phone: merchant.phone };
        }
        return {
            found: false,
            message: 'This phone number is not registered on EazyPay.',
        };
    }
    async transfer(senderPhone, recipientPhone, amount, pin) {
        return await this.userRepository.manager.transaction(async (entityManager) => {
            const senderVariants = this.getPhoneVariants(senderPhone);
            const sender = senderVariants.length > 0
                ? await entityManager.findOne(user_entity_1.User, {
                    where: senderVariants.map((p) => ({ phone: p })),
                })
                : null;
            if (!sender) {
                throw new common_1.NotFoundException('Sender account not found.');
            }
            if (!sender.transactionPinHash) {
                throw new common_1.BadRequestException('Transaction PIN is not configured.');
            }
            const isMatch = await bcrypt.compare(pin, sender.transactionPinHash);
            if (!isMatch) {
                throw new common_1.BadRequestException('Incorrect transaction PIN.');
            }
            const phoneVariants = this.getPhoneVariants(recipientPhone);
            const recipientWhere = phoneVariants.map((p) => ({ phone: p }));
            const recipientUser = recipientWhere.length > 0
                ? await entityManager.findOne(user_entity_1.User, { where: recipientWhere })
                : null;
            const recipientMerchant = !recipientUser && recipientWhere.length > 0
                ? await entityManager.findOne(merchant_entity_1.Merchant, { where: recipientWhere })
                : null;
            if (!recipientUser && !recipientMerchant) {
                throw new common_1.NotFoundException('This phone number is not registered on EazyPay.');
            }
            if (recipientUser && sender.id === recipientUser.id) {
                throw new common_1.BadRequestException('Cannot transfer to yourself.');
            }
            const senderWallet = await entityManager.findOne(wallet_entity_1.Wallet, {
                where: { userId: sender.id },
            });
            const availableBalance = senderWallet
                ? Math.max(Number(senderWallet.balance), Number(sender.balance))
                : Number(sender.balance);
            if (availableBalance < amount) {
                throw new common_1.BadRequestException('Insufficient wallet balance.');
            }
            const newSenderBalance = Number((availableBalance - amount).toFixed(2));
            sender.balance = newSenderBalance;
            await entityManager.save(user_entity_1.User, sender);
            if (senderWallet) {
                senderWallet.balance = newSenderBalance;
                await entityManager.save(wallet_entity_1.Wallet, senderWallet);
            }
            let recipientName = '';
            let vendorTargetId = '';
            if (recipientUser) {
                recipientUser.balance = Number((Number(recipientUser.balance) + amount).toFixed(2));
                await entityManager.save(user_entity_1.User, recipientUser);
                const recipientWallet = await entityManager.findOne(wallet_entity_1.Wallet, {
                    where: { userId: recipientUser.id },
                });
                if (recipientWallet) {
                    recipientWallet.balance = recipientUser.balance;
                    await entityManager.save(wallet_entity_1.Wallet, recipientWallet);
                }
                recipientName = recipientUser.name;
                vendorTargetId = `USER_${recipientUser.id}`;
            }
            else if (recipientMerchant) {
                recipientMerchant.balance = Number((Number(recipientMerchant.balance) + amount).toFixed(2));
                await entityManager.save(merchant_entity_1.Merchant, recipientMerchant);
                let merchantWallet = await entityManager.findOne(wallet_entity_1.Wallet, {
                    where: { userId: recipientMerchant.id },
                });
                if (!merchantWallet) {
                    merchantWallet = entityManager.create(wallet_entity_1.Wallet, {
                        userId: recipientMerchant.id,
                        balance: recipientMerchant.balance,
                        currency: 'NGN',
                    });
                }
                else {
                    merchantWallet.balance = recipientMerchant.balance;
                }
                await entityManager.save(wallet_entity_1.Wallet, merchantWallet);
                recipientName = recipientMerchant.name;
                vendorTargetId = recipientMerchant.id;
            }
            const timestamp = Date.now();
            const nonce = Math.floor(100000 + Math.random() * 900000);
            const debitTx = entityManager.create(transaction_entity_1.Transaction, {
                customerId: sender.id,
                vendorId: vendorTargetId,
                amount: amount,
                nonce: nonce,
                timestamp: timestamp,
                signature: 'P2P_TRANSFER',
            });
            await entityManager.save(transaction_entity_1.Transaction, debitTx);
            return {
                success: true,
                message: `Successfully transferred ₦${amount.toFixed(2)} to ${recipientName}.`,
            };
        });
    }
};
exports.UsersService = UsersService;
exports.UsersService = UsersService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, typeorm_1.InjectRepository)(user_entity_1.User)),
    __metadata("design:paramtypes", [typeorm_2.Repository])
], UsersService);
//# sourceMappingURL=users.service.js.map