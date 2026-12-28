import { describe, expect, it, mock } from 'bun:test';
import { StoreStockController } from '../store-stock.controller';
import { QueryStockAdjustmentDto } from '../../../inventory/dto/stock-adjustment/query-stock-adjustment.dto';
import { StockAdjustmentType } from '../../../inventory/utils/types/stock-adjustment.type';

describe('StoreStockController', () => {
  it('menyertakan storeId dari session saat mencari stock adjustment', async () => {
    const findAndCountAll = mock(async () => ({ count: 0, rows: [] }));
    const controller = new StoreStockController(
      {} as never,
      {} as never,
      { findAndCountAll } as never,
    );
    const req = {
      storeSession: { storeId: 'storeId-test' },
    } as never;
    const query: QueryStockAdjustmentDto = {
      type: StockAdjustmentType.ISSUE,
    };

    const res = await controller.getAllStockAdjustment(req, query);
    console.log(res);
    expect(findAndCountAll).toHaveBeenCalledWith({
      storeId: 'storeId-test',
      type: StockAdjustmentType.ISSUE,
    });
    expect(res).toEqual({ count: 0, rows: [] });
  });
});
