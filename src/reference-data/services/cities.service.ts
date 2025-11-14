// src/reference-data/services/cities.service.ts
import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException
} from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { CreateCityDto } from '../dto/create-city.dto';
import { UpdateCityDto } from '../dto/update-city.dto';
import { ReorderCitiesDto } from '../dto/reorder-cities.dto';

@Injectable()
export class CitiesService {
  constructor(private prisma: PrismaService) {}

  /**
   * Récupérer toutes les villes avec filtres optionnels
   */
  async findAll(regionId?: number, isActive?: boolean) {
    const where: any = {};

    if (regionId !== undefined) {
      where.region_id = regionId;
    }

    if (isActive !== undefined) {
      where.is_active = isActive;
    }

    const cities = await this.prisma.city.findMany({
      where,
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
        population: true,
        is_major: true,
        latitude: true,
        longitude: true,
        postal_code: true,
        is_active: true,
        sort_order: true,
        created_at: true,
        updated_at: true,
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

    return cities.map(city => ({
      ...city,
      user_count: city._count.users
    }));
  }

  /**
   * Récupérer une ville par son ID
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

    return {
      ...city,
      user_count: city._count.users
    };
  }

  /**
   * Récupérer une ville par code et région
   */
  async findByCode(code: string, regionId: number) {
    const city = await this.prisma.city.findFirst({
      where: {
        code: { equals: code, mode: 'insensitive' },
        region_id: regionId
      },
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
      throw new NotFoundException(`City with code "${code}" in region #${regionId} not found`);
    }

    return {
      ...city,
      user_count: city._count.users
    };
  }

  /**
   * Récupérer uniquement les villes actives d'une région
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
   */
  async findMajorCitiesByCountry(countryId: number) {
    const cities = await this.prisma.city.findMany({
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
      select: {
        id: true,
        code: true,
        name: true,
        region_id: true,
        population: true,
        is_major: true,
        latitude: true,
        longitude: true,
        postal_code: true,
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

    return cities.map(city => ({
      ...city,
      user_count: city._count.users
    }));
  }

  /**
   * Rechercher des villes par nom
   */
  async search(searchTerm: string, limit: number = 20) {
    const cities = await this.prisma.city.findMany({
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
      select: {
        id: true,
        code: true,
        name: true,
        region_id: true,
        is_major: true,
        population: true,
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
        },
        _count: {
          select: { users: true }
        }
      }
    });

    return cities.map(city => ({
      ...city,
      user_count: city._count.users
    }));
  }

  /**
   * Créer une nouvelle ville
   */
  async create(createCityDto: CreateCityDto) {
    // Vérifier que la région existe
    const region = await this.prisma.region.findUnique({
      where: { id: createCityDto.region_id }
    });

    if (!region) {
      throw new NotFoundException(`Region #${createCityDto.region_id} not found`);
    }

    // Vérifier si le code existe déjà dans cette région
    const existingCode = await this.prisma.city.findFirst({
      where: {
        code: { equals: createCityDto.code, mode: 'insensitive' },
        region_id: createCityDto.region_id
      }
    });

    if (existingCode) {
      throw new ConflictException(
        `City with code "${createCityDto.code}" already exists in region #${createCityDto.region_id}`
      );
    }

    // Vérifier si le nom existe déjà dans cette région
    const existingName = await this.prisma.city.findFirst({
      where: {
        name: { equals: createCityDto.name, mode: 'insensitive' },
        region_id: createCityDto.region_id
      }
    });

    if (existingName) {
      throw new ConflictException(
        `City with name "${createCityDto.name}" already exists in region #${createCityDto.region_id}`
      );
    }

    const city = await this.prisma.city.create({
      data: createCityDto,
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

    return {
      ...city,
      user_count: city._count.users
    };
  }

  /**
   * Mettre à jour une ville
   */
  async update(id: number, updateCityDto: UpdateCityDto) {
    // Vérifier si la ville existe
    const existingCity = await this.findOne(id);

    // Si on change la région, vérifier qu'elle existe
    if (updateCityDto.region_id && updateCityDto.region_id !== existingCity.region_id) {
      const region = await this.prisma.region.findUnique({
        where: { id: updateCityDto.region_id }
      });

      if (!region) {
        throw new NotFoundException(`Region #${updateCityDto.region_id} not found`);
      }
    }

    const targetRegionId = updateCityDto.region_id || existingCity.region_id;

    // Si on change le code, vérifier qu'il n'existe pas déjà dans la région cible
    if (updateCityDto.code) {
      const existingCode = await this.prisma.city.findFirst({
        where: {
          code: { equals: updateCityDto.code, mode: 'insensitive' },
          region_id: targetRegionId,
          NOT: { id }
        }
      });

      if (existingCode) {
        throw new ConflictException(
          `City with code "${updateCityDto.code}" already exists in region #${targetRegionId}`
        );
      }
    }

    // Si on change le nom, vérifier qu'il n'existe pas déjà dans la région cible
    if (updateCityDto.name) {
      const existingName = await this.prisma.city.findFirst({
        where: {
          name: { equals: updateCityDto.name, mode: 'insensitive' },
          region_id: targetRegionId,
          NOT: { id }
        }
      });

      if (existingName) {
        throw new ConflictException(
          `City with name "${updateCityDto.name}" already exists in region #${targetRegionId}`
        );
      }
    }

    const city = await this.prisma.city.update({
      where: { id },
      data: updateCityDto,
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

    return {
      ...city,
      user_count: city._count.users
    };
  }

  /**
   * Activer/Désactiver une ville
   */
  async toggleActive(id: number) {
    const city = await this.findOne(id);

    const updated = await this.prisma.city.update({
      where: { id },
      data: { is_active: !city.is_active },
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

    return {
      ...updated,
      user_count: updated._count.users
    };
  }

  /**
   * Marquer/Démarquer comme ville majeure
   */
  async toggleMajor(id: number) {
    const city = await this.findOne(id);

    const updated = await this.prisma.city.update({
      where: { id },
      data: { is_major: !city.is_major },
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

    return {
      ...updated,
      user_count: updated._count.users
    };
  }

  /**
   * Supprimer une ville
   */
  async remove(id: number) {
    const city = await this.findOne(id);

    // Vérifier si la ville a des utilisateurs associés
    const userCount = await this.prisma.user.count({
      where: { city_id: id }
    });

    if (userCount > 0) {
      throw new BadRequestException(
        `Cannot delete city #${id} because it has ${userCount} associated user(s). Deactivate it instead.`
      );
    }

    // Suppression réelle uniquement si aucun utilisateur associé
    return this.prisma.city.delete({
      where: { id }
    });
  }

  /**
   * Désactiver une ville au lieu de la supprimer
   */
  async deactivate(id: number) {
    await this.findOne(id);

    const city = await this.prisma.city.update({
      where: { id },
      data: { is_active: false },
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

    return {
      ...city,
      user_count: city._count.users
    };
  }

  /**
   * Réorganiser l'ordre des villes
   */
  async reorder(reorderDto: ReorderCitiesDto) {
    const { cities } = reorderDto;

    // Vérifier que toutes les villes existent
    const cityIds = cities.map(c => c.id);
    const existingCities = await this.prisma.city.findMany({
      where: { id: { in: cityIds } },
      select: { id: true }
    });

    if (existingCities.length !== cityIds.length) {
      throw new BadRequestException('One or more cities not found');
    }

    // Mettre à jour en transaction
    await this.prisma.$transaction(
      cities.map(({ id, sort_order }) =>
        this.prisma.city.update({
          where: { id },
          data: { sort_order }
        })
      )
    );

    return this.findAll();
  }

  /**
   * Obtenir les statistiques des villes
   */
  async getStats() {
    const [total, active, inactive, major, withUsers] = await Promise.all([
      this.prisma.city.count(),
      this.prisma.city.count({ where: { is_active: true } }),
      this.prisma.city.count({ where: { is_active: false } }),
      this.prisma.city.count({ where: { is_major: true } }),
      this.prisma.city.count({
        where: {
          users: {
            some: {}
          }
        }
      })
    ]);

    // Villes les plus peuplées
    const topByPopulation = await this.prisma.city.findMany({
      where: {
        is_active: true,
        population: { not: null }
      },
      select: {
        id: true,
        name: true,
        code: true,
        population: true,
        is_major: true,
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
      },
      orderBy: { population: 'desc' },
      take: 10
    });

    // Villes avec le plus d'utilisateurs
    const topByUsers = await this.prisma.city.findMany({
      select: {
        id: true,
        name: true,
        code: true,
        region: {
          select: {
            id: true,
            name: true,
            country: {
              select: {
                id: true,
                name: true
              }
            }
          }
        },
        _count: {
          select: { users: true }
        }
      },
      orderBy: {
        users: {
          _count: 'desc'
        }
      },
      take: 10
    });

    return {
      total,
      active,
      inactive,
      major,
      withUsers,
      topByPopulation,
      topByUsers: topByUsers.map(city => ({
        id: city.id,
        name: city.name,
        code: city.code,
        region: city.region,
        userCount: city._count.users
      }))
    };
  }

  /**
   * Obtenir les statistiques par région
   */
  async getStatsByRegion(regionId: number) {
    const [total, active, inactive, major] = await Promise.all([
      this.prisma.city.count({ where: { region_id: regionId } }),
      this.prisma.city.count({ where: { region_id: regionId, is_active: true } }),
      this.prisma.city.count({ where: { region_id: regionId, is_active: false } }),
      this.prisma.city.count({ where: { region_id: regionId, is_major: true } })
    ]);

    return {
      region_id: regionId,
      total,
      active,
      inactive,
      major
    };
  }
}
