import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { User } from './users/entities/user.entity';
import { Merchant } from './merchants/entities/merchant.entity';
import { Transaction } from './transactions/entities/transaction.entity';
import { Wallet } from './wallets/entities/wallet.entity';
import { Card } from './cards/entities/card.entity';
import { UsersModule } from './users/users.module';
import { MerchantsModule } from './merchants/merchants.module';
import { AuthModule } from './auth/auth.module';
import { TransactionsModule } from './transactions/transactions.module';
import { BankingModule } from './banking/banking.module';
import { CardsModule } from './cards/cards.module';
import { WalletsModule } from './wallets/wallets.module';

const isPostgres =
  process.env.DB_TYPE === 'postgres' ||
  (process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith('postgres'));

const dbConfig: any = isPostgres
  ? {
      type: 'postgres',
      url: process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/eazypay',
      entities: [User, Merchant, Transaction, Wallet, Card],
      synchronize: true,
      ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
    }
  : {
      type: 'better-sqlite3',
      database: 'eazypay.sqlite',
      entities: [User, Merchant, Transaction, Wallet, Card],
      synchronize: true,
    };

@Module({
  imports: [
    TypeOrmModule.forRoot(dbConfig),
    UsersModule,
    MerchantsModule,
    AuthModule,
    TransactionsModule,
    BankingModule,
    CardsModule,
    WalletsModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
