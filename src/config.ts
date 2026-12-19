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
  /** Overall farm extent at this level (yard + fields unlocked so far).
   *  The yard fence itself is fixed; fields attach outside it and open
   *  at their unlock level — see FIELDS in Game.ts. */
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
    bounds: { minX: -24, maxX: 14, minZ: -18, maxZ: 18 }, // yard + wheat field (west)
  },
  {
    level: 2,
    xpRequired: 60,
    title: 'Chicken Keeper',
    unlockProduct: 'egg',
    unlockLabel: '🥚 Chicken coop field (east gate)',
    bounds: { minX: -24, maxX: 23, minZ: -18, maxZ: 18 }, // + coop field (east)
  },
  {
    level: 3,
    xpRequired: 170,
    title: 'Orchard Grower',
    unlockProduct: 'apple',
    unlockLabel: '🍎 Apple orchard field (west gate)',
    bounds: { minX: -24, maxX: 23, minZ: -18, maxZ: 18 }, // + orchard field (west)
  },
  {
    level: 4,
    xpRequired: 340,
    title: 'Dairy Farmer',
    unlockProduct: 'milk',
    unlockLabel: '🥛 Cow pasture field (south gate)',
    bounds: { minX: -24, maxX: 23, minZ: -18, maxZ: 29 }, // + pasture field (south)
  },
  {
    level: 5,
    xpRequired: 580,
    title: 'Harvest Master',
    unlockProduct: 'pumpkin',
    unlockLabel: '🎃 Pumpkin patch field (south gate)',
    bounds: { minX: -24, maxX: 23, minZ: -18, maxZ: 29 }, // + pumpkin field (south)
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
    baseSpeed: 5.7, // world units / sec (roomier farm, longer lanes)
    speedPerBootsLevel: 0.12,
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
    center: { x: 20.5, z: 4 }, // attaches to yard east fence (x=14)
    width: 13,
    depth: 16,
    gate: { x: 14, z: 1.5 }, // gate in the shared yard fence
    trees: 5, rocks: 2, ironRocks: 0, branches: 3,
    creatures: [{ type: 'boar', count: 1 }],
    toughness: 1,
    rewardMoney: 120, rewardXp: 40,
  },
  {
    id: 'north-pines',
    name: 'North Pines',
    price: 600,
    center: { x: 9, z: -23.5 }, // attaches to yard north fence (z=-18)
    width: 16,
    depth: 11,
    gate: { x: 9, z: -18 },
    trees: 8, rocks: 4, ironRocks: 2, branches: 4,
    creatures: [{ type: 'boar', count: 2 }, { type: 'wolf', count: 1 }],
    toughness: 1.5,
    rewardMoney: 350, rewardXp: 90,
  },
  {
    id: 'wolf-hollow',
    name: 'Wolf Hollow',
    price: 1500,
    center: { x: -10, z: -24 }, // attaches to yard north fence (z=-18)
    width: 17,
    depth: 12,
    gate: { x: -10, z: -18 },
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
  target: 'player' | 'wheat' | 'truck' | 'cashPad' | 'stall' | 'coop' | 'forestGate' | 'forge';
}

export const TUTORIAL_STEPS: TutorialStep[] = [
  { id: 'move', text: '👆 Drag the joystick to move around', target: 'player' },
  { id: 'harvest', text: '🌾 Head through the west gate and run through the wheat field', target: 'wheat' },
  { id: 'fill', text: '🎒 Fill your stack — carry at least 5 goods', target: 'wheat' },
  { id: 'sell', text: '🧺 Stand in the white ring to unload at the containers — each bin holds 100 units, no customer needed', target: 'truck' },
  { id: 'cash', text: '💰 Walk over the cash pile to collect your money', target: 'cashPad' },
  { id: 'upgrade', text: '⬆️ Open Upgrades and buy your first upgrade', target: 'stall' },
  { id: 'level2', text: '⭐ Keep selling to reach Lv 2 and unlock eggs', target: 'coop' },
  { id: 'forest', text: '🌲 Open the East Woods gate and chop some wood', target: 'forestGate' },
  { id: 'craft', text: '⚒️ Craft a better weapon at the forge', target: 'forge' },
];
