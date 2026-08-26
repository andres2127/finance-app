import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddDeletedAtToUsers1787717961997 implements MigrationInterface {
  name = 'AddDeletedAtToUsers1787717961997';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "users" ADD "deleted_at" TIMESTAMP WITH TIME ZONE`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "deleted_at"`);
  }
}
