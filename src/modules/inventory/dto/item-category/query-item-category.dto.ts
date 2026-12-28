import { IntersectionType, PartialType } from '@nestjs/swagger';
import { BaseItemCategoryDto } from './base-item-category.dto';
import { SearchQueryDto } from '@common/dto/search-query.dto';

export class QueryItemCategoryDto extends IntersectionType(
  PartialType(BaseItemCategoryDto),
  SearchQueryDto,
) {}
