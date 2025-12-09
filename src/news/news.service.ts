// ================================================================
// NEWS SERVICE - VERSION COMPLÈTE AVEC ADMIN
// src/news/news.service.ts
// ================================================================

import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateNewsDto, UpdateNewsDto, NewsQueryDto, NewsStatus } from './dto';

@Injectable()
export class NewsService {
  constructor(private prisma: PrismaService) {}

  // ================================================================
  // HELPERS - SLUG GENERATION
  // ================================================================

  /**
   * Générer un slug à partir du titre
   */
  private generateSlug(title: string): string {
    return title
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '') // Supprimer les accents
      .replace(/[^a-z0-9\s-]/g, '')    // Garder uniquement lettres, chiffres, espaces, tirets
      .replace(/\s+/g, '-')            // Remplacer espaces par tirets
      .replace(/-+/g, '-')             // Éviter les tirets multiples
      .substring(0, 200);              // Limiter la longueur
  }

  /**
   * Générer un slug unique pour un tenant
   */
  private async generateUniqueSlug(tenantId: number, title: string, excludeId?: number): Promise<string> {
    const baseSlug = this.generateSlug(title);
    let slug = baseSlug;
    let counter = 1;

    while (true) {
      const existing = await this.prisma.newsArticle.findFirst({
        where: {
          tenant_id: tenantId,
          slug,
          ...(excludeId ? { NOT: { id: excludeId } } : {}),
        },
      });

      if (!existing) break;

      slug = `${baseSlug}-${counter}`;
      counter++;
    }

    return slug;
  }

  // ================================================================
  // ADMIN - STATISTIQUES
  // ================================================================

  /**
   * Récupérer les statistiques pour le dashboard admin
   */
  async getStats(tenantId: number) {
    const [
      totalArticles,
      publishedCount,
      draftCount,
      archivedCount,
      featuredCount,
      totalViews,
      totalLikes,
      totalComments,
      totalShares,
      recentArticles,
      topArticles,
      categoriesStats
    ] = await Promise.all([
      // Compteurs par statut
      this.prisma.newsArticle.count({ where: { tenant_id: tenantId } }),
      this.prisma.newsArticle.count({ where: { tenant_id: tenantId, status: 'published' } }),
      this.prisma.newsArticle.count({ where: { tenant_id: tenantId, status: 'draft' } }),
      this.prisma.newsArticle.count({ where: { tenant_id: tenantId, status: 'archived' } }),
      this.prisma.newsArticle.count({ where: { tenant_id: tenantId, featured: true } }),

      // Totaux engagement
      this.prisma.newsArticle.aggregate({
        where: { tenant_id: tenantId },
        _sum: { view_count: true }
      }),
      this.prisma.newsArticle.aggregate({
        where: { tenant_id: tenantId },
        _sum: { like_count: true }
      }),
      this.prisma.newsArticle.aggregate({
        where: { tenant_id: tenantId },
        _sum: { comment_count: true }
      }),
      this.prisma.newsArticle.aggregate({
        where: { tenant_id: tenantId },
        _sum: { share_count: true }
      }),

      // Articles récents
      this.prisma.newsArticle.findMany({
        where: { tenant_id: tenantId },
        orderBy: { created_at: 'desc' },
        take: 5,
        include: {
          creator: {
            select: { id: true, firstname: true, lastname: true, avatar_url: true }
          }
        }
      }),

      // Top articles (plus vus)
      this.prisma.newsArticle.findMany({
        where: { tenant_id: tenantId, status: 'published' },
        orderBy: { view_count: 'desc' },
        take: 5,
        include: {
          creator: {
            select: { id: true, firstname: true, lastname: true, avatar_url: true }
          }
        }
      }),

      // Stats par catégorie
      this.prisma.newsArticle.groupBy({
        by: ['category'],
        where: { tenant_id: tenantId, category: { not: null } },
        _count: true,
        _sum: { view_count: true, like_count: true }
      })
    ]);

    // Calculs supplémentaires
    const avgViewsPerArticle = totalArticles > 0
      ? Math.round((totalViews._sum.view_count || 0) / totalArticles)
      : 0;

    const publishRate = totalArticles > 0
      ? Math.round((publishedCount / totalArticles) * 100)
      : 0;

    return {
      total: totalArticles,
      byStatus: {
        published: publishedCount,
        draft: draftCount,
        archived: archivedCount
      },
      featured: featuredCount,
      engagement: {
        totalViews: totalViews._sum.view_count || 0,
        totalLikes: totalLikes._sum.like_count || 0,
        totalComments: totalComments._sum.comment_count || 0,
        totalShares: totalShares._sum.share_count || 0,
        avgViewsPerArticle
      },
      rates: {
        publishRate
      },
      recentArticles: recentArticles.map(a => this.formatArticle(a)),
      topArticles: topArticles.map(a => this.formatArticle(a)),
      byCategory: categoriesStats
        .filter(c => c.category)
        .map(c => ({
          category: c.category,
          count: c._count,
          views: c._sum.view_count || 0,
          likes: c._sum.like_count || 0
        }))
        .sort((a, b) => b.count - a.count)
    };
  }

  /**
   * Statistiques de tendances (7 derniers jours)
   */
  async getTrends(tenantId: number, days = 7) {
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    const articles = await this.prisma.newsArticle.findMany({
      where: {
        tenant_id: tenantId,
        created_at: { gte: startDate }
      },
      select: {
        id: true,
        created_at: true,
        status: true,
        view_count: true,
        like_count: true
      }
    });

    // Grouper par jour
    const dailyStats: Record<string, { articles: number; views: number; likes: number }> = {};

    for (let i = 0; i < days; i++) {
      const date = new Date();
      date.setDate(date.getDate() - i);
      const key = date.toISOString().split('T')[0];
      dailyStats[key] = { articles: 0, views: 0, likes: 0 };
    }

    articles.forEach(article => {
      const key = article.created_at.toISOString().split('T')[0];
      if (dailyStats[key]) {
        dailyStats[key].articles++;
        dailyStats[key].views += article.view_count;
        dailyStats[key].likes += article.like_count;
      }
    });

    return Object.entries(dailyStats)
      .map(([date, stats]) => ({ date, ...stats }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }

  // ================================================================
  // CRUD - CREATE
  // ================================================================

  /**
   * Créer un nouvel article
   */
  async create(tenantId: number, userId: number, dto: CreateNewsDto) {
    // Générer le slug si non fourni
    const slug = dto.slug || await this.generateUniqueSlug(tenantId, dto.title);

    // Vérifier l'unicité du slug
    const existingSlug = await this.prisma.newsArticle.findUnique({
      where: { tenant_id_slug: { tenant_id: tenantId, slug } },
    });

    if (existingSlug) {
      throw new ConflictException(`Un article avec le slug "${slug}" existe déjà`);
    }

    const article = await this.prisma.newsArticle.create({
      data: {
        tenant_id: tenantId,
        created_by: userId,
        title: dto.title,
        slug,
        excerpt: dto.excerpt,
        content: dto.content,
        cover_image_url: dto.cover_image_url,
        cover_image_public_id: dto.cover_image_public_id,
        category: dto.category,
        tags: dto.tags || [],
        status: dto.status || NewsStatus.DRAFT,
        featured: dto.featured || false,
        published_at: dto.status === NewsStatus.PUBLISHED ? new Date() : null,
      },
      include: {
        creator: {
          select: {
            id: true,
            firstname: true,
            lastname: true,
            avatar_url: true,
          },
        },
      },
    });

    return this.formatArticle(article);
  }

  // ================================================================
  // CRUD - READ
  // ================================================================

  /**
   * Récupérer tous les articles (avec filtres et pagination)
   */
  async findAll(tenantId: number, query: NewsQueryDto, isAdmin = false) {
    const {
      page = 1,
      limit = 10,
      category,
      status,
      featured,
      search,
      sortBy = 'published_at',
      sortOrder = 'desc',
      authorId,
      dateFrom,
      dateTo
    } = query;

    const skip = (page - 1) * limit;

    // Construire les conditions WHERE
    const where: Prisma.NewsArticleWhereInput = {
      tenant_id: tenantId,
    };

    // Les non-admins ne voient que les articles publiés
    if (!isAdmin) {
      where.status = NewsStatus.PUBLISHED;
      where.published_at = { lte: new Date() };
    } else if (status) {
      where.status = status;
    }

    if (category) {
      where.category = category;
    }

    if (featured !== undefined) {
      where.featured = featured;
    }

    // Filtre par auteur (admin only)
    if (isAdmin && authorId) {
      where.created_by = authorId;
    }

    // Filtre par date (admin only)
    if (isAdmin && (dateFrom || dateTo)) {
      where.created_at = {};
      if (dateFrom) {
        where.created_at.gte = new Date(dateFrom);
      }
      if (dateTo) {
        where.created_at.lte = new Date(dateTo);
      }
    }

    if (search) {
      where.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { content: { contains: search, mode: 'insensitive' } },
        { excerpt: { contains: search, mode: 'insensitive' } },
        { category: { contains: search, mode: 'insensitive' } },
      ];
    }

    // Construire le ORDER BY
    const orderBy: Prisma.NewsArticleOrderByWithRelationInput = {};
    const validSortFields = ['published_at', 'created_at', 'updated_at', 'title', 'view_count', 'like_count', 'comment_count'];
    const field = validSortFields.includes(sortBy) ? sortBy : 'published_at';
    (orderBy as any)[field] = sortOrder;

    // Exécuter les requêtes
    const [articles, total] = await Promise.all([
      this.prisma.newsArticle.findMany({
        where,
        skip,
        take: limit,
        orderBy,
        include: {
          creator: {
            select: {
              id: true,
              firstname: true,
              lastname: true,
              avatar_url: true,
            },
          },
        },
      }),
      this.prisma.newsArticle.count({ where }),
    ]);

    // Compteurs par statut pour l'admin
    let statusCounts: { published: number; draft: number; archived: number } | null = null;
    if (isAdmin) {
      const [publishedCount, draftCount, archivedCount] = await Promise.all([
        this.prisma.newsArticle.count({ where: { tenant_id: tenantId, status: 'published' } }),
        this.prisma.newsArticle.count({ where: { tenant_id: tenantId, status: 'draft' } }),
        this.prisma.newsArticle.count({ where: { tenant_id: tenantId, status: 'archived' } }),
      ]);
      statusCounts = { published: publishedCount, draft: draftCount, archived: archivedCount };
    }

    return {
      data: articles.map(article => this.formatArticle(article)),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
        hasNext: page * limit < total,
        hasPrev: page > 1,
        ...(statusCounts ? { statusCounts } : {})
      },
    };
  }

  /**
   * Récupérer un article par son ID
   */
  async findById(tenantId: number, id: number, isAdmin = false) {
    const article = await this.prisma.newsArticle.findFirst({
      where: {
        id,
        tenant_id: tenantId,
        ...(!isAdmin ? { status: NewsStatus.PUBLISHED } : {}),
      },
      include: {
        creator: {
          select: {
            id: true,
            firstname: true,
            lastname: true,
            avatar_url: true,
          },
        },
      },
    });

    if (!article) {
      throw new NotFoundException('Article non trouvé');
    }

    return this.formatArticle(article);
  }

  /**
   * Récupérer un article par son slug
   */
  async findBySlug(tenantId: number, slug: string, isAdmin = false) {
    const article = await this.prisma.newsArticle.findFirst({
      where: {
        tenant_id: tenantId,
        slug,
        ...(!isAdmin ? { status: NewsStatus.PUBLISHED } : {}),
      },
      include: {
        creator: {
          select: {
            id: true,
            firstname: true,
            lastname: true,
            avatar_url: true,
          },
        },
      },
    });

    if (!article) {
      throw new NotFoundException('Article non trouvé');
    }

    return this.formatArticle(article);
  }

  // ================================================================
  // CRUD - UPDATE
  // ================================================================

  /**
   * Mettre à jour un article
   */
  async update(tenantId: number, id: number, dto: UpdateNewsDto) {
    // Vérifier que l'article existe
    const existing = await this.prisma.newsArticle.findFirst({
      where: { id, tenant_id: tenantId },
    });

    if (!existing) {
      throw new NotFoundException('Article non trouvé');
    }

    // Gérer le slug si le titre change
    let slug = existing.slug;
    if (dto.title && dto.title !== existing.title) {
      slug = dto.slug || await this.generateUniqueSlug(tenantId, dto.title, id);
    } else if (dto.slug && dto.slug !== existing.slug) {
      // Vérifier l'unicité du nouveau slug
      const existingSlug = await this.prisma.newsArticle.findFirst({
        where: {
          tenant_id: tenantId,
          slug: dto.slug,
          NOT: { id },
        },
      });

      if (existingSlug) {
        throw new ConflictException(`Un article avec le slug "${dto.slug}" existe déjà`);
      }
      slug = dto.slug;
    }

    // Gérer la date de publication
    let published_at = existing.published_at;
    if (dto.status === NewsStatus.PUBLISHED && !existing.published_at) {
      published_at = new Date();
    }

    const article = await this.prisma.newsArticle.update({
      where: { id },
      data: {
        title: dto.title,
        slug,
        excerpt: dto.excerpt,
        content: dto.content,
        cover_image_url: dto.cover_image_url,
        cover_image_public_id: dto.cover_image_public_id,
        category: dto.category,
        tags: dto.tags,
        status: dto.status,
        featured: dto.featured,
        published_at,
      },
      include: {
        creator: {
          select: {
            id: true,
            firstname: true,
            lastname: true,
            avatar_url: true,
          },
        },
      },
    });

    return this.formatArticle(article);
  }

  /**
   * Publier un article
   */
  async publish(tenantId: number, id: number) {
    const existing = await this.prisma.newsArticle.findFirst({
      where: { id, tenant_id: tenantId },
    });

    if (!existing) {
      throw new NotFoundException('Article non trouvé');
    }

    if (existing.status === NewsStatus.PUBLISHED) {
      throw new BadRequestException('L\'article est déjà publié');
    }

    const article = await this.prisma.newsArticle.update({
      where: { id },
      data: {
        status: NewsStatus.PUBLISHED,
        published_at: existing.published_at || new Date(),
      },
      include: {
        creator: {
          select: { id: true, firstname: true, lastname: true, avatar_url: true }
        }
      }
    });

    return this.formatArticle(article);
  }

  /**
   * Dépublier un article (retour en brouillon)
   */
  async unpublish(tenantId: number, id: number) {
    const existing = await this.prisma.newsArticle.findFirst({
      where: { id, tenant_id: tenantId },
    });

    if (!existing) {
      throw new NotFoundException('Article non trouvé');
    }

    const article = await this.prisma.newsArticle.update({
      where: { id },
      data: {
        status: NewsStatus.DRAFT,
      },
      include: {
        creator: {
          select: { id: true, firstname: true, lastname: true, avatar_url: true }
        }
      }
    });

    return this.formatArticle(article);
  }

  /**
   * Archiver un article
   */
  async archive(tenantId: number, id: number) {
    const existing = await this.prisma.newsArticle.findFirst({
      where: { id, tenant_id: tenantId },
    });

    if (!existing) {
      throw new NotFoundException('Article non trouvé');
    }

    const article = await this.prisma.newsArticle.update({
      where: { id },
      data: {
        status: NewsStatus.ARCHIVED,
      },
      include: {
        creator: {
          select: { id: true, firstname: true, lastname: true, avatar_url: true }
        }
      }
    });

    return this.formatArticle(article);
  }

  /**
   * Toggle featured status
   */
  async toggleFeatured(tenantId: number, id: number) {
    const existing = await this.prisma.newsArticle.findFirst({
      where: { id, tenant_id: tenantId },
    });

    if (!existing) {
      throw new NotFoundException('Article non trouvé');
    }

    const article = await this.prisma.newsArticle.update({
      where: { id },
      data: {
        featured: !existing.featured,
      },
      include: {
        creator: {
          select: { id: true, firstname: true, lastname: true, avatar_url: true }
        }
      }
    });

    return this.formatArticle(article);
  }

  // ================================================================
  // CRUD - DELETE
  // ================================================================

  /**
   * Supprimer un article
   */
  async delete(tenantId: number, id: number) {
    const existing = await this.prisma.newsArticle.findFirst({
      where: { id, tenant_id: tenantId },
    });

    if (!existing) {
      throw new NotFoundException('Article non trouvé');
    }

    await this.prisma.newsArticle.delete({ where: { id } });

    return { message: 'Article supprimé avec succès', id };
  }

  /**
   * Suppression en masse
   */
  async bulkDelete(tenantId: number, ids: number[]) {
    const result = await this.prisma.newsArticle.deleteMany({
      where: {
        id: { in: ids },
        tenant_id: tenantId
      }
    });

    return {
      message: `${result.count} article(s) supprimé(s)`,
      deletedCount: result.count
    };
  }

  // ================================================================
  // DUPLICATE
  // ================================================================

  /**
   * Dupliquer un article
   */
  async duplicate(tenantId: number, id: number, userId: number) {
    const original = await this.prisma.newsArticle.findFirst({
      where: { id, tenant_id: tenantId },
    });

    if (!original) {
      throw new NotFoundException('Article non trouvé');
    }

    const newSlug = await this.generateUniqueSlug(tenantId, `${original.title} (copie)`);

    const duplicate = await this.prisma.newsArticle.create({
      data: {
        tenant_id: tenantId,
        created_by: userId,
        title: `${original.title} (copie)`,
        slug: newSlug,
        excerpt: original.excerpt,
        content: original.content,
        cover_image_url: original.cover_image_url,
        cover_image_public_id: original.cover_image_public_id,
        category: original.category,
        tags: original.tags,
        status: NewsStatus.DRAFT, // Toujours en brouillon
        featured: false,
      },
      include: {
        creator: {
          select: { id: true, firstname: true, lastname: true, avatar_url: true }
        }
      }
    });

    return this.formatArticle(duplicate);
  }

  // ================================================================
  // BULK ACTIONS
  // ================================================================

  /**
   * Publier plusieurs articles
   */
  async bulkPublish(tenantId: number, ids: number[]) {
    const result = await this.prisma.newsArticle.updateMany({
      where: {
        id: { in: ids },
        tenant_id: tenantId,
        status: { not: NewsStatus.PUBLISHED }
      },
      data: {
        status: NewsStatus.PUBLISHED,
        published_at: new Date()
      }
    });

    return {
      message: `${result.count} article(s) publié(s)`,
      updatedCount: result.count
    };
  }

  /**
   * Archiver plusieurs articles
   */
  async bulkArchive(tenantId: number, ids: number[]) {
    const result = await this.prisma.newsArticle.updateMany({
      where: {
        id: { in: ids },
        tenant_id: tenantId
      },
      data: {
        status: NewsStatus.ARCHIVED
      }
    });

    return {
      message: `${result.count} article(s) archivé(s)`,
      updatedCount: result.count
    };
  }

  // ================================================================
  // INTERACTIONS
  // ================================================================

  /**
   * Incrémenter le compteur de vues
   */
  async incrementViews(tenantId: number, id: number) {
    const article = await this.prisma.newsArticle.findFirst({
      where: { id, tenant_id: tenantId, status: NewsStatus.PUBLISHED },
    });

    if (!article) {
      throw new NotFoundException('Article non trouvé');
    }

    await this.prisma.newsArticle.update({
      where: { id },
      data: { view_count: { increment: 1 } },
    });

    return { view_count: article.view_count + 1 };
  }

  /**
   * Liker un article
   */
  async likeArticle(tenantId: number, articleId: number, userId: number) {
    // Vérifier que l'article existe
    const article = await this.prisma.newsArticle.findFirst({
      where: { id: articleId, tenant_id: tenantId, status: NewsStatus.PUBLISHED },
    });

    if (!article) {
      throw new NotFoundException('Article non trouvé');
    }

    // Vérifier si déjà liké
    const existingLike = await this.prisma.like.findUnique({
      where: {
        user_id_target_type_target_id: {
          user_id: userId,
          target_type: 'news',
          target_id: articleId,
        },
      },
    });

    if (existingLike) {
      // Unlike
      await this.prisma.like.delete({
        where: { id: existingLike.id },
      });

      await this.prisma.newsArticle.update({
        where: { id: articleId },
        data: { like_count: { decrement: 1 } },
      });

      return { liked: false, like_count: article.like_count - 1 };
    } else {
      // Like
      await this.prisma.like.create({
        data: {
          user_id: userId,
          tenant_id: tenantId,
          target_type: 'news',
          target_id: articleId,
        },
      });

      await this.prisma.newsArticle.update({
        where: { id: articleId },
        data: { like_count: { increment: 1 } },
      });

      return { liked: true, like_count: article.like_count + 1 };
    }
  }

  /**
   * Vérifier si un utilisateur a liké un article
   */
  async hasUserLiked(userId: number, articleId: number): Promise<boolean> {
    const like = await this.prisma.like.findUnique({
      where: {
        user_id_target_type_target_id: {
          user_id: userId,
          target_type: 'news',
          target_id: articleId,
        },
      },
    });

    return !!like;
  }

  // ================================================================
  // HELPERS
  // ================================================================

  /**
   * Récupérer les articles mis en avant
   */
  async getFeatured(tenantId: number, limit = 5) {
    const articles = await this.prisma.newsArticle.findMany({
      where: {
        tenant_id: tenantId,
        status: NewsStatus.PUBLISHED,
        featured: true,
        published_at: { lte: new Date() },
      },
      take: limit,
      orderBy: { published_at: 'desc' },
      include: {
        creator: {
          select: {
            id: true,
            firstname: true,
            lastname: true,
            avatar_url: true,
          },
        },
      },
    });

    return articles.map(article => this.formatArticle(article));
  }

  /**
   * Récupérer les catégories existantes
   */
  async getCategories(tenantId: number) {
    const result = await this.prisma.newsArticle.groupBy({
      by: ['category'],
      where: {
        tenant_id: tenantId,
        category: { not: null },
      },
      _count: true,
    });

    return result
      .filter(r => r.category)
      .map(r => ({
        name: r.category,
        count: r._count,
      }))
      .sort((a, b) => b.count - a.count);
  }

  /**
   * Récupérer les auteurs (pour filtres admin)
   */
  async getAuthors(tenantId: number) {
    const articles = await this.prisma.newsArticle.findMany({
      where: { tenant_id: tenantId },
      select: {
        created_by: true,
        creator: {
          select: {
            id: true,
            firstname: true,
            lastname: true,
            avatar_url: true
          }
        }
      },
      distinct: ['created_by']
    });

    return articles.map(a => ({
      id: a.creator.id,
      name: `${a.creator.firstname} ${a.creator.lastname}`.trim(),
      avatar: a.creator.avatar_url
    }));
  }

  /**
   * Formater un article pour la réponse API
   */
  private formatArticle(article: any) {
    return {
      id: article.id,
      tenantId: article.tenant_id,
      title: article.title,
      slug: article.slug,
      excerpt: article.excerpt,
      content: article.content,
      coverImage: {
        url: article.cover_image_url,
        publicId: article.cover_image_public_id,
      },
      category: article.category,
      tags: article.tags || [],
      status: article.status,
      featured: article.featured,
      stats: {
        views: article.view_count || 0,
        likes: article.like_count || 0,
        comments: article.comment_count || 0,
        shares: article.share_count || 0,
      },
      author: article.creator ? {
        id: article.creator.id,
        name: `${article.creator.firstname} ${article.creator.lastname}`.trim(),
        avatar: article.creator.avatar_url,
      } : null,
      publishedAt: article.published_at,
      createdAt: article.created_at,
      updatedAt: article.updated_at,
    };
  }
}
