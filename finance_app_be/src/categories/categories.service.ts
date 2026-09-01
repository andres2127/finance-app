import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Not, Raw, Repository } from 'typeorm';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';
import { Category } from './entities/category.entity';
import { CategoryType } from './enum/category-type.enum';

@Injectable()
export class CategoriesService {
  constructor(
    @InjectRepository(Category)
    private readonly categoryRepository: Repository<Category>,
  ) {}

  async create(
    userId: string,
    createCategoryDto: CreateCategoryDto,
  ): Promise<Category> {
    const normalizedName = this.normalizeName(createCategoryDto.name);
    const normalizedType = createCategoryDto.type;

    await this.ensureNameIsAvailable(userId, normalizedType, normalizedName);

    const category = this.categoryRepository.create({
      name: normalizedName,
      type: normalizedType,
      color: createCategoryDto.color ?? null,
      icon: createCategoryDto.icon ?? null,
      userId,
      isSystem: false,
      isArchived: false,
    });

    return this.categoryRepository.save(category);
  }

  async findAll(userId: string): Promise<Category[]> {
    return this.categoryRepository.find({
      where: [
        {
          isSystem: true,
          isArchived: false,
        },
        {
          userId,
          isSystem: false,
          isArchived: false,
        },
      ],
      order: {
        type: 'ASC',
        name: 'ASC',
      },
    });
  }

  async findOne(userId: string, id: string): Promise<Category> {
    const category = await this.categoryRepository.findOne({
      where: [
        {
          id,
          isSystem: true,
          isArchived: false,
        },
        {
          id,
          userId,
          isSystem: false,
          isArchived: false,
        },
      ],
    });

    if (!category) {
      throw new NotFoundException('Category not found');
    }

    return category;
  }

  async update(
    userId: string,
    id: string,
    updateCategoryDto: UpdateCategoryDto,
  ): Promise<Category> {
    const category = await this.findOwnedCategory(userId, id);

    const newName =
      updateCategoryDto.name !== undefined
        ? this.normalizeName(updateCategoryDto.name)
        : category.name;

    const newType = updateCategoryDto.type ?? category.type;

    if (newName !== category.name || newType !== category.type) {
      await this.ensureNameIsAvailable(userId, newType, newName, category.id);
    }

    category.name = newName;
    category.type = newType;

    if (updateCategoryDto.color !== undefined) {
      category.color = updateCategoryDto.color ?? null;
    }

    if (updateCategoryDto.icon !== undefined) {
      category.icon = updateCategoryDto.icon ?? null;
    }

    return this.categoryRepository.save(category);
  }

  async remove(userId: string, id: string): Promise<void> {
    const category = await this.findOwnedCategory(userId, id);

    category.isArchived = true;

    await this.categoryRepository.save(category);
  }

  private async findOwnedCategory(
    userId: string,
    id: string,
  ): Promise<Category> {
    const category = await this.findOne(userId, id);

    if (category.isSystem) {
      throw new ForbiddenException('System categories cannot be modified');
    }

    if (category.userId !== userId) {
      throw new NotFoundException('Category not found');
    }

    return category;
  }

  private async ensureNameIsAvailable(
    userId: string,
    type: CategoryType,
    normalizedName: string,
    excludedCategoryId?: string,
  ): Promise<void> {
    const nameCondition = Raw(
      (alias) => `LOWER(${alias}) = LOWER(:categoryName)`,
      {
        categoryName: normalizedName,
      },
    );

    const excludedIdCondition = excludedCategoryId
      ? { id: Not(excludedCategoryId) }
      : {};

    const existingCategory = await this.categoryRepository.findOne({
      where: [
        {
          ...excludedIdCondition,
          userId,
          isSystem: false,
          isArchived: false,
          type,
          name: nameCondition,
        },
        {
          ...excludedIdCondition,
          isSystem: true,
          isArchived: false,
          type,
          name: nameCondition,
        },
      ],
    });

    if (existingCategory) {
      throw new ConflictException(
        `A category with name '${normalizedName}' and type '${type}' already exists`,
      );
    }
  }

  private normalizeName(name: string): string {
    return name.trim();
  }
}
