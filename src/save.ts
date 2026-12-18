import {
  FOREST_LOTS,
  LEVELS,
  MAX_LEVEL,
  UPGRADES,
  WEAPONS,
  levelForXp,
  type ResourceId,
  type UpgradeId,
  type WeaponId,
} from './config';

export type LotState = 'locked' | 'open' | 'cleared';
export type QualitySetting = 'auto' | 'high' | 'low';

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
  resources: Record<ResourceId, number>;
  weapon: WeaponId;
  ownedWeapons: WeaponId[];
  lots: Record<string, LotState>;
  /** Obstacle/creature ids already cleared, per lot id. */
  lotClearedIds: Record<string, string[]>;
  quality: QualitySetting;
  tutorialStep: number;
  tutorialDone: boolean;
  seenHints: string[];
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
    resources: { wood: 0, stone: 0, iron: 0 },
    weapon: 'woodenAxe',
    ownedWeapons: ['woodenAxe'],
    lots: Object.fromEntries(FOREST_LOTS.map((lot) => [lot.id, 'locked' as LotState])),
    lotClearedIds: {},
    quality: 'auto',
    tutorialStep: 0,
    tutorialDone: false,
    seenHints: [],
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
      resources: {
        wood: Math.max(0, Math.floor(parsed.resources?.wood ?? 0)) || 0,
        stone: Math.max(0, Math.floor(parsed.resources?.stone ?? 0)) || 0,
        iron: Math.max(0, Math.floor(parsed.resources?.iron ?? 0)) || 0,
      },
      weapon: WEAPONS.some((w) => w.id === parsed.weapon) ? (parsed.weapon as WeaponId) : 'woodenAxe',
      ownedWeapons: Array.from(
        new Set<WeaponId>([
          'woodenAxe',
          ...(Array.isArray(parsed.ownedWeapons)
            ? parsed.ownedWeapons.filter((id): id is WeaponId => WEAPONS.some((w) => w.id === id))
            : []),
        ]),
      ),
      lots: Object.fromEntries(
        FOREST_LOTS.map((lot) => {
          const value = parsed.lots?.[lot.id];
          return [lot.id, value === 'open' || value === 'cleared' ? value : 'locked'] as const;
        }),
      ),
      lotClearedIds:
        parsed.lotClearedIds && typeof parsed.lotClearedIds === 'object'
          ? Object.fromEntries(
              Object.entries(parsed.lotClearedIds).map(([k, v]) => [
                k,
                Array.isArray(v) ? v.filter((id): id is string => typeof id === 'string') : [],
              ]),
            )
          : {},
      quality: parsed.quality === 'high' || parsed.quality === 'low' ? parsed.quality : 'auto',
      tutorialStep:
        typeof parsed.tutorialStep === 'number' ? Math.max(0, Math.floor(parsed.tutorialStep)) : 0,
      tutorialDone: parsed.tutorialDone === true,
      seenHints: Array.isArray(parsed.seenHints)
        ? parsed.seenHints.filter((h): h is string => typeof h === 'string')
        : [],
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
