import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToOne,
  PrimaryColumn,
} from 'typeorm';
import { Transaction } from '../../transactions/entities/transaction.entity';
import { Subscription } from './subscription.entity';

/** The composite key gives every cycle a stable receipt for retries. */
@Entity('subscription_charges')
export class SubscriptionCharge {
  @PrimaryColumn('uuid', {
    name: 'subscription_id',
    primaryKeyConstraintName: 'PK_subscription_charges',
  })
  subscriptionId!: string;

  @PrimaryColumn('date', {
    name: 'scheduled_date',
    primaryKeyConstraintName: 'PK_subscription_charges',
  })
  scheduledDate!: string;

  @Column('timestamptz', { name: 'confirmed_at' })
  confirmedAt!: Date;

  @Column('uuid', { name: 'transaction_id' })
  transactionId!: string;

  @ManyToOne(() => Subscription, (subscription) => subscription.charges, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'subscription_id' })
  subscription!: Subscription;

  @OneToOne(() => Transaction, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'transaction_id' })
  transaction!: Transaction;
}
