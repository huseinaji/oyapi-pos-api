import { Body, Controller, Post, Req } from '@nestjs/common';
import { DashboardService } from './dashboard.service';
import { QueryDashboardDto } from './dto/query-dashboard.dto';
import type { FastifyRequest } from 'fastify'

@Controller({ path: 'dashboard', version: '1' })
export class DashboardController {
  constructor(private dashboardService: DashboardService) { }

  @Post()
  getDashboard(
    @Req() req: FastifyRequest,
    @Body() query: QueryDashboardDto
  ) {
    return this.dashboardService.getDashboard(req.storeSession.storeId, query);
  }
}
