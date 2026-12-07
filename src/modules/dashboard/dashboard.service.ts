import { BadRequestException, Injectable } from '@nestjs/common';
import { QueryDashboardDto } from './dto/query-dashboard.dto';
import { Sequelize } from 'sequelize-typescript';
import { isTimeZone } from 'class-validator';
import { DashboardPeriod } from './utils/dashboard.types';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezonePlugin from 'dayjs/plugin/timezone';
import { QueryTypes } from 'sequelize';

dayjs.extend(utc);
dayjs.extend(timezonePlugin);

type Dashboard = {
  totalRevenue: number;
  totalTransaction: number;
  avgOrderValue: number;
};

type SessionStockDashboard = {
  items: Record<'sold' | 'opening' | 'remaining', number>[];
};

@Injectable()
export class DashboardService {
  constructor(private sequelize: Sequelize) { }

  getDateRange(data: QueryDashboardDto) {
    const now = dayjs().tz(data.timezone);

    let start: dayjs.Dayjs = now.startOf('day');
    let end: dayjs.Dayjs = now.endOf('day');

    switch (data.period) {
      case DashboardPeriod.TODAY:
        start = now.startOf('day');
        break;

      case DashboardPeriod.LAST_7_DAYS:
        start = now.subtract(6, 'day').startOf('day');
        break;

      case DashboardPeriod.LAST_30_DAYS:
        start = now.subtract(29, 'day').startOf('day');
        break;
      case DashboardPeriod.DATE_RANGE:
        start = dayjs(data.startDateTime)
        end = dayjs(data.endDateTime)
        break
    }

    return {
      start: start!.utc().toDate(),
      end: end!.utc().toDate(),
    };
  }

  async getDashboard(
    storeId: string,
    data: QueryDashboardDto,
  ): Promise<Dashboard> {
    const { start, end } = this.getDateRange(data);

    const [result] = await this.sequelize.query<Dashboard>(
      `
        SELECT
            COALESCE(SUM(total_amount), 0)::float4 AS "totalRevenue",
            COUNT(*)::int AS "totalTransaction",
            COALESCE(AVG(total_amount), 0)::float4 AS "avgOrderValue"
        FROM sales_invoices
        WHERE created_at >= :start
          AND created_at < :end
          AND store_id = :storeId
      `,
      {
        replacements: { start, end, storeId },
        type: QueryTypes.SELECT,
      },
    );

    return result;
  }
}
