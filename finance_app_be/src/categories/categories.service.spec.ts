import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { CategoriesService } from './categories.service';
import { Category } from './entities/category.entity';
import { CategoryType } from './enum/category-type.enum';

interface RepositoryMock {
  find: jest.Mock;
  findOne: jest.Mock;
  create: jest.Mock;
  save: jest.Mock;
}

const USER_ID = '11111111-1111-4111-8111-111111111111';
const CATEGORY_ID =
  '22222222-2222-4222-8222-222222222222';

function createCategory(
  values: Partial<Category> = {},
): Category {
  return {
    id: CATEGORY_ID,
    code: null,
    name: 'Pets',
    type: CategoryType.EXPENSE,
    color: '#84A98C',
    icon: 'paw-print',
    isSystem: false,
    isArchived: false,
    userId: USER_ID,
    user: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...values,
  };
}

describe('CategoriesService', () => {
  let service: CategoriesService;
  let repository: RepositoryMock;

  beforeEach(async () => {
    repository = {
      find: jest.fn(),
      findOne: jest.fn(),
      create: jest.fn(),
      save: jest.fn(),
    };

    const module = await Test.createTestingModule({
      providers: [
        CategoriesService,
        {
          provide: getRepositoryToken(Category),
          useValue: repository,
        },
      ],
    }).compile();

    service = module.get(CategoriesService);
  });

  it('creates a personal category', async () => {
    const category = createCategory();

    repository.findOne.mockResolvedValue(null);
    repository.create.mockReturnValue(category);
    repository.save.mockResolvedValue(category);

    const result = await service.create(USER_ID, {
      name: ' Pets ',
      type: CategoryType.EXPENSE,
      color: '#84A98C',
      icon: 'paw-print',
    });

    expect(repository.create).toHaveBeenCalledWith({
      name: 'Pets',
      type: CategoryType.EXPENSE,
      color: '#84A98C',
      icon: 'paw-print',
      userId: USER_ID,
      isSystem: false,
      isArchived: false,
    });

    expect(result).toEqual(category);
  });

  it('rejects a duplicated category', async () => {
    repository.findOne.mockResolvedValue(
      createCategory(),
    );

    await expect(
      service.create(USER_ID, {
        name: 'pets',
        type: CategoryType.EXPENSE,
      }),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(repository.create).not.toHaveBeenCalled();
  });

  it('lists accessible categories', async () => {
    const categories = [
      createCategory(),
      createCategory({
        id: '33333333-3333-4333-8333-333333333333',
        code: 'food',
        name: 'Food',
        isSystem: true,
        userId: null,
      }),
    ];

    repository.find.mockResolvedValue(categories);

    const result = await service.findAll(USER_ID);

    expect(result).toEqual(categories);
    expect(repository.find).toHaveBeenCalled();
  });

  it('throws NotFoundException for an inaccessible category', async () => {
    repository.findOne.mockResolvedValue(null);

    await expect(
      service.findOne(USER_ID, CATEGORY_ID),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('does not update a system category', async () => {
    repository.findOne.mockResolvedValue(
      createCategory({
        code: 'food',
        name: 'Food',
        isSystem: true,
        userId: null,
      }),
    );

    await expect(
      service.update(USER_ID, CATEGORY_ID, {
        name: 'Modified Food',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(repository.save).not.toHaveBeenCalled();
  });

  it('updates a personal category', async () => {
    const category = createCategory();

    repository.findOne
      .mockResolvedValueOnce(category)
      .mockResolvedValueOnce(null);

    repository.save.mockImplementation(
      async (value: Category) => value,
    );

    const result = await service.update(
      USER_ID,
      CATEGORY_ID,
      {
        name: 'Pet Income',
        type: CategoryType.INCOME,
      },
    );

    expect(result.name).toBe('Pet Income');
    expect(result.type).toBe(CategoryType.INCOME);
    expect(repository.save).toHaveBeenCalledWith(category);
  });

  it('archives a personal category', async () => {
    const category = createCategory();

    repository.findOne.mockResolvedValue(category);
    repository.save.mockResolvedValue(category);

    await service.remove(USER_ID, CATEGORY_ID);

    expect(category.isArchived).toBe(true);
    expect(repository.save).toHaveBeenCalledWith(category);
  });
});