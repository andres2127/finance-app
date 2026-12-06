import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import Decimal from 'decimal.js';
import { DataSource, QueryFailedError } from 'typeorm';
import { Category } from '../categories/entities/category.entity';
import { CategoryType } from '../categories/enum/category-type.enum';
import { TransactionsService } from '../transactions/transactions.service';
import { CreateBudgetDto } from './dto/create-budget.dto';
import { UpdateBudgetDto } from './dto/update-budget.dto';
import { Budget, BUDGET_SCOPE_UNIQUE } from './entities/budget.entity';

@Injectable()
export class BudgetsService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly transactionsService: TransactionsService,
  ) {}

  async create(userId: string, dto: CreateBudgetDto) {
    try {
      return await this.dataSource.transaction(async (manager) => {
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

        const repository = manager.getRepository(Budget);
        const budget = await repository.save(
          repository.create({
            userId,
            categoryId: category.id,
            month: dto.month,
            currency: dto.currency,
            limitAmount: new Decimal(dto.limitAmount),
          }),
        );
        return this.toResponse(budget, category.name);
      });
    } catch (error) {
      if (error instanceof QueryFailedError) {
        const driverError: unknown = error.driverError;
        if (
          driverError &&
          typeof driverError === 'object' &&
          'code' in driverError &&
          'constraint' in driverError &&
          driverError.code === '23505' &&
          driverError.constraint === BUDGET_SCOPE_UNIQUE
        ) {
          throw new ConflictException('Budget already exists');
        }
      }
      throw error;
    }
  }

  async findAll(userId: string, month: string) {
    const budgets = await this.dataSource.getRepository(Budget).find({
      where: { userId, month },
      relations: { category: true },
      order: { categoryId: 'ASC', currency: 'ASC' },
    });

    if (budgets.length === 0) {
      return [];
    }

    const from = `${month}-01`;
    const lastDay = new Date(`${from}T00:00:00.000Z`);
    lastDay.setUTCMonth(lastDay.getUTCMonth() + 1, 0);

    // The summary converts these inclusive calendar dates to Bogotá boundaries.
    const totals = await this.transactionsService.summarizeByCategory(userId, {
      groupBy: 'month',
      from,
      to: lastDay.toISOString().slice(0, 10),
    });
    const spentByCategoryAndCurrency = new Map<string, string>();
    for (const { categoryId, currency, totalAmount } of totals) {
      if (categoryId !== null && currency !== null) {
        spentByCategoryAndCurrency.set(
          `${categoryId}:${currency}`,
          totalAmount,
        );
      }
    }

    return budgets.map((budget) => {
      const spent = new Decimal(
        spentByCategoryAndCurrency.get(
          `${budget.categoryId}:${budget.currency}`,
        ) ?? '0',
      );
      const limit = new Decimal(budget.limitAmount);

      return {
        ...this.toResponse(budget, budget.category.name),
        limitAmount: limit.toString(),
        spentAmount: spent.toString(),
        remainingAmount: limit.minus(spent).toString(),
        isOverBudget: spent.gt(limit),
      };
    });
  }

  async updateLimit(userId: string, id: string, dto: UpdateBudgetDto) {
    const repository = this.dataSource.getRepository(Budget);
    const scope = { id, userId };
    const budget = await repository.findOne({
      where: scope,
      relations: { category: true },
    });
    if (!budget) {
      throw new NotFoundException('Budget not found');
    }

    const changes = {
      limitAmount: new Decimal(dto.limitAmount),
      updatedAt: new Date(),
    };
    const result = await repository.update(scope, changes);
    if (result.affected === 0) {
      throw new NotFoundException('Budget not found');
    }

    return {
      ...this.toResponse({ ...budget, ...changes }, budget.category.name),
      limitAmount: changes.limitAmount.toString(),
    };
  }

  private toResponse(budget: Budget, categoryName: string) {
    return {
      id: budget.id,
      userId: budget.userId,
      categoryId: budget.categoryId,
      categoryName,
      month: budget.month,
      currency: budget.currency,
      limitAmount: budget.limitAmount,
      createdAt: budget.createdAt,
      updatedAt: budget.updatedAt,
    };
  }
}
