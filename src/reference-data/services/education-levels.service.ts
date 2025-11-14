// src/reference-data/services/education-levels.service.ts
import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException
} from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { CreateEducationLevelDto } from '../dto/create-education-level.dto';
import { UpdateEducationLevelDto } from '../dto/update-education-level.dto';
import { ReorderEducationLevelsDto } from '../dto/reorder-education-levels.dto';

@Injectable()
export class EducationLevelsService {
  constructor(private prisma: PrismaService) {}

  /**
   * Récupérer tous les niveaux d'éducation
   */
  async findAll(isActive?: boolean) {
    const where: any = {};
    if (isActive !== undefined) {
      where.is_active = isActive;
    }

    const levels = await this.prisma.educationLevel.findMany({
      where,
      orderBy: [
        { level: 'asc' },
        { sort_order: 'asc' }
      ],
      select: {
        id: true,
        key: true,
        name: true,
        level: true,
        icon: true,
        is_active: true,
        sort_order: true,
        created_at: true,
        updated_at: true,
        _count: {
          select: { users: true }
        }
      }
    });

    return levels.map(level => ({
      id: level.id,
      key: level.key,
      name: level.name,
      level: level.level,
      icon: level.icon,
      is_active: level.is_active,
      sort_order: level.sort_order,
      created_at: level.created_at,
      updated_at: level.updated_at,
      user_count: level._count.users
    }));
  }

