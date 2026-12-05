import { IsUUID, ValidateBy, ValidateIf } from 'class-validator';
import { subscriptionDateValidator } from './create-subscription.dto';

export class ConfirmSubscriptionChargeDto {
  // Identifies the scheduled cycle independently of the confirmation time.
  @ValidateBy(subscriptionDateValidator)
  scheduledDate!: string;

  // Omit the account to use the subscription default. Null is invalid.
  @ValidateIf((_object: unknown, value: unknown) => value !== undefined)
  @IsUUID()
  accountId?: string;
}
