import { Repository } from 'typeorm';
import { Card, CardStatus } from './entities/card.entity';
import { Wallet } from '../wallets/entities/wallet.entity';
import { TagCryptoService } from '../transactions/crypto.service';
export declare class CardsService {
    private readonly cardRepository;
    private readonly walletRepository;
    private readonly tagCryptoService;
    constructor(cardRepository: Repository<Card>, walletRepository: Repository<Wallet>, tagCryptoService: TagCryptoService);
    bindCard(userId: string, rawUid: string, pinThreshold?: number): Promise<{
        cardId: string;
        uid: string;
        provisioningPayload: {
            tokenHex: string;
            pwdHex: string;
            packHex: string;
            issuedAt: number;
        };
    }>;
    updateCardStatus(userId: string, cardId: string, newStatus: CardStatus): Promise<Card>;
    listCardsByWallet(userId: string): Promise<Card[]>;
    findByUid(uid: string): Promise<Card | null>;
}
