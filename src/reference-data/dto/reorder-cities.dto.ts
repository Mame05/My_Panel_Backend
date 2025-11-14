// src/reference-data/dto/reorder-cities.dto.ts
import { IsArray, ArrayMinSize, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';

class CityOrderItem {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: 0 })
  sort_order: number;
}

export class ReorderCitiesDto {
  @ApiProperty({ type: [CityOrderItem] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CityOrderItem)
  cities: CityOrderItem[];
}
