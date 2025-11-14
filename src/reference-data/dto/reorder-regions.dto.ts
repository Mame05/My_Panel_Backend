// src/reference-data/dto/reorder-regions.dto.ts
import { IsArray, ArrayMinSize, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';

class RegionOrderItem {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: 0 })
  sort_order: number;
}

export class ReorderRegionsDto {
  @ApiProperty({ type: [RegionOrderItem] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => RegionOrderItem)
  regions: RegionOrderItem[];
}
