import { IsIn, ValidateBy } from 'class-validator';

export const CATEGORY_SUMMARY_PERIODS = [
  'day',
  'week',
  'month',
  'year',
] as const;

const civilDateValidator = {
  name: 'civilDate',
  validator: {
    validate(value: unknown): boolean {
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

export class CategorySummaryQueryDto {
  @IsIn(CATEGORY_SUMMARY_PERIODS)
  groupBy!: (typeof CATEGORY_SUMMARY_PERIODS)[number];

  @ValidateBy(civilDateValidator)
  from!: string;

  @ValidateBy(civilDateValidator)
  to!: string;
}
