import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Subscription } from './subscription.entity';

/** A pause ends before the reactivation date begins. */
@Entity('subscription_pauses')
@Index('UQ_subscription_pauses_open', ['subscriptionId'], {
  unique: true,
  where: '"resumed_on" IS NULL',
})
export class SubscriptionPause {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column('uuid', { name: 'subscription_id' })
  subscriptionId!: string;

  @Column('date', { name: 'paused_from' })
  pausedFrom!: string;

  @Column('date', { name: 'resumed_on', nullable: true })
  resumedOn!: string | null;

  @ManyToOne(() => Subscription, (subscription) => subscription.pauses, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'subscription_id' })
  subscription!: Subscription;
}
