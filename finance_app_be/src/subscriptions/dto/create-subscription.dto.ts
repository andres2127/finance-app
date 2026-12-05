import {
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsPositive,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  ValidateBy,
} from 'class-validator';
import { Transform } from 'class-transformer';
import Decimal from 'decimal.js';
import {
  ACCOUNT_CURRENCIES,
  type AccountCurrency,
} from '../../accounts/enum/account-currency';
import {
  SUBSCRIPTION_FREQUENCIES,
  type SubscriptionFrequency,
} from '../subscription-frequency';

// A UTC round trip catches invalid dates that JavaScript normalizes.
export const subscriptionDateValidator = {
  name: 'subscriptionDate',
  validator: {
    validate(value: unknown) {
      if (
        typeof value !== 'string' ||
        value.length !== 10 ||
        !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value)
      ) {
        return false;
      }
      const date = new Date(`${value}T00:00:00.000Z`);
      return (
        !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value)
      );
    },
    defaultMessage: ({ property }: { property: string }) =>
      `${property} must be a valid date in YYYY-MM-DD format`,
  },
};

export class CreateSubscriptionDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;

  @IsNumber()
  @IsPositive()
  @Max(9_999_999_999_999.99)
  // Decimal checks scale even when the input uses scientific notation.
  @ValidateBy({
    name: 'subscriptionAmountScale',
    validator: {
      validate: (value: unknown) =>
        typeof value === 'number' &&
        Number.isFinite(value) &&
        new Decimal(value).decimalPlaces() <= 2,
      defaultMessage: () => 'amount must have at most two decimal places',
    },
  })
  amount!: number;

  @IsIn(ACCOUNT_CURRENCIES)
  currency!: AccountCurrency;

  @IsIn(SUBSCRIPTION_FREQUENCIES)
  frequency!: SubscriptionFrequency;

  @ValidateBy(subscriptionDateValidator)
  nextChargeDate!: string;

  @IsUUID('4')
  accountId!: string;

  @IsUUID('4')
  categoryId!: string;
}
