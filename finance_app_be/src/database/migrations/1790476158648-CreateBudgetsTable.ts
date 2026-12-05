import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateBudgetsTable1790476158648 implements MigrationInterface {
  name = 'CreateBudgetsTable1790476158648';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "budgets" (
        "id" uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        "user_id" uuid NOT NULL,
        "category_id" uuid NOT NULL,
        "month" varchar(7) NOT NULL,
        "currency" varchar(3) NOT NULL,
        "limit_amount" numeric(15,2) NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_budgets_user_category_month_currency"
          UNIQUE ("user_id", "category_id", "month", "currency"),
        CONSTRAINT "CHK_budgets_positive_limit" CHECK ("limit_amount" > 0),
        CONSTRAINT "FK_budgets_user"
          FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_budgets_category"
          FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE RESTRICT
      )
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "budgets"');
  }
}
