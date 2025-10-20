// ================================================================
// SERVICE - ANALYSIS GENERATOR (FIX EXTRACTION TITRES)
// src/survey-analysis/services/analysis-generator.service.ts
// ================================================================

import { Injectable, Logger, BadRequestException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GenerateAnalysisDto, AnalysisMode } from '../dto/analysis.dto';
import { PrismaService } from '../../../prisma/prisma.service';

interface SurveyJSElement {
  name: string;
  type: string;
  title?: string;
  choices?: any[];
  isRequired?: boolean;
}

interface SurveyJSPage {
  name: string;
  elements: SurveyJSElement[];
}

interface SurveyJSDefinition {
  pages: SurveyJSPage[];
  title?: string;
  description?: string;
}

@Injectable()
export class AnalysisGeneratorService {
  private readonly logger = new Logger(AnalysisGeneratorService.name);
  private readonly openaiApiKey: string;

  constructor(
    private prisma: PrismaService,
    private config: ConfigService
  ) {
    this.openaiApiKey = this.config.get<string>('OPENAI_API_KEY') || '';

    if (!this.openaiApiKey) {
      this.logger.warn('⚠️ OPENAI_API_KEY n\'est pas configurée');
    }
  }

  async generateAnalyses(dto: GenerateAnalysisDto): Promise<any[]> {
    this.logger.log(`🤖 Début génération analyses - Mode: ${dto.mode}`);

    if (!this.openaiApiKey) {
      throw new BadRequestException('La clé API OpenAI n\'est pas configurée');
    }

    const survey = await this.prisma.survey.findUnique({
      where: { id: dto.surveyId },
      include: {
        user_surveys: {
          where: { status: 'completed' },
          include: {
            user: {
              select: {
                gender: true,
                birth_date: true,
                country: { select: { name: true, code: true } },
                region: { select: { name: true, code: true } },
                city_ref: { select: { name: true, code: true } },
                city: true,
                profession: { select: { key: true, name: true } },
                education_level: { select: { key: true, name: true } }
              }
            }
          }
        },
        category: { select: { id: true, key: true, name: true } }
      }
    });

    if (!survey) {
      throw new NotFoundException(`Sondage #${dto.surveyId} non trouvé`);
    }

    if (!survey.user_surveys || survey.user_surveys.length === 0) {
      throw new BadRequestException('Ce sondage n\'a aucune participation complétée');
    }

    this.logger.log(`📊 Sondage: ${survey.title} - ${survey.user_surveys.length} réponses complètes`);

    let definition: SurveyJSDefinition;

    if (typeof survey.definition === 'string') {
      definition = JSON.parse(survey.definition);
    } else if (survey.definition && typeof survey.definition === 'object' && !Array.isArray(survey.definition)) {
      definition = survey.definition as unknown as SurveyJSDefinition;
    } else {
      throw new BadRequestException('Définition de sondage invalide');
    }

    if (!definition.pages || !Array.isArray(definition.pages)) {
      throw new BadRequestException('Structure SurveyJS invalide: pas de pages');
    }

    const allQuestions = this.extractQuestionsFromSurveyJS(definition);

    if (allQuestions.length === 0) {
      throw new BadRequestException('Aucune question trouvée dans ce sondage');
    }

    this.logger.log(`✅ ${allQuestions.length} questions extraites`);

    let selectedQuestions: any[];

    if (dto.mode === AnalysisMode.AUTO) {
      selectedQuestions = await this.selectQuestionsAuto(
        allQuestions,
        survey.user_surveys,
        dto.maxUniqueResponses || 15
      );
    } else {
      selectedQuestions = this.selectQuestionsManual(
        allQuestions,
        dto.questionIds || []
      );
    }

    if (selectedQuestions.length === 0) {
      throw new BadRequestException('Aucune question éligible trouvée pour l\'analyse');
    }

    this.logger.log(`🎯 ${selectedQuestions.length} question(s) sélectionnée(s)`);

    const preparedData = this.prepareDataForChatGPT(
      selectedQuestions,
      survey.user_surveys,
      dto
    );

    const prompt = this.buildPrompt(
      survey,
      preparedData,
      dto
    );

    this.logger.log(`📝 Prompt généré (${prompt.length} caractères)`);

    const chatGptResponse = await this.callChatGPT(prompt);

    const savedAnalyses = await this.parseAndSaveAnalyses(
      chatGptResponse,
      dto.surveyId
    );

    this.logger.log(`✅ ${savedAnalyses.length} analyse(s) générée(s) et sauvegardée(s)`);

    return savedAnalyses;
  }

