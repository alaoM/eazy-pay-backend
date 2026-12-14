export declare class BackendEncryptionService {
    private readonly logger;
    private get encryptionKey();
    decryptPayload(encryptedData: string): string;
    encryptPayload(plainText: string): string;
}
