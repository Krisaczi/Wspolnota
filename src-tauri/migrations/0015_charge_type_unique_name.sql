-- Merge duplicate charge-type names (case-insensitive) so each service bills once per month.
-- Where merging would leave two charges for the same apartment/period/name, keep the oldest
-- charge row and remove the redundant one together with its billing journal entries.
DROP TABLE IF EXISTS _loser_charges;
DROP TABLE IF EXISTS _loser_billing_entries;
CREATE TEMP TABLE _loser_charges AS
SELECT c.id
  FROM monthly_charges c
  JOIN charge_types t ON t.id = c.charge_type_id
 WHERE c.id > (SELECT MIN(c2.id) FROM monthly_charges c2
                JOIN charge_types t2 ON t2.id = c2.charge_type_id
                WHERE c2.apartment_id = c.apartment_id
                  AND c2.billing_period = c.billing_period
                  AND LOWER(TRIM(t2.name)) = LOWER(TRIM(t.name)));

CREATE TEMP TABLE _loser_billing_entries AS
SELECT e.id FROM journal_entries e
 WHERE e.source_type = 'billing'
   AND e.source_id IN (SELECT id FROM _loser_charges);

DELETE FROM journal_entry_lines
 WHERE journal_entry_id IN (SELECT id FROM _loser_billing_entries)
    OR journal_entry_id IN (SELECT r.id FROM journal_entries r
                             WHERE r.reversal_of_id IN (SELECT id FROM _loser_billing_entries));

DELETE FROM journal_entries
 WHERE reversal_of_id IN (SELECT id FROM _loser_billing_entries);

DELETE FROM journal_entries
 WHERE id IN (SELECT id FROM _loser_billing_entries);

DELETE FROM monthly_charges WHERE id IN (SELECT id FROM _loser_charges);

UPDATE monthly_charges
   SET charge_type_id = (SELECT MIN(d.id) FROM charge_types d
                          WHERE LOWER(TRIM(d.name)) = LOWER(TRIM((SELECT name FROM charge_types WHERE id = monthly_charges.charge_type_id))))
 WHERE charge_type_id NOT IN (
   SELECT MIN(id) FROM charge_types GROUP BY LOWER(TRIM(name))
 );

DELETE FROM charge_types
 WHERE id NOT IN (SELECT MIN(id) FROM charge_types GROUP BY LOWER(TRIM(name)));

CREATE UNIQUE INDEX idx_charge_types_name_unique ON charge_types (LOWER(TRIM(name)));
