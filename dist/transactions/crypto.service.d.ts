export declare class TagCryptoService {
    private get masterKey();
    deriveCardSecret(uid: string): string;
    generateCardToken(uid: string, cardSecret: string): {
        issuedAt: number;
        tokenHex: string;
    };
    verifyCardToken(uid: string, tokenHex: string, cardSecret: string): boolean;
    generateNtagPassword(uid: string, cardSecret: string): {
        pwdHex: string;
        packHex: string;
    };
}
