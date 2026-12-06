import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import Decimal from 'decimal.js';
import { DataSource } from 'typeorm';
import { Account } from '../accounts/entities/account.entity';
import { Category } from '../categories/entities/category.entity';
import { CategoryType } from '../categories/enum/category-type.enum';
import { Transaction } from './entities/transaction.entity';
import { TransactionStatus, TransactionType } from './enum/transactions.enum';
import { TransactionsService } from './transactions.service';

describe('TransactionsService', () => {
  let service: TransactionsService;
  const accountRepository = { findOne: jest.fn(), save: jest.fn() };
  const categoryRepository = { findOne: jest.fn() };
  const listQuery = {
    leftJoinAndSelect: jest.fn().mockReturnThis(),
    where: jest
      .fn<void, [string, { userId: string; id?: string }]>()
      .mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    addOrderBy: jest.fn().mockReturnThis(),
    getMany: jest.fn(),
    getOne: jest.fn(),
  };
  const transactionRepository = {
    findOne: jest.fn(),
    createQueryBuilder: jest.fn(() => listQuery),
    create: jest.fn((transaction: Partial<Transaction>) => transaction),
    save: jest.fn((transaction: Partial<Transaction>) => transaction),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const repositories = new Map<unknown, unknown>([
      [Account, accountRepository],
      [Category, categoryRepository],
      [Transaction, transactionRepository],
    ]);
    const module = await Test.createTestingModule({
      providers: [
        TransactionsService,
        {
          provide: DataSource,
          useValue: {
            getRepository: (entity: unknown) => repositories.get(entity),
            // Run the callback against repository doubles without opening a database transaction.
            transaction: (callback: (manager: unknown) => unknown) =>
              callback({
                getRepository: (entity: unknown) => repositories.get(entity),
              }),
          },
        },
      ],
    }).compile();

    service = module.get<TransactionsService>(TransactionsService);
  });

  it('rejects a summary whose start date follows its end date', async () => {
    await expect(
      service.summarizeByCategory('owner', {
        groupBy: 'day',
        from: '2026-12-05',
        to: '2026-12-04',
      }),
    ).rejects.toMatchObject({ status: 400 });
    expect(transactionRepository.createQueryBuilder).not.toHaveBeenCalled();
  });

  describe('reverse', () => {
    const movementId = 'movement';
    const userId = 'owner';
    const lock = { mode: 'pessimistic_write' };

    function movement(type: TransactionType, currency: 'USD' | null = 'USD') {
      return {
        id: movementId,
        type,
        currency,
        amount: new Decimal('10.25'),
        accountId: 'source',
        destinationAccountId:
          type === TransactionType.TRANSFER ? 'destination' : null,
        status: TransactionStatus.COMPLETED,
        reversedAt: null,
      };
    }

    it.each([
      [TransactionType.INCOME, '9.75'],
      [TransactionType.EXPENSE, '30.25'],
    ])(
      'reverses %s and saves the balance and reversal date',
      async (type, balance) => {
        const original = movement(type);
        const source = { currency: 'USD', currentBalance: new Decimal(20) };
        transactionRepository.findOne.mockResolvedValueOnce(original);
        accountRepository.findOne.mockResolvedValueOnce(source);

        const reversalDate: unknown = expect.any(Date);
        await expect(
          service.reverse(movementId, userId),
        ).resolves.toMatchObject({
          id: movementId,
          status: TransactionStatus.REVERSED,
          reversedAt: reversalDate,
        });
        expect(transactionRepository.findOne).toHaveBeenCalledWith({
          where: { id: movementId, userId },
          lock,
        });
        expect(source.currentBalance.toString()).toBe(balance);
        expect(accountRepository.save).toHaveBeenCalledWith([source]);
        expect(transactionRepository.save).toHaveBeenCalledWith(original);
      },
    );

    it('returns funds to the origin and locks transfer accounts by ID', async () => {
      const source = { currency: 'USD', currentBalance: new Decimal(5) };
      const destination = {
        currency: 'USD',
        currentBalance: new Decimal('10.25'),
      };
      transactionRepository.findOne.mockResolvedValueOnce(
        movement(TransactionType.TRANSFER),
      );
      accountRepository.findOne
        .mockResolvedValueOnce(destination)
        .mockResolvedValueOnce(source);

      await service.reverse(movementId, userId);

      expect(accountRepository.findOne.mock.calls).toEqual([
        [{ where: { id: 'destination', userId }, lock }],
        [{ where: { id: 'source', userId }, lock }],
      ]);
      expect(source.currentBalance.toString()).toBe('15.25');
      expect(destination.currentBalance.toString()).toBe('0');
      expect(accountRepository.save).toHaveBeenCalledWith([
        destination,
        source,
      ]);
    });

    it('returns 409 for a second reversal without saving again', async () => {
      const original = movement(TransactionType.INCOME);
      const source = { currency: 'USD', currentBalance: new Decimal(20) };
      transactionRepository.findOne
        .mockResolvedValueOnce(original)
        .mockResolvedValueOnce(original);
      accountRepository.findOne.mockResolvedValueOnce(source);

      await service.reverse(movementId, userId);
      await expect(service.reverse(movementId, userId)).rejects.toMatchObject({
        status: 409,
      });

      expect(accountRepository.findOne).toHaveBeenCalledTimes(1);
      expect(accountRepository.save).toHaveBeenCalledTimes(1);
      expect(transactionRepository.save).toHaveBeenCalledTimes(1);
      expect(source.currentBalance.toString()).toBe('9.75');
    });

    it.each(['missing', 'belongs to another user'])(
      'returns 404 when the movement is %s',
      async () => {
        transactionRepository.findOne.mockResolvedValueOnce(null);

        await expect(
          service.reverse(movementId, 'requester'),
        ).rejects.toMatchObject({
          status: 404,
          message: 'Transaction not found',
        });
        expect(transactionRepository.findOne).toHaveBeenCalledWith({
          where: { id: movementId, userId: 'requester' },
          lock,
        });
        expect(accountRepository.findOne).not.toHaveBeenCalled();
        expect(accountRepository.save).not.toHaveBeenCalled();
        expect(transactionRepository.save).not.toHaveBeenCalled();
      },
    );

    it.each([
      [TransactionType.INCOME, 'USD', 'USD', 'Insufficient funds'],
      [TransactionType.TRANSFER, 'USD', 'USD', 'Insufficient funds'],
      [TransactionType.EXPENSE, null, 'USD', 'Transaction currency is unknown'],
      [
        TransactionType.EXPENSE,
        'USD',
        'COP',
        'Account currency does not match transaction currency',
      ],
      [
        TransactionType.TRANSFER,
        'USD',
        'COP',
        'Account currency does not match transaction currency',
      ],
    ] as const)(
      'rejects %s reversals with currency %s on %s when %s',
      async (
        type: TransactionType,
        currency: 'USD' | null,
        accountCurrency: string,
        message: string,
      ) => {
        const original = movement(type, currency);
        const source = {
          currency: type === TransactionType.TRANSFER ? 'USD' : accountCurrency,
          currentBalance: new Decimal(10),
        };
        const destination = {
          currency: accountCurrency,
          currentBalance: new Decimal(10),
        };
        transactionRepository.findOne.mockResolvedValueOnce(original);
        if (type === TransactionType.TRANSFER) {
          accountRepository.findOne.mockResolvedValueOnce(destination);
        }
        accountRepository.findOne.mockResolvedValue(source);

        await expect(service.reverse(movementId, userId)).rejects.toMatchObject(
          {
            status: 400,
            message,
          },
        );
        expect(source.currentBalance.toString()).toBe('10');
        expect(destination.currentBalance.toString()).toBe('10');
        expect(original.status).toBe(TransactionStatus.COMPLETED);
        expect(original.reversedAt).toBeNull();
        expect(accountRepository.save).not.toHaveBeenCalled();
        expect(transactionRepository.save).not.toHaveBeenCalled();
      },
    );
  });

  describe('findOne', () => {
    const id = '11111111-1111-4111-8111-111111111111';
    const owner = 'owner';
    const transaction = {
      id,
      type: TransactionType.INCOME,
      status: TransactionStatus.COMPLETED,
      amount: new Decimal('100.25'),
      currency: 'COP',
      description: null,
      transactionDate: new Date('2026-08-31T12:00:00Z'),
      accountId: 'source',
      destinationAccountId: null,
      categoryId: 'category',
    };

    it('returns the same fields as the list, including the category name', async () => {
      listQuery.getOne.mockResolvedValueOnce({
        ...transaction,
        userId: owner,
        category: { name: 'Salary' },
      });

      await expect(service.findOne(id, owner)).resolves.toEqual({
        ...transaction,
        categoryName: 'Salary',
      });
      expect(listQuery.leftJoinAndSelect).toHaveBeenCalledWith(
        'movement.category',
        'category',
      );
      expect(listQuery.where).toHaveBeenCalledWith(
        'movement.id = :id AND movement.userId = :userId',
        { id, userId: owner },
      );
    });

    it('returns a transfer without a category and preserves null currency', async () => {
      const transfer = {
        ...transaction,
        type: TransactionType.TRANSFER,
        currency: null,
        destinationAccountId: 'destination',
        categoryId: null,
      };
      listQuery.getOne.mockResolvedValueOnce({ ...transfer, category: null });

      await expect(service.findOne(id, owner)).resolves.toEqual({
        ...transfer,
        categoryName: null,
      });
    });

    it('returns the same 404 for a missing ID and another user’s transaction', async () => {
      const missingId = '22222222-2222-4222-8222-222222222222';
      listQuery.getOne.mockResolvedValueOnce(null).mockResolvedValueOnce(null);

      await expect(service.findOne(missingId, owner)).rejects.toThrow(
        new NotFoundException('Transaction not found'),
      );
      await expect(service.findOne(id, 'another-user')).rejects.toThrow(
        new NotFoundException('Transaction not found'),
      );
      expect(listQuery.where.mock.calls).toEqual([
        [
          'movement.id = :id AND movement.userId = :userId',
          { id: missingId, userId: owner },
        ],
        [
          'movement.id = :id AND movement.userId = :userId',
          { id, userId: 'another-user' },
        ],
      ]);
    });
  });

  it('orders by movement date, creation date, and ID descending', async () => {
    listQuery.getMany.mockResolvedValue([]);

    await expect(service.findAll('user')).resolves.toEqual([]);

    expect(listQuery.orderBy).toHaveBeenCalledWith(
      'movement.transactionDate',
      'DESC',
    );
    expect(listQuery.addOrderBy.mock.calls).toEqual([
      ['movement.createdAt', 'DESC'],
      ['movement.id', 'DESC'],
    ]);
  });

  it('includes a transfer without a category and preserves historical currency', async () => {
    const transfer = {
      id: 'transfer',
      type: TransactionType.TRANSFER,
      status: TransactionStatus.COMPLETED,
      amount: new Decimal('100.25'),
      currency: null,
      description: null,
      transactionDate: new Date('2026-08-31T12:00:00Z'),
      accountId: 'source',
      destinationAccountId: 'destination',
      categoryId: null,
    };
    listQuery.getMany.mockResolvedValue([
      { ...transfer, category: null, userId: 'user' },
    ]);

    const result = await service.findAll('user');

    expect(listQuery.leftJoinAndSelect).toHaveBeenCalledWith(
      'movement.category',
      'category',
    );
    expect(result).toEqual([{ ...transfer, categoryName: null }]);
    expect(JSON.parse(JSON.stringify(result))).toEqual([
      {
        ...transfer,
        amount: '100.25',
        transactionDate: transfer.transactionDate.toISOString(),
        categoryName: null,
      },
    ]);
  });

  it('scopes each listing to the requested user', async () => {
    const rows = [
      { id: 'first', userId: 'user-1', category: { name: 'Salary' } },
      { id: 'second', userId: 'user-2', category: { name: 'Groceries' } },
    ];
    // Simulate the database applying the bound user ID for each query.
    listQuery.getMany.mockImplementation(() => {
      const [, parameters] = listQuery.where.mock.lastCall;
      return Promise.resolve(
        rows.filter((row) => row.userId === parameters.userId),
      );
    });

    const first = await service.findAll('user-1');
    const second = await service.findAll('user-2');

    expect(listQuery.where.mock.calls).toEqual([
      ['movement.userId = :userId', { userId: 'user-1' }],
      ['movement.userId = :userId', { userId: 'user-2' }],
    ]);
    expect(first.map(({ id, categoryName }) => ({ id, categoryName }))).toEqual(
      [{ id: 'first', categoryName: 'Salary' }],
    );
    expect(second.map(({ id }) => id)).toEqual(['second']);
  });

  it.each([
    [TransactionType.INCOME, CategoryType.INCOME, 'COP', 300],
    [TransactionType.INCOME, CategoryType.INCOME, 'USD', 300],
    [TransactionType.EXPENSE, CategoryType.EXPENSE, 'USD', 100],
  ] as const)(
    'persists %s with category type %s in %s',
    async (type, categoryType, currency, expectedBalance) => {
      const account = {
        id: 'source',
        currency,
        currentBalance: new Decimal(200),
      };
      accountRepository.findOne.mockResolvedValue(account);
      categoryRepository.findOne.mockResolvedValue({ type: categoryType });

      const result = await service.create('user', {
        type,
        accountId: 'source',
        categoryId: 'category',
        currency,
        amount: 100,
      });

      expect(result.currency).toBe(currency);
      expect(account.currentBalance.toNumber()).toBe(expectedBalance);
      expect(transactionRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({ currency }),
      );
    },
  );

  describe('expense funds', () => {
    const expense = {
      type: TransactionType.EXPENSE,
      accountId: 'source',
      categoryId: 'category',
      currency: 'USD',
      amount: 100.25,
    } as const;

    beforeEach(() => {
      categoryRepository.findOne.mockResolvedValue({
        type: CategoryType.EXPENSE,
      });
    });

    it('rejects an expense above the available balance without writes', async () => {
      const account = {
        id: 'source',
        currency: 'USD',
        currentBalance: new Decimal('100.24'),
      };
      accountRepository.findOne.mockResolvedValue(account);

      await expect(service.create('user', expense)).rejects.toMatchObject({
        status: 400,
        message: 'Insufficient funds',
      });
      expect(account.currentBalance.toString()).toBe('100.24');
      expect(accountRepository.save).not.toHaveBeenCalled();
      expect(transactionRepository.save).not.toHaveBeenCalled();
    });

    it.each([
      ['100.25', '0'],
      ['100.26', '0.01'],
    ])(
      'posts the expense from %s and leaves %s',
      async (balance, remaining) => {
        const account = {
          id: 'source',
          currency: 'USD',
          currentBalance: new Decimal(balance),
        };
        accountRepository.findOne.mockResolvedValue(account);

        const movement = await service.create('user', expense);

        expect(account.currentBalance.toString()).toBe(remaining);
        expect(accountRepository.save).toHaveBeenCalledWith(account);
        expect(transactionRepository.save).toHaveBeenCalledWith(movement);
      },
    );
  });

  it('rejects USD income on a COP account before making any writes', async () => {
    const account = {
      id: 'source',
      currency: 'COP',
      currentBalance: new Decimal(200),
    };
    accountRepository.findOne.mockResolvedValue(account);

    await expect(
      service.create('user', {
        type: TransactionType.INCOME,
        accountId: 'source',
        categoryId: 'category',
        currency: 'USD',
        amount: 100,
      }),
    ).rejects.toThrow(
      new BadRequestException(
        'This account uses COP, but the transaction uses USD',
      ),
    );

    expect(account.currentBalance.toNumber()).toBe(200);
    expect(accountRepository.save).not.toHaveBeenCalled();
    expect(transactionRepository.save).not.toHaveBeenCalled();
  });

  it('persists the source currency and updates both USD balances', async () => {
    const source = {
      id: 'source',
      currency: 'USD',
      currentBalance: new Decimal(200),
    };
    const destination = {
      id: 'destination',
      currency: 'USD',
      currentBalance: new Decimal(20),
    };
    // The destination ID sorts first, while the origin must still be debited.
    accountRepository.findOne
      .mockResolvedValueOnce(destination)
      .mockResolvedValueOnce(source);

    const result = await service.createTransfer('user', {
      accountId: source.id,
      destinationAccountId: destination.id,
      currency: 'USD',
      amount: 100,
    });

    expect(result.currency).toBe('USD');
    expect(source.currentBalance.toNumber()).toBe(100);
    expect(destination.currentBalance.toNumber()).toBe(120);
  });

  it.each([
    ['COP', 'USD', 'Source account uses COP, but the transfer uses USD'],
    ['USD', 'COP', 'Destination account uses COP, but the transfer uses USD'],
    ['USD', 'USD', 'Insufficient funds'],
  ])(
    'rejects a USD transfer from %s to %s with %s',
    async (sourceCurrency, destinationCurrency, message) => {
      accountRepository.findOne
        .mockResolvedValueOnce({
          id: 'destination',
          currency: destinationCurrency,
          currentBalance: new Decimal(20),
        })
        .mockResolvedValueOnce({
          id: 'source',
          currency: sourceCurrency,
          currentBalance: new Decimal(99),
        });

      await expect(
        service.createTransfer('user', {
          accountId: 'source',
          destinationAccountId: 'destination',
          currency: 'USD',
          amount: 100,
        }),
      ).rejects.toThrow(new BadRequestException(message));

      expect(accountRepository.save).not.toHaveBeenCalled();
      expect(transactionRepository.save).not.toHaveBeenCalled();
    },
  );
});
