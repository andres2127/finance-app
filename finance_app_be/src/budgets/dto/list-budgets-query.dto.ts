import { Matches } from 'class-validator';

export class ListBudgetsQueryDto {
  @Matches(/^(?!0000)\d{4}-(0[1-9]|1[0-2])(?![\s\S])/, {
    message: 'month must be a valid month in YYYY-MM format',
  })
  month!: string;
}
