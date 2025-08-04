// ===== src/social/controllers/likes.controller.ts =====
import {
  Controller,
  Get,
  Post,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  ParseIntPipe,
  HttpCode,
  HttpStatus,
  ValidationPipe,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiParam,
  ApiQuery,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { CreateLikeDto, LikeResponseDto } from '../dto/social.dto';
import { TargetType } from '../enums/social.enums';
import { LikesService } from '../services/likes.service';

@ApiTags('Social - Likes')
@Controller('social/likes')
// @UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class LikesController {
  constructor(private readonly likesService: LikesService) {}

  /**
   * ✅ Helper pour extraire l'ID utilisateur
   */
  private extractUserId(user: any): number {
    const id = user.id || user.userId || user.sub;
    if (!id) {
      throw new Error('User ID not found in token');
    }
    return parseInt(id.toString());
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Ajouter un like',
    description: 'Liker du contenu avec attribution XP automatique'
  })
  @ApiResponse({
    status: 201,
    description: 'Like ajouté avec succès',
    type: LikeResponseDto
  })
  @ApiResponse({ status: 400, description: 'Données invalides' })
  @ApiResponse({ status: 409, description: 'Déjà liké' })
  async createLike(
    @CurrentUser() user: any, // ✅ Correction
    @Body(ValidationPipe) createLikeDto: CreateLikeDto,
  ): Promise<LikeResponseDto> {
    const userId = this.extractUserId(user); // ✅ Extraction ID
    return this.likesService.createLike(userId, createLikeDto);
  }

  @Delete(':targetType/:targetId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Retirer un like',
    description: 'Retirer son like d\'un contenu'
  })
  @ApiParam({
    name: 'targetType',
    enum: TargetType,
    description: 'Type de la cible'
  })
  @ApiParam({
    name: 'targetId',
    description: 'ID de la cible'
  })
  @ApiResponse({
    status: 200,
    description: 'Like retiré avec succès',
    type: LikeResponseDto
  })
  @ApiResponse({ status: 400, description: 'Like inexistant' })
  async removeLike(
    @CurrentUser() user: any, // ✅ Correction
    @Param('targetType') targetType: TargetType,
    @Param('targetId', ParseIntPipe) targetId: number,
  ): Promise<LikeResponseDto> {
    const userId = this.extractUserId(user); // ✅ Extraction ID
    return this.likesService.removeLike(userId, targetType, targetId);
  }

  @Post('toggle')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Toggle like/unlike',
    description: 'Basculer entre like et unlike en une seule action'
  })
  @ApiResponse({
    status: 200,
    description: 'Like basculé avec succès',
    type: LikeResponseDto
  })
  async toggleLike(
    @CurrentUser() user: any, // ✅ Correction
    @Body(ValidationPipe) createLikeDto: CreateLikeDto,
  ): Promise<LikeResponseDto> {
    const userId = this.extractUserId(user); // ✅ Extraction ID
    return this.likesService.toggleLike(userId, createLikeDto);
  }

  @Get('user')
  @ApiOperation({
    summary: 'Mes likes',
    description: 'Récupérer la liste de mes likes avec pagination'
  })
  @ApiQuery({
    name: 'targetType',
    required: false,
    enum: TargetType,
    description: 'Filtrer par type de cible'
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: 'Nombre de likes par page'
  })
  @ApiQuery({
    name: 'offset',
    required: false,
    description: 'Décalage pour pagination'
  })
  @ApiResponse({
    status: 200,
    description: 'Liste des likes de l\'utilisateur'
  })
  async getUserLikes(
    @CurrentUser() user: any, // ✅ Correction
    @Query('targetType') targetType?: TargetType,
    @Query('limit', new ParseIntPipe({ optional: true })) limit = 20,
    @Query('offset', new ParseIntPipe({ optional: true })) offset = 0,
  ): Promise<{
    likes: any[];
    total: number;
  }> {
    const userId = this.extractUserId(user); // ✅ Extraction ID
    return this.likesService.getUserLikes(userId, targetType, limit, offset);
  }

  @Get('check/:targetType/:targetId')
  @ApiOperation({
    summary: 'Vérifier si liké',
    description: 'Vérifier si l\'utilisateur a liké un contenu'
  })
  @ApiParam({
    name: 'targetType',
    enum: TargetType,
    description: 'Type de la cible'
  })
  @ApiParam({
    name: 'targetId',
    description: 'ID de la cible'
  })
  @ApiResponse({
    status: 200,
    description: 'Statut du like',
    schema: {
      type: 'object',
      properties: {
        isLiked: { type: 'boolean' }
      }
    }
  })
  async checkLikeStatus(
    @CurrentUser() user: any, // ✅ Correction
    @Param('targetType') targetType: TargetType,
    @Param('targetId', ParseIntPipe) targetId: number,
  ): Promise<{ isLiked: boolean }> {
    const userId = this.extractUserId(user); // ✅ Extraction ID
    const isLiked = await this.likesService.isLikedByUser(userId, targetType, targetId);
    return { isLiked };
  }

  @Get('stats/:targetType/:targetId')
// @UseGuards(JwtAuthGuard)  ← SUPPRIMEZ CETTE LIGNE
  @ApiOperation({
    summary: 'Statistiques des likes',
    description: 'Récupérer les statistiques de likes d\'un contenu'
  })
  @ApiParam({
    name: 'targetType',
    enum: TargetType,
    description: 'Type de la cible'
  })
  @ApiParam({
    name: 'targetId',
    description: 'ID de la cible'
  })
  @ApiResponse({
    status: 200,
    description: 'Statistiques des likes'
  })
  async getContentLikeStats(
    @Param('targetType') targetType: TargetType,
    @Param('targetId', ParseIntPipe) targetId: number,
  ): Promise<{
    likeCount: number;
    recentLikers: any[];
  }> {
    return this.likesService.getContentLikeStats(targetType, targetId);
  }



}
