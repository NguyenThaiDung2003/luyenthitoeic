import { Module } from '@nestjs/common';
import { AttemptsModule } from '../attempts/attempts.module.js';
import { StatsModule } from '../stats/stats.module.js';
import { AiController } from './ai.controller.js';
import { AiService } from './ai.service.js';
import { AttemptFeedbackService } from './attempt-feedback.service.js';
import { ExplanationReviewController } from './explanation-review.controller.js';
import { ExplanationReviewService } from './explanation-review.service.js';
import { GeminiClient } from './gemini.client.js';

@Module({
  imports: [AttemptsModule, StatsModule],
  controllers: [AiController, ExplanationReviewController],
  // GeminiClient chỉ dùng cho nhận xét sau bài; giải thích đáp án vẫn được sinh sẵn bằng script
  providers: [AiService, AttemptFeedbackService, ExplanationReviewService, GeminiClient],
})
export class AiModule {}
