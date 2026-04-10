import { Module } from '@nestjs/common';
import { MetaApiService } from './meta-api.service';
import { InsightsCron } from './insights.cron';

@Module({
  providers: [MetaApiService, InsightsCron],
  exports: [MetaApiService],
})
export class MetaApiModule {}
