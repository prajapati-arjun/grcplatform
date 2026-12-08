import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import {
  CreateQuestionnaireDto,
  QuestionnaireStatus,
  SubmitResponsesDto,
  UpdateQuestionnaireDto,
} from './dto/create-questionnaire.dto';
import { PaginationQueryDto, PaginatedResponseDto } from '../../common/dto/pagination.dto';
import {
  getTemplate,
  getAvailableTemplates,
  QuestionDomain,
  QuestionResponseType,
} from './data/questionnaire-templates';

@Injectable()
export class VendorQuestionnairesService {
  private readonly logger = new Logger(VendorQuestionnairesService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Create a questionnaire from a built-in template or as a custom (empty) questionnaire.
   */
  async createFromTemplate(
    vendorId: string,
    tenantId: string,
    dto: CreateQuestionnaireDto,
    createdById: string,
  ): Promise<any> {
    // Validate vendor exists
    const vendor = await (this.prisma as any).vendor.findFirst({
      where: { id: vendorId, tenantId, deletedAt: null },
    });
    if (!vendor) throw new NotFoundException(`Vendor ${vendorId} not found`);

    const templateName = dto.templateName;
    const template = getTemplate(templateName);

    if (templateName !== 'Custom' && !template) {
      throw new BadRequestException(
        `Unknown template "${templateName}". Available: ${getAvailableTemplates().join(', ')}, Custom`,
      );
    }

    // Create questionnaire with questions in a transaction
    const questionnaire = await (this.prisma as any).$transaction(async (tx: any) => {
      const q = await tx.vendorQuestionnaire.create({
        data: {
          vendorId,
          tenantId,
          title: dto.title,
          description: dto.description,
          templateName,
          status: QuestionnaireStatus.DRAFT,
          createdById,
        },
      });

      // If using a template, create pre-loaded questions
      if (template) {
        const questionsData = template.questions.map((tq, index) => ({
          questionnaireId: q.id,
          code: tq.code,
          domain: tq.domain,
          question: tq.question,
          responseType: tq.responseType,
          weight: tq.weight,
          guidance: tq.guidance ?? null,
          sortOrder: index,
        }));

        await tx.vendorQuestion.createMany({ data: questionsData });
      }

      return q;
    });

    this.logger.log(
      `Questionnaire created: ${questionnaire.id} (template: ${templateName}) for vendor ${vendorId}`,
    );

    return this.findOne(questionnaire.id, vendorId, tenantId);
  }

  /**
   * List questionnaires for a vendor.
   */
  async findAll(
    vendorId: string,
    tenantId: string,
    query: PaginationQueryDto,
  ): Promise<PaginatedResponseDto<any>> {
    const { skip, limit = 20 } = query;

    const where: any = { vendorId, tenantId };

    const [data, total] = await Promise.all([
      (this.prisma as any).vendorQuestionnaire.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          createdBy: { select: { id: true, firstName: true, lastName: true } },
          _count: { select: { questions: true, responses: true } },
        },
      }),
      (this.prisma as any).vendorQuestionnaire.count({ where }),
    ]);

    return PaginatedResponseDto.of(data, total, query);
  }

  /**
   * Get a single questionnaire with all questions and responses.
   */
  async findOne(id: string, vendorId: string, tenantId: string): Promise<any> {
    const questionnaire = await (this.prisma as any).vendorQuestionnaire.findFirst({
      where: { id, vendorId, tenantId },
      include: {
        createdBy: { select: { id: true, firstName: true, lastName: true } },
        questions: {
          orderBy: { sortOrder: 'asc' },
        },
        responses: {
          include: {
            question: { select: { id: true, code: true, question: true, domain: true } },
          },
        },
      },
    });

    if (!questionnaire) {
      throw new NotFoundException(`Questionnaire ${id} not found`);
    }

    return questionnaire;
  }

  /**
   * Mark a questionnaire as SENT — ready for vendor to respond.
   */
  async sendToVendor(
    questionnaireId: string,
    vendorId: string,
    tenantId: string,
  ): Promise<any> {
    const questionnaire = await this.findOne(questionnaireId, vendorId, tenantId);

    if (questionnaire.status !== QuestionnaireStatus.DRAFT) {
      throw new BadRequestException(
        `Cannot send questionnaire in status "${questionnaire.status}". Must be DRAFT.`,
      );
    }

    if (!questionnaire.questions || questionnaire.questions.length === 0) {
      throw new BadRequestException('Cannot send a questionnaire with no questions.');
    }

    const updated = await (this.prisma as any).vendorQuestionnaire.update({
      where: { id: questionnaireId },
      data: {
        status: QuestionnaireStatus.SENT,
        sentAt: new Date(),
        updatedAt: new Date(),
      },
    });

    // Create a notification record for the vendor (if notification model exists)
    try {
      await (this.prisma as any).notification.create({
        data: {
          tenantId,
          type: 'VENDOR_QUESTIONNAIRE_SENT',
          title: `Questionnaire "${questionnaire.title}" sent`,
          message: `A security questionnaire has been sent and is awaiting vendor response.`,
          resourceType: 'VendorQuestionnaire',
          resourceId: questionnaireId,
        },
      });
    } catch {
      // Notification model may not exist yet — non-critical
      this.logger.warn(`Could not create notification for questionnaire ${questionnaireId}`);
    }

    this.logger.log(`Questionnaire ${questionnaireId} sent to vendor ${vendorId}`);
    return updated;
  }

  /**
   * Submit vendor responses to a questionnaire.
   */
  async submitResponses(
    questionnaireId: string,
    vendorId: string,
    tenantId: string,
    dto: SubmitResponsesDto,
    submittedById?: string,
  ): Promise<any> {
    const questionnaire = await this.findOne(questionnaireId, vendorId, tenantId);

    const allowedStatuses = [
      QuestionnaireStatus.SENT,
      QuestionnaireStatus.IN_PROGRESS,
    ];
    if (!allowedStatuses.includes(questionnaire.status as QuestionnaireStatus)) {
      throw new BadRequestException(
        `Cannot submit responses for questionnaire in status "${questionnaire.status}".`,
      );
    }

    // Validate that all questionIds reference real questions in this questionnaire
    const questionIds = new Set(
      questionnaire.questions.map((q: any) => q.id),
    );
    for (const r of dto.responses) {
      if (!questionIds.has(r.questionId)) {
        throw new BadRequestException(
          `Question "${r.questionId}" does not belong to this questionnaire.`,
        );
      }
    }

    // Upsert responses in a transaction
    await (this.prisma as any).$transaction(async (tx: any) => {
      for (const r of dto.responses) {
        await tx.vendorResponse.upsert({
          where: {
            questionnaireId_questionId: {
              questionnaireId,
              questionId: r.questionId,
            },
          },
          create: {
            questionnaireId,
            questionId: r.questionId,
            response: r.response,
            notes: r.notes,
            evidenceUrl: r.evidenceUrl,
            submittedById,
          },
          update: {
            response: r.response,
            notes: r.notes,
            evidenceUrl: r.evidenceUrl,
            updatedAt: new Date(),
          },
        });
      }

      await tx.vendorQuestionnaire.update({
        where: { id: questionnaireId },
        data: {
          status: QuestionnaireStatus.SUBMITTED,
          submittedAt: new Date(),
          updatedAt: new Date(),
        },
      });
    });

    this.logger.log(
      `Questionnaire ${questionnaireId} responses submitted (${dto.responses.length} answers)`,
    );

    return this.findOne(questionnaireId, vendorId, tenantId);
  }

  /**
   * Score a questionnaire based on submitted responses.
   *
   * Scoring methodology:
   * - YES_NO: YES = 100%, NO = 0%
   * - YES_NO_NA: YES = 100%, NO = 0%, N/A = excluded
   * - RATING_1_5: value / 5 * 100
   * - TEXT / MULTIPLE_CHOICE: not auto-scored (neutral)
   *
   * Each question has a weight; final score is weighted average per domain and overall.
   */
  async scoreQuestionnaire(
    questionnaireId: string,
    vendorId: string,
    tenantId: string,
  ): Promise<any> {
    const questionnaire = await this.findOne(questionnaireId, vendorId, tenantId);

    if (questionnaire.status !== QuestionnaireStatus.SUBMITTED) {
      throw new BadRequestException(
        `Questionnaire must be in SUBMITTED status to score. Current: "${questionnaire.status}".`,
      );
    }

    const questions: any[] = questionnaire.questions;
    const responses: any[] = questionnaire.responses;
    const responseMap = new Map(responses.map((r: any) => [r.questionId, r]));

    // Calculate domain scores
    const domainScores: Record<string, { totalWeight: number; weightedScore: number; count: number }> = {};
    let overallTotalWeight = 0;
    let overallWeightedScore = 0;

    for (const q of questions) {
      const resp = responseMap.get(q.id);
      if (!resp) continue;

      const score = this.calculateQuestionScore(resp.response, q.responseType);
      if (score === null) continue; // N/A or non-scorable

      const domain = q.domain as string;
      if (!domainScores[domain]) {
        domainScores[domain] = { totalWeight: 0, weightedScore: 0, count: 0 };
      }

      domainScores[domain].totalWeight += q.weight;
      domainScores[domain].weightedScore += score * q.weight;
      domainScores[domain].count += 1;

      overallTotalWeight += q.weight;
      overallWeightedScore += score * q.weight;
    }

    // Compute percentages
    const domainResults: Record<string, { score: number; answeredCount: number }> = {};
    for (const [domain, data] of Object.entries(domainScores)) {
      domainResults[domain] = {
        score: data.totalWeight > 0 ? Math.round((data.weightedScore / data.totalWeight) * 100) : 0,
        answeredCount: data.count,
      };
    }

    const overallScore =
      overallTotalWeight > 0
        ? Math.round((overallWeightedScore / overallTotalWeight) * 100)
        : 0;

    const riskLevel = this.deriveRiskLevel(overallScore);

    // Persist scores
    const updated = await (this.prisma as any).vendorQuestionnaire.update({
      where: { id: questionnaireId },
      data: {
        status: QuestionnaireStatus.SCORED,
        overallScore,
        riskLevel,
        domainScores: domainResults,
        scoredAt: new Date(),
        updatedAt: new Date(),
      },
    });

    this.logger.log(
      `Questionnaire ${questionnaireId} scored: ${overallScore}/100 (${riskLevel})`,
    );

    return {
      ...updated,
      domainScores: domainResults,
      overallScore,
      riskLevel,
    };
  }

  /**
   * Get a summary report for a scored questionnaire.
   */
  async getQuestionnaireReport(
    questionnaireId: string,
    vendorId: string,
    tenantId: string,
  ): Promise<any> {
    const questionnaire = await this.findOne(questionnaireId, vendorId, tenantId);

    const questions: any[] = questionnaire.questions;
    const responses: any[] = questionnaire.responses;
    const responseMap = new Map(responses.map((r: any) => [r.questionId, r]));

    // Group questions by domain
    const domainGroups: Record<string, any[]> = {};
    for (const q of questions) {
      const domain = q.domain as string;
      if (!domainGroups[domain]) domainGroups[domain] = [];
      const resp = responseMap.get(q.id);
      domainGroups[domain].push({
        code: q.code,
        question: q.question,
        weight: q.weight,
        response: resp?.response ?? null,
        notes: resp?.notes ?? null,
        evidenceUrl: resp?.evidenceUrl ?? null,
        score: resp
          ? this.calculateQuestionScore(resp.response, q.responseType)
          : null,
      });
    }

    return {
      id: questionnaire.id,
      title: questionnaire.title,
      templateName: questionnaire.templateName,
      status: questionnaire.status,
      overallScore: questionnaire.overallScore ?? null,
      riskLevel: questionnaire.riskLevel ?? null,
      domainScores: questionnaire.domainScores ?? null,
      totalQuestions: questions.length,
      totalResponses: responses.length,
      completionRate:
        questions.length > 0
          ? Math.round((responses.length / questions.length) * 100)
          : 0,
      domainBreakdown: domainGroups,
      sentAt: questionnaire.sentAt,
      submittedAt: questionnaire.submittedAt,
      scoredAt: questionnaire.scoredAt,
      createdAt: questionnaire.createdAt,
    };
  }

  /**
   * Calculate individual question score based on response type.
   * Returns a value between 0 and 1, or null if not scorable.
   */
  private calculateQuestionScore(
    response: string,
    responseType: string,
  ): number | null {
    const normalized = response?.toUpperCase().trim();

    switch (responseType) {
      case QuestionResponseType.YES_NO:
        return normalized === 'YES' ? 1 : 0;

      case QuestionResponseType.YES_NO_NA:
        if (normalized === 'YES') return 1;
        if (normalized === 'NO') return 0;
        return null; // N/A — excluded from scoring

      case QuestionResponseType.RATING_1_5: {
        const val = parseInt(response, 10);
        if (isNaN(val) || val < 1 || val > 5) return null;
        return val / 5;
      }

      case QuestionResponseType.TEXT:
      case QuestionResponseType.MULTIPLE_CHOICE:
        return null; // Cannot auto-score

      default:
        return null;
    }
  }

  /**
   * Derive risk level from overall percentage score.
   */
  private deriveRiskLevel(score: number): string {
    if (score >= 85) return 'LOW';
    if (score >= 70) return 'MEDIUM';
    if (score >= 50) return 'HIGH';
    return 'CRITICAL';
  }
}
