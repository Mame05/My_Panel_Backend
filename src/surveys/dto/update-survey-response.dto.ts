// src/surveys/dto/update-survey-response.dto.ts
// DTO pour mise à jour des réponses

import { PartialType } from '@nestjs/swagger';
import { IsOptional, IsEnum } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { CreateSurveyResponseDto } from './create-survey-response.dto';
import { ResponseStatus } from '../enums/survey.enums';

export class UpdateSurveyResponseDto extends PartialType(CreateSurveyResponseDto) {
  @ApiPropertyOptional({
    description: 'Statut mis à jour de la réponse',
    enum: ResponseStatus,
    example: ResponseStatus.COMPLETED
  })
  @IsOptional()
  @IsEnum(ResponseStatus)
  status?: ResponseStatus;
}
