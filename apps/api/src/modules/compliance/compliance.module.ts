import { Module } from '@nestjs/common';
import { ComplianceService } from './compliance.service';
import { ComplianceScoringService } from './compliance-scoring.service';
import { ComplianceController } from './compliance.controller';
import { FrameworksModule } from '../frameworks/frameworks.module';

@Module({
  imports: [FrameworksModule],
  controllers: [ComplianceController],
  providers: [ComplianceService, ComplianceScoringService],
  exports: [ComplianceService, ComplianceScoringService],
})
export class ComplianceModule {}
