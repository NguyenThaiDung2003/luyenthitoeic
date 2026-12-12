import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ExplanationStatus, type Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { MAX_EXPLANATION_WORDS, validateExplanation } from './explanation.schema.js';
import type { ExplanationContentDto, ListExplanationsQuery } from './explanation-review.dto.js';

const INCLUDE = {
  question: {
    select: {
      id: true,
      part: true,
      content: true,
      options: true,
      correctOption: true,
      explanation: true,
      topic: { select: { id: true, name: true } },
      passage: { select: { title: true, content: true } },
    },
  },
  reviewedBy: { select: { fullName: true } },
} satisfies Prisma.AiExplanationInclude;

// Giáo viên duyệt lời giải thích sinh sẵn trước khi học viên được xem
@Injectable()
export class ExplanationReviewService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: ListExplanationsQuery) {
    const where: Prisma.AiExplanationWhereInput = {
      status: query.status,
      question: { archivedAt: null, topicId: query.topicId },
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.aiExplanation.findMany({
        where,
        include: INCLUDE,
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.aiExplanation.count({ where }),
    ]);
    return { items, total, page: query.page, pageSize: query.pageSize };
  }

  async get(id: string) {
    const explanation = await this.prisma.aiExplanation.findUnique({ where: { id }, include: INCLUDE });
    if (!explanation) throw new NotFoundException('Không tìm thấy lời giải thích');
    return explanation;
  }

  // Sửa nội dung không đổi trạng thái: bản đã duyệt vẫn hiển thị, với nội dung mới
  async update(id: string, content: ExplanationContentDto) {
    await this.get(id);
    const checked = validateExplanation(content);
    if (!checked) {
      throw new BadRequestException(`Nội dung không được để trống và tổng không quá ${MAX_EXPLANATION_WORDS} từ`);
    }
    return this.prisma.aiExplanation.update({ where: { id }, data: { content: checked }, include: INCLUDE });
  }

  async review(id: string, status: ExplanationStatus, reviewerId: string) {
    await this.get(id);
    return this.prisma.aiExplanation.update({
      where: { id },
      data: { status, reviewedById: reviewerId, reviewedAt: new Date() },
      include: INCLUDE,
    });
  }
}
