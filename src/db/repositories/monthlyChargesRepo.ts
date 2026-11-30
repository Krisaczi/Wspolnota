import { execute, queryRows, lastInsertId, type Row } from '../client';
import type { ChargeView, MonthlyCharge } from '../../domain/types';

function mapCharge(row: Row): ChargeView {
  return {
    id: Number(row.id),
    apartmentId: Number(row.apartment_id),
    chargeTypeId: Number(row.charge_type_id),
    billingPeriod: String(row.billing_period),
    amount: Number(row.amount),
    apartmentNumber: String(row.apartment_number),
    chargeTypeName: String(row.charge_type_name),
  };
}

export function listChargesInRange(from: string, to: string): ChargeView[] {
  return queryRows(
    'SELECT mc.*, a.apartment_number AS apartment_number, ct.name AS charge_type_name FROM monthly_charges mc JOIN apartments a ON a.id = mc.apartment_id JOIN charge_types ct ON ct.id = mc.charge_type_id WHERE mc.billing_period >= ? AND mc.billing_period <= ? ORDER BY mc.billing_period, a.apartment_number',
    [from, to],
  ).map(mapCharge);
}

export function listChargesForPeriod(period: string): ChargeView[] {
  return queryRows(
    'SELECT mc.*, a.apartment_number AS apartment_number, ct.name AS charge_type_name FROM monthly_charges mc JOIN apartments a ON a.id = mc.apartment_id JOIN charge_types ct ON ct.id = mc.charge_type_id WHERE mc.billing_period = ? ORDER BY a.apartment_number',
    [period],
  ).map(mapCharge);
}

export function listChargesForApartment(apartmentId: number): ChargeView[] {
  return queryRows(
    'SELECT mc.*, a.apartment_number AS apartment_number, ct.name AS charge_type_name FROM monthly_charges mc JOIN apartments a ON a.id = mc.apartment_id JOIN charge_types ct ON ct.id = mc.charge_type_id WHERE mc.apartment_id = ? ORDER BY mc.billing_period',
    [apartmentId],
  ).map(mapCharge);
}

export function sumChargesByApartment(asOf: string): Map<number, number> {
  const rows = queryRows<{ apartment_id: unknown; total: unknown }>(
    'SELECT apartment_id, SUM(amount) AS total FROM monthly_charges WHERE billing_period <= ? GROUP BY apartment_id',
    [asOf],
  );
  return new Map(rows.map((row) => [Number(row.apartment_id), Number(row.total)]));
}

export function insertMonthlyCharge(input: Omit<MonthlyCharge, 'id'>): number {
  execute('INSERT INTO monthly_charges (apartment_id, charge_type_id, billing_period, amount) VALUES (?, ?, ?, ?)', [
    input.apartmentId,
    input.chargeTypeId,
    input.billingPeriod,
    input.amount,
  ]);
  return lastInsertId();
}

export function listChargesForPeriodAndApartment(period: string, apartmentId: number): ChargeView[] {
  return queryRows(
    'SELECT mc.*, a.apartment_number AS apartment_number, ct.name AS charge_type_name FROM monthly_charges mc JOIN apartments a ON a.id = mc.apartment_id JOIN charge_types ct ON ct.id = mc.charge_type_id WHERE mc.billing_period = ? AND mc.apartment_id = ?',
    [period, apartmentId],
  ).map(mapCharge);
}

export function deleteMonthlyCharge(id: number): number {
  return execute('DELETE FROM monthly_charges WHERE id = ?', [id]);
}
