export type TransactionType = 'TOP_UP' | 'PURCHASE' | 'QR_PURCHASE' | 'REFUND' | 'WITHDRAWAL';
export type TransactionStatus = 'PENDING' | 'SUCCESS' | 'FAILED';
export declare class Transaction {
    id: string;
    idempotencyKey: string;
    type: TransactionType;
    status: TransactionStatus;
    amount: number;
    fee: number;
    senderWalletId: string;
    receiverWalletId: string;
    cardId: string;
    hardwareCounter: number;
    customerId: string;
    vendorId: string;
    nonce: number;
    timestamp: number;
    signature: string;
    failureReason: string;
    syncedAt: Date;
}
