import { Repository, DataSource } from 'typeorm';
import { Wallet } from './entities/wallet.entity';
import { Transaction } from '../transactions/entities/transaction.entity';
export declare class WalletsService {
    private readonly walletRepository;
    private readonly transactionRepository;
    private readonly dataSource;
    constructor(walletRepository: Repository<Wallet>, transactionRepository: Repository<Transaction>, dataSource: DataSource);
    getOrCreateWallet(userId: string): Promise<Wallet>;
    topUp(userId: string, amount: number, idempotencyKey?: string): Promise<{
        success: boolean;
        newBalance: number;
        transactionId: string;
    }>;
}
