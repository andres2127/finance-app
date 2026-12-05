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

/** Validates the partial PATCH payload while the update route is a placeholder. */
export class UpdateTransactionDto {
  @IsOptional()
  @IsIn([TransactionType.INCOME, TransactionType.EXPENSE], {
    message: 'type must be either income or expense',
  })
  type?: TransactionType.INCOME | TransactionType.EXPENSE;

  @IsOptional()
  @IsUUID('4', {
    message: 'accountId must be a valid UUID',
  })
  accountId?: string;

  @IsOptional()
  @IsUUID('4', {
    message: 'destinationAccountId must be a valid UUID',
  })
  destinationAccountId?: string;

  @IsOptional()
  @IsUUID('4', {
    message: 'categoryId must be a valid UUID',
  })
  categoryId?: string;

  @IsOptional()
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
  amount?: number;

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
