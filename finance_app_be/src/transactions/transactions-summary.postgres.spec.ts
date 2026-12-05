import { Test } from '@nestjs/testing';
import Decimal from 'decimal.js';
import { DataSource, QueryRunner } from 'typeorm';
import { Account } from '../accounts/entities/account.entity';
import { BudgetsService } from '../budgets/budgets.service';
import { Budget } from '../budgets/entities/budget.entity';
import { Category } from '../categories/entities/category.entity';
import { User } from '../users/entities/user.entity';
import { Transaction } from './entities/transaction.entity';
import { TransactionsService } from './transactions.service';

const databaseUrl = process.env.TRANSACTIONS_SUMMARY_TEST_DATABASE_URL;
const describePostgres = databaseUrl ? describe : describe.skip;

describePostgres('Category summary in PostgreSQL', () => {
  const owner = '11111111-1111-4111-8111-111111111111';
  const otherUser = '22222222-2222-4222-8222-222222222222';
  const categoryId = '33333333-3333-4333-8333-333333333333';
  let dataSource: DataSource;
  let runner: QueryRunner;
  let service: TransactionsService;
  let budgetsService: BudgetsService;

  beforeAll(async () => {
    dataSource = new DataSource({
      type: 'postgres',
      url: databaseUrl,
      entities: [Account, Category, Transaction, User],
    });
    await dataSource.initialize();
    runner = dataSource.createQueryRunner();
    await runner.connect();
    // Temporary tables shadow the entity tables only on this connection.
    await runner.query(`
      CREATE TEMP TABLE categories (id uuid PRIMARY KEY, name text NOT NULL);
      CREATE TEMP TABLE transactions (
        user_id uuid NOT NULL,
        category_id uuid,
        type text NOT NULL,
        status text NOT NULL,
        amount numeric(18,2) NOT NULL,
        currency varchar(3),
        transaction_date timestamptz NOT NULL
      );
      SET TIME ZONE 'Asia/Tokyo';
    `);
    await runner.query('INSERT INTO categories VALUES ($1, $2)', [
      categoryId,
      'Groceries',
    ]);
    await runner.query(
      `
      INSERT INTO transactions VALUES
        ($1, $3, 'expense', 'completed', 90, 'COP', '2025-12-31T04:59:59.999Z'),
        ($1, $3, 'expense', 'completed',  1.10, 'COP', '2025-12-31T05:00:00Z'),
        ($1, $3, 'expense', 'completed',  2.20, 'COP', '2026-01-05T04:59:59.999Z'),
        ($1, $3, 'expense', 'completed', 90, 'COP', '2026-01-05T05:00:00Z'),
        ($1, $3, 'expense', 'completed',  4.56, 'USD', '2026-01-04T12:00:00Z'),
        ($1, $3, 'expense', 'completed',  7.89, NULL,  '2026-01-04T12:00:00Z'),
        ($1, $3, 'expense', 'reversed',  90, 'COP', '2026-01-04T12:00:00Z'),
        ($1, $3, 'income',  'completed', 90, 'COP', '2026-01-04T12:00:00Z'),
        ($1, NULL, 'transfer', 'completed', 90, 'COP', '2026-01-04T12:00:00Z'),
        ($2, $3, 'expense', 'completed', 9999999999999999.99, 'COP', '2026-01-04T12:00:00Z')
      `,
      [owner, otherUser, categoryId],
    );
    const module = await Test.createTestingModule({
      providers: [
        TransactionsService,
        BudgetsService,
        {
          provide: DataSource,
          useValue: {
            getRepository: (entity: typeof Budget | typeof Transaction) =>
              entity === Budget
                ? {
                    find: ({
                      where,
                    }: {
                      where: Pick<Budget, 'userId' | 'month'>;
                    }) =>
                      ['COP', 'USD'].map((currency) => ({
                        ...where,
                        categoryId,
                        category: { name: 'Groceries' },
                        currency,
                        limitAmount: new Decimal(100),
                      })),
                  }
                : runner.manager.getRepository(Transaction),
          },
        },
      ],
    }).compile();
    service = module.get(TransactionsService);
    budgetsService = module.get(BudgetsService);
  });

  afterAll(async () => {
    if (runner) await runner.release();
    if (dataSource?.isInitialized) await dataSource.destroy();
  });

  it.each([
    ['day', '2026-01-04', '2025-12-31'],
    ['month', '2026-01', '2025-12'],
    ['year', '2026', '2025'],
  ] as const)(
    'groups by %s using Bogotá dates',
    async (groupBy, recent, older) => {
      const rows = await service.summarizeByCategory(owner, {
        groupBy,
        from: '2025-12-31',
        to: '2026-01-04',
      });

      expect(
        rows.map(({ period, currency, totalAmount }) => [
          period,
          currency,
          totalAmount,
        ]),
      ).toEqual([
        [recent, 'COP', '2.20'],
        [recent, 'USD', '4.56'],
        [recent, null, '7.89'],
        [older, 'COP', '1.10'],
      ]);
    },
  );

  it('uses the ISO week year across December and January and clips the week to the interval', async () => {
    const rows = await service.summarizeByCategory(owner, {
      groupBy: 'week',
      from: '2025-12-31',
      to: '2026-01-04',
    });

    expect(rows).toEqual([
      {
        period: '2026-W01',
        categoryId,
        categoryName: 'Groceries',
        currency: 'COP',
        totalAmount: '3.30',
      },
      {
        period: '2026-W01',
        categoryId,
        categoryName: 'Groceries',
        currency: 'USD',
        totalAmount: '4.56',
      },
      {
        period: '2026-W01',
        categoryId,
        categoryName: 'Groceries',
        currency: null,
        totalAmount: '7.89',
      },
    ]);
  });

  it('isolates users and keeps large totals as exact strings', async () => {
    const query = {
      groupBy: 'day',
      from: '2026-01-04',
      to: '2026-01-04',
    } as const;

    await expect(
      service.summarizeByCategory(otherUser, query),
    ).resolves.toEqual([
      {
        period: '2026-01-04',
        categoryId,
        categoryName: 'Groceries',
        currency: 'COP',
        totalAmount: '9999999999999999.99',
      },
    ]);
    await expect(
      service.summarizeByCategory(categoryId, query),
    ).resolves.toEqual([]);
  });

  it('computes budget progress from completed monthly expenses in each currency', async () => {
    await expect(
      budgetsService.findAll(owner, '2026-01'),
    ).resolves.toMatchObject([
      {
        currency: 'COP',
        spentAmount: '92.2',
        remainingAmount: '7.8',
        isOverBudget: false,
      },
      {
        currency: 'USD',
        spentAmount: '4.56',
        remainingAmount: '95.44',
        isOverBudget: false,
      },
    ]);
    await expect(
      budgetsService.findAll(owner, '2025-12'),
    ).resolves.toMatchObject([
      { currency: 'COP', spentAmount: '91.1' },
      { currency: 'USD', spentAmount: '0' },
    ]);
    await expect(
      budgetsService.findAll(otherUser, '2026-01'),
    ).resolves.toMatchObject([
      {
        currency: 'COP',
        spentAmount: '9999999999999999.99',
        isOverBudget: true,
      },
      { currency: 'USD', spentAmount: '0', isOverBudget: false },
    ]);
  });
});
