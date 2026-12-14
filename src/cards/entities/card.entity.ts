import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

export type CardStatus = 'ACTIVE' | 'FROZEN' | 'LOST' | 'REVOKED';

@Entity('cards')
export class Card {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ type: 'text' })
  walletId: string;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 14 })
  uid: string; // 7-byte hex string (e.g. '04A1B2C3D4E5F6')

  @Column({ type: 'text', default: 'ACTIVE' })
  status: CardStatus;

  @Column({ type: 'integer', default: 0 })
  lastTapCounter: number;

  @Column({ type: 'text' })
  secretSeed: string; // Unique card HMAC seed

  @Column('double', { default: 5000.0 })
  pinThreshold: number; // Transactions above this amount require PIN

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
