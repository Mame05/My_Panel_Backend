// ===== src/social/controllers/comments.controller.ts =====
import {
  Controller,
  Get,
  Post,
  Put,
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
import { CommentsService } from '../services/comments.service';
import {
  CreateCommentDto,
  UpdateCommentDto,
  GetCommentsQueryDto,
  CommentResponseDto,
  CommentsResponseDto,
} from '../dto/social.dto';
import { TargetType } from '../enums/social.enums';

@ApiTags('Social - Commentaires')
@Controller('social/comments')
// @UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class CommentsController {
  constructor(private readonly commentsService: CommentsService) {}



  @Delete('admin/bulk')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Supprimer plusieurs commentaires (Admin)',
    description: 'Supprimer plusieurs commentaires en une seule opération'
  })
  @ApiResponse({ status: 200, description: 'Commentaires supprimés' })
  async deleteCommentsBulk(
    @Body() body: { ids: number[] },
  ): Promise<{ deleted: number; failed: number }> {
    return this.commentsService.deleteCommentsBulk(body.ids);
  }



  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Créer un commentaire',
    description: 'Créer un nouveau commentaire avec attribution XP automatique'
  })
  @ApiResponse({
    status: 201,
    description: 'Commentaire créé avec succès',
    type: CommentResponseDto
  })
  @ApiResponse({ status: 400, description: 'Données invalides' })
  @ApiResponse({ status: 404, description: 'Cible introuvable' })
  async createComment(
    @CurrentUser() user: any,
    @Body(ValidationPipe) createCommentDto: CreateCommentDto,
  ): Promise<CommentResponseDto> {
    const userId = parseInt(user.id || user.userId);
    return this.commentsService.createComment(userId, createCommentDto);
  }

  @Get(':targetType/:targetId')
  @ApiOperation({
    summary: 'Récupérer les commentaires',
    description: 'Récupérer tous les commentaires d\'une cible avec pagination'
  })
  @ApiParam({
    name: 'targetType',
    enum: TargetType,
    description: 'Type de la cible (survey, survey_analysis, user_survey)'
  })
  @ApiParam({
    name: 'targetId',
    description: 'ID de la cible'
  })
  @ApiQuery({
    name: 'sort',
    required: false,
    description: 'Ordre de tri'
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: 'Nombre de commentaires par page (max 100)'
  })
  @ApiQuery({
    name: 'offset',
    required: false,
    description: 'Décalage pour pagination'
  })
  @ApiResponse({
    status: 200,
    description: 'Liste des commentaires',
    type: CommentsResponseDto
  })
  async getComments(
    @Param('targetType') targetType: TargetType,
    @Param('targetId', ParseIntPipe) targetId: number,
    @Query(ValidationPipe) query: GetCommentsQueryDto,
    @CurrentUser() user?: any, // ✅ Changé
  ): Promise<CommentsResponseDto> {
    const userId = user ? parseInt(user.id || user.userId || user.sub) : undefined; // ✅ Extraction
    return this.commentsService.getComments(targetType, targetId, query, userId);
  }

  @Put(':id')
  @ApiOperation({
    summary: 'Modifier un commentaire',
    description: 'Modifier son propre commentaire (délai 24h)'
  })
  @ApiParam({ name: 'id', description: 'ID du commentaire' })
  @ApiResponse({
    status: 200,
    description: 'Commentaire modifié',
    type: CommentResponseDto
  })
  @ApiResponse({ status: 403, description: 'Modification interdite' })
  @ApiResponse({ status: 404, description: 'Commentaire introuvable' })
  async updateComment(
    @Param('id', ParseIntPipe) commentId: number,
    @CurrentUser() user: any,
    @Body(ValidationPipe) updateCommentDto: UpdateCommentDto,
  ): Promise<CommentResponseDto> {
    const userId = parseInt(user.id || user.userId);
    return this.commentsService.updateComment(commentId, userId, updateCommentDto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Supprimer un commentaire',
    description: 'Supprimer son propre commentaire'
  })
  @ApiParam({ name: 'id', description: 'ID du commentaire' })
  @ApiResponse({ status: 204, description: 'Commentaire supprimé' })
  @ApiResponse({ status: 403, description: 'Suppression interdite' })
  @ApiResponse({ status: 404, description: 'Commentaire introuvable' })
  async deleteComment(
    @Param('id', ParseIntPipe) commentId: number,
    @CurrentUser() user: any,
  ): Promise<void> {
    const userId = parseInt(user.id || user.userId);
    return this.commentsService.deleteComment(commentId, userId);
  }

  @Get('user/stats')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: 'Statistiques commentaires utilisateur',
    description: 'Récupérer les statistiques de commentaires de l\'utilisateur connecté'
  })
  @ApiResponse({
    status: 200,
    description: 'Statistiques utilisateur'
  })
  async getUserCommentStats(
    @CurrentUser() user: any, // ✅ Pas de ('id') ici !
  ): Promise<any> {
    // ✅ Debug - Ajoutez cette ligne temporairement
    console.log('getUserCommentStats - user object:', JSON.stringify(user, null, 2));

    // ✅ Extraction robuste de l'ID utilisateur
    let userId: number;
    if (typeof user === 'number') {
      userId = user;
    } else if (user && typeof user === 'object') {
      userId = parseInt(user.id || user.userId || user.sub);
    } else {
      throw new Error('User ID not found in token');
    }

    // ✅ Vérification que l'ID est valide
    if (!userId || isNaN(userId)) {
      throw new Error('Invalid user ID');
    }

    console.log('getUserCommentStats - extracted userId:', userId);
    return this.commentsService.getUserCommentStats(userId);
  }




  @Delete('admin/:id')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Supprimer un commentaire (Admin)',
    description: 'Supprimer un commentaire en tant qu\'administrateur'
  })
  @ApiParam({ name: 'id', description: 'ID du commentaire' })
  @ApiResponse({ status: 204, description: 'Commentaire supprimé' })
  @ApiResponse({ status: 404, description: 'Commentaire introuvable' })
  async deleteCommentAdmin(
    @Param('id', ParseIntPipe) commentId: number,
  ): Promise<void> {
    return this.commentsService.deleteCommentAdmin(commentId);
  }





}



