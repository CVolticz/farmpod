import {
  FOREST_LOTS,
  HELPER_UPGRADES,
  PLACEABLES,
  PRODUCTS,
  UPGRADES,
  WEAPONS,
  levelForXp,
  type HelperState,
  type PlaceableId,
  type ProductId,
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
  /** Calm background music on/off (independent of the SFX mute). */
  musicOn: boolean;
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
  /** Goods unloaded into each product's market container (100 max each). */
  counterStock: Record<ProductId, number>;
  /** Extension fields bought at their gate pads (wheat is always open).
   *  Field access is pay-to-access; farm level never gates a field. */
  paidFields: Record<ProductId, boolean>;
  tutorialStep: number;
  tutorialDone: boolean;
  /** Customer angry gauge, 0–100. At 100 the run ends. */
  angryGauge: number;
  /** Helper crew (automation): count + speed/carry upgrade levels. */
  helpers: HelperState;
  seenHints: string[];
  /** Upgrade items placed on pads in cleared forest lots. */
  placeables: PlacedItem[];
}

export interface PlacedItem {
  item: PlaceableId;
  lotId: string;
  padIndex: number;
}

/** Placement pads per cleared forest lot. */
export const PADS_PER_LOT = 3;

const SAVE_KEY = 'farmpod-save-v2';

/** Container stock from an old/corrupt save: non-negative ints, capped at 100 each. */
function sanitizeCounterStock(raw: unknown): Record<ProductId, number> {
  const stock = Object.fromEntries(
    (Object.keys(PRODUCTS) as ProductId[]).map((id) => [id, 0]),
  ) as Record<ProductId, number>;
  if (!raw || typeof raw !== 'object') return stock;
  for (const product of Object.keys(stock) as ProductId[]) {
    const value = (raw as Record<string, unknown>)[product];
    const n = typeof value === 'number' && Number.isFinite(value) ? Math.floor(value) : 0;
    stock[product] = Math.max(0, Math.min(100, n));
  }
  return stock;
}

/** Old saves unlocked fields by farm level (egg Lv2 … pumpkin Lv5, or a
 *  bought coop upgrade). Those players keep access: treat every field
 *  they had reached as already paid, so nobody loses progress. */
const LEGACY_UNLOCK_LEVEL: Record<ProductId, number> = {
  wheat: 1, egg: 2, apple: 3, milk: 4, pumpkin: 5,
  // Newer fields were never level-unlocked — legacy saves must buy them.
  corn: 99, berry: 99, honey: 99, flower: 99,
};

function sanitizePaidFields(
  raw: unknown,
  legacyLevel: number,
  legacyCoopBought: boolean,
): Record<ProductId, boolean> {
  const paid = {} as Record<ProductId, boolean>;
  const hasPaid = !!raw && typeof raw === 'object';
  for (const product of Object.keys(PRODUCTS) as ProductId[]) {
    if (PRODUCTS[product].fieldPrice <= 0) {
      paid[product] = true; // wheat is free/open from the start
    } else if (hasPaid) {
      paid[product] = (raw as Record<string, unknown>)[product] === true;
    } else {
      paid[product] =
        legacyLevel >= LEGACY_UNLOCK_LEVEL[product] ||
        (product === 'egg' && legacyCoopBought);
    }
  }
  return paid;
}

/** Placed items from a save: valid item/lot/pad, one item per pad. */
function sanitizePlaceables(raw: unknown): PlacedItem[] {
  if (!Array.isArray(raw)) return [];
  const placed: PlacedItem[] = [];
  const usedPads = new Set<string>();
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const { item, lotId, padIndex } = entry as Partial<PlacedItem>;
    if (!PLACEABLES.some((def) => def.id === item)) continue;
    if (!FOREST_LOTS.some((lot) => lot.id === lotId)) continue;
    if (typeof padIndex !== 'number' || !Number.isInteger(padIndex)) continue;
    if (padIndex < 0 || padIndex >= PADS_PER_LOT) continue;
    const key = `${lotId}:${padIndex}`;
    if (usedPads.has(key)) continue;
    usedPads.add(key);
    placed.push({ item: item as PlaceableId, lotId: lotId as string, padIndex });
  }
  return placed;
}

/** Helper crew from a save: non-negative ints clamped to config maxima. */
function sanitizeHelpers(raw: unknown): HelperState {
  const maxFor = (id: string) =>
    HELPER_UPGRADES.find((def) => def.id === id)?.maxLevel ?? 0;
  const clamp = (value: unknown, max: number) =>
    typeof value === 'number' && Number.isFinite(value)
      ? Math.max(0, Math.min(max, Math.floor(value)))
      : 0;
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    count: clamp(obj.count, maxFor('hire')),
    speedLevel: clamp(obj.speedLevel, maxFor('speed')),
    carryLevel: clamp(obj.carryLevel, maxFor('carry')),
  };
}

export function defaultSave(): SaveState {
  const levels = {} as Record<UpgradeId, number>;
  for (const def of UPGRADES) levels[def.id] = 0;
  return {
    money: 0,
    levels,
    muted: false,
    musicOn: true,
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
    counterStock: Object.fromEntries(
      (Object.keys(PRODUCTS) as ProductId[]).map((id) => [id, 0]),
    ) as Record<ProductId, number>,
    paidFields: Object.fromEntries(
      (Object.keys(PRODUCTS) as ProductId[]).map((id) => [id, PRODUCTS[id].fieldPrice <= 0]),
    ) as Record<ProductId, boolean>,
    tutorialStep: 0,
    tutorialDone: false,
    angryGauge: 0,
    helpers: { count: 0, speedLevel: 0, carryLevel: 0 },
    seenHints: [],
    placeables: [],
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
    // Levels are endless; XP is the source of truth, so a save that
    // sat at the old Lv9 cap with XP to spare levels up on load. The
    // stored level only wins if it's ahead (legacy saves), clamped
    // to a corruption guard far past anything the XP curve allows.
    let level =
      typeof parsed.level === 'number' && Number.isFinite(parsed.level)
        ? Math.min(200, Math.max(1, Math.floor(parsed.level)))
        : levelForXp(xp);
    level = Math.max(level, levelForXp(xp));
    // Legacy saves: the old coop upgrade / level-unlocked fields migrate
    // to paidFields below (access kept, nothing re-charged).
    const legacyCoopBought =
      typeof (parsed.levels as Record<string, unknown> | undefined)?.coop === 'number' &&
      ((parsed.levels as Record<string, number>).coop ?? 0) > 0;
    return {
      money: typeof parsed.money === 'number' ? Math.max(0, Math.floor(parsed.money)) : 0,
      levels,
      muted: parsed.muted === true,
      musicOn: parsed.musicOn !== false,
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
      counterStock: sanitizeCounterStock(parsed.counterStock),
      paidFields: sanitizePaidFields(parsed.paidFields, level, legacyCoopBought),
      tutorialStep:
        typeof parsed.tutorialStep === 'number' ? Math.max(0, Math.floor(parsed.tutorialStep)) : 0,
      tutorialDone: parsed.tutorialDone === true,
      // Old saves have no gauge — start calm at 0.
      angryGauge:
        typeof parsed.angryGauge === 'number' && Number.isFinite(parsed.angryGauge)
          ? Math.max(0, Math.min(100, parsed.angryGauge))
          : 0,
      // Old saves have no helper crew — start with none.
      helpers: sanitizeHelpers(parsed.helpers),
      seenHints: Array.isArray(parsed.seenHints)
        ? parsed.seenHints.filter((h): h is string => typeof h === 'string')
        : [],
      placeables: sanitizePlaceables(parsed.placeables),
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
