// ================================================================
// CROSS EXPORT SERVICE - VERSION CORRIGÉE
// ================================================================
// Fichier: src/surveys/services/cross-export.service.ts

import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  CrossExportDto,
  CrossExportAnalysisDto,
  CrossExportPreviewDto,
  CrossExportResultDto,
  CommonQuestionDto
} from '../dto/cross-export.dto';
import * as ExcelJS from 'exceljs';
import { join } from 'path';
import { promises as fs } from 'fs';

@Injectable()
export class CrossExportService {
  constructor(private prisma: PrismaService) {}

  // ════════════════════════════════════════════════════════════
  // 📊 PHASE 1: ANALYSE
  // ════════════════════════════════════════════════════════════

  async analyzeCrossExport(surveyIds: number[]): Promise<CrossExportAnalysisDto> {
    console.log('🔍 Analyse cross-export pour sondages:', surveyIds);

    const surveys = await this.prisma.survey.findMany({
      where: { id: { in: surveyIds } },
      include: {
        category: true,
        _count: { select: { user_surveys: true } }
      }
    });

    if (surveys.length !== surveyIds.length) {
      throw new NotFoundException('Certains sondages n\'existent pas');
    }

    const commonQuestions = await this.detectCommonQuestions(surveys);
    const segmentStats = await this.getAvailableSegments(surveyIds);
    const dateRanges = await this.getDateRanges(surveyIds);
    const recommendations = this.generateRecommendations(commonQuestions, segmentStats, surveys);

    return {
      survey_ids: surveyIds,
      surveys: surveys.map(s => ({
        id: s.id,
        title: s.title,
        response_count: s._count.user_surveys,
        date_range: dateRanges[s.id] || {
          start: s.created_at.toISOString(),
          end: new Date().toISOString()
        }
      })),
      common_questions: commonQuestions,
      total_responses: surveys.reduce((sum, s) => sum + s._count.user_surveys, 0),
      available_segments: segmentStats,
      recommended_analyses: recommendations
    };
  }

// ✅ NOUVEAU CODE CORRIGÉ
  private async detectCommonQuestions(surveys: any[]): Promise<CommonQuestionDto[]> {
    const questionMap = new Map<string, CommonQuestionDto>();

    for (const survey of surveys) {
      const definition = survey.definition as any;
      const questions = this.extractQuestionsFromDefinition(definition);

      for (const question of questions) {
        if (questionMap.has(question.name)) {
          const existing = questionMap.get(question.name)!;
          existing.surveys_present.push(survey.id);
        } else {
          questionMap.set(question.name, {
            key: question.name,
            title: question.title || question.name,
            type: question.type,
            surveys_present: [survey.id],
            response_count: 0,
            common_values: question.choices
          });
        }
      }
    }

    const commonQuestions: CommonQuestionDto[] = [];
    for (const [, question] of questionMap) {
      if (question.surveys_present.length >= 2) {
        // ✅ SOLUTION 1 : Compter toutes les réponses complétées
        // On vérifie ensuite manuellement si la question existe dans response_data
        const responses = await this.prisma.userSurvey.findMany({
          where: {
            survey_id: { in: question.surveys_present },
            status: 'completed'
          },
          select: {
            response_data: true
          }
        });

        // ✅ Filtrer manuellement les réponses qui ont cette question
        const responseCount = responses.filter(r => {
          const data = r.response_data as any;
          return data && data[question.key] !== undefined && data[question.key] !== null;
        }).length;

        question.response_count = responseCount;
        commonQuestions.push(question);
      }
    }

    return commonQuestions.sort((a, b) => b.response_count - a.response_count);
  }

  private extractQuestionsFromDefinition(definition: any): any[] {
    const questions: any[] = [];

    if (definition?.pages) {
      for (const page of definition.pages) {
        if (page.elements) {
          questions.push(...page.elements);
        }
      }
    } else if (definition?.elements) {
      questions.push(...definition.elements);
    }

    return questions;
  }

