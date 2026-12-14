import { TransactionsService, ChargePaymentDto, ChargeQrPaymentDto, PayMerchantQrDto } from './transactions.service';
import { SyncTransactionDto } from './dto/sync-transaction.dto';
import { Transaction } from './entities/transaction.entity';
export declare class TransactionsController {
    private readonly transactionsService;
    constructor(transactionsService: TransactionsService);
    chargePayment(req: any, idempotencyKey: string, dto: ChargePaymentDto): Promise<any>;
    chargeQrPayment(req: any, idempotencyKey: string, dto: ChargeQrPaymentDto): Promise<any>;
    payMerchantQr(req: any, idempotencyKey: string, dto: PayMerchantQrDto): Promise<any>;
    syncBatch(transactions: SyncTransactionDto[]): Promise<any[]>;
    getMyTransactions(req: any): Promise<any[]>;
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
    findAll(): Promise<Transaction[]>;
}