  /**
   * Récupérer un niveau d'éducation par ID
   */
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
      user_count: level._count.users
    };
  }

  /**
   * Récupérer un niveau d'éducation par clé (key)
   */
  async findByKey(key: string) {
    const level = await this.prisma.educationLevel.findUnique({
      where: { key },
      include: {
        _count: {
          select: { users: true }
        }
      }
    });

    if (!level) {
      throw new NotFoundException(`Education level with key "${key}" not found`);
    }

    return {
      ...level,
      user_count: level._count.users
    };
  }

  /**
   * Récupérer un niveau d'éducation par ordre (level)
   */
  async findByLevel(level: number) {
    const educationLevel = await this.prisma.educationLevel.findFirst({
      where: { level },
      include: {
        _count: {
          select: { users: true }
        }
      }
    });

    if (!educationLevel) {
      throw new NotFoundException(`Education level with level ${level} not found`);
    }

    return {
      ...educationLevel,
      user_count: educationLevel._count.users
    };
  }

  /**
   * Créer un nouveau niveau d'éducation
   */
  async create(createEducationLevelDto: CreateEducationLevelDto) {
    // Vérifier si la clé existe déjà
    const existingKey = await this.prisma.educationLevel.findUnique({
      where: { key: createEducationLevelDto.key }
    });

    if (existingKey) {
      throw new ConflictException(`Education level with key "${createEducationLevelDto.key}" already exists`);
    }

    // Vérifier si le nom existe déjà
    const existingName = await this.prisma.educationLevel.findFirst({
      where: { name: createEducationLevelDto.name }
    });

    if (existingName) {
      throw new ConflictException(`Education level with name "${createEducationLevelDto.name}" already exists`);
    }

    // Vérifier si le niveau existe déjà
    const existingLevel = await this.prisma.educationLevel.findFirst({
      where: { level: createEducationLevelDto.level }
    });

    if (existingLevel) {
      throw new ConflictException(`Education level with level ${createEducationLevelDto.level} already exists`);
    }

    const level = await this.prisma.educationLevel.create({
      data: createEducationLevelDto,
      include: {
        _count: {
          select: { users: true }
        }
      }
    });

    return {
      ...level,
      user_count: level._count.users
    };
  }

  /**
   * Mettre à jour un niveau d'éducation
   */
  async update(id: number, updateEducationLevelDto: UpdateEducationLevelDto) {
    // Vérifier si le niveau d'éducation existe
    await this.findOne(id);

    // Si on change la clé, vérifier qu'elle n'existe pas déjà
    if (updateEducationLevelDto.key) {
      const existingKey = await this.prisma.educationLevel.findUnique({
        where: { key: updateEducationLevelDto.key }
      });

      if (existingKey && existingKey.id !== id) {
        throw new ConflictException(`Education level with key "${updateEducationLevelDto.key}" already exists`);
      }
    }

    // Si on change le nom, vérifier qu'il n'existe pas déjà
    if (updateEducationLevelDto.name) {
      const existingName = await this.prisma.educationLevel.findFirst({
        where: {
          name: updateEducationLevelDto.name,
          NOT: { id }
        }
      });

      if (existingName) {
        throw new ConflictException(`Education level with name "${updateEducationLevelDto.name}" already exists`);
      }
    }

    // Si on change le niveau, vérifier qu'il n'existe pas déjà
    if (updateEducationLevelDto.level !== undefined) {
      const existingLevel = await this.prisma.educationLevel.findFirst({
        where: {
          level: updateEducationLevelDto.level,
          NOT: { id }
        }
      });

      if (existingLevel) {
        throw new ConflictException(`Education level with level ${updateEducationLevelDto.level} already exists`);
      }
    }

    const level = await this.prisma.educationLevel.update({
      where: { id },
      data: updateEducationLevelDto,
      include: {
        _count: {
          select: { users: true }
        }
      }
    });

    return {
      ...level,
      user_count: level._count.users
    };
  }

  /**
   * Activer/Désactiver un niveau d'éducation
   */
  async toggleActive(id: number) {
    const level = await this.findOne(id);

    const updated = await this.prisma.educationLevel.update({
      where: { id },
      data: { is_active: !level.is_active },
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
   * Supprimer un niveau d'éducation
   */
  async remove(id: number) {
    const level = await this.findOne(id);

    // Vérifier si le niveau d'éducation a des utilisateurs associés
    const userCount = await this.prisma.user.count({
      where: { education_level_id: id }
    });

    if (userCount > 0) {
      throw new BadRequestException(
        `Cannot delete education level #${id} because it has ${userCount} associated user(s). Deactivate it instead.`
      );
    }

    // Suppression réelle uniquement si aucun utilisateur associé
    return this.prisma.educationLevel.delete({
      where: { id }
    });
  }

  /**
   * Désactiver un niveau d'éducation au lieu de le supprimer
   */
  async deactivate(id: number) {
    await this.findOne(id);

    const level = await this.prisma.educationLevel.update({
      where: { id },
      data: { is_active: false },
      include: {
        _count: {
          select: { users: true }
        }
      }
    });

    return {
      ...level,
      user_count: level._count.users
    };
  }

  /**
   * Réorganiser les niveaux d'éducation
   */
  async reorder(reorderDto: ReorderEducationLevelsDto) {
    const { levels } = reorderDto;

    // Vérifier que tous les niveaux d'éducation existent
    const levelIds = levels.map(l => l.id);
    const existingLevels = await this.prisma.educationLevel.findMany({
      where: { id: { in: levelIds } },
      select: { id: true }
    });

    if (existingLevels.length !== levelIds.length) {
      throw new BadRequestException('One or more education levels not found');
    }

    // Vérifier qu'il n'y a pas de doublons dans les niveaux
    const levelNumbers = levels.map(l => l.level);
    const uniqueLevels = new Set(levelNumbers);
    if (uniqueLevels.size !== levelNumbers.length) {
      throw new BadRequestException('Duplicate level numbers detected');
    }

    // Mettre à jour en transaction
    await this.prisma.$transaction(
      levels.map(({ id, level, sort_order }) =>
        this.prisma.educationLevel.update({
          where: { id },
          data: {
            level,
            sort_order
          }
        })
      )
    );

    return this.findAll();
  }

  /**
   * Obtenir les statistiques des niveaux d'éducation
   */
  async getStats() {
    const [total, active, inactive, withUsers] = await Promise.all([
      this.prisma.educationLevel.count(),
      this.prisma.educationLevel.count({ where: { is_active: true } }),
      this.prisma.educationLevel.count({ where: { is_active: false } }),
      this.prisma.educationLevel.count({
        where: {
          users: {
            some: {}
          }
        }
      })
    ]);

    const levelsWithUserCount = await this.prisma.educationLevel.findMany({
      select: {
        id: true,
        name: true,
        level: true,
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

    // Distribution par niveau
    const distribution = await this.prisma.educationLevel.findMany({
      where: { is_active: true },
      select: {
        id: true,
        name: true,
        level: true,
        _count: {
          select: { users: true }
        }
      },
      orderBy: { level: 'asc' }
    });

    return {
      total,
      active,
      inactive,
      withUsers,
      topLevels: levelsWithUserCount.map(level => ({
        id: level.id,
        name: level.name,
        level: level.level,
        userCount: level._count.users
      })),
      distribution: distribution.map(level => ({
        id: level.id,
        name: level.name,
        level: level.level,
        userCount: level._count.users,
        percentage: total > 0 ? ((level._count.users / total) * 100).toFixed(2) : 0
      }))
    };
  }

  /**
   * Rechercher des niveaux d'éducation par nom
   */
  async search(query: string) {
    const levels = await this.prisma.educationLevel.findMany({
      where: {
        OR: [
          { name: { contains: query, mode: 'insensitive' } },
          { key: { contains: query, mode: 'insensitive' } }
        ],
        is_active: true
      },
      orderBy: { level: 'asc' },
      select: {
        id: true,
        key: true,
        name: true,
        level: true,
        icon: true,
        _count: {
          select: { users: true }
        }
      }
    });

    return levels.map(level => ({
      id: level.id,
      key: level.key,
      name: level.name,
      level: level.level,
      icon: level.icon,
      user_count: level._count.users
    }));
  }
}
