import { Repository } from 'typeorm';
import { User } from './entities/user.entity';
export declare class UsersService {
    private readonly userRepository;
    constructor(userRepository: Repository<User>);
    register(name: string, phone: string, publicKeyBase64: string, initialBalance?: number, email?: string, department?: string, level?: string, institutionId?: string, memberId?: string, idType?: string, idNumber?: string, nin?: string, bvn?: string): Promise<User>;
    verifyKyc(idType: string, idNumber: string, fullName?: string): Promise<{
        valid: boolean;
        message: string;
        kycTier: string;
        verifiedName?: string;
    }>;
    findOne(id: string): Promise<User>;
    findByPhone(phone: string): Promise<User>;
    setTransactionPin(phone: string, pin: string): Promise<{
        success: boolean;
    }>;
    verifyTransactionPin(phone: string, pin: string): Promise<{
        isMatch: boolean;
    }>;
    updatePublicKey(userId: string, publicKeyBase64: string): Promise<{
        success: boolean;
    }>;
    private getPhoneVariants;
    lookupRecipientByPhone(rawPhone: string): Promise<{
        found: boolean;
        name?: string;
        role?: 'student' | 'vendor';
        phone?: string;
        message?: string;
    }>;
    transfer(senderPhone: string, recipientPhone: string, amount: number, pin: string): Promise<{
        success: boolean;
        message: string;
    }>;
}
