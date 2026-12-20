import * as THREE from 'three';
import {
  ANGRY_GAUGE,
  COMBAT,
  CREATURES,
  DROP_AREA_CAPACITY,
  PLACEABLES,
  RESOURCES,
  FOREST_LOTS,
  HELPER_UPGRADES,
  HELPERS,
  PRODUCTS,
  TUNING,
  angryFillPerSecFor,
  angryLeaveChunkFor,
  angryServeReliefFor,
  containerCapacityBonusFor,
  emptyPlaceableCounts,
  helperCarryFor,
  helperCost,
  helperSpeedFor,
  demandMultiplierFor,
  levelDefFor,
  levelForXp,
  xpRequiredForLevel,
  patienceMultiplierFor,
  placeableCost,
  priceMultiplierFor,
  producerCapacityBonusFor,
  regrowthMultiplierFor,
  UPGRADES,
  TUTORIAL_STEPS,
  WEAPONS,
  capacityFor,
  harvestRadiusFor,
  priceFor,
  regrowSecFor,
  speedFor,
  upgradeCost,
  type CreatureType,
  type ForestLotDef,
  type HelperUpgradeId,
  type PlaceableCounts,
  type PlaceableId,
  type ProductId,
  type ResourceId,
  type UpgradeId,
  type WeaponId,
} from '../config';
import {
  PADS_PER_LOT,
  clearSave,
  defaultSave,
  loadSave,
  storeSave,
  type JoystickSide,
  type QualitySetting,
  type SaveState,
} from '../save';
import { BlipAudio } from '../audio';
import { isBackpackDeadlocked } from '../deadlock';
import { GameUi } from '../ui';
import {
  CUSTOMER_PALETTES,
  animatePerson,
  createBarn,
  createBeehive,
  createBerryBush,
  createBranchPile,
  createCashBundle,
  createChicken,
  createCreature,
  createCow,
  createCoop,
  createCornStalk,
  createCrate,
  createFence,
  createFlowerClump,
  createForge,
  createGate,
  createItem,
  createPerson,
  createPlaceable,
  createMarketTable,
  createPine,
  createResourceItem,
  createRock,
  createStall,
  createTree,
  createWeapon,
  faceDirection,
  ITEM_STACK_HEIGHTS,
  mat,
  type Person,
} from './models';
import { Bubble, createFloatText, disposeSprite } from './sprites';

/* ------------------------------ Layout (world units, XZ plane) ------------------------------ */

/**
 * Layout (like a fence-permit plot plan): a BIG central yard (40x52,
 * roughly double the old area) inside a continuous perimeter fence,
 * with wide lanes and buildings spread out. Extension FIELDS and
 * forest lots attach DIRECTLY outside that fence line — the yard
 * fence is their shared inner edge, gates in it are the only
 * crossings — spaced along the perimeter with gaps between plots so
 * nothing feels crowded. An outer property-boundary fence encloses
 * the fields and lots. Extension fields are pay-to-access: buy them
 * at the gold pad inside the yard by their gate (wheat is open from
 * the start); every field's obstacles stay inside that field's rect
 * with an edge margin.
 *
 * Each product sells at a market TABLE beside its own field gate
 * (wheat table by the wheat field, egg table by the coop, ...):
 * customers line up in front of that table, the player unloads by
 * standing at the matching table, and cash piles on a pad beside it.
 */
const YARD: Rect = { minX: -20, maxX: 20, minZ: -26, maxZ: 26 };

interface FieldDef {
  /** Field rectangle attached outside the yard fence; its inner edge
   *  is the yard edge itself, so the yard fence is the shared wall. */
  rect: Rect;
  /** Gate centre in the shared yard fence. */
  entrance: { x: number; z: number };
  /** Buy-pad centre inside the yard by the gate (null for wheat). */
  pad: { x: number; z: number } | null;
}

const FIELDS: Record<ProductId, FieldDef> = {
  // West-north, open from the start.
  wheat: {
    rect: { minX: -34, maxX: -20, minZ: -24, maxZ: -12 },
    entrance: { x: -20, z: -18 },
    pad: null,
  },
  // East-north, $150 at the east gate pad.
  egg: {
    rect: { minX: 20, maxX: 33, minZ: -24, maxZ: -14 },
    entrance: { x: 20, z: -19 },
    pad: { x: 18.4, z: -19 },
  },
  // West, $400 at the west gate pad.
  apple: {
    rect: { minX: -34, maxX: -20, minZ: -8, maxZ: 4 },
    entrance: { x: -20, z: -2 },
    pad: { x: -18.4, z: -2 },
  },
  // South-west, $900 at the south gate pad.
  milk: {
    rect: { minX: -18, maxX: -9, minZ: 26, maxZ: 40 },
    entrance: { x: -13.5, z: 26 },
    pad: { x: -13.5, z: 24.4 },
  },
  // South, $1,800 at the south gate pad.
  pumpkin: {
    rect: { minX: -5, maxX: 4, minZ: 26, maxZ: 40 },
    entrance: { x: -0.5, z: 26 },
    pad: { x: -0.5, z: 24.4 },
  },
  // West-south, $2,500 at the west gate pad.
  corn: {
    rect: { minX: -34, maxX: -20, minZ: 8, maxZ: 20 },
    entrance: { x: -20, z: 14 },
    pad: { x: -18.4, z: 14 },
  },
  // East-south, $3,500 at the east gate pad.
  berry: {
    rect: { minX: 20, maxX: 33, minZ: 10, maxZ: 21 },
    entrance: { x: 20, z: 15.5 },
    pad: { x: 18.4, z: 15.5 },
  },
  // North, $5,000 at the north gate pad (between the two forest lots).
  honey: {
    rect: { minX: -2, maxX: 8, minZ: -40, maxZ: -26 },
    entrance: { x: 2, z: -26 },
    pad: { x: 2, z: -24.4 },
  },
  // South-east, $7,000 at the south gate pad.
  flower: {
    rect: { minX: 9, maxX: 19, minZ: 26, maxZ: 40 },
    entrance: { x: 14, z: 26 },
    pad: { x: 14, z: 24.4 },
  },
};

/** South yard gate customers arrive through. It stays shut for the
 *  farmer — customers spawn just inside it — so it is not a player
 *  exit from the yard. */
const CUSTOMER_GATE = { x: 6.5, z: 26 };

interface TableSpot {
  x: number;
  z: number;
  /** Queue direction: unit vector from the table into the yard, where
   *  this product's customers line up in front of the table. */
  qx: number;
  qz: number;
}

const LAYOUT = {
  playerStart: new THREE.Vector3(0, 0, 2),
  // Wheat tiles live inside the wheat field rect with a 1-unit edge
  // margin, leaving a clear lane by the gate/table side.
  field: { minX: -33, maxX: -23, minZ: -23, maxZ: -13, step: 0.9 },
  barn: { x: 12.5, z: -21 },
  forge: { x: -8.5, z: -23.5 },
  // Coop + chickens + egg crate inside the egg field, clear of its entrance lane.
  coop: { x: 28, z: -19.5 },
  eggCrate: { x: 23.5, z: -16.2 },
  // Market tables: one per product, in the yard right beside that
  // product's field gate (offset along the fence so the gate lane and
  // buy pad stay clear), queue lane pointing into the yard. Spread
  // around the perimeter — no central market rows.
  tables: {
    wheat: { x: -18.4, z: -22.8, qx: 1, qz: 0 },
    egg: { x: 18.4, z: -14.2, qx: -1, qz: 0 },
    apple: { x: -18.4, z: 2.8, qx: 1, qz: 0 },
    milk: { x: -8.6, z: 24.4, qx: 0, qz: -1 },
    pumpkin: { x: 4.2, z: 24.4, qx: 0, qz: -1 },
    corn: { x: -18.4, z: 9.2, qx: 1, qz: 0 },
    berry: { x: 18.4, z: 10.8, qx: -1, qz: 0 },
    honey: { x: -2.8, z: -24.4, qx: 0, qz: 1 },
    flower: { x: 9.4, z: 24.4, qx: 0, qz: -1 },
  } as Record<ProductId, TableSpot>,
  stall: { x: 16, z: 20.5 },
  // Producer crates sit inside their fields near (not in) the entrance lane.
  appleCrate: { x: -23.5, z: 0.8 },
  milkCrate: { x: -11, z: 29.5 },
  pumpkinCrate: { x: 1.8, z: 29.5 },
  cornCrate: { x: -23.5, z: 11.2 },
  berryCrate: { x: 23.5, z: 12.8 },
  honeyCrate: { x: 5.2, z: -29.5 },
  flowerCrate: { x: 16.5, z: 29.5 },
  // Pulled back a touch for the bigger farm; still readable on a phone.
  cameraOffset: new THREE.Vector3(4.2, 27.0, 19.5),
};

interface Rect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

// Collision footprints are deliberately well inset from the visuals so the
// farmer slides past buildings instead of snagging on corners. Only
// meaningful blockers collide: barn, forge, coop, market tables, stall,
// orchard trunks, cows. Crates, signs, fences, decorative trees/pines,
// chickens and pumpkin props have no colliders at all.
const COLLIDERS: Rect[] = [
  { minX: 9.4, maxX: 14.5, minZ: -22.6, maxZ: -19.5 }, // barn + silo (inset)
  { minX: -9.3, maxX: -7.8, minZ: -24.2, maxZ: -22.9 }, // forge body (anvil walkable)
  { minX: 27.1, maxX: 28.9, minZ: -20.2, maxZ: -18.9 }, // coop (ramp walkable)
  // Market tables, generated from their spots (long axis across the queue).
  ...Object.values(LAYOUT.tables).map((spot) => {
    const hx = spot.qx !== 0 ? 0.55 : 1.15;
    const hz = spot.qz !== 0 ? 0.55 : 1.15;
    return { minX: spot.x - hx, maxX: spot.x + hx, minZ: spot.z - hz, maxZ: spot.z + hz };
  }),
  { minX: 15.1, maxX: 16.9, minZ: 20.0, maxZ: 21.0 }, // stall counter (sign walkable)
  // Orchard trunks (inside apple field, clear of entrance lane z=-2).
  { minX: -30.65, maxX: -29.95, minZ: -6.15, maxZ: -5.45 },
  { minX: -27.15, maxX: -26.45, minZ: -4.75, maxZ: -4.05 },
  { minX: -30.35, maxX: -29.65, minZ: 1.45, maxZ: 2.15 },
  { minX: -26.85, maxX: -26.15, minZ: 0.45, maxZ: 1.15 },
  // Cows (inside pasture field, clear of entrance lane x=-13.5).
  { minX: -16.6, maxX: -15.4, minZ: 31.4, maxZ: 32.6 },
  { minX: -11.6, maxX: -10.4, minZ: 34.4, maxZ: 35.6 },
  { minX: -16.1, maxX: -14.9, minZ: 36.4, maxZ: 37.6 },
];

interface WheatTile {
  x: number;
  z: number;
  /** 1 = fully grown / harvestable, 0 = just harvested. */
  growth: number;
  instanceStart: number;
}

type CustomerState = 'entering' | 'waiting' | 'leaving';

interface Customer {
  person: Person;
  product: ProductId;
  remaining: number;
  patienceMs: number;
  maxPatienceMs: number;
  /** Time spent in the waiting state — feeds the angry gauge past grace. */
  waitedMs: number;
  state: CustomerState;
  bubble: Bubble;
  exit: THREE.Vector3;
}

type HelperStateName =
  | 'idle' | 'toSource' | 'loading' | 'toStation' | 'unloading' | 'toCash' | 'collecting' | 'toHome';

/** Automation NPC: hauls field/producer goods to the matching station
 *  container and collects station cash into the player's balance. */
interface Helper {
  person: Person;
  bubble: Bubble;
  bubbleText: string;
  stackGroup: THREE.Group;
  state: HelperStateName;
  product: ProductId | null;
  /** Which table's cash pad this helper is collecting from. */
  cashProduct: ProductId | null;
  carrying: number;
  /** Where the helper physically is: the yard or a product's field.
   *  Routes between areas pass through that field's gate. */
  area: ProductId | 'yard';
  waypoints: { x: number; z: number }[];
  timerMs: number;
  home: { x: number; z: number };
}

type EffectPoolKey = ProductId | `resource:${ResourceId}` | 'bill' | 'bundle' | 'none';

interface DropEffect {
  kind: 'item' | 'sell' | 'deposit' | 'cashDeploy' | 'cashCollect';
  object: THREE.Object3D;
  shadow: THREE.Mesh | null;
  from: THREE.Vector3;
  to: THREE.Vector3;
  perpX: number;
  perpZ: number;
  t: number;
  duration: number;
  spin: number;
  arcHeight: number;
  spiral: number;
  baseScale: number;
  endScale: number;
  poolKey: EffectPoolKey;
  onArrive?: () => void;
}

interface FloatText {
  sprite: THREE.Sprite;
  t: number;
}

interface Producer {
  product: ProductId;
  crate: THREE.Group;
  x: number;
  z: number;
  stock: number;
  timerMs: number;
  produceMs: number;
  stockCap: number;
  bubble: Bubble;
  lockGroup: THREE.Group;
}

interface MarketContainer {
  product: ProductId;
  x: number;
  z: number;
  group: THREE.Group;
  bubble: Bubble;
  lockGroup: THREE.Group;
  /** Queue-lane ground strip in front of the table (paid tables). */
  laneMesh: THREE.Mesh;
  /** Unload ring around the table (paid tables). */
  ringMesh: THREE.Mesh;
  /** Cash pad beside the table (paid tables). */
  cashPadGroup: THREE.Group;
  displayItems: THREE.Group[];
}

type ObstacleKind = 'tree' | 'rock' | 'branch';

interface ForestObstacle {
  id: string;
  kind: ObstacleKind;
  iron: boolean;
  group: THREE.Group;
  x: number;
  z: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  shakeT: number;
  fallT: number;
  bubble: Bubble;
}

interface ForestCreature {
  id: string;
  type: CreatureType;
  group: THREE.Group;
  hp: number;
  maxHp: number;
  alive: boolean;
  wanderTarget: { x: number; z: number };
  wanderTimerMs: number;
  attackCooldownMs: number;
  phase: number;
  bubble: Bubble;
}

interface ForestLot {
  def: ForestLotDef;
  group: THREE.Group;
  fenceGroup: THREE.Group;
  gateDoor: THREE.Object3D | null;
  sign: Bubble;
  ground: THREE.Mesh;
  obstacles: ForestObstacle[];
  creatures: ForestCreature[];
  total: number;
}

interface BurstDot {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  t: number;
}

const STALKS_PER_TILE = 4;

export class Game {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private clock = new THREE.Clock();
  private sun!: THREE.DirectionalLight;
  private cameraTarget = new THREE.Vector3();

  private save: SaveState;
  private ui: GameUi;
  private audio = new BlipAudio();
  private paused = false;
  private gameOver = false;
  private deadlockTimerMs = 0;
  /** One warning toast per climb past the threshold (hysteresis re-arm). */
  private angryWarningArmed = true;
  private angryPersistTimerMs = 0;

  private player: Person;
  private playerVelocity = new THREE.Vector3();
  private stackGroup = new THREE.Group();
  private stackPop = 0;
  private carrying: Record<ProductId, number> = Object.fromEntries(
    (Object.keys(PRODUCTS) as ProductId[]).map((id) => [id, 0]),
  ) as Record<ProductId, number>;
  private carryingOrder: ProductId[] = [];

  private tiles: WheatTile[] = [];
  private stalkMesh!: THREE.InstancedMesh;
  private headMesh!: THREE.InstancedMesh;
  private stalkOffsets: { dx: number; dz: number; tilt: number; scale: number }[] = [];
  private harvestPopupCount = 0;
  private harvestPopupTimer = 0;
  /** Aggregated +N popups per product/resource so parallel drops stay readable. */
  private popupQueue = new Map<
    string,
    { count: number; icon: string; color: string; pos: THREE.Vector3 }
  >();
  private popupTimer = 0;

  private producers: Producer[] = [];
  private fenceGroup = new THREE.Group();
  private eggStock = 0;
  private eggTimerMs = 0;
  private eggBubble!: Bubble;
  private eggCrate!: THREE.Group;
  private coopLock!: THREE.Group;
  private coopSign!: Bubble;

  private customers: Customer[] = [];
  private helpers: Helper[] = [];
  private helperAssignTimerMs = 0;
  private spawnTimerMs = 0;
  private spawnFromLeft = true;
  private sellTimerMs = 0;
  private depositTimerMs = 0;
  private pickupTimerMs = 0;
  /** Cash is per-table now: each table has its own pad beside it. */
  private pendingCash: Record<ProductId, number> = Object.fromEntries(
    (Object.keys(PRODUCTS) as ProductId[]).map((id) => [id, 0]),
  ) as Record<ProductId, number>;
  /** Sold units not yet paid out to a cash pile (customer still buying). */
  private pendingCashUnits: Record<ProductId, number> = Object.fromEntries(
    (Object.keys(PRODUCTS) as ProductId[]).map((id) => [id, 0]),
  ) as Record<ProductId, number>;
  private cashPileValue: Record<ProductId, number> = Object.fromEntries(
    (Object.keys(PRODUCTS) as ProductId[]).map((id) => [id, 0]),
  ) as Record<ProductId, number>;
  /** Sold units whose cash is still uncollected (cash-pad accounting). */
  private cashPadUnits: Record<ProductId, number> = Object.fromEntries(
    (Object.keys(PRODUCTS) as ProductId[]).map((id) => [id, 0]),
  ) as Record<ProductId, number>;
  /** Designated per-product market containers (100 units each). */
  private containers = new Map<ProductId, MarketContainer>();

  private totalCashPile(): number {
    return Object.values(this.cashPileValue).reduce((sum, n) => sum + n, 0);
  }

  private totalPendingCash(): number {
    return Object.values(this.pendingCash).reduce((sum, n) => sum + n, 0);
  }
  private counterBlockedTimerMs = 0;

  private lots: ForestLot[] = [];
  private playerHp: number = COMBAT.playerMaxHp;
  private attackCooldownMs = 0;
  private swingT = 0;
  private hurtTimerMs = 0;
  private sinceHurtMs = 99999;
  private knockback = new THREE.Vector3();
  private weaponGroup: THREE.Group | null = null;
  private gateHold: { kind: 'lot' | 'field'; id: string; tMs: number } | null = null;
  /** Gold buy-pad rings inside the yard by each unpaid field's gate. */
  private fieldPads = new Map<ProductId, THREE.Mesh>();
  private fieldBlockedTimerMs = 0;
  private placeableGroup = new THREE.Group();
  private pendingPlacement: PlaceableId | null = null;
  private beehiveTimerMs = 0;
  private forestUiTimerMs = 0;
  private qualityLevel = 0;
  private fpsEma = 60;
  private qualityTimerMs = 0;
  private visibilityPaused = false;
  private beaconRing!: THREE.Mesh;
  private beaconArrow!: THREE.Mesh;
  private movedDistance = 0;
  private lastPlayerPos = new THREE.Vector3();

  private effects: DropEffect[] = [];
  private floatTexts: FloatText[] = [];
  private bursts: BurstDot[] = [];
  private activeCashBundles: Record<ProductId, THREE.Group[]> = Object.fromEntries(
    (Object.keys(PRODUCTS) as ProductId[]).map((id) => [id, []]),
  ) as unknown as Record<ProductId, THREE.Group[]>;
  // Reused effect objects/geometries — harvesting and cash streams should
  // not allocate new meshes every frame or every pickup.
  private itemPools: Record<ProductId, THREE.Group[]> = Object.fromEntries(
    (Object.keys(PRODUCTS) as ProductId[]).map((id) => [id, []]),
  ) as unknown as Record<ProductId, THREE.Group[]>;
  private resourcePools: Record<ResourceId, THREE.Group[]> = { wood: [], stone: [], iron: [] };
  private billPool: THREE.Mesh[] = [];
  private bundlePool: THREE.Group[] = [];
  private shadowPool: THREE.Mesh[] = [];
  private burstPool: BurstDot[] = [];
  private billGeometry = new THREE.BoxGeometry(0.55, 0.05, 0.3);
  private shadowGeometry = new THREE.CircleGeometry(0.42, 20);
  private shadowMaterial = new THREE.MeshBasicMaterial({
    color: 0x1d3312,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  });
  private burstGeometry = new THREE.SphereGeometry(0.09, 8, 6);
  private hintTimerMs = 0;

  // Floating joystick.
  private joyPointerId: number | null = null;
  private joyOrigin = { x: 0, y: 0 };
  private joyVector = { x: 0, y: 0 };
  private joyBase: HTMLDivElement;
  private joyKnob: HTMLDivElement;
  private keys = new Set<string>();

  constructor(container: HTMLElement, uiRoot: HTMLElement) {
    this.save = loadSave();
    this.audio.muted = this.save.muted;
    this.audio.setMusicEnabled(this.save.musicOn);
    // Diagnostics hook (music state is otherwise inaudible headless).
    (window as unknown as { __farmpodMusic?: () => unknown }).__farmpodMusic = () =>
      this.audio.musicDebug();

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 160);
    this.scene.background = new THREE.Color(0x9fd9f6);
    this.scene.fog = new THREE.Fog(0x9fd9f6, 65, 145);

    this.buildLights();
    this.buildWorld();
    this.buildWheatField();
    this.buildForest();
    this.scene.add(this.placeableGroup);
    this.refreshPlaceables();

    this.player = createPerson({
      skin: 0xf2c79b,
      shirt: 0xf06423,
      pants: 0x1e6fd9,
      hair: 0x4a2f1d,
      hat: true,
    });
    this.player.group.position.copy(LAYOUT.playerStart);
    this.player.facing = 0.35; // face the camera for a friendly first impression
    this.player.group.rotation.y = this.player.facing;
    this.stackGroup.position.set(0, 1.62, -0.48);
    this.player.group.add(this.stackGroup);
    this.equipWeaponVisual();
    this.scene.add(this.player.group);
    this.cameraTarget.copy(LAYOUT.playerStart);

    this.joyBase = document.createElement('div');
    this.joyBase.className = 'joy-base';
    this.joyKnob = document.createElement('div');
    this.joyKnob.className = 'joy-knob';
    container.append(this.joyBase, this.joyKnob);
    this.positionIdleJoystick();
    this.buildInput();

    this.ui = new GameUi(uiRoot, {
      onBuy: (id) => this.buyUpgrade(id),
      onBuyHelper: (id) => this.buyHelperUpgrade(id),
      onBuyPlaceable: (id) => this.buyPlaceable(id),
      onCraft: (id) => this.craftWeapon(id),
      onRestart: () => this.restartRun(),
      onToggleMute: () => this.toggleMute(),
      onMusicChange: (on) => this.setMusicOn(on),
      onJoystickSideChange: (side) => this.setJoystickSide(side),
      onQualityChange: (quality) => this.setQuality(quality),
      onSkipTutorial: () => {
        this.save.tutorialDone = true;
        this.persist();
        this.refreshUi();
      },
      onPanelToggle: (open) => {
        this.paused = open;
        if (open) this.cancelJoystick();
      },
    });

