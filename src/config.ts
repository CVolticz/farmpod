/**
 * All game balance / tuning lives here. Tweak numbers, add products,
 * or add upgrades in this file — gameplay code reads everything from it.
 * This module is engine-agnostic (no Three.js imports).
 */

export type ProductId =
  | 'wheat' | 'egg' | 'apple' | 'milk' | 'pumpkin'
  | 'corn' | 'berry' | 'honey' | 'flower';

export interface ProductDef {
  id: ProductId;
  name: string;
  icon: string;
  /** Base sell price in dollars (before the "Better Prices" upgrade). */
  basePrice: number;
  /** Extra dollars per level of the price upgrade. */
  pricePerUpgradeLevel: number;
  /** Inclusive [min, max] quantity a customer orders. */
  orderQty: [number, number];
  /** Relative chance a customer orders this (once its field is bought).
   *  Higher farm levels weight pricier products up — see pickOrder. */
  orderWeight: number;
  /** Cash price to buy this product's extension field at its gate pad.
   *  Wheat is free/open from the start; the rest are pay-to-access —
   *  farm level never gates a field. */
  fieldPrice: number;
  /** Extension field name shown on its gate sign / buy feedback. */
  fieldName: string;
}

export const PRODUCTS: Record<ProductId, ProductDef> = {
  wheat: {
    id: 'wheat',
    name: 'Wheat bales',
    icon: '🌾',
    basePrice: 4,
    pricePerUpgradeLevel: 1,
    orderQty: [6, 12],
    orderWeight: 46,
    fieldPrice: 0,
    fieldName: 'Wheat field',
    // Harvested by walking through the wheat field — no producer timer.
  },
  egg: {
    id: 'egg',
    name: 'Eggs',
    icon: '🥚',
    basePrice: 9,
    pricePerUpgradeLevel: 3,
    orderQty: [2, 4],
    orderWeight: 28,
    fieldPrice: 150,
    fieldName: 'Chicken coop field',
  },
  apple: {
    id: 'apple',
    name: 'Apples',
    icon: '🍎',
    basePrice: 14,
    pricePerUpgradeLevel: 4,
    orderQty: [3, 5],
    orderWeight: 22,
    fieldPrice: 400,
    fieldName: 'Apple orchard field',
  },
  milk: {
    id: 'milk',
    name: 'Milk bottles',
    icon: '🥛',
    basePrice: 20,
    pricePerUpgradeLevel: 5,
    orderQty: [2, 4],
    orderWeight: 18,
    fieldPrice: 900,
    fieldName: 'Cow pasture field',
  },
  pumpkin: {
    id: 'pumpkin',
    name: 'Pumpkins',
    icon: '🎃',
    basePrice: 28,
    pricePerUpgradeLevel: 7,
    orderQty: [2, 3],
    orderWeight: 14,
    fieldPrice: 1800,
    fieldName: 'Pumpkin patch field',
  },
  corn: {
    id: 'corn',
    name: 'Corn',
    icon: '🌽',
    basePrice: 16,
    pricePerUpgradeLevel: 4,
    orderQty: [3, 5],
    orderWeight: 16,
    fieldPrice: 2500,
    fieldName: 'Cornfield',
  },
  berry: {
    id: 'berry',
    name: 'Berries',
    icon: '🫐',
    basePrice: 22,
    pricePerUpgradeLevel: 5,
    orderQty: [2, 4],
    orderWeight: 13,
    fieldPrice: 3500,
    fieldName: 'Berry patch field',
  },
  honey: {
    id: 'honey',
    name: 'Honey jars',
    icon: '🍯',
    basePrice: 34,
    pricePerUpgradeLevel: 8,
    orderQty: [1, 3],
    orderWeight: 10,
    fieldPrice: 5000,
    fieldName: 'Beehive meadow field',
  },
  flower: {
    id: 'flower',
    name: 'Flower bouquets',
    icon: '🌻',
    basePrice: 40,
    pricePerUpgradeLevel: 10,
    orderQty: [1, 3],
    orderWeight: 8,
    fieldPrice: 7000,
    fieldName: 'Flower garden field',
  },
};

