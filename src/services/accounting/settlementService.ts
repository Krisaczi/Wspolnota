import { listChargesInRange } from '../../db/repositories/monthlyChargesRepo';
import {
  allocationSumsByApartment,
  allocationCategorySumsForApartment,
  receivablePaymentsByApartment,
} from '../../db/repositories/paymentAllocationsRepo';
import { AUTO_ALLOCATION_ORDER, type ChargeCategory } from '../../domain/accounting/chargeCategories';
import { matchChargeTypeToCategory } from '../../domain/accounting/categoryMatching';
import { listApartments } from '../../db/repositories/apartmentsRepo';
import { listSupplierInvoices } from '../../db/repositories/supplierInvoicesRepo';
import { findAccountByCode } from '../../db/repositories/accountsRepo';
import { ALLOCATION_ACCOUNT_CODES } from '../../domain/accounting/chargeCategories';
import { roundMoney } from '../../lib/money';

export interface CategorySettlement {
  category: ChargeCategory;
  charged: number;
  paid: number;
  outstanding: number;
  overpayment: number;
  collectionRate: number;
}

export interface ApartmentCategorySettlement extends CategorySettlement {
  apartmentId: number;
  apartmentNumber: string;
}

function emptySettlement(category: ChargeCategory): CategorySettlement {
  return { category, charged: 0, paid: 0, outstanding: 0, overpayment: 0, collectionRate: 0 };
}

function finalize(settlement: CategorySettlement): CategorySettlement {
  const outstanding = roundMoney(settlement.charged - settlement.paid - settlement.overpayment);
  return {
    ...settlement,
    charged: roundMoney(settlement.charged),
    paid: roundMoney(settlement.paid),
    outstanding,
    collectionRate: settlement.charged > 0 ? roundMoney((settlement.paid / settlement.charged) * 100) : 0,
  };
}

/**
 * Management-layer settlement per service category: how much was charged to owners, how
 * much they paid, and what remains outstanding. Derived from monthly charges and payment
 * allocations — no ledger accounts involved. Whole-community view up to `upToMonth`.
 */
export function categorySettlements(upToMonth: string): CategorySettlement[] {
  const charges = listChargesInRange('0000-01', upToMonth);
  const charged = new Map<ChargeCategory, number>();
  for (const charge of charges) {
    const category = matchChargeTypeToCategory(charge.chargeTypeName);
    if (category === null) continue;
    charged.set(category, roundMoney((charged.get(category) ?? 0) + charge.amount));
  }

  const paid = new Map<ChargeCategory, number>();
  for (const [apartmentId, total] of receivablePaymentsByApartment(upToMonth)) {
    const categorySums = allocationCategorySumsForApartment(apartmentId, upToMonth);
    const unattributed = roundMoney(Math.max(0, total - [...categorySums.values()].reduce((sum, value) => sum + value, 0)));
    let pool = unattributed;
    for (const category of AUTO_ALLOCATION_ORDER) {
      const categoryPaid = roundMoney(categorySums.get(category) ?? 0);
      if (categoryPaid > 0) paid.set(category, roundMoney((paid.get(category) ?? 0) + categoryPaid));
      if (pool > 0 && (charged.get(category) ?? 0) > (paid.get(category) ?? 0)) {
        const room = roundMoney((charged.get(category) ?? 0) - (paid.get(category) ?? 0));
        const applied = roundMoney(Math.min(pool, room));
        paid.set(category, roundMoney((paid.get(category) ?? 0) + applied));
        pool = roundMoney(pool - applied);
      }
    }
  }

  const overpayment = allocationSumsByApartment(['overpayment'], upToMonth);
  const overpaymentTotal = roundMoney([...overpayment.values()].reduce((sum, value) => sum + value, 0));

  return AUTO_ALLOCATION_ORDER.map((category) => {
    const settlement = emptySettlement(category);
    settlement.charged = charged.get(category) ?? 0;
    settlement.paid = paid.get(category) ?? 0;
    return finalize({ ...settlement, overpayment: overpaymentTotal });
  });
}

