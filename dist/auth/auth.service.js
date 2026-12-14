"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AuthService = void 0;
const common_1 = require("@nestjs/common");
const jwt_1 = require("@nestjs/jwt");
const typeorm_1 = require("@nestjs/typeorm");
const typeorm_2 = require("typeorm");
const user_entity_1 = require("../users/entities/user.entity");
const merchant_entity_1 = require("../merchants/entities/merchant.entity");
const email_service_1 = require("./email.service");
const bcrypt = require("bcrypt");
const crypto = require("crypto");
let AuthService = class AuthService {
    constructor(userRepository, merchantRepository, jwtService, emailService) {
        this.userRepository = userRepository;
        this.merchantRepository = merchantRepository;
        this.jwtService = jwtService;
        this.emailService = emailService;
    }
    getIdentifierVariants(identifier) {
        const trimmed = (identifier || '').trim();
        if (!trimmed)
            return [];
        const variants = new Set([trimmed]);
        if (!trimmed.includes('@')) {
            const clean = trimmed.replace(/\D/g, '');
            if (clean)
                variants.add(clean);
            if (clean.startsWith('0') && clean.length === 11)
                variants.add(clean.slice(1));
            else if (clean.length === 10)
                variants.add(`0${clean}`);
        }
        return Array.from(variants);
    }
    async validateMerchant(identifier, passwordPlain, requestedRole) {
        const variants = this.getIdentifierVariants(identifier);
        const whereConditions = variants.flatMap((v) => [{ phone: v }, { email: v }]);
        if (whereConditions.length === 0) {
            throw new common_1.UnauthorizedException('Please enter your phone number or email.');
        }
        const checkMerchant = !requestedRole || requestedRole === 'merchant' || requestedRole === 'vendor';
        const checkCustomer = !requestedRole || requestedRole === 'customer' || requestedRole === 'student';
        if (checkMerchant) {
            const merchant = await this.merchantRepository.findOne({
                where: whereConditions,
            });
            if (merchant && merchant.passwordHash) {
                const isPasswordMatching = await bcrypt.compare(passwordPlain, merchant.passwordHash);
                if (isPasswordMatching) {
                    const result = { ...merchant };
                    delete result.passwordHash;
                    return { ...result, role: 'merchant' };
                }
            }
            if (requestedRole === 'merchant' || requestedRole === 'vendor') {
                throw new common_1.UnauthorizedException('Invalid Vendor POS phone/email or password.');
            }
        }
        if (checkCustomer) {
            const customer = await this.userRepository.findOne({
                where: whereConditions,
            });
            if (customer && customer.transactionPinHash) {
                const isPinMatching = await bcrypt.compare(passwordPlain, customer.transactionPinHash);
                if (isPinMatching) {
                    const result = { ...customer };
                    delete result.transactionPinHash;
                    return { ...result, role: 'customer' };
                }
            }
            if (requestedRole === 'customer' || requestedRole === 'student') {
                throw new common_1.UnauthorizedException('Invalid Student phone/email or 4-digit PIN.');
            }
        }
        throw new common_1.UnauthorizedException('Invalid email/phone number or passcode.');
    }
    async login(user) {
        const payload = {
            sub: user.id,
            phone: user.phone,
            email: user.email,
            name: user.name,
        };
        const isMerchant = user.role === 'merchant';
        return {
            accessToken: this.jwtService.sign(payload),
            [isMerchant ? 'merchant' : 'customer']: user,
        };
    }
    async sendOtp(target, role, emailAddress, phoneNumber) {
        const otpCode = crypto.randomInt(100000, 999999).toString();
        const otpExpiry = new Date(Date.now() + 5 * 60000);
        console.log(target);
        console.log(role);
        console.log(emailAddress);
        console.log(phoneNumber);
        const isEmail = target.includes('@') || (emailAddress && emailAddress.includes('@'));
        const targetEmail = isEmail ? (target.includes('@') ? target : emailAddress) : emailAddress;
        const targetPhone = phoneNumber || (isEmail ? '' : target);
        let userName = 'User';
        if (role === 'customer') {
            const searchConditions = [{ phone: target }, { email: target }];
            if (targetPhone)
                searchConditions.push({ phone: targetPhone });
            if (targetEmail)
                searchConditions.push({ email: targetEmail });
            let user = await this.userRepository.findOne({
                where: searchConditions,
            });
            if (!user) {
                user = this.userRepository.create({
                    name: 'Pending Customer',
                    phone: targetPhone || (target.includes('@') ? '' : target),
                    email: targetEmail || (target.includes('@') ? target : ''),
                    balance: 0,
                });
            }
            else {
                if (targetEmail && !user.email)
                    user.email = targetEmail;
                if (targetPhone && !user.phone)
                    user.phone = targetPhone;
            }
            user.otpCode = otpCode;
            user.otpExpiry = otpExpiry;
            userName = user.name || 'Pending Customer';
            await this.userRepository.save(user);
        }
        else {
            const searchConditions = [{ phone: target }, { email: target }];
            if (targetPhone)
                searchConditions.push({ phone: targetPhone });
            if (targetEmail)
                searchConditions.push({ email: targetEmail });
            let merchant = await this.merchantRepository.findOne({
                where: searchConditions,
            });
            if (!merchant) {
                merchant = this.merchantRepository.create({
                    name: 'Pending Merchant',
                    phone: targetPhone || (target.includes('@') ? '' : target),
                    email: targetEmail || (target.includes('@') ? target : ''),
                    passwordHash: 'pending',
                    balance: 0,
                });
            }
            else {
                if (targetEmail && !merchant.email)
                    merchant.email = targetEmail;
                if (targetPhone && !merchant.phone)
                    merchant.phone = targetPhone;
            }
            merchant.otpCode = otpCode;
            merchant.otpExpiry = otpExpiry;
            userName = merchant.name || 'Pending Merchant';
            await this.merchantRepository.save(merchant);
        }
        const displayTarget = targetPhone || target || targetEmail || 'unknown';
        console.log(`\n========================================================`);
        console.log(`⚡ [EAZYPAY FINTECH OTP GENERATED]`);
        console.log(`🎯 Recipient Target : ${displayTarget}`);
        console.log(`👤 User / Role      : ${userName} (${role})`);
        console.log(`🔑 SECURE OTP CODE  : >>> ${otpCode} <<<`);
        console.log(`⏱️ Expiry Time      : 5 minutes (${otpExpiry.toLocaleTimeString()})`);
        console.log(`========================================================\n`);
        if (targetEmail || isEmail) {
            const recipient = targetEmail || target;
            this.emailService
                .sendOtpEmail(recipient, otpCode, userName)
                .catch((err) => console.error(`[OTP EMAIL ASYNC ERROR] ${recipient}:`, err?.message || err));
        }
        return {
            success: true,
            message: `OTP sent successfully. [DEV OTP: ${otpCode}]`,
            otpCode,
        };
    }
    async verifyOtp(target, otp, role, phoneNumber, emailAddress) {
        const cleanOtp = (otp || '').trim();
        if (!cleanOtp || cleanOtp.length !== 6) {
            throw new common_1.BadRequestException('OTP code must be 6 digits.');
        }
        const searchConditions = [];
        if (target) {
            searchConditions.push({ phone: target }, { email: target });
        }
        if (phoneNumber)
            searchConditions.push({ phone: phoneNumber });
        if (emailAddress)
            searchConditions.push({ email: emailAddress });
        if (searchConditions.length === 0) {
            throw new common_1.BadRequestException('Phone number or email is required to verify OTP.');
        }
        if (role === 'customer') {
            const user = await this.userRepository.findOne({
                where: searchConditions,
            });
            if (!user)
                throw new common_1.NotFoundException('User not found.');
            if (!user.otpCode ||
                user.otpCode !== cleanOtp ||
                !user.otpExpiry ||
                user.otpExpiry < new Date()) {
                throw new common_1.BadRequestException('Invalid or expired OTP code.');
            }
            user.isPhoneVerified = true;
            user.isEmailVerified = true;
            user.otpCode = null;
            user.otpExpiry = null;
            await this.userRepository.save(user);
        }
        else {
            const merchant = await this.merchantRepository.findOne({
                where: searchConditions,
            });
            if (!merchant)
                throw new common_1.NotFoundException('Merchant not found.');
            if (!merchant.otpCode ||
                merchant.otpCode !== cleanOtp ||
                !merchant.otpExpiry ||
                merchant.otpExpiry < new Date()) {
                throw new common_1.BadRequestException('Invalid or expired OTP code.');
            }
            merchant.isPhoneVerified = true;
            merchant.isEmailVerified = true;
            merchant.otpCode = null;
            merchant.otpExpiry = null;
            await this.merchantRepository.save(merchant);
        }
        return { success: true };
    }
    async forgotPassword(target, role) {
        return await this.sendOtp(target, role);
    }
    async resetPassword(target, otp, newPasswordPlain, role) {
        await this.verifyOtp(target, otp, role);
        const saltRounds = 10;
        const passwordHash = await bcrypt.hash(newPasswordPlain, saltRounds);
        if (role === 'merchant') {
            const merchant = await this.merchantRepository.findOne({
                where: [{ phone: target }, { email: target }],
            });
            if (!merchant)
                throw new common_1.NotFoundException('Merchant not found.');
            merchant.passwordHash = passwordHash;
            await this.merchantRepository.save(merchant);
        }
        else {
            const user = await this.userRepository.findOne({
                where: [{ phone: target }, { email: target }],
            });
            if (!user)
                throw new common_1.NotFoundException('User not found.');
            user.transactionPinHash = passwordHash;
            await this.userRepository.save(user);
        }
        return { success: true };
    }
    async issueOfflineAllowance(userId, deviceIntegrity) {
        const user = await this.userRepository.findOne({ where: { id: userId } });
        if (!user) {
            throw new common_1.NotFoundException('Customer account not found.');
        }
        if (user.isLockedOut) {
            throw new common_1.UnauthorizedException('Account is currently frozen for security review. Offline spending is disabled.');
        }
        if (deviceIntegrity?.isRootedOrJailbroken || deviceIntegrity?.isDebuggerOrHooked) {
            console.error(`🚨 [SECURITY ALERT] Blocked offline allowance for compromised device (user ${user.id}, platform=${deviceIntegrity.platform})`);
            throw new common_1.UnauthorizedException('Offline spending is disabled on rooted, jailbroken, or instrumented devices.');
        }
        const provider = deviceIntegrity?.attestationProvider || 'dev_fallback';
        const requireHardwareAttest = process.env.REQUIRE_HARDWARE_ATTESTATION === 'true';
        if (requireHardwareAttest && provider === 'dev_fallback') {
            throw new common_1.UnauthorizedException('Hardware device attestation (Play Integrity / App Attest) is required in production.');
        }
        console.log(`🛡️  [DEVICE ATTESTATION] User=${user.id} Provider=${provider} Platform=${deviceIntegrity?.platform || 'unknown'}`);
        const maxOfflineTotal = 5000;
        const maxPerTx = 2000;
        const currentBalance = Math.max(0, Number(user.balance) || 0);
        const availableAtIssue = Number(Math.min(currentBalance, maxOfflineTotal).toFixed(2));
        const issuedAt = Date.now();
        const expiresAt = issuedAt + 24 * 60 * 60 * 1000;
        const nonce = crypto.randomBytes(8).toString('hex');
        const secret = process.env.OFFLINE_ALLOWANCE_SECRET ||
            process.env.JWT_SECRET ||
            'EAZYPAY_OFFLINE_CERT_SECRET_2026';
        const canonical = `${user.id}|${maxOfflineTotal}|${maxPerTx}|${availableAtIssue}|${issuedAt}|${expiresAt}|${nonce}`;
        const serverSignature = crypto
            .createHmac('sha256', secret)
            .update(canonical)
            .digest('base64');
        return {
            userId: user.id,
            maxOfflineTotal,
            maxPerTx,
            availableAtIssue,
            issuedAt,
            expiresAt,
            nonce,
            attestationStatus: provider === 'dev_fallback' ? 'DEV_VERIFIED' : 'HARDWARE_ATTESTED',
            serverSignature,
        };
    }
};
exports.AuthService = AuthService;
exports.AuthService = AuthService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, typeorm_1.InjectRepository)(user_entity_1.User)),
    __param(1, (0, typeorm_1.InjectRepository)(merchant_entity_1.Merchant)),
    __metadata("design:paramtypes", [typeorm_2.Repository,
        typeorm_2.Repository,
        jwt_1.JwtService,
        email_service_1.EmailService])
], AuthService);
//# sourceMappingURL=auth.service.js.map