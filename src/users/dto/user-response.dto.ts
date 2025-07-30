// ===== src/users/dto/user-response.dto.ts =====
import { ApiProperty } from '@nestjs/swagger';

export class UserResponseDto {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: 'Jean' })
  firstname: string;

  @ApiProperty({ example: 'Dupont' })
  lastname: string;

  @ApiProperty({ example: 'jean.dupont@example.com' })
  email: string;

  @ApiProperty({ example: '+221771234567', required: false })
  phone?: string;

  @ApiProperty({ example: 'active' })
  status: string;

  @ApiProperty({ example: 1250 })
  available_points: number;

  @ApiProperty({ example: 3 })
  level: number;

  @ApiProperty({ example: 'Jean Dupont' })
  full_name: string;

  @ApiProperty({ example: 'Sénégal' })
  region?: string;

  @ApiProperty({ example: 'Panéliste' })
  role_name?: string;

  @ApiProperty({ example: '2024-01-15T10:30:00Z' })
  created_at: Date;

  @ApiProperty({ example: '2024-07-28T09:15:00Z', required: false })
  last_login_at?: Date;
}
