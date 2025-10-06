// ========================================================================================
// src/surveys/dto/estimate-audience.dto.ts - NOUVEAU
// ========================================================================================

import { IsObject, IsOptional } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { TargetingCriteriaDto } from './targeting-criteria.dto';

export class EstimateAudienceDto {
  @ApiProperty({
    description: 'Critères de ciblage pour estimer l\'audience',
    type: TargetingCriteriaDto
  })
  @IsObject()
  @Type(() => TargetingCriteriaDto)
  target_criteria: TargetingCriteriaDto;
}
