import { MigrationInterface, QueryRunner } from 'typeorm';

export class UniqueSubscriptionNamesPerUser1790476158650 implements MigrationInterface {
  name = 'UniqueSubscriptionNamesPerUser1790476158650';

  async up(queryRunner: QueryRunner): Promise<void> {
    // Stop before creating the index if existing names conflict.
    const duplicates: unknown = await queryRunner.query(`
      SELECT EXISTS (
        SELECT 1
        FROM "subscriptions"
        GROUP BY "user_id", lower(btrim("name"))
        HAVING COUNT(*) > 1
      ) AS "hasDuplicates"
    `);
    const first: unknown = Array.isArray(duplicates)
      ? duplicates[0]
      : undefined;
    if (
      first &&
      typeof first === 'object' &&
      'hasDuplicates' in first &&
      first.hasDuplicates
    ) {
      throw new Error(
        'Duplicate subscription names exist for the same user. Resolve them before creating the unique index.',
      );
    }

    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_subscriptions_user_normalized_name"
      ON "subscriptions" ("user_id", lower(btrim("name")))
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'DROP INDEX "UQ_subscriptions_user_normalized_name"',
    );
  }
}