export interface LevelDef {
  level: number;
  /** Cumulative XP required to reach this level. */
  xpRequired: number;
  title: string;
  /** Banner line shown on reaching this level. Levels grow customer
   *  demand for pricier goods; they do NOT unlock fields — extension
   *  fields are bought with cash at their gate pads (fieldPrice). */
  unlockLabel: string;
}

/**
 * Authored level table (Lv1–9): XP thresholds and titles tied to the
 * field ladder. Levels are ENDLESS past this table — see LEVEL_CURVE
 * below; there is no max farm level. Add a product/field via PRODUCTS
 * (fieldPrice) plus a field/producer in Game.ts.
 */
export const LEVELS: LevelDef[] = [
  {
    level: 1,
    xpRequired: 0,
    title: 'Starter Farm',
    unlockLabel: '🌾 Wheat field is open — buy extension fields at their gate pads',
  },
  {
    level: 2,
    xpRequired: 60,
    title: 'Chicken Keeper',
    unlockLabel: 'Customer demand grows — 🥚 coop field is $150 at the east gate',
  },
  {
    level: 3,
    xpRequired: 170,
    title: 'Orchard Grower',
    unlockLabel: 'Customer demand grows — 🍎 orchard field is $400 at the west gate',
  },
  {
    level: 4,
    xpRequired: 340,
    title: 'Dairy Farmer',
    unlockLabel: 'Customer demand grows — 🥛 pasture field is $900 at the south gate',
  },
  {
    level: 5,
    xpRequired: 580,
    title: 'Harvest Master',
    unlockLabel: 'Customer demand grows — 🎃 pumpkin field is $1,800 at the south gate',
  },
  {
    level: 6,
    xpRequired: 900,
    title: 'Corn Baron',
    unlockLabel: 'Customer demand grows — 🌽 cornfield is $2,500 at the west gate',
  },
  {
    level: 7,
    xpRequired: 1300,
    title: 'Berry Picker',
    unlockLabel: 'Customer demand grows — 🫐 berry patch is $3,500 at the east gate',
  },
  {
    level: 8,
    xpRequired: 1800,
    title: 'Beekeeper',
    unlockLabel: 'Customer demand grows — 🍯 beehive meadow is $5,000 at the north gate',
  },
  {
    level: 9,
    xpRequired: 2400,
    title: 'Flower Grower',
    unlockLabel: 'Customer demand grows — 🌻 flower garden is $7,000 at the south gate',
  },
];

/**
 * Endless progression past the authored table. Each level beyond Lv9
 * costs 18% more XP than the level before it (Lv9→10 = 708 XP on top
 * of the 600 XP Lv8→9 step), so levels keep coming but each one is a
 * bigger achievement: Lv10 at 3,108 XP, Lv15 at ~9,100, Lv20 at
 * ~22,800, Lv30 at ~125,000. No cap.
 */
export const LEVEL_CURVE = {
  /** Last authored level; the formula takes over above it. */
  authoredTopLevel: LEVELS[LEVELS.length - 1].level,
  /** XP step into the authored top level (Lv8→9), the curve's seed. */
  seedStepXp:
    LEVELS[LEVELS.length - 1].xpRequired - LEVELS[LEVELS.length - 2].xpRequired,
  /** Each endless level costs this × the previous level's step. */
  stepGrowth: 1.18,
} as const;

/** Titles for endless levels; the last one repeats forever. */
const ENDLESS_TITLES = [
  'Market Gardener', // Lv10
  'Valley Farmer',
  'County Fair Champion',
  'Regional Supplier',
  'Farm Tycoon',
  'Agricultural Magnate',
  'Harvest Legend',
  'Golden Acres Baron',
  'Empire Builder',
  'Farm Sovereign',
  'Living Legend', // Lv20
  'Eternal Farmer', // Lv21+
];

/** Cumulative XP required to reach `level` (any level ≥ 1, no cap). */
export function xpRequiredForLevel(level: number): number {
  const lv = Math.max(1, Math.floor(level));
  if (lv <= LEVEL_CURVE.authoredTopLevel) return LEVELS[lv - 1].xpRequired;
  const top = LEVELS[LEVELS.length - 1];
  const n = lv - LEVEL_CURVE.authoredTopLevel;
  const g = LEVEL_CURVE.stepGrowth;
  // Sum of geometric steps: seed·g + seed·g² + … + seed·gⁿ
  const extra = (LEVEL_CURVE.seedStepXp * g * (Math.pow(g, n) - 1)) / (g - 1);
  return Math.round(top.xpRequired + extra);
}

