import {
  Controller,
  Post,
  Get,
  Body,
  Param,
  Headers,
  UseGuards,
  Request,
} from '@nestjs/common';
import { TransactionsService, ChargePaymentDto, ChargeQrPaymentDto, PayMerchantQrDto } from './transactions.service';
import { SyncTransactionDto } from './dto/sync-transaction.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Transaction } from './entities/transaction.entity';

@Controller('transactions')
export class TransactionsController {
  constructor(private readonly transactionsService: TransactionsService) {}

  @Post('charge')
  @UseGuards(JwtAuthGuard)
  async chargePayment(
    @Request() req: any,
    @Headers('idempotency-key') idempotencyKey: string,
    @Body() dto: ChargePaymentDto,
  ) {
    const merchantId = req.user.id || req.user.sub;
    return await this.transactionsService.chargePayment(
      merchantId,
      dto,
      idempotencyKey,
    );
  }

  @Post('charge-qr')
  @UseGuards(JwtAuthGuard)
  async chargeQrPayment(
    @Request() req: any,
    @Headers('idempotency-key') idempotencyKey: string,
    @Body() dto: ChargeQrPaymentDto,
  ) {
    const merchantId = req.user.id || req.user.sub;
    return await this.transactionsService.chargeQrPayment(
      merchantId,
      dto,
      idempotencyKey,
    );
  }

  @Post('pay-merchant-qr')
  @UseGuards(JwtAuthGuard)
  async payMerchantQr(
    @Request() req: any,
    @Headers('idempotency-key') idempotencyKey: string,
    @Body() dto: PayMerchantQrDto,
  ) {
    const customerId = req.user.id || req.user.sub;
    return await this.transactionsService.payMerchantQr(
      customerId,
      dto,
      idempotencyKey,
    );
  }

  @Post('sync')
  @UseGuards(JwtAuthGuard)
  async syncBatch(
    @Body('transactions') transactions: SyncTransactionDto[],
  ): Promise<any[]> {
    return await this.transactionsService.syncBatch(transactions || []);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  async getMyTransactions(@Request() req: any): Promise<any[]> {
    const accountId = req.user.id || req.user.sub;
    return await this.transactionsService.findForAccount(accountId);
  }

  @Get('status/:ref')
  async getInvoiceStatus(@Param('ref') ref: string) {
    return await this.transactionsService.getInvoiceStatus(ref);
  }

  @Get()
  async findAll(): Promise<Transaction[]> {
    return await this.transactionsService.findAll();
  }
}
