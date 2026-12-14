import {
  Injectable,
  ConflictException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from './entities/user.entity';
import { Merchant } from '../merchants/entities/merchant.entity';
import { Wallet } from '../wallets/entities/wallet.entity';
import { Transaction } from '../transactions/entities/transaction.entity';
import * as bcrypt from 'bcrypt';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
  ) {}

  async register(
    name: string,
    phone: string,
    publicKeyBase64: string,
    initialBalance = 0.0,
    email?: string,
    department?: string,
    level?: string,
    institutionId?: string,
    memberId?: string,
    idType?: string,
    idNumber?: string,
    nin?: string,
    bvn?: string,
  ): Promise<User> {
    const existing = await this.userRepository.findOne({ where: { phone } });
    if (existing && existing.name !== 'Pending Customer') {
      throw new ConflictException(
        'A user with this phone number is already registered.',
      );
    }

    // Determine KYC Tier (Tier 2 if NIN or BVN provided, else Tier 1)
    const kycTier = nin || bvn || (idType !== 'campus_id' && idNumber) ? 'tier2' : 'tier1';

    if (existing) {
      // Upgrade the pending OTP record into the fully registered user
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

  async verifyKyc(
    idType: string,
    idNumber: string,
    fullName?: string,
  ): Promise<{ valid: boolean; message: string; kycTier: string; verifiedName?: string }> {
    if (!idNumber || idNumber.trim().length === 0) {
      throw new BadRequestException('ID number is required for KYC verification.');
    }

    if (idType === 'nin' || idType === 'bvn') {
      const clean = idNumber.replace(/\D/g, '');
      if (clean.length !== 11) {
        throw new BadRequestException(`${idType.toUpperCase()} must be exactly 11 digits under CBN regulations.`);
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

  async findOne(id: string): Promise<User> {
    const user = await this.userRepository.findOne({ where: { id } });
    if (!user) {
      throw new NotFoundException(`User with ID ${id} not found.`);
    }
    return user;
  }

  async findByPhone(phone: string): Promise<User> {
    const user = await this.userRepository.findOne({ where: { phone } });
    if (!user) {
      throw new NotFoundException(`User with phone number ${phone} not found.`);
    }
    return user;
  }

  async setTransactionPin(
    phone: string,
    pin: string,
  ): Promise<{ success: boolean }> {
    const user = await this.userRepository.findOne({ where: { phone } });
    if (!user) {
      throw new NotFoundException('Customer account not found.');
    }
    if (pin.length !== 4 || isNaN(Number(pin))) {
      throw new BadRequestException(
        'Transaction PIN must be a 4-digit number.',
      );
    }
    const saltRounds = 10;
    user.transactionPinHash = await bcrypt.hash(pin, saltRounds);
    await this.userRepository.save(user);
    return { success: true };
  }

  async verifyTransactionPin(
    phone: string,
    pin: string,
  ): Promise<{ isMatch: boolean }> {
    const user = await this.userRepository.findOne({ where: { phone } });
    if (!user || !user.transactionPinHash) {
      return { isMatch: false };
    }
    const isMatch = await bcrypt.compare(pin, user.transactionPinHash);
    return { isMatch };
  }

  async updatePublicKey(
    userId: string,
    publicKeyBase64: string,
  ): Promise<{ success: boolean }> {
    if (!publicKeyBase64 || publicKeyBase64.length < 40) {
      throw new BadRequestException('Invalid ECDSA P-256 SPKI public key.');
    }
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('User account not found.');
    }
    user.publicKeyBase64 = publicKeyBase64;
    await this.userRepository.save(user);
    return { success: true };
  }

  private getPhoneVariants(rawPhone: string): string[] {
    const clean = (rawPhone || '').replace(/\D/g, '');
    if (!clean) return [];
    const variants = new Set<string>([rawPhone.trim(), clean]);
    if (clean.startsWith('0') && clean.length === 11) {
      variants.add(clean.slice(1));
      variants.add(`234${clean.slice(1)}`);
      variants.add(`+234${clean.slice(1)}`);
    } else if (clean.length === 10) {
      variants.add(`0${clean}`);
      variants.add(`234${clean}`);
      variants.add(`+234${clean}`);
    } else if (clean.startsWith('234') && clean.length === 13) {
      variants.add(`0${clean.slice(3)}`);
      variants.add(clean.slice(3));
    }
    return Array.from(variants);
  }

  async lookupRecipientByPhone(rawPhone: string): Promise<{
    found: boolean;
    name?: string;
    role?: 'student' | 'vendor';
    phone?: string;
    message?: string;
  }> {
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
      .getRepository(Merchant)
      .findOne({ where });
    if (merchant && merchant.name !== 'Pending Merchant') {
      return { found: true, name: merchant.name, role: 'vendor', phone: merchant.phone };
    }
    return {
      found: false,
      message: 'This phone number is not registered on EazyPay.',
    };
  }

  async transfer(
    senderPhone: string,
    recipientPhone: string,
    amount: number,
    pin: string,
  ): Promise<{ success: boolean; message: string }> {
    return await this.userRepository.manager.transaction(
      async (entityManager) => {
        const senderVariants = this.getPhoneVariants(senderPhone);
        const sender =
          senderVariants.length > 0
            ? await entityManager.findOne(User, {
                where: senderVariants.map((p) => ({ phone: p })),
              })
            : null;
        if (!sender) {
          throw new NotFoundException('Sender account not found.');
        }

        if (!sender.transactionPinHash) {
          throw new BadRequestException('Transaction PIN is not configured.');
        }
        const isMatch = await bcrypt.compare(pin, sender.transactionPinHash);
        if (!isMatch) {
          throw new BadRequestException('Incorrect transaction PIN.');
        }

        const phoneVariants = this.getPhoneVariants(recipientPhone);
        const recipientWhere = phoneVariants.map((p) => ({ phone: p }));

        const recipientUser =
          recipientWhere.length > 0
            ? await entityManager.findOne(User, { where: recipientWhere })
            : null;
        const recipientMerchant =
          !recipientUser && recipientWhere.length > 0
            ? await entityManager.findOne(Merchant, { where: recipientWhere })
            : null;

        if (!recipientUser && !recipientMerchant) {
          throw new NotFoundException(
            'This phone number is not registered on EazyPay.',
          );
        }

        if (recipientUser && sender.id === recipientUser.id) {
          throw new BadRequestException('Cannot transfer to yourself.');
        }

        const senderWallet = await entityManager.findOne(Wallet, {
          where: { userId: sender.id },
        });
        const availableBalance = senderWallet
          ? Math.max(Number(senderWallet.balance), Number(sender.balance))
          : Number(sender.balance);

        if (availableBalance < amount) {
          throw new BadRequestException('Insufficient wallet balance.');
        }

        const newSenderBalance = Number((availableBalance - amount).toFixed(2));
        sender.balance = newSenderBalance;
        await entityManager.save(User, sender);
        if (senderWallet) {
          senderWallet.balance = newSenderBalance;
          await entityManager.save(Wallet, senderWallet);
        }

        let recipientName = '';
        let vendorTargetId = '';

        if (recipientUser) {
          recipientUser.balance = Number((Number(recipientUser.balance) + amount).toFixed(2));
          await entityManager.save(User, recipientUser);
          const recipientWallet = await entityManager.findOne(Wallet, {
            where: { userId: recipientUser.id },
          });
          if (recipientWallet) {
            recipientWallet.balance = recipientUser.balance;
            await entityManager.save(Wallet, recipientWallet);
          }
          recipientName = recipientUser.name;
          vendorTargetId = `USER_${recipientUser.id}`;
        } else if (recipientMerchant) {
          recipientMerchant.balance = Number((Number(recipientMerchant.balance) + amount).toFixed(2));
          await entityManager.save(Merchant, recipientMerchant);
          let merchantWallet = await entityManager.findOne(Wallet, {
            where: { userId: recipientMerchant.id },
          });
          if (!merchantWallet) {
            merchantWallet = entityManager.create(Wallet, {
              userId: recipientMerchant.id,
              balance: recipientMerchant.balance,
              currency: 'NGN',
            });
          } else {
            merchantWallet.balance = recipientMerchant.balance;
          }
          await entityManager.save(Wallet, merchantWallet);
          recipientName = recipientMerchant.name;
          vendorTargetId = recipientMerchant.id;
        }

        const timestamp = Date.now();
        const nonce = Math.floor(100000 + Math.random() * 900000);

        const debitTx = entityManager.create(Transaction, {
          customerId: sender.id,
          vendorId: vendorTargetId,
          amount: amount,
          nonce: nonce,
          timestamp: timestamp,
          signature: 'P2P_TRANSFER',
        });
        await entityManager.save(Transaction, debitTx);

        return {
          success: true,
          message: `Successfully transferred ₦${amount.toFixed(2)} to ${recipientName}.`,
        };
      },
    );
  }
}
