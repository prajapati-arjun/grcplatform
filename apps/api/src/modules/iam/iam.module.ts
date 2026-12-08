import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { IamService } from './iam.service';
import { IamController } from './iam.controller';

@Module({
  imports: [PrismaModule],
  providers: [IamService],
  controllers: [IamController],
  exports: [IamService],
})
export class IamModule {}
