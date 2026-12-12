import { BadRequestException } from '@nestjs/common';
import { PaymentMethod, Prisma } from '@prisma/client';
import * as ledger from '../cash-vouchers/cash-ledger';
import { PaymentsService } from './payments.service';

jest.mock('../cash-vouchers/cash-ledger', () => ({
  ensurePaymentMethodAccount: jest.fn(),
  lockCashAccount: jest.fn(),
  createCashMovement: jest.fn(),
}));

describe('PaymentsService payment recording', () => {
  const dto = {
    invoiceId: 'invoice-1',
    amount: '25.00',
    method: PaymentMethod.BANK_TRANSFER,
    paymentDate: '2026-03-14',
  };
  const tx = {
    invoice: { findFirst: jest.fn(), update: jest.fn() },
    payment: { create: jest.fn(), findMany: jest.fn(), update: jest.fn() },
    auditLog: { create: jest.fn() },
  };
  const transaction = jest.fn((fn: (mock: typeof tx) => unknown) => fn(tx));
  const service = new PaymentsService({ $transaction: transaction } as never);

  beforeEach(() => {
    jest.clearAllMocks();
    tx.invoice.findFirst.mockResolvedValue({
      id: dto.invoiceId, customerId: 'customer-1', fiscalStatus: 'PENDING_FISCALIZATION',
      currency: 'USD', totalAmount: new Prisma.Decimal(100), paidAmount: new Prisma.Decimal(35),
    });
    tx.payment.create.mockResolvedValue({ id: 'new', paymentDate: new Date('2026-03-14T12:00:00Z') });
    tx.payment.findMany.mockResolvedValue([
      { id: 'new', amount: new Prisma.Decimal(25) },
      { id: 'later', amount: new Prisma.Decimal(35) },
    ]);
    jest.mocked(ledger.ensurePaymentMethodAccount).mockResolvedValue({ id: 'treasury' } as never);
  });

  it('applies a partial payment in chronological order and leaves the correct balance', async () => {
    const result = await service.create(dto);
    expect(result.invoicePaidAmountAfter.toString()).toBe('25');
    expect(tx.payment.update).toHaveBeenNthCalledWith(2, {
      where: { id: 'later' }, data: { invoicePaidAmountAfter: new Prisma.Decimal(60) },
    });
    expect(tx.invoice.update).toHaveBeenCalledWith({
      where: { id: dto.invoiceId }, data: { paidAmount: new Prisma.Decimal(60) },
    });
    expect(ledger.createCashMovement).toHaveBeenCalledTimes(1);
  });

  it('rejects a payment higher than the remaining balance before recording it', async () => {
    await expect(service.create({ ...dto, amount: '65.01' })).rejects.toBeInstanceOf(BadRequestException);
    expect(tx.payment.create).not.toHaveBeenCalled();
    expect(ledger.createCashMovement).not.toHaveBeenCalled();
  });

  it('rejects a nonexistent calendar date before even opening a transaction', async () => {
    await expect(service.create({ ...dto, paymentDate: '2026-02-31' })).rejects.toBeInstanceOf(BadRequestException);
    expect(transaction).not.toHaveBeenCalled();
  });

  it('refuses a CDF cash entry on a USD invoice', async () => {
    await expect(service.create({ ...dto, method: PaymentMethod.CASH_CDF })).rejects.toBeInstanceOf(BadRequestException);
    expect(ledger.ensurePaymentMethodAccount).not.toHaveBeenCalled();
    expect(tx.payment.create).not.toHaveBeenCalled();
  });
});
