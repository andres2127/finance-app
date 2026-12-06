import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCurrencyToTransactions1790476158646 implements MigrationInterface {
  name = 'AddCurrencyToTransactions1790476158646';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Account currencies are editable, so historical amounts stay unlabeled.
    await queryRunner.query(
      'ALTER TABLE "transactions" ADD "currency" character varying(3)',
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE "transactions" DROP COLUMN "currency"',
    );
  }
}
