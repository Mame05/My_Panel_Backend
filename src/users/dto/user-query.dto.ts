// ===== src/users/dto/user-query.dto.ts =====
import { IsOptional, IsString, IsEnum, IsInt, Min, Max } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class UserQueryDto {
  @ApiPropertyOptional({
    description: 'Numéro de page',
    example: 1,
    minimum: 1
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({
    description: 'Nombre d\'éléments par page',
    example: 20,
    minimum: 1,
    maximum: 100
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;

  @ApiPropertyOptional({
    description: 'Terme de recherche (nom, email, téléphone)',
    example: 'jean'
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    description: 'Filtrer par statut',
    enum: ['active', 'inactive', 'banned', 'suspended'],
    example: 'active'
  })
  @IsOptional()
  @IsEnum(['active', 'inactive', 'banned', 'suspended'])
  status?: string;

  @ApiPropertyOptional({
    description: 'Filtrer par rôle',
    example: 'panelist'
  })
  @IsOptional()
  @IsString()
  role?: string;

  @ApiPropertyOptional({
    description: 'Filtrer par région/pays',
    example: 'Sénégal'
  })
  @IsOptional()
  @IsString()
  region?: string;

  @ApiPropertyOptional({
    description: 'Champ de tri',
    enum: ['created_at', 'firstname', 'lastname', 'email', 'level', 'available_points', 'last_login_at'],
    example: 'created_at'
  })
  @IsOptional()
  @IsEnum(['created_at', 'firstname', 'lastname', 'email', 'level', 'available_points', 'last_login_at'])
  sort?: string = 'created_at';

  @ApiPropertyOptional({
    description: 'Ordre de tri',
    enum: ['asc', 'desc'],
    example: 'desc'
  })
  @IsOptional()
  @IsEnum(['asc', 'desc'])
  order?: 'asc' | 'desc' = 'desc';
}
