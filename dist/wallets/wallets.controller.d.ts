import { WalletsService } from './wallets.service';
export declare class WalletsController {
    private readonly walletsService;
    constructor(walletsService: WalletsService);
    getBalance(req: any): Promise<import("./entities/wallet.entity").Wallet>;
    topUp(req: any, amount: number, idempotencyKey?: string): Promise<{
        success: boolean;
        newBalance: number;
        transactionId: string;
    }>;
}
