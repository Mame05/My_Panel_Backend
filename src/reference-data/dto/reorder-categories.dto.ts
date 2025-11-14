// src/reference-data/dto/reorder-categories.dto.ts
import { IsArray, ArrayMinSize, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';

class CategoryOrderItem {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: 0 })
  sort_order: number;
}

export class ReorderCategoriesDto {
  @ApiProperty({ type: [CategoryOrderItem] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CategoryOrderItem)
  categories: CategoryOrderItem[];
}
