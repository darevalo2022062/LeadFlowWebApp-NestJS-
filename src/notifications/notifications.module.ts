import { Module } from '@nestjs/common';
import { DailySummaryCron } from './daily-summary.cron';
import { WeeklyReportCron } from './weekly-report.cron';

@Module({
  providers: [DailySummaryCron, WeeklyReportCron],
})
export class NotificationsModule {}
