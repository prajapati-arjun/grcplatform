import { Module } from '@nestjs/common';
import { RisksService } from './risks.service';
import { RisksController } from './risks.controller';
import { RiskScoringService } from './risk-scoring.service';
import { RiskScoringCronService } from './risk-scoring-cron.service';
import { WorkflowsModule } from '../workflows/workflows.module';

@Module({
  // WorkflowsModule exports `WorkflowTriggerDispatcher` — needed by
  // RiskScoringService to fire `risk.threshold_breached` when a
  // residual score crosses the configured tolerance.
  imports: [WorkflowsModule],
  controllers: [RisksController],
  providers: [RisksService, RiskScoringService, RiskScoringCronService],
  exports: [RisksService, RiskScoringService],
})
export class RisksModule {}
