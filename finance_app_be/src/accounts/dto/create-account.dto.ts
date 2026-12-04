import {
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { AccountType } from '../enum/account-type.enum';
import {
  ACCOUNT_CURRENCIES,
  type AccountCurrency,
} from '../enum/account-currency';

export class CreateAccountDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;

  @IsEnum(AccountType)
  @IsNotEmpty()
  type!: AccountType;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  initialBalance?: number;

  @IsString()
  @IsOptional()
  @IsIn(ACCOUNT_CURRENCIES)
  currency?: AccountCurrency;
}