  private async getAvailableSegments(surveyIds: number[]) {
    // ✅ CORRECTION: Ajout de orderBy partout
    const countries = await this.prisma.user.groupBy({
      by: ['country_id'],
      where: {
        user_surveys: {
          some: {
            survey_id: { in: surveyIds },
            status: 'completed'
          }
        }
      },
      orderBy: { country_id: 'asc' },
      _count: true
    });

    const countryIds = countries
      .map(c => c.country_id)
      .filter((id): id is number => id !== null);

    const countryData = await this.prisma.country.findMany({
      where: { id: { in: countryIds } }
    });

    const regions = await this.prisma.user.groupBy({
      by: ['region_id'],
      where: {
        user_surveys: {
          some: {
            survey_id: { in: surveyIds },
            status: 'completed'
          }
        }
      },
      orderBy: { region_id: 'asc' },
      _count: true
    });

    const regionIds = regions
      .map(r => r.region_id)
      .filter((id): id is number => id !== null);

    const regionData = await this.prisma.region.findMany({
      where: { id: { in: regionIds } }
    });

    const genders = await this.prisma.user.groupBy({
      by: ['gender'],
      where: {
        user_surveys: {
          some: {
            survey_id: { in: surveyIds },
            status: 'completed'
          }
        }
      },
      orderBy: { gender: 'asc' },
      _count: true
    });

    const professions = await this.prisma.user.groupBy({
      by: ['profession_id'],
      where: {
        user_surveys: {
          some: {
            survey_id: { in: surveyIds },
            status: 'completed'
          }
        }
      },
      orderBy: { profession_id: 'asc' },
      _count: true
    });

    const professionIds = professions
      .map(p => p.profession_id)
      .filter((id): id is number => id !== null);

    const professionData = await this.prisma.profession.findMany({
      where: { id: { in: professionIds } }
    });

    return {
      countries: countryData.map(c => {
        const stats = countries.find(s => s.country_id === c.id);
        return {
          id: c.id,
          name: c.name,
          count: stats?._count || 0
        };
      }),
      regions: regionData.map(r => {
        const stats = regions.find(s => s.region_id === r.id);
        return {
          id: r.id,
          name: r.name,
          count: stats?._count || 0
        };
      }),
      genders: genders.map(g => ({
        value: g.gender || 'Non spécifié',
        count: g._count
      })),
      age_ranges: await this.calculateAgeRanges(surveyIds),
      professions: professionData.map(p => {
        const stats = professions.find(s => s.profession_id === p.id);
        return {
          id: p.id,
          name: p.name,
          count: stats?._count || 0
        };
      })
    };
  }

  private async calculateAgeRanges(surveyIds: number[]) {
    const users = await this.prisma.user.findMany({
      where: {
        user_surveys: {
          some: {
            survey_id: { in: surveyIds },
            status: 'completed'
          }
        }
      },
      select: { birth_date: true }
    });

    const ageRanges: Record<string, number> = {
      '18-25': 0,
      '26-35': 0,
      '36-45': 0,
      '46-55': 0,
      '55+': 0
    };

    const now = new Date();
    users.forEach(user => {
      if (user.birth_date) {
        const age = Math.floor(
          (now.getTime() - new Date(user.birth_date).getTime()) / (365.25 * 24 * 60 * 60 * 1000)
        );

        if (age >= 18 && age <= 25) ageRanges['18-25']++;
        else if (age >= 26 && age <= 35) ageRanges['26-35']++;
        else if (age >= 36 && age <= 45) ageRanges['36-45']++;
        else if (age >= 46 && age <= 55) ageRanges['46-55']++;
        else if (age > 55) ageRanges['55+']++;
      }
    });

    return Object.entries(ageRanges).map(([range, count]) => ({
      range,
      count
    }));
  }

  private async getDateRanges(surveyIds: number[]) {
    const ranges: Record<number, { start: string; end: string }> = {};

    for (const surveyId of surveyIds) {
      const dates = await this.prisma.userSurvey.aggregate({
        where: {
          survey_id: surveyId,
          status: 'completed'
        },
        _min: { started_at: true },
        _max: { completed_at: true }
      });

      if (dates._min.started_at && dates._max.completed_at) {
        ranges[surveyId] = {
          start: dates._min.started_at.toISOString(),
          end: dates._max.completed_at.toISOString()
        };
      }
    }

    return ranges;
  }

