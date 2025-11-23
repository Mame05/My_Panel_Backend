// src/users/dto/create-user.dto.ts (backend)

import { IsString, IsEmail, IsOptional, IsInt, Min, Length, IsEnum, MinLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateUserDto {
  @ApiProperty({ description: 'Prénom', example: 'Jean' })
  @IsString()
  @Length(2, 50)
  firstname: string;

  @ApiProperty({ description: 'Nom', example: 'Dupont' })
  @IsString()
  @Length(2, 50)
  lastname: string;

  @ApiProperty({ description: 'Email', example: 'jean@example.com' })
  @IsEmail({}, { message: 'L\'adresse email doit être valide' })
  email: string;

  @ApiProperty({ description: 'Mot de passe', example: 'Password123!' })
  @IsString()
  @MinLength(8, { message: 'Le mot de passe doit contenir au moins 8 caractères' })
  password: string;

  @ApiPropertyOptional({ description: 'Téléphone', example: '+221771234567' })
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiPropertyOptional({ description: 'Genre', enum: ['M', 'F', 'other'] })
  @IsOptional()
  @IsEnum(['M', 'F', 'other'])
  gender?: string;

  @ApiPropertyOptional({ description: 'Date de naissance', example: '1990-05-15' })
  @IsOptional()
  @IsString()
  birthDate?: string;

  @ApiPropertyOptional({ description: 'ID du pays' })
  @IsOptional()
  @IsInt()
  @Min(1)
  countryId?: number;

  @ApiPropertyOptional({ description: 'ID de la région' })
  @IsOptional()
  @IsInt()
  @Min(1)
  regionId?: number;

  @ApiPropertyOptional({ description: 'ID de la ville' })
  @IsOptional()
  @IsInt()
  @Min(1)
  cityId?: number;

  @ApiProperty({ description: 'ID du rôle' })
  @IsInt()
  @Min(1)
  roleId: number;

  @ApiPropertyOptional({ description: 'Statut', enum: ['active', 'inactive'], default: 'active' })
  @IsOptional()
  @IsEnum(['active', 'inactive'])
  status?: string;
}
