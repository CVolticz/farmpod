import * as THREE from 'three';
import {
  LEVELS,
  PRODUCTS,
  TUNING,
  levelDefFor,
  levelForXp,
  UPGRADES,
  capacityFor,
  harvestRadiusFor,
  priceFor,
  regrowSecFor,
  speedFor,
  upgradeCost,
  type ProductId,
  type UpgradeId,
} from '../config';
import { clearSave, defaultSave, loadSave, storeSave, type JoystickSide, type SaveState } from '../save';
import { BlipAudio } from '../audio';
import { isBackpackDeadlocked } from '../deadlock';
import { GameUi } from '../ui';
import {
  CUSTOMER_PALETTES,
  animatePerson,
  createBarn,
  createCashBundle,
  createChicken,
  createCow,
  createCoop,
  createCrate,
  createFence,
  createItem,
  createPerson,
  createPine,
  createStall,
  createTree,
  createTruck,
  faceDirection,
  mat,
  type Person,
} from './models';
import { Bubble, createFloatText, disposeSprite } from './sprites';

/* ------------------------------ Layout (world units, XZ plane) ------------------------------ */

const LAYOUT = {
  playerStart: new THREE.Vector3(1.6, 0, 2.5),
  field: { minX: -8.1, maxX: 0.9, minZ: -13.5, maxZ: -3.6, step: 0.9 },
  barn: { x: 6.6, z: -12.2 },
  coop: { x: 7.6, z: -5.2 },
  eggCrate: { x: 5.7, z: -3.3 },
  truck: { x: 6.4, z: 8.5 },
  sellZone: { x: 3.1, z: 8.5, radius: 2.0 },
  cashPad: { x: 0.7, z: 11.8 },
  stall: { x: 8.1, z: 13.2 },
  orchard: { x: -13.6, z: 2.0 },
  appleCrate: { x: -11.7, z: 2.0 },
  pasture: { x: -13.6, z: 11.0 },
  milkCrate: { x: -11.7, z: 11.0 },
  pumpkinPatch: { x: -4.0, z: 19.6 },
  pumpkinCrate: { x: -0.8, z: 19.6 },
  queueSlots: [
    { x: 5.9, z: 12.1 },
    { x: 4.0, z: 13.9 },
    { x: 2.2, z: 15.4 },
    { x: 0.4, z: 16.8 },
  ],
  bounds: { minX: -11, maxX: 11, minZ: -16, maxZ: 17 },
  // ~54° elevation, pulled back a little so the truck, queue, cash pad,
  // and the area behind the open stall counter stay in view.
  cameraOffset: new THREE.Vector3(5.2, 21.5, 15.2),
};

interface Rect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

// Collision footprints are deliberately inset from the visuals so the
// farmer slides past buildings instead of snagging on corners. Decorative
// perimeter trees/pines have no colliders at all.
const COLLIDERS: Rect[] = [
  { minX: 4.4, maxX: 8.9, minZ: -14.0, maxZ: -10.5 }, // barn
  { minX: 6.4, maxX: 8.9, minZ: -6.2, maxZ: -4.3 }, // coop
  { minX: 5.3, maxX: 6.1, minZ: -3.7, maxZ: -2.9 }, // egg crate
  { minX: 4.5, maxX: 8.4, minZ: 7.7, maxZ: 9.3 }, // truck
  { minX: 7.0, maxX: 9.2, minZ: 12.5, maxZ: 13.9 }, // stall
  { minX: -15.4, maxX: -12.5, minZ: -0.3, maxZ: 4.3 }, // orchard trees (crate at east edge stays reachable)
  { minX: -15.4, maxX: -12.6, minZ: 9.2, maxZ: 13.0 }, // cows
  { minX: -12.1, maxX: -11.3, minZ: 1.6, maxZ: 2.4 }, // apple crate
  { minX: -12.1, maxX: -11.3, minZ: 10.6, maxZ: 11.4 }, // milk crate
  { minX: -1.2, maxX: -0.4, minZ: 19.2, maxZ: 20.0 }, // pumpkin crate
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
  state: CustomerState;
  bubble: Bubble;
  exit: THREE.Vector3;
}

type EffectPoolKey = ProductId | 'bill' | 'bundle' | 'none';

interface DropEffect {
  kind: 'item' | 'sell' | 'cashDeploy' | 'cashCollect';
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
  x: number;
  z: number;
  stock: number;
  timerMs: number;
  produceMs: number;
  stockCap: number;
  bubble: Bubble;
  lockGroup: THREE.Group;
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

  private player: Person;
  private playerVelocity = new THREE.Vector3();
  private stackGroup = new THREE.Group();
  private stackPop = 0;
  private carrying: Record<ProductId, number> = { wheat: 0, egg: 0, apple: 0, milk: 0, pumpkin: 0 };
  private carryingOrder: ProductId[] = [];

  private tiles: WheatTile[] = [];
  private stalkMesh!: THREE.InstancedMesh;
  private headMesh!: THREE.InstancedMesh;
  private stalkOffsets: { dx: number; dz: number; tilt: number; scale: number }[] = [];
  private harvestPopupCount = 0;
  private harvestPopupTimer = 0;

  private producers: Producer[] = [];
  private fenceGroup = new THREE.Group();
  private eggStock = 0;
  private eggTimerMs = 0;
  private eggBubble!: Bubble;
  private coopLock!: THREE.Group;
  private coopSign!: Bubble;