export function levelDefFor(level: number): LevelDef {
  const lv = Math.max(1, Math.floor(level));
  if (lv <= LEVEL_CURVE.authoredTopLevel) return LEVELS[lv - 1];
  const title =
    ENDLESS_TITLES[Math.min(lv - LEVEL_CURVE.authoredTopLevel - 1, ENDLESS_TITLES.length - 1)];
  return {
    level: lv,
    xpRequired: xpRequiredForLevel(lv),
    title,
    unlockLabel:
      lv <= 13
        ? 'Customer demand for premium goods keeps growing — keep those tables stocked!'
        : 'Your farm empire grows — let the helpers run it while you expand 👑',
  };
}

export function levelForXp(xp: number): number {
  const safeXp = Number.isFinite(xp) ? Math.max(0, xp) : 0;
  let level = 1;
  for (const def of LEVELS) {
    if (safeXp >= def.xpRequired) level = def.level;
  }
  if (level < LEVEL_CURVE.authoredTopLevel) return level;
  // Invert the geometric curve, then nudge to the exact boundary.
  const top = LEVELS[LEVELS.length - 1];
  const g = LEVEL_CURVE.stepGrowth;
  const ratio =
    1 + ((safeXp - top.xpRequired) * (g - 1)) / (LEVEL_CURVE.seedStepXp * g);
  level = LEVEL_CURVE.authoredTopLevel + Math.max(0, Math.floor(Math.log(ratio) / Math.log(g)));
  while (xpRequiredForLevel(level + 1) <= safeXp) level++;
  while (level > LEVEL_CURVE.authoredTopLevel && xpRequiredForLevel(level) > safeXp) level--;
  return level;
}

/** XP still needed for the next level. Always a next level — no cap. */
export function xpToNextLevel(xp: number): number {
  const safeXp = Number.isFinite(xp) ? Math.max(0, xp) : 0;
  return xpRequiredForLevel(levelForXp(safeXp) + 1) - safeXp;
}

/**
 * How farm level scales gameplay. Levels are endless, so every
 * multiplier they feed is capped — late game keeps the pressure and
 * premium demand of a high level without spiralling past playable.
 */
export const LEVEL_SCALING = {
  /** Non-wheat demand weight growth per level (Lv9 = 2.44×). */
  demandGrowthPerLevel: 0.18,
  /** Demand weight ceiling, reached around Lv13. */
  demandMultiplierCap: 3,
} as const;

/** Demand weight multiplier for non-wheat products at this level. */
export function demandMultiplierFor(level: number): number {
  return Math.min(
    LEVEL_SCALING.demandMultiplierCap,
    1 + LEVEL_SCALING.demandGrowthPerLevel * Math.max(0, level - 1),
  );
}

export type UpgradeId = 'backpack' | 'boots' | 'harvester' | 'prices';

export interface UpgradeDef {
  id: UpgradeId;
  name: string;
  icon: string;
  description: string;
  baseCost: number;
  /** Cost multiplier per level already owned. */
  costGrowth: number;
  maxLevel: number;
}

export const UPGRADES: UpgradeDef[] = [
  {
    id: 'backpack',
    name: 'Taller Stack',
    icon: '🎒',
    description: '+6 carrying capacity (taller bale tower!)',
    baseCost: 60,
    costGrowth: 1.65,
    maxLevel: 12,
  },
  {
    id: 'boots',
    name: 'Swift Boots',
    icon: '🥾',
    description: '+6% move speed (max +60%)',
    baseCost: 70,
    costGrowth: 1.6,
    maxLevel: 10,
  },
  {
    id: 'harvester',
    name: 'Wider Harvester',
    icon: '🚜',
    description: 'Clears a wider swath; wheat regrows faster',
    baseCost: 90,
    costGrowth: 1.75,
    maxLevel: 10,
  },
  {
    id: 'prices',
    name: 'Better Prices',
    icon: '🏷️',
    description: '+$1 per bale, +$3 per egg',
    baseCost: 140,
    costGrowth: 1.9,
    maxLevel: 12,
  },
];

