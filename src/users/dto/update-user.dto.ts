import { IsOptional, IsString, IsEmail, IsPhoneNumber, IsDateString, IsEnum, IsInt, Min, Max, Length } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class UpdateUserDto {
  @ApiPropertyOptional({
    description: 'Prénom de l\'utilisateur',
    example: 'Jean'
  })
  @IsOptional()
  @IsString()
  @Length(2, 50)
  firstname?: string;

  @ApiPropertyOptional({
    description: 'Nom de famille de l\'utilisateur',
    example: 'Dupont'
  })
  @IsOptional()
  @IsString()
  @Length(2, 50)
  lastname?: string;

  @ApiPropertyOptional({
    description: 'Adresse email',
    example: 'jean.dupont@example.com'
  })
  @IsOptional()
  @IsEmail({}, { message: 'L\'adresse email doit être valide' }) // ✅ VALIDATION EMAIL STRICTE
  email?: string;

  @ApiPropertyOptional({
    description: 'Numéro de téléphone',
    example: '+221771234567'
  })
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiPropertyOptional({
    description: 'Date de naissance',
    example: '1990-05-15'
  })
  @IsOptional()
  @IsDateString()
  birthDate?: string;

  @ApiPropertyOptional({
    description: 'Genre',
    enum: ['M', 'F', 'other'],
    example: 'M'
  })
  @IsOptional()
  @IsEnum(['M', 'F', 'other'])
  gender?: string;

  @ApiPropertyOptional({
    description: 'ID du pays',
    example: 1
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  countryId?: number;
}
