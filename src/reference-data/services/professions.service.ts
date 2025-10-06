// src/reference-data/services/professions.service.ts

import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';


@Injectable()
export class ProfessionsService {
  constructor(private prisma: PrismaService) {}

  async findAll(isActive?: boolean) {
    const where: any = {};
    if (isActive !== undefined) {
      where.is_active = isActive;
    }

    const professions = await this.prisma.profession.findMany({
      where,
      orderBy: { name: 'asc' },
      include: {
        _count: {
          select: { users: true }
        }
      }
    });

    return professions.map(profession => ({
      id: profession.id,
      key: profession.key,
      name: profession.name,
      icon: profession.icon,
      category: profession.category,
      is_active: profession.is_active,
      user_count: profession._count.users
    }));
  }

  async findOne(id: number) {
    const profession = await this.prisma.profession.findUnique({
      where: { id },
      include: {
        _count: {
          select: { users: true }
        }
      }
    });

    if (!profession) {
      throw new NotFoundException(`Profession #${id} not found`);
    }

    return {
      ...profession,
      user_count: profession._count.users
    };
  }
}