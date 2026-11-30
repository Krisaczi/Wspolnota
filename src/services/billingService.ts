import { listChargesForPeriod, listChargesForApartment } from '../db/repositories/monthlyChargesRepo';
import { listChargeTypes } from '../db/repositories/chargeTypesRepo';
import { listApartments } from '../db/repositories/apartmentsRepo';
import { withTransaction } from '../db/client';
import { postJournalEntry, reverseSourceEntries } from './accounting/accountingService';
import type { BillingResult } from '../domain/types';
import type { ChargeView } from '../domain/types';

const BILLING_SOURCE = 'billing';

export function generateBilling(period: string): BillingResult {
  return withTransaction(() => {
    const chargeTypes = listChargeTypes().filter((chargeType) => chargeType.active);
    if (chargeTypes.length === 0) throw new Error('serviceErrors.noActiveChargeTypes');
    const apartments = listApartments().filter((apartment) => apartment.active);
    if (apartments.length === 0) throw new Error('serviceErrors.noActiveApartments');

    const existing = listChargesForPeriod(period);
    const existingByApartment = new Map(existing.map((charge) => [charge.apartmentId, charge]));
    let created = 0;
    let unchanged = 0;

    for (const apartment of apartments) {
      if (existingByApartment.has(apartment.id)) {
        unchanged += 1;
        continue;
      }
      for (const chargeType of chargeTypes) {
        const amount = calculateChargeAmount(chargeType, apartment);
        const id = insertMonthlyCharge({ apartmentId: apartment.id, chargeTypeId: chargeType.id, billingPeriod: period, amount });
        postJournalEntry({
          entryDate: periodDateRange(period).to,
          description: i18n.t('serviceErrors.monthlyChargeDescription', { number: apartment.apartmentNumber }),
          sourceType: BILLING_SOURCE,
          sourceId: id,
          lines: [
            { accountId: DEBTORS_ACCOUNT, debit: amount, credit: 0 },
            { accountId: OPERATING_INCOME_ACCOUNT, debit: 0, credit: amount },
          ],
        });
      }
      created += 1;
    }

    return { created, unchanged };
  });
}

export function removeBillingForPeriod(period: string): void {
  return withTransaction(() => {
    const charges = listChargesForPeriod(period);
    for (const charge of charges) {
      reverseSourceEntries({ sourceType: BILLING_SOURCE, sourceId: charge.id });
    }
    deleteChargesForPeriod(period);
  });
}

export function removeMonthlyCharge(charge: ChargeView): void {
  return withTransaction(() => {
    reverseSourceEntries({ sourceType: BILLING_SOURCE, sourceId: charge.id });
    deleteMonthlyCharge(charge.id);
  });
}
