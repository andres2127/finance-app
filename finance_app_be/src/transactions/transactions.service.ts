import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CreateTransactionDto } from './dto/create-transaction.dto';
import { CreateTransferDto } from './dto/create-transfer.dto';
import { UpdateTransactionDto } from './dto/update-transaction.dto';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Transaction } from './entities/transaction.entity';
import { Account } from '../accounts/entities/account.entity';
import { Category } from '../categories/entities/category.entity';
import { CategoryType } from '../categories/enum/category-type.enum';
import { TransactionStatus, TransactionType } from './enum/transactions.enum';
import Decimal from 'decimal.js';

@Injectable()
export class TransactionsService {
  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource ,
  ) {}

  /** Records an income or expense and commits its balance change atomically. */
  async create(
    userId: string,
    createTransactionDto: CreateTransactionDto,
  ): Promise<Transaction> {
    return this.dataSource.transaction(async (manager) => {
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
        createTransactionDto.type === TransactionType.INCOME ? CategoryType.INCOME : CategoryType.EXPENSE;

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
        transactionDate: createTransactionDto.transactionDate ? new Date(createTransactionDto.transactionDate) : new Date(),
        destinationAccountId: null,
        reversedAt: null,
      });
      await accountRepository.save(account);
      return transactionRepository.save(transaction);
    });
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

  // The remaining methods are route placeholders for reads, edits, and deletion.
  findAll() {
    return `This action returns all transactions`;
  }

  findOne(id: number) {
    return `This action returns a #${id} transaction`;
  }

  update(id: number, updateTransactionDto: UpdateTransactionDto) {
    void updateTransactionDto;
    return `This action updates a #${id} transaction`;
  }

  remove(id: number) {
    return `This action removes a #${id} transaction`;
  }
}
