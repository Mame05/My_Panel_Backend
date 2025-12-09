// src/activity/dto/create-activity.dto.ts

import {
  IsString,
  IsEnum,
  IsOptional,
  IsBoolean,
  IsInt,
  IsArray,
  IsObject,
  IsDateString,
  MinLength,
  MaxLength,
  Min,
  Max,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

// ================================================================
// ENUMS
// ================================================================

export enum ActivityType {
  QUIZ = 'quiz',
  VOTE = 'vote',
  DEBATE = 'debate',
}

export enum ActivityStatus {
  DRAFT = 'draft',
  ACTIVE = 'active',
  PAUSED = 'paused',
  CLOSED = 'closed',
  ARCHIVED = 'archived',
}

// ================================================================
// SUB-DTOs pour les options/questions
// ================================================================

/**
 * Option de vote ou réponse de quiz
 */
export class ActivityOptionDto {
  @ApiProperty({ description: 'Texte de l\'option' })
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  text: string;

  @ApiPropertyOptional({ description: 'URL image optionnelle' })
  @IsOptional()
  @IsString()
  imageUrl?: string;

  @ApiPropertyOptional({ description: 'Est-ce la bonne réponse (quiz)' })
  @IsOptional()
  @IsBoolean()
  isCorrect?: boolean;

  @ApiPropertyOptional({ description: 'Points attribués si correct' })
  @IsOptional()
  @IsInt()
  @Min(0)
  points?: number;
}

/**
 * Question de quiz
 */
export class QuizQuestionDto {
  @ApiProperty({ description: 'Texte de la question' })
  @IsString()
  @MinLength(5)
  @MaxLength(1000)
  question: string;

  @ApiPropertyOptional({ description: 'URL image optionnelle' })
  @IsOptional()
  @IsString()
  imageUrl?: string;

  @ApiProperty({ description: 'Options de réponse', type: [ActivityOptionDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ActivityOptionDto)
  options: ActivityOptionDto[];

  @ApiPropertyOptional({ description: 'Temps limite en secondes' })
  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(300)
  timeLimit?: number;

  @ApiPropertyOptional({ description: 'Points pour cette question' })
  @IsOptional()
  @IsInt()
  @Min(1)
  points?: number;
}

// ================================================================
// MAIN DTO
// ================================================================

export class CreateActivityDto {
  @ApiProperty({ description: 'Titre de l\'activité' })
  @IsString()
  @MinLength(5)
  @MaxLength(255)
  title: string;

  @ApiPropertyOptional({ description: 'Description courte' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiProperty({ description: 'Type d\'activité', enum: ActivityType })
  @IsEnum(ActivityType)
  type: ActivityType;

  @ApiPropertyOptional({ description: 'Statut', enum: ActivityStatus })
  @IsOptional()
  @IsEnum(ActivityStatus)
  status?: ActivityStatus = ActivityStatus.DRAFT;

  @ApiPropertyOptional({ description: 'URL image de couverture' })
  @IsOptional()
  @IsString()
  coverImageUrl?: string;

  @ApiPropertyOptional({ description: 'Public ID Cloudinary' })
  @IsOptional()
  @IsString()
  coverImagePublicId?: string;

  // ================================================================
  // CONTENU SPÉCIFIQUE PAR TYPE
  // ================================================================

  /**
   * Pour QUIZ : Liste des questions
   */
  @ApiPropertyOptional({ description: 'Questions du quiz', type: [QuizQuestionDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => QuizQuestionDto)
  questions?: QuizQuestionDto[];

  /**
   * Pour VOTE : Options de vote
   */
  @ApiPropertyOptional({ description: 'Options de vote', type: [ActivityOptionDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ActivityOptionDto)
  voteOptions?: ActivityOptionDto[];

  /**
   * Pour DEBATE : Question/sujet du débat
   */
  @ApiPropertyOptional({ description: 'Sujet du débat' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  debateTopic?: string;

  /**
   * Pour DEBATE : Positions possibles (Pour/Contre/Neutre)
   */
  @ApiPropertyOptional({ description: 'Positions du débat', type: [ActivityOptionDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ActivityOptionDto)
  debatePositions?: ActivityOptionDto[];

  // ================================================================
  // CONFIGURATION
  // ================================================================

  @ApiPropertyOptional({ description: 'Points attribués' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000)
  points?: number = 10;

  @ApiPropertyOptional({ description: 'XP attribués' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1000)
  xp?: number = 2;

  @ApiPropertyOptional({ description: 'Durée estimée en minutes' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(120)
  estimatedDuration?: number;

  @ApiPropertyOptional({ description: 'Nombre max de participants (0 = illimité)' })
  @IsOptional()
  @IsInt()
  @Min(0)
  maxParticipants?: number = 0;

  @ApiPropertyOptional({ description: 'Date de fin/expiration' })
  @IsOptional()
  @IsDateString()
  endDate?: string;

  @ApiPropertyOptional({ description: 'Tags', type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];
}
