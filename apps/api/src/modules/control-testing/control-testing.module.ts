import { Module } from '@nestjs/common';
import { ControlTestingService } from './control-testing.service';
import { ControlTestingController } from './control-testing.controller';

@Module({
  controllers: [ControlTestingController],
  providers: [ControlTestingService],
  exports: [ControlTestingService],
})
export class ControlTestingModule {}
