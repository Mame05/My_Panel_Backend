// src/reference-data/dto/reorder-education-levels.dto.ts
import { IsArray, ArrayMinSize, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';

class EducationLevelOrderItem {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: 5 })
  level: number;

  @ApiProperty({ example: 0 })
  sort_order: number;
}

export class ReorderEducationLevelsDto {
  @ApiProperty({ type: [EducationLevelOrderItem] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => EducationLevelOrderItem)
  levels: EducationLevelOrderItem[];
}
