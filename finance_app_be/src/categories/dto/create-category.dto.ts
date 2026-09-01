import { Transform, TransformFnParams } from 'class-transformer';
import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { CategoryType } from '../enum/category-type.enum';

const trimString = ({ value }: TransformFnParams): unknown => {
  const input = value as unknown;

  return typeof input === 'string' ? input.trim() : input;
};

const normalizeCategoryType = ({ value }: TransformFnParams): unknown => {
  const input = value as unknown;

  return typeof input === 'string' ? input.trim().toLowerCase() : input;
};

export class CreateCategoryDto {
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;

  @Transform(normalizeCategoryType)
  @IsEnum(CategoryType, {
    message: 'type must be income or expense',
  })
  type!: CategoryType;

  @Transform(trimString)
  @IsOptional()
  @IsString()
  @Matches(/^#[0-9A-Fa-f]{6}$/, {
    message: 'color must be a valid hex color code (e.g. #22C55E)',
  })
  color?: string;

  @Transform(trimString)
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  icon?: string;
}
