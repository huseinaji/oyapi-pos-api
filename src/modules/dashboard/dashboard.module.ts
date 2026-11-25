import { Module } from '@nestjs/common';
import { DashboardService } from './dashboard.service';
import { SequelizeModule } from '@nestjs/sequelize';
import { SalesInvoice } from '../point-of-sale/entities/sales-invoice.entity';
import { DashboardController } from './dashboard.controller';

@Module({
  imports: [SequelizeModule.forFeature([SalesInvoice])],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
