import { IntersectionType, PartialType } from '@nestjs/swagger';
import { BaseStockAdjustmentDto } from './base-stock-adjustment.dto';
import { SearchQueryDto } from '@common/dto/search-query.dto';

export class QueryStockAdjustmentDto extends IntersectionType(
  PartialType(BaseStockAdjustmentDto),
  SearchQueryDto,
) {}
