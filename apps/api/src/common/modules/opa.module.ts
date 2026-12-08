import { Global, Module } from '@nestjs/common';
import { OpaClientService } from '../services/opa-client.service';

@Global()
@Module({
  providers: [OpaClientService],
  exports: [OpaClientService],
})
export class OpaModule {}
