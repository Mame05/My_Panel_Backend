// src/reference-data/dto/reorder-professions.dto.ts
import { IsArray, ArrayMinSize, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';

class ProfessionOrderItem {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: 0 })
  sort_order: number;
}

export class ReorderProfessionsDto {
  @ApiProperty({ type: [ProfessionOrderItem] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ProfessionOrderItem)
  professions: ProfessionOrderItem[];
}
