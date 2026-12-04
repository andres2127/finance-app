import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateTransactionsWithCategoryView1790476158647
  implements MigrationInterface
{
  name = 'CreateTransactionsWithCategoryView1790476158647';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE VIEW "transactions_with_category" AS
      SELECT
        t."id",
        t."type",
        t."amount",
        t."currency",
        t."transaction_date",
        t."category_id",
        c."name" AS "category_name"
      FROM "transactions" t
      LEFT JOIN "categories" c ON c."id" = t."category_id"
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP VIEW "transactions_with_category"');
  }
}
