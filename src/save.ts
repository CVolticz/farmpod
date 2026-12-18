import { LEVELS, MAX_LEVEL, UPGRADES, levelForXp, type UpgradeId } from './config';

export type JoystickSide = 'left' | 'right';

export interface SaveState {
  money: number;
  levels: Record<UpgradeId, number>;
  muted: boolean;
  joystickSide: JoystickSide;
  level: number;
  xp: number;
  customersServed: number;
  totalEarned: number;
}

const SAVE_KEY = 'farmpod-save-v2';

export function defaultSave(): SaveState {
  const levels = {} as Record<UpgradeId, number>;
  for (const def of UPGRADES) levels[def.id] = 0;
  return {
    money: 0,
    levels,
    muted: false,
    joystickSide: 'right',
    level: 1,
    xp: 0,
    customersServed: 0,
    totalEarned: 0,
  };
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
    let xp =
      typeof parsed.xp === 'number' && Number.isFinite(parsed.xp)
        ? Math.max(0, Math.floor(parsed.xp))
        : 0;
    let level =
      typeof parsed.level === 'number' && Number.isFinite(parsed.level)
        ? Math.min(MAX_LEVEL, Math.max(1, Math.floor(parsed.level)))
        : levelForXp(xp);
    level = Math.max(level, levelForXp(xp));
    // Saves from before the level system: a bought coop means Lv 2 reached.
    if (levels.coop > 0 && level < 2) {
      level = 2;
      xp = Math.max(xp, LEVELS[1].xpRequired);
    }
    return {
      money: typeof parsed.money === 'number' ? Math.max(0, Math.floor(parsed.money)) : 0,
      levels,
      muted: parsed.muted === true,
      joystickSide: parsed.joystickSide === 'left' ? 'left' : 'right',
      level,
      xp,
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
