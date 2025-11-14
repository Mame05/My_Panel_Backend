// src/reference-data/services/professions.service.ts
import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException
} from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { CreateProfessionDto } from '../dto/create-profession.dto';
import { UpdateProfessionDto } from '../dto/update-profession.dto';
import { ReorderProfessionsDto } from '../dto/reorder-professions.dto';

@Injectable()
export class ProfessionsService {
  constructor(private prisma: PrismaService) {}

  /**
   * Récupérer toutes les professions
   */
  async findAll(isActive?: boolean, category?: string) {
    const where: any = {};
    if (isActive !== undefined) {
      where.is_active = isActive;
    }
    if (category) {
      where.category = category;
    }

    const professions = await this.prisma.profession.findMany({
      where,
      orderBy: [
        { sort_order: 'asc' },
        { name: 'asc' }
      ],
      select: {
        id: true,
        key: true,
        name: true,
        icon: true,
        category: true,
        is_active: true,
        sort_order: true,
        created_at: true,
        updated_at: true,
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
      sort_order: profession.sort_order,
      created_at: profession.created_at,
      updated_at: profession.updated_at,
      user_count: profession._count.users
    }));
  }

  /**
   * Récupérer une profession par ID
   */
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

  /**
   * Récupérer une profession par clé (key)
   */
  async findByKey(key: string) {
    const profession = await this.prisma.profession.findUnique({
      where: { key },
      include: {
        _count: {
          select: { users: true }
        }
      }
    });

    if (!profession) {
      throw new NotFoundException(`Profession with key "${key}" not found`);
    }

    return {
      ...profession,
      user_count: profession._count.users
    };
  }

  /**
   * Récupérer toutes les catégories de professions
   */
  async getCategories() {
    const professions = await this.prisma.profession.findMany({
      where: {
        category: { not: null },
        is_active: true
      },
      select: { category: true },
      distinct: ['category']
    });

    return professions
      .map(p => p.category)
      .filter(Boolean)
      .sort();
  }

  /**
   * Récupérer les professions groupées par catégorie
   */
  async findGroupedByCategory(isActive?: boolean) {
    const where: any = {};
    if (isActive !== undefined) {
      where.is_active = isActive;
    }

    const professions = await this.prisma.profession.findMany({
      where,
      orderBy: [
        { category: 'asc' },
        { sort_order: 'asc' },
        { name: 'asc' }
      ],
      select: {
        id: true,
        key: true,
        name: true,
        icon: true,
        category: true,
        is_active: true,
        sort_order: true,
        _count: {
          select: { users: true }
        }
      }
    });

    // Grouper par catégorie
    const grouped = professions.reduce((acc, profession) => {
      const category = profession.category || 'Autres';
      if (!acc[category]) {
        acc[category] = [];
      }
      acc[category].push({
        id: profession.id,
        key: profession.key,
        name: profession.name,
        icon: profession.icon,
        is_active: profession.is_active,
        sort_order: profession.sort_order,
        user_count: profession._count.users
      });
      return acc;
    }, {} as Record<string, any[]>);

    return grouped;
  }

  /**
   * Créer une nouvelle profession
   */
  async create(createProfessionDto: CreateProfessionDto) {
    // Vérifier si la clé existe déjà
    const existingKey = await this.prisma.profession.findUnique({
      where: { key: createProfessionDto.key }
    });

    if (existingKey) {
      throw new ConflictException(`Profession with key "${createProfessionDto.key}" already exists`);
    }

    // Vérifier si le nom existe déjà
    const existingName = await this.prisma.profession.findFirst({
      where: { name: createProfessionDto.name }
    });

    if (existingName) {
      throw new ConflictException(`Profession with name "${createProfessionDto.name}" already exists`);
    }

    const profession = await this.prisma.profession.create({
      data: createProfessionDto,
      include: {
        _count: {
          select: { users: true }
        }
      }
    });

    return {
      ...profession,
      user_count: profession._count.users
    };
  }

