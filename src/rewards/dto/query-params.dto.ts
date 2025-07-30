// ===== src/rewards/dto/query-params.dto.ts =====
export class PaginationQueryDto {
  @ApiProperty({ description: 'Nombre d\'éléments à récupérer', example: 20, minimum: 1, maximum: 100, required: false })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  @IsPositive()
  limit?: number = 20;

  @ApiProperty({ description: 'Nombre d\'éléments à ignorer', example: 0, minimum: 0, required: false })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  offset?: number = 0;
}

export class LeaderboardQueryDto {
  @ApiProperty({ description: 'Nombre d\'utilisateurs dans le classement', example: 10, minimum: 1, maximum: 50, required: false })
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  @IsPositive()
  limit?: number = 10;
}
