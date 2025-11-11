// ================================================================
// src/reference-data/services/cities.service.ts
// ================================================================

import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';

@Injectable()
export class CitiesService {
  constructor(private prisma: PrismaService) {}

  /**
   * Récupérer toutes les villes avec filtres optionnels
   * @param regionId - Filtrer par région
   * @param isActive - Filtrer par statut actif/inactif
   */
  async findAll(regionId?: number, isActive?: boolean) {
    const where: any = {};

    // Filtre par région
    if (regionId !== undefined) {
      where.region_id = regionId;
    }

    // Filtre par statut actif
    if (isActive !== undefined) {
      where.is_active = isActive;
    }

    return this.prisma.city.findMany({
      where,
      orderBy: [
        { is_major: 'desc' },  // Villes majeures en premier
        { sort_order: 'asc' },
        { name: 'asc' }
      ],
      include: {
        region: {
          select: {
            id: true,
            name: true,
            code: true,
            country: {
              select: {
                id: true,
                name: true,
                code: true
              }
            }
          }
        },
        _count: {
          select: { users: true }
        }
      }
    });
  }

  /**
   * Récupérer une ville par son ID
   * @param id - ID de la ville
   */
  async findOne(id: number) {
    const city = await this.prisma.city.findUnique({
      where: { id },
      include: {
        region: {
          select: {
            id: true,
            name: true,
            code: true,
            country: {
              select: {
                id: true,
                name: true,
                code: true
              }
            }
          }
        },
        _count: {
          select: { users: true }
        }
      }
    });

    if (!city) {
      throw new NotFoundException(`City #${id} not found`);
    }

    return city;
  }

  /**
   * Récupérer uniquement les villes actives d'une région
   * Utilisé pour les dropdowns frontend
   * @param regionId - ID de la région
   */
  async findActiveByRegion(regionId: number) {
    return this.prisma.city.findMany({
      where: {
        region_id: regionId,
        is_active: true
      },
      orderBy: [
        { is_major: 'desc' },
        { sort_order: 'asc' },
        { name: 'asc' }
      ],
      select: {
        id: true,
        code: true,
        name: true,
        region_id: true,
        is_major: true,
        population: true
      }
    });
  }

  /**
   * Récupérer les villes majeures d'un pays
   * @param countryId - ID du pays
   */
  async findMajorCitiesByCountry(countryId: number) {
    return this.prisma.city.findMany({
      where: {
        is_major: true,
        is_active: true,
        region: {
          country_id: countryId
        }
      },
      orderBy: [
        { population: 'desc' },
        { name: 'asc' }
      ],
      include: {
        region: {
          select: {
            id: true,
            name: true,
            code: true
          }
        },
        _count: {
          select: { users: true }
        }
      }
    });
  }

  /**
   * Rechercher des villes par nom
   * @param searchTerm - Terme de recherche
   * @param limit - Nombre maximum de résultats
   */
  async search(searchTerm: string, limit: number = 10) {
    return this.prisma.city.findMany({
      where: {
        name: {
          contains: searchTerm,
          mode: 'insensitive'
        },
        is_active: true
      },
      take: limit,
      orderBy: [
        { is_major: 'desc' },
        { name: 'asc' }
      ],
      include: {
        region: {
          select: {
            id: true,
            name: true,
            country: {
              select: {
                id: true,
                name: true,
                code: true
              }
            }
          }
        }
      }
    });
  }
}