  /**
   * Mettre à jour une profession
   */
  async update(id: number, updateProfessionDto: UpdateProfessionDto) {
    // Vérifier si la profession existe
    await this.findOne(id);

    // Si on change la clé, vérifier qu'elle n'existe pas déjà
    if (updateProfessionDto.key) {
      const existingKey = await this.prisma.profession.findUnique({
        where: { key: updateProfessionDto.key }
      });

      if (existingKey && existingKey.id !== id) {
        throw new ConflictException(`Profession with key "${updateProfessionDto.key}" already exists`);
      }
    }

    // Si on change le nom, vérifier qu'il n'existe pas déjà
    if (updateProfessionDto.name) {
      const existingName = await this.prisma.profession.findFirst({
        where: {
          name: updateProfessionDto.name,
          NOT: { id }
        }
      });

      if (existingName) {
        throw new ConflictException(`Profession with name "${updateProfessionDto.name}" already exists`);
      }
    }

    const profession = await this.prisma.profession.update({
      where: { id },
      data: updateProfessionDto,
      include: {
        _count: {
          select: { users: true }
        }
      }
    });

    return {
      ...profession,
      user_count: profession._count.users
    };
  }

  /**
   * Activer/Désactiver une profession
   */
  async toggleActive(id: number) {
    const profession = await this.findOne(id);

    const updated = await this.prisma.profession.update({
      where: { id },
      data: { is_active: !profession.is_active },
      include: {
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
   * Supprimer une profession
   */
  async remove(id: number) {
    const profession = await this.findOne(id);

    // Vérifier si la profession a des utilisateurs associés
    const userCount = await this.prisma.user.count({
      where: { profession_id: id }
    });

    if (userCount > 0) {
      throw new BadRequestException(
        `Cannot delete profession #${id} because it has ${userCount} associated user(s). Deactivate it instead.`
      );
    }

    // Suppression réelle uniquement si aucun utilisateur associé
    return this.prisma.profession.delete({
      where: { id }
    });
  }

  /**
   * Désactiver une profession au lieu de la supprimer
   */
  async deactivate(id: number) {
    await this.findOne(id);

    const profession = await this.prisma.profession.update({
      where: { id },
      data: { is_active: false },
      include: {
        _count: {
          select: { users: true }
        }
      }
    });

    return {
      ...profession,
      user_count: profession._count.users
    };
  }

  /**
   * Réorganiser l'ordre des professions
   */
  async reorder(reorderDto: ReorderProfessionsDto) {
    const { professions } = reorderDto;

    // Vérifier que toutes les professions existent
    const professionIds = professions.map(p => p.id);
    const existingProfessions = await this.prisma.profession.findMany({
      where: { id: { in: professionIds } },
      select: { id: true }
    });

    if (existingProfessions.length !== professionIds.length) {
      throw new BadRequestException('One or more professions not found');
    }

    // Mettre à jour en transaction
    await this.prisma.$transaction(
      professions.map(({ id, sort_order }) =>
        this.prisma.profession.update({
          where: { id },
          data: { sort_order }
        })
      )
    );

    return this.findAll();
  }

  /**
   * Obtenir les statistiques des professions
   */
  async getStats() {
    const [total, active, inactive, withUsers, categories] = await Promise.all([
      this.prisma.profession.count(),
      this.prisma.profession.count({ where: { is_active: true } }),
      this.prisma.profession.count({ where: { is_active: false } }),
      this.prisma.profession.count({
        where: {
          users: {
            some: {}
          }
        }
      }),
      this.prisma.profession.findMany({
        where: {
          category: { not: null },
          is_active: true
        },
        select: { category: true },
        distinct: ['category']
      })
    ]);

    const professionsWithUserCount = await this.prisma.profession.findMany({
      select: {
        id: true,
        name: true,
        category: true,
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
      withUsers,
      categoryCount: categories.length,
      topProfessions: professionsWithUserCount.map(prof => ({
        id: prof.id,
        name: prof.name,
        category: prof.category,
        userCount: prof._count.users
      }))
    };
  }

  /**
   * Rechercher des professions par nom
   */
  async search(query: string) {
    const professions = await this.prisma.profession.findMany({
      where: {
        OR: [
          { name: { contains: query, mode: 'insensitive' } },
          { key: { contains: query, mode: 'insensitive' } },
          { category: { contains: query, mode: 'insensitive' } }
        ],
        is_active: true
      },
      orderBy: { name: 'asc' },
      select: {
        id: true,
        key: true,
        name: true,
        icon: true,
        category: true,
        _count: {
          select: { users: true }
        }
      },
      take: 20
    });

    return professions.map(profession => ({
      id: profession.id,
      key: profession.key,
      name: profession.name,
      icon: profession.icon,
      category: profession.category,
      user_count: profession._count.users
    }));
  }
}