/** Settlement per service category for one apartment (owner statement view). */
export function apartmentCategorySettlements(apartmentId: number, upToMonth: string): CategorySettlement[] {
  const charges = listChargesInRange('0000-01', upToMonth, apartmentId);
  const charged = new Map<ChargeCategory, number>();
  for (const charge of charges) {
    const category = matchChargeTypeToCategory(charge.chargeTypeName);
    if (category === null) continue;
    charged.set(category, roundMoney((charged.get(category) ?? 0) + charge.amount));
  }

  const categorySums = allocationCategorySumsForApartment(apartmentId, upToMonth);
  const receivableTotal = receivablePaymentsByApartment(upToMonth).get(apartmentId) ?? 0;
  const unattributed = roundMoney(Math.max(0, receivableTotal - [...categorySums.values()].reduce((sum, value) => sum + value, 0)));

  const paid = new Map<ChargeCategory, number>();
  let pool = unattributed;
  for (const category of AUTO_ALLOCATION_ORDER) {
    const categoryPaid = roundMoney(categorySums.get(category) ?? 0);
    if (categoryPaid > 0) paid.set(category, categoryPaid);
    if (pool > 0 && (charged.get(category) ?? 0) > (paid.get(category) ?? 0)) {
      const room = roundMoney((charged.get(category) ?? 0) - (paid.get(category) ?? 0));
      const applied = roundMoney(Math.min(pool, room));
      paid.set(category, roundMoney((paid.get(category) ?? 0) + applied));
      pool = roundMoney(pool - applied);
    }
  }

  const overpayment = allocationSumsByApartment(['overpayment'], upToMonth).get(apartmentId) ?? 0;

  return AUTO_ALLOCATION_ORDER.map((category) => {
    const settlement = emptySettlement(category);
    settlement.charged = charged.get(category) ?? 0;
    settlement.paid = paid.get(category) ?? 0;
    return finalize({ ...settlement, overpayment });
  });
}

/** Supplier cost per service category (from supplier invoices posting to the category's account). */
export function supplierCostsByCategory(): Map<ChargeCategory, number> {
  const costs = new Map<ChargeCategory, number>();
  const codeToCategory = new Map<string, ChargeCategory>(
    (Object.entries(ALLOCATION_ACCOUNT_CODES) as [ChargeCategory, string][]).map(([category, code]) => [code, category]),
  );
  for (const invoice of listSupplierInvoices()) {
    const account = findAccountByCode(invoice.expenseAccountCode);
    if (!account) continue;
    const category = codeToCategory.get(account.code);
    if (!category) continue;
    costs.set(category, roundMoney((costs.get(category) ?? 0) + invoice.amount));
  }
  return costs;
}

/** Cost recovery: what owners were charged per category vs. what the community paid suppliers. */
export interface CostRecoveryRow {
  category: ChargeCategory;
  ownerCharges: number;
  supplierCosts: number;
  variance: number;
}

export function costRecoveryRows(upToMonth: string): CostRecoveryRow[] {
  const settlements = categorySettlements(upToMonth);
  const costs = supplierCostsByCategory();
  return settlements.map((settlement) => ({
    category: settlement.category,
    ownerCharges: settlement.charged,
    supplierCosts: costs.get(settlement.category) ?? 0,
    variance: roundMoney(settlement.charged - (costs.get(settlement.category) ?? 0)),
  }));
}

/** Per-owner (across their apartments) settlement rows for the owner service statement. */
export function ownerCategorySettlements(upToMonth: string): {
  ownerName: string;
  rows: CategorySettlement[];
  totalOutstanding: number;
}[] {
  const apartments = listApartments();
  const byOwner = new Map<number, string>();
  for (const apartment of apartments) {
    if (apartment.ownerId !== null && apartment.ownerId !== undefined) {
      byOwner.set(apartment.ownerId, apartment.ownerName ?? '');
    }
  }
  const result: { ownerName: string; rows: CategorySettlement[]; totalOutstanding: number }[] = [];
  for (const [ownerId, ownerName] of byOwner) {
    const ownerApartments = apartments.filter((apartment) => apartment.ownerId === ownerId);
    const merged = new Map<ChargeCategory, CategorySettlement>();
    for (const apartment of ownerApartments) {
      for (const row of apartmentCategorySettlements(apartment.id, upToMonth)) {
        const current = merged.get(row.category) ?? emptySettlement(row.category);
        merged.set(row.category, {
          ...current,
          charged: roundMoney(current.charged + row.charged),
          paid: roundMoney(current.paid + row.paid),
          overpayment: roundMoney(current.overpayment + row.overpayment),
        });
      }
    }
    const rows = [...merged.values()].map(finalize);
    result.push({
      ownerName,
      rows,
      totalOutstanding: roundMoney(rows.reduce((sum, row) => sum + row.outstanding, 0)),
    });
  }
  return result.sort((a, b) => a.ownerName.localeCompare(b.ownerName));
}
