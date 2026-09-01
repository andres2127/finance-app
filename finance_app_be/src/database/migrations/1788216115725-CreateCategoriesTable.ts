import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateCategoriesTable1788216115725 implements MigrationInterface {
  name = 'CreateCategoriesTable1788216115725';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."categories_type_enum" AS ENUM('income', 'expense')`,
    );

    await queryRunner.query(
      `CREATE TABLE "categories" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "name" character varying(100) NOT NULL,
        "type" "public"."categories_type_enum" NOT NULL,
        "color" character varying(7),
        "icon" character varying(50),
        "is_system" boolean NOT NULL DEFAULT false,
        "is_archived" boolean NOT NULL DEFAULT false,
        "user_id" uuid,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_24dbc6126a28ff948da33e97d3b"
          PRIMARY KEY ("id")
      )`,
    );

    await queryRunner.query(
      `ALTER TABLE "categories"
       ADD CONSTRAINT "FK_2296b7fe012d95646fa41921c8b"
       FOREIGN KEY ("user_id")
       REFERENCES "users"("id")
       ON DELETE NO ACTION
       ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "categories"
       DROP CONSTRAINT "FK_2296b7fe012d95646fa41921c8b"`,
    );

    await queryRunner.query(`DROP TABLE "categories"`);

    await queryRunner.query(`DROP TYPE "public"."categories_type_enum"`);
  }
}
