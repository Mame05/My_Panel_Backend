// src/activity/dto/participate-activity.dto.ts

import {
  IsString,
  IsOptional,
  IsInt,
  IsArray,
  IsObject,
  ValidateNested,
  Min,
  Max,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/**
 * Réponse à une question de quiz
 */
export class QuizAnswerDto {
  @ApiProperty({ description: 'Index de la question' })
  @IsInt()
  @Min(0)
  questionIndex: number;

  @ApiProperty({ description: 'Index de l\'option choisie' })
  @IsInt()
  @Min(0)
  selectedOptionIndex: number;

  @ApiPropertyOptional({ description: 'Temps de réponse en ms' })
  @IsOptional()
  @IsInt()
  @Min(0)
  responseTimeMs?: number;
}

/**
 * Participation à un vote
 */
export class VoteSubmissionDto {
  @ApiProperty({ description: 'Index de l\'option votée' })
  @IsInt()
  @Min(0)
  selectedOptionIndex: number;
}

/**
 * Participation à un débat
 */
export class DebateSubmissionDto {
  @ApiProperty({ description: 'Index de la position choisie' })
  @IsInt()
  @Min(0)
  positionIndex: number;

  @ApiPropertyOptional({ description: 'Argument/commentaire' })
  @IsOptional()
  @IsString()
  argument?: string;
}

/**
 * DTO principal de participation
 */
export class ParticipateActivityDto {
  // ================================================================
  // QUIZ
  // ================================================================

  @ApiPropertyOptional({ description: 'Réponses au quiz', type: [QuizAnswerDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => QuizAnswerDto)
  quizAnswers?: QuizAnswerDto[];

  // ================================================================
  // VOTE
  // ================================================================

  @ApiPropertyOptional({ description: 'Soumission de vote', type: VoteSubmissionDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => VoteSubmissionDto)
  voteSubmission?: VoteSubmissionDto;

  // ================================================================
  // DEBATE
  // ================================================================

  @ApiPropertyOptional({ description: 'Soumission de débat', type: DebateSubmissionDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => DebateSubmissionDto)
  debateSubmission?: DebateSubmissionDto;

  // ================================================================
  // METADATA
  // ================================================================

  @ApiPropertyOptional({ description: 'Temps total passé en secondes' })
  @IsOptional()
  @IsInt()
  @Min(0)
  totalTimeSeconds?: number;

  @ApiPropertyOptional({ description: 'Métadonnées supplémentaires' })
  @IsOptional()
  @IsObject()
  metadata?: Record<string, any>;
}
