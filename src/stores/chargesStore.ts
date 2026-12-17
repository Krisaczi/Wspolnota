import { create } from 'zustand';
import i18n from '../i18n';
import { AppError } from '../lib/errors';
import {
  deleteChargeType,
  insertChargeType,
  listChargeTypes,
  updateChargeType,
  type ChargeTypeInput,
} from '../db/repositories/chargeTypesRepo';
import type { ChargeType } from '../domain/types';

interface ChargesState {
  chargeTypes: ChargeType[];
  refresh: () => void;
  save: (input: ChargeTypeInput, id: number | null) => void;
  remove: (id: number) => void;
}

export const useChargesStore = create<ChargesState>()((set, get) => ({
  chargeTypes: [],
  refresh: () => set({ chargeTypes: listChargeTypes() }),
  save: (input, id) => {
    const name = input.name.trim().toLowerCase();
    const duplicate = listChargeTypes().find(
      (type) => type.name.trim().toLowerCase() === name && type.id !== id,
    );
    if (duplicate) throw new AppError(i18n.t('serviceErrors.chargeTypeDuplicate', { name: duplicate.name }));
    if (id === null) insertChargeType(input);
    else updateChargeType(id, input);
    get().refresh();
  },
  remove: (id) => {
    deleteChargeType(id);
    get().refresh();
  },
}));
