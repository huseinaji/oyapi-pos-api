import { Injectable, NotFoundException } from "@nestjs/common";
import { BaseService, FindAllOptions, TxOptions } from "../../../common/base/base.service";
import { ItemCategory } from "../entities/item-category.entity";
import { InjectModel } from "@nestjs/sequelize";
import { PaginationDto } from "@common/dto/pagination.dto";
import { QueryItemCategoryDto } from "../dto/item-category/query-item-category.dto";
import { Op } from "sequelize";

@Injectable()
export class ItemCategoryService extends BaseService<ItemCategory> {
  constructor(
    @InjectModel(ItemCategory) protected model: typeof ItemCategory
  ) {
    super(model);
  }

  async removeForStore(id: string, storeId: string): Promise<boolean> {
    const deletedCount = await this.model.destroy({
      where: { id, storeId },
    });

    if (!deletedCount) {
      throw new NotFoundException('ItemCategory not found');
    }

    return true;
  }

  async findAndCountAll(
    findAllOptions: FindAllOptions<QueryItemCategoryDto>,
    pagination?: PaginationDto,
    options?: TxOptions,
  ): Promise<{ rows: ItemCategory[]; count: number }> {
    const { q, ...filters } = findAllOptions.queryDto;
    const searchTerm = q?.trim();
    const where = searchTerm
      ? {
          ...filters,
          name: { [Op.iLike]: `%${searchTerm}%` },
        }
      : filters;

    return this.model.findAndCountAll({
      where,
      order: [['createdAt', 'DESC']],
      ...(pagination?.getPagination() ?? {}),
      ...options,
    });
  }
}
