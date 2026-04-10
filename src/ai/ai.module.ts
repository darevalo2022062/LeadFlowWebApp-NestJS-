import { Module } from '@nestjs/common';
import { LeadClassifierService } from './lead-classifier.service';

@Module({
  providers: [LeadClassifierService],
  exports: [LeadClassifierService],
})
export class AiModule {}