    this.buildBeacon();
    this.applyQuality();
    document.addEventListener('visibilitychange', () => {
      this.visibilityPaused = document.hidden;
      if (document.hidden) {
        this.cancelJoystick();
        this.audio.pauseMusic();
      } else {
        this.audio.resumeMusic();
      }
    });
    (window as unknown as { __farmpodToast?: unknown }).__farmpodToast = {
      show: (title: string, sub: string) => this.ui.showBanner(title, sub),
      state: () => this.ui.toastDebug(),
    };
    this.angryWarningArmed = this.save.angryGauge < ANGRY_GAUGE.warningThreshold;
    this.ui.setAngryGauge(this.save.angryGauge);
    // Diagnostics hook (gauge tuning is otherwise slow to observe live).
    (window as unknown as { __farmpodAngry?: unknown }).__farmpodAngry = {
      state: () => ({
        gauge: this.save.angryGauge,
        level: this.save.level,
        fillPerSecPerCustomer: angryFillPerSecFor(this.save.level),
        leaveChunk: angryLeaveChunkFor(this.save.level),
        waitingPastGrace: this.customers.filter(
          (c) => c.state === 'waiting' && c.waitedMs > ANGRY_GAUGE.graceMs,
        ).length,
        gameOver: this.gameOver,
        customers: this.customers.map((c) => ({
          product: c.product,
          state: c.state,
          waitedMs: Math.round(c.waitedMs),
          x: Math.round(c.person.group.position.x * 10) / 10,
          z: Math.round(c.person.group.position.z * 10) / 10,
        })),
      }),
      set: (value: number) => this.setAngryGauge(value),
      reliefFor: (product: ProductId) => angryServeReliefFor(this.save.level, product),
      // Step gameplay logic without rendering (headless software WebGL
      // runs far slower than real time, so waits are impractical there).
      step: (seconds: number) => this.debugStep(seconds),
    };
    this.syncHelpers();
    // Diagnostics hook for station queues + helper automation.
    (window as unknown as { __farmpodStations?: unknown }).__farmpodStations = {
      state: () => ({
        money: this.save.money,
        cashPile: this.totalCashPile(),
        cashPiles: { ...this.cashPileValue },
        counterStock: { ...this.save.counterStock },
        eggStock: this.eggStock,
        producerStock: Object.fromEntries(this.producers.map((p) => [p.product, p.stock])),
        customers: this.customers.map((c) => ({
          product: c.product,
          state: c.state,
          remaining: c.remaining,
          x: Math.round(c.person.group.position.x * 10) / 10,
          z: Math.round(c.person.group.position.z * 10) / 10,
        })),
        helpers: this.helpers.map((h) => ({
          state: h.state,
          product: h.product,
          carrying: h.carrying,
          area: h.area,
          x: Math.round(h.person.group.position.x * 10) / 10,
          z: Math.round(h.person.group.position.z * 10) / 10,
        })),
        tables: Object.fromEntries(
          (Object.keys(PRODUCTS) as ProductId[]).map((id) => [
            id,
            {
              x: LAYOUT.tables[id].x,
              z: LAYOUT.tables[id].z,
              gate: FIELDS[id].entrance,
              unlocked: this.fieldUnlocked(id),
              queueFront: this.stationQueueSlot(id, 0),
              cashPad: this.cashPadPoint(id),
            },
          ]),
        ),
        yard: { ...YARD },
        player: {
          x: Math.round(this.player.group.position.x * 10) / 10,
          z: Math.round(this.player.group.position.z * 10) / 10,
        },
        helperUpgrades: { ...this.save.helpers },
        helperSpeed: helperSpeedFor(this.save.helpers.speedLevel),
        helperCarry: helperCarryFor(this.save.helpers.carryLevel),
      }),
      step: (seconds: number) => this.debugStep(seconds),
      // Headless drives: place the farmer / hand them goods (containment
      // still applies on the next frame, so escapes snap back inside).
      teleport: (x: number, z: number) => {
        this.player.group.position.set(x, 0, z);
        this.playerVelocity.set(0, 0, 0);
      },
      give: (product: ProductId, qty: number) => this.addToStack(product, qty),
      carrying: () => ({ ...this.carrying }),
    };
    // Music (and the AudioContext) may only start after a user gesture.
    document.addEventListener('pointerdown', () => this.audio.unlock());
    this.refreshFieldStates(true);
    this.spawnCustomer();
    this.spawnTimerMs = 1600;
    this.refreshUi();
    this.updateHint();
    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.renderer.setAnimationLoop(() => this.frame());
  }

  /* ----------------------------- Scene setup ----------------------------- */

  private buildLights(): void {
    const hemi = new THREE.HemisphereLight(0xcfeaff, 0x6db844, 0.95);
    this.scene.add(hemi);
    this.sun = new THREE.DirectionalLight(0xfff2d9, 2.3);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.left = -25;
    this.sun.shadow.camera.right = 25;
    this.sun.shadow.camera.top = 25;
    this.sun.shadow.camera.bottom = -25;
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 60;
    this.sun.shadow.bias = -0.0004;
    this.scene.add(this.sun, this.sun.target);
  }

  private groundPlane(
    w: number,
    d: number,
    color: number,
    x: number,
    z: number,
    y = 0,
    angle = 0,
  ): THREE.Mesh {
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat(color));
    plane.rotation.set(-Math.PI / 2, 0, angle);
    plane.position.set(x, y, z);
    plane.receiveShadow = true;
    this.scene.add(plane);
    return plane;
  }

  private buildWorld(): void {
    // Grass + dirt paths. The yard interior stays wide open; paths lead
    // to each field entrance and forest-lane gate at organic angles.
    this.groundPlane(125, 130, 0x79c94f, 0, 0);
    // Wide dirt lanes across the big yard to every gate/table.
    this.groundPlane(4.2, 53, 0xe3c184, 0.8, 0, 0.015, 0.02); // main N-S lane
    this.groundPlane(41, 4.0, 0xe3c184, 0, 1.5, 0.014, -0.02); // E-W lane
    this.groundPlane(17, 3.6, 0xe3c184, -12, -18, 0.013, 0.03); // to wheat gate/table
    this.groundPlane(17, 3.6, 0xe3c184, -12, -2, 0.013, -0.03); // to orchard gate/table
    this.groundPlane(17, 3.6, 0xe3c184, -12, 14, 0.013, 0.025); // to cornfield gate/table
    this.groundPlane(17, 3.6, 0xe3c184, 12, -19, 0.013, -0.03); // to coop gate/table
    this.groundPlane(18, 3.6, 0xdfbd7c, 11.5, -1, 0.012, 0.02); // to East Woods gate
    this.groundPlane(17, 3.6, 0xe3c184, 12, 15.5, 0.013, -0.025); // to berry gate/table
    this.groundPlane(3.6, 17, 0xe3c184, 2, -17.5, 0.013, 0.015); // to honey gate/table
    this.groundPlane(3.6, 18, 0xe3c184, -13.5, 17.5, 0.013, 0.03); // to pasture gate/table
    this.groundPlane(3.6, 18, 0xe3c184, -0.5, 17.5, 0.013, -0.03); // to pumpkin gate/table
    this.groundPlane(3.6, 18, 0xe3c184, 14, 17.5, 0.013, 0.02); // to flower gate/table
    this.groundPlane(4.4, 12, 0xdfbd7c, 6.5, 21, 0.012, 0.015); // customer entrance
    // Field ground inside each field rect (exact size — contained).
    const fieldGround: [ProductId, number][] = [
      ['wheat', 0xa06a35],
      ['egg', 0x8fbf4d],
      ['apple', 0x8fbf4d],
      ['milk', 0x74b944],
      ['pumpkin', 0x8a5a33],
      ['corn', 0x9a7b2d],
      ['berry', 0x6d9c46],
      ['honey', 0xa8c256],
      ['flower', 0x7fae4c],
    ];
    for (const [product, color] of fieldGround) {
      const r = FIELDS[product].rect;
      this.groundPlane(
        r.maxX - r.minX,
        r.maxZ - r.minZ,
        color,
        (r.minX + r.maxX) / 2,
        (r.minZ + r.maxZ) / 2,
        0.02,
      );
    }
    // Grass patches scattered over yard + surroundings (flat, no collision).
    let seed = 1234;
    const rand = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    for (let i = 0; i < 44; i++) {
      const patch = new THREE.Mesh(
        new THREE.CircleGeometry(0.5 + rand() * 0.9, 14),
        new THREE.MeshStandardMaterial({
          color: i % 2 ? 0x6db844 : 0x8fd35f,
          transparent: true,
          opacity: 0.32,
          roughness: 1,
        }),
      );
      patch.rotation.x = -Math.PI / 2;
      patch.position.set(-38 + rand() * 76, 0.008, -44 + rand() * 88);
      patch.receiveShadow = true;
      this.scene.add(patch);
    }

    // Buildings & props.
    const barn = createBarn();
    barn.position.set(LAYOUT.barn.x, 0, LAYOUT.barn.z);
    barn.rotation.y = -0.22;
    this.scene.add(barn);

    const coop = createCoop();
    coop.position.set(LAYOUT.coop.x, 0, LAYOUT.coop.z);
    coop.rotation.y = -0.35;
    this.scene.add(coop);
    for (const [x, z, rot] of [[30.5, -16.2, 0.7], [24.5, -22.2, -2.2], [30.2, -22.4, 2.4]] as const) {
      const chicken = createChicken();
      chicken.position.set(x, 0, z);
      chicken.rotation.y = rot;
      this.scene.add(chicken);
    }
    this.eggCrate = createCrate('egg');
    this.eggCrate.position.set(LAYOUT.eggCrate.x, 0, LAYOUT.eggCrate.z);
    this.eggCrate.rotation.y = 0.4;
    this.scene.add(this.eggCrate);

    // Coop lock overlay + sign (hidden once unlocked).
    this.coopLock = new THREE.Group();
    const eggRect = FIELDS.egg.rect;
    const shade = new THREE.Mesh(
      new THREE.BoxGeometry(eggRect.maxX - eggRect.minX, 3.2, eggRect.maxZ - eggRect.minZ),
      new THREE.MeshStandardMaterial({ color: 0x2e4a1e, transparent: true, opacity: 0.38 }),
    );
    shade.position.set((eggRect.minX + eggRect.maxX) / 2, 1.6, (eggRect.minZ + eggRect.maxZ) / 2);
    this.coopLock.add(shade);
    this.coopSign = new Bubble('#fff8e7', '#5d4037', 1.25);
    this.coopSign.setText(`🔒 🥚 $${PRODUCTS.egg.fieldPrice}`);
    this.coopSign.sprite.position.set(FIELDS.egg.entrance.x - 1.2, 4.1, FIELDS.egg.entrance.z);
    this.coopLock.add(this.coopSign.sprite);
    this.coopLock.visible = !this.coopUnlocked();
    this.scene.add(this.coopLock);

    this.eggBubble = new Bubble('#29b6f6', '#ffffff', 0.95);
    this.eggBubble.sprite.position.set(LAYOUT.eggCrate.x, 2.35, LAYOUT.eggCrate.z);
    this.eggBubble.sprite.visible = this.coopUnlocked();
    this.scene.add(this.eggBubble.sprite);
    if (this.coopUnlocked()) this.eggStock = 3;
    this.refreshEggBubble();

    // Market TABLES: one per product, beside that product's field gate.
    // Customers queue in front of the table; the player unloads by
    // standing at the matching table (white ring); cash piles on the
    // green pad beside it. Locked fields show a covered table with a
    // price bubble — no lane/ring/pad until the field is paid.
    for (const def of Object.values(PRODUCTS)) {
      const spot = LAYOUT.tables[def.id];
      const group = createMarketTable(def.id, `${def.icon} ${def.name.split(' ')[0]}`);
      group.position.set(spot.x, 0, spot.z);
      group.rotation.y = Math.atan2(spot.qx, spot.qz); // front faces the queue
      this.scene.add(group);
      const bubble = new Bubble('#fff8e7', '#4e342e', 1.0);
      bubble.sprite.position.set(spot.x, 3.35, spot.z);
      this.scene.add(bubble.sprite);
      const lockGroup = new THREE.Group();
      const shade = new THREE.Mesh(
        new THREE.BoxGeometry(2.9, 1.9, 1.9),
        new THREE.MeshStandardMaterial({ color: 0x2e4a1e, transparent: true, opacity: 0.42 }),
      );
      shade.position.set(spot.x, 0.95, spot.z);
      shade.rotation.y = group.rotation.y;
      lockGroup.add(shade);
      this.scene.add(lockGroup);
      // Queue lane: a soft ground strip in front of the table where
      // this product's customers line up (visible once paid/open).
      const laneMesh = new THREE.Mesh(
        new THREE.BoxGeometry(5.2, 0.03, 1.3),
        new THREE.MeshBasicMaterial({
          color: 0xfff3d6,
          transparent: true,
          opacity: 0.4,
          depthWrite: false,
        }),
      );
      laneMesh.rotation.y = -Math.atan2(spot.qz, spot.qx);
      laneMesh.position.set(spot.x + spot.qx * 3.1, 0.03, spot.z + spot.qz * 3.1);
      laneMesh.visible = this.fieldUnlocked(def.id);
      this.scene.add(laneMesh);
      // Unload ring around the table.
      const ringMesh = new THREE.Mesh(
        new THREE.RingGeometry(2.55, 2.72, 40),
        new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.5,
          side: THREE.DoubleSide,
        }),
      );
      ringMesh.rotation.x = -Math.PI / 2;
      ringMesh.position.set(spot.x, 0.04, spot.z);
      ringMesh.visible = this.fieldUnlocked(def.id);
      this.scene.add(ringMesh);
      // Cash pad beside the table (toward its gate).
      const cashPadGroup = new THREE.Group();
      const cashSpot = this.cashPadPoint(def.id);
      const padMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.95, 0.95, 0.09, 28),
        mat(0x2b8a3e),
      );
      padMesh.position.set(cashSpot.x, 0.045, cashSpot.z);
      padMesh.receiveShadow = true;
      const padRing = new THREE.Mesh(
        new THREE.RingGeometry(0.68, 0.84, 28),
        new THREE.MeshBasicMaterial({ color: 0xffd43b, side: THREE.DoubleSide }),
      );
      padRing.rotation.x = -Math.PI / 2;
      padRing.position.set(cashSpot.x, 0.1, cashSpot.z);
      cashPadGroup.add(padMesh, padRing);
      cashPadGroup.visible = this.fieldUnlocked(def.id);
      this.scene.add(cashPadGroup);
      this.containers.set(def.id, {
        product: def.id,
        x: spot.x,
        z: spot.z,
        group,
        bubble,
        lockGroup,
        laneMesh,
        ringMesh,
        cashPadGroup,
        displayItems: [],
      });
    }
    this.refreshContainerDisplays();

    // Gold buy pads inside the yard by each extension field's gate —
    // same hold-to-buy pattern as forest lots. Hidden once paid.
    for (const def of Object.values(PRODUCTS)) {
      const padSpot = FIELDS[def.id].pad;
      if (!padSpot) continue;
      const pad = new THREE.Mesh(
        new THREE.RingGeometry(0.85, 1.05, 28),
        new THREE.MeshBasicMaterial({ color: 0xffd43b, side: THREE.DoubleSide, transparent: true, opacity: 0.9 }),
      );
      pad.rotation.x = -Math.PI / 2;
      pad.position.set(padSpot.x, 0.05, padSpot.z);
      pad.visible = !this.fieldUnlocked(def.id);
      this.scene.add(pad);
      this.fieldPads.set(def.id, pad);
    }

    const stall = createStall();
    stall.position.set(LAYOUT.stall.x, 0, LAYOUT.stall.z);
    stall.rotation.y = -0.45;
    this.scene.add(stall);

    // Trees, pines, fences.
    // Decorative trees live on the perimeter, out of the walking lanes.
    const treePositions: [number, number, number, number][] = [
      [7.5, -23.8, 1.2, 2.1], [-17.5, 23.5, 1.0, 1.3], [-17.8, -9.5, 1.05, 4.0],
      [17.8, 5.5, 1.1, 0.6], [-6, 10.5, 0.95, 2.9],
    ];
    for (const [x, z, s, rot] of treePositions) {
      const tree = createTree(s);
      tree.position.set(x, 0, z);
      tree.rotation.y = rot;
      this.scene.add(tree);
    }
    for (const [x, z, s, rot] of [[8, -24.8, 1.1, 0.9], [18.2, -8.5, 1.15, 2.8], [11, 8, 1.0, 1.7]] as const) {
      const pine = createPine(s);
      pine.position.set(x, 0, z);
      pine.rotation.y = rot;
      this.scene.add(pine);
    }
    this.buildExpansionPlots();
    this.buildFieldFences();
    this.scene.add(this.fenceGroup);
    this.rebuildFence();
  }

  /** Fence run along one side, leaving gaps (centre + half-width along the run). */
  private fenceRun(
    group: THREE.Group,
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    gaps: { center: number; half: number }[] = [],
  ): void {
    const horizontal = Math.abs(x2 - x1) > Math.abs(z2 - z1);
    const start = horizontal ? x1 : z1;
    const end = horizontal ? x2 : z2;
    const dir = Math.sign(end - start) || 1;
    const cuts = gaps
      .map((g) => [g.center - g.half, g.center + g.half] as [number, number])
      .sort((a, b) => (a[0] - b[0]) * dir);
    let cursor = start;
    const segment = (from: number, to: number) => {
      if (Math.abs(to - from) < 0.25) return;
      group.add(
        horizontal ? createFence(from, z1, to, z1) : createFence(x1, from, x1, to),
      );
    };
    for (const [gapStart, gapEnd] of cuts) {
      const a = dir > 0 ? gapStart : gapEnd;
      const b = dir > 0 ? gapEnd : gapStart;
      segment(cursor, a);
      cursor = b;
    }
    segment(cursor, end);
  }

  /** Pay-to-access: a field is open iff bought at its gate pad
   *  (wheat is always open). Farm level never gates a field. */
  private fieldUnlocked(product: ProductId): boolean {
    return this.save.paidFields[product];
  }

  /** Yard perimeter fence; entrance gaps appear as fields are bought.
   *  Forest-lot gates always have a gap filled by their shut gate door;
   *  the customer gate is shut for the farmer. */
  private rebuildFence(): void {
    for (const child of [...this.fenceGroup.children]) {
      child.traverse((obj) => {
        if (obj instanceof THREE.Mesh) obj.geometry.dispose();
      });
    }
    this.fenceGroup.clear();
    const y = YARD;
    const pad = 0.35;
    const gap = 1.7; // half-width of each entrance gap
    const northGaps: { center: number; half: number }[] = [];
    const southGaps = [{ center: CUSTOMER_GATE.x, half: 1.4 }];
    const westGaps: { center: number; half: number }[] = [];
    const eastGaps: { center: number; half: number }[] = [];
    for (const lot of FOREST_LOTS) {
      if (lot.gate.z === y.minZ) northGaps.push({ center: lot.gate.x, half: gap });
      else if (lot.gate.x === y.maxX) eastGaps.push({ center: lot.gate.z, half: gap });
      else if (lot.gate.x === y.minX) westGaps.push({ center: lot.gate.z, half: gap });
      else if (lot.gate.z === y.maxZ) southGaps.push({ center: lot.gate.x, half: gap });
    }
    for (const product of Object.keys(FIELDS) as ProductId[]) {
      if (!this.fieldUnlocked(product)) continue;
      const e = FIELDS[product].entrance;
      if (e.z === y.minZ) northGaps.push({ center: e.x, half: gap });
      else if (e.z === y.maxZ) southGaps.push({ center: e.x, half: gap });
      else if (e.x === y.minX) westGaps.push({ center: e.z, half: gap });
      else if (e.x === y.maxX) eastGaps.push({ center: e.z, half: gap });
    }
    this.fenceRun(this.fenceGroup, y.minX - pad, y.minZ - pad, y.maxX + pad, y.minZ - pad, northGaps);
    this.fenceRun(this.fenceGroup, y.minX - pad, y.maxZ + pad, y.maxX + pad, y.maxZ + pad, southGaps);
    this.fenceRun(this.fenceGroup, y.minX - pad, y.minZ - pad, y.minX - pad, y.maxZ + pad, westGaps);
    this.fenceRun(this.fenceGroup, y.maxX + pad, y.minZ - pad, y.maxX + pad, y.maxZ + pad, eastGaps);
    // Shut customer gate filling the south gap: customers arrive just
    // inside it, and the farmer cannot slip out this way.
    const customerGate = createGate();
    customerGate.position.set(CUSTOMER_GATE.x, 0, y.maxZ + pad);
    customerGate.scale.x = 1.22; // posts meet the fence gap edges
    this.fenceGroup.add(customerGate);
  }

  /**
   * Extension fields attach directly outside the yard fence: the yard
   * fence is their shared inner edge (gate gap in it when unlocked),
   * and each field fences its other three sides, runs ending at the
   * yard fence line so there are no gaps at the corners. Fences sit
   * one player radius outside the walkable rect. An outer
   * property-boundary fence then encloses fields and lots, like the
   * dashed boundary on a plot plan.
   */
  private buildFieldFences(): void {
    const pad = 0.35;
    for (const product of Object.keys(FIELDS) as ProductId[]) {
      const { rect, entrance } = FIELDS[product];
      const group = new THREE.Group();
      const attachedEast = entrance.x === rect.maxX; // field west of yard
      const attachedWest = entrance.x === rect.minX; // field east of yard
      const attachedNorth = entrance.z === rect.minZ; // field south of yard
      const attachedSouth = entrance.z === rect.maxZ; // field north of yard
      const r: Rect = {
        minX: rect.minX - pad, maxX: rect.maxX + pad,
        minZ: rect.minZ - pad, maxZ: rect.maxZ + pad,
      };
      // Runs clamp to the yard fence line on the attached side; where a
      // field extends past a yard corner, the attached-side run still
      // fences the part beyond the yard span.
      const hx1 = attachedWest ? YARD.maxX + pad : r.minX;
      const hx2 = attachedEast ? YARD.minX - pad : r.maxX;
      const vz1 = attachedNorth ? YARD.maxZ + pad : r.minZ;
      const vz2 = attachedSouth ? YARD.minZ - pad : r.maxZ;
      if (attachedSouth) {
        if (r.minX < YARD.minX - pad) group.add(createFence(r.minX, r.maxZ, YARD.minX - pad, r.maxZ));
        if (r.maxX > YARD.maxX + pad) group.add(createFence(YARD.maxX + pad, r.maxZ, r.maxX, r.maxZ));
      } else {
        group.add(createFence(hx1, r.maxZ, hx2, r.maxZ));
      }
      if (attachedNorth) {
        if (r.minX < YARD.minX - pad) group.add(createFence(r.minX, r.minZ, YARD.minX - pad, r.minZ));
        if (r.maxX > YARD.maxX + pad) group.add(createFence(YARD.maxX + pad, r.minZ, r.maxX, r.minZ));
      } else {
        group.add(createFence(hx1, r.minZ, hx2, r.minZ));
      }
      if (attachedWest) {
        if (r.minZ < YARD.minZ - pad) group.add(createFence(r.minX, r.minZ, r.minX, YARD.minZ - pad));
        if (r.maxZ > YARD.maxZ + pad) group.add(createFence(r.minX, YARD.maxZ + pad, r.minX, r.maxZ));
      } else {
        group.add(createFence(r.minX, vz1, r.minX, vz2));
      }
      if (attachedEast) {
        if (r.minZ < YARD.minZ - pad) group.add(createFence(r.maxX, r.minZ, r.maxX, YARD.minZ - pad));
        if (r.maxZ > YARD.maxZ + pad) group.add(createFence(r.maxX, YARD.maxZ + pad, r.maxX, r.maxZ));
      } else {
        group.add(createFence(r.maxX, vz1, r.maxX, vz2));
      }
      this.scene.add(group);
    }
    // Outer property boundary enclosing yard + fields + lots.
    let minX = YARD.minX, maxX = YARD.maxX, minZ = YARD.minZ, maxZ = YARD.maxZ;
    const include = (r: Rect) => {
      minX = Math.min(minX, r.minX); maxX = Math.max(maxX, r.maxX);
      minZ = Math.min(minZ, r.minZ); maxZ = Math.max(maxZ, r.maxZ);
    };
    for (const product of Object.keys(FIELDS) as ProductId[]) include(FIELDS[product].rect);
    for (const lot of FOREST_LOTS) {
      include({
        minX: lot.center.x - lot.width / 2, maxX: lot.center.x + lot.width / 2,
        minZ: lot.center.z - lot.depth / 2, maxZ: lot.center.z + lot.depth / 2,
      });
    }
    const b = pad + 0.7; // easement strip between field fences and boundary
    const boundary = new THREE.Group();
    boundary.add(createFence(minX - b, minZ - b, maxX + b, minZ - b));
    boundary.add(createFence(maxX + b, minZ - b, maxX + b, maxZ + b));
    boundary.add(createFence(maxX + b, maxZ + b, minX - b, maxZ + b));
    boundary.add(createFence(minX - b, maxZ + b, minX - b, minZ - b));
    this.scene.add(boundary);
  }

  /** Shade + price sign over an unpaid field (its fence is built separately). */
  private makePlotLock(rect: Rect, label: string, signX: number, signZ: number): THREE.Group {
    const lock = new THREE.Group();
    const shade = new THREE.Mesh(
      new THREE.BoxGeometry(rect.maxX - rect.minX, 3.2, rect.maxZ - rect.minZ),
      new THREE.MeshStandardMaterial({ color: 0x2e4a1e, transparent: true, opacity: 0.38 }),
    );
    shade.position.set((rect.minX + rect.maxX) / 2, 1.6, (rect.minZ + rect.maxZ) / 2);
    lock.add(shade);
    const sign = new Bubble('#fff8e7', '#5d4037', 1.35);
    sign.setText(label);
    sign.sprite.position.set(signX, 4.1, signZ);
    lock.add(sign.sprite);
    this.scene.add(lock);
    return lock;
  }

  private addProducer(
    product: ProductId,
    cratePos: { x: number; z: number },
    produceMs: number,
    stockCap: number,
    lockGroup: THREE.Group,
  ): void {
    const crate = createCrate(product);
    crate.position.set(cratePos.x, 0, cratePos.z);
    crate.rotation.y = { wheat: 0, egg: 0.4, apple: -0.35, milk: 0.55, pumpkin: -0.5, corn: 0.3, berry: -0.4, honey: 0.5, flower: -0.3 }[product];
    this.scene.add(crate);
    const bubble = new Bubble('#29b6f6', '#ffffff', 0.95);
    bubble.sprite.position.set(cratePos.x, 2.35, cratePos.z);
    bubble.sprite.visible = false;
    this.scene.add(bubble.sprite);
    const producer: Producer = {
      product,
      crate,
      x: cratePos.x,
      z: cratePos.z,
      stock: 0,
      timerMs: 0,
      produceMs,
      stockCap,
      bubble,
      lockGroup,
    };
    this.producers.push(producer);
    this.refreshProducerBubble(producer);
  }

  /** Show 0-3 product models on a producer pallet, scaled by stock level. */
  private refreshCrateStock(crate: THREE.Group, stock: number, stockCap: number): void {
    const items = (crate.userData.stockItems as THREE.Group[] | undefined) ?? [];
    const shown =
      stock <= 0 ? 0 : Math.max(1, Math.ceil((Math.min(stock, stockCap) / stockCap) * items.length));
    items.forEach((item, i) => {
      item.visible = i < shown;
    });
  }

  private refreshProducerBubble(producer: Producer): void {
    const def = PRODUCTS[producer.product];
    const full = producer.stock >= producer.stockCap;
    producer.bubble.setText(
      `${def.icon} ${producer.stock}/${producer.stockCap}${full ? ' MAX' : ''}`,
    );
    this.refreshCrateStock(producer.crate, producer.stock, producer.stockCap);
  }

  private buildExpansionPlots(): void {
    // Every obstacle below sits inside its field rect with an edge margin
    // and clear of the entrance lane — nothing spills into the yard/lanes.
    // Apple orchard field (west, outside the fence; $400 at the gate pad).
    for (const [x, z, scale, rot] of [
      [-30.3, -5.8, 1.05, 0.7],
      [-26.8, -4.4, 0.95, 2.4],
      [-30.0, 1.8, 1.1, 4.1],
      [-26.5, 0.8, 0.95, 1.6],
    ] as const) {
      const tree = createTree(scale);
      tree.position.set(x, 0, z);
      tree.rotation.y = rot;
      this.scene.add(tree);
    }
    const orchardLock = this.makePlotLock(
      FIELDS.apple.rect, `🔒 🍎 $${PRODUCTS.apple.fieldPrice}`,
      FIELDS.apple.entrance.x + 1.2, FIELDS.apple.entrance.z,
    );
    this.addProducer('apple', LAYOUT.appleCrate, 3200, this.producerStockCap(), orchardLock);

    // Cow pasture field (south, outside the fence; $900 at the gate pad).
    for (const [x, z, rot] of [
      [-16.0, 32.0, 0.5],
      [-11.0, 35.0, -0.7],
      [-15.5, 37.0, 2.4],
    ] as const) {
      const cow = createCow();
      cow.position.set(x, 0, z);
      cow.rotation.y = rot;
      this.scene.add(cow);
    }
    const pastureLock = this.makePlotLock(
      FIELDS.milk.rect, `🔒 🥛 $${PRODUCTS.milk.fieldPrice}`,
      FIELDS.milk.entrance.x, FIELDS.milk.entrance.z - 1.2,
    );
    this.addProducer('milk', LAYOUT.milkCrate, 4200, this.producerStockCap(), pastureLock);

    // Pumpkin patch field (south, outside the fence; $1,800 at the gate pad).
    let seed = 777;
    const rand = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    const pr = FIELDS.pumpkin.rect;
    let placedPumpkins = 0;
    for (let tries = 0; tries < 200 && placedPumpkins < 11; tries++) {
      // 1.8-unit edge margin; keep the entrance lane clear.
      const x = pr.minX + 1.8 + rand() * (pr.maxX - pr.minX - 3.6);
      const z = pr.minZ + 2.6 + rand() * (pr.maxZ - pr.minZ - 4.4);
      if (Math.abs(x - FIELDS.pumpkin.entrance.x) < 1.9) continue;
      const pumpkin = createItem('pumpkin');
      pumpkin.position.set(x, 0.3, z);
      pumpkin.scale.setScalar(1.15 + rand() * 0.7);
      pumpkin.rotation.y = rand() * Math.PI;
      this.scene.add(pumpkin);
      const vine = new THREE.Mesh(new THREE.CircleGeometry(0.55 + rand() * 0.4, 12), mat(0x558b2f));
      vine.rotation.x = -Math.PI / 2;
      vine.position.set(x + 0.45, 0.045, z + 0.25);
      vine.receiveShadow = true;
      this.scene.add(vine);
      placedPumpkins++;
    }
    const pumpkinLock = this.makePlotLock(
      FIELDS.pumpkin.rect, `🔒 🎃 $${PRODUCTS.pumpkin.fieldPrice}`,
      FIELDS.pumpkin.entrance.x, FIELDS.pumpkin.entrance.z - 1.2,
    );
    this.addProducer('pumpkin', LAYOUT.pumpkinCrate, 5200, this.producerStockCap(), pumpkinLock);

    // Cornfield (west-south; $2,500): rows of corn stalks inside the rect,
    // clear of the entrance lane (z=14) and the producer crate.
    for (const x of [-31, -28.5, -26]) {
      for (const z of [9.8, 11.6, 16.4, 18.2]) {
        const stalk = createCornStalk();
        stalk.position.set(x, 0, z);
        stalk.rotation.y = (x * 7 + z * 3) % 3;
        this.scene.add(stalk);
      }
    }
    const cornLock = this.makePlotLock(
      FIELDS.corn.rect, `🔒 🌽 $${PRODUCTS.corn.fieldPrice}`,
      FIELDS.corn.entrance.x + 1.2, FIELDS.corn.entrance.z,
    );
    this.addProducer('corn', LAYOUT.cornCrate, 3600, this.producerStockCap(), cornLock);

    // Berry patch (east-south; $3,500): berry bushes inside the rect.
    for (const [x, z, rot] of [
      [26.5, 18.8, 0.6], [29.5, 12.2, 2.2], [30.5, 18.2, 4.0], [27.5, 13.0, 1.4], [30.8, 15.6, 3.1],
    ] as const) {
      const bush = createBerryBush();
      bush.position.set(x, 0, z);
      bush.rotation.y = rot;
      this.scene.add(bush);
    }
    const berryLock = this.makePlotLock(
      FIELDS.berry.rect, `🔒 🫐 $${PRODUCTS.berry.fieldPrice}`,
      FIELDS.berry.entrance.x - 1.2, FIELDS.berry.entrance.z,
    );
    this.addProducer('berry', LAYOUT.berryCrate, 4400, this.producerStockCap(), berryLock);

    // Beehive meadow (north; $5,000): hives + flower dots inside the rect,
    // clear of the entrance lane (x=2).
    for (const [x, z, rot] of [[0.2, -35.5, 0.4], [0.4, -31.8, -0.3], [5.6, -36.8, 0.9]] as const) {
      const hive = createBeehive();
      hive.position.set(x, 0, z);
      hive.rotation.y = rot;
      this.scene.add(hive);
    }
    for (const [x, z] of [[-0.6, -38.2], [4.4, -33.4], [6.2, -30.8], [0.6, -28.6]] as const) {
      const clump = createFlowerClump(0xffd43b);
      clump.position.set(x, 0, z);
      clump.scale.setScalar(0.8);
      this.scene.add(clump);
    }
    const honeyLock = this.makePlotLock(
      FIELDS.honey.rect, `🔒 🍯 $${PRODUCTS.honey.fieldPrice}`,
      FIELDS.honey.entrance.x, FIELDS.honey.entrance.z + 1.2,
    );
    this.addProducer('honey', LAYOUT.honeyCrate, 6000, this.producerStockCap(), honeyLock);

    // Flower garden (south-east; $7,000): colored flower beds inside the
    // rect, clear of the entrance lane (x=14).
    const flowerColors = [0xec407a, 0xffd43b, 0xab47bc, 0xff7043, 0xef5350, 0x42a5f5];
    let flowerIndex = 0;
    for (const x of [11, 13.8, 17.2]) {
      for (const z of [30.5, 33.5, 36.5]) {
        const clump = createFlowerClump(flowerColors[flowerIndex++ % flowerColors.length]);
        clump.position.set(x, 0, z);
        clump.scale.setScalar(1.25);
        this.scene.add(clump);
      }
    }
    const flowerLock = this.makePlotLock(
      FIELDS.flower.rect, `🔒 🌻 $${PRODUCTS.flower.fieldPrice}`,
      FIELDS.flower.entrance.x, FIELDS.flower.entrance.z - 1.2,
    );
    this.addProducer('flower', LAYOUT.flowerCrate, 7000, this.producerStockCap(), flowerLock);
  }

  private buildWheatField(): void {
    const field = LAYOUT.field;
    let seed = 99;
    const rand = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };

    for (let x = field.minX; x <= field.maxX + 0.01; x += field.step) {
      for (let z = field.minZ; z <= field.maxZ + 0.01; z += field.step) {
        const instanceStart = this.stalkOffsets.length;
        for (let i = 0; i < STALKS_PER_TILE; i++) {
          this.stalkOffsets.push({
            dx: (rand() - 0.5) * 0.55,
            dz: (rand() - 0.5) * 0.55,
            tilt: (rand() - 0.5) * 0.22,
            scale: 0.85 + rand() * 0.4,
          });
        }
        this.tiles.push({ x: x + (rand() - 0.5) * 0.36, z: z + (rand() - 0.5) * 0.36, growth: 1, instanceStart });
      }
    }

    const count = this.stalkOffsets.length;
    const stalkGeometry = new THREE.CylinderGeometry(0.03, 0.045, 0.82, 6);
    stalkGeometry.translate(0, 0.41, 0);
    const headGeometry = new THREE.ConeGeometry(0.105, 0.42, 8);
    headGeometry.translate(0, 1.0, 0);
    this.stalkMesh = new THREE.InstancedMesh(stalkGeometry, mat(0xd9a441), count);
    this.headMesh = new THREE.InstancedMesh(headGeometry, mat(0xf6c453), count);
    // Instanced wheat receiving shadows is enough; casting from ~500
    // instances is the single biggest shadow-pass cost on mobile.
    this.stalkMesh.castShadow = false;
    this.headMesh.castShadow = false;
    this.stalkMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.headMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.scene.add(this.stalkMesh, this.headMesh);
    for (const tile of this.tiles) this.writeTileInstances(tile);
    this.stalkMesh.instanceMatrix.needsUpdate = true;
    this.headMesh.instanceMatrix.needsUpdate = true;
  }

  private writeTileInstances(tile: WheatTile): void {
    const matrix = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion();
    const euler = new THREE.Euler();
    const scale = new THREE.Vector3();
    const position = new THREE.Vector3();
    const growthScale = 0.12 + 0.88 * tile.growth;
    for (let i = 0; i < STALKS_PER_TILE; i++) {
      const offset = this.stalkOffsets[tile.instanceStart + i];
      euler.set(offset.tilt, 0, offset.tilt * 0.7);
      quaternion.setFromEuler(euler);
      const s = offset.scale * growthScale;
      scale.set(s, s, s);
      position.set(tile.x + offset.dx, 0.02, tile.z + offset.dz);
      matrix.compose(position, quaternion, scale);
      this.stalkMesh.setMatrixAt(tile.instanceStart + i, matrix);
      this.headMesh.setMatrixAt(tile.instanceStart + i, matrix);
    }
  }

  /* ----------------------------- Input ----------------------------- */

  private buildInput(): void {
    const canvas = this.renderer.domElement;
    canvas.style.touchAction = 'none';

    canvas.addEventListener('pointerdown', (event) => {
      this.audio.unlock();
      if (this.paused || this.joyPointerId !== null) return;
      const rect = canvas.getBoundingClientRect();
      const localX = event.clientX - rect.left;
      const localY = event.clientY - rect.top;
      const onChosenSide =
        this.save.joystickSide === 'right' ? localX >= rect.width / 2 : localX < rect.width / 2;
      if (!onChosenSide) return;

      // Keep the floating base fully on the chosen side, below the HUD,
      // and clear of the screen edges even if the thumb lands near them.
      const edge = 68;
      const sideMinX = this.save.joystickSide === 'right' ? rect.width / 2 + 10 : edge;
      const sideMaxX = this.save.joystickSide === 'right' ? rect.width - edge : rect.width / 2 - 10;
      this.joyPointerId = event.pointerId;
      this.joyOrigin = {
        x: Math.min(Math.max(localX, sideMinX), Math.max(sideMinX, sideMaxX)),
        y: Math.min(Math.max(localY, 112), Math.max(112, rect.height - edge)),
      };
      this.joyVector = { x: 0, y: 0 };
      this.joyBase.classList.add('active');
      this.joyKnob.classList.add('active');
      this.joyBase.style.display = 'block';
      this.joyKnob.style.display = 'block';
      this.joyBase.style.left = `${this.joyOrigin.x}px`;
      this.joyBase.style.top = `${this.joyOrigin.y}px`;
      this.joyKnob.style.left = `${this.joyOrigin.x}px`;
      this.joyKnob.style.top = `${this.joyOrigin.y}px`;
      canvas.setPointerCapture(event.pointerId);
    });

    canvas.addEventListener('pointermove', (event) => {
      if (event.pointerId !== this.joyPointerId) return;
      const rect = canvas.getBoundingClientRect();
      const dx = event.clientX - rect.left - this.joyOrigin.x;
      const dy = event.clientY - rect.top - this.joyOrigin.y;
      const dist = Math.hypot(dx, dy);
      const maxDrag = 56;
      const clamped = Math.min(dist, maxDrag);
      const angle = Math.atan2(dy, dx);
      this.joyKnob.style.left = `${this.joyOrigin.x + Math.cos(angle) * clamped}px`;
      this.joyKnob.style.top = `${this.joyOrigin.y + Math.sin(angle) * clamped}px`;
      if (dist < 8) {
        this.joyVector = { x: 0, y: 0 };
      } else {
        const magnitude = Math.min(1, dist / maxDrag);
        this.joyVector = { x: Math.cos(angle) * magnitude, y: Math.sin(angle) * magnitude };
      }
    });

    const endPointer = (event: PointerEvent) => {
      if (event.pointerId === this.joyPointerId) this.cancelJoystick();
    };
    canvas.addEventListener('pointerup', endPointer);
    canvas.addEventListener('pointercancel', endPointer);

    window.addEventListener('keydown', (event) => {
      this.audio.unlock();
      this.keys.add(event.key.toLowerCase());
    });
    window.addEventListener('keyup', (event) => this.keys.delete(event.key.toLowerCase()));
  }

  private positionIdleJoystick(): void {
    const x = this.save.joystickSide === 'right' ? window.innerWidth - 86 : 86;
    const y = Math.max(112, window.innerHeight - 104);
    this.joyOrigin = { x, y };
    this.joyBase.style.display = 'block';
    this.joyKnob.style.display = 'block';
    this.joyBase.style.left = `${x}px`;
    this.joyBase.style.top = `${y}px`;
    this.joyKnob.style.left = `${x}px`;
    this.joyKnob.style.top = `${y}px`;
  }

  private cancelJoystick(): void {
    this.joyPointerId = null;
    this.joyVector = { x: 0, y: 0 };
    this.joyBase.classList.remove('active');
    this.joyKnob.classList.remove('active');
    this.positionIdleJoystick();
  }

  /** Screen-space input converted to world XZ using the camera basis. */
  private inputWorldVector(): { x: number; z: number } {
    let sx = this.joyVector.x;
    let sy = this.joyVector.y;
    if (this.keys.has('a') || this.keys.has('arrowleft')) sx -= 1;
    if (this.keys.has('d') || this.keys.has('arrowright')) sx += 1;
    if (this.keys.has('w') || this.keys.has('arrowup')) sy -= 1;
    if (this.keys.has('s') || this.keys.has('arrowdown')) sy += 1;
    const length = Math.hypot(sx, sy);
    if (length > 1) {
      sx /= length;
      sy /= length;
    }
    const offset = LAYOUT.cameraOffset;
    const forwardLength = Math.hypot(offset.x, offset.z);
    const fx = -offset.x / forwardLength;
    const fz = -offset.z / forwardLength;
    const rx = -fz;
    const rz = fx;
    return { x: rx * sx + fx * -sy, z: rz * sx + fz * -sy };
  }

  /* ----------------------------- Helpers ----------------------------- */

  private coopUnlocked(): boolean {
    return this.fieldUnlocked('egg');
  }

  /**
   * Sync every field's visuals/access with paidFields: fence gaps,
   * lock shades/signs, buy pads, producer bubbles, containers.
   * seedStock gives freshly accessible producers a starting stock
   * (initial load / purchase), not on every refresh.
   */
  private refreshFieldStates(seedStock = false): void {
    this.rebuildFence();
    if (this.coopLock) this.coopLock.visible = !this.coopUnlocked();
    if (this.eggBubble) {
      this.eggBubble.sprite.visible = this.coopUnlocked();
      if (seedStock && this.coopUnlocked() && this.eggStock === 0) this.eggStock = 3;
      this.refreshEggBubble();
    }
    for (const [product, pad] of this.fieldPads) {
      pad.visible = !this.fieldUnlocked(product);
    }
    if (this.containers.size > 0) this.refreshContainerDisplays();
    for (const producer of this.producers) {
      const unlocked = this.fieldUnlocked(producer.product);
      producer.lockGroup.visible = !unlocked;
      producer.bubble.sprite.visible = unlocked;
      if (seedStock && unlocked && producer.stock === 0) producer.stock = 3;
      this.refreshProducerBubble(producer);
    }
  }

  /** Buy an extension field at its gate pad: gate opens permanently. */
  private buyField(product: ProductId): void {
    const def = PRODUCTS[product];
    if (this.fieldUnlocked(product) || this.save.money < def.fieldPrice) return;
    this.save.money -= def.fieldPrice;
    this.save.paidFields[product] = true;
    this.audio.upgrade();
    const gate = FIELDS[product].entrance;
    this.burst(new THREE.Vector3(gate.x, 2, gate.z), 0xffd43b, 22, 1.1);
    this.ui.showBanner(
      `${def.icon} ${def.fieldName} opened!`,
      `Paid $${def.fieldPrice} · customers now order ${def.name.toLowerCase()}`,
    );
    this.refreshFieldStates(true);
    this.persist();
    this.refreshUi();
    this.updateHint();
  }

  /**
   * Hold-to-buy at a field gate pad, same pattern as forest lots.
   * Insufficient funds is never a silent no-op: the pill label (see
   * currentLotLabel) shows price vs money, plus a throttled float.
   */
  private updateFieldPurchases(deltaMs: number): void {
    this.fieldBlockedTimerMs -= deltaMs;
    const pos = this.player.group.position;
    let target: ProductId | null = null;
    for (const def of Object.values(PRODUCTS)) {
      const pad = FIELDS[def.id].pad;
      if (!pad || this.fieldUnlocked(def.id)) continue;
      if (Math.hypot(pos.x - pad.x, pos.z - pad.z) < 1.5) target = def.id;
    }
    if (!target) {
      if (this.gateHold?.kind === 'field') this.gateHold = null;
      return;
    }
    const def = PRODUCTS[target];
    if (this.save.money < def.fieldPrice) {
      if (this.gateHold?.kind === 'field') this.gateHold = null;
      if (this.fieldBlockedTimerMs <= 0) {
        this.fieldBlockedTimerMs = 3000;
        this.floatText(
          new THREE.Vector3(pos.x, 3.4, pos.z),
          `🔒 ${def.icon} ${def.fieldName} $${def.fieldPrice} — you have $${this.save.money}`,
          '#c62828',
        );
        this.audio.denied();
      }
      return;
    }
    if (this.gateHold?.kind !== 'field' || this.gateHold.id !== target) {
      this.gateHold = { kind: 'field', id: target, tMs: 0 };
    }
    this.gateHold.tMs += deltaMs;
    if (this.gateHold.tMs >= COMBAT.gateHoldMs) {
      this.gateHold = null;
      this.buyField(target);
    }
  }

  private addXp(amount: number): void {
    if (amount <= 0) return;
    this.save.xp += amount;
    const newLevel = levelForXp(this.save.xp);
    if (newLevel > this.save.level) {
      this.save.level = newLevel;
      this.audio.upgrade();
      // Levels grow demand only — fields are bought, never level-gated.
      const def = levelDefFor(this.save.level);
      this.ui.showLevelBanner(def.level, def.title, def.unlockLabel);
      const pos = this.player.group.position.clone();
      pos.y = 2.4;
      this.burst(pos, 0xffd43b, 22, 1.15);
    }
    this.persist();
    this.refreshUi();
  }

  private carryingTotal(): number {
    return Object.values(this.carrying).reduce((sum, n) => sum + n, 0);
  }

  private capacity(): number {
    return capacityFor(this.save.levels);
  }

  private refreshUi(): void {
    this.ui.update({
      money: this.save.money,
      carrying: { ...this.carrying },
      capacity: this.capacity(),
      dropAreaUnits: this.counterStockTotal(),
      dropAreaCapacity: this.containerCapacity() * Object.keys(PRODUCTS).length,
      levels: { ...this.save.levels },
      muted: this.save.muted,
      musicOn: this.save.musicOn,
      joystickSide: this.save.joystickSide,
      level: this.save.level,
      xp: this.save.xp,
      xpCurrentLevel: xpRequiredForLevel(this.save.level),
      xpNextLevel: xpRequiredForLevel(this.save.level + 1),
      customersServed: this.save.customersServed,
      resources: { ...this.save.resources },
      weapon: this.save.weapon,
      ownedWeapons: [...this.save.ownedWeapons],
      playerHp: this.playerHp,
      playerMaxHp: COMBAT.playerMaxHp,
      lotLabel: this.currentLotLabel(),
      quality: this.save.quality,
      questText: this.save.tutorialDone
        ? null
        : (TUTORIAL_STEPS[this.save.tutorialStep]?.text ?? null),
      questStep: Math.min(this.save.tutorialStep, TUTORIAL_STEPS.length),
      questTotal: TUTORIAL_STEPS.length,
      placeableCounts: this.placeableCounts(),
      helpers: { ...this.save.helpers },
      clearedLots: this.clearedLotCount(),
      freePads: this.freePadCount(),
      pendingPlacement: this.pendingPlacement,
    });
  }

  private persist(): void {
    storeSave(this.save);
  }

  private refreshEggBubble(): void {
    const full = this.eggStock >= this.producerStockCap();
    this.eggBubble.setText(
      `🥚 ${this.eggStock}/${this.producerStockCap()}${full ? ' MAX' : ''}`,
    );
    if (this.eggCrate) this.refreshCrateStock(this.eggCrate, this.eggStock, this.producerStockCap());
  }

  private acquireItem(product: ProductId): THREE.Group {
    const item = this.itemPools[product].pop() ?? createItem(product);
    item.visible = true;
    item.position.set(0, 0, 0);
    item.rotation.set(0, 0, 0);
    item.scale.setScalar(1);
    return item;
  }

  private releaseItem(item: THREE.Group): void {
    const product = item.userData.product as ProductId | undefined;
    item.removeFromParent();
    item.visible = false;
    item.position.set(0, 0, 0);
    item.rotation.set(0, 0, 0);
    item.scale.setScalar(1);
    if (product) this.itemPools[product].push(item);
  }

  private acquireResource(resource: ResourceId): THREE.Group {
    const item = this.resourcePools[resource].pop() ?? createResourceItem(resource);
    item.visible = true;
    item.position.set(0, 0, 0);
    item.rotation.set(0, 0, 0);
    item.scale.setScalar(1);
    return item;
  }

  private releaseResource(item: THREE.Group): void {
    const resource = item.userData.resource as ResourceId | undefined;
    item.removeFromParent();
    item.visible = false;
    item.position.set(0, 0, 0);
    item.rotation.set(0, 0, 0);
    item.scale.setScalar(1);
    if (resource) this.resourcePools[resource].push(item);
  }

  private acquireBill(): THREE.Mesh {
    const bill = this.billPool.pop() ?? new THREE.Mesh(this.billGeometry, mat(0x37b24d));
    bill.castShadow = true;
    bill.visible = true;
    bill.rotation.set(0, 0, 0);
    bill.scale.setScalar(1);
    return bill;
  }

  private acquireBundle(): THREE.Group {
    const bundle = this.bundlePool.pop() ?? createCashBundle();
    bundle.visible = true;
    bundle.rotation.set(0, 0, 0);
    bundle.scale.setScalar(1);
    bundle.userData.landed = false;
    return bundle;
  }

  private releasePooledObject(object: THREE.Object3D, poolKey: EffectPoolKey): void {
    if (poolKey in PRODUCTS) {
      // Every product returns to its own pool (apple/milk/pumpkin included).
      this.releaseItem(object as THREE.Group);
    } else if (poolKey.startsWith('resource:')) {
      this.releaseResource(object as THREE.Group);
    } else if (poolKey === 'bill') {
      const bill = object as THREE.Mesh;
      bill.removeFromParent();
      bill.visible = false;
      bill.rotation.set(0, 0, 0);
      bill.scale.setScalar(1);
      this.billPool.push(bill);
    } else if (poolKey === 'bundle') {
      const bundle = object as THREE.Group;
      bundle.removeFromParent();
      bundle.visible = false;
      bundle.rotation.set(0, 0, 0);
      bundle.scale.setScalar(1);
      this.bundlePool.push(bundle);
    }
  }

  private acquireShadow(): THREE.Mesh {
    let shadow = this.shadowPool.pop();
    if (!shadow) {
      shadow = new THREE.Mesh(this.shadowGeometry, this.shadowMaterial);
      shadow.rotation.x = -Math.PI / 2;
      shadow.renderOrder = 1;
    }
    shadow.visible = true;
    shadow.scale.setScalar(1);
    return shadow;
  }

  private releaseShadow(shadow: THREE.Mesh | null): void {
    if (!shadow) return;
    shadow.removeFromParent();
    shadow.visible = false;
    this.shadowPool.push(shadow);
  }

  /**
   * One pooled animation for every drop/fly: travel in a small arc (or a
   * gravity drop when arcHeight is 0), then a bounce with squash-and-stretch
   * on landing. A blob shadow tracks underneath and scales with height.
   */
  private spawnDrop(
    object: THREE.Object3D,
    from: THREE.Vector3,
    to: THREE.Vector3,
    options: {
      kind?: DropEffect['kind'];
      duration: number;
      delay?: number;
      spin?: number;
      arcHeight?: number;
      spiral?: number;
      poolKey?: EffectPoolKey;
      baseScale?: number;
      endScale?: number;
      onArrive?: () => void;
    },
  ): void {
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const length = Math.hypot(dx, dz) || 1;
    const shadow = this.acquireShadow();
    shadow.position.set(from.x, 0.06, from.z);
    this.scene.add(shadow);
    object.position.copy(from);
    object.visible = (options.delay ?? 0) <= 0;
    shadow.visible = object.visible;
    object.scale.setScalar(options.baseScale ?? 1);
    this.scene.add(object);
    this.effects.push({
      kind: options.kind ?? 'item',
      object,
      shadow,
      from: from.clone(),
      to: to.clone(),
      perpX: -dz / length,
      perpZ: dx / length,
      t: -(options.delay ?? 0),
      duration: options.duration,
      spin: options.spin ?? 0,
      arcHeight: options.arcHeight ?? 0.85,
      spiral: options.spiral ?? 0,
      baseScale: options.baseScale ?? 1,
      endScale: options.endScale ?? options.baseScale ?? 1,
      poolKey: options.poolKey ?? 'none',
      onArrive: options.onArrive,
    });
  }

  private clearEffects(): void {
    for (const effect of this.effects) {
      this.releaseShadow(effect.shadow);
      if (effect.poolKey !== 'none') this.releasePooledObject(effect.object, effect.poolKey);
    }
    this.effects.length = 0;
  }

  /** World Y of the top of the carried stack (drop-animation target). */
  private stackTopY(): number {
    const shown = Math.min(this.carryingOrder.length, 30);
    let height = 0;
    for (let i = 0; i < shown; i++) height += ITEM_STACK_HEIGHTS[this.carryingOrder[i]];
    const scale = height > 8.6 ? 8.6 / height : 1;
    return 1.85 + height * scale;
  }

  private rebuildStack(): void {
    for (const child of [...this.stackGroup.children]) {
      this.releaseItem(child as THREE.Group);
    }
    this.stackGroup.clear();
    const count = this.carryingOrder.length;
    if (count === 0) return;
    const shown = Math.min(count, 30);
    let totalHeight = 0;
    for (let i = 0; i < shown; i++) totalHeight += ITEM_STACK_HEIGHTS[this.carryingOrder[i]];
    // Compress only when the tower gets very tall; each good keeps its
    // own height/silhouette and carry order, with a slight alternating
    // offset so layers of a mixed stack stay readable.
    const scale = totalHeight > 8.6 ? 8.6 / totalHeight : 1;
    let y = 0;
    for (let i = 0; i < shown; i++) {
      const product = this.carryingOrder[i];
      const item = this.acquireItem(product);
      const h = ITEM_STACK_HEIGHTS[product] * scale;
      item.scale.setScalar(scale);
      item.position.set(i % 2 === 0 ? -0.05 : 0.05, y + h / 2, (i % 3 - 1) * 0.04);
      item.rotation.y = (i % 4) * 0.35;
      this.stackGroup.add(item);
      y += h;
    }
    this.stackPop = 1;
  }

  private addToStack(product: ProductId, count = 1): void {
    this.carrying[product] += count;
    for (let i = 0; i < count; i++) this.carryingOrder.push(product);
    this.rebuildStack();
    this.refreshUi();
  }

  private removeFromStack(product: ProductId, count = 1): void {
    this.carrying[product] -= count;
    for (let n = 0; n < count; n++) {
      const index = this.carryingOrder.lastIndexOf(product);
      if (index >= 0) this.carryingOrder.splice(index, 1);
    }
    this.rebuildStack();
    this.refreshUi();
  }

  private floatText(position: THREE.Vector3, message: string, color = '#2b8a3e'): void {
    // Cap simultaneous popups so parallel drops never flood the screen.
    while (this.floatTexts.length >= 3) {
      const oldest = this.floatTexts.shift()!;
      this.scene.remove(oldest.sprite);
      disposeSprite(oldest.sprite);
    }
    const sprite = createFloatText(message, color);
    sprite.position.copy(position);
    this.scene.add(sprite);
    this.floatTexts.push({ sprite, t: 0 });
  }

  /** Queue a +N popup; parallel drops aggregate into one readable popup. */
  private queuePopup(
    key: string,
    icon: string,
    color: string,
    count: number,
    pos: THREE.Vector3,
  ): void {
    const existing = this.popupQueue.get(key);
    if (existing) {
      existing.count += count;
      existing.pos.copy(pos);
    } else {
      this.popupQueue.set(key, { count, icon, color, pos: pos.clone() });
    }
  }

  private flushPopups(deltaSec: number): void {
    this.popupTimer -= deltaSec;
    if (this.popupQueue.size === 0 || this.popupTimer > 0) return;
    // At most two popups per flush; the rest keep aggregating in queue.
    let flushed = 0;
    for (const [key, popup] of this.popupQueue) {
      if (flushed >= 2) break;
      const pos = popup.pos.clone();
      pos.y += 0.6;
      this.floatText(pos, `+${popup.count} ${popup.icon}`, popup.color);
      this.popupQueue.delete(key);
      flushed += 1;
    }
    this.popupTimer = 0.85;
  }

  private dropItem(
    product: ProductId,
    from: THREE.Vector3,
    to: THREE.Vector3,
    delay = 0,
    arcHeight = 0.85,
    kind: DropEffect['kind'] = 'item',
  ): void {
    // Trays/baskets/cans tumble gently so their contents read in flight;
    // bales and pumpkins spin freely.
    const spin = { wheat: 5.5, egg: 2.2, apple: 3.2, milk: 2.6, pumpkin: 4.2, corn: 3.6, berry: 2.4, honey: 2.2, flower: 2.8 }[product];
    this.spawnDrop(this.acquireItem(product), from, to, {
      kind,
      duration: 0.46,
      delay,
      spin,
      arcHeight,
      poolKey: product,
    });
  }

  private burst(position: THREE.Vector3, color: number, count = 16, power = 1): void {
    const scaled = Math.max(4, Math.round(count * [1, 0.75, 0.5, 0.3][this.qualityLevel]));
    for (let i = 0; i < scaled; i++) {
      let dot = this.burstPool.pop();
      if (!dot) {
        dot = {
          mesh: new THREE.Mesh(this.burstGeometry, mat(color)),
          velocity: new THREE.Vector3(),
          t: 0,
        };
      }
      dot.mesh.material = mat(color);
      dot.mesh.position.copy(position);
      dot.mesh.visible = true;
      const angle = (i / scaled) * Math.PI * 2 + Math.random() * 0.35;
      const speed = (1.6 + Math.random() * 1.8) * power;
      dot.velocity.set(
        Math.cos(angle) * speed,
        (2.6 + Math.random() * 1.5) * power,
        Math.sin(angle) * speed,
      );
      dot.t = 0;
      this.scene.add(dot.mesh);
      this.bursts.push(dot);
    }
  }

  /* ----------------------------- Customers / tables -----------------------------
   * Each product sells at a market TABLE beside its own field gate,
   * with its own queue lane in front of the table. Customers order a
   * product, walk to that table, and line up there — buying a field
   * (e.g. the egg coop) opens its table and customers start queueing
   * at it, spreading the crowd around the perimeter. The angry gauge
   * watches all lanes. */

  /** Perpendicular to a table's queue direction, pointing toward its
   *  field gate (the cash pad sits on that side of the table). */
  private tableGateSide(product: ProductId): { x: number; z: number } {
    const spot = LAYOUT.tables[product];
    const gate = FIELDS[product].entrance;
    const perp = { x: spot.qz, z: -spot.qx };
    const toward = (gate.x - spot.x) * perp.x + (gate.z - spot.z) * perp.z;
    return toward >= 0 ? perp : { x: -perp.x, z: -perp.z };
  }

  /** Cash pad centre beside a product's table. */
  private cashPadPoint(product: ProductId): { x: number; z: number } {
    const spot = LAYOUT.tables[product];
    const side = this.tableGateSide(product);
    return { x: spot.x + side.x * 2.3, z: spot.z + side.z * 2.3 };
  }

  private stationQueueSlot(product: ProductId, index: number): { x: number; z: number } {
    const spot = LAYOUT.tables[product];
    const side = this.tableGateSide(product);
    const stagger = index % 2 === 0 ? 0 : 0.22;
    return {
      x: spot.x + spot.qx * (1.9 + index * 1.5) + side.x * stagger,
      z: spot.z + spot.qz * (1.9 + index * 1.5) + side.z * stagger,
    };
  }

  /** Active (non-leaving) customers in one station's lane. */
  private stationQueueCount(product: ProductId): number {
    return this.customers.filter((c) => c.product === product && c.state !== 'leaving').length;
  }

  private unlockedStationCount(): number {
    return Object.values(PRODUCTS).filter((p) => this.fieldUnlocked(p.id)).length;
  }

  private maxCustomers(): number {
    return Math.min(
      TUNING.customers.maxCustomersCap,
      TUNING.customers.baseMaxCustomers + 2 * Math.max(0, this.unlockedStationCount() - 1),
    );
  }

  private pickOrder(): { product: ProductId; qty: number } | null {
    // Customers only order from paid stations (+ wheat). Farm level
    // weights demand toward pricier goods; it never gates access.
    // Stations whose lane is full take no new customers.
    const available = Object.values(PRODUCTS).filter(
      (p) =>
        this.fieldUnlocked(p.id) &&
        this.stationQueueCount(p.id) < TUNING.customers.perStationQueue,
    );
    if (available.length === 0) return null;
    const weightOf = (p: (typeof available)[number]) =>
      p.orderWeight * (p.id === 'wheat' ? 1 : demandMultiplierFor(this.save.level));
    const totalWeight = available.reduce((sum, p) => sum + weightOf(p), 0);
    let roll = Math.random() * totalWeight;
    let chosen = available[0];
    for (const product of available) {
      roll -= weightOf(product);
      if (roll <= 0) {
        chosen = product;
        break;
      }
    }
    const [min, max] = chosen.orderQty;
    return { product: chosen.id, qty: min + Math.floor(Math.random() * (max - min + 1)) };
  }

  private spawnCustomer(): void {
    const active = this.customers.filter((c) => c.state !== 'leaving').length;
    if (active >= this.maxCustomers()) return;

    const order = this.pickOrder();
    if (!order) return;
    const { product, qty } = order;
    const palette = CUSTOMER_PALETTES[Math.floor(Math.random() * CUSTOMER_PALETTES.length)];
    const person = createPerson(palette);
    const fromLeft = this.spawnFromLeft;
    this.spawnFromLeft = !this.spawnFromLeft;
    person.group.position.set(
      CUSTOMER_GATE.x + (fromLeft ? -1.1 : 1.1),
      0,
      CUSTOMER_GATE.z - 0.7, // just inside the shut customer gate
    );
    person.facing = fromLeft ? Math.PI / 2 : -Math.PI / 2;
    person.group.rotation.y = person.facing;

    const bubble = new Bubble('#ffffff', '#4e342e', 0.92);
    bubble.sprite.position.set(0, 3.05, 0);
    bubble.setText(`${PRODUCTS[product].icon} ×${qty}`, 1);
    person.group.add(bubble.sprite);
    this.scene.add(person.group);

    const maxPatienceMs =
      TUNING.customers.patienceMs * patienceMultiplierFor(this.placeableCounts());
    this.customers.push({
      person,
      product,
      remaining: qty,
      patienceMs: maxPatienceMs,
      maxPatienceMs,
      waitedMs: 0,
      state: 'entering',
      bubble,
      exit: new THREE.Vector3(CUSTOMER_GATE.x, 0, CUSTOMER_GATE.z - 0.7),
    });
  }

  private sendCustomerAway(customer: Customer, happy: boolean): void {
    if (customer.state === 'leaving') return;
    customer.state = 'leaving';
    customer.bubble.setText(happy ? '😍' : '💢');
    if (happy) {
      this.audio.served();
      const pos = customer.person.group.position.clone();
      pos.y = 2.1;
      this.burst(pos, 0xffd43b);
    } else {
      this.audio.leave();
      // Leaving unserved is the big anger jump.
      this.addAngryGauge(angryLeaveChunkFor(this.save.level));
    }
    // Any partially-paid order still pays out to that table's cash pad.
    if (this.pendingCash[customer.product] > 0) {
      this.addToCashPile(customer.product, this.pendingCash[customer.product]);
      this.pendingCash[customer.product] = 0;
      this.pendingCashUnits[customer.product] = 0;
      this.refreshContainerDisplays();
    }
  }

  private movePersonToward(
    person: Person,
    targetX: number,
    targetZ: number,
    deltaSec: number,
    speed: number = TUNING.customers.walkSpeed,
  ): boolean {
    const pos = person.group.position;
    const dx = targetX - pos.x;
    const dz = targetZ - pos.z;
    const dist = Math.hypot(dx, dz);
    const step = speed * deltaSec;
    if (dist <= Math.max(step, 0.05)) {
      pos.x = targetX;
      pos.z = targetZ;
      animatePerson(person, 0, deltaSec);
      return true;
    }
    pos.x += (dx / dist) * step;
    pos.z += (dz / dist) * step;
    faceDirection(person, dx, dz, deltaSec);
    animatePerson(person, 0.75 * Math.max(0.6, Math.min(1.5, speed / 3.5)), deltaSec);
    return false;
  }

  private updateCustomers(deltaSec: number): void {
    // Group into per-station lanes, preserving arrival order per lane.
    const lanes = new Map<ProductId, Customer[]>();
    for (const customer of this.customers) {
      if (customer.state === 'leaving') continue;
      const lane = lanes.get(customer.product) ?? [];
      lane.push(customer);
      lanes.set(customer.product, lane);
    }
    for (const [product, lane] of lanes) {
      lane.forEach((customer, index) => {
        const slot = this.stationQueueSlot(
          product,
          Math.min(index, TUNING.customers.perStationQueue - 1),
        );
        const arrived = this.movePersonToward(customer.person, slot.x, slot.z, deltaSec);
        if (arrived) {
          customer.state = 'waiting';
          // Face the table while waiting in its lane.
          const spot = LAYOUT.tables[product];
          const pos = customer.person.group.position;
          faceDirection(customer.person, spot.x - pos.x, spot.z - pos.z, deltaSec);
        }
      if (customer.state === 'waiting') {
        customer.waitedMs += deltaSec * 1000;
        customer.patienceMs -= deltaSec * 1000;
        const ratio = customer.patienceMs / customer.maxPatienceMs;
        customer.bubble.setText(
          `${PRODUCTS[customer.product].icon} ×${customer.remaining}`,
          Math.max(0, ratio),
        );
        if (customer.patienceMs <= 0) this.sendCustomerAway(customer, false);
        }
      });
    }

    for (const customer of [...this.customers]) {
      if (customer.state !== 'leaving') continue;
      const arrived = this.movePersonToward(customer.person, customer.exit.x, customer.exit.z, deltaSec);
      if (arrived) {
        this.scene.remove(customer.person.group);
        customer.bubble.dispose();
        this.customers = this.customers.filter((c) => c !== customer);
      }
    }
  }

  /* ----------------------------- Helpers (automation) -----------------------------
   * Helper NPCs run the pipeline so the player doesn't have to carry:
   * field/producer -> matching station container, and station cash pad
   * -> player balance. Routes between the yard and a field always pass
   * through that field's gate, so helpers never cross fences. The same
   * gate-routing works for future farm plots outside the perimeter:
   * a new station is a field rect + gate + producer + container + lane. */

  /** Create/remove helper NPCs to match the saved crew count. */
  private syncHelpers(): void {
    while (this.helpers.length < this.save.helpers.count) {
      this.helpers.push(this.createHelper(this.helpers.length));
    }
    while (this.helpers.length > this.save.helpers.count) {
      const helper = this.helpers.pop()!;
      this.scene.remove(helper.person.group);
      helper.bubble.dispose();
    }
  }

  private createHelper(index: number): Helper {
    // Distinct crew look: teal shirt + straw hat, slightly smaller.
    const person = createPerson({
      skin: [0xf2c79b, 0x8d5524, 0xffdbac, 0xc68642][index % 4],
      shirt: 0x00897b,
      pants: 0x5d4037,
      hair: 0x263238,
      hat: true,
    });
    person.group.scale.setScalar(0.94);
    const home = { x: 6.5 + (index % 4) * 1.8, z: -16.5 + Math.floor(index / 4) * 1.9 };
    person.group.position.set(home.x, 0, home.z);
    person.facing = 0.3;
    person.group.rotation.y = person.facing;
    const stackGroup = new THREE.Group();
    stackGroup.position.set(0, 1.62, -0.48);
    person.group.add(stackGroup);
    const bubble = new Bubble('#e0f2f1', '#004d40', 0.8);
    bubble.sprite.position.set(0, 3.0, 0);
    bubble.setText('🤖');
    person.group.add(bubble.sprite);
    this.scene.add(person.group);
    return {
      person,
      bubble,
      bubbleText: '🤖',
      stackGroup,
      state: 'idle',
      product: null,
      cashProduct: null,
      carrying: 0,
      area: 'yard',
      waypoints: [],
      timerMs: 0,
      home,
    };
  }

  private setHelperBubble(helper: Helper, text: string): void {
    if (helper.bubbleText === text) return;
    helper.bubbleText = text;
    helper.bubble.setText(text);
  }

  private rebuildHelperStack(helper: Helper): void {
    helper.stackGroup.clear();
    if (!helper.product || helper.carrying <= 0) return;
    const shown = Math.min(helper.carrying, 8);
    for (let i = 0; i < shown; i++) {
      const item = createItem(helper.product);
      item.position.set(0, i * 0.24, 0);
      item.rotation.y = i * 0.35;
      item.scale.setScalar(0.85);
      helper.stackGroup.add(item);
    }
  }

  /** Gate crossing points for a field: just inside / at / just outside. */
  private gatePoints(product: ProductId): {
    inside: { x: number; z: number };
    gate: { x: number; z: number };
    outside: { x: number; z: number };
  } {
    const field = FIELDS[product];
    const cx = (field.rect.minX + field.rect.maxX) / 2;
    const cz = (field.rect.minZ + field.rect.maxZ) / 2;
    const dx = cx - field.entrance.x;
    const dz = cz - field.entrance.z;
    const dir =
      Math.abs(dx) > Math.abs(dz)
        ? { x: Math.sign(dx), z: 0 }
        : { x: 0, z: Math.sign(dz) };
    return {
      inside: { x: field.entrance.x - dir.x * 1.3, z: field.entrance.z - dir.z * 1.3 },
      gate: { x: field.entrance.x, z: field.entrance.z },
      outside: { x: field.entrance.x + dir.x * 1.3, z: field.entrance.z + dir.z * 1.3 },
    };
  }

  /** Waypoints from the helper's current area to a destination area,
   *  always crossing fences at gates. */
  private routeWaypoints(
    fromArea: ProductId | 'yard',
    toArea: ProductId | 'yard',
    dest: { x: number; z: number },
  ): { x: number; z: number }[] {
    if (fromArea === toArea) return [dest];
    const points: { x: number; z: number }[] = [];
    if (fromArea !== 'yard') {
      const gate = this.gatePoints(fromArea);
      points.push(gate.outside, gate.gate, gate.inside);
    }
    if (toArea !== 'yard') {
      const gate = this.gatePoints(toArea);
      points.push(gate.inside, gate.gate, gate.outside);
    }
    points.push(dest);
    return points;
  }

  /** Where a helper loads this product (producer crate / wheat field),
   *  offset toward the gate so it stands in the entrance lane. */
  private helperSourcePoint(product: ProductId): { x: number; z: number } {
    const entrance = FIELDS[product].entrance;
    let source: { x: number; z: number };
    if (product === 'wheat') source = { x: -27, z: -18 };
    else if (product === 'egg') source = LAYOUT.eggCrate;
    else {
      const producer = this.producers.find((p) => p.product === product);
      source = producer ? { x: producer.x, z: producer.z } : entrance;
    }
    const dx = entrance.x - source.x;
    const dz = entrance.z - source.z;
    const dist = Math.max(0.001, Math.hypot(dx, dz));
    return { x: source.x + (dx / dist) * 1.4, z: source.z + (dz / dist) * 1.4 };
  }

  /** Beside the market table, opposite the cash pad and clear of the
   *  customer lane, where a helper unloads onto the table. */
  private helperStationPoint(product: ProductId): { x: number; z: number } {
    const spot = LAYOUT.tables[product];
    const side = this.tableGateSide(product);
    return {
      x: spot.x - side.x * 1.9 + spot.qx * 0.7,
      z: spot.z - side.z * 1.9 + spot.qz * 0.7,
    };
  }

  private helperSourceStock(product: ProductId): number {
    if (product === 'wheat') return this.tiles.filter((t) => t.growth >= 0.95).length;
    if (product === 'egg') return this.eggStock;
    return this.producers.find((p) => p.product === product)?.stock ?? 0;
  }

  private updateHelpers(deltaSec: number): void {
    if (this.helpers.length === 0) return;
    this.helperAssignTimerMs -= deltaSec * 1000;
    if (this.helperAssignTimerMs <= 0) {
      this.helperAssignTimerMs = 400;
      for (const helper of this.helpers) {
        if (helper.state === 'idle') this.assignHelperJob(helper);
      }
    }
    const speed = helperSpeedFor(this.save.helpers.speedLevel);
    for (const helper of this.helpers) {
      if (helper.state === 'loading' || helper.state === 'unloading' || helper.state === 'collecting') {
        helper.timerMs -= deltaSec * 1000;
        animatePerson(helper.person, 0.25, deltaSec);
        if (helper.timerMs <= 0) this.finishHelperTimer(helper);
        continue;
      }
      const target = helper.waypoints[0];
      if (!target) {
        animatePerson(helper.person, 0, deltaSec);
        continue;
      }
      if (this.movePersonToward(helper.person, target.x, target.z, deltaSec, speed)) {
        helper.waypoints.shift();
        if (helper.waypoints.length === 0) this.arriveHelper(helper);
      }
    }
  }

  private assignHelperJob(helper: Helper): void {
    // Already carrying goods (station was full): retry the drop-off.
    if (helper.carrying > 0 && helper.product) {
      if (this.containerRoom(helper.product) > 0) {
        helper.state = 'toStation';
        helper.waypoints = this.routeWaypoints(
          helper.area,
          'yard',
          this.helperStationPoint(helper.product),
        );
      }
      return;
    }
    const cashHelperBusy = this.helpers.some(
      (h) => h !== helper && (h.state === 'toCash' || h.state === 'collecting'),
    );
    // A healthy cash pile on any table pad pulls one helper off goods duty.
    const richestPad = this.richestCashPad();
    if (!cashHelperBusy && richestPad && this.cashPileValue[richestPad] >= HELPERS.cashCollectThreshold) {
      this.sendHelperToCash(helper, richestPad);
      return;
    }
    const carryCap = helperCarryFor(this.save.helpers.carryLevel);
    let best: ProductId | null = null;
    let bestScore = -1;
    for (const def of Object.values(PRODUCTS)) {
      if (!this.fieldUnlocked(def.id)) continue;
      const stock = this.helperSourceStock(def.id);
      if (stock <= 0) continue;
      // Room at the station, minus loads already on their way there.
      const inbound = this.helpers
        .filter((h) => h.product === def.id && (h.state === 'toStation' || h.state === 'unloading'))
        .reduce((sum, h) => sum + h.carrying, 0);
      if (this.containerRoom(def.id) - inbound <= 0) continue;
      const targeted = this.helpers.filter(
        (h) => h.product === def.id && (h.state === 'toSource' || h.state === 'loading'),
      ).length;
      if (targeted >= 1 && stock < carryCap * 2) continue;
      const demand = this.customers
        .filter((c) => c.product === def.id && c.state !== 'leaving')
        .reduce((sum, c) => sum + c.remaining, 0);
      const containerStock = this.save.counterStock[def.id];
      const urgent = demand > containerStock;
      if (!urgent && stock < Math.min(HELPERS.minLoad, carryCap)) continue;
      if (!urgent && containerStock >= 60) continue; // station well stocked
      const score = (urgent ? 1000 + demand * 10 : 0) + stock + def.basePrice;
      if (score > bestScore) {
        bestScore = score;
        best = def.id;
      }
    }
    if (best) {
      helper.product = best;
      helper.state = 'toSource';
      helper.waypoints = this.routeWaypoints(helper.area, best, this.helperSourcePoint(best));
      this.setHelperBubble(helper, `${PRODUCTS[best].icon}…`);
      return;
    }
    // Nothing to haul: sweep up any cash, else head home.
    if (!cashHelperBusy && richestPad) {
      this.sendHelperToCash(helper, richestPad);
      return;
    }
    const pos = helper.person.group.position;
    if (Math.hypot(pos.x - helper.home.x, pos.z - helper.home.z) > 0.4) {
      helper.state = 'toHome';
      helper.waypoints = this.routeWaypoints(helper.area, 'yard', helper.home);
    }
  }

  /** Table whose cash pad currently holds the most (null if all empty). */
  private richestCashPad(): ProductId | null {
    let best: ProductId | null = null;
    for (const def of Object.values(PRODUCTS)) {
      if (this.cashPileValue[def.id] > 0 && (!best || this.cashPileValue[def.id] > this.cashPileValue[best])) {
        best = def.id;
      }
    }
    return best;
  }

  private sendHelperToCash(helper: Helper, product: ProductId): void {
    helper.product = null;
    helper.cashProduct = product;
    helper.state = 'toCash';
    const spot = LAYOUT.tables[product];
    const pad = this.cashPadPoint(product);
    helper.waypoints = this.routeWaypoints(helper.area, 'yard', {
      x: pad.x + spot.qx * 1.2,
      z: pad.z + spot.qz * 1.2,
    });
    this.setHelperBubble(helper, '💰…');
  }

  private arriveHelper(helper: Helper): void {
    if (helper.state === 'toSource' && helper.product) {
      helper.area = helper.product;
      helper.state = 'loading';
      helper.timerMs = HELPERS.loadMs;
    } else if (helper.state === 'toStation') {
      helper.area = 'yard';
      helper.state = 'unloading';
      helper.timerMs = HELPERS.loadMs;
    } else if (helper.state === 'toCash') {
      helper.area = 'yard';
      helper.state = 'collecting';
      helper.timerMs = HELPERS.loadMs;
    } else if (helper.state === 'toHome') {
      helper.area = 'yard';
      helper.state = 'idle';
      this.setHelperBubble(helper, '🤖');
    } else {
      helper.state = 'idle';
      this.setHelperBubble(helper, '🤖');
    }
  }

  private finishHelperTimer(helper: Helper): void {
    if (helper.state === 'loading' && helper.product) this.helperLoad(helper);
    else if (helper.state === 'unloading' && helper.product) this.helperUnload(helper);
    else if (helper.state === 'collecting') this.helperCollectCash(helper);
    else helper.state = 'idle';
  }

  private helperLoad(helper: Helper): void {
    const product = helper.product!;
    const cap = Math.min(
      helperCarryFor(this.save.helpers.carryLevel),
      this.containerRoom(product),
    );
    let loaded = 0;
    if (product === 'wheat') {
      const pos = helper.person.group.position;
      const grown = this.tiles
        .filter((t) => t.growth >= 0.95)
        .sort(
          (a, b) =>
            Math.hypot(a.x - pos.x, a.z - pos.z) - Math.hypot(b.x - pos.x, b.z - pos.z),
        );
      for (const tile of grown) {
        if (loaded >= cap) break;
        tile.growth = 0;
        this.writeTileInstances(tile);
        loaded += 1;
      }
      if (loaded > 0) {
        this.stalkMesh.instanceMatrix.needsUpdate = true;
        this.headMesh.instanceMatrix.needsUpdate = true;
      }
    } else if (product === 'egg') {
      loaded = Math.min(cap, this.eggStock);
      this.eggStock -= loaded;
      if (loaded > 0) this.refreshEggBubble();
    } else {
      const producer = this.producers.find((p) => p.product === product);
      if (producer) {
        loaded = Math.min(cap, producer.stock);
        producer.stock -= loaded;
        if (loaded > 0) this.refreshProducerBubble(producer);
      }
    }
    helper.carrying = loaded;
    if (loaded <= 0) {
      helper.product = null;
      helper.state = 'idle';
      this.setHelperBubble(helper, '🤖');
      return;
    }
    this.rebuildHelperStack(helper);
    this.setHelperBubble(helper, `${PRODUCTS[product].icon}×${loaded}`);
    const pos = helper.person.group.position;
    for (let i = 0; i < Math.min(loaded, 4); i++) {
      this.dropItem(
        product,
        new THREE.Vector3(pos.x + 1, 1.1, pos.z),
        new THREE.Vector3(pos.x, 2.2, pos.z),
        i * 0.05,
        0.8,
      );
    }
    helper.state = 'toStation';
    helper.waypoints = this.routeWaypoints(
      helper.area,
      'yard',
      this.helperStationPoint(product),
    );
  }

  private helperUnload(helper: Helper): void {
    const product = helper.product!;
    const moved = Math.min(helper.carrying, this.containerRoom(product));
    if (moved > 0) {
      this.save.counterStock[product] += moved;
      helper.carrying -= moved;
      const pos = helper.person.group.position;
      for (let i = 0; i < Math.min(moved, 4); i++) {
        this.dropItem(
          product,
          new THREE.Vector3(pos.x, 2.2, pos.z),
          this.containerPoint(product, i),
          i * 0.05,
          1.0,
          'deposit',
        );
      }
      this.queuePopup(
        `counter:${product}`,
        PRODUCTS[product].icon,
        '#00897b',
        moved,
        this.containerPoint(product),
      );
      this.refreshContainerDisplays();
      this.persist();
      this.refreshUi();
    }
    this.rebuildHelperStack(helper);
    if (helper.carrying <= 0) {
      helper.product = null;
      this.setHelperBubble(helper, '🤖');
    } else {
      this.setHelperBubble(helper, `${PRODUCTS[product].icon}×${helper.carrying}`);
    }
    helper.state = 'idle';
  }

  private helperCollectCash(helper: Helper): void {
    const product = helper.cashProduct ?? this.richestCashPad();
    helper.cashProduct = null;
    if (!product) {
      helper.state = 'idle';
      this.setHelperBubble(helper, '🤖');
      return;
    }
    const value = this.takeCashPile(product);
    if (value > 0) {
      this.save.money += value;
      this.save.totalEarned += value;
      const pos = helper.person.group.position;
      this.floatText(new THREE.Vector3(pos.x, 3.0, pos.z), `🤖 +$${value}`, '#2b8a3e');
      const pad = this.cashPadPoint(product);
      this.burst(new THREE.Vector3(pad.x, 0.7, pad.z), 0x51cf66, 10, 0.8);
      this.audio.served();
      this.ui.popMoney();
      this.persist();
      this.refreshUi();
      this.updateHint();
    }
    helper.state = 'idle';
    this.setHelperBubble(helper, '🤖');
  }

  /** Clear the cash pile + its bundle visuals; returns the value taken.
   *  Helper collection path (player collection animates bundles to the
   *  HUD separately in updateCashCollection). */
  private takeCashPile(product: ProductId): number {
    const value = this.cashPileValue[product];
    if (value <= 0) return 0;
    this.cashPileValue[product] = 0;
    // Units still being bought stay counted until their cash lands.
    this.cashPadUnits[product] = this.pendingCashUnits[product];
    const bundleSet = new Set<THREE.Object3D>(this.activeCashBundles[product]);
    for (let i = this.effects.length - 1; i >= 0; i--) {
      if (!bundleSet.has(this.effects[i].object)) continue;
      this.releaseShadow(this.effects[i].shadow);
      this.effects.splice(i, 1);
    }
    for (const bundle of this.activeCashBundles[product]) {
      this.releasePooledObject(bundle, 'bundle');
    }
    this.activeCashBundles[product].length = 0;
    this.refreshContainerDisplays();
    return value;
  }

  private buyHelperUpgrade(id: HelperUpgradeId): void {
    const def = HELPER_UPGRADES.find((u) => u.id === id);
    if (!def) return;
    const level =
      id === 'hire'
        ? this.save.helpers.count
        : id === 'speed'
          ? this.save.helpers.speedLevel
          : this.save.helpers.carryLevel;
    const cost = helperCost(def, level);
    if (
      level >= def.maxLevel ||
      (id !== 'hire' && this.save.helpers.count === 0) ||
      this.save.money < cost
    ) {
      this.audio.denied();
      return;
    }
    this.save.money -= cost;
    if (id === 'hire') {
      this.save.helpers.count += 1;
      this.syncHelpers();
      const helper = this.helpers[this.helpers.length - 1];
      const pos = helper.person.group.position.clone();
      pos.y = 2.4;
      this.burst(pos, 0x26a69a, 18, 1);
      this.floatText(
        new THREE.Vector3(pos.x, 3.2, pos.z),
        `🤖 Helper #${this.save.helpers.count} hired!`,
        '#00897b',
      );
      this.audio.upgrade();
    } else if (id === 'speed') {
      this.save.helpers.speedLevel += 1;
      this.audio.upgrade();
    } else {
      this.save.helpers.carryLevel += 1;
      this.audio.upgrade();
    }
    this.persist();
    this.refreshUi();
    this.updateHint();
  }

  /* ----------------------------- Economy ----------------------------- */

  private updateWheat(deltaSec: number): void {
    const regrowSec = regrowSecFor(this.save.levels) / regrowthMultiplierFor(this.placeableCounts());
    let dirty = false;
    for (const tile of this.tiles) {
      if (tile.growth < 1) {
        tile.growth = Math.min(1, tile.growth + deltaSec / regrowSec);
        this.writeTileInstances(tile);
        dirty = true;
      }
    }

    // Harvest-by-walking: clear a swath around the player.
    const pos = this.player.group.position;
    const radius = harvestRadiusFor(this.save.levels);
    let harvested = 0;
    if (this.carryingTotal() < this.capacity()) {
      for (const tile of this.tiles) {
        if (tile.growth < 0.95) continue;
        if (Math.hypot(tile.x - pos.x, tile.z - pos.z) > radius) continue;
        if (this.carryingTotal() >= this.capacity()) break;
        tile.growth = 0;
        this.writeTileInstances(tile);
        dirty = true;
        const dropIndex = harvested;
        harvested += 1;
        this.addToStack('wheat');
        // Bale pops out of the swath, arcs to the stack, and lands with a
        // bounce/squash. Cap simultaneous visuals when mowing a wide swath.
        if (dropIndex < 16 && this.effects.length < 80) {
          this.dropItem(
            'wheat',
            new THREE.Vector3(tile.x, 0.55, tile.z),
            new THREE.Vector3(pos.x, this.stackTopY(), pos.z),
            dropIndex * 0.03,
            0.8,
          );
        }
      }
    }
    if (dirty) {
      this.stalkMesh.instanceMatrix.needsUpdate = true;
      this.headMesh.instanceMatrix.needsUpdate = true;
    }
    if (harvested > 0) {
      this.harvestPopupCount += harvested;
      this.audio.pickup();
    }
    this.harvestPopupTimer -= deltaSec;
    if (this.harvestPopupCount > 0 && this.harvestPopupTimer <= 0) {
      const popupPos = pos.clone();
      popupPos.y = 3.1;
      this.floatText(popupPos, `+${this.harvestPopupCount} 🌾`, '#e65100');
      this.harvestPopupCount = 0;
      this.harvestPopupTimer = 0.45;
    }
  }

  private updateEggs(deltaMs: number): void {
    if (!this.coopUnlocked()) return;
    deltaMs *= regrowthMultiplierFor(this.placeableCounts());
    if (this.eggStock < this.producerStockCap()) {
      this.eggTimerMs += deltaMs;
      while (this.eggTimerMs >= TUNING.eggs.produceMs && this.eggStock < this.producerStockCap()) {
        this.eggTimerMs -= TUNING.eggs.produceMs;
        this.eggStock += 1;
        this.refreshEggBubble();
      }
    }

    this.pickupTimerMs -= deltaMs;
    if (this.pickupTimerMs > 0 || this.eggStock <= 0 || this.carryingTotal() >= this.capacity()) return;
    const pos = this.player.group.position;
    const dist = Math.hypot(pos.x - LAYOUT.eggCrate.x, pos.z - LAYOUT.eggCrate.z);
    if (dist > TUNING.eggs.pickupRadius) return;
    // Parallel batch: several trays fly at once with a short stagger, and
    // the batch grows with stock/space so a deep stockpile drains fast.
    const space = this.capacity() - this.carryingTotal();
    const batch = Math.min(this.eggStock, space, Math.max(2, Math.ceil(this.eggStock / 12)), 6);
    this.eggStock -= batch;
    this.pickupTimerMs = TUNING.eggs.pickupTickMs;
    this.audio.pickup();
    for (let i = 0; i < batch; i++) {
      this.dropItem(
        'egg',
        new THREE.Vector3(LAYOUT.eggCrate.x, 1.1, LAYOUT.eggCrate.z),
        new THREE.Vector3(pos.x, this.stackTopY(), pos.z),
        i * 0.04,
        0.95,
      );
    }
    this.addToStack('egg', batch);
    this.queuePopup('collect:egg', PRODUCTS.egg.icon, '#ef6c00', batch,
      new THREE.Vector3(pos.x, this.stackTopY(), pos.z));
    this.refreshEggBubble();
  }

  private updateProducers(deltaMs: number): void {
    deltaMs *= regrowthMultiplierFor(this.placeableCounts());
    for (const producer of this.producers) {
      if (!this.fieldUnlocked(producer.product)) continue;
      if (producer.stock < producer.stockCap) {
        producer.timerMs += deltaMs;
        while (producer.timerMs >= producer.produceMs && producer.stock < producer.stockCap) {
          producer.timerMs -= producer.produceMs;
          producer.stock += 1;
          this.refreshProducerBubble(producer);
        }
      }
    }
    if (this.pickupTimerMs > 0 || this.carryingTotal() >= this.capacity()) return;
    const pos = this.player.group.position;
    const producer = this.producers.find(
      (candidate) =>
        this.fieldUnlocked(candidate.product) &&
        candidate.stock > 0 &&
        Math.hypot(pos.x - candidate.x, pos.z - candidate.z) <= TUNING.eggs.pickupRadius,
    );
    if (!producer) return;
    const space = this.capacity() - this.carryingTotal();
    const batch = Math.min(
      producer.stock,
      space,
      Math.max(2, Math.ceil(producer.stock / 12)),
      6,
    );
    producer.stock -= batch;
    this.pickupTimerMs = TUNING.eggs.pickupTickMs;
    this.audio.pickup();
    for (let i = 0; i < batch; i++) {
      this.dropItem(
        producer.product,
        new THREE.Vector3(producer.x, 1.1, producer.z),
        new THREE.Vector3(pos.x, this.stackTopY(), pos.z),
        i * 0.04,
        0.95,
      );
    }
    this.addToStack(producer.product, batch);
    this.queuePopup(
      `collect:${producer.product}`,
      PRODUCTS[producer.product].icon,
      '#ef6c00',
      batch,
      new THREE.Vector3(pos.x, this.stackTopY(), pos.z),
    );
    this.refreshProducerBubble(producer);
  }

  /** Standing at a product's market table (its white ring) — the only
   *  place that product unloads, right where its customers line up. */
  private playerAtTable(product: ProductId): boolean {
    if (!this.fieldUnlocked(product)) return false;
    const pos = this.player.group.position;
    const spot = LAYOUT.tables[product];
    return Math.hypot(pos.x - spot.x, pos.z - spot.z) <= 2.9;
  }

  private playerAtAnyTable(): boolean {
    return (Object.keys(PRODUCTS) as ProductId[]).some((id) => this.playerAtTable(id));
  }

  /* ---------------- Market tables ----------------
   * One table per product beside its field gate, each holding
   * DROP_AREA_CAPACITY (100) units of stock on/under the tabletop.
   * Unloading is unconditional: standing at the matching table flies
   * each carried good of that product onto it whether or not any
   * customer wants it. Customers queue in front of the table and buy
   * from its stock (even while the player is elsewhere); payment
   * lands on the cash pad beside that table. */

  private counterStockTotal(): number {
    return Object.values(this.save.counterStock).reduce((sum, n) => sum + n, 0);
  }

  /** Free units in a product's own container. */
  private containerRoom(product: ProductId): number {
    return Math.max(0, this.containerCapacity() - this.save.counterStock[product]);
  }

  /** Best unload room among carried products; > 0 means unloading works. */
  private unloadRoom(): number {
    let room = 0;
    for (const def of Object.values(PRODUCTS)) {
      if (this.carrying[def.id] > 0) room = Math.max(room, this.containerRoom(def.id));
    }
    return room;
  }

  /** Point on a table's tabletop (stock pile side), with jitter. */
  private containerPoint(product: ProductId, jitter = 0): THREE.Vector3 {
    const spot = LAYOUT.tables[product];
    const side = this.tableGateSide(product);
    const along = ((jitter % 3) - 1) * 0.38;
    const across = ((Math.floor(jitter / 3) % 3) - 1) * 0.3;
    return new THREE.Vector3(
      spot.x + side.x * (0.55 + along) + spot.qx * across,
      1.45,
      spot.z + side.z * (0.55 + along) + spot.qz * across,
    );
  }

  /** Rebuild visible stock piling in each container + its label bubble. */
  private refreshContainerDisplays(): void {
    for (const container of this.containers.values()) {
      for (const item of container.displayItems) this.releaseItem(item);
      container.displayItems = [];
      const def = PRODUCTS[container.product];
      const stock = this.save.counterStock[container.product];
      const locked = !this.fieldUnlocked(def.id);
      container.lockGroup.visible = locked && stock <= 0;
      container.laneMesh.visible = !locked;
      container.ringMesh.visible = !locked;
      container.cashPadGroup.visible = !locked;
      // Pile visibly grows with stock: up to 9 items in a 3x3 grid.
      const shown = stock <= 0 ? 0 : Math.min(9, 1 + Math.floor((stock - 1) / 4));
      for (let i = 0; i < shown; i++) {
        const item = this.acquireItem(container.product);
        item.scale.setScalar(0.66);
        const pt = this.containerPoint(container.product, i);
        item.position.set(pt.x, 1.32 + Math.floor(i / 6) * 0.32, pt.z);
        item.rotation.y = (i % 4) * 0.4;
        this.scene.add(item);
        container.displayItems.push(item);
      }
      container.bubble.setText(
        locked && stock <= 0
          ? `🔒 $${def.fieldPrice} ${def.icon}`
          : `${def.icon} ${stock}/${this.containerCapacity()}${stock >= this.containerCapacity() ? ' FULL' : ''}`,
      );
    }
  }

  private updateSelling(deltaMs: number): void {
    this.sellTimerMs -= deltaMs;
    this.depositTimerMs -= deltaMs;
    this.counterBlockedTimerMs -= deltaMs;
    this.depositToContainers();
    this.serveCustomersFromContainers();
  }

  /** Fly carried goods onto their matching table — no demand required.
   *  Only the product whose table you're standing at unloads. */
  private depositToContainers(): void {
    if (this.depositTimerMs > 0) return;
    const carried = this.carryingTotal();
    if (carried <= 0) return;
    const atTable = (Object.keys(PRODUCTS) as ProductId[]).filter(
      (id) => this.carrying[id] > 0 && this.playerAtTable(id),
    );
    if (atTable.length === 0) return;

    // Pick from the top of the stack, only goods for this table.
    const roomLeft = new Map<ProductId, number>();
    const items: ProductId[] = [];
    const maxBatch = Math.min(carried, Math.max(2, Math.ceil(carried / 5)), 8);
    for (let i = this.carryingOrder.length - 1; i >= 0 && items.length < maxBatch; i--) {
      const product = this.carryingOrder[i];
      if (!atTable.includes(product)) continue;
      const room = roomLeft.get(product) ?? this.containerRoom(product);
      if (room <= 0) continue;
      roomLeft.set(product, room - 1);
      items.push(product);
    }

    if (items.length === 0) {
      // Never a silent no-op: name the full container(s), throttled.
      if (this.counterBlockedTimerMs <= 0) {
        this.counterBlockedTimerMs = 3000;
        const full = Object.values(PRODUCTS)
          .filter((def) => atTable.includes(def.id) && this.containerRoom(def.id) <= 0)
          .map((def) => `${def.icon} ${def.name} ${this.containerCapacity()}/${this.containerCapacity()}`)
          .join(' · ');
        const pos = this.player.group.position;
        this.floatText(
          new THREE.Vector3(pos.x, 3.4, pos.z),
          `🧺 Table full — ${full} · wait for customers to buy`,
          '#c62828',
        );
        this.audio.denied();
        this.updateHint();
      }
      return;
    }

    const counts = new Map<ProductId, number>();
    for (const product of items) counts.set(product, (counts.get(product) ?? 0) + 1);
    const pos = this.player.group.position;
    const topY = this.stackTopY();
    items.forEach((product, i) => {
      const from = new THREE.Vector3(pos.x, topY - i * 0.18, pos.z);
      this.dropItem(product, from, this.containerPoint(product, i), i * 0.04, 1.15, 'deposit');
    });
    for (const [product, count] of counts) {
      this.removeFromStack(product, count);
      this.save.counterStock[product] += count;
      this.queuePopup(
        `counter:${product}`,
        PRODUCTS[product].icon,
        '#ef6c00',
        count,
        this.containerPoint(product),
      );
    }
    this.depositTimerMs = TUNING.selling.sellTickMs;
    this.audio.sell();
    this.refreshContainerDisplays();
    this.persist();
    this.refreshUi();
    this.updateHint();
  }

  /** Waiting customers buy from the matching container, in queue order. */
  /** Each station serves the front of its own lane, in parallel. */
  private serveCustomersFromContainers(): void {
    if (this.sellTimerMs > 0) return;
    let servedAny = false;
    for (const product of Object.keys(PRODUCTS) as ProductId[]) {
      const front = this.customers.find(
        (c) => c.product === product && c.state !== 'leaving',
      );
      if (
        !front ||
        front.state !== 'waiting' ||
        front.remaining <= 0 ||
        this.save.counterStock[product] <= 0
      ) {
        continue;
      }
      this.serveStationCustomer(front);
      servedAny = true;
    }
    if (servedAny) this.sellTimerMs = TUNING.selling.sellTickMs;
  }

  private serveStationCustomer(customer: Customer): void {

    const def = PRODUCTS[customer.product];
    const stock = this.save.counterStock[customer.product];
    const batch = Math.min(customer.remaining, stock, Math.max(2, Math.ceil(stock / 5)), 8);
    this.save.counterStock[customer.product] -= batch;
    this.pendingCash[customer.product] += Math.round(priceFor(def, this.save.levels) * priceMultiplierFor(this.placeableCounts()) * batch);
    this.pendingCashUnits[customer.product] += batch;
    this.cashPadUnits[customer.product] += batch;
    customer.remaining -= batch;
    customer.patienceMs = Math.min(
      customer.maxPatienceMs,
      customer.patienceMs + customer.maxPatienceMs * 0.2,
    );
    this.audio.sell();

    const target = customer.person.group.position.clone();
    target.y = 1.7;
    for (let i = 0; i < batch; i++) {
      this.dropItem(
        customer.product,
        this.containerPoint(customer.product, i),
        target.clone(),
        i * 0.04,
        1.2,
        'sell',
      );
    }
    this.queuePopup(`sell:${customer.product}`, def.icon, '#2b8a3e', batch, target.clone());
    this.addXp(TUNING.xp.perItemSold * batch);
    customer.bubble.setText(
      customer.remaining > 0 ? `${def.icon} ×${customer.remaining}` : '😍',
      customer.patienceMs / customer.maxPatienceMs,
    );
    this.refreshContainerDisplays();

    if (customer.remaining <= 0) {
      this.save.customersServed += 1;
      this.addXp(TUNING.xp.perOrderServed);
      // Completed orders calm the crowd — relief scales with farm level
      // (same factor as fill speed) and with product value.
      this.addAngryGauge(-angryServeReliefFor(this.save.level, customer.product));
      this.sendCustomerAway(customer, true);
    }
    this.refreshUi();
    this.persist();
    this.updateHint();
  }

  private addToCashPile(product: ProductId, value: number): void {
    this.cashPileValue[product] += value;
    this.deployCashBundles(product, value);
    const pad = this.cashPadPoint(product);
    const pos = new THREE.Vector3(pad.x, 1.9, pad.z);
    this.floatText(
      pos,
      `💰 $${this.cashPileValue[product]} by the ${PRODUCTS[product].icon} table`,
      '#2b8a3e',
    );
  }

  /** Completed orders deploy cash stacks onto the pad, staggered drop-ins. */
  private deployCashBundles(product: ProductId, addedValue: number): void {
    const pad = this.cashPadPoint(product);
    // Visual bundles are pooled/capped for performance; the drop area
    // itself holds up to DROP_AREA_CAPACITY units (cashPadUnits).
    const room = Math.max(0, 24 - this.activeCashBundles[product].length);
    const deployCount = Math.min(room, Math.max(1, Math.min(4, Math.ceil(addedValue / 14))));
    if (deployCount <= 0) {
      this.burst(new THREE.Vector3(pad.x, 0.8, pad.z), 0xffd43b, 8, 0.7);
      return;
    }
    for (let i = 0; i < deployCount; i++) {
      const index = this.activeCashBundles[product].length;
      const col = index % 3;
      const row = Math.floor(index / 3) % 2;
      const layer = Math.floor(index / 6);
      const target = new THREE.Vector3(
        pad.x + (col - 1) * 0.6,
        0.14 + layer * 0.26,
        pad.z + (row - 0.5) * 0.4,
      );
      const bundle = this.acquireBundle();
      bundle.rotation.y = (index % 3 - 1) * 0.16;
      this.activeCashBundles[product].push(bundle);
      const from = target.clone();
      from.x += Math.sin(index * 2.1) * 0.35;
      from.y += 3.1 + i * 0.22;
      from.z += Math.cos(index * 1.7) * 0.3;
      this.spawnDrop(bundle, from, target, {
        kind: 'cashDeploy',
        duration: 0.62,
        delay: i * 0.1,
        arcHeight: 0,
        spin: 0,
        poolKey: 'none',
        onArrive: () => {
          bundle.userData.landed = true;
          const sparkleAt = target.clone();
          sparkleAt.y += 0.3;
          this.burst(sparkleAt, 0xffd43b, 6, 0.55);
          this.audio.pickup();
        },
      });
    }
  }

  /** World-space point in front of the camera where the HUD money pill sits. */
  private hudMoneyWorldTarget(): THREE.Vector3 {
    const screen = this.ui.moneyScreenPosition();
    const point = new THREE.Vector3(
      (screen.x / window.innerWidth) * 2 - 1,
      -(screen.y / window.innerHeight) * 2 + 1,
      0.5,
    ).unproject(this.camera);
    const direction = point.sub(this.camera.position).normalize();
    return this.camera.position.clone().addScaledVector(direction, 11);
  }

  private updateCashCollection(): void {
    if (this.totalCashPile() <= 0) return;
    const pos = this.player.group.position;
    // Collect whichever table's pad the player is standing on.
    const product = (Object.keys(PRODUCTS) as ProductId[]).find((id) => {
      if (this.cashPileValue[id] <= 0) return false;
      const pad = this.cashPadPoint(id);
      return Math.hypot(pos.x - pad.x, pos.z - pad.z) <= TUNING.selling.cashCollectRadius;
    });
    if (!product) return;
    const pad = this.cashPadPoint(product);

    const value = this.cashPileValue[product];
    this.cashPileValue[product] = 0;
    // Units still being bought stay counted until their cash lands.
    this.cashPadUnits[product] = this.pendingCashUnits[product];
    this.refreshContainerDisplays();
    this.refreshUi();
    this.audio.served();
    this.floatText(new THREE.Vector3(pos.x, 3.2, pos.z), `+$${value}`);
    this.burst(new THREE.Vector3(pad.x, 0.7, pad.z), 0x51cf66, 14, 0.9);

    // If bundles are still dropping in, cancel those effects so the same
    // object isn't driven by two animations at once.
    const bundleSet = new Set<THREE.Object3D>(this.activeCashBundles[product]);
    for (let i = this.effects.length - 1; i >= 0; i--) {
      if (!bundleSet.has(this.effects[i].object)) continue;
      this.releaseShadow(this.effects[i].shadow);
      this.effects.splice(i, 1);
    }

    const bundles = [...this.activeCashBundles[product]];
    this.activeCashBundles[product].length = 0;
    const visualCount = Math.max(bundles.length, Math.min(9, Math.max(6, Math.ceil(value / 10))));
    const target = this.hudMoneyWorldTarget();
    let remaining = value;
    for (let i = 0; i < visualCount; i++) {
      const isBundle = i < bundles.length;
      const object = isBundle ? bundles[i] : this.acquireBill();
      const from = object.position.clone();
      if (!isBundle) {
        from.set(
          pad.x + Math.sin(i * 2.4) * 0.45,
          0.55 + (i % 3) * 0.16,
          pad.z + Math.cos(i * 1.9) * 0.35,
        );
      }
      const chunk = i === visualCount - 1 ? remaining : Math.floor(value / visualCount);
      remaining -= chunk;
      const isLast = i === visualCount - 1;
      this.spawnDrop(object, from, target, {
        kind: 'cashCollect',
        duration: 0.72,
        delay: i * 0.055,
        spin: 8,
        arcHeight: 1.25,
        spiral: 0.38,
        poolKey: isBundle ? 'bundle' : 'bill',
        endScale: 0.35,
        onArrive: () => {
          // Counter ticks up per arrival, with a pulse each time.
          this.save.money += chunk;
          this.save.totalEarned += chunk;
          this.refreshUi();
          this.ui.popMoney();
          this.audio.pickup();
          this.persist();
          if (isLast) this.updateHint();
        },
      });
    }
    this.updateHint();
  }

  private buyUpgrade(id: UpgradeId): void {
    const def = UPGRADES.find((u) => u.id === id);
    if (!def) return;
    const level = this.save.levels[id];
    const cost = upgradeCost(def, level);
    if (level >= def.maxLevel || this.save.money < cost) {
      this.audio.denied();
      return;
    }
    this.save.money -= cost;
    this.save.levels[id] = level + 1;
    this.audio.upgrade();
    const pos = this.player.group.position.clone();
    pos.y = 2.2;
    this.burst(pos, 0xffa726);

    this.persist();
    this.refreshUi();
    this.updateHint();
  }

  private toggleMute(): void {
    this.save.muted = !this.save.muted;
    this.audio.muted = this.save.muted;
    this.audio.unlock();
    this.persist();
    this.refreshUi();
  }

  private setMusicOn(on: boolean): void {
    this.save.musicOn = on;
    this.audio.unlock(); // the toggle tap itself is the user gesture
    this.audio.setMusicEnabled(on);
    this.persist();
    this.refreshUi();
  }

  private setJoystickSide(side: JoystickSide): void {
    this.save.joystickSide = side;
    this.cancelJoystick();
    this.persist();
    this.refreshUi();
    this.updateHint();
  }


  /* ---------------- Placeable upgrade items ----------------
   * Bought in the upgrade panel, placed by standing on a glowing pad in
   * a CLEARED forest lot (3 pads per lot). Effects stack with caps via
   * the config helpers; placed items persist and restart clears them. */

  private placeableCounts(): PlaceableCounts {
    const counts = emptyPlaceableCounts();
    for (const placed of this.save.placeables) counts[placed.item] += 1;
    return counts;
  }

  private containerCapacity(): number {
    return DROP_AREA_CAPACITY + containerCapacityBonusFor(this.placeableCounts());
  }

  private producerStockCap(): number {
    return TUNING.eggs.stockCap + producerCapacityBonusFor(this.placeableCounts());
  }

  private clearedLotCount(): number {
    return FOREST_LOTS.filter((lot) => this.save.lots[lot.id] === 'cleared').length;
  }

  private freePadCount(): number {
    return Math.max(
      0,
      this.clearedLotCount() * PADS_PER_LOT - this.save.placeables.length,
    );
  }

  /** Pad positions inside a lot rect, clear of the gate lane. */
  private placeablePadPos(lotId: string, padIndex: number): { x: number; z: number } | null {
    const lot = FOREST_LOTS.find((def) => def.id === lotId);
    if (!lot || padIndex < 0 || padIndex >= PADS_PER_LOT) return null;
    const minX = lot.center.x - lot.width / 2;
    const maxX = lot.center.x + lot.width / 2;
    const minZ = lot.center.z - lot.depth / 2;
    const maxZ = lot.center.z + lot.depth / 2;
    const pads = [
      { x: minX + 3, z: minZ + 3 },
      { x: maxX - 3, z: minZ + 3 },
      { x: lot.center.x, z: maxZ - 2.5 },
    ];
    return pads[padIndex];
  }

  /** Rebuild pad discs + placed models from the save. */
  private refreshPlaceables(): void {
    for (const child of [...this.placeableGroup.children]) {
      child.traverse((obj) => {
        if (obj instanceof THREE.Mesh) obj.geometry.dispose();
      });
    }
    this.placeableGroup.clear();
    const occupied = new Set(this.save.placeables.map((p) => `${p.lotId}:${p.padIndex}`));
    for (const lot of FOREST_LOTS) {
      if (this.save.lots[lot.id] !== 'cleared') continue;
      for (let padIndex = 0; padIndex < PADS_PER_LOT; padIndex++) {
        const pos = this.placeablePadPos(lot.id, padIndex)!;
        if (!occupied.has(`${lot.id}:${padIndex}`)) {
          const pending = this.pendingPlacement !== null;
          const disc = new THREE.Mesh(
            new THREE.CylinderGeometry(1.15, 1.25, 0.09, 24),
            new THREE.MeshStandardMaterial({
              color: pending ? 0xffd43b : 0xd7c9a3,
              emissive: pending ? 0x8a6d00 : 0x000000,
              roughness: 0.9,
              flatShading: true,
            }),
          );
          disc.position.set(pos.x, 0.05, pos.z);
          disc.receiveShadow = true;
          disc.name = 'placeable-pad';
          this.placeableGroup.add(disc);
          const ring = new THREE.Mesh(
            new THREE.RingGeometry(1.28, 1.42, 28),
            new THREE.MeshBasicMaterial({
              color: pending ? 0xffffff : 0x9e8f6a,
              transparent: true,
              opacity: pending ? 0.9 : 0.5,
              side: THREE.DoubleSide,
            }),
          );
          ring.rotation.x = -Math.PI / 2;
          ring.position.set(pos.x, 0.06, pos.z);
          ring.name = 'placeable-pad-ring';
          this.placeableGroup.add(ring);
        }
      }
    }
    for (const placed of this.save.placeables) {
      const pos = this.placeablePadPos(placed.lotId, placed.padIndex);
      if (!pos) continue;
      const model = createPlaceable(placed.item);
      model.position.set(pos.x, 0, pos.z);
      model.rotation.y = (placed.padIndex * 0.7) % 1.4 - 0.35;
      this.placeableGroup.add(model);
      const def = PLACEABLES.find((d) => d.id === placed.item)!;
      const label = new Bubble('#fff8e7', '#5d4037', 0.95);
      label.setText(`${def.icon} ${def.name}`);
      label.sprite.position.set(pos.x, 3.4, pos.z);
      this.placeableGroup.add(label.sprite);
    }
    // Capacity effects apply immediately everywhere they are read.
    for (const producer of this.producers) {
      producer.stockCap = this.producerStockCap();
      this.refreshProducerBubble(producer);
    }
    this.refreshEggBubble();
    if (this.containers.size > 0) this.refreshContainerDisplays();
  }

  /** Panel buy/select: enter placement mode. Returns true to close panel. */
  private buyPlaceable(id: PlaceableId): boolean {
    const def = PLACEABLES.find((d) => d.id === id)!;
    if (this.pendingPlacement === id) {
      this.pendingPlacement = null;
      this.refreshPlaceables();
      this.refreshUi();
      this.updateHint();
      return false;
    }
    if (this.clearedLotCount() === 0) {
      this.ui.showBanner('🌲 No cleared lot yet', 'Clear a forest lot to place items — each cleared lot has 3 pads.');
      this.audio.denied();
      return false;
    }
    if (this.freePadCount() === 0) {
      this.ui.showBanner('🌻 Pads full', 'Clear another forest lot for more placement pads.');
      this.audio.denied();
      return false;
    }
    const cost = placeableCost(def, this.placeableCounts()[id]);
    if (this.save.money < cost) {
      this.ui.showBanner(
        `${def.icon} ${def.name} costs $${cost}`,
        `You have $${this.save.money} — sell more goods first.`,
      );
      this.audio.denied();
      return false;
    }
    this.pendingPlacement = id;
    this.refreshPlaceables();
    this.refreshUi();
    this.updateHint();
    return true;
  }

  private updatePlaceables(deltaMs: number): void {
    // Windmill blades spin; pending pads pulse.
    const t = performance.now() / 1000;
    this.placeableGroup.traverse((obj) => {
      if (obj.userData.spin) obj.rotation.z -= deltaMs * 0.0012;
      if (obj.name === 'placeable-pad-ring' && this.pendingPlacement) {
        const pulse = 1 + Math.sin(t * 5) * 0.12;
        obj.scale.set(pulse, pulse, 1);
      }
    });
    // Beehives: passive honey stock with the meadow, else small income.
    const hives = this.placeableCounts().beehive;
    if (hives > 0) {
      this.beehiveTimerMs += deltaMs;
      if (this.beehiveTimerMs >= 20000) {
        this.beehiveTimerMs = 0;
        const first = this.save.placeables.find((p) => p.item === 'beehive');
        const pos = first ? this.placeablePadPos(first.lotId, first.padIndex) : null;
        if (this.fieldUnlocked('honey')) {
          const producer = this.producers.find((p) => p.product === 'honey');
          if (producer && producer.stock < producer.stockCap) {
            producer.stock = Math.min(producer.stockCap, producer.stock + hives);
            this.refreshProducerBubble(producer);
            if (pos) this.floatText(new THREE.Vector3(pos.x, 2.6, pos.z), `🐝 +${hives} 🍯`, '#ef6c00');
          }
        } else {
          const income = 2 * hives;
          this.save.money += income;
          this.save.totalEarned += income;
          if (pos) this.floatText(new THREE.Vector3(pos.x, 2.6, pos.z), `🐝 +$${income}`, '#2b8a3e');
          this.persist();
          this.refreshUi();
        }
      }
    }
    if (!this.pendingPlacement) return;
    const def = PLACEABLES.find((d) => d.id === this.pendingPlacement)!;
    const cost = placeableCost(def, this.placeableCounts()[def.id]);
    const pos = this.player.group.position;
    for (const lot of FOREST_LOTS) {
      if (this.save.lots[lot.id] !== 'cleared') continue;
      for (let padIndex = 0; padIndex < PADS_PER_LOT; padIndex++) {
        if (this.save.placeables.some((p) => p.lotId === lot.id && p.padIndex === padIndex)) continue;
        const pad = this.placeablePadPos(lot.id, padIndex)!;
        if (Math.hypot(pos.x - pad.x, pos.z - pad.z) > 1.5) continue;
        if (this.save.money < cost) {
          this.ui.showBanner(`${def.icon} ${def.name} costs $${cost}`, `You have $${this.save.money}.`);
          this.audio.denied();
          this.pendingPlacement = null;
          this.refreshPlaceables();
          this.refreshUi();
          this.updateHint();
          return;
        }
        this.save.money -= cost;
        this.save.placeables.push({ item: def.id, lotId: lot.id, padIndex });
        this.pendingPlacement = null;
        this.audio.upgrade();
        this.burst(new THREE.Vector3(pad.x, 1.6, pad.z), 0xffd43b, 20, 1);
        this.floatText(new THREE.Vector3(pad.x, 2.6, pad.z), `${def.icon} placed!`, '#2b8a3e');
        this.refreshPlaceables();
        this.persist();
        this.refreshUi();
        this.updateHint();
        return;
      }
    }
  }

  private restartRun(): void {
    const { joystickSide, muted, musicOn, quality, tutorialStep, tutorialDone, seenHints } = this.save;
    clearSave();
    this.save = defaultSave();
    this.save.joystickSide = joystickSide;
    this.save.muted = muted;
    this.save.musicOn = musicOn;
    this.save.quality = quality;
    this.save.tutorialStep = tutorialStep;
    this.save.tutorialDone = tutorialDone;
    this.save.seenHints = seenHints;
    this.audio.muted = muted;
    this.gameOver = false;
    this.deadlockTimerMs = 0;
    this.angryWarningArmed = true;
    this.angryPersistTimerMs = 0;
    this.ui.setAngryGauge(0); // new run starts calm (defaultSave gauge = 0)
    this.ui.hideGameOver();
    this.cancelJoystick();
    this.carrying = Object.fromEntries(
      (Object.keys(PRODUCTS) as ProductId[]).map((id) => [id, 0]),
    ) as Record<ProductId, number>;
    this.carryingOrder = [];
    this.rebuildStack();
    for (const customer of this.customers) {
      this.scene.remove(customer.person.group);
      customer.bubble.dispose();
    }
    this.customers = [];
    this.syncHelpers(); // crew resets with the run (defaultSave: none)
    this.helperAssignTimerMs = 0;
    for (const id of Object.keys(PRODUCTS) as ProductId[]) {
      this.pendingCash[id] = 0;
      this.pendingCashUnits[id] = 0;
      this.cashPileValue[id] = 0;
      this.cashPadUnits[id] = 0;
    }
    this.refreshContainerDisplays();
    this.popupQueue.clear();
    this.clearEffects();
    for (const id of Object.keys(PRODUCTS) as ProductId[]) {
      for (const bundle of this.activeCashBundles[id]) this.releasePooledObject(bundle, 'bundle');
      this.activeCashBundles[id].length = 0;
    }
    this.eggStock = 0;
    for (const producer of this.producers) {
      producer.stock = 0;
      producer.timerMs = 0;
      this.refreshProducerBubble(producer);
    }
    this.refreshEggBubble();
    // Level/XP and paid fields reset with the run (no refunds);
    // fence gaps close and every extension field re-locks.
    this.refreshFieldStates(false);
    for (const tile of this.tiles) {
      tile.growth = 1;
      this.writeTileInstances(tile);
    }
    this.stalkMesh.instanceMatrix.needsUpdate = true;
    this.headMesh.instanceMatrix.needsUpdate = true;
    this.player.group.position.copy(LAYOUT.playerStart);
    this.playerVelocity.set(0, 0, 0);
    this.playerHp = COMBAT.playerMaxHp;
    this.knockback.set(0, 0, 0);
    this.resetForest();
    this.pendingPlacement = null;
    this.beehiveTimerMs = 0;
    this.refreshPlaceables();
    this.equipWeaponVisual();
    this.spawnCustomer();
    this.persist();
    this.refreshUi();
    this.updateHint();
  }

  /* ----------------------------- Angry gauge ----------------------------- */

  /** Set the gauge (clamped 0–100), update HUD, fire hint/warning/game-over. */
  private applyAngryGauge(value: number, persistNow: boolean): void {
    this.save.angryGauge = Math.max(0, Math.min(100, value));
    this.ui.setAngryGauge(this.save.angryGauge);
    if (this.save.angryGauge >= ANGRY_GAUGE.hintThreshold) {
      this.seenHintOnce(
        'angry-gauge',
        '😠 Customers are getting angry',
        'Waiting customers fill the angry gauge — serve orders to bring it down. At 100% it\'s game over!',
      );
    }
    if (this.save.angryGauge <= ANGRY_GAUGE.warningRearm) {
      this.angryWarningArmed = true;
    } else if (this.angryWarningArmed && this.save.angryGauge >= ANGRY_GAUGE.warningThreshold) {
      this.angryWarningArmed = false;
      this.ui.showBanner(
        '😠 Customers are furious!',
        'Serve orders fast — if the angry gauge hits 100%, it\'s game over.',
      );
      this.audio.leave();
    }
    if (persistNow) this.persist();
    if (this.save.angryGauge >= 100 && !this.gameOver) {
      this.triggerGameOver(
        'Your customers got too angry waiting for their orders and stormed off. ' +
          'Keep the tables stocked and serve orders to bring the angry gauge down.',
        '😠',
        '↻ Start new game',
      );
    }
  }

  private addAngryGauge(delta: number): void {
    if (this.gameOver || delta === 0) return;
    this.applyAngryGauge(this.save.angryGauge + delta, true);
  }

  private setAngryGauge(value: number): void {
    this.applyAngryGauge(value, true);
  }

  /** Gradual fill from customers waiting past the grace period. */
  private updateAngryGauge(deltaSec: number): void {
    const waitingPastGrace = this.customers.filter(
      (c) => c.state === 'waiting' && c.waitedMs > ANGRY_GAUGE.graceMs,
    ).length;
    if (waitingPastGrace > 0) {
      const counted = Math.min(waitingPastGrace, ANGRY_GAUGE.maxCustomersCounted);
      const fill = angryFillPerSecFor(this.save.level) * counted * deltaSec;
      this.applyAngryGauge(this.save.angryGauge + fill, false);
      // Persist the creeping gauge about once a second, not every frame.
      this.angryPersistTimerMs += deltaSec * 1000;
      if (this.angryPersistTimerMs >= 1000) {
        this.angryPersistTimerMs = 0;
        this.persist();
      }
    } else if (this.save.angryGauge >= 100 && !this.gameOver) {
      // A save loaded at 100% ends the run even with nobody waiting.
      this.applyAngryGauge(100, true);
    }
  }

  /* ----------------------------- Deadlock / game over ----------------------------- */

  private updateDeadlock(deltaMs: number): void {
    const deadlocked = isBackpackDeadlocked({
      carrying: this.carrying,
      capacity: this.capacity(),
      queuedProducts: this.customers
        .filter((c) => c.state !== 'leaving')
        .map((c) => c.product),
      cashOnPad: this.totalCashPile(),
      pendingCash: this.totalPendingCash(),
      dropAreaUnits: this.counterStockTotal(),
      dropAreaCapacity: this.containerCapacity() * Object.keys(PRODUCTS).length,
      counterStock: this.save.counterStock,
      counterRoom: this.unloadRoom(),
      money: this.save.money,
      levels: this.save.levels,
      customersWalkingIn: this.customers.some((c) => c.state !== 'waiting'),
      cashAnimating: this.effects.some(
        (e) => e.kind === 'cashDeploy' || e.kind === 'cashCollect',
      ),
      sellInProgress: this.effects.some((e) => e.kind === 'sell' || e.kind === 'deposit'),
    });
    if (!deadlocked) {
      this.deadlockTimerMs = 0;
      return;
    }
    // Grace period: the stuck condition must hold continuously, so a
    // customer arriving or cash landing can still rescue the run.
    this.deadlockTimerMs += deltaMs;
    if (this.deadlockTimerMs >= 2500) {
      const goods = Object.values(PRODUCTS)
        .filter((product) => this.carrying[product.id] > 0)
        .map((product) => `${product.icon}×${this.carrying[product.id]}`)
        .join(' ');
      this.triggerGameOver(
        `Your backpack is full (${goods}), the market tables are full ` +
          `(${this.containerCapacity()}/${this.containerCapacity()} each) with nothing selling, ` +
          `there's no cash to collect, and you don't have enough money to expand.`,
      );
    }
  }

  private triggerGameOver(reason: string, icon = '🎒', restartLabel = '↻ Restart fresh run'): void {
    if (this.gameOver) return;
    this.gameOver = true;
    this.deadlockTimerMs = 0;
    this.cancelJoystick();
    this.audio.leave();
    this.ui.showGameOver(
      reason,
      this.save.totalEarned,
      this.save.customersServed,
      icon,
      restartLabel,
    );
    this.persist();
  }

  /* ----------------------------- Hint ----------------------------- */

  private cheapestUnpaidField() {
    return Object.values(PRODUCTS)
      .filter((def) => !this.fieldUnlocked(def.id))
      .sort((a, b) => a.fieldPrice - b.fieldPrice)[0] ?? null;
  }

  private updateHint(): void {
    const total = this.carryingTotal();
    const room = this.unloadRoom();
    const stock = this.counterStockTotal();
    let hint: string;
    if (this.pendingPlacement) {
      const def = PLACEABLES.find((d) => d.id === this.pendingPlacement)!;
      hint = `${def.icon} Placing ${def.name} — walk to a glowing pad in a cleared forest lot and stand on it`;
    } else if (total > 0 && room <= 0) {
      // Blocked unloading always explains itself.
      const full = Object.values(PRODUCTS)
        .filter((def) => this.carrying[def.id] > 0)
        .map((def) => `${def.icon} ${this.containerCapacity()}/${this.containerCapacity()}`)
        .join(' · ');
      hint = `🧺 Table full (${full}) — wait for customers to buy`;
    } else if (total >= this.capacity()) {
      hint = this.playerAtAnyTable()
        ? '🧺 Unloading onto the table…'
        : '🎒 BACKPACK FULL — unload at the matching table by its field gate, no customer needed!';
    } else if (this.totalCashPile() > 0) {
      const richest = this.richestCashPad()!;
      hint = `💰 Collect $${this.cashPileValue[richest]} beside the ${PRODUCTS[richest].icon} table!`;
    } else if (total > 0 && this.playerAtAnyTable()) {
      hint = '🧺 Unloading onto the table — customers buy from here';
    } else if (total > 0) {
      const carried = Object.values(PRODUCTS).find((def) => this.carrying[def.id] > 0)!;
      hint = `🧺 Take ${carried.icon} to the ${carried.name.split(' ')[0]} table by its field gate to unload`;
    } else if (this.cheapestUnpaidField() && this.save.money >= this.cheapestUnpaidField()!.fieldPrice) {
      const def = this.cheapestUnpaidField()!;
      hint = `🔒 ${def.icon} ${def.fieldName} $${def.fieldPrice} — stand on the gold pad at its gate to buy it`;
    } else if (stock > 0) {
      hint = `🧺 Tables stocked (${stock} goods) — customers are buying; harvest more 🌾`;
    } else {
      hint = `Drag on the ${this.save.joystickSide} side to move · 🌾 wheat field is through the west gate`;
    }
    this.ui.setHint(hint);
  }

  /* ----------------------------- Movement ----------------------------- */

  private collides(x: number, z: number): boolean {
    const r = TUNING.player.radius;
    if (
      COLLIDERS.some(
        (rect) => x > rect.minX - r && x < rect.maxX + r && z > rect.minZ - r && z < rect.maxZ + r,
      )
    ) {
      return true;
    }
    // Placed upgrade items are solid (walk-out logic still applies).
    for (const placed of this.save.placeables) {
      const pad = this.placeablePadPos(placed.lotId, placed.padIndex);
      if (!pad) continue;
      const half = placed.item === 'storageShed' || placed.item === 'greenhouse' ? 0.95 : 0.7;
      if (Math.abs(x - pad.x) < half + r && Math.abs(z - pad.z) < half + r) return true;
    }
    // Forest obstacles are small circles so the farmer slips between them.
    for (const lot of this.lots) {
      for (const obstacle of lot.obstacles) {
        if (!obstacle.alive) continue;
        const radius = obstacle.kind === 'branch' ? 0.34 : 0.48;
        if (Math.hypot(x - obstacle.x, z - obstacle.z) < radius + r * 0.6) return true;
      }
    }
    return false;
  }

  /**
   * The hard playable area: a union of rectangles — the yard inside the
   * perimeter fence, each unlocked field attached outside it, and any
   * opened/cleared forest lot attached outside it. The
   * customer gate is NOT part of it, locked fields/lots are not part
   * of it, and there is no gate-apron circle, so the only crossings
   * between rectangles are the intended gates. Every rectangle edge
   * has a visible fence one player radius outside it.
   */
  private playableRects(): Rect[] {
    const rects: Rect[] = [YARD];
    // Field/lot interiors are inset from the shared fence line and joined
    // to the yard only by a gate corridor, so the shared fence cannot be
    // crossed anywhere except through the gate gap.
    const addAttached = (rect: Rect, gate: { x: number; z: number }) => {
      const inset = 0.6;
      const half = 1.55; // corridor half-width (gate gap is 1.7)
      const inner = { ...rect };
      if (gate.x === rect.maxX) inner.maxX -= inset;
      else if (gate.x === rect.minX) inner.minX += inset;
      else if (gate.z === rect.maxZ) inner.maxZ -= inset;
      else if (gate.z === rect.minZ) inner.minZ += inset;
      rects.push(inner);
      if (gate.x === rect.maxX || gate.x === rect.minX) {
        rects.push({
          minX: gate.x === rect.maxX ? rect.maxX - inset : gate.x - inset,
          maxX: gate.x === rect.maxX ? gate.x + inset : rect.minX + inset,
          minZ: gate.z - half, maxZ: gate.z + half,
        });
      } else {
        rects.push({
          minX: gate.x - half, maxX: gate.x + half,
          minZ: gate.z === rect.maxZ ? rect.maxZ - inset : gate.z - inset,
          maxZ: gate.z === rect.maxZ ? gate.z + inset : rect.minZ + inset,
        });
      }
    };
    for (const product of Object.keys(FIELDS) as ProductId[]) {
      if (this.fieldUnlocked(product)) {
        addAttached(FIELDS[product].rect, FIELDS[product].entrance);
      }
    }
    for (const lot of this.lots) {
      if (this.save.lots[lot.def.id] === 'locked') continue;
      addAttached({
        minX: lot.def.center.x - lot.def.width / 2,
        maxX: lot.def.center.x + lot.def.width / 2,
        minZ: lot.def.center.z - lot.def.depth / 2,
        maxZ: lot.def.center.z + lot.def.depth / 2,
      }, lot.def.gate);
    }
    return rects;
  }

  private allowedArea(x: number, z: number): boolean {
    return this.playableRects().some(
      (r) => x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ,
    );
  }

  /**
   * Hard containment guarantee, checked every frame: if the farmer is
   * somehow outside the playable union (knockback, a teleport, a state
   * change locking the ground under them), snap to the nearest point
   * inside it. Movement itself is already gated by allowedArea, so
   * this should never fire in normal play — it exists so leaving the
   * playable area is impossible, not just unlikely.
   */
  private enforceContainment(): void {
    const pos = this.player.group.position;
    if (this.allowedArea(pos.x, pos.z)) return;
    let best: { x: number; z: number } | null = null;
    let bestDist = Infinity;
    for (const r of this.playableRects()) {
      const x = Math.min(r.maxX, Math.max(r.minX, pos.x));
      const z = Math.min(r.maxZ, Math.max(r.minZ, pos.z));
      const dist = Math.hypot(x - pos.x, z - pos.z);
      if (dist < bestDist) {
        bestDist = dist;
        best = { x, z };
      }
    }
    if (best) {
      pos.x = best.x;
      pos.z = best.z;
    }
  }

  /**
   * Axis-separated movement in small substeps: the farmer slides along
   * obstacles and around corners instead of sticking, and can always
   * walk out if somehow inside a collider (e.g. after knockback).
   */
  private tryMove(dx: number, dz: number): void {
    const pos = this.player.group.position;
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) / 0.12));
    for (let i = 0; i < steps; i++) {
      const stepX = dx / steps;
      const stepZ = dz / steps;
      const escaping = this.collides(pos.x, pos.z);
      const nextX = pos.x + stepX;
      if (this.allowedArea(nextX, pos.z) && (escaping || !this.collides(nextX, pos.z))) {
        pos.x = nextX;
      }
      const nextZ = pos.z + stepZ;
      if (this.allowedArea(pos.x, nextZ) && (escaping || !this.collides(pos.x, nextZ))) {
        pos.z = nextZ;
      }
    }
  }

  private updatePlayer(deltaSec: number): void {
    const input = this.inputWorldVector();
    const speed = speedFor(this.save.levels);
    const desired = new THREE.Vector3(input.x * speed, 0, input.z * speed);
    this.playerVelocity.lerp(desired, Math.min(1, deltaSec * 10));

    // Knockback from creature hits decays quickly; both it and normal
    // movement go through tryMove so neither can shove the farmer into
    // a collider or out of the walkable area.
    this.tryMove(this.knockback.x * deltaSec, this.knockback.z * deltaSec);
    this.knockback.multiplyScalar(Math.max(0, 1 - deltaSec * 7));
    this.tryMove(this.playerVelocity.x * deltaSec, this.playerVelocity.z * deltaSec);
    this.enforceContainment();

    const speedFactor = Math.min(1, this.playerVelocity.length() / speed);
    faceDirection(this.player, this.playerVelocity.x, this.playerVelocity.z, deltaSec);
    animatePerson(this.player, speedFactor, deltaSec);

    // Tall stack sway + pop.
    this.stackPop = Math.max(0, this.stackPop - deltaSec * 5);
    const popScale = 1 + Math.sin(this.stackPop * Math.PI) * 0.07;
    this.stackGroup.scale.set(popScale, 2 - popScale, popScale);
    this.stackGroup.rotation.z =
      Math.sin(this.player.phase) * 0.075 * speedFactor + this.playerVelocity.x * -0.012;
    this.stackGroup.rotation.x = Math.cos(this.player.phase * 0.9) * 0.05 * speedFactor;
  }

  /* ----------------------------- Effects / camera ----------------------------- */

  private updateEffects(deltaSec: number): void {
    this.flushPopups(deltaSec);
    const landStart = 0.72;
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const effect = this.effects[i];
      effect.t += deltaSec;
      if (effect.t < 0) {
        effect.object.visible = false;
        if (effect.shadow) effect.shadow.visible = false;
        continue;
      }
      effect.object.visible = true;
      const progress = Math.min(1, effect.t / effect.duration);
      const pos = effect.object.position;
      if (progress < landStart) {
        const travel = progress / landStart;
        const spiralOffset = Math.sin(travel * Math.PI * 2) * effect.spiral * (1 - travel);
        pos.x =
          THREE.MathUtils.lerp(effect.from.x, effect.to.x, travel) + effect.perpX * spiralOffset;
        pos.z =
          THREE.MathUtils.lerp(effect.from.z, effect.to.z, travel) + effect.perpZ * spiralOffset;
        pos.y =
          effect.arcHeight > 0
            ? THREE.MathUtils.lerp(effect.from.y, effect.to.y, travel) +
              Math.sin(travel * Math.PI) * effect.arcHeight
            : THREE.MathUtils.lerp(effect.from.y, effect.to.y, travel * travel);
        const scale = THREE.MathUtils.lerp(effect.baseScale, effect.endScale, travel);
        effect.object.scale.setScalar(scale);
        effect.object.rotation.y += effect.spin * deltaSec;
        effect.object.rotation.x += effect.spin * 0.55 * deltaSec;
      } else {
        // Landing: two diminishing bounces with squash-and-stretch.
        const bounce = (progress - landStart) / (1 - landStart);
        pos.x = effect.to.x;
        pos.z = effect.to.z;
        pos.y = effect.to.y + Math.abs(Math.sin(bounce * Math.PI * 2)) * (1 - bounce) * 0.3;
        const squash = Math.sin(bounce * Math.PI * 2) * (1 - bounce);
        effect.object.scale.set(
          effect.endScale * (1 + squash * 0.16),
          effect.endScale * (1 - squash * 0.22),
          effect.endScale * (1 + squash * 0.16),
        );
        effect.object.rotation.x *= Math.max(0, 1 - deltaSec * 10);
        effect.object.rotation.y += effect.spin * (1 - bounce) * deltaSec;
      }
      if (effect.shadow) {
        effect.shadow.visible = pos.y < 7;
        effect.shadow.position.set(pos.x, 0.06, pos.z);
        const shadowScale = THREE.MathUtils.clamp(1.2 - Math.max(0, pos.y) * 0.1, 0.42, 1.15);
        effect.shadow.scale.setScalar(shadowScale);
      }
      if (progress >= 1) {
        this.effects.splice(i, 1);
        this.releaseShadow(effect.shadow);
        effect.object.scale.setScalar(effect.poolKey === 'none' ? 1 : effect.baseScale);
        if (effect.poolKey !== 'none') this.releasePooledObject(effect.object, effect.poolKey);
        effect.onArrive?.();
      }
    }
    for (let i = this.floatTexts.length - 1; i >= 0; i--) {
      const float = this.floatTexts[i];
      float.t += deltaSec;
      float.sprite.position.y += deltaSec * 1.1;
      const material = float.sprite.material as THREE.SpriteMaterial;
      material.opacity = Math.max(0, 1 - float.t / 0.85);
      if (float.t >= 0.85) {
        this.scene.remove(float.sprite);
        disposeSprite(float.sprite);
        this.floatTexts.splice(i, 1);
      }
    }
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const dot = this.bursts[i];
      dot.t += deltaSec;
      dot.velocity.y -= 9.5 * deltaSec;
      dot.mesh.position.addScaledVector(dot.velocity, deltaSec);
      if (dot.t > 0.75 || dot.mesh.position.y < 0.05) {
        dot.mesh.removeFromParent();
        dot.mesh.visible = false;
        this.bursts.splice(i, 1);
        this.burstPool.push(dot);
      }
    }
  }

  private updateCamera(deltaSec: number): void {
    const playerPos = this.player.group.position;
    this.cameraTarget.lerp(playerPos, Math.min(1, deltaSec * 4.2));
    this.camera.position.copy(this.cameraTarget).add(LAYOUT.cameraOffset);
    const lookAt = this.cameraTarget.clone();
    lookAt.y = 0.6;
    lookAt.z -= 1.1;
    this.camera.lookAt(lookAt);
    // Keep the sun + shadow frustum centered on the action.
    this.sun.position.copy(this.cameraTarget).add(new THREE.Vector3(-9, 18, 7));
    this.sun.target.position.copy(this.cameraTarget);
  }

  private resize(): void {
    const width = window.innerWidth;
    const height = window.innerHeight;
    this.renderer.setSize(width, height);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    if (this.joyPointerId === null) this.positionIdleJoystick();
  }


  /* ----------------------------- Forest lots ----------------------------- */

  private buildForest(): void {
    const forge = createForge();
    forge.position.set(LAYOUT.forge.x, 0, LAYOUT.forge.z);
    forge.rotation.y = 0.5;
    this.scene.add(forge);
    const forgeSign = new Bubble('#fff8e7', '#5d4037', 1.05);
    forgeSign.setText('⚒️ Forge');
    forgeSign.sprite.position.set(LAYOUT.forge.x, 4.3, LAYOUT.forge.z);
    this.scene.add(forgeSign.sprite);
    for (const def of FOREST_LOTS) this.buildForestLot(def);
  }

  private resetForest(): void {
    for (const lot of this.lots) this.scene.remove(lot.group);
    this.lots = [];
    for (const def of FOREST_LOTS) this.buildForestLot(def);
  }

  private buildForestLot(def: ForestLotDef): void {
    const group = new THREE.Group();
    const state = this.save.lots[def.id] ?? 'locked';
    const clearedIds = new Set(this.save.lotClearedIds[def.id] ?? []);
    const minX = def.center.x - def.width / 2;
    const maxX = def.center.x + def.width / 2;
    const minZ = def.center.z - def.depth / 2;
    const maxZ = def.center.z + def.depth / 2;

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(def.width, def.depth),
      mat(state === 'cleared' ? 0x8fd35f : 0x4e7d33),
    );
    ground.rotation.set(-Math.PI / 2, 0, 0);
    ground.position.set(def.center.x, 0.014, def.center.z);
    ground.receiveShadow = true;
    group.add(ground);

    // Lot attaches directly outside the yard fence: that fence is the
    // shared inner edge (gate door in it), the lot fences its other
    // three sides one player radius outside the walkable rect, runs
    // ending at the yard fence line.
    const fencePad = 0.35;
    const fenceGroup = new THREE.Group();
    const attachedWest = def.gate.x === minX; // lot east of yard
    const attachedEast = def.gate.x === maxX; // lot west of yard
    const attachedNorth = def.gate.z === minZ; // lot south of yard
    const attachedSouth = def.gate.z === maxZ; // lot north of yard
    const r: Rect = {
      minX: minX - fencePad, maxX: maxX + fencePad,
      minZ: minZ - fencePad, maxZ: maxZ + fencePad,
    };
    const hx1 = attachedWest ? YARD.maxX + fencePad : r.minX;
    const hx2 = attachedEast ? YARD.minX - fencePad : r.maxX;
    const vz1 = attachedNorth ? YARD.maxZ + fencePad : r.minZ;
    const vz2 = attachedSouth ? YARD.minZ - fencePad : r.maxZ;
    if (attachedSouth) {
      if (r.minX < YARD.minX - fencePad) fenceGroup.add(createFence(r.minX, r.maxZ, YARD.minX - fencePad, r.maxZ));
      if (r.maxX > YARD.maxX + fencePad) fenceGroup.add(createFence(YARD.maxX + fencePad, r.maxZ, r.maxX, r.maxZ));
    } else {
      fenceGroup.add(createFence(hx1, r.maxZ, hx2, r.maxZ));
    }
    if (attachedNorth) {
      if (r.minX < YARD.minX - fencePad) fenceGroup.add(createFence(r.minX, r.minZ, YARD.minX - fencePad, r.minZ));
      if (r.maxX > YARD.maxX + fencePad) fenceGroup.add(createFence(YARD.maxX + fencePad, r.minZ, r.maxX, r.minZ));
    } else {
      fenceGroup.add(createFence(hx1, r.minZ, hx2, r.minZ));
    }
    if (attachedWest) {
      if (r.minZ < YARD.minZ - fencePad) fenceGroup.add(createFence(r.minX, r.minZ, r.minX, YARD.minZ - fencePad));
      if (r.maxZ > YARD.maxZ + fencePad) fenceGroup.add(createFence(r.minX, YARD.maxZ + fencePad, r.minX, r.maxZ));
    } else {
      fenceGroup.add(createFence(r.minX, vz1, r.minX, vz2));
    }
    if (attachedEast) {
      if (r.minZ < YARD.minZ - fencePad) fenceGroup.add(createFence(r.maxX, r.minZ, r.maxX, YARD.minZ - fencePad));
      if (r.maxZ > YARD.maxZ + fencePad) fenceGroup.add(createFence(r.maxX, YARD.maxZ + fencePad, r.maxX, r.maxZ));
    } else {
      fenceGroup.add(createFence(r.maxX, vz1, r.maxX, vz2));
    }
    group.add(fenceGroup);

    const gate = createGate();
    // Gate door sits in the yard fence line, widened to fill its gap.
    const gateOutX = attachedWest ? fencePad : attachedEast ? -fencePad : 0;
    const gateOutZ = attachedSouth ? -fencePad : attachedNorth ? fencePad : 0;
    gate.position.set(def.gate.x + gateOutX, 0, def.gate.z + gateOutZ);
    gate.rotation.y = attachedWest || attachedEast ? Math.PI / 2 : 0;
    gate.scale.x = 1.45; // posts meet the fence gap edges
    group.add(gate);
    const gateDoor = gate.getObjectByName('gate-door') ?? null;
    if (state !== 'locked' && gateDoor) gateDoor.rotation.y = -1.9;
    // Fence and gate stay up even once cleared (door open): the lot is
    // farm expansion, but its boundary is still a real, visible fence
    // rather than an invisible wall at the meadow's edge.

    // Buy pad ring at the gate.
    const pad = new THREE.Mesh(
      new THREE.RingGeometry(0.85, 1.05, 28),
      new THREE.MeshBasicMaterial({ color: 0xffd43b, side: THREE.DoubleSide, transparent: true, opacity: 0.9 }),
    );
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(def.gate.x, 0.05, def.gate.z);
    pad.visible = state === 'locked';
    group.add(pad);

    const sign = new Bubble('#fff8e7', '#5d4037', 1.3);
    sign.sprite.position.set(def.gate.x, 3.6, def.gate.z);
    group.add(sign.sprite);

    // Deterministic scatter so every player sees the same lot.
    let seed = def.id.split('').reduce((sum, ch) => sum * 31 + ch.charCodeAt(0), 7);
    const rand = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    const placed: { x: number; z: number }[] = [{ x: def.gate.x, z: def.gate.z }];
    // Obstacles/creatures stay inside the lot with a 2.1-unit edge margin
    // (tree canopies included) and well clear of the gate entrance.
    const margin = 2.1;
    const scatter = (): { x: number; z: number } => {
      for (let tries = 0; tries < 60; tries++) {
        const x = minX + margin + rand() * (def.width - margin * 2);
        const z = minZ + margin + rand() * (def.depth - margin * 2);
        if (
          Math.hypot(def.gate.x - x, def.gate.z - z) > 3.2 &&
          placed.every((p) => Math.hypot(p.x - x, p.z - z) > 2.3)
        ) {
          placed.push({ x, z });
          return { x, z };
        }
      }
      const fallback = {
        x: Math.min(maxX - margin, Math.max(minX + margin, def.center.x + (rand() - 0.5) * 4)),
        z: Math.min(maxZ - margin, Math.max(minZ + margin, def.center.z + (rand() - 0.5) * 4)),
      };
      placed.push(fallback);
      return fallback;
    };

    const obstacles: ForestObstacle[] = [];
    const addObstacle = (kind: ObstacleKind, index: number, iron = false) => {
      const id = `${kind}-${index}`;
      const pos = scatter();
      const obj =
        kind === 'tree'
          ? index % 2
            ? createPine(0.95 + rand() * 0.35)
            : createTree(0.9 + rand() * 0.3)
          : kind === 'rock'
            ? createRock(iron)
            : createBranchPile();
      obj.position.set(pos.x, 0, pos.z);
      obj.rotation.y = rand() * Math.PI * 2;
      const baseHp = kind === 'tree' ? 34 : kind === 'rock' ? 44 : 12;
      const hp = Math.round(baseHp * def.toughness);
      const bubble = new Bubble('#ffffff', '#4e342e', 0.72);
      bubble.sprite.position.set(pos.x, kind === 'tree' ? 4.4 : 2.1, pos.z);
      bubble.sprite.visible = false;
      const alive = state !== 'cleared' && !clearedIds.has(id);
      obj.visible = alive;
      group.add(obj, bubble.sprite);
      obstacles.push({
        id, kind, iron, group: obj, x: pos.x, z: pos.z,
        hp, maxHp: hp, alive, shakeT: 0, fallT: 0, bubble,
      });
    };
    for (let i = 0; i < def.trees; i++) addObstacle('tree', i);
    for (let i = 0; i < def.rocks; i++) addObstacle('rock', i, i < def.ironRocks);
    for (let i = 0; i < def.branches; i++) addObstacle('branch', i);

    const creatures: ForestCreature[] = [];
    for (const spawn of def.creatures) {
      for (let i = 0; i < spawn.count; i++) {
        const id = `${spawn.type}-${i}`;
        const pos = scatter();
        const obj = createCreature(spawn.type);
        obj.position.set(pos.x, 0, pos.z);
        obj.rotation.y = rand() * Math.PI * 2;
        const bubble = new Bubble('#ffebee', '#b71c1c', 0.8);
        bubble.sprite.position.set(pos.x, 2.3, pos.z);
        const alive = state !== 'cleared' && !clearedIds.has(id);
        obj.visible = alive;
        bubble.sprite.visible = alive;
        group.add(obj, bubble.sprite);
        const creature: ForestCreature = {
          id, type: spawn.type, group: obj,
          hp: CREATURES[spawn.type].hp, maxHp: CREATURES[spawn.type].hp,
          alive, wanderTarget: { ...pos }, wanderTimerMs: rand() * 2000,
          attackCooldownMs: 0, phase: rand() * Math.PI * 2, bubble,
        };
        this.refreshCreatureBubble(creature);
        creatures.push(creature);
      }
    }

    const lot: ForestLot = {
      def, group, fenceGroup, gateDoor, sign, ground,
      obstacles, creatures, total: obstacles.length + creatures.length,
    };
    this.lots.push(lot);
    this.scene.add(group);
    this.refreshLotSign(lot);
  }

  private lotProgress(lot: ForestLot): { cleared: number; total: number } {
    const alive =
      lot.obstacles.filter((o) => o.alive).length + lot.creatures.filter((c) => c.alive).length;
    return { cleared: lot.total - alive, total: lot.total };
  }

  private refreshLotSign(lot: ForestLot): void {
    const state = this.save.lots[lot.def.id];
    if (state === 'locked') {
      lot.sign.setText(`🔒 ${lot.def.name}\n$${lot.def.price}`);
    } else if (state === 'cleared') {
      lot.sign.setText(`🌻 ${lot.def.name}`);
    } else {
      const { cleared, total } = this.lotProgress(lot);
      lot.sign.setText(`🌲 ${lot.def.name} ${cleared}/${total}`);
    }
  }

  private currentLotLabel(): string | null {
    const pos = this.player.group.position;
    // Unpaid field gate pad: price vs money, never a silent no-op.
    for (const def of Object.values(PRODUCTS)) {
      const pad = FIELDS[def.id].pad;
      if (!pad || this.fieldUnlocked(def.id)) continue;
      if (Math.hypot(pos.x - pad.x, pos.z - pad.z) > 2.6) continue;
      return this.save.money >= def.fieldPrice
        ? `🔒 ${def.icon} ${def.fieldName} — stand on the gold pad to buy ($${def.fieldPrice})`
        : `🔒 ${def.icon} ${def.fieldName} $${def.fieldPrice} — you have $${this.save.money}`;
    }
    for (const lot of this.lots) {
      const gateDist = Math.hypot(pos.x - lot.def.gate.x, pos.z - lot.def.gate.z);
      const inside =
        Math.abs(pos.x - lot.def.center.x) <= lot.def.width / 2 &&
        Math.abs(pos.z - lot.def.center.z) <= lot.def.depth / 2;
      if (!inside && gateDist > 4) continue;
      const state = this.save.lots[lot.def.id];
      if (state === 'locked') return `🔒 ${lot.def.name} — stand at gate to open ($${lot.def.price})`;
      if (state === 'cleared') return `🌻 ${lot.def.name} cleared!`;
      const { cleared, total } = this.lotProgress(lot);
      return `🌲 ${lot.def.name}: clear ${cleared}/${total}`;
    }
    return null;
  }

  private equipWeaponVisual(): void {
    if (this.weaponGroup) this.weaponGroup.removeFromParent();
    this.weaponGroup = createWeapon(this.save.weapon);
    this.weaponGroup.position.set(0.08, -0.68, 0.08);
    this.weaponGroup.rotation.set(0.5, 0, -0.25);
    this.weaponGroup.scale.setScalar(0.92);
    this.player.armR.add(this.weaponGroup);
  }

  private craftWeapon(id: WeaponId): void {
    const def = WEAPONS.find((w) => w.id === id);
    if (!def) return;
    if (!this.save.ownedWeapons.includes(id)) {
      const canCraft = Object.entries(def.recipe).every(
        ([res, qty]) => this.save.resources[res as ResourceId] >= (qty ?? 0),
      );
      if (!canCraft) {
        this.audio.denied();
        return;
      }
      for (const [res, qty] of Object.entries(def.recipe)) {
        this.save.resources[res as ResourceId] -= qty ?? 0;
      }
      this.save.ownedWeapons.push(id);
      this.audio.upgrade();
      const pos = new THREE.Vector3(LAYOUT.forge.x, 2.2, LAYOUT.forge.z);
      this.burst(pos, 0xffa726, 18, 1);
      this.floatText(pos, `${def.icon} ${def.name} crafted!`, '#e65100');
    }
    this.save.weapon = id;
    this.equipWeaponVisual();
    this.persist();
    this.refreshUi();
  }

  private weaponDef() {
    return WEAPONS.find((w) => w.id === this.save.weapon) ?? WEAPONS[0];
  }

  private dropResource(resource: ResourceId, qty: number, from: THREE.Vector3): void {
    this.queuePopup(
      `resource:${resource}`,
      RESOURCES[resource].icon,
      '#6d421c',
      qty,
      from.clone(),
    );
    for (let i = 0; i < qty; i++) {
      const item = this.acquireResource(resource);
      const target = this.player.group.position.clone();
      target.y = 1.5;
      this.spawnDrop(item, from.clone(), target, {
        duration: 0.46,
        delay: i * 0.05,
        spin: 6,
        arcHeight: 1.1,
        poolKey: `resource:${resource}`,
        onArrive: () => {
          this.save.resources[resource] += 1;
          this.audio.pickup();
          this.persist();
          this.refreshUi();
        },
      });
    }
  }

  private markCleared(lot: ForestLot, id: string): void {
    const list = this.save.lotClearedIds[lot.def.id] ?? [];
    if (!list.includes(id)) list.push(id);
    this.save.lotClearedIds[lot.def.id] = list;
    this.refreshLotSign(lot);
    this.persist();
    this.refreshUi();
    const { cleared, total } = this.lotProgress(lot);
    if (cleared >= total && this.save.lots[lot.def.id] === 'open') {
      this.save.lots[lot.def.id] = 'cleared';
      // Fence stays (gate open) so the boundary remains visible.
      lot.ground.material = mat(0x8fd35f);
      this.save.money += lot.def.rewardMoney;
      this.audio.upgrade();
      const pos = new THREE.Vector3(lot.def.center.x, 2.6, lot.def.center.z);
      this.burst(pos, 0xffd43b, 30, 1.4);
      this.ui.showBanner(
        `🌻 ${lot.def.name} cleared!`,
        `Farm expanded · +$${lot.def.rewardMoney} · +${lot.def.rewardXp} XP · 3 placeable pads unlocked (⬆ Upgrades)`,
      );
      this.refreshLotSign(lot);
      this.refreshPlaceables();
      this.addXp(lot.def.rewardXp);
      this.persist();
      this.refreshUi();
    }
  }

  private refreshCreatureBubble(creature: ForestCreature): void {
    const def = CREATURES[creature.type];
    creature.bubble.setText(`${def.icon} ${Math.max(0, Math.ceil(creature.hp))}`, creature.hp / creature.maxHp);
  }

  private hurtPlayer(damage: number, fromX: number, fromZ: number): void {
    if (this.hurtTimerMs > 0 || this.gameOver) return;
    this.hurtTimerMs = COMBAT.hurtIFramesMs;
    this.sinceHurtMs = 0;
    this.playerHp = Math.max(0, this.playerHp - damage);
    const pos = this.player.group.position;
    const dx = pos.x - fromX;
    const dz = pos.z - fromZ;
    const length = Math.hypot(dx, dz) || 1;
    this.knockback.set((dx / length) * 7, 0, (dz / length) * 7);
    this.audio.denied();
    this.floatText(new THREE.Vector3(pos.x, 2.9, pos.z), `💔 -${damage}`, '#c62828');
    this.burst(new THREE.Vector3(pos.x, 1.4, pos.z), 0xef5350, 10, 0.8);
    if (this.playerHp <= 0) {
      // Death: respawn at the barn, carried stack dropped.
      this.carrying = Object.fromEntries(
      (Object.keys(PRODUCTS) as ProductId[]).map((id) => [id, 0]),
    ) as Record<ProductId, number>;
      this.carryingOrder = [];
      this.rebuildStack();
      pos.set(LAYOUT.barn.x, 0, LAYOUT.barn.z + 3.4);
      this.playerVelocity.set(0, 0, 0);
      this.knockback.set(0, 0, 0);
      this.playerHp = COMBAT.playerMaxHp;
      this.hurtTimerMs = 1500;
      this.ui.showBanner('💫 Knocked out!', 'You wake up at the barn — your carried stack was dropped.');
      this.audio.leave();
    }
    this.refreshUi();
  }

  private updateForest(deltaSec: number): void {
    const deltaMs = deltaSec * 1000;
    const pos = this.player.group.position;
    this.hurtTimerMs = Math.max(0, this.hurtTimerMs - deltaMs);
    this.sinceHurtMs += deltaMs;
    if (this.sinceHurtMs > COMBAT.regenDelayMs && this.playerHp < COMBAT.playerMaxHp) {
      const before = this.playerHp;
      this.playerHp = Math.min(COMBAT.playerMaxHp, this.playerHp + COMBAT.regenPerSec * deltaSec);
      if (Math.ceil(before / 20) !== Math.ceil(this.playerHp / 20)) this.refreshUi();
    }
    this.forestUiTimerMs -= deltaMs;
    if (this.forestUiTimerMs <= 0) {
      this.forestUiTimerMs = 500;
      this.refreshUi();
    }

    // Gate purchase: stand on the pad and hold briefly to open the lot.
    let holdingLot: ForestLot | null = null;
    for (const lot of this.lots) {
      if (this.save.lots[lot.def.id] !== 'locked') continue;
      const gateDist = Math.hypot(pos.x - lot.def.gate.x, pos.z - lot.def.gate.z);
      if (gateDist < 1.5) holdingLot = lot;
    }
    if (holdingLot) {
      if (this.save.money < holdingLot.def.price) {
        if (this.gateHold?.kind === 'lot') this.gateHold = null;
      } else {
        if (this.gateHold?.kind !== 'lot' || this.gateHold.id !== holdingLot.def.id) {
          this.gateHold = { kind: 'lot', id: holdingLot.def.id, tMs: 0 };
        }
        this.gateHold.tMs += deltaMs;
        if (this.gateHold.tMs >= COMBAT.gateHoldMs) {
          this.save.money -= holdingLot.def.price;
          this.save.lots[holdingLot.def.id] = 'open';
          if (holdingLot.gateDoor) holdingLot.gateDoor.rotation.y = -1.9;
          this.audio.upgrade();
          this.burst(new THREE.Vector3(holdingLot.def.gate.x, 2, holdingLot.def.gate.z), 0xffd43b, 22, 1.1);
          this.ui.showBanner(`🌲 ${holdingLot.def.name} opened!`, 'Chop, mine and clear it to expand your farm.');
          this.refreshLotSign(holdingLot);
          this.gateHold = null;
          this.persist();
          this.refreshUi();
        }
      }
    } else if (this.gateHold?.kind === 'lot') {
      this.gateHold = null;
    }

    // Distance-cull far lots entirely (big draw-call saving on mobile).
    for (const lot of this.lots) {
      const dist = Math.hypot(pos.x - lot.def.center.x, pos.z - lot.def.center.z);
      lot.group.visible = dist < 36;
    }

    // Creatures: wander in their lot, aggro-chase, bite with cooldown.
    for (const lot of this.lots) {
      const lotOpen = this.save.lots[lot.def.id] === 'open';
      for (const creature of lot.creatures) {
        if (!creature.alive) continue;
        const def = CREATURES[creature.type];
        const cpos = creature.group.position;
        const distToPlayer = Math.hypot(pos.x - cpos.x, pos.z - cpos.z);
        creature.attackCooldownMs = Math.max(0, creature.attackCooldownMs - deltaMs);
        let moveX = 0;
        let moveZ = 0;
        let speed = 0;
        if (lotOpen && distToPlayer < def.aggroRadius) {
          if (distToPlayer > COMBAT.creatureAttackRange) {
            moveX = (pos.x - cpos.x) / (distToPlayer || 1);
            moveZ = (pos.z - cpos.z) / (distToPlayer || 1);
            speed = def.speed;
          } else if (creature.attackCooldownMs <= 0) {
            creature.attackCooldownMs = COMBAT.creatureAttackCooldownMs;
            creature.group.position.y = 0.35;
            this.hurtPlayer(def.damage, cpos.x, cpos.z);
          }
        } else {
          creature.wanderTimerMs -= deltaMs;
          if (creature.wanderTimerMs <= 0) {
            creature.wanderTimerMs = 2200 + Math.random() * 2200;
            creature.wanderTarget = {
              x: lot.def.center.x + (Math.random() - 0.5) * (lot.def.width - 4.2),
              z: lot.def.center.z + (Math.random() - 0.5) * (lot.def.depth - 4.2),
            };
          }
          const dx = creature.wanderTarget.x - cpos.x;
          const dz = creature.wanderTarget.z - cpos.z;
          const dist = Math.hypot(dx, dz);
          if (dist > 0.4) {
            moveX = dx / dist;
            moveZ = dz / dist;
            speed = 0.85;
          }
        }
        if (speed > 0) {
          cpos.x += moveX * speed * deltaSec;
          cpos.z += moveZ * speed * deltaSec;
          // Creatures stay inside their own lot, even while chasing.
          cpos.x = Math.min(
            lot.def.center.x + lot.def.width / 2 - 0.9,
            Math.max(lot.def.center.x - lot.def.width / 2 + 0.9, cpos.x),
          );
          cpos.z = Math.min(
            lot.def.center.z + lot.def.depth / 2 - 0.9,
            Math.max(lot.def.center.z - lot.def.depth / 2 + 0.9, cpos.z),
          );
          creature.phase += deltaSec * (speed > 1 ? 11 : 6);
          cpos.y = Math.abs(Math.sin(creature.phase)) * 0.09;
          const targetRot = Math.atan2(moveX, moveZ);
          let diff = targetRot - creature.group.rotation.y;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          creature.group.rotation.y += diff * Math.min(1, deltaSec * 8);
        } else {
          cpos.y = Math.max(0, cpos.y - deltaSec * 2.2);
        }
        creature.bubble.sprite.position.set(cpos.x, 2.3, cpos.z);
      }

      // Obstacle shake / fall animation.
      for (const obstacle of lot.obstacles) {
        if (obstacle.shakeT > 0) {
          obstacle.shakeT = Math.max(0, obstacle.shakeT - deltaSec * 3.2);
          obstacle.group.rotation.z = Math.sin(obstacle.shakeT * 26) * 0.07 * obstacle.shakeT;
        }
        if (!obstacle.alive && obstacle.fallT > 0) {
          obstacle.fallT = Math.max(0, obstacle.fallT - deltaSec * 1.4);
          const t = 1 - obstacle.fallT;
          if (obstacle.kind === 'tree') {
            obstacle.group.rotation.x = -t * (Math.PI / 2) * 0.92;
            obstacle.group.position.y = -t * t * 0.4;
          } else {
            obstacle.group.scale.setScalar(Math.max(0.01, 1 - t));
            obstacle.group.position.y = -t * 0.5;
          }
          if (obstacle.fallT <= 0) obstacle.group.visible = false;
        }
      }
    }

    // Auto-attack: nearest creature first, else nearest obstacle, in range.
    this.attackCooldownMs = Math.max(0, this.attackCooldownMs - deltaMs);
    if (this.swingT > 0) {
      this.swingT = Math.max(0, this.swingT - deltaSec * 3.4);
      const swing = Math.sin((1 - this.swingT) * Math.PI);
      this.player.armR.rotation.x = -2.1 * swing;
    }
    if (this.attackCooldownMs > 0) return;
    let bestCreature: { lot: ForestLot; creature: ForestCreature; dist: number } | null = null;
    let bestObstacle: { lot: ForestLot; obstacle: ForestObstacle; dist: number } | null = null;
    for (const lot of this.lots) {
      if (this.save.lots[lot.def.id] !== 'open') continue;
      for (const creature of lot.creatures) {
        if (!creature.alive) continue;
        const dist = Math.hypot(pos.x - creature.group.position.x, pos.z - creature.group.position.z);
        if (dist <= COMBAT.attackRange + 0.4 && (!bestCreature || dist < bestCreature.dist)) {
          bestCreature = { lot, creature, dist };
        }
      }
      for (const obstacle of lot.obstacles) {
        if (!obstacle.alive) continue;
        const dist = Math.hypot(pos.x - obstacle.x, pos.z - obstacle.z);
        if (dist <= COMBAT.attackRange && (!bestObstacle || dist < bestObstacle.dist)) {
          bestObstacle = { lot, obstacle, dist };
        }
      }
    }
    const weapon = this.weaponDef();
    if (bestCreature) {
      const { lot, creature } = bestCreature;
      this.attackCooldownMs = weapon.cooldownMs;
      this.swingT = 1;
      faceDirection(this.player, creature.group.position.x - pos.x, creature.group.position.z - pos.z, 1);
      creature.hp -= weapon.damage;
      this.audio.pickup();
      this.floatText(
        new THREE.Vector3(creature.group.position.x, 2.5, creature.group.position.z),
        `-${weapon.damage}`,
        '#c62828',
      );
      this.refreshCreatureBubble(creature);
      if (creature.hp <= 0) {
        creature.alive = false;
        creature.group.visible = false;
        creature.bubble.sprite.visible = false;
        const def = CREATURES[creature.type];
        this.burst(new THREE.Vector3(creature.group.position.x, 1.1, creature.group.position.z), 0xef5350, 16, 1);
        this.dropResource(def.drop, def.dropQty, new THREE.Vector3(creature.group.position.x, 1, creature.group.position.z));
        this.floatText(new THREE.Vector3(creature.group.position.x, 3, creature.group.position.z), `${def.icon} defeated! +${def.xp} XP`, '#6a1b9a');
        this.addXp(def.xp);
        this.markCleared(lot, creature.id);
      }
    } else if (bestObstacle) {
      const { lot, obstacle } = bestObstacle;
      this.attackCooldownMs = weapon.cooldownMs;
      this.swingT = 1;
      faceDirection(this.player, obstacle.x - pos.x, obstacle.z - pos.z, 1);
      obstacle.hp -= weapon.chopPower;
      obstacle.shakeT = 1;
      this.audio.pickup();
      obstacle.bubble.sprite.visible = obstacle.hp > 0;
      obstacle.bubble.setText(
        `${obstacle.kind === 'tree' ? '🌲' : obstacle.kind === 'rock' ? (obstacle.iron ? '⛏️' : '🪨') : '🪵'} ${Math.max(0, Math.ceil(obstacle.hp))}`,
        Math.max(0, obstacle.hp / obstacle.maxHp),
      );
      if (obstacle.hp <= 0) {
        obstacle.alive = false;
        obstacle.fallT = 1;
        obstacle.bubble.sprite.visible = false;
        const from = new THREE.Vector3(obstacle.x, 1.1, obstacle.z);
        if (obstacle.kind === 'tree') this.dropResource('wood', 3, from);
        else if (obstacle.kind === 'branch') this.dropResource('wood', 2, from);
        else if (obstacle.iron) {
          this.dropResource('iron', 2, from);
          this.dropResource('stone', 1, from);
        } else this.dropResource('stone', 3, from);
        this.burst(from, obstacle.kind === 'rock' ? 0xbdbdbd : 0x8bc34a, 12, 0.9);
        this.markCleared(lot, obstacle.id);
      }
    }
  }


  /* --------------------- Performance / quality scaling --------------------- */

  private setQuality(quality: QualitySetting): void {
    this.save.quality = quality;
    this.qualityLevel = quality === 'low' ? 2 : 0;
    this.fpsEma = 60;
    this.applyQuality();
    this.persist();
    this.refreshUi();
  }

  /**
   * Quality tiers: 0 = full (DPR≤2, 2048 shadows), 1 = DPR 1.5,
   * 2 = DPR 1.25 + 1024 shadows, 3 = DPR 1 + shadows off.
   * Auto mode steps down when sustained FPS < 30 (see frame()).
   */
  private applyQuality(): void {
    if (this.save.quality === 'low') this.qualityLevel = Math.max(this.qualityLevel, 2);
    if (this.save.quality === 'high') this.qualityLevel = 0;
    const dprCaps = [2, 1.5, 1.25, 1];
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, dprCaps[this.qualityLevel]));
    const shadowSizes = [2048, 2048, 1024, 1024];
    const size = shadowSizes[this.qualityLevel];
    if (this.sun.shadow.mapSize.x !== size) {
      this.sun.shadow.mapSize.set(size, size);
      if (this.sun.shadow.map) {
        this.sun.shadow.map.dispose();
        this.sun.shadow.map = null;
      }
    }
    this.sun.castShadow = this.qualityLevel < 3;
    this.resize();
  }

  /* ----------------------------- Tutorial ----------------------------- */

  private buildBeacon(): void {
    this.beaconRing = new THREE.Mesh(
      new THREE.RingGeometry(1.15, 1.45, 36),
      new THREE.MeshBasicMaterial({
        color: 0xffd43b,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthTest: false,
      }),
    );
    this.beaconRing.rotation.x = -Math.PI / 2;
    this.beaconRing.renderOrder = 40;
    this.beaconArrow = new THREE.Mesh(
      new THREE.ConeGeometry(0.42, 0.95, 14),
      new THREE.MeshBasicMaterial({ color: 0xff9800, depthTest: false }),
    );
    this.beaconArrow.rotation.x = Math.PI;
    this.beaconArrow.renderOrder = 41;
    this.scene.add(this.beaconRing, this.beaconArrow);
    this.lastPlayerPos.copy(this.player.group.position);
  }

  private tutorialTarget(): { x: number; z: number } {
    const step = TUTORIAL_STEPS[this.save.tutorialStep];
    const pos = this.player.group.position;
    if (!step) return { x: pos.x, z: pos.z };
    switch (step.target) {
      case 'wheat': return { x: -27, z: -18 };
      case 'truck': return { x: LAYOUT.tables.wheat.x, z: LAYOUT.tables.wheat.z };
      case 'cashPad': return this.cashPadPoint('wheat');
      case 'stall': return { x: LAYOUT.stall.x - 1.5, z: LAYOUT.stall.z };
      case 'coop': return { x: FIELDS.egg.pad!.x, z: FIELDS.egg.pad!.z };
      case 'forestGate': return { x: FOREST_LOTS[0].gate.x, z: FOREST_LOTS[0].gate.z };
      case 'forge': return { x: LAYOUT.forge.x, z: LAYOUT.forge.z + 1.8 };
      case 'corn': return { x: FIELDS.corn.pad!.x, z: FIELDS.corn.pad!.z };
      default: return { x: pos.x, z: pos.z };
    }
  }

  private tutorialStepDone(stepId: string): boolean {
    switch (stepId) {
      case 'move': return this.movedDistance > 3;
      case 'harvest': return this.carrying.wheat > 0 || this.counterStockTotal() > 0 || this.save.customersServed > 0;
      case 'fill': return this.carryingTotal() >= 5 || this.counterStockTotal() > 0 || this.save.customersServed > 0;
      case 'sell': return this.counterStockTotal() > 0 || this.save.customersServed > 0 || this.totalCashPile() > 0 || this.totalPendingCash() > 0;
      case 'cash': return this.save.money > 0 || this.save.totalEarned > 0;
      case 'upgrade': return Object.values(this.save.levels).some((level) => level > 0);
      case 'buyfield': return this.fieldUnlocked('egg');
      case 'forest':
        return this.save.resources.wood > 0 || this.save.lots[FOREST_LOTS[0].id] !== 'locked';
      case 'craft': return this.save.ownedWeapons.length > 1;
      case 'expand':
        return this.fieldUnlocked('corn') || this.save.placeables.length > 0;
      default: return true;
    }
  }

  private seenHintOnce(id: string, title: string, sub: string): void {
    if (this.save.seenHints.includes(id)) return;
    this.save.seenHints.push(id);
    this.ui.showBanner(title, sub);
    this.persist();
  }

  private updateTutorial(deltaSec: number): void {
    const pos = this.player.group.position;
    this.movedDistance += Math.hypot(pos.x - this.lastPlayerPos.x, pos.z - this.lastPlayerPos.z);
    this.lastPlayerPos.copy(pos);

    // First-time contextual hints (after / alongside the quest chain).
    if (this.carryingTotal() >= this.capacity()) {
      this.seenHintOnce('backpack-full', '🎒 Backpack full!', 'Unload at the matching table by its field gate — each product has its own table, no customer needed.');
    }

    if (this.save.tutorialDone) {
      this.beaconRing.visible = false;
      this.beaconArrow.visible = false;
      return;
    }
    let advanced = false;
    while (
      this.save.tutorialStep < TUTORIAL_STEPS.length &&
      this.tutorialStepDone(TUTORIAL_STEPS[this.save.tutorialStep].id)
    ) {
      this.save.tutorialStep += 1;
      advanced = true;
    }
    if (this.save.tutorialStep >= TUTORIAL_STEPS.length) {
      this.save.tutorialDone = true;
      advanced = true;
    }
    if (advanced) {
      this.audio.upgrade();
      this.persist();
      this.refreshUi();
    }
    const target = this.tutorialTarget();
    const t = performance.now() / 1000;
    this.beaconRing.visible = true;
    this.beaconArrow.visible = true;
    this.beaconRing.position.set(target.x, 0.09, target.z);
    const pulse = 1 + Math.sin(t * 4) * 0.13;
    this.beaconRing.scale.set(pulse, pulse, 1);
    this.beaconArrow.position.set(target.x, 3.1 + Math.abs(Math.sin(t * 3.2)) * 0.55, target.z);
    void deltaSec;
  }

  /** Diagnostics only: advance customer/selling/gauge logic in fixed
   *  steps without rendering. Not used by gameplay. */
  private debugStep(seconds: number): void {
    const stepSec = 0.05;
    for (let t = 0; t < seconds && !this.gameOver; t += stepSec) {
      this.updateEggs(stepSec * 1000);
      this.updateProducers(stepSec * 1000);
      this.updateSelling(stepSec * 1000);
      this.updateCustomers(stepSec);
      this.updateHelpers(stepSec);
      this.updateWheat(stepSec);
      this.updateAngryGauge(stepSec);
      this.spawnTimerMs -= stepSec * 1000;
      if (this.spawnTimerMs <= 0) {
        this.spawnCustomer();
        this.spawnTimerMs =
          TUNING.customers.spawnIntervalMs / patienceMultiplierFor(this.placeableCounts());
      }
    }
  }

  /* ----------------------------- Loop ----------------------------- */

  private frame(): void {
    this.audio.update();
    const rawDelta = this.clock.getDelta();
    const deltaSec = Math.min(rawDelta, 0.05);
    if (rawDelta > 0) {
      const fps = 1 / Math.max(rawDelta, 1 / 240);
      this.fpsEma = this.fpsEma * 0.95 + Math.min(fps, 120) * 0.05;
      this.qualityTimerMs += deltaSec * 1000;
      if (this.qualityTimerMs > 2000) {
        this.qualityTimerMs = 0;
        if (this.save.quality === 'auto' && this.fpsEma < 30 && this.qualityLevel < 3) {
          this.qualityLevel += 1;
          this.applyQuality();
        }
      }
    }
    if (!this.paused && !this.gameOver && !this.visibilityPaused) {
      this.updatePlayer(deltaSec);
      this.updateWheat(deltaSec);
      this.updateEggs(deltaSec * 1000);
      this.updateProducers(deltaSec * 1000);
      this.updateSelling(deltaSec * 1000);
      this.updateCashCollection();
      this.updateCustomers(deltaSec);
      this.updateHelpers(deltaSec);
      this.updateAngryGauge(deltaSec);
      this.updateFieldPurchases(deltaSec * 1000);
      this.updatePlaceables(deltaSec * 1000);
      this.updateForest(deltaSec);

      this.spawnTimerMs -= deltaSec * 1000;
      if (this.spawnTimerMs <= 0) {
        this.spawnCustomer();
        this.spawnTimerMs = TUNING.customers.spawnIntervalMs / patienceMultiplierFor(this.placeableCounts());
      }
      this.updateDeadlock(deltaSec * 1000);
      this.updateTutorial(deltaSec);
      this.hintTimerMs -= deltaSec * 1000;
      if (this.hintTimerMs <= 0) {
        this.updateHint();
        this.hintTimerMs = 300;
      }
    }
    this.updateEffects(deltaSec);
    this.updateCamera(deltaSec);
    this.renderer.render(this.scene, this.camera);
  }
}
