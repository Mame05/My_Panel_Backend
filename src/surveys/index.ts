// src/surveys/index.ts - VERSION CORRIGÉE
export { SurveysService } from './surveys.service';
export { SurveysController } from './surveys.controller';
export { SurveysModule } from './surveys.module';

// Export des DTOs principaux (si nécessaire pour d'autres modules)
export { CreateSurveyDto, UpdateSurveyDto } from './dto';
export { CreateSurveyResponseDto, ResponseStatus } from './dto';
export { SurveyFilterDto, TargetingCriteriaDto } from './dto';
export { CommentDto, ShareDto } from './dto';


