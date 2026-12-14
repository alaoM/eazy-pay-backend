export declare class SyncTransactionDto {
    customerId?: string;
    vendorId: string;
    amount: number;
    nonce: number;
    timestamp: number;
    signature?: string;
    cardUid?: string;
    tokenHex?: string;
    tapCounter?: number;
}