  private generateRecommendations(
    questions: CommonQuestionDto[],
    segments: any,
    surveys: any[]
  ): string[] {
    const recommendations: string[] = [];

    if (questions.length > 3) {
      recommendations.push('✅ Analyse de corrélation recommandée (>3 questions communes)');
    }

    if (questions.some(q => q.type === 'rating' || q.type === 'radiogroup')) {
      recommendations.push('📊 Graphiques comparatifs disponibles');
    }

    if (segments.countries.length > 1) {
      recommendations.push('🌍 Comparaison géographique disponible');
    }

    if (segments.genders.length > 1) {
      recommendations.push('👥 Analyse par genre disponible');
    }

    if (surveys.length > 2) {
      recommendations.push('📈 Analyse de tendance temporelle recommandée');
    }

    const totalResponses = segments.countries.reduce((sum: number, c: any) => sum + c.count, 0);
    if (totalResponses > 100) {
      recommendations.push('💎 Volume suffisant pour analyses statistiques');
    }

    return recommendations;
  }

  // ════════════════════════════════════════════════════════════
  // 📊 PHASE 2: GÉNÉRATION
  // ════════════════════════════════════════════════════════════

  async generateCrossExport(dto: CrossExportDto): Promise<CrossExportResultDto> {
    console.log('🎯 Génération export croisé:', dto);

    const analysis = await this.analyzeCrossExport(dto.survey_ids);
    const rawData = await this.fetchRawData(dto);
    const processedData = await this.processData(rawData, dto);

    let result: CrossExportResultDto;

    switch (dto.output.format) {
      case 'excel':
        result = await this.generateExcelExport(processedData, dto, analysis);
        break;
      case 'csv':
        result = await this.generateCsvExport(processedData, dto);
        break;
      case 'json':
        result = this.generateJsonExport(processedData, dto);
        break;
      case 'powerbi':
        result = await this.generatePowerBiExport(processedData, dto);
        break;
      default:
        throw new BadRequestException('Format non supporté');
    }

    return result;
  }

  private async fetchRawData(dto: CrossExportDto) {
    return this.prisma.userSurvey.findMany({
      where: {
        survey_id: { in: dto.survey_ids },
        status: 'completed'
      },
      include: {
        user: {
          include: {
            country: true,
            region: true,
            city_ref: true,
            profession: true,
            education_level: true
          }
        },
        survey: {
          include: { category: true }
        }
      }
    });
  }

  private async processData(rawData: any[], dto: CrossExportDto) {
    const processedData: any[] = [];

    for (const response of rawData) {
      const responseData = response.response_data as any;
      const age = this.calculateAge(response.user.birth_date);

      for (const [questionKey, answer] of Object.entries(responseData || {})) {
        if (dto.questions && !dto.questions.find(q => q.key === questionKey)) {
          continue;
        }

        processedData.push({
          response_id: response.id,
          survey_id: response.survey_id,
          survey_title: response.survey.title,
          user_id: response.user_id,
          question_key: questionKey,
          answer_value: answer,
          gender: response.user.gender,
          age: age,
          age_group: this.getAgeGroup(age),
          country: response.user.country?.name,
          country_code: response.user.country?.code,
          region: response.user.region?.name,
          city: response.user.city_ref?.name || response.user.city,
          profession: response.user.profession?.name,
          education: response.user.education_level?.name,
          user_level: response.user.level,
          quality_score: response.quality_score,
          duration_minutes: response.duration_seconds
            ? Math.round(response.duration_seconds / 60)
            : null,
          completed_at: response.completed_at,
          month: response.completed_at
            ? new Date(response.completed_at).toISOString().substring(0, 7)
            : null,
          quarter: this.getQuarter(response.completed_at)
        });
      }
    }

    return this.applySegmentFilters(processedData, dto);
  }

  private applySegmentFilters(data: any[], dto: CrossExportDto) {
    let filtered = [...data];

    if (!dto.segments) return filtered;

    if (dto.segments.behavioral?.by_level) {
      const level = dto.segments.behavioral.by_level;
      if (level.min) {
        filtered = filtered.filter(d => d.user_level >= level.min!);
      }
      if (level.max) {
        filtered = filtered.filter(d => d.user_level <= level.max!);
      }
    }

    if (dto.segments.temporal) {
      const temp = dto.segments.temporal;
      if (temp.start_date) {
        filtered = filtered.filter(d =>
          d.completed_at && new Date(d.completed_at) >= new Date(temp.start_date!)
        );
      }
      if (temp.end_date) {
        filtered = filtered.filter(d =>
          d.completed_at && new Date(d.completed_at) <= new Date(temp.end_date!)
        );
      }
    }

    return filtered;
  }

// ════════════════════════════════════════════════════════════
  // 📁 GÉNÉRATION DES EXPORTS
  // ════════════════════════════════════════════════════════════

