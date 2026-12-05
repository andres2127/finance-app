import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CreateTransactionDto } from './dto/create-transaction.dto';
import { CreateTransferDto } from './dto/create-transfer.dto';
import { UpdateTransactionDto } from './dto/update-transaction.dto';
import { CategorySummaryQueryDto } from './dto/category-summary-query.dto';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { Transaction } from './entities/transaction.entity';
import { Account } from '../accounts/entities/account.entity';
import { Category } from '../categories/entities/category.entity';
import { CategoryType } from '../categories/enum/category-type.enum';
import { TransactionStatus, TransactionType } from './enum/transactions.enum';
import Decimal from 'decimal.js';

const categorySummaryDateFormats: Record<
  CategorySummaryQueryDto['groupBy'],
  string
> = {
  day: 'YYYY-MM-DD',
  week: 'IYYY-"W"IW',
  month: 'YYYY-MM',
  year: 'YYYY',
};

export interface CategorySummaryRow {
  period: string;
  categoryId: string | null;
  categoryName: string | null;
  currency: Transaction['currency'];
  totalAmount: string;
}

@Injectable()
export class TransactionsService {
  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  /** Records an income or expense and commits its balance change atomically. */
  async create(
    userId: string,
    createTransactionDto: CreateTransactionDto,
  ): Promise<Transaction> {
    return this.dataSource.transaction((manager) =>
      this.createWithManager(manager, userId, createTransactionDto),
    );
  }

  /** Posts a movement using the caller's transaction, including its balance update. */
  async createWithManager(
    manager: EntityManager,
    userId: string,
    createTransactionDto: Omit<CreateTransactionDto, 'amount'> & {
      amount: number | Decimal;
    },
  ): Promise<Transaction> {
    const accountRepository = manager.getRepository(Account);
    const categoryRepository = manager.getRepository(Category);
    const transactionRepository = manager.getRepository(Transaction);

    const account = await accountRepository.findOne({
      where: {
        id: createTransactionDto.accountId,
        userId: userId,
        isArchived: false,
      },
      lock: {
        // Serialize balance updates so concurrent movements cannot overwrite each other.
        mode: 'pessimistic_write',
      },
    });
    if (!account) {
      throw new NotFoundException('Account not found');
    }
    if (account.currency !== createTransactionDto.currency) {
      throw new BadRequestException(
        `This account uses ${account.currency}, but the transaction uses ${createTransactionDto.currency}`,
      );
    }

    // System categories are shared. Personal categories are scoped to the owner.
    const category = await categoryRepository.findOne({
      where: [
        {
          id: createTransactionDto.categoryId,
          isSystem: true,
          isArchived: false,
        },
        {
          id: createTransactionDto.categoryId,
          userId,
          isSystem: false,
          isArchived: false,
        },
      ],
    });
    if (!category) {
      throw new NotFoundException('Category not found');
    }

    const expectedCategoryType =
      createTransactionDto.type === TransactionType.INCOME
        ? CategoryType.INCOME
        : CategoryType.EXPENSE;

    if (category.type !== expectedCategoryType) {
      throw new BadRequestException(
        'Category type must match transaction type',
      );
    }

    const amount = new Decimal(createTransactionDto.amount);
    const currentBalance = new Decimal(account.currentBalance);

    if (createTransactionDto.type === TransactionType.INCOME) {
      account.currentBalance = currentBalance.plus(amount);
    } else {
      if (currentBalance.lt(amount)) {
        throw new BadRequestException('Insufficient funds');
      }
      account.currentBalance = currentBalance.minus(amount);
    }

    const transaction = transactionRepository.create({
      userId,
      accountId: account.id,
      categoryId: category.id,
      type: createTransactionDto.type,
      status: TransactionStatus.COMPLETED,
      amount,
      // Keep the posting currency even if the account currency changes later.
      currency: account.currency,
      description: createTransactionDto.description ?? null,
      transactionDate: createTransactionDto.transactionDate
        ? new Date(createTransactionDto.transactionDate)
        : new Date(),
      destinationAccountId: null,
      reversedAt: null,
    });
    await accountRepository.save(account);
    return transactionRepository.save(transaction);
  }

