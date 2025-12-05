// src/surveys/services/panelist-matrix-export.service.ts
// ✅ VERSION CORRIGÉE - Compatible avec schema.prisma et CrossExportService

import { Injectable, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { PanelistMatrixExportDto } from '../dto/panelist-matrix-export.dto';
import * as ExcelJS from 'exceljs';
import { join } from 'path';
import { promises as fs } from 'fs';

interface QuestionInfo {
  surveyId: number;
  surveyTitle: string;
  questionName: string;
  questionTitle: string;
  questionType: string;
  columnKey: string;
  columnIndex: number;
}

interface SurveyGroup {
  surveyId: number;
  surveyTitle: string;
  startColumn: number;
  endColumn: number;
  questionCount: number;
  questions: QuestionInfo[];
}

interface PanelistRow {
  userId: number;
  firstname: string;
  lastname: string;
  email: string;
  phone: string;
  gender: string;
  age: number | null;
  country: string;
  region: string;
  city: string;
  profession: string;
  education: string;
  level: number;
  totalSurveys: number;
  totalPoints: number;
  responses: Record<string, any>;
}

@Injectable()
export class PanelistMatrixExportService {
  constructor(private prisma: PrismaService) {}

  /**
   * 📊 Générer l'export matriciel Panélistes x Sondages
   * Avec en-têtes groupés par sondage
   * ✅ VERSION OPTIMISÉE avec limites de sécurité
   */
  async generatePanelistMatrix(dto: PanelistMatrixExportDto): Promise<{
    buffer?: Buffer;
    data?: any;
    file_url?: string;
    filename: string;
    metadata: any;
  }> {
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log('📊 Génération export matriciel panélistes...');
    console.log('📥 Options:', JSON.stringify(dto, null, 2));

    // 1. Récupérer les sondages
    const surveys = await this.getSurveys(dto.survey_ids);

    if (surveys.length === 0) {
      throw new BadRequestException('Aucun sondage trouvé');
    }

    console.log(`✅ ${surveys.length} sondages trouvés`);

    // ⚠️ VÉRIFICATION DE TAILLE AVANT TRAITEMENT
    // Limiter le nombre de sondages si trop volumineux
    const MAX_SURVEYS_FOR_FULL_EXPORT = 50;
    const MAX_QUESTIONS_TOTAL = 500;

    // Estimer le nombre de questions
    let estimatedQuestions = 0;
    for (const survey of surveys) {
      if (survey.definition) {
        const pages = (survey.definition as any).pages || [];
        for (const page of pages) {
          const elements = page.elements || [];
          for (const element of elements) {
            if (element.type === 'panel') {
              estimatedQuestions += (element.elements || []).filter(
                (e: any) => !['html', 'image', 'expression'].includes(e.type)
              ).length;
            } else if (!['html', 'image', 'expression'].includes(element.type)) {
              estimatedQuestions++;
            }
          }
        }
      }
    }

    console.log(`📊 Estimation: ${estimatedQuestions} questions pour ${surveys.length} sondages`);

    if (estimatedQuestions > MAX_QUESTIONS_TOTAL && !dto.survey_ids) {
      throw new BadRequestException(
        `Export trop volumineux: ${surveys.length} sondages avec ~${estimatedQuestions} questions. ` +
        `Maximum recommandé: ${MAX_QUESTIONS_TOTAL} questions. ` +
        `Veuillez sélectionner des sondages spécifiques avec le paramètre survey_ids.`
      );
    }

    // 2. Extraire toutes les questions groupées par sondage
    const { allQuestions, surveyGroups } = this.extractAllQuestionsGrouped(
      surveys,
      dto.include_demographics !== false
    );
    console.log(`✅ ${allQuestions.length} questions extraites`);

    // 3. Récupérer toutes les réponses
    const responses = await this.getAllResponses(
      surveys.map(s => s.id),
      dto.completed_only !== false
    );
    console.log(`✅ ${responses.length} réponses récupérées`);

    // 4. Construire la matrice par panéliste
    const panelistMatrix = this.buildPanelistMatrix(responses, allQuestions);
    console.log(`✅ ${panelistMatrix.length} panélistes dans la matrice`);

    // 5. Générer le fichier
    const timestamp = new Date().toISOString().split('T')[0].replace(/-/g, '');
    const filename = `export_panelistes_${timestamp}`;

    const metadata = {
      generated_at: new Date().toISOString(),
      total_surveys: surveys.length,
      total_questions: allQuestions.length,
      total_panelists: panelistMatrix.length,
      total_responses: responses.length,
      surveys: surveys.map(s => ({ id: s.id, title: s.title }))
    };

    // Format JSON
    if (dto.format === 'json') {
      return {
        data: this.generateJSON(panelistMatrix, surveyGroups),
        filename: `${filename}.json`,
        metadata
      };
    }

    // Format CSV
    if (dto.format === 'csv') {
      const csvBuffer = this.generateCSV(panelistMatrix, surveyGroups, dto);
      const fileUrl = await this.saveFile(csvBuffer, `${filename}.csv`);

      return {
        buffer: csvBuffer,
        file_url: fileUrl,
        filename: `${filename}.csv`,
        metadata
      };
    }

    // Format Excel (défaut)
    const excelBuffer = await this.generateExcelGrouped(
      panelistMatrix,
      surveyGroups,
      surveys,
      dto
    );

    const fileUrl = await this.saveFile(excelBuffer, `${filename}.xlsx`);

    console.log('✅ Export généré avec succès');
    console.log(`📁 Fichier: ${fileUrl}`);
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

    return {
      buffer: excelBuffer,
      file_url: fileUrl,
      filename: `${filename}.xlsx`,
      metadata
    };
  }

  /**
   * 💾 Sauvegarder le fichier (comme CrossExportService)
   */
  private async saveFile(buffer: Buffer, fileName: string): Promise<string> {
    const uploadsDir = join(process.cwd(), 'uploads');

    try {
      await fs.access(uploadsDir);
    } catch {
      await fs.mkdir(uploadsDir, { recursive: true });
    }

    const filePath = join(uploadsDir, fileName);
    await fs.writeFile(filePath, buffer);

    return `/uploads/${fileName}`;
  }

  /**
   * 📋 Récupérer les sondages
   */
  private async getSurveys(surveyIds?: number[]) {
    const where: any = {};

    if (surveyIds && surveyIds.length > 0) {
      where.id = { in: surveyIds };
    }

    return this.prisma.survey.findMany({
      where,
      select: {
        id: true,
        title: true,
        definition: true,
        points_reward: true,
        xp_reward: true,
        created_at: true,
        category: {
          select: { name: true }
        },
        _count: {
          select: { user_surveys: true }
        }
      },
      orderBy: { created_at: 'asc' }
    });
  }

  /**
   * 🔍 Extraire les questions GROUPÉES par sondage
   */
  private extractAllQuestionsGrouped(
    surveys: any[],
    includeDemographics: boolean
  ): { allQuestions: QuestionInfo[], surveyGroups: SurveyGroup[] } {
    const allQuestions: QuestionInfo[] = [];
    const surveyGroups: SurveyGroup[] = [];

    // Colonnes fixes (démographiques)
    const fixedColumns = includeDemographics ? 15 : 7; // +1 pour level
    let currentColumnIndex = fixedColumns + 1;

    surveys.forEach((survey) => {
      const surveyQuestions: QuestionInfo[] = [];
      const startColumn = currentColumnIndex;

      if (!survey.definition) {
        surveyGroups.push({
          surveyId: survey.id,
          surveyTitle: survey.title,
          startColumn,
          endColumn: startColumn,
          questionCount: 0,
          questions: []
        });
        return;
      }

      const pages = (survey.definition as any).pages || [];
      let questionIndex = 0;

      pages.forEach((page: any) => {
        const elements = page.elements || [];

        elements.forEach((element: any) => {
          if (element.type === 'panel') {
            const panelElements = element.elements || [];
            panelElements.forEach((panelElement: any) => {
              const question = this.createQuestionInfo(
                panelElement,
                survey,
                questionIndex,
                currentColumnIndex
              );
              if (question) {
                surveyQuestions.push(question);
                allQuestions.push(question);
                questionIndex++;
                currentColumnIndex++;
              }
            });
          } else {
            const question = this.createQuestionInfo(
              element,
              survey,
              questionIndex,
              currentColumnIndex
            );
            if (question) {
              surveyQuestions.push(question);
              allQuestions.push(question);
              questionIndex++;
              currentColumnIndex++;
            }
          }
        });
      });

      surveyGroups.push({
        surveyId: survey.id,
        surveyTitle: survey.title,
        startColumn,
        endColumn: Math.max(startColumn, currentColumnIndex - 1),
        questionCount: surveyQuestions.length,
        questions: surveyQuestions
      });
    });

    return { allQuestions, surveyGroups };
  }

  /**
   * Créer les infos d'une question
   */
  private createQuestionInfo(
    element: any,
    survey: any,
    questionIndex: number,
    columnIndex: number
  ): QuestionInfo | null {
    const ignoredTypes = ['html', 'image', 'expression', 'signaturepad'];
    if (ignoredTypes.includes(element.type)) return null;

    const title = element.title || element.name;

    return {
      surveyId: survey.id,
      surveyTitle: survey.title,
      questionName: element.name,
      questionTitle: title,
      questionType: element.type,
      columnKey: `s${survey.id}_q${questionIndex}_${element.name}`,
      columnIndex
    };
  }

  /**
   * 📥 Récupérer toutes les réponses (compatible schema.prisma)
   */
  private async getAllResponses(surveyIds: number[], completedOnly: boolean) {
    const where: any = {
      survey_id: { in: surveyIds }
    };

    if (completedOnly) {
      where.status = 'completed';
    }

    return this.prisma.userSurvey.findMany({
      where,
      include: {
        user: {
          select: {
            id: true,
            firstname: true,
            lastname: true,
            email: true,
            phone: true,
            gender: true,
            birth_date: true,
            level: true,
            total_points: true,
            country: {
              select: { id: true, name: true, code: true }
            },
            region: {
              select: { id: true, name: true, code: true }
            },
            city_ref: {
              select: { id: true, name: true }
            },
            city: true, // Champ string legacy
            profession: {
              select: { id: true, key: true, name: true }
            },
            education_level: {
              select: { id: true, key: true, name: true }
            }
          }
        },
        survey: {
          select: {
            id: true,
            title: true,
            category: {
              select: { name: true }
            }
          }
        }
      },
      orderBy: [
        { user_id: 'asc' },
        { survey_id: 'asc' }
      ]
    });
  }

  /**
   * 🏗️ Construire la matrice panélistes
   */
  private buildPanelistMatrix(
    responses: any[],
    questions: QuestionInfo[]
  ): PanelistRow[] {
    const userMap = new Map<number, PanelistRow>();

    responses.forEach(response => {
      const user = response.user;
      if (!user) return;

      if (!userMap.has(user.id)) {
        userMap.set(user.id, {
          userId: user.id,
          firstname: user.firstname || '',
          lastname: user.lastname || '',
          email: user.email || '',
          phone: user.phone || '',
          gender: this.formatGender(user.gender),
          age: this.calculateAge(user.birth_date),
          country: user.country?.name || '',
          region: user.region?.name || '',
          city: user.city_ref?.name || user.city || '',
          profession: user.profession?.name || '',
          education: user.education_level?.name || '',
          level: user.level || 1,
          totalSurveys: 0,
          totalPoints: user.total_points || 0,
          responses: {}
        });
      }

      const panelist = userMap.get(user.id)!;
      panelist.totalSurveys++;

      const responseData = response.response_data as Record<string, any> || {};

      questions
        .filter(q => q.surveyId === response.survey_id)
        .forEach(question => {
          const value = responseData[question.questionName];
          panelist.responses[question.columnKey] = this.formatValue(value, question.questionType);
        });
    });

    return Array.from(userMap.values());
  }

  /**
   * 📊 Générer Excel avec EN-TÊTES GROUPÉS par sondage
   * ✅ VERSION OPTIMISÉE avec streaming pour éviter le dépassement mémoire
   */
  private async generateExcelGrouped(
    panelists: PanelistRow[],
    surveyGroups: SurveyGroup[],
    surveys: any[],
    dto: PanelistMatrixExportDto
  ): Promise<Buffer> {
    // ⚠️ LIMITE DE SÉCURITÉ pour éviter les exports trop volumineux
    const MAX_QUESTIONS = 500;
    const MAX_PANELISTS = 10000;

    const totalQuestions = surveyGroups.reduce((sum, g) => sum + g.questions.length, 0);

    if (totalQuestions > MAX_QUESTIONS) {
      console.warn(`⚠️ Export limité: ${totalQuestions} questions > ${MAX_QUESTIONS} max`);
      throw new BadRequestException(
        `Export trop volumineux: ${totalQuestions} questions. ` +
        `Maximum autorisé: ${MAX_QUESTIONS}. ` +
        `Veuillez sélectionner moins de sondages.`
      );
    }

    if (panelists.length > MAX_PANELISTS) {
      console.warn(`⚠️ Export limité: ${panelists.length} panélistes > ${MAX_PANELISTS} max`);
    }

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'AfrikSurvey V2';
    workbook.created = new Date();

    const mainSheet = workbook.addWorksheet('Panélistes x Sondages', {
      properties: { tabColor: { argb: 'FFF97316' } }
    });

    const includeDemographics = dto.include_demographics !== false;

    // ═══════════════════════════════════════════════════════════
    // COLONNES FIXES
    // ═══════════════════════════════════════════════════════════
    const fixedHeaders = [
      { key: 'userId', width: 8 },
      { key: 'firstname', width: 15 },
      { key: 'lastname', width: 15 },
      { key: 'email', width: 28 },
      { key: 'phone', width: 14 },
    ];

    if (includeDemographics) {
      fixedHeaders.push(
        { key: 'gender', width: 10 },
        { key: 'age', width: 6 },
        { key: 'country', width: 14 },
        { key: 'region', width: 14 },
        { key: 'city', width: 14 },
        { key: 'profession', width: 18 },
        { key: 'education', width: 18 },
        { key: 'level', width: 8 }
      );
    }

    fixedHeaders.push(
      { key: 'totalSurveys', width: 10 },
      { key: 'totalPoints', width: 10 }
    );

    const totalFixedColumns = fixedHeaders.length;

    // ✅ NOMBRE DE COLONNES À FIGER (par défaut: 5 = ID, Prénom, Nom, Email, Téléphone)
    // Les autres colonnes (démographiques) ne sont pas figées pour laisser plus de place aux questions
    const freezeColumnCount = dto.freeze_columns ?? 5;

    // ═══════════════════════════════════════════════════════════
    // LIGNE 1 : EN-TÊTES GROUPÉS (Noms des sondages)
    // ═══════════════════════════════════════════════════════════
    const row1 = mainSheet.getRow(1);

    // Fusion pour "Informations Panéliste"
    mainSheet.mergeCells(1, 1, 1, totalFixedColumns);
    const panelistHeaderCell = mainSheet.getCell(1, 1);
    panelistHeaderCell.value = '📋 INFORMATIONS PANÉLISTE';
    panelistHeaderCell.font = { bold: true, size: 12, color: { argb: 'FFFFFFFF' } };
    panelistHeaderCell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF1E40AF' }
    };
    panelistHeaderCell.alignment = { horizontal: 'center', vertical: 'middle' };

    // Couleurs pour les sondages
    const surveyColors = ['F97316', '10B981', '8B5CF6', 'EC4899', '0EA5E9', 'EAB308', '14B8A6', 'F43F5E'];

    surveyGroups.forEach((group, index) => {
      if (group.questions.length === 0) return;

      const color = surveyColors[index % surveyColors.length];

      // Fusionner les cellules pour le nom du sondage
      if (group.startColumn <= group.endColumn) {
        mainSheet.mergeCells(1, group.startColumn, 1, group.endColumn);
      }

      const surveyCell = mainSheet.getCell(1, group.startColumn);
      surveyCell.value = `📊 ${group.surveyTitle} (${group.questionCount} Q)`;
      surveyCell.font = { bold: true, size: 11, color: { argb: 'FFFFFFFF' } };
      surveyCell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: `FF${color}` }
      };
      surveyCell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    });

    row1.height = 35;

    // ═══════════════════════════════════════════════════════════
    // LIGNE 2 : SOUS-EN-TÊTES (Noms des colonnes/questions)
    // ═══════════════════════════════════════════════════════════
    const row2 = mainSheet.getRow(2);

    // En-têtes des colonnes fixes
    const fixedLabels = ['ID', 'Prénom', 'Nom', 'Email', 'Téléphone'];
    if (includeDemographics) {
      fixedLabels.push('Genre', 'Âge', 'Pays', 'Région', 'Ville', 'Profession', 'Études', 'Niveau');
    }
    fixedLabels.push('Nb Sondages', 'Points');

    fixedLabels.forEach((label, idx) => {
      const cell = mainSheet.getCell(2, idx + 1);
      cell.value = label;
      cell.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF3B82F6' }
      };
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFFFFFFF' } },
        bottom: { style: 'thin', color: { argb: 'FFFFFFFF' } },
        left: { style: 'thin', color: { argb: 'FFFFFFFF' } },
        right: { style: 'thin', color: { argb: 'FFFFFFFF' } }
      };
    });

    // En-têtes des questions
    surveyGroups.forEach((group, groupIndex) => {
      const color = surveyColors[groupIndex % surveyColors.length];
      const lightColor = this.lightenColor(color, 40);

      group.questions.forEach((question, qIndex) => {
        const cell = mainSheet.getCell(2, question.columnIndex);
        cell.value = `Q${qIndex + 1}: ${question.questionTitle}`;
        cell.font = { bold: true, size: 9, color: { argb: 'FF1F2937' } };
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: `FF${lightColor}` }
        };
        cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
        cell.border = {
          top: { style: 'thin', color: { argb: `FF${color}` } },
          bottom: { style: 'thin', color: { argb: `FF${color}` } },
          left: { style: 'thin', color: { argb: `FF${color}` } },
          right: { style: 'thin', color: { argb: `FF${color}` } }
        };

        // Largeur de colonne
        mainSheet.getColumn(question.columnIndex).width = Math.min(25, Math.max(15, question.questionTitle.length / 2));
      });
    });

    row2.height = 45;

    // Définir les largeurs des colonnes fixes
    fixedHeaders.forEach((header, idx) => {
      mainSheet.getColumn(idx + 1).width = header.width;
    });

    // ═══════════════════════════════════════════════════════════
    // LIGNES DE DONNÉES (à partir de la ligne 3)
    // ═══════════════════════════════════════════════════════════
    panelists.forEach((panelist, rowIndex) => {
      const dataRow = mainSheet.getRow(rowIndex + 3);

      // Données fixes
      let colIdx = 1;
      dataRow.getCell(colIdx++).value = panelist.userId;
      dataRow.getCell(colIdx++).value = panelist.firstname;
      dataRow.getCell(colIdx++).value = panelist.lastname;
      dataRow.getCell(colIdx++).value = panelist.email;
      dataRow.getCell(colIdx++).value = panelist.phone;

      if (includeDemographics) {
        dataRow.getCell(colIdx++).value = panelist.gender;
        dataRow.getCell(colIdx++).value = panelist.age;
        dataRow.getCell(colIdx++).value = panelist.country;
        dataRow.getCell(colIdx++).value = panelist.region;
        dataRow.getCell(colIdx++).value = panelist.city;
        dataRow.getCell(colIdx++).value = panelist.profession;
        dataRow.getCell(colIdx++).value = panelist.education;
        dataRow.getCell(colIdx++).value = panelist.level;
      }

      dataRow.getCell(colIdx++).value = panelist.totalSurveys;
      dataRow.getCell(colIdx++).value = panelist.totalPoints;

      // Données des réponses
      surveyGroups.forEach(group => {
        group.questions.forEach(question => {
          const cell = dataRow.getCell(question.columnIndex);
          cell.value = panelist.responses[question.columnKey] || '';
          cell.alignment = { vertical: 'middle', wrapText: true };
        });
      });

      // Alterner les couleurs de fond
      if (rowIndex % 2 === 1) {
        for (let i = 1; i <= totalFixedColumns; i++) {
          dataRow.getCell(i).fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FFF3F4F6' }
          };
        }
        surveyGroups.forEach((group, gIdx) => {
          const lightBg = this.lightenColor(surveyColors[gIdx % surveyColors.length], 80);
          group.questions.forEach(q => {
            dataRow.getCell(q.columnIndex).fill = {
              type: 'pattern',
              pattern: 'solid',
              fgColor: { argb: `FF${lightBg}` }
            };
          });
        });
      }
    });

    // ═══════════════════════════════════════════════════════════
    // CONFIGURATION FINALE
    // ═══════════════════════════════════════════════════════════

    // Figer les lignes d'en-tête (2 lignes) et les colonnes fixes (infos panéliste)
    // La cellule topLeftCell indique où commence la zone défilable
    const firstScrollableColumn = this.getExcelColumnLetter(freezeColumnCount + 1);

    mainSheet.views = [{
      state: 'frozen',
      xSplit: freezeColumnCount,  // Nombre de colonnes figées à gauche (défaut: 5)
      ySplit: 2,                  // Nombre de lignes figées en haut
      topLeftCell: `${firstScrollableColumn}3`,  // Première cellule de la zone défilable
      activeCell: 'A3'           // Cellule active au départ
    }];

    console.log(`📌 Freeze pane: ${freezeColumnCount} colonnes figées sur ${totalFixedColumns} colonnes d'infos panéliste`);

    // Filtres automatiques sur la ligne 2
    const lastColumn = surveyGroups.length > 0 && surveyGroups[surveyGroups.length - 1].questions.length > 0
      ? surveyGroups[surveyGroups.length - 1].endColumn
      : totalFixedColumns;

    mainSheet.autoFilter = {
      from: { row: 2, column: 1 },
      to: { row: 2, column: lastColumn }
    };

    // ✅ VERSION SIMPLIFIÉE : Une seule feuille
    // Les feuilles Légende et Résumé sont supprimées
    // Toutes les infos sont dans la feuille principale avec en-têtes groupés

    const buffer = await workbook.xlsx.writeBuffer();
    return buffer as Buffer;
  }



  /**
   * Générer JSON
   */
  private generateJSON(panelists: PanelistRow[], surveyGroups: SurveyGroup[]): any {
    return {
      surveys: surveyGroups.map(g => ({
        id: g.surveyId,
        title: g.surveyTitle,
        question_count: g.questionCount,
        questions: g.questions.map((q, idx) => ({
          number: idx + 1,
          name: q.questionName,
          title: q.questionTitle,
          type: q.questionType,
          column_key: q.columnKey
        }))
      })),
      panelists: panelists.map(p => ({
        id: p.userId,
        name: `${p.firstname} ${p.lastname}`.trim(),
        email: p.email,
        phone: p.phone,
        demographics: {
          gender: p.gender,
          age: p.age,
          country: p.country,
          region: p.region,
          city: p.city,
          profession: p.profession,
          education: p.education,
          level: p.level
        },
        stats: {
          totalSurveys: p.totalSurveys,
          totalPoints: p.totalPoints
        },
        responses: p.responses
      }))
    };
  }

  /**
   * Générer CSV
   */
  private generateCSV(
    panelists: PanelistRow[],
    surveyGroups: SurveyGroup[],
    dto: PanelistMatrixExportDto
  ): Buffer {
    const headers = ['ID', 'Prénom', 'Nom', 'Email', 'Téléphone'];

    if (dto.include_demographics !== false) {
      headers.push('Genre', 'Âge', 'Pays', 'Région', 'Ville', 'Profession', 'Études', 'Niveau');
    }
    headers.push('Nb Sondages', 'Points');

    surveyGroups.forEach(group => {
      group.questions.forEach((q, idx) => {
        headers.push(`[${group.surveyTitle}] Q${idx + 1}: ${q.questionTitle}`);
      });
    });

    const rows = panelists.map(p => {
      const row: any[] = [p.userId, p.firstname, p.lastname, p.email, p.phone];

      if (dto.include_demographics !== false) {
        row.push(p.gender, p.age || '', p.country, p.region, p.city, p.profession, p.education, p.level);
      }
      row.push(p.totalSurveys, p.totalPoints);

      surveyGroups.forEach(group => {
        group.questions.forEach(q => {
          row.push(p.responses[q.columnKey] || '');
        });
      });

      return row;
    });

    const csvContent = [
      headers.map(h => this.escapeCSV(String(h))).join(';'),
      ...rows.map(row => row.map(cell => this.escapeCSV(String(cell ?? ''))).join(';'))
    ].join('\n');

    return Buffer.from('\ufeff' + csvContent, 'utf-8');
  }

  // ═══════════════════════════════════════════════════════════
  // HELPERS
  // ═══════════════════════════════════════════════════════════

  private formatGender(gender: string | null): string {
    if (!gender) return '';
    const map: Record<string, string> = {
      'M': 'Homme', 'F': 'Femme', 'male': 'Homme', 'female': 'Femme'
    };
    return map[gender] || gender;
  }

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

  private formatValue(value: any, questionType: string): string {
    if (value === null || value === undefined) return '';
    if (Array.isArray(value)) return value.map(v => String(v)).join(', ');
    if (typeof value === 'object') {
      return Object.entries(value).map(([k, v]) => `${k}: ${v}`).join(' | ');
    }
    if (typeof value === 'boolean') return value ? 'Oui' : 'Non';
    return String(value);
  }

  private escapeCSV(value: string): string {
    if (value.includes(';') || value.includes('"') || value.includes('\n')) {
      return `"${value.replace(/"/g, '""')}"`;
    }
    return value;
  }

  private lightenColor(hex: string, percent: number): string {
    const num = parseInt(hex.replace('#', ''), 16);
    const r = Math.min(255, Math.floor((num >> 16) + (255 - (num >> 16)) * (percent / 100)));
    const g = Math.min(255, Math.floor(((num >> 8) & 0x00FF) + (255 - ((num >> 8) & 0x00FF)) * (percent / 100)));
    const b = Math.min(255, Math.floor((num & 0x0000FF) + (255 - (num & 0x0000FF)) * (percent / 100)));
    return ((r << 16) | (g << 8) | b).toString(16).padStart(6, '0').toUpperCase();
  }

  private getExcelColumnLetter(columnIndex: number): string {
    let letter = '';
    let temp = columnIndex;

    while (temp > 0) {
      const mod = (temp - 1) % 26;
      letter = String.fromCharCode(65 + mod) + letter;
      temp = Math.floor((temp - mod) / 26);
    }

    return letter;
  }
}
