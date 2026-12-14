import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  Index,
} from 'typeorm';

export type TransactionType = 'TOP_UP' | 'PURCHASE' | 'QR_PURCHASE' | 'REFUND' | 'WITHDRAWAL';
export type TransactionStatus = 'PENDING' | 'SUCCESS' | 'FAILED';

@Entity('transactions')
export class Transaction {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 128, nullable: true })
  idempotencyKey: string;

  @Column({ type: 'text', default: 'PURCHASE' })
  type: TransactionType;

  @Column({ type: 'text', default: 'SUCCESS' })
  status: TransactionStatus;

  @Column('double')
  amount: number;

  @Column('double', { default: 0.0 })
  fee: number;

  @Index()
  @Column({ type: 'text', nullable: true })
  senderWalletId: string;

  @Index()
  @Column({ type: 'text', nullable: true })
  receiverWalletId: string;

  @Index()
  @Column({ type: 'text', nullable: true })
  cardId: string;

  @Column({ type: 'integer', nullable: true })
  hardwareCounter: number;

  // Backward-compatible fields
  @Column({ type: 'text', nullable: true })
  customerId: string;

  @Column({ type: 'text', nullable: true })
  vendorId: string;

  @Column({ type: 'integer', nullable: true })
  nonce: number;

  @Column('bigint', { nullable: true })
  timestamp: number;

  @Column({ type: 'text', nullable: true })
  signature: string;

  @Column({ type: 'text', nullable: true })
  failureReason: string;

  @CreateDateColumn()
  syncedAt: Date;
}
