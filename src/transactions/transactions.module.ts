import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TransactionsService } from './transactions.service';
import { TransactionsController } from './transactions.controller';
import { Transaction } from './entities/transaction.entity';
import { Card } from '../cards/entities/card.entity';
import { Wallet } from '../wallets/entities/wallet.entity';
import { TagCryptoService } from './crypto.service';
import { BackendEncryptionService } from './encryption.service';

@Module({
  imports: [TypeOrmModule.forFeature([Transaction, Card, Wallet])],
  controllers: [TransactionsController],
  providers: [TransactionsService, TagCryptoService, BackendEncryptionService],
  exports: [TransactionsService, TagCryptoService, BackendEncryptionService],
})
export class TransactionsModule {}
