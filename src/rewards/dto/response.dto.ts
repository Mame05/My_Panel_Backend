// ===== src/rewards/dto/response.dto.ts =====
export class ApiResponseDto<T> {
  @ApiProperty({ description: 'Succès de l\'opération', example: true })
  @IsBoolean()
  success: boolean;

  @ApiProperty({ description: 'Message de réponse', example: 'Opération réussie' })
  @IsString()
  message: string;

  @ApiProperty({ description: 'Données de réponse' })
  data?: T;

  @ApiProperty({ description: 'Métadonnées additionnelles', required: false })
  @IsOptional()
  @IsObject()
  metadata?: any;

  @ApiProperty({ description: 'Timestamp de la réponse', type: Date })
  @IsDate()
  @Type(() => Date)
  timestamp: Date;
}

export class PaginatedResponseDto<T> extends ApiResponseDto<T[]> {
  @ApiProperty({
    description: 'Informations de pagination',
    properties: {
      total: { type: 'number', example: 150 },
      limit: { type: 'number', example: 20 },
      offset: { type: 'number', example: 0 },
      hasNext: { type: 'boolean', example: true },
      hasPrevious: { type: 'boolean', example: false }
    }
  })
  pagination: {
    total: number;
    limit: number;
    offset: number;
    hasNext: boolean;
    hasPrevious: boolean;
  };
}