  /** Debits and credits the same amount in a single database transaction. */
  async createTransfer(
    userId: string,
    dto: CreateTransferDto,
  ): Promise<Transaction> {
    const sourceId = dto.accountId.toLowerCase();
    const destinationId = dto.destinationAccountId.toLowerCase();

    if (sourceId === destinationId) {
      throw new BadRequestException(
        'Source and destination accounts must be different',
      );
    }

    return this.dataSource.transaction(async (manager) => {
      const accountRepository = manager.getRepository(Account);
      const transactionRepository = manager.getRepository(Transaction);

      // Lock by account ID to avoid deadlocks between opposite transfers.
      const [firstIdToLock, secondIdToLock] = [sourceId, destinationId].sort();
      const findAndLockAccount = (id: string) =>
        accountRepository.findOne({
          where: { id, userId, isArchived: false },
          lock: { mode: 'pessimistic_write' },
        });

      const firstLockedAccount = await findAndLockAccount(firstIdToLock);
      const secondLockedAccount = await findAndLockAccount(secondIdToLock);

      if (!firstLockedAccount || !secondLockedAccount) {
        throw new NotFoundException('Source or destination account not found');
      }

      // Restore the requested debit and credit roles after locking by ID.
      const sourceWasLockedFirst = firstIdToLock === sourceId;
      const source = sourceWasLockedFirst
        ? firstLockedAccount
        : secondLockedAccount;
      const destination = sourceWasLockedFirst
        ? secondLockedAccount
        : firstLockedAccount;

      if (source.currency !== dto.currency) {
        throw new BadRequestException(
          `Source account uses ${source.currency}, but the transfer uses ${dto.currency}`,
        );
      }

      if (destination.currency !== dto.currency) {
        throw new BadRequestException(
          `Destination account uses ${destination.currency}, but the transfer uses ${dto.currency}`,
        );
      }

      // Interpret the available balance only after both currency checks pass.
      const amount = new Decimal(dto.amount);
      const sourceBalance = new Decimal(source.currentBalance);

      if (sourceBalance.lt(amount)) {
        throw new BadRequestException('Insufficient funds');
      }

      source.currentBalance = sourceBalance.minus(amount);
      destination.currentBalance = new Decimal(destination.currentBalance).plus(
        amount,
      );

      const transfer = transactionRepository.create({
        userId,
        accountId: source.id,
        destinationAccountId: destination.id,
        categoryId: null,
        type: TransactionType.TRANSFER,
        status: TransactionStatus.COMPLETED,
        amount,
        currency: source.currency,
        description: dto.description ?? null,
        transactionDate: dto.transactionDate
          ? new Date(dto.transactionDate)
          : new Date(),
        reversedAt: null,
      });

      await accountRepository.save([source, destination]);
      return transactionRepository.save(transfer);
    });
  }

  async findAll(userId: string) {
    const transactions = await this.dataSource
      .getRepository(Transaction)
      .createQueryBuilder('movement')
      .leftJoinAndSelect('movement.category', 'category')
      .where('movement.userId = :userId', { userId })
      .orderBy('movement.transactionDate', 'DESC')
      .addOrderBy('movement.createdAt', 'DESC')
      .addOrderBy('movement.id', 'DESC')
      .getMany();

    return transactions.map((transaction) => this.toResponse(transaction));
  }

  async summarizeByCategory(
    userId: string,
    { from, to, groupBy }: CategorySummaryQueryDto,
  ): Promise<CategorySummaryRow[]> {
    if (from > to) {
      throw new BadRequestException('from must be on or before to');
    }

    // Interpret day boundaries in Bogotá before comparing them with timestamptz.
    return this.dataSource
      .getRepository(Transaction)
      .createQueryBuilder('movement')
      .leftJoin('movement.category', 'category')
      .select(
        'to_char(date_trunc(:groupBy, timezone(:timeZone, movement.transactionDate)), :dateFormat)',
        'period',
      )
      .addSelect('movement.categoryId', 'categoryId')
      .addSelect('category.name', 'categoryName')
      .addSelect('movement.currency', 'currency')
      .addSelect('CAST(SUM(movement.amount) AS text)', 'totalAmount')
      .where('movement.userId = :userId', { userId })
      .andWhere('movement.type = :type', { type: TransactionType.EXPENSE })
      .andWhere('movement.status = :status', {
        status: TransactionStatus.COMPLETED,
      })
      .andWhere(
        'movement.transactionDate >= timezone(:timeZone, CAST(CAST(:from AS date) AS timestamp))',
        { from },
      )
      .andWhere(
        'movement.transactionDate < timezone(:timeZone, CAST(CAST(:to AS date) + 1 AS timestamp))',
        { to },
      )
      .setParameters({
        groupBy,
        timeZone: 'America/Bogota',
        dateFormat: categorySummaryDateFormats[groupBy],
      })
      .groupBy('"period"')
      .addGroupBy('movement.categoryId')
      .addGroupBy('category.name')
      .addGroupBy('movement.currency')
      .orderBy('period', 'DESC')
      .addOrderBy('movement.categoryId', 'ASC')
      .addOrderBy('movement.currency', 'ASC', 'NULLS LAST')
      .getRawMany<CategorySummaryRow>();
  }

