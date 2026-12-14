export declare class User {
    id: string;
    name: string;
    phone: string;
    email: string;
    role: string;
    department: string;
    level: string;
    institutionId: string;
    memberId: string;
    nin: string;
    bvn: string;
    idType: string;
    idNumber: string;
    kycTier: string;
    balance: number;
    publicKeyBase64: string;
    transactionPinHash: string;
    pinFailures: number;
    isLockedOut: boolean;
    isPhoneVerified: boolean;
    isEmailVerified: boolean;
    otpCode: string;
    otpExpiry: Date;
}
