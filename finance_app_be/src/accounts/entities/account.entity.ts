import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';
import { AccountType } from '../enum/account-type.enum';
import type { AccountCurrency } from '../enum/account-currency';
import { User } from '../../users/entities/user.entity';
import Decimal from 'decimal.js';
import { DecimalTransformer } from '../../common/transformers/decimal.transformers';

@Index(['userId', 'isArchived'])
@Entity('accounts')
export class Account {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column('varchar', { length: 100, name: 'name' })
  name!: string;

  @Column({
    type: 'enum',
    enum: AccountType,
  })
  type!: AccountType;

  @Column('decimal', {
    name: 'initial_balance',
    precision: 15,
    scale: 2,
    default: 0,
    transformer: new DecimalTransformer(),
  })
  initialBalance!: Decimal;

  @Column('decimal', {
    name: 'current_balance',
    precision: 15,
    scale: 2,
    default: 0,
    transformer: new DecimalTransformer(),
  })
  currentBalance!: Decimal;

  @Column('varchar', {
    name: 'currency',
    length: 3,
    default: 'COP',
  })
  currency!: AccountCurrency;

  @Column('boolean', {
    name: 'is_archived',
    default: false,
  })
  isArchived!: boolean;

  @Column('uuid', {
    name: 'user_id',
  })
  userId!: string;

  @ManyToOne(() => User, { nullable: false })
  @JoinColumn({ name: 'user_id' })
  user!: User;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
