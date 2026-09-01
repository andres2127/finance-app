import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';
import { CategoryType } from '../enum/category-type.enum';

@Check(
  'CHK_categories_system_code',
  '"is_system" = false OR "code" IS NOT NULL',
)
@Index('UQ_categories_code', ['code'], {
  unique: true,
})
@Index('UQ_categories_user_type_name_active', {
  synchronize: false,
})
@Index('UQ_categories_system_type_name_active', {
  synchronize: false,
})
@Entity('categories')
export class Category {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({
    type: 'varchar',
    length: 50,
    nullable: true,
  })
  code!: string | null;

  @Column('varchar', {
    length: 100,
  })
  name!: string;

  @Column({
    type: 'enum',
    enum: CategoryType,
  })
  type!: CategoryType;

  @Column({
    type: 'varchar',
    length: 7,
    nullable: true,
  })
  color!: string | null;

  @Column({
    type: 'varchar',
    length: 50,
    nullable: true,
  })
  icon!: string | null;

  @Column('boolean', {
    name: 'is_system',
    default: false,
  })
  isSystem!: boolean;

  @Column('boolean', {
    name: 'is_archived',
    default: false,
  })
  isArchived!: boolean;

  @Column('uuid', {
    name: 'user_id',
    nullable: true,
  })
  userId!: string | null;

  @ManyToOne(() => User, {
    nullable: true,
  })
  @JoinColumn({
    name: 'user_id',
  })
  user!: User | null;

  @CreateDateColumn({
    name: 'created_at',
    type: 'timestamptz',
  })
  createdAt!: Date;

  @UpdateDateColumn({
    name: 'updated_at',
    type: 'timestamptz',
  })
  updatedAt!: Date;
}
