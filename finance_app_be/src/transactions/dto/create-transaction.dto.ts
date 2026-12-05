import {
  IsDateString,
  IsIn,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { TransactionType } from '../enum/transactions.enum';
import {
  ACCOUNT_CURRENCIES,
  type AccountCurrency,
} from '../../accounts/enum/account-currency';

/** Income and expense requests identify one account and a matching category. */
export class CreateTransactionDto {
  @IsIn([TransactionType.INCOME, TransactionType.EXPENSE], {
    message: 'type must be either income or expense',
  })
  type!: TransactionType.INCOME | TransactionType.EXPENSE;

  @IsUUID('4', {
    message: 'accountId must be a valid UUID',
  })
  accountId!: string;

  @IsUUID('4', {
    message: 'categoryId must be a valid UUID',
  })
  categoryId!: string;

  // The requested currency is checked against the account before posting.
  @IsIn(ACCOUNT_CURRENCIES, {
    message: 'currency must be either COP or USD',
  })
  currency!: AccountCurrency;

  @IsNumber(
    {
      allowNaN: false,
      allowInfinity: false,
      maxDecimalPlaces: 2,
    },
    {
      message: 'amount must be a valid number with up to 2 decimal places',
    },
  )
  @IsPositive({
    message: 'amount must be greater than zero',
  })
  amount!: number;

  @IsOptional()
  @IsString({
    message: 'description must be a string',
  })
  @MaxLength(255, {
    message: 'description cannot exceed 255 characters',
  })
  description?: string;

  @IsOptional()
  @IsDateString(
    {},
    {
      message: 'transactionDate must be a valid ISO date string',
    },
  )
  transactionDate?: string;
}
