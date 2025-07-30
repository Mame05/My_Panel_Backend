// ===== 4. src/auth/strategies/jwt.strategy.ts =====
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../../prisma/prisma.service';

export interface JwtPayload {
  sub: number;
  email: string;
  role: string;
  iat?: number;
  exp?: number;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private configService: ConfigService,
    private prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.get<string>('JWT_SECRET'),
    });
  }

  async validate(payload: JwtPayload) {
    const user = await this.prisma.user.findUnique({
      where: {
        id: payload.sub,
        status: 'active' // Seulement les utilisateurs actifs
      },
      select: {
        id: true,
        email: true,
        firstname: true,
        lastname: true,
        phone: true,
        xp: true,
        level: true,
        total_points: true,
        available_points: true,
        status: true,
        role: {
          select: {
            id: true,
            name: true,
            key: true
          }
        },
        created_at: true,
      },
    });

    if (!user) {
      throw new UnauthorizedException('Token invalide ou utilisateur inactif');
    }

    return user;
  }
}
