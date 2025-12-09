// ================================================================
// BULK ACTION DTO
// src/news/dto/bulk-action.dto.ts
// ================================================================

import { IsArray, IsInt, ArrayMinSize, ArrayMaxSize } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class BulkActionDto {
  @ApiProperty({
    description: 'Liste des IDs d\'articles',
    example: [1, 2, 3],
    type: [Number],
    minItems: 1,
    maxItems: 100
  })
  @IsArray()
  @IsInt({ each: true })
  @ArrayMinSize(1, { message: 'Au moins un ID requis' })
  @ArrayMaxSize(100, { message: 'Maximum 100 articles à la fois' })
  ids: number[];
}