/* ---------------- Placeable upgrade items (cleared lots) ---------------- */

export type PlaceableId =
  | 'sprinkler' | 'scarecrow' | 'greenhouse' | 'storageShed' | 'windmill' | 'beehive';

export interface PlaceableDef {
  id: PlaceableId;
  name: string;
  icon: string;
  /** Effect text shown in the upgrade panel. */
  description: string;
  baseCost: number;
  /** Cost multiplier per item of this type already placed. */
  costGrowth: number;
}

/**
 * Buyable items placed on pads in CLEARED forest lots (2-3 pads per lot).
 * Effects stack with caps — see the derived helpers below. Prices grow
 * per item of the same type already placed.
 */
export const PLACEABLES: PlaceableDef[] = [
  {
    id: 'sprinkler',
    name: 'Sprinkler',
    icon: '💦',
    description: '+25% producer & wheat regrowth speed (max +100%)',
    baseCost: 600,
    costGrowth: 1.6,
  },
  {
    id: 'scarecrow',
    name: 'Scarecrow',
    icon: '🧑‍🌾',
    description: '+10% sell prices (max +50%)',
    baseCost: 800,
    costGrowth: 1.6,
  },
  {
    id: 'beehive',
    name: 'Beehive',
    icon: '🐝',
    description: 'Makes honey stock if you own the meadow, else +$2 every 20s',
    baseCost: 900,
    costGrowth: 1.6,
  },
  {
    id: 'storageShed',
    name: 'Storage Shed',
    icon: '📦',
    description: '+50 capacity at every market table (max +200)',
    baseCost: 1000,
    costGrowth: 1.6,
  },
  {
    id: 'greenhouse',
    name: 'Greenhouse',
    icon: '🪴',
    description: '+50 producer stockpile capacity (max +200)',
    baseCost: 1200,
    costGrowth: 1.6,
  },
  {
    id: 'windmill',
    name: 'Windmill',
    icon: '🌬️',
    description: '+25% customer patience, customers arrive faster (max +100%)',
    baseCost: 1500,
    costGrowth: 1.6,
  },
];

export function placeableCost(def: PlaceableDef, ownedCount: number): number {
  return Math.round(def.baseCost * Math.pow(def.costGrowth, ownedCount));
}

/** Placed-item counts by type — input to every placeable effect helper. */
export type PlaceableCounts = Record<PlaceableId, number>;

export function emptyPlaceableCounts(): PlaceableCounts {
  return { sprinkler: 0, scarecrow: 0, greenhouse: 0, storageShed: 0, windmill: 0, beehive: 0 };
}

/** Producer/wheat regrowth speed multiplier from sprinklers (cap 2x). */
export function regrowthMultiplierFor(counts: PlaceableCounts): number {
  return Math.min(2, 1 + 0.25 * counts.sprinkler);
}

/** Sell-price multiplier from scarecrows (cap +50%). */
export function priceMultiplierFor(counts: PlaceableCounts): number {
  return Math.min(1.5, 1 + 0.1 * counts.scarecrow);
}

/** Extra market-container capacity from storage sheds (cap +200). */
export function containerCapacityBonusFor(counts: PlaceableCounts): number {
  return Math.min(200, 50 * counts.storageShed);
}

/** Extra producer stockpile capacity from greenhouses (cap +200). */
export function producerCapacityBonusFor(counts: PlaceableCounts): number {
  return Math.min(200, 50 * counts.greenhouse);
}

/** Customer patience multiplier from windmills (cap 2x). */
export function patienceMultiplierFor(counts: PlaceableCounts): number {
  return Math.min(2, 1 + 0.25 * counts.windmill);
}

