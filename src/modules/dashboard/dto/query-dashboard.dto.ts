import { ApiProperty } from '@nestjs/swagger';
import {
  IsDate,
  IsEnum,
  IsTimeZone,
  ValidateIf,
} from 'class-validator';
import { DashboardPeriod } from '../utils/dashboard.types';
import { IsEndDateTimeAfterStartDate } from '../../../common/decorator/is-enddate-after-startdate.decorator';
import { Type } from 'class-transformer';

export class QueryDashboardDto {
  @ApiProperty()
  @IsEnum(DashboardPeriod)
  period: DashboardPeriod;

  @ApiProperty()
  @ValidateIf((o) => o.period === DashboardPeriod.DATE_RANGE)
  @Type(() => Date)
  startDateTime: string;

  @ApiProperty()
  @ValidateIf((o) => o.period === DashboardPeriod.DATE_RANGE)
  @IsEndDateTimeAfterStartDate()
  @Type(() => Date)
  endDateTime: string;

  @ApiProperty()
  @IsTimeZone()
  timezone: string;
}
