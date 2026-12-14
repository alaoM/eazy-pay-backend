export type CardStatus = 'ACTIVE' | 'FROZEN' | 'LOST' | 'REVOKED';
export declare class Card {
    id: string;
    walletId: string;
    uid: string;
    status: CardStatus;
    lastTapCounter: number;
    secretSeed: string;
    pinThreshold: number;
    createdAt: Date;
    updatedAt: Date;
}
