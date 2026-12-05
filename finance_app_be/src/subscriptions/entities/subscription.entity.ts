import Decimal from 'decimal.js';
import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { AccountCurrency } from '../../accounts/enum/account-currency';
import { Account } from '../../accounts/entities/account.entity';
import { Category } from '../../categories/entities/category.entity';
import { DecimalTransformer } from '../../common/transformers/decimal.transformers';
import { User } from '../../users/entities/user.entity';
import type { SubscriptionFrequency } from '../subscription-frequency';
import { SubscriptionCharge } from './subscription-charge.entity';
import { SubscriptionPause } from './subscription-pause.entity';

export const SUBSCRIPTION_NAME_UNIQUE = 'UQ_subscriptions_user_normalized_name';

@Entity('subscriptions')
@Index('IDX_subscriptions_user_next_charge', ['userId', 'nextChargeDate'])
// PostgreSQL enforces uniqueness on user_id + lower(btrim(name)).
// The migration owns the index so concurrent writes share the same rule.
@Index(SUBSCRIPTION_NAME_UNIQUE, { synchronize: false })
@Check('CHK_subscriptions_positive_amount', '"amount" > 0')
@Check('CHK_subscriptions_frequency', "\"frequency\" IN ('monthly', 'yearly')")
@Check('CHK_subscriptions_currency', "\"currency\" IN ('COP', 'USD')")
export class Subscription {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column('uuid', { name: 'user_id' })
  userId!: string;

  @Column('varchar', { length: 100 })
  name!: string;

  @Column('numeric', {
    precision: 15,
    scale: 2,
    transformer: new DecimalTransformer(),
  })
  amount!: Decimal;

  @Column('varchar', { length: 3 })
  currency!: AccountCurrency;

  @Column('varchar', { length: 7 })
  frequency!: SubscriptionFrequency;

  // Recurrence anchor used to calculate each scheduled day.
  @Column('date', { name: 'next_charge_date' })
  nextChargeDate!: string;

  @Column('uuid', { name: 'account_id' })
  accountId!: string;

  @Column('uuid', { name: 'category_id' })
  categoryId!: string;

  @Column('boolean', { name: 'is_active', default: true })
  isActive!: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;

  @ManyToOne(() => User, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'user_id',
    foreignKeyConstraintName: 'FK_subscriptions_user',
  })
  user!: User;

  @ManyToOne(() => Account, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'account_id',
    foreignKeyConstraintName: 'FK_subscriptions_account',
  })
  account!: Account;

  @ManyToOne(() => Category, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'category_id',
    foreignKeyConstraintName: 'FK_subscriptions_category',
  })
  category!: Category;

  @OneToMany(() => SubscriptionCharge, (charge) => charge.subscription)
  charges!: SubscriptionCharge[];

  @OneToMany(() => SubscriptionPause, (pause) => pause.subscription)
  pauses!: SubscriptionPause[];
}
