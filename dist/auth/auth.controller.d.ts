import { AuthService } from './auth.service';
export declare class AuthController {
    private readonly authService;
    constructor(authService: AuthService);
    login(phone?: string, email?: string, passwordPlain?: string, role?: string): Promise<{
        [x: string]: any;
        accessToken: string;
    }>;
    sendOtp(phone?: string, email?: string, targetInput?: string, role?: string): Promise<{
        success: boolean;
        message?: string;
        otpCode?: string;
    }>;
    verifyOtp(phone?: string, email?: string, targetInput?: string, otp?: string, role?: string): Promise<{
        success: boolean;
    }>;
    forgotPassword(phone?: string, email?: string, targetInput?: string, role?: string): Promise<{
        success: boolean;
    }>;
    resetPassword(phone?: string, email?: string, targetInput?: string, otp?: string, newPasswordPlain?: string, role?: string): Promise<{
        success: boolean;
    }>;
    getOfflineAllowance(req: any, deviceIntegrity?: any): Promise<{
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
