import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CardsService } from './cards.service';
import { CardsController } from './cards.controller';
import { Card } from './entities/card.entity';
import { Wallet } from '../wallets/entities/wallet.entity';
import { TagCryptoService } from '../transactions/crypto.service';

@Module({
  imports: [TypeOrmModule.forFeature([Card, Wallet])],
  controllers: [CardsController],
  providers: [CardsService, TagCryptoService],
  exports: [CardsService, TagCryptoService],
})
export class CardsModule {}
