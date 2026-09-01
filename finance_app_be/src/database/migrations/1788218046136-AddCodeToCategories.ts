import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCodeToCategories1788218046136 implements MigrationInterface {
  name = 'AddCodeToCategories1788218046136';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "categories"
       ADD "code" character varying(50)`,
    );

    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_categories_code"
       ON "categories" ("code")`,
    );

    await queryRunner.query(
      `ALTER TABLE "categories"
       ADD CONSTRAINT "CHK_categories_system_code"
       CHECK ("is_system" = false OR "code" IS NOT NULL)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "categories"
       DROP CONSTRAINT "CHK_categories_system_code"`,
    );

    await queryRunner.query(`DROP INDEX "public"."UQ_categories_code"`);

    await queryRunner.query(
      `ALTER TABLE "categories"
       DROP COLUMN "code"`,
    );
  }
}