  private async generateExcelExport(
    data: any[],
    dto: CrossExportDto,
    analysis: CrossExportAnalysisDto
  ): Promise<CrossExportResultDto> {
    const workbook = new ExcelJS.Workbook();

    workbook.creator = 'Afrik Survey V2';
    workbook.created = new Date();

    // ══════════════════════════════════════════════════════════
    // FEUILLE 1: Vue d'ensemble
    // ══════════════════════════════════════════════════════════
    const overviewSheet = workbook.addWorksheet('Vue d\'ensemble', {
      properties: { tabColor: { argb: 'FFF97316' } }
    });

    overviewSheet.addRow(['EXPORT CROISÉ - AFRIK SURVEY']);
    overviewSheet.getRow(1).font = {
      bold: true,
      size: 16,
      color: { argb: 'FFFFFFFF' }
    };
    overviewSheet.getRow(1).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFF97316' }
    };

    overviewSheet.addRow([]);
    overviewSheet.addRow(['Date de génération:', new Date().toLocaleString('fr-FR')]);
    overviewSheet.addRow(['Nombre de sondages:', analysis.surveys.length]);
    overviewSheet.addRow(['Total réponses:', analysis.total_responses]);
    overviewSheet.addRow([]);

    overviewSheet.addRow(['SONDAGES ANALYSÉS']);
    overviewSheet.getRow(overviewSheet.rowCount).font = { bold: true };

    analysis.surveys.forEach(survey => {
      overviewSheet.addRow([
        `- ${survey.title}`,
        `${survey.response_count} réponses`,
        `Du ${new Date(survey.date_range.start).toLocaleDateString('fr-FR')} au ${new Date(survey.date_range.end).toLocaleDateString('fr-FR')}`
      ]);
    });

    overviewSheet.addRow([]);
    overviewSheet.addRow(['QUESTIONS COMMUNES']);
    overviewSheet.getRow(overviewSheet.rowCount).font = { bold: true };

    analysis.common_questions.forEach(q => {
      overviewSheet.addRow([
        `- ${q.title}`,
        `${q.response_count} réponses`,
        `Type: ${q.type}`
      ]);
    });

    overviewSheet.columns = [
      { width: 50 },
      { width: 20 },
      { width: 40 }
    ];

    // ══════════════════════════════════════════════════════════
    // FEUILLE 2: Données brutes
    // ══════════════════════════════════════════════════════════
    if (dto.output.include_raw_data && data.length > 0) {
      const dataSheet = workbook.addWorksheet('Données brutes');

      const headers = Object.keys(data[0]);
      dataSheet.addRow(headers);

      dataSheet.getRow(1).font = { bold: true };
      dataSheet.getRow(1).fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFE5E7EB' }
      };

      data.forEach(row => {
        const rowData = headers.map(h => {
          const value = row[h];
          if (value instanceof Date) {
            return value.toLocaleDateString('fr-FR');
          }
          if (typeof value === 'boolean') {
            return value ? 'Oui' : 'Non';
          }
          if (Array.isArray(value)) {
            return value.join(', ');
          }
          return value;
        });
        dataSheet.addRow(rowData);
      });

      dataSheet.columns.forEach((column, index) => {
        let maxLength = headers[index].length;
        dataSheet.eachRow((row, rowNum) => {
          if (rowNum > 1) {
            const cellValue = row.getCell(index + 1).value;
            if (cellValue) {
              const length = cellValue.toString().length;
              if (length > maxLength) {
                maxLength = length;
              }
            }
          }
        });
        column.width = Math.min(maxLength + 2, 50);
      });

