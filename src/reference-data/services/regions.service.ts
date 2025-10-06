// src/reference-data/services/regions.service.ts

import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';


@Injectable()
export class RegionsService {
  constructor(private prisma: PrismaService) {}

  async findAll(countryId?: number, isActive?: boolean) {
    const where: any = {};

    if (countryId !== undefined) {
      where.country_id = countryId;
    }

    if (isActive !== undefined) {
      where.is_active = isActive;
    }

    return this.prisma.region.findMany({
      where,
      orderBy: { name: 'asc' },
      include: {
        country: {
          select: {
            id: true,
            name: true,
            code: true
          }
        },
        _count: {
          select: { users: true, cities: true }
        }
      }
    });
  }

  async findOne(id: number) {
    const region = await this.prisma.region.findUnique({
      where: { id },
      include: {
        country: {
          select: {
            id: true,
            name: true,
            code: true
          }
        },
        _count: {
          select: { users: true, cities: true }
        }
      }
    });

    if (!region) {
      throw new NotFoundException(`Region #${id} not found`);
    }

    return region;
  }

  async getCities(regionId: number) {
    await this.findOne(regionId); // Vérifier que la région existe

    return this.prisma.city.findMany({
      where: {
        region_id: regionId,
        is_active: true
      },
      orderBy: { name: 'asc' },
      include: {
        _count: {
          select: { users: true }
        }
      }
    });
  }
}