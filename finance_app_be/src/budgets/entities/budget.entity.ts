import Decimal from 'decimal.js';
import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import type { AccountCurrency } from '../../accounts/enum/account-currency';
import { Category } from '../../categories/entities/category.entity';
import { DecimalTransformer } from '../../common/transformers/decimal.transformers';
import { User } from '../../users/entities/user.entity';

export const BUDGET_SCOPE_UNIQUE = 'UQ_budgets_user_category_month_currency';

@Entity('budgets')
@Unique(BUDGET_SCOPE_UNIQUE, ['userId', 'categoryId', 'month', 'currency'])
@Check('CHK_budgets_positive_limit', '"limit_amount" > 0')
export class Budget {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column('uuid', { name: 'user_id' })
  userId!: string;

  @Column('uuid', { name: 'category_id' })
  categoryId!: string;

  @Column('varchar', { length: 7 })
  month!: string;

  @Column('varchar', { length: 3 })
  currency!: AccountCurrency;

  @Column('numeric', {
    name: 'limit_amount',
    precision: 15,
    scale: 2,
    transformer: new DecimalTransformer(),
  })
  limitAmount!: Decimal;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;

  @ManyToOne(() => User, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'user_id', foreignKeyConstraintName: 'FK_budgets_user' })
  user!: User;

  @ManyToOne(() => Category, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'category_id',
    foreignKeyConstraintName: 'FK_budgets_category',
  })
  category!: Category;
}
