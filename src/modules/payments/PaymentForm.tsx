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
  currency: file-placeholder