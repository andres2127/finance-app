import {
  ExecutionContext,
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import Decimal from 'decimal.js';
import request from 'supertest';
import type { App } from 'supertest/types';
import { DataSource, QueryFailedError } from 'typeorm';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { Category } from '../categories/entities/category.entity';
import { CategoryType } from '../categories/enum/category-type.enum';
import { TransactionsService } from '../transactions/transactions.service';
import { BudgetsController } from './budgets.controller';
import { BudgetsService } from './budgets.service';
import { Budget, BUDGET_SCOPE_UNIQUE } from './entities/budget.entity';

describe('Budgets HTTP routes', () => {
  const owner = 'owner';
  const otherUser = 'other-user';
  const categoryId = '11111111-1111-4111-8111-111111111111';
  const payload = {
    categoryId,
    month: '2026-12',
    currency: 'COP',
    limitAmount: 100.25,
  };
  const expenseCategory = {
    id: categoryId,
    name: 'Groceries',
    type: CategoryType.EXPENSE,
    isSystem: false,
    isArchived: false,
    userId: owner,
  };
  const findCategory = jest.fn();
  const summarizeByCategory = jest.fn<Promise<unknown>, [string, unknown]>();
  const repository = {
    create: jest.fn((budget: Partial<Budget>) => budget),
    save: jest.fn(),
    find: jest.fn(),
    findOne: jest.fn(),
    update: jest.fn(),
  };
  let app: INestApplication<App>;

  beforeAll(async () => {
    const manager = { findOne: findCategory, getRepository: () => repository };
    const module = await Test.createTestingModule({
      controllers: [BudgetsController],
      providers: [
        BudgetsService,
        { provide: TransactionsService, useValue: { summarizeByCategory } },
        {
          provide: DataSource,
          useValue: {
            getRepository: manager.getRepository,
            transaction: (callback: (manager: unknown) => unknown) =>
              callback(manager),
          },
        },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate(context: ExecutionContext) {
          const req = context.switchToHttp().getRequest<{
            headers: Record<string, string>;
            user: { userId: string };
          }>();
          req.user = { userId: req.headers['x-test-user'] ?? owner };
          return true;
        },
      })
      .compile();
    app = module.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.init();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    findCategory.mockResolvedValue(expenseCategory);
    summarizeByCategory.mockResolvedValue([]);
  });

  afterAll(async () => {
    await app.close();
  });

  it('creates separate COP and USD budgets for the same expense category and month', async () => {
    repository.save.mockImplementation((budget: Partial<Budget>) =>
      Promise.resolve({
        id: `budget-${budget.currency}`,
        ...budget,
      }),
    );

    for (const currency of ['COP', 'USD']) {
      await request(app.getHttpServer())
        .post('/budgets')
        .send({ ...payload, currency })
        .expect(201, {
          id: `budget-${currency}`,
          ...payload,
          currency,
          limitAmount: '100.25',
          userId: owner,
          categoryName: expenseCategory.name,
        });
    }

    expect(findCategory).toHaveBeenCalledWith(Category, {
      where: [
        {
          id: categoryId,
          type: CategoryType.EXPENSE,
          isArchived: false,
          isSystem: true,
        },
        {
          id: categoryId,
          type: CategoryType.EXPENSE,
          isArchived: false,
          isSystem: false,
          userId: owner,
        },
      ],
      lock: { mode: 'pessimistic_read' },
    });
  });

  it('returns the same category details when creating and listing a budget', async () => {
    repository.save.mockImplementationOnce((budget: Partial<Budget>) => {
      const saved = { ...budget, id: 'budget' };
      repository.find.mockResolvedValueOnce([
        { ...saved, category: expenseCategory },
      ]);
      return Promise.resolve(saved);
    });

    const created = await request(app.getHttpServer())
      .post('/budgets')
      .send(payload)
      .expect(201);
    const createdBudget: unknown = created.body;
    if (!createdBudget || typeof createdBudget !== 'object') {
      throw new Error('Expected a budget response object');
    }
    const listed = await request(app.getHttpServer())
      .get('/budgets')
      .query({ month: payload.month })
      .expect(200, [
        {
          ...createdBudget,
          spentAmount: '0',
          remainingAmount: '100.25',
          isOverBudget: false,
        },
      ]);

    expect(listed.body).toMatchObject([
      {
        categoryId,
        categoryName: expenseCategory.name,
      },
    ]);
  });

  it.each([
    ['0', '100.25', false],
    ['25.10', '75.15', false],
    ['100.25', '0', false],
    ['100.26', '-0.01', true],
  ])(
    'calculates progress for spending of %s',
    async (spent, remaining, over) => {
      repository.find.mockResolvedValueOnce([
        { ...payload, category: expenseCategory },
      ]);
      if (spent !== '0') {
        summarizeByCategory.mockResolvedValueOnce([
          { categoryId, currency: 'COP', totalAmount: spent },
        ]);
      }

      const response = await request(app.getHttpServer())
        .get('/budgets')
        .query({ month: payload.month })
        .expect(200);

      expect(response.body).toMatchObject([
        {
          categoryId,
          categoryName: expenseCategory.name,
          limitAmount: '100.25',
          spentAmount: spent === '25.10' ? '25.1' : spent,
          remainingAmount: remaining,
          isOverBudget: over,
        },
      ]);
      expect(summarizeByCategory).toHaveBeenCalledTimes(1);
      expect(summarizeByCategory).toHaveBeenCalledWith(owner, {
        groupBy: 'month',
        from: '2026-12-01',
        to: '2026-12-31',
      });
    },
  );

  it('uses one grouped query and matches expenses by category and currency', async () => {
    repository.find.mockResolvedValueOnce([
      { ...payload, category: expenseCategory },
      { ...payload, currency: 'USD', category: expenseCategory },
    ]);
    summarizeByCategory.mockResolvedValueOnce([
      { categoryId, currency: 'COP', totalAmount: '20' },
      { categoryId, currency: 'USD', totalAmount: '30' },
      { categoryId, currency: null, totalAmount: '90' },
      { categoryId: 'another-category', currency: 'COP', totalAmount: '90' },
    ]);

    const response = await request(app.getHttpServer())
      .get('/budgets')
      .query({ month: payload.month })
      .expect(200);

    expect(response.body).toMatchObject([
      { currency: 'COP', spentAmount: '20' },
      { currency: 'USD', spentAmount: '30' },
    ]);
    expect(summarizeByCategory).toHaveBeenCalledTimes(1);
  });

  it('returns 409 for a duplicate reported by PostgreSQL', async () => {
    const driverError = Object.assign(new Error('duplicate key'), {
      code: '23505',
      constraint: BUDGET_SCOPE_UNIQUE,
    });
    repository.save.mockRejectedValueOnce(
      new QueryFailedError('INSERT', [], driverError),
    );

    const response = await request(app.getHttpServer())
      .post('/budgets')
      .send(payload)
      .expect(409);
    expect(response.body).toMatchObject({ message: 'Budget already exists' });
  });

  it.each([
    { isArchived: true },
    { type: CategoryType.INCOME },
    { userId: otherUser },
  ])(
    'rejects an inaccessible or invalid category %j without writing',
    async (override) => {
      const category = { ...expenseCategory, ...override };
      findCategory.mockImplementationOnce(
        (_entity: typeof Category, { where }: { where: Partial<Category>[] }) =>
          Promise.resolve(
            where.some((criteria) =>
              Object.entries(criteria).every(
                ([key, value]) => category[key as keyof Category] === value,
              ),
            )
              ? category
              : null,
          ),
      );

      await request(app.getHttpServer())
        .post('/budgets')
        .send(payload)
        .expect(404);
      expect(repository.save).not.toHaveBeenCalled();
    },
  );

  it('lists only budgets for the authenticated user and requested month', async () => {
    const rows = [
      { id: 'mine', userId: owner, month: payload.month },
      { id: 'theirs', userId: otherUser, month: payload.month },
      { id: 'previous', userId: owner, month: '2026-11' },
    ];
    repository.find.mockImplementation(
      ({ where }: { where: Pick<Budget, 'userId' | 'month'> }) =>
        Promise.resolve(
          rows
            .filter(
              (row) => row.userId === where.userId && row.month === where.month,
            )
            .map((row) => ({ ...payload, ...row, category: expenseCategory })),
        ),
    );

    for (const [userId, id] of [
      [owner, 'mine'],
      [otherUser, 'theirs'],
    ]) {
      await request(app.getHttpServer())
        .get('/budgets')
        .set('x-test-user', userId)
        .query({ month: payload.month })
        .expect(200, [
          {
            ...payload,
            id,
            userId,
            categoryName: 'Groceries',
            limitAmount: '100.25',
            spentAmount: '0',
            remainingAmount: '100.25',
            isOverBudget: false,
          },
        ]);
    }
    await request(app.getHttpServer())
      .get('/budgets')
      .query({ month: '2027-01' })
      .expect(200, []);
    expect(repository.find).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: owner, month: payload.month },
        relations: { category: true },
      }),
    );
    expect(summarizeByCategory.mock.calls.map(([userId]) => userId)).toEqual([
      owner,
      otherUser,
    ]);
  });

  it.each([
    { month: '2026-13' },
    { month: '2026-1' },
    { month: '0000-01' },
    { currency: 'EUR' },
    { limitAmount: 0 },
    { limitAmount: 1.001 },
    { limitAmount: 1e-7 },
    { userId: otherUser },
  ])('rejects an invalid creation payload %j', async (override) => {
    await request(app.getHttpServer())
      .post('/budgets')
      .send({ ...payload, ...override })
      .expect(400);
    expect(findCategory).not.toHaveBeenCalled();
  });

  describe('PATCH /budgets/:id', () => {
    const id = '22222222-2222-4222-8222-222222222222';
    const path = `/budgets/${id}`;
    const budget = {
      ...payload,
      id,
      userId: owner,
      category: expenseCategory,
      limitAmount: new Decimal(payload.limitAmount),
    };

    it('updates only the limit and returns the category name', async () => {
      repository.findOne.mockResolvedValueOnce(budget);
      repository.update.mockResolvedValueOnce({ affected: 1 });

      const response = await request(app.getHttpServer())
        .patch(path)
        .send({ limitAmount: 150.5 })
        .expect(200);

      expect(response.body).toMatchObject({
        ...payload,
        id,
        limitAmount: '150.5',
        categoryName: expenseCategory.name,
        userId: owner,
      });
      expect(repository.findOne).toHaveBeenCalledWith({
        where: { id, userId: owner },
        relations: { category: true },
      });
      const updatedAt: unknown = expect.any(Date);
      expect(repository.update).toHaveBeenCalledWith(
        { id, userId: owner },
        { limitAmount: new Decimal('150.5'), updatedAt },
      );
    });

    it('rejects a malformed UUID without looking up the budget', async () => {
      await request(app.getHttpServer())
        .patch('/budgets/invalid')
        .send({ limitAmount: 150 })
        .expect(400);
      expect(repository.findOne).not.toHaveBeenCalled();
    });

    it.each([
      {},
      { limitAmount: null },
      { limitAmount: '100' },
      { limitAmount: 0 },
      { limitAmount: 1.001 },
      { limitAmount: 100, categoryId },
      { limitAmount: 100, month: '2027-01' },
      { limitAmount: 100, currency: 'USD' },
    ])('rejects an invalid update body %j', async (body) => {
      await request(app.getHttpServer()).patch(path).send(body).expect(400);
      expect(repository.findOne).not.toHaveBeenCalled();
      expect(repository.update).not.toHaveBeenCalled();
    });

    it('returns the same 404 for a missing or foreign budget', async () => {
      repository.findOne.mockImplementation(
        ({ where }: { where: Pick<Budget, 'id' | 'userId'> }) =>
          Promise.resolve(
            where.id === id && where.userId === owner ? budget : null,
          ),
      );
      const missing = await request(app.getHttpServer())
        .patch('/budgets/33333333-3333-4333-8333-333333333333')
        .send({ limitAmount: 150 })
        .expect(404);
      const foreign = await request(app.getHttpServer())
        .patch(path)
        .set('x-test-user', otherUser)
        .send({ limitAmount: 150 })
        .expect(404);

      expect(missing.body).toMatchObject({ message: 'Budget not found' });
      expect(foreign.body).toEqual(missing.body);
      expect(repository.update).not.toHaveBeenCalled();
    });

    it('allows lowering the limit below spending and reflects that in the next GET', async () => {
      let stored = { ...budget };
      repository.findOne.mockResolvedValueOnce(stored);
      repository.update.mockImplementationOnce(
        (_scope: unknown, changes: Partial<typeof budget>) => {
          stored = { ...stored, ...changes };
          return Promise.resolve({ affected: 1 });
        },
      );
      repository.find.mockImplementationOnce(() => Promise.resolve([stored]));
      summarizeByCategory.mockResolvedValueOnce([
        { categoryId, currency: 'COP', totalAmount: '80.25' },
      ]);

      const updated = await request(app.getHttpServer())
        .patch(path)
        .send({ limitAmount: 50 })
        .expect(200);
      expect(updated.body).toMatchObject({ limitAmount: '50' });
      const listed = await request(app.getHttpServer())
        .get('/budgets')
        .query({ month: budget.month })
        .expect(200);
      expect(listed.body).toMatchObject([
        {
          id,
          limitAmount: '50',
          spentAmount: '80.25',
          remainingAmount: '-30.25',
          isOverBudget: true,
        },
      ]);
    });
  });

  it('requires a valid month when listing', async () => {
    await request(app.getHttpServer()).get('/budgets').expect(400);
    await request(app.getHttpServer())
      .get('/budgets?month=2026-00')
      .expect(400);
    expect(repository.find).not.toHaveBeenCalled();
  });
});
