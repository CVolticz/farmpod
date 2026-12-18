import { UPGRADES, type UpgradeId } from './config';

export interface SaveState {
  money: number;
  levels: Record<UpgradeId, number>;
  muted: boolean;
  customersServed: number;
  totalEarned: number;
}

const SAVE_KEY = 'farmpod-save-v2';

export function defaultSave(): SaveState {
  const levels = {} as Record<UpgradeId, number>;
  for (const def of UPGRADES) levels[def.id] = 0;
  return { money: 0, levels, muted: false, customersServed: 0, totalEarned: 0 };
}

export function loadSave(): SaveState {
  const fallback = defaultSave();
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<SaveState>;
    const levels = { ...fallback.levels };
    if (parsed.levels) {
      for (const def of UPGRADES) {
        const value = parsed.levels[def.id];
        if (typeof value === 'number' && Number.isFinite(value)) {
          levels[def.id] = Math.max(0, Math.min(def.maxLevel, Math.floor(value)));
        }
      }
    }
    return {
      money: typeof parsed.money === 'number' ? Math.max(0, Math.floor(parsed.money)) : 0,
      levels,
      muted: parsed.muted === true,
      customersServed:
        typeof parsed.customersServed === 'number' ? Math.max(0, Math.floor(parsed.customersServed)) : 0,
      totalEarned: typeof parsed.totalEarned === 'number' ? Math.max(0, Math.floor(parsed.totalEarned)) : 0,
    };
  } catch {
    return fallback;
  }
}

export function storeSave(state: SaveState): void {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
  } catch {
    // Storage can be unavailable (private mode, quota) — the game still runs.
  }
}

export function clearSave(): void {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    // Ignore — see storeSave.
  }
}
