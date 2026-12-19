import { UPGRADES, upgradeCost, type ProductId, type UpgradeId } from './config';

/**
 * Pure soft-lock check for a full backpack. Engine-agnostic and
 * unit-testable: the game feeds it a snapshot, this decides whether the
 * player has any way to make progress.
 */
export interface DeadlockState {
  carrying: Record<ProductId, number>;
  capacity: number;
  /** Products wanted by customers currently in the queue (entering/waiting). */
  queuedProducts: ProductId[];
  cashOnPad: number;
  pendingCash: number;
  /** Units currently held in the sell drop area / cash pad. */
  dropAreaUnits?: number;
  /** Drop area capacity (DROP_AREA_CAPACITY); full only at this many units. */
  dropAreaCapacity?: number;
  /** Goods already unloaded into market containers, per product. */
  counterStock?: Partial<Record<ProductId, number>>;
  /** Free units in carried products' containers. > 0 means unloading works. */
  counterRoom?: number;
  money: number;
  levels: Record<UpgradeId, number>;
  customersWalkingIn: boolean;
  cashAnimating: boolean;
  sellInProgress: boolean;
}

/**
 * Upgrades that can actually unblock a full backpack: more capacity.
 * Buying an extension field never unblocks a full backpack (its goods
 * still need container room), an unpaid field is never required to
 * progress — wheat + containers always suffice — and speed/price/
 * harvest upgrades don't help when you can't carry or sell anything.
 */
const HELPFUL_UPGRADES: UpgradeId[] = ['backpack'];

export function canAffordHelpfulUpgrade(
  money: number,
  levels: Record<UpgradeId, number>,
): boolean {
  return UPGRADES.some(
    (def) =>
      HELPFUL_UPGRADES.includes(def.id) &&
      levels[def.id] < def.maxLevel &&
      money >= upgradeCost(def, levels[def.id]),
  );
}

export function isBackpackDeadlocked(state: DeadlockState): boolean {
  const totalCarried = Object.values(state.carrying).reduce((sum, n) => sum + n, 0);
  if (state.capacity <= 0 || totalCarried < state.capacity) return false;

  // Unloading into designated containers is unconditional while a carried
  // product's container has room — demand or not, the backpack can empty.
  if ((state.counterRoom ?? 0) > 0) return false;

  const hasSellableItem = state.queuedProducts.some((product) => state.carrying[product] > 0);
  if (hasSellableItem) return false;

  // Customers buying container stock frees room in that container and
  // turns it into collectable cash.
  const counterWillSell = state.queuedProducts.some(
    (product) => (state.counterStock?.[product] ?? 0) > 0,
  );
  if (counterWillSell) return false;

  if (state.cashOnPad > 0 || state.pendingCash > 0) return false;
  // A full drop area resolves by collecting the cash pile — not a deadlock.
  if (
    state.dropAreaCapacity !== undefined &&
    (state.dropAreaUnits ?? 0) >= state.dropAreaCapacity
  ) {
    return false;
  }
  if (canAffordHelpfulUpgrade(state.money, state.levels)) return false;

  // Transient states that may resolve on their own — never game-over yet.
  if (state.customersWalkingIn || state.cashAnimating || state.sellInProgress) return false;

  return true;
}
