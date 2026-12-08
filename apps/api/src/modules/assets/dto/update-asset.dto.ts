import { PartialType } from '@nestjs/swagger';
import { CreateAssetDto } from './create-asset.dto';

export { CreateAssetDto };
export class UpdateAssetDto extends PartialType(CreateAssetDto) {}
