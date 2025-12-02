// ===== src/sms/dto/sms.dto.ts =====
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsBoolean,
  IsOptional,
  IsObject,
  IsIn,
  IsNotEmpty
} from 'class-validator';

// ============================================================================
// UPDATE SMS SETTINGS DTO
// ============================================================================

export class UpdateSmsSettingsDto {
  @ApiPropertyOptional({ enum: ['lafricamobile', 'afriksms'] })
  @IsOptional()
  @IsString()
  @IsIn(['lafricamobile', 'afriksms'])
  activeProvider?: 'lafricamobile' | 'afriksms';

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  fallbackEnabled?: boolean;

  @ApiPropertyOptional({ enum: ['lafricamobile', 'afriksms'] })
  @IsOptional()
  @IsString()
  @IsIn(['lafricamobile', 'afriksms'])
  fallbackProvider?: 'lafricamobile' | 'afriksms';

  // ==========================================================================
  // L'Afrique Mobile
  // ==========================================================================

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  lamActive?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  lamAccountId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  lamPassword?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  lamApiUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  lamDefaultSender?: string;

  @ApiPropertyOptional({ description: 'Mapping des senders par indicatif pays' })
  @IsOptional()
  @IsObject()
  lamSenderMapping?: Record<string, string>;

  // ==========================================================================
  // AfrikSMS
  // ==========================================================================

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  afriksmsActive?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  afriksmsClientId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  afriksmsApiKey?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  afriksmsBaseUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  afriksmsDefaultSender?: string;

  @ApiPropertyOptional({ description: 'Mapping des senders par indicatif pays' })
  @IsOptional()
  @IsObject()
  afriksmsSenderMapping?: Record<string, string>;
}

// ============================================================================
// TEST SMS DTO
// ============================================================================

export class TestSmsDto {
  @ApiProperty({ example: '+221771234567' })
  @IsString()
  @IsNotEmpty()
  phone: string;

  @ApiPropertyOptional({ example: 'Ceci est un SMS de test' })
  @IsOptional()
  @IsString()
  message?: string;

  @ApiPropertyOptional({ enum: ['lafricamobile', 'afriksms', ''] })
  @IsOptional()
  @IsString()
  @IsIn(['lafricamobile', 'afriksms', ''])
  provider?: 'lafricamobile' | 'afriksms' | '';
}

// ============================================================================
// UPDATE SENDERS DTO
// ============================================================================

export class UpdateSendersDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  defaultSender?: string;

  @ApiPropertyOptional({ description: 'Mapping des senders par indicatif pays' })
  @IsOptional()
  @IsObject()
  mapping?: Record<string, string>;
}
