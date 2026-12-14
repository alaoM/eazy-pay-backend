import { CardsService } from './cards.service';
import { CardStatus } from './entities/card.entity';
export declare class CardsController {
    private readonly cardsService;
    constructor(cardsService: CardsService);
    bindCard(req: any, uid: string, pinThreshold?: number): Promise<{
        cardId: string;
        uid: string;
        provisioningPayload: {
            tokenHex: string;
            pwdHex: string;
            packHex: string;
            issuedAt: number;
        };
    }>;
    updateStatus(req: any, id: string, status: CardStatus): Promise<import("./entities/card.entity").Card>;
    listUserCards(req: any): Promise<import("./entities/card.entity").Card[]>;
}
