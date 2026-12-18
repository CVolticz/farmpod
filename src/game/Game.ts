import * as THREE from 'three';
import {
  PRODUCTS,
  TUNING,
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
import { clearSave, defaultSave, loadSave, storeSave, type SaveState } from '../save';
import { BlipAudio } from '../audio';
import { GameUi } from '../ui';
import {
  CUSTOMER_PALETTES,
  animatePerson,
  createBarn,
  createCashPile,
  createChicken,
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
  cashPad: { x: 1.7, z: 11.1 },
  stall: { x: 8.1, z: 13.2 },
  queueSlots: [
    { x: 5.7, z: 12.3 },
    { x: 4.1, z: 13.8 },
    { x: 2.5, z: 15.2 },
    { x: 0.9, z: 16.4 },
  ],
  bounds: { minX: -10, maxX: 10, minZ: -15, maxZ: 15.8 },
  cameraOffset: new THREE.Vector3(5.0, 17.5, 15.2),
};

interface Rect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

const COLLIDERS: Rect[] = [
  { minX: 3.9, maxX: 9.4, minZ: -14.5, maxZ: -10.0 }, // barn
  { minX: 6.0, maxX: 9.2, minZ: -6.6, maxZ: -3.9 }, // coop
  { minX: 5.15, maxX: 6.25, minZ: -3.85, maxZ: -2.75 }, // egg crate
  { minX: 4.15, maxX: 8.75, minZ: 7.45, maxZ: 9.55 }, // truck
  { minX: 6.7, maxX: 9.5, minZ: 12.2, maxZ: 14.2 }, // stall
  { minX: -10.1, maxX: -8.9, minZ: -15.1, maxZ: -13.9 }, // tree
  { minX: 9.0, maxX: 10.2, minZ: -15.4, maxZ: -14.2 }, // tree
  { minX: -10.3, maxX: -9.1, minZ: 5.4, maxZ: 6.6 }, // tree
  { minX: 9.1, maxX: 10.3, minZ: 1.4, maxZ: 2.6 }, // tree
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

interface FlyItem {
  object: THREE.Object3D;
  from: THREE.Vector3;
  to: THREE.Vector3;
  t: number;
  duration: number;
  spin: number;
}

interface FloatText {
  sprite: THREE.Sprite;
  t: number;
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

  private player: Person;
  private playerVelocity = new THREE.Vector3();
  private stackGroup = new THREE.Group();
  private stackPop = 0;
  private carrying: Record<ProductId, number> = { wheat: 0, egg: 0 };
  private carryingOrder: ProductId[] = [];

  private tiles: WheatTile[] = [];
  private stalkMesh!: THREE.InstancedMesh;
  private headMesh!: THREE.InstancedMesh;
  private stalkOffsets: { dx: number; dz: number; tilt: number; scale: number }[] = [];
  private harvestPopupCount = 0;
  private harvestPopupTimer = 0;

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

  private flyItems: FlyItem[] = [];
  private floatTexts: FloatText[] = [];
  private bursts: BurstDot[] = [];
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
    this.buildInput();

    this.ui = new GameUi(uiRoot, {
      onBuy: (id) => this.buyUpgrade(id),
      onReset: () => this.resetGame(),
      onToggleMute: () => this.toggleMute(),
      onPanelToggle: (open) => {
        this.paused = open;
        if (open) this.cancelJoystick();
      },
    });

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

  private groundPlane(w: number, d: number, color: number, x: number, z: number, y = 0): THREE.Mesh {
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat(color));
    plane.rotation.x = -Math.PI / 2;
    plane.position.set(x, y, z);
    plane.receiveShadow = true;
    this.scene.add(plane);
    return plane;
  }

  private buildWorld(): void {
    // Grass + dirt paths + field soil.
    this.groundPlane(26, 40, 0x79c94f, 0, 0);
    this.groundPlane(2.7, 34, 0xe3c184, 2.3, 0, 0.015);
    this.groundPlane(21, 2.7, 0xe3c184, 0, 8.5, 0.015);
    this.groundPlane(21, 2.6, 0xdfbd7c, 0, -1.4, 0.012);
    const field = LAYOUT.field;
    this.groundPlane(
      field.maxX - field.minX + 1.6,
      field.maxZ - field.minZ + 1.6,
      0xa06a35,
      (field.minX + field.maxX) / 2,
      (field.minZ + field.maxZ) / 2,
      0.02,
    );
    // Grass patches.
    let seed = 1234;
    const rand = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    for (let i = 0; i < 46; i++) {
      const patch = new THREE.Mesh(
        new THREE.CircleGeometry(0.5 + rand() * 0.9, 14),
        new THREE.MeshStandardMaterial({
          color: i % 2 ? 0x6db844 : 0x8fd35f,
          transparent: true,
          opacity: 0.4,
          roughness: 1,
        }),
      );
      patch.rotation.x = -Math.PI / 2;
      patch.position.set(-11 + rand() * 22, 0.008, -16 + rand() * 34);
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
    for (const [x, z, rot] of [[6.1, -1.9, 0.7], [8.9, -2.6, -2.2], [5.2, -5.6, 2.4]] as const) {
      const chicken = createChicken();
      chicken.position.set(x, 0, z);
      chicken.rotation.y = rot;
      this.scene.add(chicken);
    }
    const crate = createCrate('egg');
    crate.position.set(LAYOUT.eggCrate.x, 0, LAYOUT.eggCrate.z);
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
    const coopCost = UPGRADES.find((u) => u.id === 'coop')?.baseCost ?? 300;
    this.coopSign.setText(`🔒 $${coopCost}`);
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
    const treePositions: [number, number, number][] = [
      [-9.5, -14.5, 1.1], [9.6, -14.8, 1.2], [-9.7, 6, 1.0], [9.7, 2, 1.05], [-4.5, 14.8, 0.95],
    ];
    for (const [x, z, s] of treePositions) {
      const tree = createTree(s);
      tree.position.set(x, 0, z);
      this.scene.add(tree);
    }
    for (const [x, z, s] of [[-9.8, 13, 1.1], [9.8, 15.6, 1.15], [3.4, -14.9, 0.95]] as const) {
      const pine = createPine(s);
      pine.position.set(x, 0, z);
      this.scene.add(pine);
    }
    this.scene.add(createFence(-10.6, -15.7, 10.6, -15.7));
    this.scene.add(createFence(-10.6, -15.7, -10.6, 3));
    this.scene.add(createFence(10.6, -15.7, 10.6, 5));
    this.scene.add(createFence(-10.6, 16.8, -2, 16.8));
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
        this.tiles.push({ x, z, growth: 1, instanceStart });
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
      this.joyPointerId = event.pointerId;
      this.joyOrigin = { x: event.clientX, y: event.clientY };
      this.joyVector = { x: 0, y: 0 };
      this.joyBase.style.display = 'block';
      this.joyKnob.style.display = 'block';
      this.joyBase.style.left = `${event.clientX}px`;
      this.joyBase.style.top = `${event.clientY}px`;
      this.joyKnob.style.left = `${event.clientX}px`;
      this.joyKnob.style.top = `${event.clientY}px`;
      canvas.setPointerCapture(event.pointerId);
    });

    canvas.addEventListener('pointermove', (event) => {
      if (event.pointerId !== this.joyPointerId) return;
      const dx = event.clientX - this.joyOrigin.x;
      const dy = event.clientY - this.joyOrigin.y;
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

  private cancelJoystick(): void {
    this.joyPointerId = null;
    this.joyVector = { x: 0, y: 0 };
    this.joyBase.style.display = 'none';
    this.joyKnob.style.display = 'none';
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
    return this.save.levels.coop > 0;
  }

  private carryingTotal(): number {
    return this.carrying.wheat + this.carrying.egg;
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

  private rebuildStack(): void {
    this.stackGroup.clear();
    const count = this.carryingOrder.length;
    if (count === 0) return;
    const shown = Math.min(count, 30);
    const spacing = Math.min(0.36, 8.6 / shown);
    for (let i = 0; i < shown; i++) {
      const item = createItem(this.carryingOrder[i]);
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

  private flyItem(product: ProductId, from: THREE.Vector3, to: THREE.Vector3): void {
    const object = createItem(product);
    object.position.copy(from);
    this.scene.add(object);
    this.flyItems.push({ object, from: from.clone(), to: to.clone(), t: 0, duration: 0.42, spin: 6 });
  }

  private burst(position: THREE.Vector3, color: number): void {
    for (let i = 0; i < 16; i++) {
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), mat(color));
      mesh.position.copy(position);
      const angle = (i / 16) * Math.PI * 2;
      const speed = 2 + Math.random() * 2;
      this.scene.add(mesh);
      this.bursts.push({
        mesh,
        velocity: new THREE.Vector3(Math.cos(angle) * speed, 3.4 + Math.random() * 1.6, Math.sin(angle) * speed),
        t: 0,
      });
    }
  }

  /* ----------------------------- Customers ----------------------------- */

  private pickOrder(): { product: ProductId; qty: number } {
    const available = Object.values(PRODUCTS).filter(
      (p) => !p.unlockUpgrade || this.save.levels[p.unlockUpgrade] > 0,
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
    person.group.position.set(fromLeft ? -11.5 : 11.5, 0, fromLeft ? 14.5 : 11);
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
      exit: new THREE.Vector3(fromLeft ? 11.5 : -11.5, 0, fromLeft ? 11 : 15),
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
        harvested += 1;
        this.addToStack('wheat');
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
    this.flyItem(
      'egg',
      new THREE.Vector3(LAYOUT.eggCrate.x, 1.1, LAYOUT.eggCrate.z),
      new THREE.Vector3(pos.x, 2.2, pos.z),
    );
    this.addToStack('egg');
    this.refreshEggBubble();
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
    this.flyItem(customer.product, from, this.truckBed.clone());
    this.removeFromStack(customer.product);
    customer.bubble.setText(
      customer.remaining > 0 ? `${def.icon} ×${customer.remaining}` : '😍',
      customer.patienceMs / TUNING.customers.patienceMs,
    );

    if (customer.remaining <= 0) {
      this.save.customersServed += 1;
      this.sendCustomerAway(customer, true);
      this.refreshUi();
      this.persist();
    }
  }

  private addToCashPile(value: number): void {
    this.cashPileValue += value;
    this.cashPileGroup.clear();
    this.cashPileGroup.add(createCashPile(this.cashPileValue));
    const pos = new THREE.Vector3(LAYOUT.cashPad.x, 1.7, LAYOUT.cashPad.z);
    this.floatText(pos, `💰 $${this.cashPileValue}`, '#2b8a3e');
  }

  private updateCashCollection(): void {
    if (this.cashPileValue <= 0) return;
    const pos = this.player.group.position;
    const dist = Math.hypot(pos.x - LAYOUT.cashPad.x, pos.z - LAYOUT.cashPad.z);
    if (dist > TUNING.selling.cashCollectRadius) return;

    const value = this.cashPileValue;
    this.cashPileValue = 0;
    this.cashPileGroup.clear();
    this.save.money += value;
    this.save.totalEarned += value;
    this.audio.served();
    this.floatText(new THREE.Vector3(pos.x, 3.2, pos.z), `+$${value}`);
    this.burst(new THREE.Vector3(LAYOUT.cashPad.x, 0.7, LAYOUT.cashPad.z), 0x51cf66);
    // Bills fly from the pad to the player.
    for (let i = 0; i < 4; i++) {
      const bill = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.05, 0.3), mat(0x37b24d));
      bill.position.set(LAYOUT.cashPad.x, 0.5 + i * 0.15, LAYOUT.cashPad.z);
      this.scene.add(bill);
      this.flyItems.push({
        object: bill,
        from: bill.position.clone(),
        to: new THREE.Vector3(pos.x, 2.4, pos.z),
        t: -i * 0.07,
        duration: 0.45,
        spin: 9,
      });
    }
    this.refreshUi();
    this.ui.popMoney();
    this.persist();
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

  private resetGame(): void {
    clearSave();
    this.save = defaultSave();
    this.audio.muted = false;
    this.carrying = { wheat: 0, egg: 0 };
    this.carryingOrder = [];
    this.rebuildStack();
    for (const customer of this.customers) {
      this.scene.remove(customer.person.group);
      customer.bubble.dispose();
    }
    this.customers = [];
    this.pendingCash = 0;
    this.cashPileValue = 0;
    this.cashPileGroup.clear();
    this.eggStock = 0;
    this.eggBubble.sprite.visible = false;
    this.refreshEggBubble();
    this.coopLock.visible = true;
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

  /* ----------------------------- Hint ----------------------------- */

  private updateHint(): void {
    const total = this.carryingTotal();
    const front = this.frontCustomer();
    let hint: string;
    if (this.cashPileValue > 0) {
      hint = `💰 Walk over the cash pile to collect $${this.cashPileValue}!`;
    } else if (total >= this.capacity()) {
      hint = '🎒 Stack full — take it to the red truck!';
    } else if (front && this.carrying[front.product] > 0 && !this.playerInSellZone()) {
      hint = `Take the ${PRODUCTS[front.product].icon} to the red truck`;
    } else if (front && front.product === 'egg' && this.carrying.egg === 0 && total > 0) {
      hint = 'Customer wants 🥚 — grab some by the coop!';
    } else if (total === 0) {
      hint = 'Drag to move · run through the 🌾 wheat to harvest';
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
    const nextX = THREE.MathUtils.clamp(
      pos.x + this.playerVelocity.x * deltaSec,
      LAYOUT.bounds.minX,
      LAYOUT.bounds.maxX,
    );
    if (!this.collides(nextX, pos.z)) pos.x = nextX;
    const nextZ = THREE.MathUtils.clamp(
      pos.z + this.playerVelocity.z * deltaSec,
      LAYOUT.bounds.minZ,
      LAYOUT.bounds.maxZ,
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
    for (const item of [...this.flyItems]) {
      item.t += deltaSec;
      if (item.t < 0) continue;
      const t = Math.min(1, item.t / item.duration);
      item.object.position.lerpVectors(item.from, item.to, t);
      item.object.position.y += Math.sin(t * Math.PI) * 1.5;
      item.object.rotation.y += item.spin * deltaSec;
      item.object.rotation.x += item.spin * 0.6 * deltaSec;
      if (t >= 1) {
        this.scene.remove(item.object);
        this.flyItems = this.flyItems.filter((f) => f !== item);
      }
    }
    for (const float of [...this.floatTexts]) {
      float.t += deltaSec;
      float.sprite.position.y += deltaSec * 1.35;
      const material = float.sprite.material as THREE.SpriteMaterial;
      material.opacity = Math.max(0, 1 - float.t / 1.05);
      if (float.t >= 1.05) {
        this.scene.remove(float.sprite);
        disposeSprite(float.sprite);
        this.floatTexts = this.floatTexts.filter((f) => f !== float);
      }
    }
    for (const dot of [...this.bursts]) {
      dot.t += deltaSec;
      dot.velocity.y -= 9.5 * deltaSec;
      dot.mesh.position.addScaledVector(dot.velocity, deltaSec);
      if (dot.t > 0.75 || dot.mesh.position.y < 0.05) {
        this.scene.remove(dot.mesh);
        this.bursts = this.bursts.filter((b) => b !== dot);
      }
    }
    // Cash pile gentle bob.
    if (this.cashPileValue > 0) {
      this.cashPileGroup.position.y = 0.1 + Math.sin(performance.now() * 0.004) * 0.05;
      this.cashPileGroup.rotation.y += deltaSec * 0.7;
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
  }

  /* ----------------------------- Loop ----------------------------- */

  private frame(): void {
    const deltaSec = Math.min(this.clock.getDelta(), 0.05);
    if (!this.paused) {
      this.updatePlayer(deltaSec);
      this.updateWheat(deltaSec);
      this.updateEggs(deltaSec * 1000);
      this.updateSelling(deltaSec * 1000);
      this.updateCashCollection();
      this.updateCustomers(deltaSec);

      this.spawnTimerMs -= deltaSec * 1000;
      if (this.spawnTimerMs <= 0) {
        this.spawnCustomer();
        this.spawnTimerMs = TUNING.customers.spawnIntervalMs;
      }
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
