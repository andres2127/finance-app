import { MigrationInterface, QueryRunner } from 'typeorm';

export class SeedDefaultCategories1788218254348 implements MigrationInterface {
  name = 'SeedDefaultCategories1788218254348';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      INSERT INTO "categories" (
        "id",
        "code",
        "name",
        "type",
        "color",
        "icon",
        "is_system",
        "is_archived",
        "user_id"
      )
      VALUES
        (
          '10000000-0000-4000-8000-000000000001',
          'food',
          'Food',
          'expense',
          '#F59E0B',
          'utensils',
          true,
          false,
          NULL
        ),
        (
          '10000000-0000-4000-8000-000000000002',
          'housing',
          'Housing',
          'expense',
          '#8B5CF6',
          'house',
          true,
          false,
          NULL
        ),
        (
          '10000000-0000-4000-8000-000000000003',
          'utilities',
          'Utilities',
          'expense',
          '#EAB308',
          'plug-zap',
          true,
          false,
          NULL
        ),
        (
          '10000000-0000-4000-8000-000000000004',
          'transportation',
          'Transportation',
          'expense',
          '#3B82F6',
          'car',
          true,
          false,
          NULL
        ),
        (
          '10000000-0000-4000-8000-000000000005',
          'health_wellness',
          'Health & Wellness',
          'expense',
          '#EF4444',
          'heart-pulse',
          true,
          false,
          NULL
        ),
        (
          '10000000-0000-4000-8000-000000000006',
          'leisure_entertainment',
          'Leisure & Entertainment',
          'expense',
          '#EC4899',
          'clapperboard',
          true,
          false,
          NULL
        ),
        (
          '10000000-0000-4000-8000-000000000007',
          'education',
          'Education',
          'expense',
          '#14B8A6',
          'graduation-cap',
          true,
          false,
          NULL
        ),
        (
          '10000000-0000-4000-8000-000000000008',
          'shopping_clothing',
          'Shopping & Clothing',
          'expense',
          '#F97316',
          'shirt',
          true,
          false,
          NULL
        ),
        (
          '10000000-0000-4000-8000-000000000009',
          'gifts_donations',
          'Gifts & Donations',
          'expense',
          '#A855F7',
          'gift',
          true,
          false,
          NULL
        ),
        (
          '10000000-0000-4000-8000-000000000010',
          'financial_expenses',
          'Financial Expenses',
          'expense',
          '#64748B',
          'landmark',
          true,
          false,
          NULL
        ),
        (
          '10000000-0000-4000-8000-000000000011',
          'other_expenses',
          'Other Expenses',
          'expense',
          '#6B7280',
          'ellipsis',
          true,
          false,
          NULL
        ),
        (
          '10000000-0000-4000-8000-000000000012',
          'salary',
          'Salary',
          'income',
          '#22C55E',
          'wallet-cards',
          true,
          false,
          NULL
        ),
        (
          '10000000-0000-4000-8000-000000000013',
          'extra_income',
          'Extra Income',
          'income',
          '#16A34A',
          'circle-plus',
          true,
          false,
          NULL
        ),
        (
          '10000000-0000-4000-8000-000000000014',
          'investment_income',
          'Investment Income',
          'income',
          '#15803D',
          'chart-no-axes-combined',
          true,
          false,
          NULL
        );
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DELETE FROM "categories"
      WHERE "id" IN (
        '10000000-0000-4000-8000-000000000001',
        '10000000-0000-4000-8000-000000000002',
        '10000000-0000-4000-8000-000000000003',
        '10000000-0000-4000-8000-000000000004',
        '10000000-0000-4000-8000-000000000005',
        '10000000-0000-4000-8000-000000000006',
        '10000000-0000-4000-8000-000000000007',
        '10000000-0000-4000-8000-000000000008',
        '10000000-0000-4000-8000-000000000009',
        '10000000-0000-4000-8000-000000000010',
        '10000000-0000-4000-8000-000000000011',
        '10000000-0000-4000-8000-000000000012',
        '10000000-0000-4000-8000-000000000013',
        '10000000-0000-4000-8000-000000000014'
      );
    `);
  }
}
