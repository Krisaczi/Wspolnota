import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus, Trash2, WandSparkles } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { IconButton } from '../../components/ui/IconButton';
import { Field, SelectInput, TextInput } from '../../components/ui/FormFields';
import { Modal } from '../../components/ui/Modal';
import type { PaymentInput } from '../../db/repositories/paymentsRepo';
import type { PaymentAllocationInput } from '../../db/repositories/paymentAllocationsRepo';
import { validatePayment, validatePaymentAllocations, type PaymentAllocationFormValue, type PaymentFormValues } from '../../domain/validation/finance';
import type { FieldErrors } from '../../domain/validation/common';
import { ALLOCATABLE_CATEGORIES } from '../../domain/accounting/chargeCategories';
import type { ApartmentView, PaymentView } from '../../domain/types';
import { formatNumber, parseAmountInput, roundMoney } from '../../lib/money';
import { todayIso } from '../../lib/periods';
import { computeAutoAllocation } from '../../services/accounting/autoAllocation';

const FORM_ID = 'payment-form';

type AllocationMode = 'auto' | 'manual';

interface PaymentFormProps {
  payment: PaymentView | null;
  apartments: ApartmentView[];
  defaultApartmentId: number | null;
  initialAllocations: PaymentAllocationInput[] | null;
  currency: string;
  onSubmit: (input: PaymentInput) => void;
  onClose: () => void;
}

const EMPTY_ALLOCATION: PaymentAllocationFormValue = { chargeCategory: '', amount: '', note: '' };

