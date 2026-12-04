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
import {
  ACCOUNT_CURRENCIES,
  type AccountCurrency,
} from '../../accounts/enum/account-currency';

/** A single amount and currency apply to both sides of the transfer. */
export class CreateTransferDto {
  @IsUUID('4', {
    message: 'accountId must be a valid UUID',
  })
  accountId!: string;

  @IsUUID('4', {
    message: 'destinationAccountId must be a valid UUID',
  })
  destinationAccountId!: string;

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
