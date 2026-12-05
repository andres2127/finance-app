import Decimal from 'decimal.js';
import { DataSource } from 'typeorm';
import { Account } from '../accounts/entities/account.entity';
import { AccountType } from '../accounts/enum/account-type.enum';
import { Category } from '../categories/entities/category.entity';
import { CategoryType } from '../categories/enum/category-type.enum';
import { Transaction } from '../transactions/entities/transaction.entity';
import { TransactionsService } from '../transactions/transactions.service';
import { User } from '../users/entities/user.entity';
import { SubscriptionCharge } from './entities/subscription-charge.entity';
import { SubscriptionsService } from './subscriptions.service';

const databaseUrl = process.env.SUBSCRIPTION_CHARGES_TEST_DATABASE_URL;
const describePostgres = databaseUrl ? describe : describe.skip;

describePostgres('Manual subscription charges in disposable PostgreSQL', () => {
  let dataSource: DataSource;
  let service: SubscriptionsService;
  let fixtureNumber = 0;
  const today = '2026-02-28';

  function setToday(day: string) {
    jest.spyOn(Date, 'now').mockReturnValue(Date.parse(`${day}T16:00:00.000Z`));
  }

  beforeAll(async () => {
    if (new URL(databaseUrl).pathname !== '/subscription_charge_test') {
      throw new Error(
        'Use a disposable database named subscription_charge_test',
      );
    }
    dataSource = new DataSource({
      type: 'postgres',
      url: databaseUrl,
      entities: ['src/**/*.entity.ts'],
      migrations: ['src/database/migrations/*.ts'],
      synchronize: false,
    });
    await dataSource.initialize();
    const [{ empty }] = await dataSource.query<{ empty: boolean }[]>(
      "SELECT to_regclass('public.users') IS NULL AND to_regclass('public.subscriptions') IS NULL AS empty",
    );
    if (!empty)
      throw new Error('The disposable charge test database must be empty');
    await dataSource.runMigrations();
    service = new SubscriptionsService(
      dataSource,
      new TransactionsService(dataSource),
    );
  }, 30_000);

  beforeEach(() => setToday(today));
  afterEach(() => jest.restoreAllMocks());
  afterAll(async () => {
    if (dataSource?.isInitialized) await dataSource.destroy();
  });

  async function fixture(balance = '30', nextChargeDate = '2026-01-31') {
    const user = await dataSource.getRepository(User).save({
      firstName: 'Test',
      lastName: 'Owner',
      email: `charge-${++fixtureNumber}@example.test`,
      passwordHash: 'unused',
    });
    const account = await dataSource.getRepository(Account).save({
      userId: user.id,
      name: 'Charge account',
      type: AccountType.CASH,
      currency: 'USD',
      initialBalance: new Decimal(balance),
      currentBalance: new Decimal(balance),
    });
    const category = await dataSource.getRepository(Category).save({
      userId: user.id,
      name: 'Subscriptions',
      type: CategoryType.EXPENSE,
    });
    const subscription = await service.create(user.id, {
      name: 'Music',
      amount: 12.35,
      currency: 'USD',
      frequency: 'monthly',
      nextChargeDate,
      accountId: account.id,
      categoryId: category.id,
    });
    return {
      userId: user.id,
      accountId: account.id,
      categoryId: category.id,
      id: subscription.id,
    };
  }

  async function expectState(
    { accountId, userId, id }: Awaited<ReturnType<typeof fixture>>,
    balance: string,
    count: number,
  ) {
    const account = await dataSource
      .getRepository(Account)
      .findOneByOrFail({ id: accountId });
    expect(account.currentBalance.toString()).toBe(balance);
    expect(
      await dataSource.getRepository(Transaction).countBy({ userId }),
    ).toBe(count);
    expect(
      await dataSource
        .getRepository(SubscriptionCharge)
        .countBy({ subscriptionId: id }),
    ).toBe(count);
  }

  async function alternativeAccount(userId: string, balance: string) {
    return dataSource.getRepository(Account).save({
      userId,
      name: 'Alternative account',
      type: AccountType.CASH,
      currency: 'USD',
      initialBalance: new Decimal(balance),
      currentBalance: new Decimal(balance),
    });
  }

  it.each([today, '2026-01-31'])(
    'confirms the due or overdue cycle %s and debits exactly once',
    async (scheduledDate) => {
      const context = await fixture();
      const receipt = await service.confirmCharge(
        context.userId,
        context.id,
        scheduledDate,
      );
      const expense = await dataSource
        .getRepository(Transaction)
        .findOneByOrFail({ id: receipt.transactionId });
      expect(receipt).toEqual({
        subscriptionId: context.id,
        accountId: context.accountId,
        scheduledDate,
        confirmedAt: new Date('2026-02-28T16:00:00.000Z'),
        transactionId: expense.id,
      });
      expect(expense).toMatchObject({
        accountId: context.accountId,
        categoryId: context.categoryId,
        currency: 'USD',
        type: 'expense',
        status: 'completed',
        transactionDate: receipt.confirmedAt,
      });
      expect(expense.amount.toString()).toBe('12.35');
      await expectState(context, '17.65', 1);
      const [subscription] = await service.findAll(context.userId);
      expect(subscription.nextChargeDate).toBe('2026-01-31');
      expect(subscription.projectedNextChargeDate).toBe(
        scheduledDate === today ? '2026-03-31' : today,
      );
      expect(subscription.pendingChargeDates).toEqual([
        scheduledDate === today ? '2026-01-31' : today,
      ]);
    },
  );

  it('debits the alternative account and preserves the original result and subscription account on retry', async () => {
    const context = await fixture();
    const alternative = await alternativeAccount(context.userId, '20');

    const receipt = await service.confirmCharge(
      context.userId,
      context.id,
      today,
      alternative.id,
    );
    expect(receipt.accountId).toBe(alternative.id);
    const transaction = await dataSource
      .getRepository(Transaction)
      .findOneByOrFail({ id: receipt.transactionId });
    expect(transaction.accountId).toBe(alternative.id);
    const [subscription] = await service.findAll(context.userId);
    expect(subscription.accountId).toBe(context.accountId);

    await expect(
      service.confirmCharge(
        context.userId,
        context.id,
        today,
        context.accountId,
      ),
    ).resolves.toEqual(receipt);
    await expectState(context, '30', 1);
    const storedAlternative = await dataSource
      .getRepository(Account)
      .findOneByOrFail({ id: alternative.id });
    expect(storedAlternative.currentBalance.toString()).toBe('7.65');
  });

  it('keeps the cycle pending when the alternative has insufficient funds, even when the usual account has enough', async () => {
    const context = await fixture();
    const alternative = await alternativeAccount(context.userId, '12.34');

    await expect(
      service.confirmCharge(context.userId, context.id, today, alternative.id),
    ).rejects.toMatchObject({
      status: 400,
      message: 'Insufficient funds',
    });
    await expectState(context, '30', 0);
    const storedAlternative = await dataSource
      .getRepository(Account)
      .findOneByOrFail({ id: alternative.id });
    expect(storedAlternative.currentBalance.toString()).toBe('12.34');
    const [subscription] = await service.findAll(context.userId);
    expect(subscription.accountId).toBe(context.accountId);
    expect(subscription.pendingChargeDates).toContain(today);
  });

  it('rejects foreign, archived, and wrong-currency alternatives without charging the usual account', async () => {
    const context = await fixture();
    const foreign = await fixture();
    const alternative = await alternativeAccount(context.userId, '30');
    const accounts = dataSource.getRepository(Account);

    await expect(
      service.confirmCharge(
        context.userId,
        context.id,
        today,
        foreign.accountId,
      ),
    ).rejects.toMatchObject({ status: 404 });
    await accounts.update(alternative.id, { isArchived: true });
    await expect(
      service.confirmCharge(context.userId, context.id, today, alternative.id),
    ).rejects.toMatchObject({ status: 404 });
    await accounts.update(alternative.id, {
      currency: 'COP',
      isArchived: false,
    });
    await expect(
      service.confirmCharge(context.userId, context.id, today, alternative.id),
    ).rejects.toMatchObject({ status: 400 });
    await expectState(context, '30', 0);
  });

  it('allows exact balance and returns the same receipt for concurrent requests and an inactive retry', async () => {
    const context = await fixture('12.35');
    const receipts = await Promise.all([
      service.confirmCharge(context.userId, context.id, today),
      service.confirmCharge(context.userId, context.id, today),
    ]);
    expect(receipts[0]).toEqual(receipts[1]);
    await service.deactivate(context.userId, context.id);
    setToday('2026-03-01');
    await expect(
      service.confirmCharge(context.userId, context.id, today),
    ).resolves.toEqual(receipts[0]);
    await expectState(context, '0', 1);
  });

  it('rejects insufficient funds without saving anything', async () => {
    const context = await fixture('12.34');
    await expect(
      service.confirmCharge(context.userId, context.id, today),
    ).rejects.toMatchObject({
      status: 400,
      message: 'Insufficient funds',
    });
    await expectState(context, '12.34', 0);
  });

  it('rolls back the balance and the expense when saving the confirmation fails', async () => {
    const context = await fixture();
    await dataSource.query(
      'ALTER TABLE "subscription_charges" ADD CONSTRAINT "reject_test_charge" CHECK (false) NOT VALID',
    );
    try {
      await expect(
        service.confirmCharge(context.userId, context.id, today),
      ).rejects.toMatchObject({
        driverError: { constraint: 'reject_test_charge' },
      });
      await expectState(context, '30', 0);
    } finally {
      await dataSource.query(
        'ALTER TABLE "subscription_charges" DROP CONSTRAINT "reject_test_charge"',
      );
    }
  });

  it('rejects future and off-cycle dates, inactive subscriptions, and foreign owners', async () => {
    const context = await fixture();
    const other = await fixture();
    await expect(
      service.confirmCharge(context.userId, context.id, '2026-03-31'),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      service.confirmCharge(context.userId, context.id, '2026-02-27'),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      service.confirmCharge(other.userId, context.id, today),
    ).rejects.toMatchObject({ status: 404 });
    await service.deactivate(context.userId, context.id);
    await expect(
      service.confirmCharge(context.userId, context.id, today),
    ).rejects.toMatchObject({ status: 409 });
    await expectState(context, '30', 0);
  });

  it('excludes cycles during a pause, including after reactivation', async () => {
    const context = await fixture();
    setToday('2026-02-01');
    await service.deactivate(context.userId, context.id);
    setToday('2026-04-01');
    const [inactive] = await service.findAll(context.userId);
    expect(inactive).toMatchObject({
      isActive: false,
      pendingChargeDates: ['2026-01-31'],
      projectedNextChargeDate: '2026-04-30',
    });
    await service.activate(context.userId, context.id);
    const [active] = await service.findAll(context.userId);
    expect(active).toMatchObject({
      isActive: true,
      pendingChargeDates: ['2026-01-31'],
      projectedNextChargeDate: '2026-04-30',
    });
    await expect(
      service.confirmCharge(context.userId, context.id, '2026-03-31'),
    ).rejects.toMatchObject({ status: 400 });
    await expectState(context, '30', 0);
  });
});
