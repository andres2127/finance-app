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
import { Account } from '../accounts/entities/account.entity';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { Category } from '../categories/entities/category.entity';
import { CategoryType } from '../categories/enum/category-type.enum';
import { TransactionsService } from '../transactions/transactions.service';
import { SubscriptionPause } from './entities/subscription-pause.entity';
import {
  Subscription,
  SUBSCRIPTION_NAME_UNIQUE,
} from './entities/subscription.entity';
import { SubscriptionsController } from './subscriptions.controller';
import { SubscriptionsService } from './subscriptions.service';

describe('Subscriptions HTTP routes', () => {
  const owner = 'owner';
  const otherUser = 'other-user';
  const accountId = '11111111-1111-4111-8111-111111111111';
  const categoryId = '22222222-2222-4222-8222-222222222222';
  const payload = {
    name: 'Music',
    amount: 12.35,
    currency: 'USD',
    frequency: 'monthly',
    nextChargeDate: '2028-02-29',
    accountId,
    categoryId,
  };
  const account = {
    id: accountId,
    name: 'Card',
    userId: owner,
    isArchived: false,
    currency: 'USD',
    currentBalance: new Decimal(5),
  };
  const category = {
    id: categoryId,
    name: 'Entertainment',
    userId: null,
    isSystem: true,
    isArchived: false,
    type: CategoryType.EXPENSE,
  };
  const repository = {
    create: jest.fn((value: Partial<Subscription>) => value),
    save: jest.fn((value: Partial<Subscription>) =>
      Promise.resolve({
        ...value,
        id: 'subscription',
      }),
    ),
    find: jest.fn(),
    findOne: jest.fn(),
    update: jest.fn(),
  };
  const pauses = { insert: jest.fn(), update: jest.fn() };
  const getRepository = jest.fn((entity: unknown) =>
    entity === SubscriptionPause ? pauses : repository,
  );
  const findOne = jest.fn();
  let app: INestApplication<App>;
  let accounts: object[];
  let categories: object[];

  beforeAll(async () => {
    const manager = { findOne, getRepository };
    const module = await Test.createTestingModule({
      controllers: [SubscriptionsController],
      providers: [
        SubscriptionsService,
        { provide: TransactionsService, useValue: {} },
        {
          provide: DataSource,
          useValue: {
            getRepository,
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
    accounts = [account];
    categories = [category];
    findOne.mockImplementation(
      (
        entity: typeof Account | typeof Category,
        {
          where,
        }: { where: Record<string, unknown> | Record<string, unknown>[] },
      ) => {
        const candidates = entity === Account ? accounts : categories;
        const conditions = Array.isArray(where) ? where : [where];
        return Promise.resolve(
          candidates.find((candidate) =>
            conditions.some((condition) =>
              Object.entries(condition).every(
                ([key, value]) => Reflect.get(candidate, key) === value,
              ),
            ),
          ) ?? null,
        );
      },
    );
  });

  afterAll(async () => {
    await app.close();
  });

  it.each(['monthly', 'yearly'])(
    'creates an active %s subscription without charging the account',
    async (frequency) => {
      if (frequency === 'yearly') {
        categories = [{ ...category, isSystem: false, userId: owner }];
      }
      await request(app.getHttpServer())
        .post('/subscriptions')
        .send({ ...payload, frequency })
        .expect(201, {
          ...payload,
          id: 'subscription',
          userId: owner,
          frequency,
          amount: '12.35',
          accountName: 'Card',
          categoryName: 'Entertainment',
          isActive: true,
        });
      expect(repository.save).toHaveBeenCalledWith(
        expect.objectContaining({ amount: new Decimal('12.35') }),
      );
      expect(getRepository.mock.calls).toEqual([[Subscription]]);
      expect(account.currentBalance.toString()).toBe('5');
    },
  );

  it('rejects duplicate names for one user and accepts the same name for another', async () => {
    accounts = [account, { ...account, userId: otherUser }];
    const savedNames = new Set<string>();
    repository.save.mockImplementationOnce((value) => {
      savedNames.add(`${value.userId}:${value.name?.toLowerCase()}`);
      return Promise.resolve({ ...value, id: 'subscription' });
    });
    await request(app.getHttpServer())
      .post('/subscriptions')
      .send(payload)
      .expect(201);

    for (const name of ['Music', 'mUsIc', '  MUSIC  ', '  Music  ']) {
      repository.save.mockImplementationOnce((value) => {
        expect(
          savedNames.has(`${value.userId}:${value.name?.toLowerCase()}`),
        ).toBe(true);
        return Promise.reject(
          new QueryFailedError(
            'INSERT',
            [],
            Object.assign(new Error('duplicate'), {
              code: '23505',
              constraint: SUBSCRIPTION_NAME_UNIQUE,
            }),
          ),
        );
      });
      const response = await request(app.getHttpServer())
        .post('/subscriptions')
        .send({ ...payload, name })
        .expect(409);
      expect(response.body).toMatchObject({
        message: 'Subscription already exists',
      });
    }

    repository.save.mockImplementationOnce((value) => {
      expect(
        savedNames.has(`${value.userId}:${value.name?.toLowerCase()}`),
      ).toBe(false);
      return Promise.resolve({ ...value, id: 'second-subscription' });
    });
    const response = await request(app.getHttpServer())
      .post('/subscriptions')
      .set('x-test-user', otherUser)
      .send({ ...payload, name: '  MUSIC  ' })
      .expect(201);
    expect(response.body).toMatchObject({ userId: otherUser, name: 'MUSIC' });
  });

  it.each([
    ['23505', 'another_unique_index'],
    ['23514', SUBSCRIPTION_NAME_UNIQUE],
  ])(
    'does not map PostgreSQL error %s for %s to a conflict',
    async (code, constraint) => {
      repository.save.mockRejectedValueOnce(
        new QueryFailedError(
          'INSERT',
          [],
          Object.assign(new Error('database error'), {
            code,
            constraint,
          }),
        ),
      );
      await request(app.getHttpServer())
        .post('/subscriptions')
        .send(payload)
        .expect(500);
    },
  );

  it.each([
    { name: '  ' },
    { amount: 0 },
    { amount: 1.001 },
    { amount: '12.35' },
    { amount: 1e-7 },
    { currency: 'EUR' },
    { frequency: 'weekly' },
    { nextChargeDate: '2026-02-29' },
    { nextChargeDate: '2028-02-29T00:00:00Z' },
    { accountId: 'not-a-uuid' },
    { userId: otherUser },
  ])(
    'rejects an invalid body %j before accessing the database',
    async (override) => {
      await request(app.getHttpServer())
        .post('/subscriptions')
        .send({ ...payload, ...override })
        .expect(400);
      expect(findOne).not.toHaveBeenCalled();
      expect(repository.save).not.toHaveBeenCalled();
    },
  );

  it.each([{ userId: otherUser }, { isArchived: true }])(
    'rejects an unavailable account %j',
    async (override) => {
      accounts = [{ ...account, ...override }];
      await request(app.getHttpServer())
        .post('/subscriptions')
        .send(payload)
        .expect(404);
      expect(repository.save).not.toHaveBeenCalled();
    },
  );

  it('rejects a currency different from the account currency', async () => {
    const response = await request(app.getHttpServer())
      .post('/subscriptions')
      .send({ ...payload, currency: 'COP' })
      .expect(400);
    expect(response.body).toMatchObject({
      message: 'This account uses USD, but the subscription uses COP',
    });
    expect(repository.save).not.toHaveBeenCalled();
  });

  it.each([
    { isArchived: true },
    { type: CategoryType.INCOME },
    { isSystem: false, userId: otherUser },
  ])('rejects an unavailable expense category %j', async (override) => {
    categories = [{ ...category, ...override }];
    await request(app.getHttpServer())
      .post('/subscriptions')
      .send(payload)
      .expect(404);
    expect(repository.save).not.toHaveBeenCalled();
  });

  describe('PATCH /subscriptions/:id', () => {
    const id = '33333333-3333-4333-8333-333333333333';
    const path = `/subscriptions/${id}`;
    const subscription = {
      ...payload,
      id,
      userId: owner,
      amount: new Decimal(payload.amount),
      isActive: true,
      account,
      category,
    };

    it('updates only the provided fields and returns the list response format', async () => {
      repository.update.mockResolvedValueOnce({ affected: 1 });
      repository.findOne.mockResolvedValueOnce({
        ...subscription,
        amount: new Decimal('19.75'),
        nextChargeDate: '2028-03-31',
      });

      await request(app.getHttpServer())
        .patch(path)
        .send({ amount: 19.75, nextChargeDate: '2028-03-31' })
        .expect(200, {
          ...payload,
          id,
          userId: owner,
          amount: '19.75',
          nextChargeDate: '2028-03-31',
          isActive: true,
          accountName: account.name,
          categoryName: category.name,
        });

      expect(repository.update).toHaveBeenCalledWith(
        { id, userId: owner },
        { amount: new Decimal('19.75'), nextChargeDate: '2028-03-31' },
      );
      expect(repository.findOne).toHaveBeenCalledWith({
        where: { id, userId: owner },
        relations: { account: true, category: true },
      });
    });

    it.each([
      {},
      { name: null, amount: 10 },
      { amount: null },
      { nextChargeDate: null },
      { name: '   ' },
      { amount: 0 },
      { amount: 1.001 },
      { nextChargeDate: '2026-02-29' },
      { nextChargeDate: '2028-2-29' },
      { frequency: 'yearly' },
      { isActive: false },
    ])('rejects an invalid patch %j', async (body) => {
      await request(app.getHttpServer()).patch(path).send(body).expect(400);
      expect(repository.update).not.toHaveBeenCalled();
    });

    it('rejects a malformed UUID', async () => {
      await request(app.getHttpServer())
        .patch('/subscriptions/invalid')
        .send({ amount: 10 })
        .expect(400);
      expect(repository.update).not.toHaveBeenCalled();
    });

    it('returns the same 404 for a missing or foreign subscription', async () => {
      repository.update
        .mockResolvedValueOnce({ affected: 0 })
        .mockResolvedValueOnce({ affected: 0 });
      const missingPath = '/subscriptions/44444444-4444-4444-8444-444444444444';
      const missing = await request(app.getHttpServer())
        .patch(missingPath)
        .send({ amount: 10 })
        .expect(404);
      const foreign = await request(app.getHttpServer())
        .patch(path)
        .set('x-test-user', otherUser)
        .send({ amount: 10 })
        .expect(404);
      expect(missing.body).toMatchObject({ message: 'Subscription not found' });
      expect(foreign.body).toEqual(missing.body);
      expect(repository.update).toHaveBeenLastCalledWith(
        { id, userId: otherUser },
        { amount: new Decimal(10) },
      );
      expect(repository.findOne).not.toHaveBeenCalled();
    });

    it('returns 409 when the normalized name belongs to another subscription', async () => {
      repository.update.mockRejectedValueOnce(
        new QueryFailedError(
          'UPDATE',
          [],
          Object.assign(new Error('duplicate'), {
            code: '23505',
            constraint: SUBSCRIPTION_NAME_UNIQUE,
          }),
        ),
      );
      const response = await request(app.getHttpServer())
        .patch(path)
        .send({ name: '  VIDEO  ' })
        .expect(409);
      expect(response.body).toMatchObject({
        message: 'Subscription already exists',
      });
      expect(repository.update).toHaveBeenCalledWith(
        { id, userId: owner },
        { name: 'VIDEO' },
      );
    });

    it('accepts the subscription’s own name including case and whitespace changes', async () => {
      repository.update.mockResolvedValueOnce({ affected: 1 });
      repository.findOne.mockResolvedValueOnce({
        ...subscription,
        name: 'MUSIC',
      });

      const response = await request(app.getHttpServer())
        .patch(path)
        .send({ name: '  MUSIC  ' })
        .expect(200);
      expect(response.body).toMatchObject({
        id,
        name: 'MUSIC',
        amount: '12.35',
      });
      expect(repository.update).toHaveBeenCalledWith(
        { id, userId: owner },
        { name: 'MUSIC' },
      );
    });
  });

  describe.each([
    ['deactivate', false],
    ['activate', true],
  ] as const)('PATCH /subscriptions/:id/%s', (action, isActive) => {
    const id = '33333333-3333-4333-8333-333333333333';
    const path = `/subscriptions/${id}/${action}`;

    it('changes state once, keeps the past charge date, and returns 200 on retry', async () => {
      const subscription = {
        ...payload,
        id,
        userId: owner,
        amount: new Decimal(payload.amount),
        isActive: !isActive,
        nextChargeDate: '2025-01-31',
        updatedAt: '2026-12-01T12:00:00.000Z',
        account,
        category,
      };
      repository.update.mockImplementation(
        (where: Partial<Subscription>, changes: Partial<Subscription>) => {
          if (subscription.isActive !== where.isActive) {
            return Promise.resolve({ affected: 0 });
          }
          Object.assign(subscription, changes, {
            updatedAt: '2026-12-04T12:00:00.000Z',
          });
          return Promise.resolve({ affected: 1 });
        },
      );
      repository.findOne
        .mockResolvedValueOnce(subscription)
        .mockResolvedValueOnce(subscription);
      repository.find.mockImplementationOnce(() =>
        Promise.resolve([{ ...subscription, charges: [], pauses: [] }]),
      );

      const first = await request(app.getHttpServer()).patch(path).expect(200);
      expect(first.body).toEqual({
        ...payload,
        id,
        userId: owner,
        amount: '12.35',
        accountName: account.name,
        categoryName: category.name,
        isActive,
        nextChargeDate: '2025-01-31',
        updatedAt: '2026-12-04T12:00:00.000Z',
      });
      await request(app.getHttpServer()).patch(path).expect(200, first.body);
      expect(repository.update.mock.calls).toEqual([
        [{ id, userId: owner, isActive: !isActive }, { isActive }],
        [{ id, userId: owner, isActive: !isActive }, { isActive }],
      ]);
      expect(await repository.update.mock.results[1].value).toEqual({
        affected: 0,
      });
      const listed = await request(app.getHttpServer())
        .get('/subscriptions')
        .expect(200);
      const entries = listed.body as { projectedNextChargeDate: string }[];
      expect(entries).toMatchObject([first.body as unknown]);
      expect(typeof entries[0].projectedNextChargeDate).toBe('string');
    });

    it('rejects a malformed UUID without accessing the database', async () => {
      await request(app.getHttpServer())
        .patch(`/subscriptions/invalid/${action}`)
        .expect(400);
      expect(repository.update).not.toHaveBeenCalled();
    });

    it.each([
      [id, otherUser],
      ['44444444-4444-4444-8444-444444444444', owner],
    ])(
      'returns 404 when %s is unavailable to %s',
      async (subscriptionId, userId) => {
        repository.update.mockResolvedValueOnce({ affected: 0 });
        repository.findOne.mockResolvedValueOnce(null);

        const response = await request(app.getHttpServer())
          .patch(`/subscriptions/${subscriptionId}/${action}`)
          .set('x-test-user', userId)
          .expect(404);

        expect(response.body).toMatchObject({
          message: 'Subscription not found',
        });
        expect(repository.update).toHaveBeenCalledWith(
          { id: subscriptionId, userId, isActive: !isActive },
          { isActive },
        );
        expect(repository.findOne).toHaveBeenCalledWith({
          where: { id: subscriptionId, userId },
          relations: { account: true, category: true },
        });
      },
    );
  });

  it.each([
    ['invalid', { scheduledDate: '2026-02-28' }],
    ['33333333-3333-4333-8333-333333333333', {}],
    ['33333333-3333-4333-8333-333333333333', { scheduledDate: '2026-02-29' }],
    [
      '33333333-3333-4333-8333-333333333333',
      { scheduledDate: '2026-02-28', amount: 5 },
    ],
    [
      '33333333-3333-4333-8333-333333333333',
      { scheduledDate: '2026-02-28', accountId: 'invalid' },
    ],
    [
      '33333333-3333-4333-8333-333333333333',
      { scheduledDate: '2026-02-28', accountId: null },
    ],
  ])('rejects invalid charge confirmation input for %s', async (id, body) => {
    await request(app.getHttpServer())
      .post(`/subscriptions/${id}/charges/confirm`)
      .send(body)
      .expect(400);
    expect(findOne).not.toHaveBeenCalled();
  });

  it('projects the next date for active and inactive subscriptions without saving', async () => {
    const clock = jest
      .spyOn(Date, 'now')
      .mockReturnValue(Date.parse('2026-03-01T04:59:59.999Z'));
    try {
      const nextChargeDate = '2026-01-31';
      repository.find.mockResolvedValueOnce(
        [true, false].map((isActive) => ({
          ...payload,
          amount: new Decimal(payload.amount),
          account,
          category,
          nextChargeDate,
          isActive,
          charges: [],
          pauses: [],
        })),
      );
      const response = await request(app.getHttpServer())
        .get('/subscriptions')
        .expect(200);
      expect(response.body).toMatchObject([
        {
          nextChargeDate,
          projectedNextChargeDate: '2026-02-28',
          isActive: true,
        },
        {
          nextChargeDate,
          projectedNextChargeDate: '2026-02-28',
          isActive: false,
        },
      ]);
      expect(repository.update).not.toHaveBeenCalled();
      expect(repository.save).not.toHaveBeenCalled();
    } finally {
      clock.mockRestore();
    }
  });

  it('lists only the authenticated user’s subscriptions, earliest first', async () => {
    const rows = [
      { id: 'later', userId: owner, nextChargeDate: '2028-03-01' },
      { id: 'foreign', userId: otherUser, nextChargeDate: '2028-01-01' },
      { id: 'earlier', userId: owner, nextChargeDate: '2028-02-29' },
    ];
    repository.find.mockImplementation(
      ({
        where,
        order,
      }: {
        where: { userId: string };
        order: { nextChargeDate: string };
      }) =>
        Promise.resolve(
          rows
            .filter((row) => row.userId === where.userId)
            .sort((a, b) =>
              order.nextChargeDate === 'ASC'
                ? a.nextChargeDate.localeCompare(b.nextChargeDate)
                : b.nextChargeDate.localeCompare(a.nextChargeDate),
            )
            .map((row) => ({
              ...payload,
              ...row,
              account,
              category,
              amount: new Decimal(payload.amount),
              charges: [],
              pauses: [],
              isActive: true,
            })),
        ),
    );

    const response = await request(app.getHttpServer())
      .get('/subscriptions')
      .expect(200);
    expect(response.body).toMatchObject([
      {
        id: 'earlier',
        nextChargeDate: '2028-02-29',
        amount: '12.35',
        accountName: 'Card',
        categoryName: 'Entertainment',
      },
      { id: 'later', nextChargeDate: '2028-03-01' },
    ]);
    expect(repository.find).toHaveBeenCalledWith({
      where: { userId: owner },
      relations: { account: true, category: true, charges: true, pauses: true },
      relationLoadStrategy: 'query',
      order: { nextChargeDate: 'ASC', id: 'ASC' },
    });
    const foreign = await request(app.getHttpServer())
      .get('/subscriptions')
      .set('x-test-user', otherUser)
      .expect(200);
    expect(foreign.body).toMatchObject([{ id: 'foreign' }]);
    await request(app.getHttpServer())
      .get('/subscriptions')
      .set('x-test-user', 'empty')
      .expect(200, []);
  });
});
