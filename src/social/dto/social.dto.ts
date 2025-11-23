// ===== src/social/dto/social.dto.ts =====
import { ApiProperty } from '@nestjs/swagger';
import {
  IsNotEmpty, IsString, IsNumber, IsOptional, IsEnum,
  MinLength, MaxLength, IsInt, Min, Max
} from 'class-validator';
import { Transform } from 'class-transformer';
import { TargetType, SortOrder } from '../enums/social.enums';

export class CreateCommentDto {
  @ApiProperty({
    description: 'Contenu du commentaire',
    example: 'Très intéressant cette analyse sur les habitudes alimentaires !'
  })
  @IsNotEmpty()
  @IsString()
  @MinLength(3, { message: 'Le commentaire doit contenir au moins 3 caractères' })
  @MaxLength(1000, { message: 'Le commentaire ne peut pas dépasser 1000 caractères' })
  @Transform(({ value }) => value?.trim())
  content: string;

  @ApiProperty({
    description: 'Type de cible du commentaire',
    enum: TargetType,
    example: TargetType.SURVEY_ANALYSIS
  })
  @IsEnum(TargetType)
  targetType: TargetType;

  @ApiProperty({
    description: 'ID de la cible',
    example: 1234
  })
  @IsInt()
  @Min(1)
  targetId: number;

  @ApiProperty({
    description: 'ID du commentaire parent (pour réponses)',
    required: false,
    example: 567
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  parentId?: number;
}

export class UpdateCommentDto {
  @ApiProperty({
    description: 'Nouveau contenu du commentaire',
    minLength: 3,
    maxLength: 1000
  })
  @IsNotEmpty()
  @IsString()
  @MinLength(3)
  @MaxLength(1000)
  @Transform(({ value }) => value?.trim())
  content: string;
}

export class CreateLikeDto {
  @ApiProperty({
    description: 'Type de cible du like',
    enum: TargetType,
    example: TargetType.SURVEY_ANALYSIS
  })
  @IsEnum(TargetType)
  targetType: TargetType;

  @ApiProperty({
    description: 'ID de la cible',
    example: 1234
  })
  @IsInt()
  @Min(1)
  targetId: number;
}

export class GetCommentsQueryDto {
  @ApiProperty({
    description: 'Ordre de tri',
    enum: SortOrder,
    required: false,
    default: SortOrder.NEWEST
  })
  @IsOptional()
  @IsEnum(SortOrder)
  sort?: SortOrder = SortOrder.NEWEST;

  @ApiProperty({
    description: 'Nombre de commentaires par page',
    required: false,
    default: 20,
    minimum: 1,
    maximum: 100
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  @Transform(({ value }) => parseInt(value))
  limit?: number = 20;

  @ApiProperty({
    description: 'Décalage pour pagination',
    required: false,
    default: 0,
    minimum: 0
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Transform(({ value }) => parseInt(value))
  offset?: number = 0;

  @ApiProperty({
    description: 'Inclure les réponses',
    required: false,
    default: true
  })
  @IsOptional()
  @Transform(({ value }) => value === 'true')
  includeReplies?: boolean = true;
}

// ===== src/social/dto/social-responses.dto.ts =====
export class AuthorDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  name: string;

  @ApiProperty()
  level: number;

  @ApiProperty({ required: false })
  avatar?: string;
}

export class CommentResponseDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  content: string;

  @ApiProperty()
  targetType: string;

  @ApiProperty()
  targetId: number;

  @ApiProperty()
  author: AuthorDto;

  @ApiProperty()
  likeCount: number;

  @ApiProperty()
  replyCount: number;

  @ApiProperty()
  isLikedByUser: boolean;

  @ApiProperty()
  canEdit: boolean;

  @ApiProperty()
  canDelete: boolean;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;

  @ApiProperty({ required: false, type: [CommentResponseDto] })
  replies?: CommentResponseDto[];
}

export class CommentsResponseDto {
  @ApiProperty({ type: [CommentResponseDto] })
  comments: CommentResponseDto[];

  @ApiProperty()
  total: number;

  @ApiProperty()
  hasMore: boolean;

  @ApiProperty()
  pagination: {
    limit: number;
    offset: number;
    totalPages: number;
    currentPage: number;
  };
}

export class LikeResponseDto {
  @ApiProperty()
  liked: boolean;

  @ApiProperty()
  likeCount: number;

  @ApiProperty({ required: false })
  message?: string;
}

export class SocialStatsDto {
  @ApiProperty()
  totalComments: number;

  @ApiProperty()
  totalLikes: number;

  @ApiProperty()
  userComments: number;

  @ApiProperty()
  uniqueContributors: number;

  @ApiProperty()
  userLikes: number;

  @ApiProperty()
  avgCommentsPerDay: number;

  @ApiProperty()
  topContributors: Array<{
    user: AuthorDto;
    commentCount: number;
    likeCount: number;
    totalEngagement: number;
  }>;

  @ApiProperty()
  popularContent: Array<{
    id: number;
    type: string;
    title: string;
    commentCount: number;
    likeCount: number;
    engagementScore: number;
  }>;
}
