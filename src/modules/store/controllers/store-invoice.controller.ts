import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { SalesInvoiceService } from '../../point-of-sale/services/sales-invoice.service';
import { ApiOperation, ApiParam } from '@nestjs/swagger';
import { QuerySalesInvoiceDto } from '../../point-of-sale/dto/sales-invoice/query-sales-invoice.dto';
import { PaginationDto } from '../../../common/dto/pagination.dto';
import type { FastifyRequest } from 'fastify';
import { StoreAcessRoleGuard } from '../guards/store-acess-role/store-acess-role.guard';
import { UpdateSalesInvoiceDto } from '../../point-of-sale/dto/sales-invoice/update-sales-invoice.dto';

@UseGuards(StoreAcessRoleGuard)
@Controller({ path: 'store/:id/invoice', version: '1' })
export class StoreInvoiceController {
  constructor(private salesInvoiceService: SalesInvoiceService) {}

  @ApiOperation({
    summary: 'Get a sales invoice',
    description: 'Returns the sales invoice identified by salesInvoiceId.',
  })
  @ApiParam({
    name: 'id',
    description: 'ID of the store that owns the invoice.',
  })
  @Get(':salesInvoiceId')
  getByInvoiceId(
    @Param('salesInvoiceId') salesinvoiceId: string,
    @Req() req: FastifyRequest,
  ) {
    return this.salesInvoiceService.findOneForStore(
      salesinvoiceId,
      req.storeSession.storeId,
    );
  }

  @ApiOperation({
    summary: 'List sales invoices',
    description:
      'Returns invoices matching the supplied filters and pagination settings.',
  })
  @ApiParam({
    name: 'id',
    description: 'ID of the store whose invoices are requested.',
  })
  @Get()
  getAllInvoices(
    @Query() query: QuerySalesInvoiceDto,
    @Query() pagination: PaginationDto,
    @Req() req: FastifyRequest,
  ) {
    return this.salesInvoiceService.findAndCountAll(
      {
        queryDto: {
          ...query,
          storeId: req.storeSession.storeId,
        },
      },
      pagination,
    );
  }

  @ApiOperation({
    summary: 'update salesinvoice'
  })
  @ApiParam({
    name: 'salesInvoiceId',
    description: 'ID of the invoice'
  })
  @Patch(':salesInvoiceId')
  updateInvoice(
    @Param('salesInvoiceId') salesInvoiceId: string,
    @Req() req: FastifyRequest,
    @Body() dto: UpdateSalesInvoiceDto,
  ) {
    return this.salesInvoiceService.update<UpdateSalesInvoiceDto>(
      salesInvoiceId,
      {
        ...dto,
      },
      { user: req.user.userPayload },
    );
  }

  @ApiOperation({
    summary: 'Complete a sales invoice',
    description:
      'Marks the sales invoice identified by salesInvoiceId as completed.',
  })
  @ApiParam({
    name: 'id',
    description: 'ID of the store that owns the invoice.',
  })
  @Patch(':salesInvoiceId/complete')
  setStatusComplete(
    @Param('salesInvoiceId') salesinvoiceId: string,
    @Req() req: FastifyRequest,
  ) {
    return this.salesInvoiceService.setStatusCompleted(
      salesinvoiceId,
      req.user.userPayload,
      req.storeSession.storeId,
    );
  }
}
