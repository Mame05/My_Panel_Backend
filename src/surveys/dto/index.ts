// ========================================================================================
// src/surveys/dto/index.ts - EXPORT COMPLET CORRIGÉ
// ========================================================================================

export { CreateSurveyDto } from './create-survey.dto';
export { UpdateSurveyDto } from './update-survey.dto';
export { CreateSurveyResponseDto } from './create-survey-response.dto';
export { UpdateSurveyResponseDto } from './update-survey-response.dto';
export { SurveyFilterDto } from './survey-filter.dto';
export { TargetingCriteriaDto } from './targeting-criteria.dto';
export { CommentDto } from './comment.dto';
export { ShareDto } from './share.dto';

// Export des enums depuis le fichier centralisé
export { SurveyStatus, ResponseStatus, SharePlatform } from '../enums/survey.enums';
