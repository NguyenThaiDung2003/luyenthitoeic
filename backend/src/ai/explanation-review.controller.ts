import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { type AuthUser, CurrentUser, Roles } from '../auth/decorators.js';
import { ExplanationStatus, Role } from '../generated/prisma/client.js';
import { ListExplanationsQuery, UpdateExplanationDto } from './explanation-review.dto.js';
import { ExplanationReviewService } from './explanation-review.service.js';

@Roles(Role.TEACHER)
@Controller('teacher/ai-explanations')
export class ExplanationReviewController {
  constructor(private readonly review: ExplanationReviewService) {}

  @Get()
  list(@Query() query: ListExplanationsQuery) {
    return this.review.list(query);
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.review.get(id);
  }

  @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateExplanationDto) {
    return this.review.update(id, dto.content);
  }

  @HttpCode(200)
  @Post(':id/approve')
  approve(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.review.review(id, ExplanationStatus.APPROVED, user.id);
  }

  @HttpCode(200)
  @Post(':id/reject')
  reject(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.review.review(id, ExplanationStatus.REJECTED, user.id);
  }
}
