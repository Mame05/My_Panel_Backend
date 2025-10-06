// src/reference-data/services/countries.service.ts

import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';


@Injectable()
export class CountriesService {
  constructor(private prisma: PrismaService) {}

  async findAll(isActive?: boolean) {
    const where: any = {};
    if (isActive !== undefined) {
      where.is_active = isActive;
    }

    const countries = await this.prisma.country.findMany({
      where,
      orderBy: { name: 'asc' },
      include: {
        _count: {
          select: { users: true }
        }
      }
    });

    return countries.map(country => ({
      id: country.id,
      code: country.code,
      name: country.name,
      short_name: country.short_name,
      is_active: country.is_active,
      user_count: country._count.users
    }));
  }

  async findOne(id: number) {
    const country = await this.prisma.country.findUnique({
      where: { id },
      include: {
        _count: {
          select: { users: true, regions: true }
        }
      }
    });

    if (!country) {
      throw new NotFoundException(`Country #${id} not found`);
    }

    return {
      ...country,
      user_count: country._count.users,
      region_count: country._count.regions
    };
  }

  async getRegions(countryId: number) {
    await this.findOne(countryId); // Vérifier que le pays existe

    return this.prisma.region.findMany({
      where: {
        country_id: countryId,
        is_active: true
      },
      orderBy: { name: 'asc' },
      include: {
        _count: {
          select: { users: true, cities: true }
        }
      }
    });
  }

  async getCities(countryId: number) {
    await this.findOne(countryId);

    return this.prisma.city.findMany({
      where: {
        region: {
          country_id: countryId
        },
        is_active: true
      },
      orderBy: { name: 'asc' },
      include: {
        region: {
          select: {
            id: true,
            name: true,
            code: true
          }
        }
      }
    });
  }
}