      dataSheet.autoFilter = {
        from: { row: 1, column: 1 },
        to: { row: 1, column: headers.length }
      };
    }

    // ══════════════════════════════════════════════════════════
    // FEUILLE 3: Tableau croisé
    // ══════════════════════════════════════════════════════════
    if (dto.analysis?.include_pivot_tables && data.length > 0) {
      const pivotSheet = workbook.addWorksheet('Tableau croisé', {
        properties: { tabColor: { argb: 'FF10B981' } }
      });

      const pivotData = this.createPivotTable(data, dto);

      if (pivotData.rows.length > 0) {
        const headers = ['Question/Segment', ...pivotData.columns];
        pivotSheet.addRow(headers);
        pivotSheet.getRow(1).font = { bold: true };
        pivotSheet.getRow(1).fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFE5E7EB' }
        };

        pivotData.rows.forEach(rowKey => {
          const row = [rowKey];
          pivotData.columns.forEach(colKey => {
            row.push(pivotData.data[rowKey]?.[colKey] || 0);
          });
          pivotSheet.addRow(row);
        });

        pivotSheet.columns.forEach((col, index) => {
          col.width = index === 0 ? 30 : 15;
        });
      }
    }

    // ══════════════════════════════════════════════════════════
    // FEUILLE 4: Statistiques
    // ══════════════════════════════════════════════════════════
    const statsSheet = workbook.addWorksheet('Statistiques', {
      properties: { tabColor: { argb: 'FF3B82F6' } }
    });

    statsSheet.addRow(['RÉPARTITION PAR GENRE']);
    statsSheet.getRow(statsSheet.rowCount).font = { bold: true, size: 12 };
    statsSheet.addRow(['Genre', 'Nombre', 'Pourcentage']);

    const genderStats = this.calculateSegmentStats(data, 'gender');
    Object.entries(genderStats).forEach(([gender, count]) => {
      const percentage = ((count as number / data.length) * 100).toFixed(1);
      statsSheet.addRow([gender || 'Non spécifié', count, `${percentage}%`]);
    });

    statsSheet.addRow([]);

    statsSheet.addRow(['RÉPARTITION PAR PAYS']);
    statsSheet.getRow(statsSheet.rowCount).font = { bold: true, size: 12 };
    statsSheet.addRow(['Pays', 'Nombre', 'Pourcentage']);

    const countryStats = this.calculateSegmentStats(data, 'country');
    Object.entries(countryStats)
      .sort((a, b) => (b[1] as number) - (a[1] as number))
      .slice(0, 10)
      .forEach(([country, count]) => {
        const percentage = ((count as number / data.length) * 100).toFixed(1);
        statsSheet.addRow([country || 'Non spécifié', count, `${percentage}%`]);
      });

    statsSheet.addRow([]);

    statsSheet.addRow(['RÉPARTITION PAR TRANCHE D\'ÂGE']);
    statsSheet.getRow(statsSheet.rowCount).font = { bold: true, size: 12 };
    statsSheet.addRow(['Tranche d\'âge', 'Nombre', 'Pourcentage']);

    const ageStats = this.calculateSegmentStats(data, 'age_group');
    Object.entries(ageStats).forEach(([age, count]) => {
      const percentage = ((count as number / data.length) * 100).toFixed(1);
      statsSheet.addRow([age || 'Non spécifié', count, `${percentage}%`]);
    });

    statsSheet.columns = [
      { width: 30 },
      { width: 15 },
      { width: 15 }
    ];

    // ══════════════════════════════════════════════════════════
    // FEUILLE 5: Recommandations
    // ══════════════════════════════════════════════════════════
    const recoSheet = workbook.addWorksheet('Recommandations', {
      properties: { tabColor: { argb: 'FFFBBF24' } }
    });

    recoSheet.addRow(['ANALYSES RECOMMANDÉES']);
    recoSheet.getRow(1).font = { bold: true, size: 14 };
    recoSheet.addRow([]);

    analysis.recommended_analyses.forEach(reco => {
      recoSheet.addRow([reco]);
    });

    recoSheet.columns = [{ width: 70 }];

    // ══════════════════════════════════════════════════════════
    // Sauvegarder le fichier
    // ══════════════════════════════════════════════════════════
    const fileName = `export_croise_${Date.now()}.xlsx`;
    const uploadsDir = join(process.cwd(), 'uploads');

    // Créer le dossier uploads s'il n'existe pas
    try {
      await fs.access(uploadsDir);
    } catch {
      await fs.mkdir(uploadsDir, { recursive: true });
    }

    const filePath = join(uploadsDir, fileName);
    await workbook.xlsx.writeFile(filePath);

    const stats = await fs.stat(filePath);

    return {
      success: true,
      message: 'Export Excel généré avec succès',
      file_url: `/uploads/${fileName}`,
      download_url: `/uploads/${fileName}`,
      file_name: fileName,
      file_size: stats.size,
      metadata: {
        generated_at: new Date().toISOString(),
        surveys_count: dto.survey_ids.length,
        responses_count: data.length,
        questions_analyzed: analysis.common_questions.length,
        segments_applied: this.getAppliedSegments(dto)
      }
    };
  }

  private async generateCsvExport(
    data: any[],
    dto: CrossExportDto
  ): Promise<CrossExportResultDto> {
    if (data.length === 0) {
      throw new BadRequestException('Aucune donnée à exporter');
    }

    const headers = Object.keys(data[0]);
    const csvContent = [
      headers.join(';'),
      ...data.map(row =>
        headers
          .map(h => {
            const value = row[h];
            if (value === null || value === undefined) return '';
            if (typeof value === 'string' && value.includes(';')) {
              return `"${value.replace(/"/g, '""')}"`;
            }
            return value;
          })
          .join(';')
      )
    ].join('\n');

    const fileName = `export_croise_${Date.now()}.csv`;
    const uploadsDir = join(process.cwd(), 'uploads');

    try {
      await fs.access(uploadsDir);
    } catch {
      await fs.mkdir(uploadsDir, { recursive: true });
    }

    const filePath = join(uploadsDir, fileName);
    await fs.writeFile(filePath, csvContent, 'utf-8');

    const stats = await fs.stat(filePath);

    return {
      success: true,
      message: 'Export CSV généré avec succès',
      file_url: `/uploads/${fileName}`,
      download_url: `/uploads/${fileName}`,
      file_name: fileName,
      file_size: stats.size,
      metadata: {
        generated_at: new Date().toISOString(),
        surveys_count: dto.survey_ids.length,
        responses_count: data.length,
        questions_analyzed: dto.questions?.length || 0,
        segments_applied: this.getAppliedSegments(dto)
      }
    };
  }

  private generateJsonExport(
    data: any[],
    dto: CrossExportDto
  ): CrossExportResultDto {
    return {
      success: true,
      message: 'Export JSON généré avec succès',
      data: {
        metadata: {
          generated_at: new Date().toISOString(),
          surveys_count: dto.survey_ids.length,
          configuration: dto
        },
        data: data
      },
      metadata: {
        generated_at: new Date().toISOString(),
        surveys_count: dto.survey_ids.length,
        responses_count: data.length,
        questions_analyzed: dto.questions?.length || 0,
        segments_applied: this.getAppliedSegments(dto)
      }
    };
  }

  private async generatePowerBiExport(
    data: any[],
    dto: CrossExportDto
  ): Promise<CrossExportResultDto> {
    const factTable = data;

    const dimensions = {
      users: await this.getUserDimension(data),
      surveys: await this.getSurveyDimension(dto.survey_ids),
      questions: await this.getQuestionDimension(dto.survey_ids),
      time: this.getTimeDimension(data),
      geography: await this.getGeographyDimension(data)
    };

    return {
      success: true,
      message: 'Export Power BI généré avec succès',
      data: {
        fact_table: factTable,
        dimensions: dimensions
      },
      metadata: {
        generated_at: new Date().toISOString(),
        surveys_count: dto.survey_ids.length,
        responses_count: data.length,
        questions_analyzed: dimensions.questions.length,
        segments_applied: this.getAppliedSegments(dto)
      }
    };
  }

  // ════════════════════════════════════════════════════════════
  // 🔄 PREVIEW
  // ════════════════════════════════════════════════════════════

  async previewCrossExport(dto: CrossExportDto): Promise<CrossExportPreviewDto> {
    const rawData = await this.fetchRawData(dto);
    const sample = rawData.slice(0, 100);
    const processedSample = await this.processData(sample, dto);

    const preview: CrossExportPreviewDto = {
      sample_size: processedSample.length,
      data_preview: processedSample.slice(0, 10)
    };

    if (dto.analysis?.include_pivot_tables) {
      preview.pivot_preview = this.createPivotTable(processedSample, dto);
    }

    if (dto.analysis?.include_correlations) {
      preview.correlation_preview = {
        message: 'Matrice de corrélation sera générée lors de l\'export final',
        sample_correlations: []
      };
    }

    return preview;
  }

  // ════════════════════════════════════════════════════════════
  // 🛠️ MÉTHODES UTILITAIRES
  // ════════════════════════════════════════════════════════════

  private calculateAge(birthDate: Date | string | null): number | null {
    if (!birthDate) return null;
    const birth = new Date(birthDate);
    const today = new Date();
    let age = today.getFullYear() - birth.getFullYear();
    const monthDiff = today.getMonth() - birth.getMonth();
    if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birth.getDate())) {
      age--;
    }
    return age;
  }

  private getAgeGroup(age: number | null): string {
    if (!age) return 'Non spécifié';
    if (age < 18) return '<18';
    if (age <= 25) return '18-25';
    if (age <= 35) return '26-35';
    if (age <= 45) return '36-45';
    if (age <= 55) return '46-55';
    return '55+';
  }

  private getQuarter(date: Date | string | null): string | null {
    if (!date) return null;
    const d = new Date(date);
    const month = d.getMonth();
    const year = d.getFullYear();
    const quarter = Math.floor(month / 3) + 1;
    return `${year}-Q${quarter}`;
  }

  private createPivotTable(data: any[], dto: CrossExportDto) {
    const pivot: any = {
      rows: [] as string[],
      columns: [] as string[],
      data: {} as any
    };

    const grouped = data.reduce((acc, row) => {
      const rowKey = row.question_key;
      const colKey = row.gender || 'Non spécifié';

      if (!acc[rowKey]) {
        acc[rowKey] = {};
        pivot.rows.push(rowKey);
      }

      if (!pivot.columns.includes(colKey)) {
        pivot.columns.push(colKey);
      }

      if (!acc[rowKey][colKey]) {
        acc[rowKey][colKey] = 0;
      }

      acc[rowKey][colKey]++;

      return acc;
    }, {});

    pivot.data = grouped;
    return pivot;
  }

  private calculateSegmentStats(data: any[], field: string) {
    return data.reduce((acc, row) => {
      const value = row[field] || 'Non spécifié';
      acc[value] = (acc[value] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);
  }

  private getAppliedSegments(dto: CrossExportDto): string[] {
    const segments: string[] = [];

    if (dto.segments?.demographic) {
      if (dto.segments.demographic.by_gender) segments.push('Genre');
      if (dto.segments.demographic.by_age) segments.push('Âge');
      if (dto.segments.demographic.by_location) segments.push('Localisation');
      if (dto.segments.demographic.by_profession) segments.push('Profession');
      if (dto.segments.demographic.by_education) segments.push('Éducation');
    }

    if (dto.segments?.behavioral) {
      if (dto.segments.behavioral.by_level) segments.push('Niveau');
      if (dto.segments.behavioral.by_quality) segments.push('Qualité');
    }

    if (dto.segments?.temporal) {
      segments.push('Temporel');
    }

    return segments;
  }

  private async getUserDimension(data: any[]) {
    const userIds = [...new Set(data.map(d => d.user_id))];
    return this.prisma.user.findMany({
      where: { id: { in: userIds } },
      select: {
        id: true,
        gender: true,
        level: true,
        country_id: true,
        region_id: true,
        profession_id: true
      }
    });
  }

  private async getSurveyDimension(surveyIds: number[]) {
    return this.prisma.survey.findMany({
      where: { id: { in: surveyIds } },
      select: {
        id: true,
        title: true,
        category_id: true,
        created_at: true
      }
    });
  }

  private async getQuestionDimension(surveyIds: number[]) {
    const surveys = await this.prisma.survey.findMany({
      where: { id: { in: surveyIds } },
      select: { definition: true }
    });

    const questions: any[] = [];
    surveys.forEach(survey => {
      const extracted = this.extractQuestionsFromDefinition(survey.definition);
      extracted.forEach(q => {
        if (!questions.find(eq => eq.key === q.name)) {
          questions.push({
            key: q.name,
            title: q.title || q.name,
            type: q.type
          });
        }
      });
    });

    return questions;
  }

  private getTimeDimension(data: any[]) {
    const dates = [...new Set(data.map(d => d.completed_at).filter(Boolean))];
    return dates.map(date => {
      const d = new Date(date);
      return {
        date: d.toISOString().split('T')[0],
        year: d.getFullYear(),
        month: d.getMonth() + 1,
        quarter: Math.floor(d.getMonth() / 3) + 1,
        week: this.getWeekNumber(d),
        day_of_week: d.getDay(),
        day_of_month: d.getDate()
      };
    });
  }

  private async getGeographyDimension(data: any[]) {
    const countries = [...new Set(data.map(d => d.country).filter(Boolean))];
    const regions = [...new Set(data.map(d => d.region).filter(Boolean))];
    const cities = [...new Set(data.map(d => d.city).filter(Boolean))];

    return {
      countries,
      regions,
      cities
    };
  }

  private getWeekNumber(date: Date): number {
    const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    return Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  }
}
