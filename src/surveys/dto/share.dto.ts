// ========================================================================================
// src/surveys/dto/share.dto.ts - CORRIGÉ
// ========================================================================================

import { IsString, IsOptional, IsEnum } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { SharePlatform } from '../enums/survey.enums';  // ✅ Import centralisé

export class ShareDto {
  @ApiProperty({
    description: 'Plateforme de partage',
    enum: SharePlatform,
    example: SharePlatform.FACEBOOK
  })
  @IsString()
  @IsEnum(SharePlatform)
  platform: SharePlatform;

  @ApiPropertyOptional({
    description: 'Source UTM personnalisée',
    example: 'mobile_app'
  })
  @IsOptional()
  @IsString()
  utm_source?: string;
}
