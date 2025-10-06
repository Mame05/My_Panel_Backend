// src/reference-data/services/education-levels.service.ts

import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';


@Injectable()
export class EducationLevelsService {
  constructor(private prisma: PrismaService) {}

  async findAll(isActive?: boolean) {
    const where: any = {};
    if (isActive !== undefined) {
      where.is_active = isActive;
    }

    const levels = await this.prisma.educationLevel.findMany({
      where,
      orderBy: { level: 'asc' },
      include: {
        _count: {
          select: { users: true }
        }
      }
    });

    return levels.map(level => ({
      id: level.id,
      key: level.key,
      name: level.name,
      level_order: level.level,
      icon: level.icon,
      is_active: level.is_active,
      user_count: level._count.users
    }));
  }

  async findOne(id: number) {
    const level = await this.prisma.educationLevel.findUnique({
      where: { id },
      include: {
        _count: {
          select: { users: true }
        }
      }
    });

    if (!level) {
      throw new NotFoundException(`Education level #${id} not found`);
    }

    return {
      ...level,
      level_order: level.level,
      user_count: level._count.users
    };
  }
}