/**
 * Units a drop area can hold before it is full: producer stockpiles
 * (egg/apple/milk/pumpkin crates) and EACH designated market container
 * (wheat bin / egg crates / apple crate / milk rack / pumpkin pile).
 * Unloading into a product's container is unconditional up to this
 * capacity — no customer needs to want the goods; customers buy from
 * the matching container afterwards.
 * Deliberately separate from backpack carry capacity — a deep drop queue
 * lets dropping stay smooth and non-blocking instead of clunky.
 */
export const DROP_AREA_CAPACITY = 100;

export const TUNING = {
  player: {
    baseSpeed: 6.6, // world units / sec (bigger farm, longer lanes)
    // Swift Boots: +6%/level, hard-capped at +60% total (max 10.56 u/s).
    // Was +12%/level uncapped (+120%, 14.52 u/s at max) — felt too fast.
    speedPerBootsLevel: 0.06,
    maxBootsSpeedBoost: 0.6,
    baseCapacity: 10,
    capacityPerBackpackLevel: 6,
    radius: 0.34, // forgiving footprint — slides past props instead of snagging
  },
  wheat: {
    /** Harvest swath radius around the player. */
    baseHarvestRadius: 0.95,
    harvestRadiusPerLevel: 0.16,
    /** Seconds for a harvested tile to regrow. */
    baseRegrowSec: 10,
    regrowSpeedupPerLevel: 0.14,
  },
  eggs: {
    produceMs: 2600,
    stockCap: DROP_AREA_CAPACITY,
    pickupRadius: 1.7,
    pickupTickMs: 90,
  },
  selling: {
    sellTickMs: 90,
    /** How close to the cash pad to collect the pile. */
    cashCollectRadius: 1.7,
  },
  xp: {
    perItemSold: 2,
    perOrderServed: 12,
  },
  customers: {
    /** Customers line up at their product's station (container), not one
     *  central queue. Each station lane holds this many. */
    perStationQueue: 3,
    /** Total concurrent customers with one station open; each extra paid
     *  station adds 2, capped — more stations, more footfall. */
    baseMaxCustomers: 4,
    maxCustomersCap: 16,
    spawnIntervalMs: 3000,
    patienceMs: 60000,
    walkSpeed: 3.2, // farther tables on the bigger farm
  },
} as const;

/* ---------------- Customer angry gauge ---------------- */

/**
 * The angry gauge (0–100%) is the run's pressure clock. It fills while
 * customers wait past a grace period and jumps when one leaves unserved;
 * completing an order relieves it, so good service keeps it down. Fill
 * is slow at Lv1 and speeds up every farm level. At 100% the customers
 * revolt — game over.
 */
export const ANGRY_GAUGE = {
  /** Waiting this long is free — no fill during the grace period. */
  graceMs: 12000,
  /** %/sec per customer waiting past grace, at farm level 1. */
  baseFillPerSecPerCustomer: 0.09,
  /** Fill-rate growth per farm level above 1 (Lv9 = 4.2× the Lv1 rate). */
  fillGrowthPerLevel: 0.4,
  /** Level-scale ceiling (levels are endless): fill AND relief both
   *  stop growing here, around Lv14, so pressure stays playable. */
  levelScaleCap: 6,
  /** At most this many waiting customers feed the gauge at once. */
  maxCustomersCounted: 3,
  /** Gauge jump when a customer leaves unserved, at farm level 1. */
  leaveChunkBase: 5,
  /** Extra leave jump per farm level above 1 (Lv9 = +15). */
  leaveChunkPerLevel: 1.25,
  /** Leave-jump ceiling, reached around Lv13. */
  leaveChunkCap: 20,
  /**
   * Gauge relief for completing an order — the way back down. Scales
   * with farm level by the SAME factor as fill speed (so relief keeps
   * pace as pressure rises) and with product value: pricier goods make
   * customers happier. See angryServeReliefFor.
   */
  serveReliefBase: 2.5,
  /** Cap so one luxury order can't wipe the gauge at high level. */
  serveReliefCap: 30,
  /** One warning toast when crossing this; re-arms below warningRearm. */
  warningThreshold: 70,
  warningRearm: 60,
  /** First-time hint once the gauge first reaches this. */
  hintThreshold: 10,
} as const;

/** Shared level scaling: fill speed AND serve relief both multiply by
 *  this, so bringing the gauge down keeps pace with it rising — at
 *  every level, including past the cap, since both sides share it. */
