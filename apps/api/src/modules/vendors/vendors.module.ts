import { Module } from '@nestjs/common';
import { VendorsService } from './vendors.service';
import { VendorsController } from './vendors.controller';
import { VendorQuestionnairesService } from './vendor-questionnaires.service';
import { VendorQuestionnairesController } from './vendor-questionnaires.controller';
import { VendorContractsService } from './vendor-contracts.service';
import {
  VendorContractsController,
  VendorContractsGlobalController,
} from './vendor-contracts.controller';
import { VendorScorecardsService } from './vendor-scorecards.service';
import {
  VendorScorecardsController,
  VendorScorecardsGlobalController,
} from './vendor-scorecards.controller';
import { VendorContactsService } from './vendor-contacts.service';
import { VendorContactsController } from './vendor-contacts.controller';
import { VendorCertificatesService } from './vendor-certificates.service';
import { VendorCertificatesController } from './vendor-certificates.controller';
import { VendorRiskService } from './vendor-risk.service';
import { VendorRiskController } from './vendor-risk.controller';
import { VendorComplianceService } from './vendor-compliance.service';
import { VendorComplianceController } from './vendor-compliance.controller';

@Module({
  controllers: [
    VendorsController,
    VendorQuestionnairesController,
    VendorContractsController,
    VendorContractsGlobalController,
    VendorScorecardsController,
    VendorScorecardsGlobalController,
    VendorContactsController,
    VendorCertificatesController,
    VendorRiskController,
    VendorComplianceController,
  ],
  providers: [
    VendorsService,
    VendorQuestionnairesService,
    VendorContractsService,
    VendorScorecardsService,
    VendorContactsService,
    VendorCertificatesService,
    VendorRiskService,
    VendorComplianceService,
  ],
  exports: [
    VendorsService,
    VendorQuestionnairesService,
    VendorContractsService,
    VendorScorecardsService,
    VendorContactsService,
    VendorCertificatesService,
    VendorRiskService,
    VendorComplianceService,
  ],
})
export class VendorsModule {}
