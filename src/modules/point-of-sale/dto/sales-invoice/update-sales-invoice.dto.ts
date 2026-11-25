import { PartialType, PickType } from '@nestjs/swagger';
import { BaseSalesInvoiceDto } from './base-sales-invoice.dto';

export class UpdateSalesInvoiceDto extends PartialType(
  PickType(BaseSalesInvoiceDto, ['customer', 'paymentMethod']),
) {}
