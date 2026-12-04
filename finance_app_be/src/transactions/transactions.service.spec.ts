import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import Decimal from 'decimal.js';
import { DataSource } from 'typeorm';
import { Account } from '../accounts/entities/account.entity';
import { Category } from '../categories/entities/category.entity';
import { CategoryType } from '../categories/enum/category-type.enum';
import { Transaction } from './entities/transaction.entity';
import { TransactionType } from './enum/transactions.enum';
import { TransactionsService } from './transactions.service';

describe('TransactionsService', () => {
  let service: TransactionsService;
  const accountRepository = { findOne: jest.fn(), save: jest.fn() };
  const categoryRepository = { findOne: jest.fn() };
  const transactionRepository = {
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
