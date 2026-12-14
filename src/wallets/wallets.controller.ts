import {
  Controller,
  Post,
  Get,
  Body,
  Headers,
  UseGuards,
  Request,
} from '@nestjs/common';
import { WalletsService } from './wallets.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@Controller('wallets')
export class WalletsController {
  constructor(private readonly walletsService: WalletsService) {}

  @Get('balance')
  @UseGuards(JwtAuthGuard)
  async getBalance(@Request() req: any) {
    const userId = req.user.id || req.user.sub;
    return await this.walletsService.getOrCreateWallet(userId);
  }

  @Post('top-up')
  @UseGuards(JwtAuthGuard)
  async topUp(
    @Request() req: any,
    @Body('amount') amount: number,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    const userId = req.user.id || req.user.sub;
    return await this.walletsService.topUp(userId, amount, idempotencyKey);
  }
}
