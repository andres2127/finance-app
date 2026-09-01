import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCategoryUniqueIndexes1788217036658 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
    CREATE UNIQUE INDEX "UQ_categories_user_type_name_active"
    ON "categories" ("user_id", "type", LOWER("name"))
    WHERE "user_id" IS NOT NULL
      AND "is_system" = false
      AND "is_archived" = false
  `);

    await queryRunner.query(`
    CREATE UNIQUE INDEX "UQ_categories_system_type_name_active"
    ON "categories" ("type", LOWER("name"))
    WHERE "is_system" = true
      AND "is_archived" = false
  `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."UQ_categories_system_type_name_active"`,
    );

    await queryRunner.query(
      `DROP INDEX "public"."UQ_categories_user_type_name_active"`,
    );
  }
}