  async findOne(id: string, userId: string) {
    const transaction = await this.dataSource
      .getRepository(Transaction)
      .createQueryBuilder('movement')
      .leftJoinAndSelect('movement.category', 'category')
      .where('movement.id = :id AND movement.userId = :userId', { id, userId })
      .getOne();

    if (!transaction) {
      throw new NotFoundException('Transaction not found');
    }

    return this.toResponse(transaction);
  }

  async reverse(id: string, userId: string): Promise<Transaction> {
    return this.dataSource.transaction(async (manager) => {
      const transactionRepository = manager.getRepository(Transaction);
      const accountRepository = manager.getRepository(Account);

      // Check the status under the row lock so a concurrent reversal cannot post twice.
      const movement = await transactionRepository.findOne({
        where: { id, userId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!movement) {
        throw new NotFoundException('Transaction not found');
      }
      if (movement.status === TransactionStatus.REVERSED) {
        throw new ConflictException('Transaction already reversed');
      }
      if (movement.currency === null) {
        throw new BadRequestException('Transaction currency is unknown');
      }

      const sourceId = movement.accountId;
      const destinationId = movement.destinationAccountId;
      const accountIds = destinationId
        ? [sourceId, destinationId].sort()
        : [sourceId];
      const accounts = new Map<string, Account>();

      // Match createTransfer's lock order, including when undoing its direction.
      for (const accountId of accountIds) {
        const account = await accountRepository.findOne({
          where: { id: accountId, userId },
          lock: { mode: 'pessimistic_write' },
        });
        if (!account) {
          throw new NotFoundException('Account not found');
        }
        if (account.currency !== movement.currency) {
          throw new BadRequestException(
            'Account currency does not match transaction currency',
          );
        }
        accounts.set(accountId, account);
      }

      const source = accounts.get(sourceId);
      const destination = destinationId
        ? accounts.get(destinationId)
        : undefined;
      const isIncome = movement.type === TransactionType.INCOME;
      const debit = isIncome ? source : destination;
      const credit = isIncome ? undefined : source;
      const amount = new Decimal(movement.amount);

      if (debit) {
        const balance = new Decimal(debit.currentBalance);
        if (balance.lt(amount)) {
          throw new BadRequestException('Insufficient funds');
        }
        debit.currentBalance = balance.minus(amount);
      }
      if (credit) {
        credit.currentBalance = new Decimal(credit.currentBalance).plus(amount);
      }

      movement.status = TransactionStatus.REVERSED;
      movement.reversedAt = new Date();
      await accountRepository.save([...accounts.values()]);
      return transactionRepository.save(movement);
    });
  }

  private toResponse(transaction: Transaction) {
    return {
      id: transaction.id,
      type: transaction.type,
      status: transaction.status,
      amount: transaction.amount,
      currency: transaction.currency,
      description: transaction.description,
      transactionDate: transaction.transactionDate,
      accountId: transaction.accountId,
      destinationAccountId: transaction.destinationAccountId,
      categoryId: transaction.categoryId,
      categoryName: transaction.category?.name ?? null,
    };
  }

  // The remaining methods are route placeholders.
  update(id: number, updateTransactionDto: UpdateTransactionDto) {
    void updateTransactionDto;
    return `This action updates a #${id} transaction`;
  }
}