  private extractQuestionsFromSurveyJS(definition: SurveyJSDefinition): SurveyJSElement[] {
    const questions: SurveyJSElement[] = [];

    if (!definition || !definition.pages) {
      this.logger.warn('⚠️ Définition SurveyJS invalide ou vide');
      return questions;
    }

    for (const page of definition.pages) {
      if (!page.elements) continue;

      for (const element of page.elements) {
        const analyzableTypes = [
          'radiogroup',
          'checkbox',
          'dropdown',
          'rating',
          'boolean',
          'imagepicker'
        ];

        if (analyzableTypes.includes(element.type)) {
          questions.push({
            name: element.name,
            type: element.type,
            title: element.title || element.name,
            choices: element.choices,
            isRequired: element.isRequired
          });
        }
      }
    }

    return questions;
  }

  private async selectQuestionsAuto(
    questions: SurveyJSElement[],
    userSurveys: any[],
    maxUniqueResponses: number
  ): Promise<any[]> {
    const selectedQuestions: any[] = [];

    this.logger.debug(`🔍 Analyse de ${questions.length} questions...`);

    for (const question of questions) {
      const uniqueResponses = new Set<string>();
      let totalResponses = 0;

      for (const userSurvey of userSurveys) {
        const responseData = userSurvey.response_data as Record<string, any>;
        const answer = responseData?.[question.name];

        if (answer !== null && answer !== undefined && answer !== '') {
          totalResponses++;

          if (Array.isArray(answer)) {
            answer.forEach(a => uniqueResponses.add(String(a)));
          } else {
            uniqueResponses.add(String(answer));
          }
        }
      }

      if (uniqueResponses.size > maxUniqueResponses) {
        this.logger.debug(`⏭️  "${question.title}" ignorée (${uniqueResponses.size} > ${maxUniqueResponses})`);
        continue;
      }

      if (uniqueResponses.size < 2) {
        this.logger.debug(`⏭️  "${question.title}" ignorée (pas assez de variété)`);
        continue;
      }

      if (totalResponses < 5) {
        this.logger.debug(`⏭️  "${question.title}" ignorée (seulement ${totalResponses} réponses)`);
        continue;
      }

      this.logger.debug(`✅ "${question.title}" sélectionnée`);

      selectedQuestions.push({
        ...question,
        _stats: {
          uniqueResponses: uniqueResponses.size,
          totalResponses
        }
      });
    }

    selectedQuestions.sort((a, b) =>
      (b._stats?.totalResponses || 0) - (a._stats?.totalResponses || 0)
    );

    return selectedQuestions.slice(0, 10);
  }

  private selectQuestionsManual(
    allQuestions: SurveyJSElement[],
    questionIds: (string | number)[]
  ): SurveyJSElement[] {
    const questionIdsStr = questionIds.map(id => String(id));
    return allQuestions.filter(q => questionIdsStr.includes(q.name));
  }

