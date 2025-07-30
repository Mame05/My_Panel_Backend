// ===== src/users/dto/update-user-status.dto.ts =====
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class UpdateUserStatusDto {
  @ApiProperty({
    description: 'Nouveau statut de l\'utilisateur',
    enum: ['active', 'inactive', 'banned', 'suspended'],
    example: 'banned'
  })
  @IsEnum(['active', 'inactive', 'banned', 'suspended'])
  status: 'active' | 'inactive' | 'banned' | 'suspended';

  @ApiPropertyOptional({
    description: 'Raison du changement de statut',
    example: 'Violation des conditions d\'utilisation',
    maxLength: 500
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
