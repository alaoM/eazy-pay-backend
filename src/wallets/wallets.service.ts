import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { Wallet } from './entities/wallet.entity';
import { Transaction } from '../transactions/entities/transaction.entity';
import { User } from '../users/entities/user.entity';

@Injectable()
export class WalletsService {
  constructor(
    @InjectRepository(Wallet)
    private readonly walletRepository: Repository<Wallet>,
    @InjectRepository(Transaction)
    private readonly transactionRepository: Repository<Transaction>,
    private readonly dataSource: DataSource,
  ) {}

  async getOrCreateWallet(userId: string): Promise<Wallet> {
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

  async topUp(
    userId: string,
    amount: number,
    idempotencyKey?: string,
  ): Promise<{ success: boolean; newBalance: number; transactionId: string }> {
    if (amount <= 0) {
      throw new BadRequestException('Top-up amount must be greater than zero.');
    }

    const key =
      idempotencyKey ||
      `TOPUP-${Date.now()}-${Math.floor(100000 + Math.random() * 900000)}`;

    return await this.dataSource.transaction(async (entityManager) => {
      let wallet = await entityManager.findOne(Wallet, { where: { userId } });
      if (!wallet) {
        wallet = entityManager.create(Wallet, {
          userId,
          balance: 0.0,
          currency: 'NGN',
        });
        wallet = await entityManager.save(Wallet, wallet);
      }

      wallet.balance = Number((wallet.balance + amount).toFixed(2));
      wallet.version = (wallet.version || 0) + 1;
      await entityManager.save(Wallet, wallet);

      // Sync User entity balance
      const user = await entityManager.findOne(User, { where: { id: userId } });
      if (user) {
        user.balance = wallet.balance;
        await entityManager.save(User, user);
      }

      const tx = entityManager.create(Transaction, {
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
      const savedTx = await entityManager.save(Transaction, tx);

      return {
        success: true,
        newBalance: wallet.balance,
        transactionId: savedTx.id,
      };
    });
  }
}
