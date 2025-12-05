import {
  IsInt,
  IsString,
  IsOptional,
  IsEnum,
  IsArray,
  IsBoolean,
  Min,
  Max,
  MinLength,
  MaxLength,
  ArrayMinSize,
  ArrayMaxSize
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';

// ================================================================
// ENUMS
// ================================================================

export enum AnalysisMode {
  AUTO = 'auto',
  MANUAL = 'manual'
}

export enum InsightType {
  SIMPLE = 'simple',
  COMPARATIVE = 'comparative',
  SORTED = 'sorted',
  STATISTICAL = 'statistical',
  TREND = 'trend'
}

export enum CommentStyle {
  SERIOUS = 'serious',
  FUN = 'fun',
  NEUTRAL = 'neutral',
  MOTIVATING = 'motivating',
  CRITICAL = 'critical'
}

export enum CrossVariable {
  NONE = 'none',
  GENDER = 'gender',
  COUNTRY = 'country',
  AGE = 'age',
  REGION = 'region',
  EDUCATION = 'education',
  PROFESSION = 'profession',
  PERIODICITY = 'periodicity'
}

export enum AnalysisSortBy {
  RECENT = 'recent',
  POPULAR = 'popular',
  TRENDING = 'trending',
  VIEWS = 'views'
}

// ================================================================
// GENERATION DTOs
// ================================================================

export class GenerateAnalysisDto {
  @ApiProperty({
    description: 'ID du sondage à analyser',
    example: 123,
    type: Number
  })
  @IsInt({ message: 'L\'ID du sondage doit être un nombre entier' })
  @Type(() => Number)
  surveyId: number;

  @ApiProperty({
    enum: AnalysisMode,
    default: AnalysisMode.AUTO,
    description: `Mode de génération des analyses:

- **auto**: Sélection automatique des meilleures questions, génération intelligente avec styles variés
- **manual**: Contrôle total sur les questions, type d'insight, style et variable de croisement`,
    example: AnalysisMode.AUTO
  })
  @IsEnum(AnalysisMode, {
    message: 'Le mode doit être "auto" ou "manual"'
  })
  mode: AnalysisMode = AnalysisMode.AUTO;

  // ========== Mode Manuel ==========

  @ApiPropertyOptional({
    type: [String],  // ✅ CHANGÉ: String au lieu de Number
    description: `Names des questions à analyser (mode manuel uniquement).

⚠️ IMPORTANT: Utilisez les "name" des questions SurveyJS (strings), pas des IDs numériques.

Exemples: ["satisfaction", "age_group", "preferred_features"]

Obligatoire en mode manuel. Ignoré en mode auto.`,
    example: ["satisfaction", "age_group", "preferred_features"],  // ✅ CHANGÉ
    isArray: true,
    minItems: 1,
    maxItems: 10
  })
  @IsOptional()
  @IsArray({ message: 'questionIds doit être un tableau' })
  @ArrayMinSize(1, { message: 'Au moins une question doit être sélectionnée' })
  @ArrayMaxSize(10, { message: 'Maximum 10 questions peuvent être analysées' })
  @IsString({ each: true, message: 'Chaque question doit être identifiée par son "name" (string)' })  // ✅ CHANGÉ
  questionIds?: string[];  // ✅ CHANGÉ: string[] au lieu de number[]

  @ApiPropertyOptional({
    enum: InsightType,
    description: `Type d'insight à générer (mode manuel uniquement):

- **simple**: Aperçu concis et direct des résultats
- **comparative**: Compare les différentes catégories pour faire ressortir les différences
- **sorted**: Ordonne les catégories par importance/fréquence
- **statistical**: Met en avant les données chiffrées et statistiques
- **trend**: Identifie les tendances et comportements émergents`,
    example: InsightType.COMPARATIVE
  })
  @IsOptional()
  @IsEnum(InsightType, {
    message: 'Le type d\'insight doit être l\'une des valeurs: simple, comparative, sorted, statistical, trend'
  })
  insightType?: InsightType;

  @ApiPropertyOptional({
    enum: CommentStyle,
    description: `Style de commentaire (mode manuel uniquement):

- **serious**: Ton sérieux et factuel
- **fun**: Ton amusant et léger
- **neutral**: Ton neutre et objectif
- **motivating**: Ton motivant et positif
- **critical**: Ton critique mais constructif`,
    example: CommentStyle.FUN
  })
  @IsOptional()
  @IsEnum(CommentStyle, {
    message: 'Le style doit être l\'une des valeurs: serious, fun, neutral, motivating, critical'
  })
  commentStyle?: CommentStyle;

  @ApiPropertyOptional({
    enum: CrossVariable,
    description: `Variable de croisement pour analyses comparatives (mode manuel uniquement):

- **none**: Aucun croisement (analyse globale)
- **gender**: Comparaison par genre
- **country**: Comparaison par pays
- **age**: Comparaison par tranches d'âge (18-25, 26-35, 36-45, 46+)
- **region**: Comparaison par région
- **education**: Comparaison par niveau d'éducation
- **profession**: Comparaison par profession
- **periodicity**: Comparaison temporelle`,
    default: CrossVariable.NONE,
    example: CrossVariable.GENDER
  })
  @IsOptional()
  @IsEnum(CrossVariable, {
    message: 'La variable de croisement doit être l\'une des valeurs: none, gender, country, age, region, education, profession, periodicity'
  })
  crossVariable?: CrossVariable = CrossVariable.NONE;

  // ========== Mode Auto ==========

  @ApiPropertyOptional({
    description: `Nombre maximum de réponses uniques par question (mode auto uniquement).

Les questions avec plus de réponses uniques seront automatiquement filtrées.
Valeur recommandée: 15 pour des insights pertinents.`,
    default: 15,  // ✅ CHANGÉ: 15 au lieu de 6
    minimum: 2,
    maximum: 50,  // ✅ CHANGÉ: 50 au lieu de 10
    example: 15,
    type: Number
  })
  @IsOptional()
  @IsInt({ message: 'maxUniqueResponses doit être un nombre entier' })
  @Min(2, { message: 'Minimum 2 réponses uniques' })
  @Max(50, { message: 'Maximum 50 réponses uniques' })  // ✅ CHANGÉ
  @Type(() => Number)
  maxUniqueResponses?: number = 15;  // ✅ CHANGÉ

  @ApiPropertyOptional({
    description: `Nombre d'analyses à générer (mode auto uniquement).

Le système générera ce nombre d'analyses avec des styles variés.`,
    default: 3,
    minimum: 1,
    maximum: 10,
    example: 3,
    type: Number
  })
  @IsOptional()
  @IsInt({ message: 'analysisCount doit être un nombre entier' })
  @Min(1, { message: 'Minimum 1 analyse' })
  @Max(10, { message: 'Maximum 10 analyses' })
  @Type(() => Number)
  analysisCount?: number = 3;
}

// ================================================================
// UPDATE DTOs
// ================================================================

export class UpdateAnalysisDto {
  @ApiPropertyOptional({
    description: 'Nouveau titre de l\'analyse',
    example: 'Préférences Culinaires au Sénégal',
    minLength: 5,
    maxLength: 255
  })
  @IsOptional()
  @IsString({ message: 'Le titre doit être une chaîne de caractères' })
  @MinLength(5, { message: 'Le titre doit contenir au moins 5 caractères' })
  @MaxLength(255, { message: 'Le titre ne peut pas dépasser 255 caractères' })
  title?: string;

  @ApiPropertyOptional({
    description: 'Nouveau contenu de l\'analyse (texte avec emojis)',
    example: '🎉 64% des panelistes préfèrent le Tiep Bu Dieun...',
    minLength: 10,
    maxLength: 5000
  })
  @IsOptional()
  @IsString({ message: 'Le contenu doit être une chaîne de caractères' })
  @MinLength(10, { message: 'Le contenu doit contenir au moins 10 caractères' })
  @MaxLength(5000, { message: 'Le contenu ne peut pas dépasser 5000 caractères' })
  content?: string;

  @ApiPropertyOptional({
    description: `Statut de publication:

- **true**: Publier l'analyse (visible par les panélistes)
- **false**: Dépublier l'analyse (brouillon, visible uniquement par les admins)`,
    example: true
  })
  @IsOptional()
  @IsBoolean({ message: 'isPublished doit être un booléen' })
  isPublished?: boolean;
}

// ================================================================
// FILTER DTOs
// ================================================================

export class AnalysisFiltersDto {
  @ApiPropertyOptional({
    description: 'Recherche dans le titre, contenu ou titre du sondage',
    example: 'cuisine sénégalaise',
    minLength: 2,
    maxLength: 100
  })
  @IsOptional()
  @IsString({ message: 'Le terme de recherche doit être une chaîne de caractères' })
  @MinLength(2, { message: 'Minimum 2 caractères pour la recherche' })
  @MaxLength(100, { message: 'Maximum 100 caractères pour la recherche' })
  search?: string;

  @ApiPropertyOptional({
    description: 'Filtrer les analyses d\'un sondage spécifique',
    example: 123,
    type: Number
  })
  @IsOptional()
  @IsInt({ message: 'surveyId doit être un nombre entier' })
  @Type(() => Number)
  surveyId?: number;

  @ApiPropertyOptional({
    description: 'Filtrer les analyses par catégorie de sondage',
    example: 5,
    type: Number
  })
  @IsOptional()
  @IsInt({ message: 'categoryId doit être un nombre entier' })
  @Type(() => Number)
  categoryId?: number;

  @ApiPropertyOptional({
    description: `Filtrer par statut de publication:

- **true**: Uniquement les analyses publiées
- **false**: Uniquement les brouillons
- **undefined**: Toutes les analyses (admin uniquement)`,
    default: true,
    example: true
  })
  @IsOptional()
  @Transform(({ value }) => {
    if (value === 'true' || value === true) return true;
    if (value === 'false' || value === false) return false;
    return undefined;  // Si pas défini, ne pas filtrer
  })
  @IsBoolean({ message: 'isPublished doit être un booléen' })
  isPublished?: boolean;  // ⚠️ Retirer le = true par défaut pour l'admin

  @ApiPropertyOptional({
    description: `Critère de tri:

- **recent**: Les plus récentes d'abord
- **popular**: Les plus populaires (score de popularité)
- **trending**: Les plus tendances (dernières 24h)
- **views**: Les plus vues`,
    enum: AnalysisSortBy,
    default: AnalysisSortBy.RECENT,
    example: AnalysisSortBy.TRENDING
  })
  @IsOptional()
  @IsEnum(AnalysisSortBy, {
    message: 'Le tri doit être l\'une des valeurs: recent, popular, trending, views'
  })
  sortBy?: AnalysisSortBy = AnalysisSortBy.RECENT;

  @ApiPropertyOptional({
    description: 'Numéro de page (pagination)',
    default: 1,
    minimum: 1,
    example: 1,
    type: Number
  })
  @IsOptional()
  @IsInt({ message: 'Le numéro de page doit être un nombre entier' })
  @Min(1, { message: 'Le numéro de page doit être au minimum 1' })
  @Type(() => Number)
  page?: number = 1;

  @ApiPropertyOptional({
    description: 'Nombre de résultats par page',
    default: 20,
    minimum: 1,
    maximum: 100,
    example: 20,
    type: Number
  })
  @IsOptional()
  @IsInt({ message: 'La limite doit être un nombre entier' })
  @Min(1, { message: 'Minimum 1 résultat par page' })
  @Max(100, { message: 'Maximum 100 résultats par page' })
  @Type(() => Number)
  limit?: number = 20;
}

// ================================================================
// RESPONSE DTOs
// ================================================================

export class CategoryResponseDto {
  @ApiProperty({ description: 'ID de la catégorie', example: 1 })
  id: number;

  @ApiProperty({ description: 'Nom de la catégorie', example: 'Technologie' })
  name: string;

  @ApiProperty({ description: 'Icône de la catégorie', example: '💻', required: false })
  icon?: string;
}

export class SurveyResponseDto {
  @ApiProperty({ description: 'ID du sondage', example: 123 })
  id: number;

  @ApiProperty({ description: 'Titre du sondage', example: 'Préférences Culinaires' })
  title: string;

  // ✅ AJOUTER CES 3 PROPRIÉTÉS
  @ApiPropertyOptional({
    description: 'URL de l\'image de couverture du sondage',
    example: 'https://res.cloudinary.com/afrik-survey/image/upload/v1234567890/surveys/cover-123.jpg',
    nullable: true
  })
  coverImageUrl?: string | null;

  @ApiPropertyOptional({
    description: 'Public ID Cloudinary de l\'image',
    example: 'afrik-survey/surveys/covers/survey-123',
    nullable: true
  })
  coverImagePublicId?: string | null;

  @ApiPropertyOptional({
    description: 'Métadonnées de l\'image (largeur, hauteur, format, taille)',
    example: {
      width: 1200,
      height: 630,
      format: 'jpg',
      size: 245678,
      uploadedAt: '2024-01-15T10:30:00.000Z'
    },
    nullable: true
  })
  coverImageMetadata?: {
    width: number;
    height: number;
    format: string;
    size: number;
    uploadedAt: string;
  } | null;

  @ApiPropertyOptional({
    description: 'Catégorie du sondage',
    type: CategoryResponseDto
  })
  category?: CategoryResponseDto;
}

export class AnalysisResponseDto {
  @ApiProperty({ description: 'ID de l\'analyse', example: 456 })
  id: number;

  @ApiProperty({ description: 'ID du sondage', example: 123 })
  surveyId: number;

  @ApiProperty({ description: 'Titre de l\'analyse', example: 'Analyse 1' })
  title: string;

  @ApiProperty({
    description: 'Contenu de l\'analyse (texte avec emojis)',
    example: '🎉 64% des panelistes préfèrent le Tiep Bu Dieun...'
  })
  content: string;

  @ApiProperty({
    description: 'Analyse publiée ou brouillon',
    example: false
  })
  isPublished: boolean;

  @ApiProperty({
    description: 'Analyse générée par IA',
    example: true
  })
  aiGenerated: boolean;

  @ApiProperty({ description: 'Nombre de vues', example: 1250 })
  viewCount: number;

  @ApiProperty({ description: 'Nombre de likes', example: 87 })
  likeCount: number;

  @ApiProperty({ description: 'Nombre de commentaires', example: 23 })
  commentCount: number;

  @ApiProperty({ description: 'Nombre de partages', example: 15 })
  shareCount: number;

  @ApiProperty({
    description: 'Score de popularité (calculé)',
    example: 2345.5
  })
  popularityScore: number;

  @ApiProperty({
    description: 'Score trending (dernières 24h)',
    example: 567.0
  })
  trendingScore: number;

  @ApiProperty({
    description: 'Date de création',
    example: '2025-01-15T10:30:00.000Z',
    type: String,
    format: 'date-time'
  })
  createdAt: Date;

  @ApiProperty({
    description: 'Date de dernière modification',
    example: '2025-01-15T14:20:00.000Z',
    type: String,
    format: 'date-time'
  })
  updatedAt: Date;

  @ApiPropertyOptional({
    description: 'Date de publication',
    example: '2025-01-15T15:00:00.000Z',
    type: String,
    format: 'date-time',
    nullable: true
  })
  publishedAt: Date | null;

  @ApiPropertyOptional({
    description: 'Informations du sondage associé',
    type: SurveyResponseDto
  })
  survey?: SurveyResponseDto;

  @ApiPropertyOptional({
    description: 'L\'utilisateur connecté a-t-il liké cette analyse ?',
    example: true,
    required: false
  })
  userHasLiked?: boolean;

  @ApiPropertyOptional({
    description: 'L\'utilisateur connecté a-t-il commenté cette analyse ?',
    example: false,
    required: false
  })
  userHasCommented?: boolean;
}

export class AnalysisListMetaDto {
  @ApiProperty({ description: 'Nombre total d\'analyses', example: 150 })
  total: number;

  @ApiProperty({ description: 'Page actuelle', example: 1 })
  page: number;

  @ApiProperty({ description: 'Résultats par page', example: 20 })
  limit: number;

  @ApiProperty({ description: 'Nombre total de pages', example: 8 })
  totalPages: number;
}

export class AnalysisListResponseDto {
  @ApiProperty({
    description: 'Liste des analyses',
    type: [AnalysisResponseDto],
    isArray: true
  })
  data: AnalysisResponseDto[];

  @ApiProperty({
    description: 'Métadonnées de pagination',
    type: AnalysisListMetaDto
  })
  meta: AnalysisListMetaDto;
}

export class GenerateAnalysisResponseDto {
  @ApiProperty({ description: 'Succès de l\'opération', example: true })
  success: boolean;

  @ApiProperty({
    description: 'Message de confirmation',
    example: '3 analyse(s) générée(s) avec succès'
  })
  message: string;

  @ApiProperty({ description: 'Nombre d\'analyses générées', example: 3 })
  analysisCount: number;

  @ApiProperty({
    description: 'Analyses générées',
    type: [AnalysisResponseDto],
    isArray: true
  })
  analyses: AnalysisResponseDto[];
}

// ================================================================
// BULK OPERATION DTOs
// ================================================================

export class BulkActionDto {
  @ApiProperty({
    description: 'Liste des IDs d\'analyses',
    example: [1, 2, 3, 4, 5],
    type: [Number],
    isArray: true,
    minItems: 1,
    maxItems: 50
  })
  @IsArray({ message: 'ids doit être un tableau' })
  @ArrayMinSize(1, { message: 'Au moins un ID doit être fourni' })
  @ArrayMaxSize(50, { message: 'Maximum 50 IDs par opération' })
  @IsInt({ each: true, message: 'Chaque ID doit être un nombre entier' })
  ids: number[];
}

export class BulkOperationResponseDto {
  @ApiProperty({ description: 'Succès de l\'opération', example: true })
  success: boolean;

  @ApiProperty({ description: 'Nombre d\'opérations réussies', example: 5 })
  succeeded: number;

  @ApiProperty({ description: 'Nombre d\'échecs', example: 0 })
  failed: number;

  @ApiPropertyOptional({
    description: 'Liste des IDs échoués',
    type: [Number],
    example: [],
    isArray: true
  })
  failedIds?: number[];
}

// ================================================================
// STATS DTOs
// ================================================================

export class AnalysisStatsDto {
  @ApiProperty({ description: 'Nombre total d\'analyses', example: 150 })
  total: number;

  @ApiProperty({ description: 'Nombre d\'analyses publiées', example: 120 })
  published: number;

  @ApiProperty({ description: 'Nombre de brouillons', example: 30 })
  draft: number;

  @ApiProperty({ description: 'Total des vues', example: 45678 })
  totalViews: number;

  @ApiProperty({ description: 'Total des likes', example: 3456 })
  totalLikes: number;

  @ApiProperty({ description: 'Total des commentaires', example: 1234 })
  totalComments: number;

  @ApiProperty({ description: 'Moyenne des vues par analyse', example: 304 })
  avgViews: number;

  @ApiProperty({
    description: 'Top 10 analyses les plus populaires',
    type: [AnalysisResponseDto],
    isArray: true
  })
  topAnalyses: AnalysisResponseDto[];
}

export class EngagementStatsDto {
  @ApiProperty({ description: 'Période analysée', example: '30 derniers jours' })
  period: string;

  @ApiProperty({ description: 'Total des vues sur la période', example: 12500 })
  totalViews: number;

  @ApiProperty({ description: 'Total des likes sur la période', example: 890 })
  totalLikes: number;

  @ApiProperty({ description: 'Total des commentaires sur la période', example: 345 })
  totalComments: number;

  @ApiProperty({ description: 'Total des partages sur la période', example: 123 })
  totalShares: number;

  @ApiProperty({ description: 'Taux de like moyen (%)', example: 7.12 })
  avgLikeRate: number;

  @ApiProperty({ description: 'Taux de commentaire moyen (%)', example: 2.76 })
  avgCommentRate: number;

  @ApiProperty({ description: 'Taux de partage moyen (%)', example: 0.98 })
  avgShareRate: number;

  @ApiProperty({
    description: 'Top analyses par engagement',
    type: [AnalysisResponseDto],
    isArray: true
  })
  topAnalysesByEngagement: AnalysisResponseDto[];
}
