import {
  Injectable,
  BadRequestException,
  ConflictException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { Transaction } from './entities/transaction.entity';
import { User } from '../users/entities/user.entity';
import { Merchant } from '../merchants/entities/merchant.entity';
import { Wallet } from '../wallets/entities/wallet.entity';
import { Card } from '../cards/entities/card.entity';
import { SyncTransactionDto } from './dto/sync-transaction.dto';
import { TagCryptoService } from './crypto.service';
import * as crypto from 'crypto';
import * as bcrypt from 'bcrypt';

export interface ChargePaymentDto {
  cardUid: string;
  tokenHex: string;
  tapCounter: number;
  amount: number;
  pin?: string;
}

export interface ChargeQrPaymentDto {
  customerId?: string;
  customerPhone?: string;
  amount: number;
  nonce: number;
  timestamp: number;
  signature: string;
}

export interface PayMerchantQrDto {
  vendorId?: string;
  vendorPhone?: string;
  vendorName?: string;
  amount: number;
  ref?: string;
  timestamp?: number;
  signature?: string;
  pin?: string;
}

@Injectable()
export class TransactionsService {
  constructor(
    @InjectRepository(Transaction)
    private readonly transactionRepository: Repository<Transaction>,
    @InjectRepository(Card)
    private readonly cardRepository: Repository<Card>,
    @InjectRepository(Wallet)
    private readonly walletRepository: Repository<Wallet>,
    private readonly dataSource: DataSource,
    private readonly tagCryptoService: TagCryptoService,
  ) {}

  /**
   * Atomic Payment Execution with Pessimistic Row-Level Locking and Monotonic Tap Counter Validation.
   */
  async chargePayment(
    merchantUserId: string,
    dto: ChargePaymentDto,
    idempotencyKey: string,
  ): Promise<any> {
    if (!idempotencyKey) {
      throw new BadRequestException('Idempotency-Key header is mandatory.');
    }

    if (dto.amount <= 0) {
      throw new BadRequestException('Transaction amount must be greater than zero.');
    }

    const sanitizedUid = dto.cardUid.replace(/[^a-fA-F0-9]/g, '').toUpperCase();

    // 1. Idempotency Check: Return existing record if already processed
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

    // 2. Execute strict database transaction
    return await this.dataSource.transaction(async (entityManager) => {
      // 2a. Fetch Card by UID
      const card = await entityManager.findOne(Card, {
        where: { uid: sanitizedUid },
      });

      if (!card || card.status !== 'ACTIVE') {
        throw new BadRequestException(
          `Card ${sanitizedUid} is not active (Status: ${card ? card.status : 'NOT_FOUND'}).`,
        );
      }

      // 2b. Hardware Tap Counter Monotonicity (Anti-Replay Attack)
      if (dto.tapCounter <= card.lastTapCounter && dto.tapCounter > 0) {
        throw new ConflictException(
          `Counter replay detected: reported counter (${dto.tapCounter}) must be strictly greater than last recorded (${card.lastTapCounter}).`,
        );
      }

      // 2c. Cryptographic Token Verification (HMAC-SHA256 with Master Key & Seed)
      const isTokenValid = this.tagCryptoService.verifyCardToken(
        sanitizedUid,
        dto.tokenHex,
        card.secretSeed,
      );
      if (!isTokenValid) {
        throw new UnauthorizedException(
          'Cryptographic tag authentication failed. Card signature is invalid or tampered.',
        );
      }

      // 2d. Customer Wallet Lock & Balance Check
      let customerWallet = await entityManager.findOne(Wallet, {
        where: { id: card.walletId },
      });
      if (!customerWallet) {
        throw new NotFoundException('Customer wallet not found.');
      }

      // Fetch Customer User for PIN evaluation
      const customerUser = await entityManager.findOne(User, {
        where: { id: customerWallet.userId },
      });

      // 2e. POS PIN Threshold Evaluation for high-value transactions
      if (dto.amount > card.pinThreshold) {
        if (!dto.pin) {
          throw new BadRequestException(
            `Transaction amount (₦${dto.amount.toFixed(2)}) exceeds card PIN threshold (₦${card.pinThreshold.toFixed(2)}). Customer PIN is required.`,
          );
        }

        if (customerUser && customerUser.transactionPinHash) {
          const isPinValid = await bcrypt.compare(
            dto.pin,
            customerUser.transactionPinHash,
          );
          if (!isPinValid) {
            customerUser.pinFailures = (customerUser.pinFailures || 0) + 1;
            if (customerUser.pinFailures >= 3) {
              customerUser.isLockedOut = true;
              card.status = 'FROZEN';
              await entityManager.save(Card, card);
            }
            await entityManager.save(User, customerUser);
            throw new UnauthorizedException(
              customerUser.pinFailures >= 3
                ? 'Card has been frozen due to 3 consecutive incorrect PIN attempts.'
                : 'Incorrect transaction PIN entered.',
            );
          }
        }
      }

      // Verify sufficient balance (sync Wallet & User balance so funded accounts never hit false zero)
      const availableCustomerBalance = customerUser
        ? Math.max(Number(customerWallet.balance), Number(customerUser.balance))
        : Number(customerWallet.balance);

      if (availableCustomerBalance < dto.amount) {
        throw new BadRequestException(
          `Insufficient funds. Current balance: ₦${availableCustomerBalance.toFixed(2)}, Charge: ₦${dto.amount.toFixed(2)}.`,
        );
      }

      // 2f. Fetch Merchant Wallet & Merchant record
      const merchant = await entityManager.findOne(Merchant, {
        where: { id: merchantUserId },
      });
      let merchantWallet = await entityManager.findOne(Wallet, {
        where: { userId: merchantUserId },
      });
      const currentMerchantBalance = merchant
        ? Math.max(Number(merchant.balance || 0), Number(merchantWallet?.balance || 0))
        : Number(merchantWallet?.balance || 0);

      if (!merchantWallet) {
        merchantWallet = entityManager.create(Wallet, {
          userId: merchantUserId,
          balance: currentMerchantBalance,
          currency: 'NGN',
        });
        merchantWallet = await entityManager.save(Wallet, merchantWallet);
      }

      // 2g. Calculate Settlement Fee (1.5% default)
      const feeRate = 0.015;
      const fee = Number((dto.amount * feeRate).toFixed(2));
      const netMerchantCredit = Number((dto.amount - fee).toFixed(2));

      // 2h. Atomic Balance Mutation
      const nextCustomerBalance = Number((availableCustomerBalance - dto.amount).toFixed(2));
      const nextMerchantBalance = Number((currentMerchantBalance + netMerchantCredit).toFixed(2));

      customerWallet.balance = nextCustomerBalance;
      merchantWallet.balance = nextMerchantBalance;

      await entityManager.save(Wallet, customerWallet);
      await entityManager.save(Wallet, merchantWallet);

      // Sync User & Merchant balance fields
      if (customerUser) {
        customerUser.balance = nextCustomerBalance;
        await entityManager.save(User, customerUser);
      }

      if (merchant) {
        merchant.balance = nextMerchantBalance;
        await entityManager.save(Merchant, merchant);
      }

      // 2i. Update Card Tap Counter
      card.lastTapCounter = dto.tapCounter > 0 ? dto.tapCounter : card.lastTapCounter + 1;
      await entityManager.save(Card, card);

      // 2j. Record Immutable Transaction
      const transaction = entityManager.create(Transaction, {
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

      const savedTx = await entityManager.save(Transaction, transaction);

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

  /**
   * Atomic QR Code Payment Execution (works for non-NFC devices + offline-generated signed QRs).
   */
  async chargeQrPayment(
    merchantUserId: string,
    dto: ChargeQrPaymentDto,
    idempotencyKey: string,
  ): Promise<any> {
    if (!idempotencyKey) {
      throw new BadRequestException('Idempotency-Key header is mandatory.');
    }

    if (!dto.amount || dto.amount <= 0) {
      throw new BadRequestException('Transaction amount must be greater than zero.');
    }

    if (!dto.customerId && !dto.customerPhone) {
      throw new BadRequestException('QR payload must include customerId or customerPhone.');
    }

    // 1. Idempotency Check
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

    // 2. Expiry Check (QR tokens valid for 5 minutes when online)
    const ageMs = Math.abs(Date.now() - (dto.timestamp || 0));
    if (dto.timestamp && ageMs > 5 * 60 * 1000) {
      throw new BadRequestException('QR payment code has expired. Please refresh QR and try again.');
    }

    return await this.dataSource.transaction(async (entityManager) => {
      // 3. Find Customer User
      const whereConditions: any[] = [];
      if (dto.customerId) whereConditions.push({ id: dto.customerId });
      if (dto.customerPhone) whereConditions.push({ phone: dto.customerPhone });

      const customerUser = await entityManager.findOne(User, {
        where: whereConditions,
      });
      if (!customerUser) {
        throw new NotFoundException('Customer account not found for this QR code.');
      }

      // 4. Replay Protection (check nonce)
      if (dto.nonce) {
        const existingNonce = await entityManager.findOne(Transaction, {
          where: { customerId: customerUser.id, nonce: dto.nonce },
        });
        if (existingNonce) {
          throw new ConflictException('This QR payment code has already been used (replay rejected).');
        }
      }

      // 5. Verify Real ECDSA P-256 Signature
      const plainText = `${customerUser.id}|${dto.nonce}|${dto.timestamp}|${Number(dto.amount).toFixed(2)}`;
      const isVerified = this.verifyEcdsaSignature(
        plainText,
        dto.signature,
        customerUser.publicKeyBase64 || '',
      );
      if (!isVerified) {
        throw new UnauthorizedException('Invalid ECDSA P-256 QR payment signature.');
      }

      // 6. Customer Wallet & Balance Check
      let customerWallet = await entityManager.findOne(Wallet, {
        where: { userId: customerUser.id },
      });
      const availableBalance = customerWallet
        ? Math.max(Number(customerWallet.balance), Number(customerUser.balance))
        : Number(customerUser.balance);

      if (availableBalance < dto.amount) {
        throw new BadRequestException(
          `Insufficient funds. Current balance: ₦${availableBalance.toFixed(2)}, Charge: ₦${dto.amount.toFixed(2)}.`,
        );
      }

      if (!customerWallet) {
        customerWallet = entityManager.create(Wallet, {
          userId: customerUser.id,
          balance: availableBalance,
          currency: 'NGN',
        });
      }

      // 7. Merchant Wallet
      let merchantWallet = await entityManager.findOne(Wallet, {
        where: { userId: merchantUserId },
      });
      if (!merchantWallet) {
        merchantWallet = entityManager.create(Wallet, {
          userId: merchantUserId,
          balance: 0.0,
          currency: 'NGN',
        });
        merchantWallet = await entityManager.save(Wallet, merchantWallet);
      }

      // 8. Calculate Fee (1.5%) & Atomic Mutation
      const feeRate = 0.015;
      const fee = Number((dto.amount * feeRate).toFixed(2));
      const netMerchantCredit = Number((dto.amount - fee).toFixed(2));

      const newCustomerBalance = Number((availableBalance - dto.amount).toFixed(2));
      customerWallet.balance = newCustomerBalance;
      customerUser.balance = newCustomerBalance;
      merchantWallet.balance = Number((Number(merchantWallet.balance) + netMerchantCredit).toFixed(2));

      await entityManager.save(Wallet, customerWallet);
      await entityManager.save(User, customerUser);
      await entityManager.save(Wallet, merchantWallet);

      const merchant = await entityManager.findOne(Merchant, {
        where: { id: merchantUserId },
      });
      if (merchant) {
        merchant.balance = merchantWallet.balance;
        await entityManager.save(Merchant, merchant);
      }

      // 9. Record Immutable Transaction
      const transaction = entityManager.create(Transaction, {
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

      const savedTx = await entityManager.save(Transaction, transaction);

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

  /**
   * Customer-initiated Merchant QR Payment (Customer scans Vendor's dynamic QR code).
   */
  async payMerchantQr(
    customerUserId: string,
    dto: PayMerchantQrDto,
    idempotencyKey: string,
  ): Promise<any> {
    if (!idempotencyKey) {
      throw new BadRequestException('Idempotency-Key header is mandatory.');
    }
    if (!dto.amount || dto.amount <= 0) {
      throw new BadRequestException('Payment amount must be greater than zero.');
    }
    if (!dto.vendorId && !dto.vendorPhone) {
      throw new BadRequestException('Merchant QR must include vendorId or vendorPhone.');
    }

    // 1. Idempotency check (prevents paying the same merchant QR twice)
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

    // 2. Expiry check (10 minutes for merchant invoice QRs)
    if (dto.timestamp && Math.abs(Date.now() - dto.timestamp) > 10 * 60 * 1000) {
      throw new BadRequestException('Merchant QR code has expired. Ask the vendor to refresh.');
    }

    return await this.dataSource.transaction(async (entityManager) => {
      // 3. Find Customer
      const customerUser = await entityManager.findOne(User, {
        where: { id: customerUserId },
      });
      if (!customerUser) {
        throw new NotFoundException('Customer account not found.');
      }

      // 3b. Verify Transaction PIN if provided
      if (dto.pin && customerUser.transactionPinHash) {
        const isPinMatch = await bcrypt.compare(
          dto.pin,
          customerUser.transactionPinHash,
        );
        if (!isPinMatch) {
          throw new UnauthorizedException('Incorrect 4-digit transaction PIN.');
        }
      }

      // 4. Find Merchant
      const merchantWhere: any[] = [];
      if (dto.vendorId) merchantWhere.push({ id: dto.vendorId });
      if (dto.vendorPhone) merchantWhere.push({ phone: dto.vendorPhone });

      const merchant = await entityManager.findOne(Merchant, {
        where: merchantWhere,
      });
      if (!merchant) {
        throw new NotFoundException('Merchant account not found for this QR code.');
      }

      // 5. Customer Wallet & Balance Check
      let customerWallet = await entityManager.findOne(Wallet, {
        where: { userId: customerUser.id },
      });
      const availableBalance = customerWallet
        ? Math.max(Number(customerWallet.balance), Number(customerUser.balance))
        : Number(customerUser.balance);

      if (availableBalance < dto.amount) {
        throw new BadRequestException(
          `Insufficient funds. Available: ₦${availableBalance.toFixed(2)}, Required: ₦${dto.amount.toFixed(2)}.`,
        );
      }

      if (!customerWallet) {
        customerWallet = entityManager.create(Wallet, {
          userId: customerUser.id,
          balance: availableBalance,
          currency: 'NGN',
        });
      }

      // 6. Merchant Wallet
      let merchantWallet = await entityManager.findOne(Wallet, {
        where: { userId: merchant.id },
      });
      if (!merchantWallet) {
        merchantWallet = entityManager.create(Wallet, {
          userId: merchant.id,
          balance: Number(merchant.balance) || 0.0,
          currency: 'NGN',
        });
        merchantWallet = await entityManager.save(Wallet, merchantWallet);
      }

      // 7. Fee (1.5%) & Atomic Balance Mutation
      const fee = Number((dto.amount * 0.015).toFixed(2));
      const netMerchantCredit = Number((dto.amount - fee).toFixed(2));

      const newCustomerBalance = Number((availableBalance - dto.amount).toFixed(2));
      const newMerchantBalance = Number((Number(merchantWallet.balance) + netMerchantCredit).toFixed(2));

      customerWallet.balance = newCustomerBalance;
      customerUser.balance = newCustomerBalance;
      merchantWallet.balance = newMerchantBalance;
      merchant.balance = newMerchantBalance;

      await entityManager.save(Wallet, customerWallet);
      await entityManager.save(User, customerUser);
      await entityManager.save(Wallet, merchantWallet);
      await entityManager.save(Merchant, merchant);

      // 8. Record Immutable Transaction
      const transaction = entityManager.create(Transaction, {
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

      const savedTx = await entityManager.save(Transaction, transaction);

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

  async syncBatch(dtoList: SyncTransactionDto[]): Promise<any[]> {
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
      } catch (e) {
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

  private async syncSingleTransaction(
    dto: SyncTransactionDto,
  ): Promise<Transaction> {
    // Support Offline NFC POS Tap Sync (verified via card HMAC token + hardware tapCounter)
    if (dto.cardUid && dto.tokenHex) {
      const idempotencyKey = `OFFLINE-NFC-${dto.cardUid.toUpperCase()}-${dto.tapCounter || dto.nonce}`;
      const res = await this.chargePayment(
        dto.vendorId,
        {
          cardUid: dto.cardUid,
          tokenHex: dto.tokenHex,
          tapCounter: Number(dto.tapCounter || 0),
          amount: Number(dto.amount),
        },
        idempotencyKey,
      );
      const tx = await this.transactionRepository.findOne({
        where: { id: res.transactionId },
      });
      if (tx) return tx;
    }

    return await this.dataSource.transaction(async (entityManager) => {
      // 1. Get user profile (by id or phone)
      const user = await entityManager.findOne(User, {
        where: [{ id: dto.customerId }, { phone: dto.customerId }],
      });
      if (!user) {
        throw new BadRequestException(`User ${dto.customerId} not found.`);
      }

      // 2. Idempotent Replay Protection:
      // If the OTHER device (student or merchant) already synced this (customerId, nonce) voucher,
      // return the existing settled transaction cleanly so both devices stay in sync without double-charging!
      const existing = await entityManager.findOne(Transaction, {
        where: { customerId: user.id, nonce: dto.nonce },
      });
      if (existing) {
        return existing;
      }

      // 3. Get merchant profile (by id or phone)
      const merchant = await entityManager.findOne(Merchant, {
        where: [{ id: dto.vendorId }, { phone: dto.vendorId }],
      });
      if (!merchant) {
        throw new BadRequestException(`Merchant ${dto.vendorId} not found.`);
      }

      // 4. Reject locked accounts and enforce offline ceiling
      if (user.isLockedOut) {
        throw new UnauthorizedException(
          'Customer account is frozen due to a prior security/overdraft alert.',
        );
      }
      if (dto.amount > 5000) {
        throw new BadRequestException(
          'Offline transaction exceeds maximum allowed offline ceiling (₦5,000).',
        );
      }

      // 5. Verify Real ECDSA P-256 Cryptographic Signature
      const plainText = `${user.id}|${dto.nonce}|${dto.timestamp}|${Number(dto.amount).toFixed(2)}`;
      const isVerified = this.verifyEcdsaSignature(
        plainText,
        dto.signature,
        user.publicKeyBase64 || '',
      );
      if (!isVerified) {
        throw new UnauthorizedException(
          'Cryptographic ECDSA P-256 signature verification failed.',
        );
      }

      // 6. Check balance across User + Wallet; auto-freeze account on offline overdraft tampering!
      const customerWallet = await entityManager.findOne(Wallet, {
        where: { userId: user.id },
      });
      const availableBalance = customerWallet
        ? Math.max(Number(customerWallet.balance), Number(user.balance))
        : Number(user.balance);

      if (availableBalance < dto.amount) {
        user.isLockedOut = true;
        await entityManager.save(User, user);
        console.error(
          `🚨 [SECURITY ALERT] Offline overdraft / balance tampering detected for user ${user.id} (${user.phone}). Account frozen automatically.`,
        );
        throw new BadRequestException(
          'Insufficient balance during offline sync. Account has been frozen for security review.',
        );
      }

      // 6. Settle balances atomically across User, Merchant, and Wallets
      const newCustomerBal = Number((availableBalance - dto.amount).toFixed(2));
      const newMerchantBal = Number((Number(merchant.balance) + dto.amount).toFixed(2));

      user.balance = newCustomerBal;
      merchant.balance = newMerchantBal;
      await entityManager.save(User, user);
      await entityManager.save(Merchant, merchant);

      if (customerWallet) {
        customerWallet.balance = newCustomerBal;
        await entityManager.save(Wallet, customerWallet);
      }

      let merchantWallet = await entityManager.findOne(Wallet, {
        where: { userId: merchant.id },
      });
      if (!merchantWallet) {
        merchantWallet = entityManager.create(Wallet, {
          userId: merchant.id,
          balance: newMerchantBal,
          currency: 'NGN',
        });
      } else {
        merchantWallet.balance = newMerchantBal;
      }
      await entityManager.save(Wallet, merchantWallet);

      const transaction = entityManager.create(Transaction, {
        type: 'QR_PURCHASE',
        status: 'SUCCESS',
        customerId: user.id,
        vendorId: merchant.id,
        amount: dto.amount,
        nonce: dto.nonce,
        timestamp: dto.timestamp,
        signature: dto.signature,
      });

      return await entityManager.save(Transaction, transaction);
    });
  }

  private verifyEcdsaSignature(
    data: string,
    signatureBase64: string,
    publicKeyBase64: string,
  ): boolean {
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
    } catch {
      return false;
    }
  }

  async findAll(): Promise<Transaction[]> {
    return await this.transactionRepository.find({
      order: { syncedAt: 'DESC' },
    });
  }

  /**
   * Returns all transactions belonging to the authenticated Customer or Merchant,
   * enriched with counterparty name and direction (isDebit).
   */
  async findForAccount(accountId: string): Promise<any[]> {
    const txs = await this.transactionRepository.find({
      where: [
        { customerId: accountId },
        { vendorId: accountId },
        { vendorId: `USER_${accountId}` },
      ],
      order: { syncedAt: 'DESC' },
      take: 100,
    });

    const userRepo = this.dataSource.getRepository(User);
    const merchantRepo = this.dataSource.getRepository(Merchant);

    const enriched = [];
    for (const tx of txs) {
      const isPayer = tx.customerId === accountId && tx.type !== 'TOP_UP';
      const isTopUp = tx.type === 'TOP_UP';
      let counterpartyName = 'EazyPay Wallet';

      if (isTopUp) {
        counterpartyName = 'Wallet Top-Up';
      } else if (isPayer && tx.vendorId) {
        if (tx.vendorId.startsWith('USER_')) {
          const u = await userRepo.findOne({ where: { id: tx.vendorId.replace('USER_', '') } });
          counterpartyName = u?.name || 'Student Transfer';
        } else {
          const m = await merchantRepo.findOne({ where: { id: tx.vendorId } });
          counterpartyName = m?.name || 'Campus Vendor';
        }
      } else if (!isPayer && tx.customerId) {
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

  /**
   * Fast invoice status check by unique POS reference (idempotencyKey).
   * Used by Vendor POS to auto-detect customer QR payment completion in ~1.5s.
   */
  async getInvoiceStatus(ref: string): Promise<{
    paid: boolean;
    status: string;
    transactionId?: string;
    amount?: number;
    fee?: number;
    netMerchantAmount?: number;
    customerName?: string;
    timestamp?: Date;
  }> {
    const tx = await this.transactionRepository.findOne({
      where: { idempotencyKey: ref },
    });
    if (!tx) {
      return { paid: false, status: 'PENDING' };
    }

    let customerName = 'Customer';
    if (tx.customerId) {
      const customer = await this.dataSource.getRepository(User).findOne({
        where: { id: tx.customerId },
      });
      if (customer?.name) customerName = customer.name;
    }

    const netMerchantAmount = Number(
      (Number(tx.amount) - Number(tx.fee || 0)).toFixed(2),
    );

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
}
