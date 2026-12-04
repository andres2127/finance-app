import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import Decimal from 'decimal.js';
import { Account } from '../../accounts/entities/account.entity';
import { Category } from '../../categories/entities/category.entity';
import { DecimalTransformer } from '../../common/transformers/decimal.transformers';
import { User } from '../../users/entities/user.entity';
import { TransactionStatus, TransactionType } from '../enum/transactions.enum';

@Check('CHK_transactions_amount_positive', '"amount" > 0')
@Check(
  'CHK_transactions_different_accounts',
  '"destination_account_id" IS NULL OR "account_id" <> "destination_account_id"',
)
// Transfers link two accounts. Income and expenses link an account and a category.
@Check(
  'CHK_transactions_required_relations',
  `(
    "type" = 'transfer'
    AND "destination_account_id" IS NOT NULL
    AND "category_id" IS NULL
  ) OR (
    "type" IN ('income', 'expense')
    AND "destination_account_id" IS NULL
    AND "category_id" IS NOT NULL
  )`,
)
@Index('IDX_transactions_user_date', ['userId', 'transactionDate'])
@Index('IDX_transactions_account', ['accountId'])
@Index('IDX_transactions_category', ['categoryId'])
@Index('IDX_transactions_destination_account', ['destinationAccountId'])
@Entity('transactions')
export class Transaction {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({
    type: 'enum',
    enum: TransactionType,
    enumName: 'transactions_type_enum',
  })
  type!: TransactionType;

  @Column({
    type: 'enum',
    enum: TransactionStatus,
    enumName: 'transactions_status_enum',
    default: TransactionStatus.COMPLETED,
  })
  status!: TransactionStatus;

  @Column({
    type: 'numeric',
    precision: 18,
    scale: 2,
    transformer: new DecimalTransformer(),
  })
  amount!: Decimal;

  // Historical transactions may have no verified currency.
  @Column({ type: 'varchar', length: 3, nullable: true })
  currency!: Account['currency'] | null;

  @Column({
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  description!: string | null;

  // Business date of the movement, separate from when the row was created.
  @Column({
    name: 'transaction_date',
    type: 'timestamptz',
    default: () => 'CURRENT_TIMESTAMP',
  })
  transactionDate!: Date;

  @Column('uuid', {
    name: 'user_id',
  })
  userId!: string;

  @Column('uuid', {
    name: 'account_id',
  })
  accountId!: string;

  @Column('uuid', {
    name: 'category_id',
    nullable: true,
  })
  categoryId!: string | null;

  @Column('uuid', {
    name: 'destination_account_id',
    nullable: true,
  })
  destinationAccountId!: string | null;

  @Column({
    name: 'reversed_at',
    type: 'timestamptz',
    nullable: true,
  })
  reversedAt!: Date | null;

  @CreateDateColumn({
    name: 'created_at',
    type: 'timestamptz',
  })
  createdAt!: Date;

  @UpdateDateColumn({
    name: 'updated_at',
    type: 'timestamptz',
  })
  updatedAt!: Date;

  @ManyToOne(() => User, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'user_id' })
  user!: User;

  @ManyToOne(() => Account, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'account_id' })
  account!: Account;

  @ManyToOne(() => Category, {
    nullable: true,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'category_id' })
  category!: Category | null;

  @ManyToOne(() => Account, {
    nullable: true,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'destination_account_id' })
  destinationAccount!: Account | null;
}
