import {
  Injectable,
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Card, CardStatus } from './entities/card.entity';
import { Wallet } from '../wallets/entities/wallet.entity';
import { User } from '../users/entities/user.entity';
import { TagCryptoService } from '../transactions/crypto.service';

@Injectable()
export class CardsService {
  constructor(
    @InjectRepository(Card)
    private readonly cardRepository: Repository<Card>,
    @InjectRepository(Wallet)
    private readonly walletRepository: Repository<Wallet>,
    private readonly tagCryptoService: TagCryptoService,
  ) {}

  async bindCard(
    userId: string,
    rawUid: string,
    pinThreshold = 5000.0,
  ): Promise<{
    cardId: string;
    uid: string;
    provisioningPayload: {
      tokenHex: string;
      pwdHex: string;
      packHex: string;
      issuedAt: number;
    };
  }> {
    const uid = rawUid.replace(/[^a-fA-F0-9]/g, '').toUpperCase();
    if (uid.length !== 14) {
      throw new BadRequestException(
        'NTAG213 UID must be exactly 7 hex bytes (14 hexadecimal characters).',
      );
    }

    // 1. Check if card is currently bound and ACTIVE
    const existing = await this.cardRepository.findOne({ where: { uid } });
    if (existing && existing.status === 'ACTIVE') {
      throw new ConflictException(
        'This NFC card is already bound to an active wallet.',
      );
    }

    // 2. Fetch or create customer wallet (sync initial balance from User record so funded accounts work immediately)
    let wallet = await this.walletRepository.findOne({ where: { userId } });
    const userRecord = await this.walletRepository.manager.findOne(User, {
      where: { id: userId },
    });
    const userBalance = Number(userRecord?.balance || 0);
    if (!wallet) {
      wallet = this.walletRepository.create({
        userId,
        balance: userBalance,
        currency: 'NGN',
      });
      wallet = await this.walletRepository.save(wallet);
    } else if (userBalance > Number(wallet.balance)) {
      wallet.balance = userBalance;
      wallet = await this.walletRepository.save(wallet);
    }

    // 3. Derive unique card seed and crypto payload
    const cardSecret = this.tagCryptoService.deriveCardSecret(uid);
    const { issuedAt, tokenHex } = this.tagCryptoService.generateCardToken(
      uid,
      cardSecret,
    );
    const { pwdHex, packHex } = this.tagCryptoService.generateNtagPassword(
      uid,
      cardSecret,
    );

    // 4. Save or update card in database
    let card = existing;
    if (card) {
      card.walletId = wallet.id;
      card.status = 'ACTIVE';
      card.secretSeed = cardSecret;
      card.lastTapCounter = 0;
      card.pinThreshold = pinThreshold;
    } else {
      card = this.cardRepository.create({
        uid,
        walletId: wallet.id,
        status: 'ACTIVE',
        secretSeed: cardSecret,
        lastTapCounter: 0,
        pinThreshold,
      });
    }

    const savedCard = await this.cardRepository.save(card);

    return {
      cardId: savedCard.id,
      uid,
      provisioningPayload: {
        tokenHex,
        pwdHex,
        packHex,
        issuedAt,
      },
    };
  }

  async updateCardStatus(
    userId: string,
    cardId: string,
    newStatus: CardStatus,
  ): Promise<Card> {
    const card = await this.cardRepository.findOne({ where: { id: cardId } });
    if (!card) {
      throw new NotFoundException(`Card with ID ${cardId} not found.`);
    }

    // Ensure wallet belongs to user
    const wallet = await this.walletRepository.findOne({
      where: { id: card.walletId },
    });
    if (!wallet || wallet.userId !== userId) {
      throw new BadRequestException('You do not have authorization to manage this card.');
    }

    card.status = newStatus;
    return await this.cardRepository.save(card);
  }

  async listCardsByWallet(userId: string): Promise<Card[]> {
    const wallet = await this.walletRepository.findOne({ where: { userId } });
    if (!wallet) return [];
    return await this.cardRepository.find({ where: { walletId: wallet.id } });
  }

  async findByUid(uid: string): Promise<Card | null> {
    return await this.cardRepository.findOne({
      where: { uid: uid.replace(/[^a-fA-F0-9]/g, '').toUpperCase() },
    });
  }
}
