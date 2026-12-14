import { Repository, DataSource } from 'typeorm';
import { Transaction } from './entities/transaction.entity';
import { Wallet } from '../wallets/entities/wallet.entity';
import { Card } from '../cards/entities/card.entity';
import { SyncTransactionDto } from './dto/sync-transaction.dto';
import { TagCryptoService } from './crypto.service';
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
export declare class TransactionsService {
    private readonly transactionRepository;
    private readonly cardRepository;
    private readonly walletRepository;
    private readonly dataSource;
    private readonly tagCryptoService;
    constructor(transactionRepository: Repository<Transaction>, cardRepository: Repository<Card>, walletRepository: Repository<Wallet>, dataSource: DataSource, tagCryptoService: TagCryptoService);
    chargePayment(merchantUserId: string, dto: ChargePaymentDto, idempotencyKey: string): Promise<any>;
    chargeQrPayment(merchantUserId: string, dto: ChargeQrPaymentDto, idempotencyKey: string): Promise<any>;
    payMerchantQr(customerUserId: string, dto: PayMerchantQrDto, idempotencyKey: string): Promise<any>;
    syncBatch(dtoList: SyncTransactionDto[]): Promise<any[]>;
    private syncSingleTransaction;
    private verifyEcdsaSignature;
    findAll(): Promise<Transaction[]>;
    findForAccount(accountId: string): Promise<any[]>;
    getInvoiceStatus(ref: string): Promise<{
        paid: boolean;
        status: string;
        transactionId?: string;
        amount?: number;
        fee?: number;
        netMerchantAmount?: number;
        customerName?: string;
        timestamp?: Date;
    }>;
}
