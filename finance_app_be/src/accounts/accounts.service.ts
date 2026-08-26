import { Injectable, NotFoundException } from '@nestjs/common';
import { CreateAccountDto } from './dto/create-account.dto';
import { UpdateAccountDto } from './dto/update-account.dto';
import { InjectRepository } from '@nestjs/typeorm';
import { Account } from './entities/account.entity';
import { Repository } from 'typeorm';
import Decimal from 'decimal.js';

@Injectable()
export class AccountsService {
  constructor(
    @InjectRepository(Account)
    private readonly accountsRepository: Repository<Account>,
  ) {}

  async create(
    createAccountDto: CreateAccountDto,
    userId: string,
  ): Promise<Account> {
    const initialBalance =
      createAccountDto.initialBalance !== undefined
        ? new Decimal(createAccountDto.initialBalance)
        : new Decimal(0);

    const account = this.accountsRepository.create({
      ...createAccountDto,
      initialBalance,
      currentBalance: initialBalance,
      userId,
    });

    return await this.accountsRepository.save(account);
  }

  async findAll(userId: string): Promise<Account[]> {
    return await this.accountsRepository.find({
      where: { userId, isArchived: false },
    });
  }

  async findOne(id: string, userId: string): Promise<Account> {
    const account = await this.accountsRepository.findOne({
      where: { id, userId, isArchived: false },
    });

    if (!account) {
      throw new NotFoundException(`Account with ID ${id} not found`);
    }
    return account;
  }

  async update(
    id: string,
    updateAccountDto: UpdateAccountDto,
    userId: string,
  ): Promise<Account> {
    const account = await this.findOne(id, userId);

    const { initialBalance, ...accountUpdates } = updateAccountDto;

    if (initialBalance !== undefined && initialBalance !== null) {
      const newInitialBalance = new Decimal(initialBalance);
      const balanceDifference = newInitialBalance.minus(account.initialBalance);
      account.currentBalance = account.currentBalance.plus(balanceDifference);
      account.initialBalance = newInitialBalance;
    }
    this.accountsRepository.merge(account, accountUpdates);

    return this.accountsRepository.save(account);
  }

  async remove(id: string, userId: string): Promise<Account> {
    const account = await this.findOne(id, userId);

    account.isArchived = true;

    return this.accountsRepository.save(account);
  }
}
