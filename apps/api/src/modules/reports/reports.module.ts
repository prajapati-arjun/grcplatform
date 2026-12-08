import { Module } from '@nestjs/common';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';
import { PdfGeneratorService } from './generators/pdf-generator.service';
import { ExcelGeneratorService } from './generators/excel-generator.service';
import { ComplianceAggregator } from './aggregators/compliance-aggregator';
import { RiskAggregator } from './aggregators/risk-aggregator';
import { AuditAggregator } from './aggregators/audit-aggregator';
import { EvidenceAggregator } from './aggregators/evidence-aggregator';
import { VendorAggregator } from './aggregators/vendor-aggregator';
import { ExecutiveAggregator } from './aggregators/executive-aggregator';
import { AuditSummaryAggregator } from './aggregators/audit-summary.aggregator';
import { EvidenceStatusAggregator } from './aggregators/evidence-status.aggregator';
import { VendorRiskAggregator } from './aggregators/vendor-risk.aggregator';

@Module({
  controllers: [ReportsController],
  providers: [
    ReportsService,
    PdfGeneratorService,
    ExcelGeneratorService,
    ComplianceAggregator,
    RiskAggregator,
    AuditAggregator,
    EvidenceAggregator,
    VendorAggregator,
    ExecutiveAggregator,
    AuditSummaryAggregator,
    EvidenceStatusAggregator,
    VendorRiskAggregator,
  ],
  exports: [ReportsService],
})
export class ReportsModule {}
