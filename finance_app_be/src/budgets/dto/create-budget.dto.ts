import {
  IsIn,
  IsNumber,
  IsPositive,
  IsUUID,
  Max,
  ValidateBy,
} from 'class-validator';
import Decimal from 'decimal.js';
import {
  ACCOUNT_CURRENCIES,
  type AccountCurrency,
} from '../../accounts/enum/account-currency';
import { ListBudgetsQueryDto } from './list-budgets-query.dto';

export class CreateBudgetDto extends ListBudgetsQueryDto {
  @IsUUID('4')
  categoryId!: string;

  @IsIn(ACCOUNT_CURRENCIES)
  currency!: AccountCurrency;

  @IsNumber()
  @IsPositive()
  @Max(9_999_999_999_999.99)
  @ValidateBy({
    name: 'budgetAmountScale',
    validator: {
      validate: (value: unknown) =>
        typeof value === 'number' &&
        Number.isFinite(value) &&
        new Decimal(value).decimalPlaces() <= 2,
      defaultMessage: () => 'limitAmount must have at most two decimal places',
    },
  })
  limitAmount!: number;
}