export function angryLevelScaleFor(level: number): number {
  return Math.min(
    ANGRY_GAUGE.levelScaleCap,
    1 + ANGRY_GAUGE.fillGrowthPerLevel * Math.max(0, level - 1),
  );
}

/** Gauge fill rate (%/sec) for ONE customer waiting past grace. */
export function angryFillPerSecFor(level: number): number {
  return ANGRY_GAUGE.baseFillPerSecPerCustomer * angryLevelScaleFor(level);
}

/**
 * Gauge relief for completing an order of this product:
 *   2.5 × levelScale × √(basePrice / wheatPrice), capped at 30.
 * Wheat (Lv1) relieves 2.5 — about 28s of one customer's fill, the
 * same offset at every level since both sides share levelScale.
 * Flower bouquets relieve ~3.2× wheat at any level.
 */
export function angryServeReliefFor(level: number, product: ProductId): number {
  const valueFactor = Math.sqrt(PRODUCTS[product].basePrice / PRODUCTS.wheat.basePrice);
  return Math.min(
    ANGRY_GAUGE.serveReliefCap,
    ANGRY_GAUGE.serveReliefBase * angryLevelScaleFor(level) * valueFactor,
  );
}

/** Gauge jump when a customer leaves unserved at this farm level. */
export function angryLeaveChunkFor(level: number): number {
  return Math.min(
    ANGRY_GAUGE.leaveChunkCap,
    ANGRY_GAUGE.leaveChunkBase + ANGRY_GAUGE.leaveChunkPerLevel * Math.max(0, level - 1),
  );
}

/** Derived stats from upgrade levels — single source of truth for effects. */
export function capacityFor(levels: Record<UpgradeId, number>): number {
  return TUNING.player.baseCapacity + levels.backpack * TUNING.player.capacityPerBackpackLevel;
}

export function speedFor(levels: Record<UpgradeId, number>): number {
  const boost = Math.min(
    Math.max(0, levels.boots) * TUNING.player.speedPerBootsLevel,
    TUNING.player.maxBootsSpeedBoost,
  );
  return TUNING.player.baseSpeed * (1 + boost);
}

export function harvestRadiusFor(levels: Record<UpgradeId, number>): number {
  return TUNING.wheat.baseHarvestRadius + levels.harvester * TUNING.wheat.harvestRadiusPerLevel;
}

export function regrowSecFor(levels: Record<UpgradeId, number>): number {
  return TUNING.wheat.baseRegrowSec / (1 + levels.harvester * TUNING.wheat.regrowSpeedupPerLevel);
}

export function priceFor(product: ProductDef, levels: Record<UpgradeId, number>): number {
  return product.basePrice + levels.prices * product.pricePerUpgradeLevel;
}

export function upgradeCost(def: UpgradeDef, currentLevel: number): number {
  return Math.round(def.baseCost * Math.pow(def.costGrowth, currentLevel));
}

/* ---------------- Helpers (automation) ---------------- */

/**
 * Helper NPCs automate the pipeline toward a fully automated endgame:
 * they walk from fields/producers carrying goods to the matching
 * station container, and collect station cash from the cash pad into
 * the player's balance. Count/speed/carry all scale so a late-game
 * crew runs the farm without the player carrying anything — freeing
 * the player to explore and set up more stations/farms.
 */
export type HelperUpgradeId = 'hire' | 'speed' | 'carry';

export interface HelperUpgradeDef {
  id: HelperUpgradeId;
  name: string;
  icon: string;
  description: string;
  baseCost: number;
  costGrowth: number;
  maxLevel: number;
}

export const HELPER_UPGRADES: HelperUpgradeDef[] = [
  {
    id: 'hire',
    name: 'Hire Helper',
    icon: '🤖',
    description: 'A helper hauls goods from fields to their tables and collects cash',
    baseCost: 500,
    costGrowth: 1.8,
    maxLevel: 8,
  },
  {
    id: 'speed',
    name: 'Helper Boots',
    icon: '👟',
    description: '+10% helper move speed',
    baseCost: 300,
    costGrowth: 1.7,
    maxLevel: 8,
  },
  {
    id: 'carry',
    name: 'Helper Basket',
    icon: '🧺',
    description: '+4 helper carrying capacity',
    baseCost: 250,
    costGrowth: 1.65,
    maxLevel: 10,
  },
];

