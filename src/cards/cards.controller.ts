import {
  Controller,
  Post,
  Patch,
  Get,
  Body,
  Param,
  UseGuards,
  Request,
} from '@nestjs/common';
import { CardsService } from './cards.service';
import { CardStatus } from './entities/card.entity';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@Controller('cards')
export class CardsController {
  constructor(private readonly cardsService: CardsService) {}

  @Post('bind')
  @UseGuards(JwtAuthGuard)
  async bindCard(
    @Request() req: any,
    @Body('uid') uid: string,
    @Body('pinThreshold') pinThreshold?: number,
  ) {
    const userId = req.user.id || req.user.sub;
    return await this.cardsService.bindCard(userId, uid, pinThreshold);
  }

  @Patch(':id/status')
  @UseGuards(JwtAuthGuard)
  async updateStatus(
    @Request() req: any,
    @Param('id') id: string,
    @Body('status') status: CardStatus,
  ) {
    const userId = req.user.id || req.user.sub;
    return await this.cardsService.updateCardStatus(userId, id, status);
  }

  @Get()
  @UseGuards(JwtAuthGuard)
  async listUserCards(@Request() req: any) {
    const userId = req.user.id || req.user.sub;
    return await this.cardsService.listCardsByWallet(userId);
  }
}
