// src/reference-data/services/countries.service.ts
import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException
} from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { CreateCountryDto } from '../dto/create-country.dto';
import { UpdateCountryDto } from '../dto/update-country.dto';

@Injectable()
export class CountriesService {
  constructor(private prisma: PrismaService) {}

  /**
   * Récupérer tous les pays
   */
  async findAll(isActive?: boolean) {
    const where: any = {};
    if (isActive !== undefined) {
      where.is_active = isActive;
    }

    const countries = await this.prisma.country.findMany({
      where,
      orderBy: { name: 'asc' },
      select: {
        id: true,
        code: true,
        name: true,
        short_name: true,
        is_active: true,
        created_at: true,
        updated_at: true,
        _count: {
          select: {
            users: true,
            regions: true,
            paymentMethods: true
          }
        }
      }
    });

    return countries.map(country => ({
      id: country.id,
      code: country.code,
      name: country.name,
      short_name: country.short_name,
      is_active: country.is_active,
      created_at: country.created_at,
      updated_at: country.updated_at,
      user_count: country._count.users,
      region_count: country._count.regions,
      payment_method_count: country._count.paymentMethods
    }));
  }

  /**
   * Récupérer un pays par ID
   */
  async findOne(id: number) {
    const country = await this.prisma.country.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            users: true,
            regions: true,
            paymentMethods: true,
            participants: true
          }
        }
      }
    });

    if (!country) {
      throw new NotFoundException(`Country #${id} not found`);
    }

    return {
      ...country,
      user_count: country._count.users,
      region_count: country._count.regions,
      payment_method_count: country._count.paymentMethods,
      participant_count: country._count.participants
    };
  }

  /**
   * Récupérer un pays par code
   */
  async findByCode(code: string) {
    const country = await this.prisma.country.findFirst({
      where: { code: { equals: code, mode: 'insensitive' } },
      include: {
        _count: {
          select: {
            users: true,
            regions: true,
            paymentMethods: true,
            participants: true
          }
        }
      }
    });

    if (!country) {
      throw new NotFoundException(`Country with code "${code}" not found`);
    }

    return {
      ...country,
      user_count: country._count.users,
      region_count: country._count.regions,
      payment_method_count: country._count.paymentMethods,
      participant_count: country._count.participants
    };
  }

  /**
   * Récupérer les régions d'un pays
   */
  async getRegions(countryId: number, isActive?: boolean) {
    await this.findOne(countryId); // Vérifier que le pays existe

    const where: any = {
      country_id: countryId
    };

    if (isActive !== undefined) {
      where.is_active = isActive;
    }

    const regions = await this.prisma.region.findMany({
      where,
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
        is_active: true,
        sort_order: true,
        created_at: true,
        updated_at: true,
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
   * Récupérer les villes d'un pays
   */
  async getCities(countryId: number, isActive?: boolean) {
    await this.findOne(countryId);

    const where: any = {
      region: {
        country_id: countryId
      }
    };

    if (isActive !== undefined) {
      where.is_active = isActive;
    }

    const cities = await this.prisma.city.findMany({
      where,
      orderBy: { name: 'asc' },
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
        region: {
          select: {
            id: true,
            code: true,
            name: true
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
   * Récupérer les méthodes de paiement d'un pays
   */
  async getPaymentMethods(countryId: number, isActive?: boolean) {
    await this.findOne(countryId);

    const where: any = {
      country_id: countryId
    };

    if (isActive !== undefined) {
      where.is_active = isActive;
    }

    return this.prisma.paymentMethod.findMany({
      where,
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        type: true,
        provider: true,
        is_active: true,
        min_amount: true,
        max_amount: true,
        fees: true,
        created_at: true,
        updated_at: true
      }
    });
  }

  /**
   * Créer un nouveau pays
   */
  async create(createCountryDto: CreateCountryDto) {
    // Vérifier si le code existe déjà
    const existingCode = await this.prisma.country.findFirst({
      where: { code: { equals: createCountryDto.code, mode: 'insensitive' } }
    });

    if (existingCode) {
      throw new ConflictException(`Country with code "${createCountryDto.code}" already exists`);
    }

    // Vérifier si le nom existe déjà
    const existingName = await this.prisma.country.findFirst({
      where: { name: { equals: createCountryDto.name, mode: 'insensitive' } }
    });

    if (existingName) {
      throw new ConflictException(`Country with name "${createCountryDto.name}" already exists`);
    }

    const country = await this.prisma.country.create({
      data: createCountryDto,
      include: {
        _count: {
          select: {
            users: true,
            regions: true,
            paymentMethods: true
          }
        }
      }
    });

    return {
      ...country,
      user_count: country._count.users,
      region_count: country._count.regions,
      payment_method_count: country._count.paymentMethods
    };
  }

  /**
   * Mettre à jour un pays
   */
  async update(id: number, updateCountryDto: UpdateCountryDto) {
    // Vérifier si le pays existe
    await this.findOne(id);

    // Si on change le code, vérifier qu'il n'existe pas déjà
    if (updateCountryDto.code) {
      const existingCode = await this.prisma.country.findFirst({
        where: {
          code: { equals: updateCountryDto.code, mode: 'insensitive' },
          NOT: { id }
        }
      });

      if (existingCode) {
        throw new ConflictException(`Country with code "${updateCountryDto.code}" already exists`);
      }
    }

    // Si on change le nom, vérifier qu'il n'existe pas déjà
    if (updateCountryDto.name) {
      const existingName = await this.prisma.country.findFirst({
        where: {
          name: { equals: updateCountryDto.name, mode: 'insensitive' },
          NOT: { id }
        }
      });

      if (existingName) {
        throw new ConflictException(`Country with name "${updateCountryDto.name}" already exists`);
      }
    }

    const country = await this.prisma.country.update({
      where: { id },
      data: updateCountryDto,
      include: {
        _count: {
          select: {
            users: true,
            regions: true,
            paymentMethods: true
          }
        }
      }
    });

    return {
      ...country,
      user_count: country._count.users,
      region_count: country._count.regions,
      payment_method_count: country._count.paymentMethods
    };
  }

  /**
   * Activer/Désactiver un pays
   */
  async toggleActive(id: number) {
    const country = await this.findOne(id);

    const updated = await this.prisma.country.update({
      where: { id },
      data: { is_active: !country.is_active },
      include: {
        _count: {
          select: {
            users: true,
            regions: true,
            paymentMethods: true
          }
        }
      }
    });

    return {
      ...updated,
      user_count: updated._count.users,
      region_count: updated._count.regions,
      payment_method_count: updated._count.paymentMethods
    };
  }

  /**
   * Supprimer un pays
   */
  async remove(id: number) {
    const country = await this.findOne(id);

    // Vérifier si le pays a des données associées
    const [userCount, regionCount, paymentMethodCount, participantCount] = await Promise.all([
      this.prisma.user.count({ where: { country_id: id } }),
      this.prisma.region.count({ where: { country_id: id } }),
      this.prisma.paymentMethod.count({ where: { country_id: id } }),
      this.prisma.paymentParticipant.count({ where: { country_id: id } })
    ]);

    const totalAssociations = userCount + regionCount + paymentMethodCount + participantCount;

    if (totalAssociations > 0) {
      const details: string[] = []; // ✅ CORRECTION ICI
      if (userCount > 0) details.push(`${userCount} user(s)`);
      if (regionCount > 0) details.push(`${regionCount} region(s)`);
      if (paymentMethodCount > 0) details.push(`${paymentMethodCount} payment method(s)`);
      if (participantCount > 0) details.push(`${participantCount} participant(s)`);

      throw new BadRequestException(
        `Cannot delete country #${id} because it has associated data: ${details.join(', ')}. Deactivate it instead.`
      );
    }

    // Suppression réelle uniquement si aucune donnée associée
    return this.prisma.country.delete({
      where: { id }
    });
  }

  /**
   * Désactiver un pays au lieu de le supprimer
   */
  async deactivate(id: number) {
    await this.findOne(id);

    const country = await this.prisma.country.update({
      where: { id },
      data: { is_active: false },
      include: {
        _count: {
          select: {
            users: true,
            regions: true,
            paymentMethods: true
          }
        }
      }
    });

    return {
      ...country,
      user_count: country._count.users,
      region_count: country._count.regions,
      payment_method_count: country._count.paymentMethods
    };
  }

  /**
   * Obtenir les statistiques des pays
   */
  async getStats() {
    const [total, active, inactive, withUsers, withRegions] = await Promise.all([
      this.prisma.country.count(),
      this.prisma.country.count({ where: { is_active: true } }),
      this.prisma.country.count({ where: { is_active: false } }),
      this.prisma.country.count({
        where: {
          users: {
            some: {}
          }
        }
      }),
      this.prisma.country.count({
        where: {
          regions: {
            some: {}
          }
        }
      })
    ]);

    const countriesWithCounts = await this.prisma.country.findMany({
      select: {
        id: true,
        code: true,
        name: true,
        _count: {
          select: {
            users: true,
            regions: true,
            paymentMethods: true
          }
        }
      },
      orderBy: {
        users: {
          _count: 'desc'
        }
      }
    });

    return {
      total,
      active,
      inactive,
      withUsers,
      withRegions,
      countries: countriesWithCounts.map(country => ({
        id: country.id,
        code: country.code,
        name: country.name,
        userCount: country._count.users,
        regionCount: country._count.regions,
        paymentMethodCount: country._count.paymentMethods
      }))
    };
  }

  /**
   * Rechercher des pays par nom ou code
   */
  async search(query: string) {
    const countries = await this.prisma.country.findMany({
      where: {
        OR: [
          { name: { contains: query, mode: 'insensitive' } },
          { code: { contains: query, mode: 'insensitive' } },
          { short_name: { contains: query, mode: 'insensitive' } }
        ],
        is_active: true
      },
      orderBy: { name: 'asc' },
      select: {
        id: true,
        code: true,
        name: true,
        short_name: true,
        _count: {
          select: {
            users: true,
            regions: true
          }
        }
      }
    });

    return countries.map(country => ({
      id: country.id,
      code: country.code,
      name: country.name,
      short_name: country.short_name,
      user_count: country._count.users,
      region_count: country._count.regions
    }));
  }

  /**
   * Obtenir la hiérarchie complète d'un pays (régions et villes)
   */
  async getHierarchy(countryId: number) {
    const country = await this.findOne(countryId);

    const regions = await this.prisma.region.findMany({
      where: {
        country_id: countryId,
        is_active: true
      },
      orderBy: [
        { is_capital: 'desc' },
        { name: 'asc' }
      ],
      include: {
        cities: {
          where: { is_active: true },
          orderBy: { name: 'asc' },
          select: {
            id: true,
            code: true,
            name: true,
            is_major: true,
            population: true
          }
        },
        _count: {
          select: { users: true }
        }
      }
    });

    return {
      country: {
        id: country.id,
        code: country.code,
        name: country.name,
        short_name: country.short_name,
        is_active: country.is_active
      },
      regions: regions.map(region => ({
        id: region.id,
        code: region.code,
        name: region.name,
        is_capital: region.is_capital,
        is_urban: region.is_urban,
        population: region.population,
        user_count: region._count.users,
        cities: region.cities
      }))
    };
  }
}
