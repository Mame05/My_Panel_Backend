// src/reference-data/services/regions.service.ts
import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException
} from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { CreateRegionDto } from '../dto/create-region.dto';
import { UpdateRegionDto } from '../dto/update-region.dto';
import { ReorderRegionsDto } from '../dto/reorder-regions.dto';

@Injectable()
export class RegionsService {
  constructor(private prisma: PrismaService) {}

  /**
   * Récupérer toutes les régions avec filtres optionnels
   */
  async findAll(countryId?: number, isActive?: boolean) {
    const where: any = {};

    if (countryId !== undefined) {
      where.country_id = countryId;
    }

    if (isActive !== undefined) {
      where.is_active = isActive;
    }

    const regions = await this.prisma.region.findMany({
      where,
      orderBy: [
        { is_capital: 'desc' },
        { sort_order: 'asc' },
        { name: 'asc' }
      ],
      select: {
        id: true,
        code: true,
        name: true,
        country_id: true,
        is_capital: true,
        is_urban: true,
        population: true,
        is_active: true,
        sort_order: true,
        created_at: true,
        updated_at: true,
        country: {
          select: {
            id: true,
            name: true,
            code: true
          }
        },
        _count: {
          select: {
            users: true,
            cities: true
          }
        }
      }
    });

    return regions.map(region => ({
      ...region,
      user_count: region._count.users,
      city_count: region._count.cities
    }));
  }

