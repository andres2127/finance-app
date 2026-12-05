import { PartialType, PickType } from '@nestjs/mapped-types';
import { CreateSubscriptionDto } from './create-subscription.dto';

/** Reuses creation rules for the fields users can edit. */
export class UpdateSubscriptionDto extends PartialType(
  PickType(CreateSubscriptionDto, [
    'name',
    'amount',
    'nextChargeDate',
  ] as const),
  { skipNullProperties: false },
) {}
