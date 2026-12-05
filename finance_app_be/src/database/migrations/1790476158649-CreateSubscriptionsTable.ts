import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateSubscriptionsTable1790476158649 implements MigrationInterface {
  name = 'CreateSubscriptionsTable1790476158649';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "subscriptions" (
        "id" uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        "user_id" uuid NOT NULL,
        "name" varchar(100) NOT NULL,
        "amount" numeric(15,2) NOT NULL,
        "currency" varchar(3) NOT NULL,
        "frequency" varchar(7) NOT NULL,
        "next_charge_date" date NOT NULL,
        "account_id" uuid NOT NULL,
        "category_id" uuid NOT NULL,
        "is_active" boolean NOT NULL DEFAULT true,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "CHK_subscriptions_positive_amount" CHECK ("amount" > 0),
        CONSTRAINT "CHK_subscriptions_frequency" CHECK ("frequency" IN ('monthly', 'yearly')),
        CONSTRAINT "CHK_subscriptions_currency" CHECK ("currency" IN ('COP', 'USD')),
        CONSTRAINT "FK_subscriptions_user"
          FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_subscriptions_account"
          FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_subscriptions_category"
          FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE RESTRICT
      )
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_subscriptions_user_next_charge"
      ON "subscriptions" ("user_id", "next_charge_date")
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "subscriptions"');
  }
}
