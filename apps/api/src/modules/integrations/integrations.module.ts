import { Module } from '@nestjs/common';
import { IntegrationsController } from './integrations.controller';
import { IntegrationWebhooksController } from './webhooks.controller';
import { IntegrationsService } from './integrations.service';
import { AwsConnectorService } from './connectors/aws.connector';
import { SlackConnectorService } from './connectors/slack.connector';
import { JiraConnectorService } from './connectors/jira.connector';
import { ServiceNowConnectorService } from './connectors/servicenow.connector';
import { PagerDutyConnectorService } from './connectors/pagerduty.connector';
import { AzureConnectorService } from './connectors/azure.connector';
import { GcpConnectorService } from './connectors/gcp.connector';
import { OciConnectorService } from './connectors/oci.connector';
import { OracleDbConnectorService } from './connectors/oracle-db.connector';
import { PrismaModule } from '../../database/prisma.module';
import { CredentialVaultModule } from '../../common/services/credential-vault.module';

@Module({
  imports: [PrismaModule, CredentialVaultModule],
  controllers: [IntegrationsController, IntegrationWebhooksController],
  providers: [
    IntegrationsService,
    AwsConnectorService,
    AzureConnectorService,
    GcpConnectorService,
    OciConnectorService,
    OracleDbConnectorService,
    SlackConnectorService,
    JiraConnectorService,
    ServiceNowConnectorService,
    PagerDutyConnectorService,
  ],
  exports: [IntegrationsService, AwsConnectorService, AzureConnectorService, GcpConnectorService],
})
export class IntegrationsModule {}
