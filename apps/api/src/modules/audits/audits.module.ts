import { Module } from '@nestjs/common';
import { AuditsService } from './audits.service';
import { AuditsController } from './audits.controller';
import { AuditSamplingService } from './audit-sampling.service';
import { WorkflowsModule } from '../workflows/workflows.module';

@Module({
  // WorkflowsModule export `WorkflowTriggerDispatcher` — needed by
  // AuditsService.requestRetest to fire `finding.retest_requested`.
  imports: [WorkflowsModule],
  controllers: [AuditsController],
  providers: [AuditsService, AuditSamplingService],
  exports: [AuditsService, AuditSamplingService],
})
export class AuditsModule {}
