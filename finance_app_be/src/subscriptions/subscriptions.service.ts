import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import Decimal from 'decimal.js';
import { DataSource, IsNull, QueryFailedError, Repository } from 'typeorm';
import { Account } from '../accounts/entities/account.entity';
import { Category } from '../categories/entities/category.entity';
import { CategoryType } from '../categories/enum/category-type.enum';
import { TransactionType } from '../transactions/enum/transactions.enum';
import { TransactionsService } from '../transactions/transactions.service';
import { CreateSubscriptionDto } from './dto/create-subscription.dto';
import { UpdateSubscriptionDto } from './dto/update-subscription.dto';
import {
  projectNextChargeDate,
  chargeDateAt,
  firstChargeCycleOnOrAfter,
  todayInBogota,
} from './project-next-charge-date';
import { SubscriptionCharge } from './entities/subscription-charge.entity';
import { SubscriptionPause } from './entities/subscription-pause.entity';
import {
  Subscription,
  SUBSCRIPTION_NAME_UNIQUE,
} from './entities/subscription.entity';

@Injectable()
export class SubscriptionsService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly transactionsService: TransactionsService,
  ) {}

  /** Registers the schedule. Charging is a separate operation. */
  async create(userId: string, dto: CreateSubscriptionDto) {
    return this.dataSource.transaction(async (manager) => {
      // Keep the account and category valid until the subscription is saved.
      const account = await manager.findOne(Account, {
        where: { id: dto.accountId, userId, isArchived: false },
        lock: { mode: 'pessimistic_read' },
      });
      if (!account) {
        throw new NotFoundException('Account not found');
      }
      if (account.currency !== dto.currency) {
        throw new BadRequestException(
          `This account uses ${account.currency}, but the subscription uses ${dto.currency}`,
        );
      }

      const categoryCriteria = {
        id: dto.categoryId,
        type: CategoryType.EXPENSE,
        isArchived: false,
      };
      const category = await manager.findOne(Category, {
        where: [
          { ...categoryCriteria, isSystem: true },
          { ...categoryCriteria, isSystem: false, userId },
        ],
        lock: { mode: 'pessimistic_read' },
      });
      if (!category) {
        throw new NotFoundException('Expense category not found');
      }

      const repository = manager.getRepository(Subscription);
      try {
        const subscription = await repository.save(
          repository.create({
            userId,
            name: dto.name,
            amount: new Decimal(dto.amount),
            currency: account.currency,
            frequency: dto.frequency,
            nextChargeDate: dto.nextChargeDate,
            accountId: account.id,
            categoryId: category.id,
            isActive: true,
          }),
        );
        return this.toResponse(subscription, account.name, category.name);
      } catch (error) {
        this.rethrowWriteError(error);
      }
    });
  }

  async findAll(userId: string) {
    const subscriptions = await this.dataSource
      .getRepository(Subscription)
      .find({
        where: { userId },
        relations: {
          account: true,
          category: true,
          charges: true,
          pauses: true,
        },
        relationLoadStrategy: 'query',
        order: { nextChargeDate: 'ASC', id: 'ASC' },
      });
    // Use the same Bogotá date for every subscription in this response.
    const today = todayInBogota(new Date(Date.now()));
    return subscriptions.map((subscription) => {
      const { nextChargeDate, frequency, charges, pauses } = subscription;
      const confirmed = new Set(
        charges.map(({ scheduledDate }) => scheduledDate),
      );
      const pendingChargeDates: string[] = [];
      let cycle = firstChargeCycleOnOrAfter(nextChargeDate, frequency, today);

      // The stored base anchors every cycle. Pending dates include overdue cycles,
      // except those already confirmed or skipped during a pause.
      for (let index = 0; index <= cycle; index++) {
        const date = chargeDateAt(nextChargeDate, frequency, index);
        if (date > today) break;
        if (!confirmed.has(date) && !this.isPausedOn(pauses, date)) {
          pendingChargeDates.push(date);
        }
      }

      // Projection starts today and skips receipts. It stays visible during a pause.
      let projectedNextChargeDate = chargeDateAt(
        nextChargeDate,
        frequency,
        cycle,
      );
      while (confirmed.has(projectedNextChargeDate)) {
        projectedNextChargeDate = chargeDateAt(
          nextChargeDate,
          frequency,
          ++cycle,
        );
      }

      return {
        ...this.toResponse(
          subscription,
          subscription.account.name,
          subscription.category.name,
        ),
        projectedNextChargeDate,
        pendingChargeDates,
      };
    });
  }

  async confirmCharge(
    userId: string,
    id: string,
    scheduledDate: string,
    accountId?: string,
  ) {
    return this.dataSource.transaction(async (manager) => {
      // Lock before checking receipts so concurrent requests cannot both debit.
      // See the concurrent requests test in subscription-charges.postgres.spec.ts.
      const subscription = await manager.findOne(Subscription, {
        where: { id, userId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!subscription) {
        throw new NotFoundException('Subscription not found');
      }

      const charges = manager.getRepository(SubscriptionCharge);
      const scope = { subscriptionId: id, scheduledDate };
      // The receipt records the original expense and account, even after a retry
      // with another account, a balance change, or deactivation.
      const prior = await charges.findOne({
        where: scope,
        relations: { transaction: true },
      });
      if (prior) return this.chargeResponse(prior, prior.transaction.accountId);

      // The scheduled day identifies the cycle. The expense uses the confirmation time.
      const confirmedAt = new Date(Date.now());
      if (
        scheduledDate > todayInBogota(confirmedAt) ||
        projectNextChargeDate(
          subscription.nextChargeDate,
          subscription.frequency,
          scheduledDate,
        ) !== scheduledDate
      ) {
        throw new BadRequestException(
          'Date is not a pending subscription cycle',
        );
      }
      if (!subscription.isActive) {
        throw new ConflictException('Subscription is inactive');
      }
      const pauses = await manager.getRepository(SubscriptionPause).findBy({
        subscriptionId: id,
      });
      if (this.isPausedOn(pauses, scheduledDate)) {
        throw new BadRequestException(
          'Date is not a pending subscription cycle',
        );
      }

      // Use the usual account only when the request omits an override.
      // An override applies to this expense, preserving the default for future cycles.
      // On insufficient funds, leave both balances unchanged and the cycle pending.
      // The shared transaction prevents an expense or receipt from being saved alone.
      const expense = await this.transactionsService.createWithManager(
        manager,
        userId,
        {
          type: TransactionType.EXPENSE,
          accountId: accountId ?? subscription.accountId,
          categoryId: subscription.categoryId,
          amount: subscription.amount,
          currency: subscription.currency,
          transactionDate: confirmedAt.toISOString(),
        },
      );
      return this.chargeResponse(
        await charges.save({
          ...scope,
          confirmedAt,
          transactionId: expense.id,
        }),
        expense.accountId,
      );
    });
  }

  async update(userId: string, id: string, dto: UpdateSubscriptionDto) {
    // Build the update from supplied fields so omitted values are preserved.
    const changes: Partial<
      Pick<Subscription, 'name' | 'amount' | 'nextChargeDate'>
    > = {};
    if (dto.name !== undefined) changes.name = dto.name;
    if (dto.amount !== undefined) changes.amount = new Decimal(dto.amount);
    if (dto.nextChargeDate !== undefined)
      changes.nextChargeDate = dto.nextChargeDate;

    if (Object.keys(changes).length === 0) {
      throw new BadRequestException(
        'At least one subscription field is required',
      );
    }

    try {
      return await this.dataSource.transaction(async (manager) => {
        const repository = manager.getRepository(Subscription);
        const scope = { id, userId };
        const result = await repository.update(scope, changes);
        if (result.affected === 0) {
          throw new NotFoundException('Subscription not found');
        }

        return this.findOwnedResponse(repository, scope);
      });
    } catch (error) {
      this.rethrowWriteError(error);
    }
  }

  deactivate(userId: string, id: string) {
    return this.setActive(userId, id, false);
  }

  activate(userId: string, id: string) {
    return this.setActive(userId, id, true);
  }

  private async setActive(userId: string, id: string, isActive: boolean) {
    const scope = { id, userId };
    return this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(Subscription);
      // Write pause history only when the subscription actually changes state.
      const result = await repository.update(
        { ...scope, isActive: !isActive },
        { isActive },
      );
      if (result.affected === 1) {
        const pauses = manager.getRepository(SubscriptionPause);
        const date = todayInBogota(new Date(Date.now()));
        if (isActive) {
          await pauses.update(
            { subscriptionId: id, resumedOn: IsNull() },
            { resumedOn: date },
          );
        } else {
          await pauses.insert({ subscriptionId: id, pausedFrom: date });
        }
      }
      return this.findOwnedResponse(repository, scope);
    });
  }

  private isPausedOn(pauses: SubscriptionPause[], date: string): boolean {
    // Pause history keeps skipped cycles from becoming pending after reactivation.
    // The reactivation day itself is eligible again.
    return pauses.some(
      ({ pausedFrom, resumedOn }) =>
        date >= pausedFrom && (resumedOn === null || date < resumedOn),
    );
  }

  private chargeResponse(
    {
      subscriptionId,
      scheduledDate,
      confirmedAt,
      transactionId,
    }: SubscriptionCharge,
    accountId: string,
  ) {
    return {
      subscriptionId,
      scheduledDate,
      confirmedAt,
      transactionId,
      accountId,
    };
  }

  private async findOwnedResponse(
    repository: Repository<Subscription>,
    scope: Pick<Subscription, 'id' | 'userId'>,
  ) {
    const subscription = await repository.findOne({
      where: scope,
      relations: { account: true, category: true },
    });
    if (!subscription) {
      throw new NotFoundException('Subscription not found');
    }
    return this.toResponse(
      subscription,
      subscription.account.name,
      subscription.category.name,
    );
  }

  // Map only the normalized-name index violation to a conflict.
  private rethrowWriteError(error: unknown): never {
    if (error instanceof QueryFailedError) {
      const driverError = error.driverError as {
        code?: string;
        constraint?: string;
      };
      if (
        driverError.code === '23505' &&
        driverError.constraint === SUBSCRIPTION_NAME_UNIQUE
      ) {
        throw new ConflictException('Subscription already exists');
      }
    }
    throw error;
  }

  private toResponse(
    subscription: Subscription,
    accountName: string,
    categoryName: string,
  ) {
    return {
      id: subscription.id,
      userId: subscription.userId,
      name: subscription.name,
      amount: subscription.amount.toString(),
      currency: subscription.currency,
      frequency: subscription.frequency,
      nextChargeDate: subscription.nextChargeDate,
      accountId: subscription.accountId,
      accountName,
      categoryId: subscription.categoryId,
      categoryName,
      isActive: subscription.isActive,
      createdAt: subscription.createdAt,
      updatedAt: subscription.updatedAt,
    };
  }
}
