import { JwtService } from '@nestjs/jwt';
import { Repository } from 'typeorm';
import { User } from '../users/entities/user.entity';
import { Merchant } from '../merchants/entities/merchant.entity';
import { EmailService } from './email.service';
export declare class AuthService {
    private readonly userRepository;
    private readonly merchantRepository;
    private readonly jwtService;
    private readonly emailService;
    constructor(userRepository: Repository<User>, merchantRepository: Repository<Merchant>, jwtService: JwtService, emailService: EmailService);
    private getIdentifierVariants;
    validateMerchant(identifier: string, passwordPlain: string, requestedRole?: string): Promise<any>;
    login(user: any): Promise<{
        [x: string]: any;
        accessToken: string;
    }>;
    sendOtp(target: string, role: string, emailAddress?: string, phoneNumber?: string): Promise<{
        success: boolean;
        message?: string;
        otpCode?: string;
    }>;
    verifyOtp(target: string, otp: string, role: string, phoneNumber?: string, emailAddress?: string): Promise<{
        success: boolean;
    }>;
    forgotPassword(target: string, role: string): Promise<{
        success: boolean;
    }>;
    resetPassword(target: string, otp: string, newPasswordPlain: string, role: string): Promise<{
        success: boolean;
    }>;
    issueOfflineAllowance(userId: string, deviceIntegrity?: {
        platform?: string;
        isRootedOrJailbroken?: boolean;
        isDebuggerOrHooked?: boolean;
        attestationProvider?: string;
        attestationToken?: string;
    }): Promise<{
        userId: string;
        maxOfflineTotal: number;
        maxPerTx: number;
        availableAtIssue: number;
        issuedAt: number;
        expiresAt: number;
        nonce: string;
        attestationStatus: string;
        serverSignature: string;
    }>;
}
