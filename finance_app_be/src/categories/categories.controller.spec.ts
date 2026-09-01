import { CategoriesController } from './categories.controller';
import { CategoriesService } from './categories.service';
import { CategoryType } from './enum/category-type.enum';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const CATEGORY_ID =
  '22222222-2222-4222-8222-222222222222';

describe('CategoriesController', () => {
  let controller: CategoriesController;

  let service: {
    create: jest.Mock;
    findAll: jest.Mock;
    findOne: jest.Mock;
    update: jest.Mock;
    remove: jest.Mock;
  };

  beforeEach(() => {
    service = {
      create: jest.fn(),
      findAll: jest.fn(),
      findOne: jest.fn(),
      update: jest.fn(),
      remove: jest.fn(),
    };

    controller = new CategoriesController(
      service as unknown as CategoriesService,
    );
  });

  it('creates a category with the authenticated user', async () => {
    const dto = {
      name: 'Pets',
      type: CategoryType.EXPENSE,
    };

    service.create.mockResolvedValue({});

    await controller.create(USER_ID, dto);

    expect(service.create).toHaveBeenCalledWith(
      USER_ID,
      dto,
    );
  });

  it('lists categories for the authenticated user', async () => {
    service.findAll.mockResolvedValue([]);

    await controller.findAll(USER_ID);

    expect(service.findAll).toHaveBeenCalledWith(USER_ID);
  });

  it('gets a category using the correct argument order', async () => {
    service.findOne.mockResolvedValue({});

    await controller.findOne(USER_ID, CATEGORY_ID);

    expect(service.findOne).toHaveBeenCalledWith(
      USER_ID,
      CATEGORY_ID,
    );
  });

  it('updates a category using the correct argument order', async () => {
    const dto = {
      name: 'Updated Pets',
    };

    service.update.mockResolvedValue({});

    await controller.update(
      USER_ID,
      CATEGORY_ID,
      dto,
    );

    expect(service.update).toHaveBeenCalledWith(
      USER_ID,
      CATEGORY_ID,
      dto,
    );
  });

  it('archives a category using the correct argument order', async () => {
    service.remove.mockResolvedValue(undefined);

    await controller.remove(USER_ID, CATEGORY_ID);

    expect(service.remove).toHaveBeenCalledWith(
      USER_ID,
      CATEGORY_ID,
    );
  });
});