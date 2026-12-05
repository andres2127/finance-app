import { MigrationInterface, QueryRunner } from 'typeorm';

export class TrackSubscriptionChargeConfirmations1790476158651 implements MigrationInterface {
  name = 'TrackSubscriptionChargeConfirmations1790476158651';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "subscription_charges" (
        "subscription_id" uuid NOT NULL REFERENCES "subscriptions"("id") ON DELETE RESTRICT,
        "scheduled_date" date NOT NULL,
        "confirmed_at" timestamptz NOT NULL,
        "transaction_id" uuid NOT NULL UNIQUE REFERENCES "transactions"("id") ON DELETE RESTRICT,
        CONSTRAINT "PK_subscription_charges" PRIMARY KEY ("subscription_id", "scheduled_date")
      )
    `);
    await queryRunner.query(`
      CREATE TABLE "subscription_pauses" (
        "id" uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        "subscription_id" uuid NOT NULL REFERENCES "subscriptions"("id") ON DELETE RESTRICT,
        "paused_from" date NOT NULL,
        "resumed_on" date
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_subscription_pauses_open"
      ON "subscription_pauses" ("subscription_id")
      WHERE "resumed_on" IS NULL
    `);
    // Existing inactive subscriptions have no recorded pause start.
    await queryRunner.query(`
      INSERT INTO "subscription_pauses" ("subscription_id", "paused_from")
      SELECT "id", LEAST("next_charge_date", (now() AT TIME ZONE 'America/Bogota')::date)
      FROM "subscriptions"
      WHERE NOT "is_active"
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "subscription_pauses"');
    await queryRunner.query('DROP TABLE "subscription_charges"');
  }
}
