export class SyncTransactionDto {
  customerId?: string;
  vendorId: string;
  amount: number;
  nonce: number;
  timestamp: number;
  signature?: string;
  // Optional fields for Offline NFC POS tap settlements
  cardUid?: string;
  tokenHex?: string;
  tapCounter?: number;
}
