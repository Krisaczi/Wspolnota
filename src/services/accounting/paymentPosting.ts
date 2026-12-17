import i18n from '../../i18n';
import { withTransaction } from '../../db/client';
import { findAccountByCode } from '../../db/repositories/accountsRepo';
import { findApartment } from '../../db/repositories/apartmentsRepo';
import { deletePayment, insertPayment, updatePayment, type PaymentInput } from '../../db/repositories/paymentsRepo';
import {
  deletePaymentAllocations,
  insertPaymentAllocation,
} from '../../db/repositories/paymentAllocationsRepo';
import { computeAutoAllocation } from './autoAllocation';
import { ACCOUNT_CODES, type JournalLineInput } from '../../domain/accounting/types';
import { roundMoney } from '../../lib/money';
import { AppError } from '../../lib/errors';
import { firstError } from '../../domain/validation/common';
import { postJournalEntry, reverseSourceEntries } from './accountingService';

const PAYMENT_SOURCE = 'payment' as const;

/**
 * Financial accounting entry for an owner payment: Dr 1010 Bank / Cr 1100 Receivables,
 * with any overpayment portion going to Cr 2010 Owner Prepayments. Allocation lines are
 * management-layer data only — they never post to cost or revenue accounts.
 */
function postPaymentEntry(paymentId: number, input: PaymentInput): void {
  const apartment = findApartment(input.apartmentId);
  const bank = findAccountByCode(ACCOUNT_CODES.BANK);
  const receivables = findAccountByCode(ACCOUNT_CODES.RECEIVABLES);
  const prepayments = findAccountByCode(ACCOUNT_CODES.OWNER_PREPAYMENTS);
  if (!apartment || !bank || !receivables || !prepayments) throw new AppError(i18n.t('serviceErrors.paymentNotPosted'));

  const allocations =
    input.allocations && input.allocations.length > 0
      ? input.allocations
      : computeAutoAllocation(input.apartmentId, input.amount, input.paymentDate.slice(0, 7), paymentId);
  if (!input.allocations || input.allocations.length === 0) {
    for (const line of allocations) {
      insertPaymentAllocation(paymentId, line);
    }
  }

  const settled = roundMoney(allocations
    .filter((allocation) => allocation.chargeCategory !== 'overpayment')
    .reduce((sum, allocation) => sum + allocation.amount, 0));
  const prepaid = roundMoney(Math.max(0, input.amount - settled));

  const lines: JournalLineInput[] = [{ accountId: bank.id, debitAmount: input.amount, creditAmount: 0 }];
  if (settled > 0) {
    lines.push({ accountId: receivables.id, debitAmount: 0, creditAmount: settled });
  }
  if (prepaid > 0) {
    lines.push({ accountId: prepayments.id, debitAmount: 0, creditAmount: prepaid });
  }

  const result = postJournalEntry(
    {
      entryDate: input.paymentDate,
      description: input.description ?? i18n.t('serviceErrors.ownerPaymentDescription', { number: apartment.apartmentNumber }),
      lines,
    },
    { sourceType: PAYMENT_SOURCE, sourceId: paymentId },
  );
  if (!result.ok) throw new AppError(firstError(result.errors));
}

export function savePayment(input: PaymentInput, id: number | null): void {
  withTransaction(() => {
    if (id === null) {
      postPaymentEntry(insertPayment(input), input);
      return;
    }
    reverseSourceEntries({ sourceType: PAYMENT_SOURCE, sourceId: id });
    deletePaymentAllocations(id);
    updatePayment(id, input);
    postPaymentEntry(id, input);
  });
}

export function removePayment(id: number): void {
  withTransaction(() => {
    reverseSourceEntries({ sourceType: PAYMENT_SOURCE, sourceId: id });
    deletePaymentAllocations(id);
    deletePayment(id);
  });
}