  private prepareDataForChatGPT(
    questions: SurveyJSElement[],
    userSurveys: any[],
    dto: GenerateAnalysisDto
  ): any[] {
    const preparedData: any[] = [];

    for (const question of questions) {
      const responseCounts = new Map<string, number>();
      let totalResponses = 0;
      const crossVariableData: Record<string, Map<string, number>> = {};

      for (const userSurvey of userSurveys) {
        const responseData = userSurvey.response_data as Record<string, any>;
        const answer = responseData?.[question.name];

        if (answer !== null && answer !== undefined && answer !== '') {
          totalResponses++;

          if (Array.isArray(answer)) {
            answer.forEach(a => {
              const key = String(a);
              responseCounts.set(key, (responseCounts.get(key) || 0) + 1);
            });
          } else {
            const key = String(answer);
            responseCounts.set(key, (responseCounts.get(key) || 0) + 1);
          }

          if (dto.crossVariable && dto.crossVariable !== 'none') {
            const crossValue = this.getCrossVariableValue(
              userSurvey.user,
              dto.crossVariable
            );

            if (crossValue) {
              if (!crossVariableData[crossValue]) {
                crossVariableData[crossValue] = new Map<string, number>();
              }

              if (Array.isArray(answer)) {
                answer.forEach(a => {
                  const key = String(a);
                  const current = crossVariableData[crossValue].get(key) || 0;
                  crossVariableData[crossValue].set(key, current + 1);
                });
              } else {
                const key = String(answer);
                const current = crossVariableData[crossValue].get(key) || 0;
                crossVariableData[crossValue].set(key, current + 1);
              }
            }
          }
        }
      }

      const percentages: Record<string, number> = {};
      responseCounts.forEach((count, response) => {
        percentages[response] = this.calculatePercentage(count, totalResponses);
      });

      const crossPercentages: Record<string, Record<string, number>> = {};
      if (Object.keys(crossVariableData).length > 0) {
        Object.keys(crossVariableData).forEach(crossKey => {
          const crossCounts = crossVariableData[crossKey];

          const crossTotal = Array.from(crossCounts.values()).reduce(
            (sum: number, count: number) => sum + count,
            0
          );

          crossPercentages[crossKey] = {};
          crossCounts.forEach((count: number, response: string) => {
            crossPercentages[crossKey][response] = this.calculatePercentage(count, crossTotal);
          });
        });
      }

      preparedData.push({
        question: question.title || question.name,
        questionType: question.type,
        totalResponses,
        responses: percentages,
        crossVariableData: Object.keys(crossPercentages).length > 0 ? crossPercentages : null
      });
    }

    return preparedData;
  }

  private getCrossVariableValue(user: any, crossVariable: string): string | null {
    switch (crossVariable) {
      case 'gender':
        return user?.gender || null;

      case 'country':
        return user?.country?.name || null;

      case 'age':
        if (user?.birth_date) {
          const age = this.calculateAge(user.birth_date);
          return this.getAgeGroup(age);
        }
        return null;

      case 'region':
        return user?.region?.name || null;

      case 'education':
        return user?.education_level?.name || null;

      case 'profession':
        return user?.profession?.name || null;

      default:
        return null;
    }
  }