export const HELPERS = {
  baseSpeed: 4.4, // world units / sec (player base is 6.6)
  speedPerLevel: 0.1,
  baseCarry: 6,
  carryPerLevel: 4,
  /** Don't make a trip for fewer goods than this unless a customer waits. */
  minLoad: 6,
  /** Cash pile value that pulls a helper off goods duty to collect. */
  cashCollectThreshold: 30,
  loadMs: 600,
} as const;

/** Persisted helper crew state (old saves default to no helpers). */
export interface HelperState {
  count: number;
  speedLevel: number;
  carryLevel: number;
}

export function helperCost(def: HelperUpgradeDef, currentLevel: number): number {
  return Math.round(def.baseCost * Math.pow(def.costGrowth, currentLevel));
}

export function helperSpeedFor(speedLevel: number): number {
  return HELPERS.baseSpeed * (1 + speedLevel * HELPERS.speedPerLevel);
}

export function helperCarryFor(carryLevel: number): number {
  return HELPERS.baseCarry + carryLevel * HELPERS.carryPerLevel;
}

/* ---------------- Forest lots, resources, weapons, creatures ---------------- */

export type ResourceId = 'wood' | 'stone' | 'iron';

export const RESOURCES: Record<ResourceId, { id: ResourceId; name: string; icon: string }> = {
  wood: { id: 'wood', name: 'Wood', icon: '🪵' },
  stone: { id: 'stone', name: 'Stone', icon: '🪨' },
  iron: { id: 'iron', name: 'Iron ore', icon: '⛏️' },
};

export type WeaponId = 'woodenAxe' | 'stoneAxe' | 'ironSword' | 'steelSword';

export interface WeaponDef {
  id: WeaponId;
  name: string;
  icon: string;
  /** Damage per swing against creatures. */
  damage: number;
  /** Damage per swing against trees/rocks/branches (chop/mine speed). */
  chopPower: number;
  cooldownMs: number;
  recipe: Partial<Record<ResourceId, number>>;
}

export const WEAPONS: WeaponDef[] = [
  { id: 'woodenAxe', name: 'Wooden Axe', icon: '🪓', damage: 6, chopPower: 8, cooldownMs: 620, recipe: {} },
  { id: 'stoneAxe', name: 'Stone Axe', icon: '🪓', damage: 11, chopPower: 15, cooldownMs: 560, recipe: { wood: 6, stone: 4 } },
  { id: 'ironSword', name: 'Iron Sword', icon: '🗡️', damage: 20, chopPower: 22, cooldownMs: 500, recipe: { wood: 4, iron: 5 } },
  { id: 'steelSword', name: 'Steel Sword', icon: '⚔️', damage: 34, chopPower: 34, cooldownMs: 440, recipe: { wood: 6, stone: 4, iron: 10 } },
];

export type CreatureType = 'boar' | 'wolf';

export interface CreatureDef {
  type: CreatureType;
  name: string;
  icon: string;
  hp: number;
  damage: number;
  speed: number;
  aggroRadius: number;
  /** Resource dropped on defeat. */
  drop: ResourceId;
  dropQty: number;
  xp: number;
}

export const CREATURES: Record<CreatureType, CreatureDef> = {
  boar: { type: 'boar', name: 'Wild Boar', icon: '🐗', hp: 30, damage: 8, speed: 2.4, aggroRadius: 5.5, drop: 'wood', dropQty: 2, xp: 10 },
  wolf: { type: 'wolf', name: 'Wolf', icon: '🐺', hp: 55, damage: 14, speed: 3.4, aggroRadius: 7, drop: 'iron', dropQty: 2, xp: 22 },
};

