import { IntersectionType, OmitType, PartialType } from '@nestjs/swagger';
import { BaseItemDto } from './base-item.dto';
import { SearchQueryDto } from '@common/dto/search-query.dto';
import { IsEmpty } from 'class-validator';

export class QueryItemDto extends IntersectionType(
  PartialType(OmitType(BaseItemDto, ['description', 'imageFileId'])),
  SearchQueryDto,
) {
  @IsEmpty()
  storeId?: string | undefined;
}