  private calculateAge(birthDate: Date | string): number {
    const birth = new Date(birthDate);
    const today = new Date();
    let age = today.getFullYear() - birth.getFullYear();
    const monthDiff = today.getMonth() - birth.getMonth();

    if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birth.getDate())) {
      age--;
    }

    return age;
  }

  private getAgeGroup(age: number): string {
    if (age < 18) return '< 18';
    if (age <= 24) return '18-24';
    if (age <= 34) return '25-34';
    if (age <= 44) return '35-44';
    if (age <= 54) return '45-54';
    return '55+';
  }

  private calculatePercentage(count: number, total: number): number {
    if (total === 0) return 0;
    return Math.round((count / total) * 100 * 100) / 100;
  }

  private buildPrompt(survey: any, preparedData: any[], dto: GenerateAnalysisDto): string {
    const contextInfo = `
Sondage: "${survey.title}"
${survey.description ? `Description: ${survey.description}` : ''}
Catégorie: ${survey.category?.name || 'Non catégorisé'}
Nombre de répondants: ${survey.user_surveys.length}
    `.trim();

    if (dto.mode === AnalysisMode.AUTO) {
      return this.buildAutoPrompt(contextInfo, preparedData);
    } else {
      return this.buildManualPrompt(contextInfo, preparedData, dto);
    }
  }

  private buildAutoPrompt(contextInfo: string, data: any[]): string {
    const questionsData = data.map((q, i) => `
Question ${i + 1}: ${q.question}
Réponses (${q.totalResponses} participants):
${Object.entries(q.responses)
      .sort(([, a]: any, [, b]: any) => b - a)
      .map(([resp, pct]) => `  - ${resp}: ${pct}%`)
      .join('\n')}
${q.crossVariableData ? `\nDonnées croisées:\n${JSON.stringify(q.crossVariableData, null, 2)}` : ''}
    `).join('\n');

    return `Tu es un analyste de données expert en sondages. Génère des analyses engageantes et pertinentes.

${contextInfo}

DONNÉES DU SONDAGE:
${questionsData}

INSTRUCTIONS:
- Génère une analyse distincte et engageante pour CHAQUE question
- Chaque analyse doit commencer par "Question N:" (N = numéro)
- Sur la première ligne après "Question N:", écris un TITRE COURT ET DESCRIPTIF (max 80 caractères)
- Identifie les tendances claires et insights intéressants
- Utilise un ton professionnel mais accessible
- Mets en avant les résultats surprenants ou significatifs
- Propose des interprétations basées sur les données
- Limite chaque analyse à 200-300 mots maximum

Format de réponse EXACT:
Question 1: [Titre court et descriptif]
[Analyse complète de la question 1]

Question 2: [Titre court et descriptif]
[Analyse complète de la question 2]

...`;
  }

  private buildManualPrompt(contextInfo: string, data: any[], dto: GenerateAnalysisDto): string {
    const questionsData = data.map(q => `
Question: ${q.question}
Réponses (${q.totalResponses} participants):
${Object.entries(q.responses)
      .sort(([, a]: any, [, b]: any) => b - a)
      .map(([resp, pct]) => `  - ${resp}: ${pct}%`)
      .join('\n')}
${q.crossVariableData ? `\nDonnées croisées:\n${JSON.stringify(q.crossVariableData, null, 2)}` : ''}
    `).join('\n');

    const styleInstructions = {
      serious: 'Utilise un ton sérieux et professionnel.',
      fun: 'Utilise un ton léger et engageant.',
      neutral: 'Reste factuel et objectif.',
      motivating: 'Utilise un ton encourageant et positif.',
      critical: 'Adopte un regard critique et analytique.'
    };

    const insightInstructions = {
      simple: 'Fais une observation directe des résultats.',
      comparative: 'Compare les différentes réponses.',
      sorted: 'Classe les réponses par importance.',
      statistical: 'Cherche des corrélations et patterns.',
      trend: 'Identifie les tendances émergentes.'
    };

    return `Tu es un analyste de données expert.

${contextInfo}

TYPE D'INSIGHT: ${dto.insightType}
${insightInstructions[dto.insightType || 'simple']}

STYLE: ${dto.commentStyle}
${styleInstructions[dto.commentStyle || 'neutral']}

${dto.crossVariable && dto.crossVariable !== 'none' ? `VARIABLE DE CROISEMENT: ${dto.crossVariable}` : ''}

DONNÉES:
${questionsData}

INSTRUCTIONS:
- Génère UNE analyse distincte pour CHAQUE question
- Chaque analyse doit commencer par "Question N:" (N = numéro)
- Sur la première ligne après "Question N:", écris un TITRE COURT ET DESCRIPTIF (max 80 caractères)
- Contenu: 200-400 mots max par analyse

Format:
Question 1: [Titre court et descriptif]
[Analyse]

Question 2: [Titre court et descriptif]
[Analyse]`;
  }

  private async callChatGPT(prompt: string): Promise<string> {
    try {
      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.openaiApiKey}`
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          messages: [
            {
              role: 'system',
              content: 'Tu es un analyste de données expert.'
            },
            {
              role: 'user',
              content: prompt
            }
          ],
          max_tokens: 3000,
          temperature: 0.7
        })
      });

      if (!response.ok) {
        const error = await response.json();
        this.logger.error('❌ Erreur API OpenAI:', error);
        throw new BadRequestException(`Erreur OpenAI: ${error.error?.message || 'Erreur inconnue'}`);
      }

      const data = await response.json();
      return data.choices[0].message.content;

    } catch (error) {
      this.logger.error('❌ Erreur ChatGPT:', error);
      throw new BadRequestException('Impossible de générer l\'analyse');
    }
  }

  private async parseAndSaveAnalyses(chatGptResponse: string, surveyId: number): Promise<any[]> {
    this.logger.log('📝 Parsing de la réponse ChatGPT...');

    const parts = chatGptResponse.split(/Question \d+:/);
    const analyses = parts
      .map(part => part.trim())
      .filter(part => part.length > 0);

    if (analyses.length === 0) {
      throw new BadRequestException('Aucune analyse trouvée');
    }

    this.logger.log(`✅ ${analyses.length} analyse(s) trouvée(s)`);

    const savedAnalyses: any[] = [];

    for (let i = 0; i < analyses.length; i++) {
      try {
        // ✅ NOUVEAU: Extraire le titre depuis le contenu
        const title = this.extractTitleFromContent(analyses[i], i + 1);

        const analysis = await this.prisma.surveyAnalysis.create({
          data: {
            survey_id: surveyId,
            title,  // ✅ Utiliser le titre extrait
            content: analyses[i],
            ai_generated: true,
            is_published: false
          },
          include: {
            survey: {
              include: {
                category: true
              }
            }
          }
        });

        savedAnalyses.push(analysis);
      } catch (error) {
        this.logger.error(`❌ Erreur sauvegarde ${i + 1}:`, error);
      }
    }

    if (savedAnalyses.length === 0) {
      throw new BadRequestException('Échec de la sauvegarde');
    }

    return savedAnalyses;
  }

  /**
   * Extrait un titre pertinent depuis le contenu de l'analyse
   */
  private extractTitleFromContent(content: string, index: number): string {
    // Méthode 1: Chercher une ligne qui ressemble à un titre (en gras ou courte)
    const lines = content.split('\n').filter(line => line.trim().length > 0);

    if (lines.length > 0) {
      // Prendre la première ligne non vide (souvent le titre)
      let firstLine = lines[0].trim();

      // Nettoyer les marqueurs markdown (**, ##, etc.)
      firstLine = firstLine
        .replace(/^#+\s*/, '')           // Enlever les #
        .replace(/\*\*/g, '')            // Enlever les **
        .replace(/^[-*]\s*/, '')         // Enlever les - ou *
        .trim();

      // Si la première ligne est courte et pertinente (< 100 caractères), l'utiliser
      if (firstLine.length > 10 && firstLine.length < 100 && !firstLine.endsWith(':')) {
        return firstLine;
      }
    }

    // Méthode 2: Extraire les premiers mots du contenu
    const cleanContent = content
      .replace(/[#*\-]/g, '')           // Enlever markdown
      .replace(/\n/g, ' ')              // Remplacer retours ligne par espaces
      .trim();

    // Prendre les 8-10 premiers mots
    const words = cleanContent.split(/\s+/).slice(0, 10);
    let title = words.join(' ');

    // Limiter à 80 caractères
    if (title.length > 80) {
      title = title.substring(0, 77) + '...';
    }

    // Si le titre est trop court ou vide, utiliser un fallback
    if (title.length < 10) {
      return `Analyse ${index}`;
    }

    return title;
  }
}