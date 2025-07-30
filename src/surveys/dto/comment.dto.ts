// src/surveys/dto/comment.dto.ts
// DTO pour commentaires

import { IsString, IsNotEmpty, MaxLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CommentDto {
  @ApiProperty({
    description: 'Contenu du commentaire',
    example: 'Excellent sondage, très pertinent !',
    maxLength: 1000
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  content: string;
}
