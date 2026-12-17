import { listChargesInRange } from '../../db/repositories/monthlyChargesRepo';
import {
  allocationCategorySumsForApartment,
  receivablePaymentsByApartment,
  type PaymentAllocationInput,
} from '../../db/repositories/paymentAllocationsRepo';
import { AUTO_ALLOCATION_ORDER, type ChargeCategory } from '../../domain/accounting/chargeCategories';
import { matchChargeTypeToCategory } from '../../domain/accounting/categoryMatching';
import { roundMoney } from '../../lib/money';

/**
 * Automatic allocation based on the apartment's monthly charges, settled month by month
 * (oldest first, matching AUTO_ALLOCATION_ORDER within each month). Amounts already settled
 * by earlier payments reduce what remains due: allocation lines recorded with earlier
 * payments reduce their own category, and payments saved without allocation lines (legacy
 * split into receivables/prepayments) settle the oldest charges first. Offsets only reduce
 * the outstanding charge — they never consume the current payment, whose unused portion
 * always becomes an overpayment.
 */
export function computeAutoAllocation(
  apartmentId: number,
  amount: number,
  upToMonth: string,
  excludePaymentId?: number,
): PaymentAllocationInput[] {
  const charges = listChargesInRange('0000-01', upToMonth, apartmentId);
  const alreadySettled = allocationCategorySumsForApartment(apartmentId, upToMonth, excludePaymentId);
  const categorizedSettled = [...alreadySettled.values()].reduce((sum, value) => sum + value, 0);
  const receivableSettled = receivablePaymentsByApartment(upToMonth, excludePaymentId).get(apartmentId) ?? 0;
  let unattributed = roundMoney(Math.max(0, receivableSettled - categorizedSettled));

  type Due = { category: ChargeCategory; amount: number; period: string };
  const due: Due[] = [];
  for (const charge of charges) {
    const category = matchChargeTypeToCategory(charge.chargeTypeName);
    if (category === null) continue;
    due.push({ category, amount: charge.amount, period: charge.billingPeriod });
  }
  const orderIndex = new Map<ChargeCategory, number>(AUTO_ALLOCATION_ORDER.map((category, index) => [category, index]));
  due.sort(
    (a, b) =>
      a.period.localeCompare(b.period) ||
      (orderIndex.get(a.category) ?? 99) - (orderIndex.get(b.category) ?? 99),
  );

  let remaining = roundMoney(amount);
  const totals = new Map<ChargeCategory, number>();
  for (const item of due) {
    if (remaining <= 0) break;
    if (item.amount <= 0) continue;

    const settledElsewhere = alreadySettled.get(item.category) ?? 0;
    if (settledElsewhere > 0) {
      const offset = Math.min(settledElsewhere, item.amount);
      alreadySettled.set(item.category, roundMoney(settledElsewhere - offset));
      item.amount = roundMoney(item.amount - offset);
    }
    if (unattributed > 0 && item.amount > 0) {
      const offset = Math.min(unattributed, item.amount);
      unattributed = roundMoney(unattributed - offset);
      item.amount = roundMoney(item.amount - offset);
    }
    if (item.amount <= 0) continue;

    const applied = roundMoney(Math.min(remaining, item.amount));
    totals.set(item.category, roundMoney((totals.get(item.category) ?? 0) + applied));
    remaining = roundMoney(remaining - applied);
  }

  const lines: PaymentAllocationInput[] = AUTO_ALLOCATION_ORDER.filter((category) => (totals.get(category) ?? 0) > 0).map(
    (category) => ({ chargeCategory: category, amount: totals.get(category) as number, note: null }),
  );
  if (remaining > 0) {
    lines.push({ chargeCategory: 'overpayment', amount: remaining, note: null });
  }
  return lines;
}
