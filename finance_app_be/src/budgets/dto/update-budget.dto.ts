import { PickType } from '@nestjs/mapped-types';
import { CreateBudgetDto } from './create-budget.dto';

export class UpdateBudgetDto extends PickType(CreateBudgetDto, [
  'limitAmount',
] as const) {}