  /**
   * Récupérer une région par son ID
   */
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
          select: {
            users: true,
            cities: true
          }
        }
      }
    });

    if (!region) {
      throw new NotFoundException(`Region #${id} not found`);
    }

    return {
      ...region,
      user_count: region._count.users,
      city_count: region._count.cities
    };
  }

  /**
   * Récupérer une région par code et pays
   */
  async findByCode(code: string, countryId: number) {
    const region = await this.prisma.region.findFirst({
      where: {
        code: { equals: code, mode: 'insensitive' },
        country_id: countryId
      },
      include: {
        country: {
          select: {
            id: true,
            name: true,
            code: true
          }
        },
        _count: {
          select: {
            users: true,
            cities: true
          }
        }
      }
    });

    if (!region) {
      throw new NotFoundException(`Region with code "${code}" in country #${countryId} not found`);
    }

    return {
      ...region,
      user_count: region._count.users,
      city_count: region._count.cities
    };
  }

  /**
   * Récupérer les villes d'une région
   */
  async getCities(regionId: number, isActive?: boolean) {
    await this.findOne(regionId); // Vérifier que la région existe

    const where: any = {
      region_id: regionId
    };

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
        population: true,
        is_major: true,
        is_active: true,
        sort_order: true,
        created_at: true,
        updated_at: true,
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
   * Récupérer les régions capitales d'un pays
   */
  async findCapitalsByCountry(countryId: number) {
    const regions = await this.prisma.region.findMany({
      where: {
        country_id: countryId,
        is_capital: true,
        is_active: true
      },
      orderBy: { name: 'asc' },
      select: {
        id: true,
        code: true,
        name: true,
        population: true,
        is_capital: true,
        is_urban: true,
        country: {
          select: {
            id: true,
            name: true,
            code: true
          }
        },
        _count: {
          select: {
            users: true,
            cities: true
          }
        }
      }
    });

    return regions.map(region => ({
      ...region,
      user_count: region._count.users,
      city_count: region._count.cities
    }));
  }

  /**
   * Rechercher des régions par nom
   */
  async search(searchTerm: string, limit: number = 20) {
    const regions = await this.prisma.region.findMany({
      where: {
        name: {
          contains: searchTerm,
          mode: 'insensitive'
        },
        is_active: true
      },
      take: limit,
      orderBy: [
        { is_capital: 'desc' },
        { name: 'asc' }
      ],
      select: {
        id: true,
        code: true,
        name: true,
        is_capital: true,
        is_urban: true,
        population: true,
        country: {
          select: {
            id: true,
            name: true,
            code: true
          }
        },
        _count: {
          select: {
            users: true,
            cities: true
          }
        }
      }
    });

    return regions.map(region => ({
      ...region,
      user_count: region._count.users,
      city_count: region._count.cities
    }));
  }

  /**
   * Créer une nouvelle région
   */
  async create(createRegionDto: CreateRegionDto) {
    // Vérifier que le pays existe
    const country = await this.prisma.country.findUnique({
      where: { id: createRegionDto.country_id }
    });

    if (!country) {
      throw new NotFoundException(`Country #${createRegionDto.country_id} not found`);
    }

    // Vérifier si le code existe déjà dans ce pays
    const existingCode = await this.prisma.region.findFirst({
      where: {
        code: { equals: createRegionDto.code, mode: 'insensitive' },
        country_id: createRegionDto.country_id
      }
    });

    if (existingCode) {
      throw new ConflictException(
        `Region with code "${createRegionDto.code}" already exists in country #${createRegionDto.country_id}`
      );
    }

    // Vérifier si le nom existe déjà dans ce pays
    const existingName = await this.prisma.region.findFirst({
      where: {
        name: { equals: createRegionDto.name, mode: 'insensitive' },
        country_id: createRegionDto.country_id
      }
    });

    if (existingName) {
      throw new ConflictException(
        `Region with name "${createRegionDto.name}" already exists in country #${createRegionDto.country_id}`
      );
    }

    const region = await this.prisma.region.create({
      data: createRegionDto,
      include: {
        country: {
          select: {
            id: true,
            name: true,
            code: true
          }
        },
        _count: {
          select: {
            users: true,
            cities: true
          }
        }
      }
    });

    return {
      ...region,
      user_count: region._count.users,
      city_count: region._count.cities
    };
  }

  /**
   * Mettre à jour une région
   */
  async update(id: number, updateRegionDto: UpdateRegionDto) {
    // Vérifier si la région existe
    const existingRegion = await this.findOne(id);

    // Si on change le pays, vérifier qu'il existe
    if (updateRegionDto.country_id && updateRegionDto.country_id !== existingRegion.country_id) {
      const country = await this.prisma.country.findUnique({
        where: { id: updateRegionDto.country_id }
      });

      if (!country) {
        throw new NotFoundException(`Country #${updateRegionDto.country_id} not found`);
      }
    }

    const targetCountryId = updateRegionDto.country_id || existingRegion.country_id;

    // Si on change le code, vérifier qu'il n'existe pas déjà dans le pays cible
    if (updateRegionDto.code) {
      const existingCode = await this.prisma.region.findFirst({
        where: {
          code: { equals: updateRegionDto.code, mode: 'insensitive' },
          country_id: targetCountryId,
          NOT: { id }
        }
      });

      if (existingCode) {
        throw new ConflictException(
          `Region with code "${updateRegionDto.code}" already exists in country #${targetCountryId}`
        );
      }
    }

    // Si on change le nom, vérifier qu'il n'existe pas déjà dans le pays cible
    if (updateRegionDto.name) {
      const existingName = await this.prisma.region.findFirst({
        where: {
          name: { equals: updateRegionDto.name, mode: 'insensitive' },
          country_id: targetCountryId,
          NOT: { id }
        }
      });

      if (existingName) {
        throw new ConflictException(
          `Region with name "${updateRegionDto.name}" already exists in country #${targetCountryId}`
        );
      }
    }

    const region = await this.prisma.region.update({
      where: { id },
      data: updateRegionDto,
      include: {
        country: {
          select: {
            id: true,
            name: true,
            code: true
          }
        },
        _count: {
          select: {
            users: true,
            cities: true
          }
        }
      }
    });

    return {
      ...region,
      user_count: region._count.users,
      city_count: region._count.cities
    };
  }

  /**
   * Activer/Désactiver une région
   */
  async toggleActive(id: number) {
    const region = await this.findOne(id);

    const updated = await this.prisma.region.update({
      where: { id },
      data: { is_active: !region.is_active },
      include: {
        country: {
          select: {
            id: true,
            name: true,
            code: true
          }
        },
        _count: {
          select: {
            users: true,
            cities: true
          }
        }
      }
    });

    return {
      ...updated,
      user_count: updated._count.users,
      city_count: updated._count.cities
    };
  }

  /**
   * Marquer/Démarquer comme capitale
   */
  async toggleCapital(id: number) {
    const region = await this.findOne(id);

    const updated = await this.prisma.region.update({
      where: { id },
      data: { is_capital: !region.is_capital },
      include: {
        country: {
          select: {
            id: true,
            name: true,
            code: true
          }
        },
        _count: {
          select: {
            users: true,
            cities: true
          }
        }
      }
    });

    return {
      ...updated,
      user_count: updated._count.users,
      city_count: updated._count.cities
    };
  }

  /**
   * Supprimer une région
   */
  async remove(id: number) {
    const region = await this.findOne(id);

    // Vérifier si la région a des données associées
    const [userCount, cityCount] = await Promise.all([
      this.prisma.user.count({ where: { region_id: id } }),
      this.prisma.city.count({ where: { region_id: id } })
    ]);

    const totalAssociations = userCount + cityCount;

    if (totalAssociations > 0) {
      const details: string[] = [];
      if (userCount > 0) details.push(`${userCount} user(s)`);
      if (cityCount > 0) details.push(`${cityCount} city/cities`);

      throw new BadRequestException(
        `Cannot delete region #${id} because it has associated data: ${details.join(', ')}. Deactivate it instead.`
      );
    }

    // Suppression réelle uniquement si aucune donnée associée
    return this.prisma.region.delete({
      where: { id }
    });
  }

  /**
   * Désactiver une région au lieu de la supprimer
   */
  async deactivate(id: number) {
    await this.findOne(id);

    const region = await this.prisma.region.update({
      where: { id },
      data: { is_active: false },
      include: {
        country: {
          select: {
            id: true,
            name: true,
            code: true
          }
        },
        _count: {
          select: {
            users: true,
            cities: true
          }
        }
      }
    });

    return {
      ...region,
      user_count: region._count.users,
      city_count: region._count.cities
    };
  }

  /**
   * Réorganiser l'ordre des régions
   */
  async reorder(reorderDto: ReorderRegionsDto) {
    const { regions } = reorderDto;

    // Vérifier que toutes les régions existent
    const regionIds = regions.map(r => r.id);
    const existingRegions = await this.prisma.region.findMany({
      where: { id: { in: regionIds } },
      select: { id: true }
    });

    if (existingRegions.length !== regionIds.length) {
      throw new BadRequestException('One or more regions not found');
    }

    // Mettre à jour en transaction
    await this.prisma.$transaction(
      regions.map(({ id, sort_order }) =>
        this.prisma.region.update({
          where: { id },
          data: { sort_order }
        })
      )
    );

    return this.findAll();
  }

  /**
   * Obtenir les statistiques des régions
   */
  async getStats() {
    const [total, active, inactive, capitals, urban, withUsers, withCities] = await Promise.all([
      this.prisma.region.count(),
      this.prisma.region.count({ where: { is_active: true } }),
      this.prisma.region.count({ where: { is_active: false } }),
      this.prisma.region.count({ where: { is_capital: true } }),
      this.prisma.region.count({ where: { is_urban: true } }),
      this.prisma.region.count({
        where: {
          users: {
            some: {}
          }
        }
      }),
      this.prisma.region.count({
        where: {
          cities: {
            some: {}
          }
        }
      })
    ]);

    // Régions les plus peuplées
    const topByPopulation = await this.prisma.region.findMany({
      where: {
        is_active: true,
        population: { not: null }
      },
      select: {
        id: true,
        name: true,
        code: true,
        population: true,
        is_capital: true,
        country: {
          select: {
            id: true,
            name: true,
            code: true
          }
        }
      },
      orderBy: { population: 'desc' },
      take: 10
    });

    // Régions avec le plus d'utilisateurs
    const topByUsers = await this.prisma.region.findMany({
      select: {
        id: true,
        name: true,
        code: true,
        is_capital: true,
        country: {
          select: {
            id: true,
            name: true
          }
        },
        _count: {
          select: {
            users: true,
            cities: true
          }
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
      capitals,
      urban,
      withUsers,
      withCities,
      topByPopulation,
      topByUsers: topByUsers.map(region => ({
        id: region.id,
        name: region.name,
        code: region.code,
        is_capital: region.is_capital,
        country: region.country,
        userCount: region._count.users,
        cityCount: region._count.cities
      }))
    };
  }

  /**
   * Obtenir les statistiques par pays
   */
  async getStatsByCountry(countryId: number) {
    const [total, active, inactive, capitals, urban] = await Promise.all([
      this.prisma.region.count({ where: { country_id: countryId } }),
      this.prisma.region.count({ where: { country_id: countryId, is_active: true } }),
      this.prisma.region.count({ where: { country_id: countryId, is_active: false } }),
      this.prisma.region.count({ where: { country_id: countryId, is_capital: true } }),
      this.prisma.region.count({ where: { country_id: countryId, is_urban: true } })
    ]);

    return {
      country_id: countryId,
      total,
      active,
      inactive,
      capitals,
      urban
    };
  }

  /**
   * Obtenir la hiérarchie complète d'une région (avec villes)
   */
  async getHierarchy(regionId: number) {
    const region = await this.findOne(regionId);

    const cities = await this.prisma.city.findMany({
      where: {
        region_id: regionId,
        is_active: true
      },
      orderBy: [
        { is_major: 'desc' },
        { name: 'asc' }
      ],
      select: {
        id: true,
        code: true,
        name: true,
        is_major: true,
        population: true,
        _count: {
          select: { users: true }
        }
      }
    });

    return {
      region: {
        id: region.id,
        code: region.code,
        name: region.name,
        is_capital: region.is_capital,
        is_urban: region.is_urban,
        population: region.population,
        is_active: region.is_active,
        country: region.country
      },
      cities: cities.map(city => ({
        ...city,
        user_count: city._count.users
      }))
    };
  }
}
