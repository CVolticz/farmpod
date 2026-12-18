/**
 * All game balance / tuning lives here. Tweak numbers, add products,
 * or add upgrades in this file — gameplay code reads everything from it.
 * This module is engine-agnostic (no Three.js imports).
 */

export type ProductId = 'wheat' | 'egg' | 'apple' | 'milk' | 'pumpkin';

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
  /** Relative chance a customer orders this (once unlocked). */
  orderWeight: number;
  /** Farm level that unlocks this product (and its plot/producer). */
  unlockLevel: number;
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
    unlockLevel: 1,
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
    unlockLevel: 2,
  },
  apple: {
    id: 'apple',
    name: 'Apples',
    icon: '🍎',
    basePrice: 14,
    pricePerUpgradeLevel: 4,
    orderQty: [3, 5],
    orderWeight: 22,
    unlockLevel: 3,
  },
  milk: {
    id: 'milk',
    name: 'Milk bottles',
    icon: '🥛',
    basePrice: 20,
    pricePerUpgradeLevel: 5,
    orderQty: [2, 4],
    orderWeight: 18,
    unlockLevel: 4,
  },
  pumpkin: {
    id: 'pumpkin',
    name: 'Pumpkins',
    icon: '🎃',
    basePrice: 28,
    pricePerUpgradeLevel: 7,
    orderQty: [2, 3],
    orderWeight: 14,
    unlockLevel: 5,
  },
};

export interface FarmBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface LevelDef {
  level: number;
  /** Cumulative XP required to reach this level. */
  xpRequired: number;
  title: string;
  unlockProduct?: ProductId;
  unlockLabel: string;
  /** Playable farm boundary at this level — the fence moves out to match. */
  bounds: FarmBounds;
}

/**
 * Level table: XP thresholds, product unlocks, and farm expansion.
 * Add a row (plus a producer/plot in Game.ts) to extend the game.
 */
export const LEVELS: LevelDef[] = [
  {
    level: 1,
    xpRequired: 0,
    title: 'Starter Farm',
    unlockProduct: 'wheat',
    unlockLabel: '🌾 Wheat field',
    bounds: { minX: -10, maxX: 10, minZ: -15, maxZ: 15.8 },
  },
  {
    level: 2,
    xpRequired: 60,
    title: 'Chicken Keeper',
    unlockProduct: 'egg',
    unlockLabel: '🥚 Chicken coop & eggs',
    bounds: { minX: -10, maxX: 11, minZ: -16, maxZ: 15.8 },
  },
  {
    level: 3,
    xpRequired: 170,
    title: 'Orchard Grower',
    unlockProduct: 'apple',
    unlockLabel: '🍎 Apple orchard (west plot)',
    bounds: { minX: -16, maxX: 11, minZ: -16, maxZ: 15.8 },
  },
  {
    level: 4,
    xpRequired: 340,
    title: 'Dairy Farmer',
    unlockProduct: 'milk',
    unlockLabel: '🥛 Cow pasture & milk (southwest plot)',
    bounds: { minX: -16, maxX: 11, minZ: -16, maxZ: 17.5 },
  },
  {
    level: 5,
    xpRequired: 580,
    title: 'Harvest Master',
    unlockProduct: 'pumpkin',
    unlockLabel: '🎃 Pumpkin patch (south plot)',
    bounds: { minX: -16, maxX: 11, minZ: -16, maxZ: 22.5 },
  },
];

export const MAX_LEVEL = LEVELS[LEVELS.length - 1].level;

export function levelDefFor(level: number): LevelDef {
  return LEVELS[Math.min(Math.max(level, 1), MAX_LEVEL) - 1];
}

export function levelForXp(xp: number): number {
  let level = 1;
  for (const def of LEVELS) {
    if (xp >= def.xpRequired) level = def.level;
  }
  return level;
}

/** XP still needed for the next level, or null at max level. */
export function xpToNextLevel(xp: number): number | null {
  const next = LEVELS.find((def) => xp < def.xpRequired);
  return next ? next.xpRequired - xp : null;
}

export type UpgradeId = 'backpack' | 'boots' | 'harvester' | 'prices' | 'coop';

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
    description: '+12% move speed',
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
  {
    id: 'coop',
    name: 'Unlock Chicken Coop',
    icon: '🐔',
    description: 'Reach Lv 2 to unlock — hens lay eggs customers pay $9+ for',
    baseCost: 300,
    costGrowth: 1,
    maxLevel: 1,
  },
];

export const TUNING = {
  player: {
    baseSpeed: 5.2, // world units / sec
    speedPerBootsLevel: 0.12,
    baseCapacity: 10,
    capacityPerBackpackLevel: 6,
    radius: 0.42,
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
    stockCap: 8,
    pickupRadius: 1.7,
    pickupTickMs: 150,
  },
  selling: {
    sellTickMs: 170,
    /** How close to the cash pad to collect the pile. */
    cashCollectRadius: 1.7,
  },
  xp: {
    perItemSold: 2,
    perOrderServed: 12,
  },
  customers: {
    maxQueue: 4,
    spawnIntervalMs: 3000,
    patienceMs: 60000,
    walkSpeed: 2.6,
  },
} as const;

/** Derived stats from upgrade levels — single source of truth for effects. */
export function capacityFor(levels: Record<UpgradeId, number>): number {
  return TUNING.player.baseCapacity + levels.backpack * TUNING.player.capacityPerBackpackLevel;
}

export function speedFor(levels: Record<UpgradeId, number>): number {
  return TUNING.player.baseSpeed * (1 + levels.boots * TUNING.player.speedPerBootsLevel);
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