  private customers: Customer[] = [];
  private spawnTimerMs = 0;
  private spawnFromLeft = true;
  private sellTimerMs = 0;
  private pickupTimerMs = 0;
  private pendingCash = 0;
  private cashPileValue = 0;
  private cashPileGroup = new THREE.Group();
  private truckBed = new THREE.Vector3();

  private effects: DropEffect[] = [];
  private floatTexts: FloatText[] = [];
  private bursts: BurstDot[] = [];
  private activeCashBundles: THREE.Group[] = [];
  // Reused effect objects/geometries — harvesting and cash streams should
  // not allocate new meshes every frame or every pickup.
  private itemPools: Record<ProductId, THREE.Group[]> = {
    wheat: [],
    egg: [],
    apple: [],
    milk: [],
    pumpkin: [],
  };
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

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 120);
    this.scene.background = new THREE.Color(0x9fd9f6);
    this.scene.fog = new THREE.Fog(0x9fd9f6, 42, 85);

    this.buildLights();
    this.buildWorld();
    this.buildWheatField();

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
      onRestart: () => this.restartRun(),
      onToggleMute: () => this.toggleMute(),
      onJoystickSideChange: (side) => this.setJoystickSide(side),
      onPanelToggle: (open) => {
        this.paused = open;
        if (open) this.cancelJoystick();
      },
    });

    this.applyLevelUnlocks(false);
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
    this.sun.shadow.camera.left = -17;
    this.sun.shadow.camera.right = 17;
    this.sun.shadow.camera.top = 17;
    this.sun.shadow.camera.bottom = -17;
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
    // Grass + dirt paths + field soil.
    this.groundPlane(56, 66, 0x79c94f, -2, 3);
    // Wide walking lanes at organic angles — nothing here is a rigid grid.
    this.groundPlane(3.6, 38, 0xe3c184, 2.3, 0, 0.015, 0.045);
    this.groundPlane(25, 3.6, 0xe3c184, 0, 8.5, 0.015, -0.035);
    this.groundPlane(25, 3.4, 0xdfbd7c, 0, -1.4, 0.012, 0.05);
    this.groundPlane(17, 3.2, 0xe3c184, -7.5, 6.5, 0.012, -0.09); // path to west plots
    this.groundPlane(3.2, 13, 0xe3c184, -0.8, 16.5, 0.012, 0.07); // path to pumpkin patch
    const field = LAYOUT.field;
    this.groundPlane(
      field.maxX - field.minX + 1.6,
      field.maxZ - field.minZ + 1.6,
      0xa06a35,
      (field.minX + field.maxX) / 2,
      (field.minZ + field.maxZ) / 2,
      0.02,
      -0.055,
    );
    // Grass patches.
    let seed = 1234;
    const rand = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    for (let i = 0; i < 22; i++) {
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
      patch.position.set(-17 + rand() * 30, 0.008, -17 + rand() * 42);
      patch.receiveShadow = true;
      this.scene.add(patch);
    }

    // Sell-zone marker + cash pad.
    const sellRing = new THREE.Mesh(
      new THREE.RingGeometry(LAYOUT.sellZone.radius - 0.14, LAYOUT.sellZone.radius, 40),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, side: THREE.DoubleSide }),
    );
    sellRing.rotation.x = -Math.PI / 2;
    sellRing.position.set(LAYOUT.sellZone.x, 0.04, LAYOUT.sellZone.z);
    this.scene.add(sellRing);

    const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 0.09, 28), mat(0x2b8a3e));
    pad.position.set(LAYOUT.cashPad.x, 0.045, LAYOUT.cashPad.z);
    pad.receiveShadow = true;
    const padRing = new THREE.Mesh(
      new THREE.RingGeometry(0.82, 0.98, 28),
      new THREE.MeshBasicMaterial({ color: 0xffd43b, side: THREE.DoubleSide }),
    );
    padRing.rotation.x = -Math.PI / 2;
    padRing.position.set(LAYOUT.cashPad.x, 0.1, LAYOUT.cashPad.z);
    this.cashPileGroup.position.set(LAYOUT.cashPad.x, 0.1, LAYOUT.cashPad.z);
    this.scene.add(pad, padRing, this.cashPileGroup);

    // Buildings & props.
    const barn = createBarn();
    barn.position.set(LAYOUT.barn.x, 0, LAYOUT.barn.z);
    barn.rotation.y = -0.22;
    this.scene.add(barn);

    const coop = createCoop();
    coop.position.set(LAYOUT.coop.x, 0, LAYOUT.coop.z);
    coop.rotation.y = -0.35;
    this.scene.add(coop);
    for (const [x, z, rot] of [[9.6, -3.4, 0.7], [9.9, -6.4, -2.2], [4.9, -6.9, 2.4]] as const) {
      const chicken = createChicken();
      chicken.position.set(x, 0, z);
      chicken.rotation.y = rot;
      this.scene.add(chicken);
    }
    const crate = createCrate('egg');
    crate.position.set(LAYOUT.eggCrate.x, 0, LAYOUT.eggCrate.z);
    crate.rotation.y = 0.4;
    this.scene.add(crate);

    // Coop lock overlay + sign (hidden once unlocked).
    this.coopLock = new THREE.Group();
    const shade = new THREE.Mesh(
      new THREE.BoxGeometry(4.6, 3.6, 3.6),
      new THREE.MeshStandardMaterial({ color: 0x2e4a1e, transparent: true, opacity: 0.42 }),
    );
    shade.position.set(LAYOUT.coop.x, 1.8, LAYOUT.coop.z);
    this.coopLock.add(shade);
    this.coopSign = new Bubble('#fff8e7', '#5d4037', 1.25);
    this.coopSign.setText('🔒 Lv 2 🥚');
    this.coopSign.sprite.position.set(LAYOUT.coop.x, 4.5, LAYOUT.coop.z);
    this.coopLock.add(this.coopSign.sprite);
    this.coopLock.visible = !this.coopUnlocked();
    this.scene.add(this.coopLock);

    this.eggBubble = new Bubble('#29b6f6', '#ffffff', 0.95);
    this.eggBubble.sprite.position.set(LAYOUT.eggCrate.x, 2.35, LAYOUT.eggCrate.z);
    this.eggBubble.sprite.visible = this.coopUnlocked();
    this.scene.add(this.eggBubble.sprite);
    if (this.coopUnlocked()) this.eggStock = 3;
    this.refreshEggBubble();

    const { group: truck, bedAnchor } = createTruck();
    truck.position.set(LAYOUT.truck.x, 0, LAYOUT.truck.z);
    truck.rotation.y = Math.PI / 2; // bed faces west, toward the player
    this.scene.add(truck);
    this.truckBed = bedAnchor.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
    this.truckBed.add(new THREE.Vector3(LAYOUT.truck.x, 0, LAYOUT.truck.z));

    const stall = createStall();
    stall.position.set(LAYOUT.stall.x, 0, LAYOUT.stall.z);
    stall.rotation.y = -0.45;
    this.scene.add(stall);

    // Trees, pines, fences.
    // Decorative trees live on the perimeter, out of the walking lanes.
    const treePositions: [number, number, number, number][] = [
      [-10.6, -15.2, 1.1, 0.6], [10.8, -15.6, 1.2, 2.1], [-10.8, 6.5, 1.0, 1.3], [11.2, 1.2, 1.05, 4.0],
    ];
    for (const [x, z, s, rot] of treePositions) {
      const tree = createTree(s);
      tree.position.set(x, 0, z);
      tree.rotation.y = rot;
      this.scene.add(tree);
    }
    for (const [x, z, s, rot] of [[-10.9, 15.8, 1.1, 0.9], [11.3, 16.4, 1.15, 2.8]] as const) {
      const pine = createPine(s);
      pine.position.set(x, 0, z);
      pine.rotation.y = rot;
      this.scene.add(pine);
    }
    this.buildExpansionPlots();
    this.scene.add(this.fenceGroup);
    this.rebuildFence();
  }

  private currentBounds() {
    return levelDefFor(this.save.level).bounds;
  }

  private rebuildFence(): void {
    for (const child of [...this.fenceGroup.children]) {
      child.traverse((obj) => {
        if (obj instanceof THREE.Mesh) obj.geometry.dispose();
      });
    }
    this.fenceGroup.clear();
    const b = this.currentBounds();
    const pad = 0.65;
    this.fenceGroup.add(createFence(b.minX - pad, b.minZ - pad, b.maxX + pad, b.minZ - pad));
    this.fenceGroup.add(createFence(b.minX - pad, b.maxZ + pad, b.maxX + pad, b.maxZ + pad));
    this.fenceGroup.add(createFence(b.minX - pad, b.minZ - pad, b.minX - pad, b.maxZ + pad));
    this.fenceGroup.add(createFence(b.maxX + pad, b.minZ - pad, b.maxX + pad, b.maxZ + pad));
  }

  private makePlotLock(
    centerX: number,
    centerZ: number,
    width: number,
    depth: number,
    label: string,
  ): THREE.Group {
    const lock = new THREE.Group();
    const shade = new THREE.Mesh(
      new THREE.BoxGeometry(width, 3.2, depth),
      new THREE.MeshStandardMaterial({ color: 0x2e4a1e, transparent: true, opacity: 0.38 }),
    );
    shade.position.set(centerX, 1.6, centerZ);
    lock.add(shade);
    const minX = centerX - width / 2;
    const maxX = centerX + width / 2;
    const minZ = centerZ - depth / 2;
    const maxZ = centerZ + depth / 2;
    lock.add(createFence(minX, minZ, maxX, minZ));
    lock.add(createFence(minX, maxZ, maxX, maxZ));
    lock.add(createFence(minX, minZ, minX, maxZ));
    lock.add(createFence(maxX, minZ, maxX, maxZ));
    const sign = new Bubble('#fff8e7', '#5d4037', 1.35);
    sign.setText(label);
    sign.sprite.position.set(centerX, 4.1, centerZ);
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
    crate.rotation.y = { wheat: 0, egg: 0.4, apple: -0.35, milk: 0.55, pumpkin: -0.5 }[product];
    this.scene.add(crate);
    const bubble = new Bubble('#29b6f6', '#ffffff', 0.95);
    bubble.sprite.position.set(cratePos.x, 2.35, cratePos.z);
    bubble.sprite.visible = false;
    this.scene.add(bubble.sprite);
    const producer: Producer = {
      product,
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

  private refreshProducerBubble(producer: Producer): void {
    const def = PRODUCTS[producer.product];
    const full = producer.stock >= producer.stockCap;
    producer.bubble.setText(`${def.icon} ${producer.stock}${full ? ' MAX' : ''}`);
  }

  private buildExpansionPlots(): void {
    // Lv 3 — apple orchard (west).
    this.groundPlane(5.6, 7.6, 0x8fbf4d, LAYOUT.orchard.x, LAYOUT.orchard.z, 0.018, 0.1);
    for (const [x, z, scale, rot] of [
      [-14.9, -0.5, 1.05, 0.7],
      [-12.8, 0.6, 0.95, 2.4],
      [-14.5, 2.6, 1.1, 4.1],
      [-13.4, 4.6, 0.95, 1.6],
    ] as const) {
      const tree = createTree(scale);
      tree.position.set(x, 0, z);
      tree.rotation.y = rot;
      this.scene.add(tree);
    }
    const orchardLock = this.makePlotLock(LAYOUT.orchard.x, LAYOUT.orchard.z, 5.8, 7.8, '🔒 Lv 3 🍎');
    this.addProducer('apple', LAYOUT.appleCrate, 3200, 8, orchardLock);

    // Lv 4 — cow pasture (southwest).
    this.groundPlane(5.6, 7.2, 0x74b944, LAYOUT.pasture.x, LAYOUT.pasture.z, 0.018, -0.08);
    for (const [x, z, rot] of [
      [-14.4, 9.6, 0.5],
      [-13.1, 11.8, -0.7],
      [-14.7, 12.9, 2.4],
    ] as const) {
      const cow = createCow();
      cow.position.set(x, 0, z);
      cow.rotation.y = rot;
      this.scene.add(cow);
    }
    const pastureLock = this.makePlotLock(LAYOUT.pasture.x, LAYOUT.pasture.z, 5.8, 7.4, '🔒 Lv 4 🥛');
    this.addProducer('milk', LAYOUT.milkCrate, 4200, 7, pastureLock);

    // Lv 5 — pumpkin patch (south).
    this.groundPlane(9.5, 5.2, 0x8a5a33, LAYOUT.pumpkinPatch.x, LAYOUT.pumpkinPatch.z, 0.02, 0.06);
    let seed = 777;
    const rand = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    for (let i = 0; i < 11; i++) {
      const pumpkin = createItem('pumpkin');
      pumpkin.position.set(
        LAYOUT.pumpkinPatch.x - 3.8 + rand() * 6.4,
        0.3,
        LAYOUT.pumpkinPatch.z - 1.9 + rand() * 3.8,
      );
      pumpkin.scale.setScalar(1.15 + rand() * 0.7);
      pumpkin.rotation.y = rand() * Math.PI;
      this.scene.add(pumpkin);
      const vine = new THREE.Mesh(new THREE.CircleGeometry(0.55 + rand() * 0.4, 12), mat(0x558b2f));
      vine.rotation.x = -Math.PI / 2;
      vine.position.set(pumpkin.position.x + 0.45, 0.045, pumpkin.position.z + 0.25);
      vine.receiveShadow = true;
      this.scene.add(vine);
    }
    const pumpkinLock = this.makePlotLock(
      LAYOUT.pumpkinPatch.x,
      LAYOUT.pumpkinPatch.z,
      9.7,
      5.4,
      '🔒 Lv 5 🎃',
    );
    this.addProducer('pumpkin', LAYOUT.pumpkinCrate, 5200, 6, pumpkinLock);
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
    this.stalkMesh.castShadow = true;
    this.headMesh.castShadow = true;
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
    return this.save.level >= 2 || this.save.levels.coop > 0;
  }

  private applyLevelUnlocks(showBanner: boolean): void {
    if (this.save.level >= 2) this.save.levels.coop = 1;
    this.rebuildFence();
    if (this.coopLock) this.coopLock.visible = !this.coopUnlocked();
    if (this.eggBubble) {
      this.eggBubble.sprite.visible = this.coopUnlocked();
      if (this.coopUnlocked() && this.eggStock === 0) this.eggStock = 3;
      this.refreshEggBubble();
    }
    for (const producer of this.producers) {
      const unlocked = this.save.level >= PRODUCTS[producer.product].unlockLevel;
      producer.lockGroup.visible = !unlocked;
      producer.bubble.sprite.visible = unlocked;
      if (unlocked && producer.stock === 0) producer.stock = 3;
      this.refreshProducerBubble(producer);
    }
    if (showBanner) {
      const def = levelDefFor(this.save.level);
      this.ui.showLevelBanner(def.level, def.title, def.unlockLabel);
      const pos = this.player.group.position.clone();
      pos.y = 2.4;
      this.burst(pos, 0xffd43b, 22, 1.15);
    }
  }

  private addXp(amount: number): void {
    if (amount <= 0) return;
    this.save.xp += amount;
    const newLevel = levelForXp(this.save.xp);
    if (newLevel > this.save.level) {
      this.save.level = newLevel;
      this.audio.upgrade();
      this.applyLevelUnlocks(true);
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

  private frontCustomer(): Customer | undefined {
    return this.customers.find((c) => c.state !== 'leaving');
  }

  private refreshUi(): void {
    this.ui.update({
      money: this.save.money,
      carrying: { ...this.carrying },
      capacity: this.capacity(),
      levels: { ...this.save.levels },
      muted: this.save.muted,
      joystickSide: this.save.joystickSide,
      level: this.save.level,
      xp: this.save.xp,
      xpCurrentLevel: levelDefFor(this.save.level).xpRequired,
      xpNextLevel: LEVELS[this.save.level]?.xpRequired ?? null,
      customersServed: this.save.customersServed,
    });
  }

  private persist(): void {
    storeSave(this.save);
  }

  private refreshEggBubble(): void {
    const full = this.eggStock >= TUNING.eggs.stockCap;
    this.eggBubble.setText(`🥚 ${this.eggStock}${full ? ' MAX' : ''}`);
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
    if (poolKey === 'wheat' || poolKey === 'egg') {
      this.releaseItem(object as THREE.Group);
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

  private rebuildStack(): void {
    for (const child of [...this.stackGroup.children]) {
      this.releaseItem(child as THREE.Group);
    }
    this.stackGroup.clear();
    const count = this.carryingOrder.length;
    if (count === 0) return;
    const shown = Math.min(count, 30);
    const spacing = Math.min(0.36, 8.6 / shown);
    for (let i = 0; i < shown; i++) {
      const item = this.acquireItem(this.carryingOrder[i]);
      item.position.set(0, i * spacing, 0);
      item.rotation.y = (i % 4) * 0.35;
      this.stackGroup.add(item);
    }
    this.stackPop = 1;
  }

  private addToStack(product: ProductId): void {
    this.carrying[product] += 1;
    this.carryingOrder.push(product);
    this.rebuildStack();
    this.refreshUi();
  }

  private removeFromStack(product: ProductId): void {
    this.carrying[product] -= 1;
    const index = this.carryingOrder.lastIndexOf(product);
    if (index >= 0) this.carryingOrder.splice(index, 1);
    this.rebuildStack();
    this.refreshUi();
  }

  private floatText(position: THREE.Vector3, message: string, color = '#2b8a3e'): void {
    const sprite = createFloatText(message, color);
    sprite.position.copy(position);
    this.scene.add(sprite);
    this.floatTexts.push({ sprite, t: 0 });
  }

  private dropItem(
    product: ProductId,
    from: THREE.Vector3,
    to: THREE.Vector3,
    delay = 0,
    arcHeight = 0.85,
    kind: DropEffect['kind'] = 'item',
  ): void {
    this.spawnDrop(this.acquireItem(product), from, to, {
      kind,
      duration: 0.52,
      delay,
      spin: 5.5,
      arcHeight,
      poolKey: product,
    });
  }

  private burst(position: THREE.Vector3, color: number, count = 16, power = 1): void {
    for (let i = 0; i < count; i++) {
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
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.35;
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

  /* ----------------------------- Customers ----------------------------- */

  private pickOrder(): { product: ProductId; qty: number } {
    const available = Object.values(PRODUCTS).filter(
      (p) => this.save.level >= p.unlockLevel && (p.id !== 'egg' || this.coopUnlocked()),
    );
    const totalWeight = available.reduce((sum, p) => sum + p.orderWeight, 0);
    let roll = Math.random() * totalWeight;
    let chosen = available[0];
    for (const product of available) {
      roll -= product.orderWeight;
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
    if (active >= TUNING.customers.maxQueue) return;

    const { product, qty } = this.pickOrder();
    const palette = CUSTOMER_PALETTES[Math.floor(Math.random() * CUSTOMER_PALETTES.length)];
    const person = createPerson(palette);
    const fromLeft = this.spawnFromLeft;
    this.spawnFromLeft = !this.spawnFromLeft;
    const bounds = this.currentBounds();
    person.group.position.set(
      fromLeft ? bounds.minX - 1.5 : bounds.maxX + 1.5,
      0,
      fromLeft ? 14.5 : 11,
    );
    person.facing = fromLeft ? Math.PI / 2 : -Math.PI / 2;
    person.group.rotation.y = person.facing;

    const bubble = new Bubble('#ffffff', '#4e342e', 0.92);
    bubble.sprite.position.set(0, 3.05, 0);
    bubble.setText(`${PRODUCTS[product].icon} ×${qty}`, 1);
    person.group.add(bubble.sprite);
    this.scene.add(person.group);

    this.customers.push({
      person,
      product,
      remaining: qty,
      patienceMs: TUNING.customers.patienceMs,
      state: 'entering',
      bubble,
      exit: new THREE.Vector3(
        fromLeft ? bounds.maxX + 1.5 : bounds.minX - 1.5,
        0,
        fromLeft ? 11 : 15,
      ),
    });
  }

  private sendCustomerAway(customer: Customer, happy: boolean): void {
    customer.state = 'leaving';
    customer.bubble.setText(happy ? '😍' : '💢');
    if (happy) {
      this.audio.served();
      const pos = customer.person.group.position.clone();
      pos.y = 2.1;
      this.burst(pos, 0xffd43b);
    } else {
      this.audio.leave();
    }
    // Any partially-paid order still pays out to the cash pile.
    if (this.pendingCash > 0) {
      this.addToCashPile(this.pendingCash);
      this.pendingCash = 0;
    }
  }

  private movePersonToward(person: Person, targetX: number, targetZ: number, deltaSec: number): boolean {
    const pos = person.group.position;
    const dx = targetX - pos.x;
    const dz = targetZ - pos.z;
    const dist = Math.hypot(dx, dz);
    const step = TUNING.customers.walkSpeed * deltaSec;
    if (dist <= Math.max(step, 0.05)) {
      pos.x = targetX;
      pos.z = targetZ;
      animatePerson(person, 0, deltaSec);
      return true;
    }
    pos.x += (dx / dist) * step;
    pos.z += (dz / dist) * step;
    faceDirection(person, dx, dz, deltaSec);
    animatePerson(person, 0.75, deltaSec);
    return false;
  }

  private updateCustomers(deltaSec: number): void {
    const queue = this.customers.filter((c) => c.state !== 'leaving');
    queue.forEach((customer, index) => {
      const slot = LAYOUT.queueSlots[Math.min(index, LAYOUT.queueSlots.length - 1)];
      const arrived = this.movePersonToward(customer.person, slot.x, slot.z, deltaSec);
      if (arrived) {
        customer.state = 'waiting';
        // Face the truck while waiting at the front.
        if (index === 0) faceDirection(customer.person, 1, -0.4, deltaSec);
      }
      if (customer.state === 'waiting') {
        customer.patienceMs -= deltaSec * 1000;
        const ratio = customer.patienceMs / TUNING.customers.patienceMs;
        customer.bubble.setText(
          `${PRODUCTS[customer.product].icon} ×${customer.remaining}`,
          Math.max(0, ratio),
        );
        if (customer.patienceMs <= 0) this.sendCustomerAway(customer, false);
      }
    });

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

  /* ----------------------------- Economy ----------------------------- */

  private updateWheat(deltaSec: number): void {
    const regrowSec = regrowSecFor(this.save.levels);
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
        if (dropIndex < 10 && this.effects.length < 30) {
          this.dropItem(
            'wheat',
            new THREE.Vector3(tile.x, 0.55, tile.z),
            new THREE.Vector3(pos.x, 2.05 + Math.min(this.carryingTotal(), 12) * 0.1, pos.z),
            dropIndex * 0.035,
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
    if (this.eggStock < TUNING.eggs.stockCap) {
      this.eggTimerMs += deltaMs;
      while (this.eggTimerMs >= TUNING.eggs.produceMs && this.eggStock < TUNING.eggs.stockCap) {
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
    this.eggStock -= 1;
    this.pickupTimerMs = TUNING.eggs.pickupTickMs;
    this.audio.pickup();
    this.dropItem(
      'egg',
      new THREE.Vector3(LAYOUT.eggCrate.x, 1.1, LAYOUT.eggCrate.z),
      new THREE.Vector3(pos.x, 2.2, pos.z),
      0,
      0.95,
    );
    this.addToStack('egg');
    this.refreshEggBubble();
  }

  private updateProducers(deltaMs: number): void {
    for (const producer of this.producers) {
      if (this.save.level < PRODUCTS[producer.product].unlockLevel) continue;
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
        this.save.level >= PRODUCTS[candidate.product].unlockLevel &&
        candidate.stock > 0 &&
        Math.hypot(pos.x - candidate.x, pos.z - candidate.z) <= TUNING.eggs.pickupRadius,
    );
    if (!producer) return;
    producer.stock -= 1;
    this.pickupTimerMs = TUNING.eggs.pickupTickMs;
    this.audio.pickup();
    this.dropItem(
      producer.product,
      new THREE.Vector3(producer.x, 1.1, producer.z),
      new THREE.Vector3(pos.x, 2.2, pos.z),
      0,
      0.95,
    );
    this.addToStack(producer.product);
    this.refreshProducerBubble(producer);
  }

  private playerInSellZone(): boolean {
    const pos = this.player.group.position;
    return Math.hypot(pos.x - LAYOUT.sellZone.x, pos.z - LAYOUT.sellZone.z) <= LAYOUT.sellZone.radius;
  }

  private updateSelling(deltaMs: number): void {
    this.sellTimerMs -= deltaMs;
    if (this.sellTimerMs > 0 || !this.playerInSellZone()) return;
    const customer = this.frontCustomer();
    if (!customer || customer.state !== 'waiting' || customer.remaining <= 0) return;
    if (this.carrying[customer.product] <= 0) return;

    const def = PRODUCTS[customer.product];
    this.pendingCash += priceFor(def, this.save.levels);
    customer.remaining -= 1;
    customer.patienceMs = Math.min(
      TUNING.customers.patienceMs,
      customer.patienceMs + TUNING.customers.patienceMs * 0.2,
    );
    this.sellTimerMs = TUNING.selling.sellTickMs;
    this.audio.sell();

    const pos = this.player.group.position;
    const from = new THREE.Vector3(pos.x, 2.1 + this.carryingTotal() * 0.18, pos.z);
    this.dropItem(customer.product, from, this.truckBed.clone(), 0, 1.35, 'sell');
    this.removeFromStack(customer.product);
    this.addXp(TUNING.xp.perItemSold);
    customer.bubble.setText(
      customer.remaining > 0 ? `${def.icon} ×${customer.remaining}` : '😍',
      customer.patienceMs / TUNING.customers.patienceMs,
    );

    if (customer.remaining <= 0) {
      this.save.customersServed += 1;
      this.addXp(TUNING.xp.perOrderServed);
      this.sendCustomerAway(customer, true);
      this.refreshUi();
      this.persist();
    }
  }

  private addToCashPile(value: number): void {
    this.cashPileValue += value;
    this.deployCashBundles(value);
    const pos = new THREE.Vector3(LAYOUT.cashPad.x, 1.9, LAYOUT.cashPad.z);
    this.floatText(pos, `💰 $${this.cashPileValue}`, '#2b8a3e');
  }

  /** Completed orders deploy cash stacks onto the pad, staggered drop-ins. */
  private deployCashBundles(addedValue: number): void {
    const room = Math.max(0, 12 - this.activeCashBundles.length);
    const deployCount = Math.min(room, Math.max(1, Math.min(4, Math.ceil(addedValue / 14))));
    if (deployCount <= 0) {
      this.burst(new THREE.Vector3(LAYOUT.cashPad.x, 0.8, LAYOUT.cashPad.z), 0xffd43b, 8, 0.7);
      return;
    }
    for (let i = 0; i < deployCount; i++) {
      const index = this.activeCashBundles.length;
      const col = index % 3;
      const row = Math.floor(index / 3) % 2;
      const layer = Math.floor(index / 6);
      const target = new THREE.Vector3(
        LAYOUT.cashPad.x + (col - 1) * 0.68,
        0.14 + layer * 0.26,
        LAYOUT.cashPad.z + (row - 0.5) * 0.44,
      );
      const bundle = this.acquireBundle();
      bundle.rotation.y = (index % 3 - 1) * 0.16;
      this.activeCashBundles.push(bundle);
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
    if (this.cashPileValue <= 0) return;
    const pos = this.player.group.position;
    const dist = Math.hypot(pos.x - LAYOUT.cashPad.x, pos.z - LAYOUT.cashPad.z);
    if (dist > TUNING.selling.cashCollectRadius) return;

    const value = this.cashPileValue;
    this.cashPileValue = 0;
    this.audio.served();
    this.floatText(new THREE.Vector3(pos.x, 3.2, pos.z), `+$${value}`);
    this.burst(new THREE.Vector3(LAYOUT.cashPad.x, 0.7, LAYOUT.cashPad.z), 0x51cf66, 14, 0.9);

    // If bundles are still dropping in, cancel those effects so the same
    // object isn't driven by two animations at once.
    const bundleSet = new Set<THREE.Object3D>(this.activeCashBundles);
    for (let i = this.effects.length - 1; i >= 0; i--) {
      if (!bundleSet.has(this.effects[i].object)) continue;
      this.releaseShadow(this.effects[i].shadow);
      this.effects.splice(i, 1);
    }

    const bundles = [...this.activeCashBundles];
    this.activeCashBundles.length = 0;
    const visualCount = Math.max(bundles.length, Math.min(9, Math.max(6, Math.ceil(value / 10))));
    const target = this.hudMoneyWorldTarget();
    let remaining = value;
    for (let i = 0; i < visualCount; i++) {
      const isBundle = i < bundles.length;
      const object = isBundle ? bundles[i] : this.acquireBill();
      const from = object.position.clone();
      if (!isBundle) {
        from.set(
          LAYOUT.cashPad.x + Math.sin(i * 2.4) * 0.45,
          0.55 + (i % 3) * 0.16,
          LAYOUT.cashPad.z + Math.cos(i * 1.9) * 0.35,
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
    if (id === 'coop' && this.save.level < 2) {
      this.audio.denied();
      return;
    }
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

    if (id === 'coop') {
      this.coopLock.visible = false;
      this.eggBubble.sprite.visible = true;
      this.eggStock = Math.max(this.eggStock, 3);
      this.refreshEggBubble();
      this.floatText(new THREE.Vector3(LAYOUT.coop.x, 4.6, LAYOUT.coop.z), '🐔 Coop unlocked!', '#e65100');
    }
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

  private setJoystickSide(side: JoystickSide): void {
    this.save.joystickSide = side;
    this.cancelJoystick();
    this.persist();
    this.refreshUi();
    this.updateHint();
  }

  private restartRun(): void {
    const { joystickSide, muted } = this.save;
    clearSave();
    this.save = defaultSave();
    this.save.joystickSide = joystickSide;
    this.save.muted = muted;
    this.audio.muted = muted;
    this.gameOver = false;
    this.deadlockTimerMs = 0;
    this.ui.hideGameOver();
    this.cancelJoystick();
    this.carrying = { wheat: 0, egg: 0, apple: 0, milk: 0, pumpkin: 0 };
    this.carryingOrder = [];
    this.rebuildStack();
    for (const customer of this.customers) {
      this.scene.remove(customer.person.group);
      customer.bubble.dispose();
    }
    this.customers = [];
    this.pendingCash = 0;
    this.cashPileValue = 0;
    this.clearEffects();
    for (const bundle of this.activeCashBundles) this.releasePooledObject(bundle, 'bundle');
    this.activeCashBundles.length = 0;
    this.cashPileGroup.clear();
    this.eggStock = 0;
    for (const producer of this.producers) {
      producer.stock = 0;
      producer.timerMs = 0;
    }
    // Level/XP reset with the run; fence, plots, and coop re-lock.
    this.applyLevelUnlocks(false);
    for (const tile of this.tiles) {
      tile.growth = 1;
      this.writeTileInstances(tile);
    }
    this.stalkMesh.instanceMatrix.needsUpdate = true;
    this.headMesh.instanceMatrix.needsUpdate = true;
    this.player.group.position.copy(LAYOUT.playerStart);
    this.playerVelocity.set(0, 0, 0);
    this.spawnCustomer();
    this.persist();
    this.refreshUi();
    this.updateHint();
  }

  /* ----------------------------- Deadlock / game over ----------------------------- */

  private updateDeadlock(deltaMs: number): void {
    const deadlocked = isBackpackDeadlocked({
      carrying: this.carrying,
      capacity: this.capacity(),
      queuedProducts: this.customers
        .filter((c) => c.state !== 'leaving')
        .map((c) => c.product),
      cashOnPad: this.cashPileValue,
      pendingCash: this.pendingCash,
      money: this.save.money,
      levels: this.save.levels,
      customersWalkingIn: this.customers.some((c) => c.state !== 'waiting'),
      cashAnimating: this.effects.some(
        (e) => e.kind === 'cashDeploy' || e.kind === 'cashCollect',
      ),
      sellInProgress: this.effects.some((e) => e.kind === 'sell'),
    });
    if (!deadlocked) {
      this.deadlockTimerMs = 0;
      return;
    }
    // Grace period: the stuck condition must hold continuously, so a
    // customer arriving or cash landing can still rescue the run.
    this.deadlockTimerMs += deltaMs;
    if (this.deadlockTimerMs >= 2500) this.triggerGameOver();
  }

  private triggerGameOver(): void {
    if (this.gameOver) return;
    this.gameOver = true;
    this.deadlockTimerMs = 0;
    this.cancelJoystick();
    this.audio.leave();
    const goods = Object.values(PRODUCTS)
      .filter((product) => this.carrying[product.id] > 0)
      .map((product) => `${product.icon}×${this.carrying[product.id]}`)
      .join(' ');
    this.ui.showGameOver(
      `Your backpack is full (${goods}), but nobody in line wants those goods, ` +
        `there's no cash to collect, and you don't have enough money to expand.`,
      this.save.totalEarned,
      this.save.customersServed,
    );
    this.persist();
  }

  /* ----------------------------- Hint ----------------------------- */

  private updateHint(): void {
    const total = this.carryingTotal();
    const front = this.frontCustomer();
    let hint: string;
    if (this.cashPileValue > 0) {
      hint =
        total >= this.capacity()
          ? `🎒 BACKPACK FULL — collect the $${this.cashPileValue} cash pile!`
          : `💰 Walk over the cash pile to collect $${this.cashPileValue}!`;
    } else if (total >= this.capacity()) {
      const anySellable = this.customers.some(
        (c) => c.state !== 'leaving' && this.carrying[c.product] > 0,
      );
      hint = anySellable
        ? '🎒 BACKPACK FULL — take it to the red truck!'
        : '🎒 BACKPACK FULL — nobody in line wants these goods!';
    } else if (front && this.carrying[front.product] > 0 && !this.playerInSellZone()) {
      hint = `Take the ${PRODUCTS[front.product].icon} to the red truck`;
    } else if (front && front.product === 'egg' && this.carrying.egg === 0 && total > 0) {
      hint = 'Customer wants 🥚 — grab some by the coop!';
    } else if (total === 0) {
      hint = `Drag on the ${this.save.joystickSide} side to move · run through the 🌾 wheat to harvest`;
    } else if (this.playerInSellZone()) {
      hint = 'Loading the truck… 🚚';
    } else {
      hint = 'Harvest more 🌾, then sell at the truck';
    }
    this.ui.setHint(hint);
  }

  /* ----------------------------- Movement ----------------------------- */

  private collides(x: number, z: number): boolean {
    const r = TUNING.player.radius;
    return COLLIDERS.some(
      (rect) => x > rect.minX - r && x < rect.maxX + r && z > rect.minZ - r && z < rect.maxZ + r,
    );
  }

  private updatePlayer(deltaSec: number): void {
    const input = this.inputWorldVector();
    const speed = speedFor(this.save.levels);
    const desired = new THREE.Vector3(input.x * speed, 0, input.z * speed);
    this.playerVelocity.lerp(desired, Math.min(1, deltaSec * 10));

    const pos = this.player.group.position;
    const bounds = this.currentBounds();
    const nextX = THREE.MathUtils.clamp(
      pos.x + this.playerVelocity.x * deltaSec,
      bounds.minX,
      bounds.maxX,
    );
    if (!this.collides(nextX, pos.z)) pos.x = nextX;
    const nextZ = THREE.MathUtils.clamp(
      pos.z + this.playerVelocity.z * deltaSec,
      bounds.minZ,
      bounds.maxZ,
    );
    if (!this.collides(pos.x, nextZ)) pos.z = nextZ;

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
      float.sprite.position.y += deltaSec * 1.35;
      const material = float.sprite.material as THREE.SpriteMaterial;
      material.opacity = Math.max(0, 1 - float.t / 1.05);
      if (float.t >= 1.05) {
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

  /* ----------------------------- Loop ----------------------------- */

  private frame(): void {
    const deltaSec = Math.min(this.clock.getDelta(), 0.05);
    if (!this.paused && !this.gameOver) {
      this.updatePlayer(deltaSec);
      this.updateWheat(deltaSec);
      this.updateEggs(deltaSec * 1000);
      this.updateProducers(deltaSec * 1000);
      this.updateSelling(deltaSec * 1000);
      this.updateCashCollection();
      this.updateCustomers(deltaSec);

      this.spawnTimerMs -= deltaSec * 1000;
      if (this.spawnTimerMs <= 0) {
        this.spawnCustomer();
        this.spawnTimerMs = TUNING.customers.spawnIntervalMs;
      }
      this.updateDeadlock(deltaSec * 1000);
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