export function PaymentForm({ payment, apartments, defaultApartmentId, initialAllocations, currency, onSubmit, onClose }: PaymentFormProps) {
  const { t } = useTranslation();
  const [values, setValues] = useState<PaymentFormValues>({
    apartmentId: payment
      ? String(payment.apartmentId)
      : defaultApartmentId === null
        ? ''
        : String(defaultApartmentId),
    paymentDate: payment?.paymentDate ?? todayIso(),
    amount: payment ? String(payment.amount) : '',
    description: payment?.description ?? '',
  });
  const [mode, setMode] = useState<AllocationMode>(initialAllocations !== null ? 'manual' : 'auto');
  const [manualAllocations, setManualAllocations] = useState<PaymentAllocationFormValue[]>(
    initialAllocations && initialAllocations.length > 0
      ? initialAllocations.map((allocation) => ({
          chargeCategory: allocation.chargeCategory,
          amount: formatNumber(allocation.amount),
          note: allocation.note ?? '',
        }))
      : [],
  );
  const [allocationError, setAllocationError] = useState<string | null>(null);
  const [rowErrors, setRowErrors] = useState<Record<number, string>>({});
  const [errors, setErrors] = useState<FieldErrors>({});

  const update = (key: keyof PaymentFormValues, value: string) => {
    setValues((current) => ({ ...current, [key]: value }));
  };

  const updateAllocation = (index: number, patch: Partial<PaymentAllocationFormValue>) => {
    setManualAllocations((current) => current.map((row, position) => (position === index ? { ...row, ...patch } : row)));
  };

  const removeAllocation = (index: number) => {
    setManualAllocations((current) => current.filter((_, position) => position !== index));
  };

  const paymentAmount = useMemo(() => parseAmountInput(values.amount), [values.amount]);
  const apartmentId = useMemo(() => (values.apartmentId === '' ? null : Number(values.apartmentId)), [values.apartmentId]);

  const autoLines = useMemo(() => {
    if (mode !== 'auto' || apartmentId === null || !Number.isFinite(paymentAmount) || paymentAmount <= 0) return [];
    return computeAutoAllocation(apartmentId, paymentAmount, values.paymentDate.slice(0, 7));
  }, [mode, apartmentId, paymentAmount, values.paymentDate]);

  useEffect(() => {
    setAllocationError(null);
    setRowErrors({});
  }, [mode]);

  const allocations = mode === 'manual' ? manualAllocations : autoLines;
  const allocatedTotal = useMemo(
    () =>
      mode === 'auto'
        ? roundMoney(autoLines.reduce((sum, line) => sum + line.amount, 0))
        : roundMoney(
            manualAllocations.reduce((sum, row) => {
              const rowAmount = row.amount.trim() === '' ? 0 : parseAmountInput(row.amount);
              return sum + (Number.isFinite(rowAmount) ? rowAmount : 0);
            }, 0),
          ),
    [mode, autoLines, manualAllocations],
  );
  const remaining = roundMoney(paymentAmount - allocatedTotal);
  const balanced = mode === 'auto' ? autoLines.length > 0 : allocations.length > 0 && remaining === 0;

  const switchToManual = () => {
    if (mode === 'manual') return;
    setManualAllocations(
      autoLines.map((line) => ({
        chargeCategory: line.chargeCategory,
        amount: formatNumber(line.amount),
        note: line.note ?? '',
      })),
    );
    setMode('manual');
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const result = validatePayment(values);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    setAllocationError(null);
    setRowErrors({});
    let input: PaymentInput = result.data;
    if (mode === 'manual' || initialAllocations !== null) {
      const rows: PaymentAllocationFormValue[] =
        mode === 'auto'
          ? autoLines.map((line) => ({ chargeCategory: line.chargeCategory, amount: formatNumber(line.amount), note: '' }))
          : manualAllocations;
      const allocationResult = validatePaymentAllocations(result.data.amount, rows);
      if (!allocationResult.ok) {
        setAllocationError(allocationResult.error);
        setRowErrors(allocationResult.rowErrors);
        return;
      }
      input = { ...input, allocations: allocationResult.data };
    }
    onSubmit(input);
  };

  return (
    <Modal
      title={payment ? t('payments.form.editTitle') : t('payments.recordPayment')}
      description={t('payments.form.description')}
      size="lg"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('actions.cancel')}
          </Button>
          <Button type="submit" form={FORM_ID}>
            {payment ? t('actions.saveChanges') : t('payments.recordPayment')}
          </Button>
        </>
      }
    >
      <form id={FORM_ID} onSubmit={handleSubmit} noValidate className="space-y-5">
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <Field label={t('apartments.columns.apartment')} htmlFor="paymentApartment" error={errors.apartmentId}>
            <SelectInput
              id="paymentApartment"
              value={values.apartmentId}
              error={errors.apartmentId}
              onChange={(event) => update('apartmentId', event.target.value)}
            >
              <option value="">{t('apartments.selectApartment')}</option>
              {apartments.map((apartment) => (
                <option key={apartment.id} value={apartment.id}>
                  {apartment.apartmentNumber} - {apartment.ownerName ?? t('apartments.noOwner')}
                </option>
              ))}
            </SelectInput>
          </Field>
          <Field label={t('payments.form.date')} htmlFor="paymentDate" error={errors.paymentDate}>
            <TextInput
              id="paymentDate"
              type="date"
              value={values.paymentDate}
              error={errors.paymentDate}
              onChange={(event) => update('paymentDate', event.target.value)}
            />
          </Field>
        </div>
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <Field label={t('payments.form.amount', { currency })} htmlFor="paymentAmount" error={errors.amount}>
            <TextInput
              id="paymentAmount"
              inputMode="decimal"
              placeholder="0,00"
              value={values.amount}
              error={errors.amount}
              onChange={(event) => update('amount', event.target.value)}
              className="text-right tabular-nums"
            />
          </Field>
          <Field label={t('payments.form.descriptionOptional')} htmlFor="paymentDescription" error={errors.description}>
            <TextInput
              id="paymentDescription"
              placeholder={t('payments.form.descriptionPlaceholder')}
              value={values.description}
              error={errors.description}
              onChange={(event) => update('description', event.target.value)}
            />
          </Field>
        </div>

        <div className="rounded-xl border border-neutral-200 p-4 dark:border-neutral-800">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">{t('payments.allocation.title')}</h3>
            <div className="flex rounded-lg border border-neutral-200 p-0.5 dark:border-neutral-700">
              <button
                type="button"
                aria-pressed={mode === 'auto'}
                onClick={() => setMode('auto')}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors duration-150 ${
                  mode === 'auto'
                    ? 'bg-primary-600 text-white'
                    : 'text-neutral-600 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-800'
                }`}
              >
                <WandSparkles size={14} />
                {t('payments.allocation.modeAuto')}
              </button>
              <button
                type="button"
                aria-pressed={mode === 'manual'}
                onClick={switchToManual}
                className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors duration-150 ${
                  mode === 'manual'
                    ? 'bg-primary-600 text-white'
                    : 'text-neutral-600 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-800'
                }`}
              >
                {t('payments.allocation.modeManual')}
              </button>
            </div>
          </div>

          {mode === 'auto' ? (
            <>
              {apartmentId === null || !Number.isFinite(paymentAmount) || paymentAmount <= 0 ? (
                <p className="text-sm text-neutral-500 dark:text-neutral-400">{t('payments.allocation.autoNeedsApartmentAndAmount')}</p>
              ) : autoLines.length === 0 ? (
                <p className="text-sm text-neutral-500 dark:text-neutral-400">{t('payments.allocation.autoEmpty')}</p>
              ) : (
                <div className="space-y-2">
                  {autoLines.map((line, index) => (
                    <div key={line.chargeCategory} className="flex items-center justify-between gap-3 rounded-lg bg-neutral-50 px-3 py-2 text-sm dark:bg-neutral-800/60">
                      <span className="text-neutral-900 dark:text-neutral-100">{t(`payments.allocation.categories.${line.chargeCategory}`)}</span>
                      <span className="font-semibold tabular-nums text-neutral-900 dark:text-neutral-100">{formatNumber(line.amount)}</span>
                      <span className="sr-only">{t('payments.allocation.autoLine', { line: index + 1 })}</span>
                    </div>
                  ))}
                  <p className="pt-1 text-xs text-neutral-500 dark:text-neutral-400">{t('payments.allocation.autoHint')}</p>
                </div>
              )}
            </>
          ) : (
            <>
              {manualAllocations.length === 0 ? (
                <p className="text-sm text-neutral-500 dark:text-neutral-400">{t('payments.allocation.hint')}</p>
              ) : (
                <div className="space-y-2">
                  {manualAllocations.map((row, index) => (
                    <div key={index} className="grid grid-cols-12 items-start gap-2">
                      <div className="col-span-12 sm:col-span-6">
                        <SelectInput
                          aria-label={t('payments.allocation.categoryFor', { line: index + 1 })}
                          value={row.chargeCategory}
                          error={rowErrors[index]}
                          onChange={(event) => updateAllocation(index, { chargeCategory: event.target.value })}
                        >
                          <option value="">{t('payments.allocation.chooseCategory')}</option>
                          {ALLOCATABLE_CATEGORIES.map((category) => (
                            <option key={category} value={category}>
                              {t(`payments.allocation.categories.${category}`)}
                            </option>
                          ))}
                        </SelectInput>
                      </div>
                      <div className="col-span-5 sm:col-span-2">
                        <TextInput
                          aria-label={t('payments.allocation.amountFor', { line: index + 1 })}
                          inputMode="decimal"
                          placeholder="0,00"
                          value={row.amount}
                          error={rowErrors[index]}
                          onChange={(event) => updateAllocation(index, { amount: event.target.value })}
                          className="text-right tabular-nums"
                        />
                      </div>
                      <div className="col-span-5 sm:col-span-3">
                        <TextInput
                          aria-label={t('payments.allocation.noteFor', { line: index + 1 })}
                          placeholder={t('payments.allocation.notePlaceholder')}
                          value={row.note}
                          onChange={(event) => updateAllocation(index, { note: event.target.value })}
                        />
                      </div>
                      <div className="col-span-2 flex justify-end sm:col-span-1">
                        <IconButton
                          label={t('payments.allocation.removeLine')}
                          tone="danger"
                          disabled={manualAllocations.length <= 1}
                          onClick={() => removeAllocation(index)}
                        >
                          <Trash2 size={16} />
                        </IconButton>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <div className="mt-3 flex justify-end">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  icon={<Plus size={16} />}
                  onClick={() => setManualAllocations((current) => [...current, { ...EMPTY_ALLOCATION }])}
                >
                  {t('payments.allocation.addLine')}
                </Button>
              </div>
            </>
          )}

          {allocations.length > 0 ? (
            <div className="mt-3 flex flex-wrap items-center justify-end gap-x-6 gap-y-1 border-t border-neutral-200 pt-3 text-sm tabular-nums dark:border-neutral-800">
              <span className="text-neutral-600 dark:text-neutral-400">
                {t('payments.allocation.allocated')}{' '}
                <span className="font-semibold text-neutral-900 dark:text-neutral-100">{formatNumber(allocatedTotal)}</span>
              </span>
              <span className="text-neutral-600 dark:text-neutral-400">
                {t('payments.allocation.remaining')}{' '}
                <span
                  className={
                    mode === 'auto' || remaining === 0
                      ? 'font-semibold text-success-700 dark:text-success-500'
                      : remaining > 0
                        ? 'font-semibold text-warning-700 dark:text-warning-500'
                        : 'font-semibold text-error-700 dark:text-error-500'
                  }
                >
                  {formatNumber(remaining)}
                </span>
              </span>
              <span
                className={
                  balanced
                    ? 'font-medium text-success-700 dark:text-success-500'
                    : 'font-medium text-error-700 dark:text-error-500'
                }
              >
                {balanced ? t('payments.allocation.balanced') : t('payments.allocation.notBalanced')}
              </span>
            </div>
          ) : null}

          {allocationError ? (
            <p role="alert" className="mt-3 text-sm font-medium text-error-700 dark:text-error-500">
              {allocationError}
            </p>
          ) : null}
        </div>
      </form>
    </Modal>
  );
}
