// src/reference-data/services/categories.service.ts
import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException
} from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { CreateCategoryDto } from '../dto/create-category.dto';
import { UpdateCategoryDto } from '../dto/update-category.dto';
import { ReorderCategoriesDto } from '../dto/reorder-categories.dto';

@Injectable()
export class CategoriesService {
  constructor(private prisma: PrismaService) {}

  /**
   * Récupérer toutes les catégories
   */
  async findAll(isActive?: boolean) {
    const where: any = {};
    if (isActive !== undefined) {
      where.is_active = isActive;
    }

    return this.prisma.category.findMany({
      where,
      orderBy: { sort_order: 'asc' },
      select: {
        id: true,
        key: true,
        name: true,
        description: true,
        icon: true,
        color: true,
        is_active: true,
        sort_order: true,
        created_at: true,
        updated_at: true,
        _count: {
          select: { surveys: true }
        }
      }
    });
  }

  /**
   * Récupérer une catégorie par ID
   */
  async findOne(id: number) {
    const category = await this.prisma.category.findUnique({
      where: { id },
      include: {
        _count: {
          select: { surveys: true }
        }
      }
    });

    if (!category) {
      throw new NotFoundException(`Category #${id} not found`);
    }

    return category;
  }

  /**
   * Récupérer une catégorie par clé (key)
   */
  async findByKey(key: string) {
    const category = await this.prisma.category.findUnique({
      where: { key },
      include: {
        _count: {
          select: { surveys: true }
        }
      }
    });

    if (!category) {
      throw new NotFoundException(`Category with key "${key}" not found`);
    }

    return category;
  }

  /**
   * Créer une nouvelle catégorie
   */
  async create(createCategoryDto: CreateCategoryDto) {
    // Vérifier si la clé existe déjà
    const existingKey = await this.prisma.category.findUnique({
      where: { key: createCategoryDto.key }
    });

    if (existingKey) {
      throw new ConflictException(`Category with key "${createCategoryDto.key}" already exists`);
    }

    // Vérifier si le nom existe déjà
    const existingName = await this.prisma.category.findFirst({
      where: { name: createCategoryDto.name }
    });

    if (existingName) {
      throw new ConflictException(`Category with name "${createCategoryDto.name}" already exists`);
    }

    return this.prisma.category.create({
      data: createCategoryDto,
      include: {
        _count: {
          select: { surveys: true }
        }
      }
    });
  }

  /**
   * Mettre à jour une catégorie
   */
  async update(id: number, updateCategoryDto: UpdateCategoryDto) {
    // Vérifier si la catégorie existe
    await this.findOne(id);

    // Si on change la clé, vérifier qu'elle n'existe pas déjà
    if (updateCategoryDto.key) {
      const existingKey = await this.prisma.category.findUnique({
        where: { key: updateCategoryDto.key }
      });

      if (existingKey && existingKey.id !== id) {
        throw new ConflictException(`Category with key "${updateCategoryDto.key}" already exists`);
      }
    }

    // Si on change le nom, vérifier qu'il n'existe pas déjà
    if (updateCategoryDto.name) {
      const existingName = await this.prisma.category.findFirst({
        where: {
          name: updateCategoryDto.name,
          NOT: { id }
        }
      });

      if (existingName) {
        throw new ConflictException(`Category with name "${updateCategoryDto.name}" already exists`);
      }
    }

    return this.prisma.category.update({
      where: { id },
      data: updateCategoryDto,
      include: {
        _count: {
          select: { surveys: true }
        }
      }
    });
  }

  /**
   * Activer/Désactiver une catégorie
   */
  async toggleActive(id: number) {
    const category = await this.findOne(id);

    return this.prisma.category.update({
      where: { id },
      data: { is_active: !category.is_active },
      include: {
        _count: {
          select: { surveys: true }
        }
      }
    });
  }

  /**
   * Supprimer une catégorie (soft delete via is_active)
   */
  async remove(id: number) {
    const category = await this.findOne(id);

    // Vérifier si la catégorie a des sondages associés
    const surveyCount = await this.prisma.survey.count({
      where: { category_id: id }
    });

    if (surveyCount > 0) {
      throw new BadRequestException(
        `Cannot delete category #${id} because it has ${surveyCount} associated survey(s). Deactivate it instead.`
      );
    }

    // Suppression réelle uniquement si aucun sondage associé
    return this.prisma.category.delete({
      where: { id }
    });
  }

  /**
   * Désactiver une catégorie au lieu de la supprimer
   */
  async deactivate(id: number) {
    await this.findOne(id);

    return this.prisma.category.update({
      where: { id },
      data: { is_active: false },
      include: {
        _count: {
          select: { surveys: true }
        }
      }
    });
  }

  /**
   * Réorganiser l'ordre des catégories
   */
  async reorder(reorderDto: ReorderCategoriesDto) {
    const { categories } = reorderDto;

    // Vérifier que toutes les catégories existent
    const categoryIds = categories.map(c => c.id);
    const existingCategories = await this.prisma.category.findMany({
      where: { id: { in: categoryIds } },
      select: { id: true }
    });

    if (existingCategories.length !== categoryIds.length) {
      throw new BadRequestException('One or more categories not found');
    }

    // Mettre à jour en transaction
    await this.prisma.$transaction(
      categories.map(({ id, sort_order }) =>
        this.prisma.category.update({
          where: { id },
          data: { sort_order }
        })
      )
    );

    return this.findAll();
  }

  /**
   * Obtenir les statistiques des catégories
   */
  async getStats() {
    const [total, active, inactive, withSurveys] = await Promise.all([
      this.prisma.category.count(),
      this.prisma.category.count({ where: { is_active: true } }),
      this.prisma.category.count({ where: { is_active: false } }),
      this.prisma.category.count({
        where: {
          surveys: {
            some: {}
          }
        }
      })
    ]);

    const categoriesWithSurveyCount = await this.prisma.category.findMany({
      select: {
        id: true,
        name: true,
        _count: {
          select: { surveys: true }
        }
      },
      orderBy: {
        surveys: {
          _count: 'desc'
        }
      },
      take: 10
    });

    return {
      total,
      active,
      inactive,
      withSurveys,
      topCategories: categoriesWithSurveyCount.map(cat => ({
        id: cat.id,
        name: cat.name,
        surveyCount: cat._count.surveys
      }))
    };
  }
}
