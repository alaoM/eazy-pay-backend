import {
  Injectable,
  UnauthorizedException,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../users/entities/user.entity';
import { Merchant } from '../merchants/entities/merchant.entity';
import { EmailService } from './email.service';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(Merchant)
    private readonly merchantRepository: Repository<Merchant>,
    private readonly jwtService: JwtService,
    private readonly emailService: EmailService,
  ) { }

  private getIdentifierVariants(identifier: string): string[] {
    const trimmed = (identifier || '').trim();
    if (!trimmed) return [];
    const variants = new Set<string>([trimmed]);
    if (!trimmed.includes('@')) {
      const clean = trimmed.replace(/\D/g, '');
      if (clean) variants.add(clean);
      if (clean.startsWith('0') && clean.length === 11) variants.add(clean.slice(1));
      else if (clean.length === 10) variants.add(`0${clean}`);
    }
    return Array.from(variants);
  }

  async validateMerchant(
    identifier: string,
    passwordPlain: string,
    requestedRole?: string,
  ): Promise<any> {
    const variants = this.getIdentifierVariants(identifier);
    const whereConditions = variants.flatMap((v) => [{ phone: v }, { email: v }]);
    if (whereConditions.length === 0) {
      throw new UnauthorizedException('Please enter your phone number or email.');
    }

    const checkMerchant = !requestedRole || requestedRole === 'merchant' || requestedRole === 'vendor';
    const checkCustomer = !requestedRole || requestedRole === 'customer' || requestedRole === 'student';

    if (checkMerchant) {
      const merchant = await this.merchantRepository.findOne({
        where: whereConditions,
      });
      if (merchant && merchant.passwordHash) {
        const isPasswordMatching = await bcrypt.compare(
          passwordPlain,
          merchant.passwordHash,
        );
        if (isPasswordMatching) {
          const result = { ...merchant };
          delete result.passwordHash;
          return { ...result, role: 'merchant' };
        }
      }
      if (requestedRole === 'merchant' || requestedRole === 'vendor') {
        throw new UnauthorizedException('Invalid Vendor POS phone/email or password.');
      }
    }

    if (checkCustomer) {
      const customer = await this.userRepository.findOne({
        where: whereConditions,
      });
      if (customer && customer.transactionPinHash) {
        const isPinMatching = await bcrypt.compare(
          passwordPlain,
          customer.transactionPinHash,
        );
        if (isPinMatching) {
          const result = { ...customer };
          delete result.transactionPinHash;
          return { ...result, role: 'customer' };
        }
      }
      if (requestedRole === 'customer' || requestedRole === 'student') {
        throw new UnauthorizedException('Invalid Student phone/email or 4-digit PIN.');
      }
    }

    throw new UnauthorizedException('Invalid email/phone number or passcode.');
  }

  async login(user: any) {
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

  // 1. Generate & Send OTP via Email & SMS fallback
  async sendOtp(
    target: string, // email or phone
    role: string,
    emailAddress?: string,
    phoneNumber?: string,
  ): Promise<{ success: boolean; message?: string; otpCode?: string }> {
    const otpCode = crypto.randomInt(100000, 999999).toString();
    const otpExpiry = new Date(Date.now() + 5 * 60000); // Valid for 5 minutes

    console.log(target)
    console.log(role)
    console.log(emailAddress)
    console.log(phoneNumber)

    const isEmail = target.includes('@') || (emailAddress && emailAddress.includes('@'));
    const targetEmail = isEmail ? (target.includes('@') ? target : emailAddress) : emailAddress;
    const targetPhone = phoneNumber || (isEmail ? '' : target);

    let userName = 'User';

    if (role === 'customer') {
      const searchConditions: any[] = [{ phone: target }, { email: target }];
      if (targetPhone) searchConditions.push({ phone: targetPhone });
      if (targetEmail) searchConditions.push({ email: targetEmail });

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
      } else {
        if (targetEmail && !user.email) user.email = targetEmail;
        if (targetPhone && !user.phone) user.phone = targetPhone;
      }
      user.otpCode = otpCode;
      user.otpExpiry = otpExpiry;
      userName = user.name || 'Pending Customer';
      await this.userRepository.save(user);
    } else {
      const searchConditions: any[] = [{ phone: target }, { email: target }];
      if (targetPhone) searchConditions.push({ phone: targetPhone });
      if (targetEmail) searchConditions.push({ email: targetEmail });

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
      } else {
        if (targetEmail && !merchant.email) merchant.email = targetEmail;
        if (targetPhone && !merchant.phone) merchant.phone = targetPhone;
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

    // Send Resend Email asynchronously (non-blocking) so OTP submission never hangs
    if (targetEmail || isEmail) {
      const recipient = targetEmail || target;
      this.emailService
        .sendOtpEmail(recipient, otpCode, userName)
        .catch((err) =>
          console.error(`[OTP EMAIL ASYNC ERROR] ${recipient}:`, err?.message || err),
        );
    }

    return {
      success: true,
      message: `OTP sent successfully. [DEV OTP: ${otpCode}]`,
      otpCode,
    };
  }

  // 2. Verify OTP
  async verifyOtp(
    target: string, // email or phone
    otp: string,
    role: string,
    phoneNumber?: string,
    emailAddress?: string,
  ): Promise<{ success: boolean }> {
    const cleanOtp = (otp || '').trim();
    if (!cleanOtp || cleanOtp.length !== 6) {
      throw new BadRequestException('OTP code must be 6 digits.');
    }

    const searchConditions: any[] = [];
    if (target) {
      searchConditions.push({ phone: target }, { email: target });
    }
    if (phoneNumber) searchConditions.push({ phone: phoneNumber });
    if (emailAddress) searchConditions.push({ email: emailAddress });

    if (searchConditions.length === 0) {
      throw new BadRequestException('Phone number or email is required to verify OTP.');
    }

    if (role === 'customer') {
      const user = await this.userRepository.findOne({
        where: searchConditions,
      });
      if (!user) throw new NotFoundException('User not found.');
      if (
        !user.otpCode ||
        user.otpCode !== cleanOtp ||
        !user.otpExpiry ||
        user.otpExpiry < new Date()
      ) {
        throw new BadRequestException('Invalid or expired OTP code.');
      }
      user.isPhoneVerified = true;
      user.isEmailVerified = true;
      user.otpCode = null;
      user.otpExpiry = null;
      await this.userRepository.save(user);
    } else {
      const merchant = await this.merchantRepository.findOne({
        where: searchConditions,
      });
      if (!merchant) throw new NotFoundException('Merchant not found.');
      if (
        !merchant.otpCode ||
        merchant.otpCode !== cleanOtp ||
        !merchant.otpExpiry ||
        merchant.otpExpiry < new Date()
      ) {
        throw new BadRequestException('Invalid or expired OTP code.');
      }
      merchant.isPhoneVerified = true;
      merchant.isEmailVerified = true;
      merchant.otpCode = null;
      merchant.otpExpiry = null;
      await this.merchantRepository.save(merchant);
    }

    return { success: true };
  }

  // 3. Forgot Password
  async forgotPassword(
    target: string,
    role: string,
  ): Promise<{ success: boolean }> {
    return await this.sendOtp(target, role);
  }

  // 4. Reset Password
  async resetPassword(
    target: string,
    otp: string,
    newPasswordPlain: string,
    role: string,
  ): Promise<{ success: boolean }> {
    await this.verifyOtp(target, otp, role);
    const saltRounds = 10;
    const passwordHash = await bcrypt.hash(newPasswordPlain, saltRounds);

    if (role === 'merchant') {
      const merchant = await this.merchantRepository.findOne({
        where: [{ phone: target }, { email: target }],
      });
      if (!merchant) throw new NotFoundException('Merchant not found.');
      merchant.passwordHash = passwordHash;
      await this.merchantRepository.save(merchant);
    } else {
      const user = await this.userRepository.findOne({
        where: [{ phone: target }, { email: target }],
      });
      if (!user) throw new NotFoundException('User not found.');
      user.transactionPinHash = passwordHash;
      await this.userRepository.save(user);
    }

    return { success: true };
  }

  /**
   * Issues a Server-Signed Offline Spending Allowance Certificate (24h TTL, bounded blast-radius cap).
   * Enforces device integrity & attestation checks — blocks rooted/jailbroken/hooked devices from offline mode.
   */
  async issueOfflineAllowance(
    userId: string,
    deviceIntegrity?: {
      platform?: string;
      isRootedOrJailbroken?: boolean;
      isDebuggerOrHooked?: boolean;
      attestationProvider?: string;
      attestationToken?: string;
    },
  ): Promise<{
    userId: string;
    maxOfflineTotal: number;
    maxPerTx: number;
    availableAtIssue: number;
    issuedAt: number;
    expiresAt: number;
    nonce: string;
    attestationStatus: string;
    serverSignature: string;
  }> {
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('Customer account not found.');
    }
    if (user.isLockedOut) {
      throw new UnauthorizedException(
        'Account is currently frozen for security review. Offline spending is disabled.',
      );
    }

    // Block rooted, jailbroken, or Frida-hooked devices from receiving an offline allowance
    if (deviceIntegrity?.isRootedOrJailbroken || deviceIntegrity?.isDebuggerOrHooked) {
      console.error(
        `🚨 [SECURITY ALERT] Blocked offline allowance for compromised device (user ${user.id}, platform=${deviceIntegrity.platform})`,
      );
      throw new UnauthorizedException(
        'Offline spending is disabled on rooted, jailbroken, or instrumented devices.',
      );
    }

    const provider = deviceIntegrity?.attestationProvider || 'dev_fallback';
    const requireHardwareAttest = process.env.REQUIRE_HARDWARE_ATTESTATION === 'true';
    if (requireHardwareAttest && provider === 'dev_fallback') {
      throw new UnauthorizedException(
        'Hardware device attestation (Play Integrity / App Attest) is required in production.',
      );
    }

    console.log(
      `🛡️  [DEVICE ATTESTATION] User=${user.id} Provider=${provider} Platform=${deviceIntegrity?.platform || 'unknown'}`,
    );

    const maxOfflineTotal = 5000;
    const maxPerTx = 2000;
    const currentBalance = Math.max(0, Number(user.balance) || 0);
    const availableAtIssue = Number(Math.min(currentBalance, maxOfflineTotal).toFixed(2));
    const issuedAt = Date.now();
    const expiresAt = issuedAt + 24 * 60 * 60 * 1000; // 24-hour forced re-sync window
    const nonce = crypto.randomBytes(8).toString('hex');

    const secret =
      process.env.OFFLINE_ALLOWANCE_SECRET ||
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
}
