import { Module } from '@nestjs/common';
import { AttemptsModule } from '../attempts/attempts.module.js';
import { AiController } from './ai.controller.js';
import { AiService } from './ai.service.js';
import { ExplanationReviewController } from './explanation-review.controller.js';
import { ExplanationReviewService } from './explanation-review.service.js';

@Module({
  imports: [AttemptsModule],
  controllers: [AiController, ExplanationReviewController],
  providers: [AiService, ExplanationReviewService],
})
export class AiModule {}
