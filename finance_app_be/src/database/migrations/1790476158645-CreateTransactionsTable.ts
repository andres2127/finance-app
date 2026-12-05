import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateTransactionsTable1790476158645 implements MigrationInterface {
  name = 'CreateTransactionsTable1790476158645';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."transactions_type_enum" AS ENUM('income', 'expense', 'transfer')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."transactions_status_enum" AS ENUM('completed', 'reversed')`,
    );
    await queryRunner.query(`CREATE TABLE "transactions" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "type" "public"."transactions_type_enum" NOT NULL, "status" "public"."transactions_status_enum" NOT NULL DEFAULT 'completed', "amount" numeric(18,2) NOT NULL, "description" character varying(255), "transaction_date" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "user_id" uuid NOT NULL, "account_id" uuid NOT NULL, "category_id" uuid, "destination_account_id" uuid, "reversed_at" TIMESTAMP WITH TIME ZONE, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "CHK_transactions_required_relations" CHECK ((
    "type" = 'transfer'
    AND "destination_account_id" IS NOT NULL
    AND "category_id" IS NULL
  ) OR (
    "type" IN ('income', 'expense')
    AND "destination_account_id" IS NULL
    AND "category_id" IS NOT NULL
  )), CONSTRAINT "CHK_transactions_different_accounts" CHECK ("destination_account_id" IS NULL OR "account_id" <> "destination_account_id"), CONSTRAINT "CHK_transactions_amount_positive" CHECK ("amount" > 0), CONSTRAINT "PK_a219afd8dd77ed80f5a862f1db9" PRIMARY KEY ("id"))`);
    await queryRunner.query(
      `CREATE INDEX "IDX_transactions_destination_account" ON "transactions"  ("destination_account_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_transactions_category" ON "transactions"  ("category_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_transactions_account" ON "transactions"  ("account_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_transactions_user_date" ON "transactions"  ("user_id", "transaction_date") `,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" ADD CONSTRAINT "FK_e9acc6efa76de013e8c1553ed2b" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" ADD CONSTRAINT "FK_49c0d6e8ba4bfb5582000d851f0" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" ADD CONSTRAINT "FK_c9e41213ca42d50132ed7ab2b0f" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" ADD CONSTRAINT "FK_98c19d7f096b4ab011d3547eb0d" FOREIGN KEY ("destination_account_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "transactions" DROP CONSTRAINT "FK_98c19d7f096b4ab011d3547eb0d"`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" DROP CONSTRAINT "FK_c9e41213ca42d50132ed7ab2b0f"`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" DROP CONSTRAINT "FK_49c0d6e8ba4bfb5582000d851f0"`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" DROP CONSTRAINT "FK_e9acc6efa76de013e8c1553ed2b"`,
    );
    await queryRunner.query(`DROP INDEX "public"."IDX_transactions_user_date"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_transactions_account"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_transactions_category"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_transactions_destination_account"`,
    );
    await queryRunner.query(`DROP TABLE "transactions"`);
    await queryRunner.query(`DROP TYPE "public"."transactions_status_enum"`);
    await queryRunner.query(`DROP TYPE "public"."transactions_type_enum"`);
  }
}
