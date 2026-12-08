import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bull';
import { PrismaModule } from '../../database/prisma.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { WorkflowsService } from './workflows.service';
import {
  WorkflowExecutionsController,
  WorkflowsController,
} from './workflows.controller';
import { WorkflowExecutionService } from './workflow-execution.service';
import { WorkflowExecutionProcessor } from './workflow-execution.processor';
import { WorkflowTriggerDispatcher } from './workflow-trigger-dispatcher.service';
import { NotificationStepHandler } from './step-handlers/notification.handler';
import { TaskStepHandler } from './step-handlers/task.handler';
import { HttpCallStepHandler } from './step-handlers/http-call.handler';
import { WaitStepHandler } from './step-handlers/wait.handler';
import { ApprovalStepHandler } from './step-handlers/approval.handler';

@Module({
  imports: [
    PrismaModule,
    NotificationsModule,
    // BullMQ queue used by the runner. The connection comes from
    // BullModule.forRootAsync in app.module.ts.
    BullModule.registerQueue({ name: 'workflow-execution' }),
  ],
  controllers: [WorkflowsController, WorkflowExecutionsController],
  providers: [
    WorkflowsService,
    WorkflowExecutionService,
    WorkflowExecutionProcessor,
    WorkflowTriggerDispatcher,
    NotificationStepHandler,
    TaskStepHandler,
    HttpCallStepHandler,
    WaitStepHandler,
    ApprovalStepHandler,
  ],
  exports: [WorkflowsService, WorkflowExecutionService, WorkflowTriggerDispatcher],
})
export class WorkflowsModule {}