export interface ForestLotDef {
  id: string;
  name: string;
  /** Cash price to open the gate. */
  price: number;
  /** Axis-aligned lot rectangle (contents inside are angled/organic). */
  center: { x: number; z: number };
  width: number;
  depth: number;
  /** Gate point on the side facing the farm; stand here to buy/open. */
  gate: { x: number; z: number };
  trees: number;
  rocks: number;
  /** Of the rocks, how many are iron-bearing. */
  ironRocks: number;
  branches: number;
  creatures: { type: CreatureType; count: number }[];
  /** Obstacle HP multiplier — later lots are tougher. */
  toughness: number;
  rewardMoney: number;
  rewardXp: number;
}

/**
 * Forest lots around the farm. Nearer lots are cheaper with fewer
 * obstacles; farther lots cost more, hit harder, and pay better.
 * Add a row (plus nothing else — Game.ts builds from this table).
 */
export const FOREST_LOTS: ForestLotDef[] = [
  {
    id: 'east-woods',
    name: 'East Woods',
    price: 150,
    center: { x: 27, z: -1 }, // attaches to yard east fence (x=20)
    width: 14,
    depth: 14,
    gate: { x: 20, z: -1 }, // gate in the shared yard fence
    trees: 5, rocks: 2, ironRocks: 0, branches: 3,
    creatures: [{ type: 'boar', count: 1 }],
    toughness: 1,
    rewardMoney: 120, rewardXp: 40,
  },
  {
    id: 'north-pines',
    name: 'North Pines',
    price: 600,
    center: { x: 17, z: -33 }, // attaches to yard north fence (z=-26)
    width: 14,
    depth: 14,
    gate: { x: 15, z: -26 },
    trees: 8, rocks: 4, ironRocks: 2, branches: 4,
    creatures: [{ type: 'boar', count: 2 }, { type: 'wolf', count: 1 }],
    toughness: 1.5,
    rewardMoney: 350, rewardXp: 90,
  },
  {
    id: 'wolf-hollow',
    name: 'Wolf Hollow',
    price: 1500,
    center: { x: -12, z: -33 }, // attaches to yard north fence (z=-26)
    width: 14,
    depth: 14,
    gate: { x: -12, z: -26 },
    trees: 10, rocks: 6, ironRocks: 4, branches: 5,
    creatures: [{ type: 'wolf', count: 3 }, { type: 'boar', count: 2 }],
    toughness: 2.2,
    rewardMoney: 800, rewardXp: 180,
  },
];

export const COMBAT = {
  playerMaxHp: 100,
  attackRange: 2.3,
  creatureAttackRange: 1.35,
  creatureAttackCooldownMs: 1000,
  hurtIFramesMs: 800,
  regenPerSec: 2.5,
  regenDelayMs: 5000,
  gateHoldMs: 800,
} as const;

/* ---------------- Beginner tutorial quest chain ---------------- */

export interface TutorialStep {
  id: string;
  text: string;
  /** World-space beacon target key resolved in Game.ts. */
  target: 'player' | 'wheat' | 'truck' | 'cashPad' | 'stall' | 'coop' | 'forestGate' | 'forge' | 'corn';
}

export const TUTORIAL_STEPS: TutorialStep[] = [
  { id: 'move', text: '👆 Drag the joystick to move around', target: 'player' },
  { id: 'harvest', text: '🌾 Head through the west gate and run through the wheat field', target: 'wheat' },
  { id: 'fill', text: '🎒 Fill your stack — carry at least 5 goods', target: 'wheat' },
  { id: 'sell', text: '🧺 Stand at the wheat table by the wheat gate to unload — customers line up and buy there, no customer needed to unload', target: 'truck' },
  { id: 'cash', text: '💰 Walk over the cash pile beside the table to collect your money', target: 'cashPad' },
  { id: 'upgrade', text: '⬆️ Open Upgrades and buy your first upgrade', target: 'stall' },
  { id: 'buyfield', text: '🥚 Save $150, then stand on the gold pad at the east gate to buy the chicken coop field', target: 'coop' },
  { id: 'forest', text: '🌲 Open the East Woods gate and chop some wood', target: 'forestGate' },
  { id: 'craft', text: '⚒️ Craft a better weapon at the forge', target: 'forge' },
  { id: 'expand', text: '🌽 Keep expanding: buy the cornfield ($2,500 west), berry, honey and flower fields — and place upgrade items on pads in cleared forest lots', target: 'corn' },
];
