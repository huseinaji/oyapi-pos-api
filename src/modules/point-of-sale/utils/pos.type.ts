export enum PaymentMethod {
  CASH = 'cash',
  QRIS = 'qris',
}

export enum SalesInvoiceStatus {
  PENDING = 'pending',
  COMPLETED = 'compeleted',
  CANCELLED = 'cancelled',
}

export enum PosSessionEntryStatus {
  ACTIVE = 'active',
  CLOSED = 'closed',
}

export const InvoicePrefix = 'INV';
