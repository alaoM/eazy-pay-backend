import { Controller, Post, Body, HttpCode, HttpStatus, UseGuards, Request } from '@nestjs/common';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './jwt-auth.guard';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) { }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body('phone') phone?: string,
    @Body('email') email?: string,
    @Body('password') passwordPlain?: string,
    @Body('role') role?: string,
  ) {
    const identifier = email || phone || '';
    const validatedAccount = await this.authService.validateMerchant(
      identifier,
      passwordPlain || '',
      role,
    );
    return await this.authService.login(validatedAccount);
  }

  @Post('send-otp')
  @HttpCode(HttpStatus.OK)
  async sendOtp(
    @Body('phone') phone?: string,
    @Body('email') email?: string,
    @Body('target') targetInput?: string,
    @Body('role') role: string = 'customer',
  ) {
    const target = targetInput || phone || email || '';
    console.log(target)
    return await this.authService.sendOtp(target, role, email, phone);
  }

  @Post('verify-otp')
  @HttpCode(HttpStatus.OK)
  async verifyOtp(
    @Body('phone') phone?: string,
    @Body('email') email?: string,
    @Body('target') targetInput?: string,
    @Body('otp') otp: string = '',
    @Body('role') role: string = 'customer',
  ) {
    const target = targetInput || phone || email || '';
    return await this.authService.verifyOtp(target, otp, role, phone, email);
  }

  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  async forgotPassword(
    @Body('phone') phone?: string,
    @Body('email') email?: string,
    @Body('target') targetInput?: string,
    @Body('role') role: string = 'customer',
  ) {
    const target = email || targetInput || phone || '';
    return await this.authService.forgotPassword(target, role);
  }

  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  async resetPassword(
    @Body('phone') phone?: string,
    @Body('email') email?: string,
    @Body('target') targetInput?: string,
    @Body('otp') otp: string = '',
    @Body('newPassword') newPasswordPlain: string = '',
    @Body('role') role: string = 'customer',
  ) {
    const target = email || targetInput || phone || '';
    return await this.authService.resetPassword(
      target,
      otp,
      newPasswordPlain,
      role,
    );
  }

  @Post('offline-allowance')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async getOfflineAllowance(
    @Request() req: any,
    @Body('deviceIntegrity') deviceIntegrity?: any,
  ) {
    const userId = req.user.id || req.user.sub;
    return await this.authService.issueOfflineAllowance(userId, deviceIntegrity);
  }
}
