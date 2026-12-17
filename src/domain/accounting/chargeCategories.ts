const ALL_CATEGORIES = [
  'cleaning',
  'electricity',
  'water_sewage',
  'waste',
  'repairs',
  'admin',
  'accounting',
  'maintenance',
  'water_advance',
  'operating',
  'meter',
  'other',
  'overpayment',
] as const;

export const CHARGE_CATEGORIES = ALL_CATEGORIES;

export type ChargeCategory = (typeof ALL_CATEGORIES)[number];

/** Categories offered as manual allocation lines in the payment form. */
export const ALLOCATABLE_CATEGORIES = [
  'cleaning',
  'electricity',
  'waste',
  'repairs',
  'admin',
  'accounting',
  'maintenance',
  'water_advance',
  'meter',
  'other',
  'overpayment',
] as const;

/** Order in which automatic allocation settles outstanding amounts; the remainder becomes an overpayment. */
export const AUTO_ALLOCATION_ORDER = [
  'cleaning',
  'electricity',
  'water_sewage',
  'waste',
  'repairs',
  'admin',
  'accounting',
  'maintenance',
  'water_advance',
  'operating',
  'meter',
  'other',
] as const;

/** Ledger account credited for each allocation category when a payment is posted. */
export const ALLOCATION_ACCOUNT_CODES: Record<ChargeCategory, string> = {
  cleaning: '4010',
  electricity: '4020',
  water_sewage: '4030',
  waste: '4040',
  repairs: '4060',
  admin: '4080',
  accounting: '4090',
  maintenance: '7040',
  water_advance: '7050',
  operating: '7010',
  meter: '7030',
  other: '7090',
  overpayment: '2010',
};
