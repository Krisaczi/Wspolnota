-- Allocation categories expanded: payments can be split into the individual
-- operating cost categories (cleaning, electricity, water, waste, repairs,
-- administration, accounting) plus the renovation fund and water advance.
ALTER TABLE payment_allocations RENAME TO payment_allocations_old;

CREATE TABLE payment_allocations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  payment_id INTEGER NOT NULL REFERENCES payments(id) ON DELETE RESTRICT,
  charge_category TEXT NOT NULL CHECK (charge_category IN (
    'cleaning', 'electricity', 'water_sewage', 'waste', 'repairs', 'admin',
    'accounting', 'maintenance', 'water_advance', 'operating', 'meter',
    'other', 'overpayment')),
  amount REAL NOT NULL CHECK (amount > 0),
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

INSERT INTO payment_allocations (id, payment_id, charge_category, amount, note, created_at)
  SELECT id, payment_id, charge_category, amount, note, created_at
    FROM payment_allocations_old
   ORDER BY id;

DROP TABLE payment_allocations_old;

CREATE INDEX idx_payment_allocations_payment ON payment_allocations(payment_id);
CREATE INDEX idx_payment_allocations_category ON payment_allocations(charge_category);

INSERT OR IGNORE INTO accounts (code, name, type, system_account) VALUES
  ('4090', 'Accounting Services', 'EXPENSE', 1),
  ('7040', 'Renovation Fund', 'INCOME', 1),
  ('7050', 'Water Advance', 'INCOME', 1);
