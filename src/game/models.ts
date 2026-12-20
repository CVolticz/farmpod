import * as THREE from 'three';
import type { PlaceableId, ProductId } from '../config';

/**
 * Chunky low-poly models built from primitives — no external assets.
 * Every model origin is at ground level (y=0), front facing +Z.
 */

const materialCache = new Map<number, THREE.MeshStandardMaterial>();

export function mat(color: number): THREE.MeshStandardMaterial {
  let material = materialCache.get(color);
  if (!material) {
    material = new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, flatShading: true });
    materialCache.set(color, material);
  }
  return material;
}

function mesh(
  geometry: THREE.BufferGeometry,
  color: number,
  x = 0,
  y = 0,
  z = 0,
): THREE.Mesh {
  const m = new THREE.Mesh(geometry, mat(color));
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function box(w: number, h: number, d: number, color: number, x = 0, y = 0, z = 0): THREE.Mesh {
  return mesh(new THREE.BoxGeometry(w, h, d), color, x, y, z);
}

function ball(r: number, color: number, x = 0, y = 0, z = 0): THREE.Mesh {
  return mesh(new THREE.SphereGeometry(r, 18, 14), color, x, y, z);
}

function capsule(r: number, length: number, color: number, x = 0, y = 0, z = 0): THREE.Mesh {
  return mesh(new THREE.CapsuleGeometry(r, length, 6, 12), color, x, y, z);
}

/* ------------------------------- People ------------------------------- */

export interface Person {
  group: THREE.Group;
  /** Inner group that leans/bobs; stack + bubbles attach to `group`, not this. */
  body: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  phase: number;
  /** Current facing angle (radians, rotation.y). */
  facing: number;
}

export interface PersonPalette {
  skin: number;
  shirt: number;
  pants: number;
  hair: number;
  hat?: boolean;
}

export const CUSTOMER_PALETTES: PersonPalette[] = [
  { skin: 0xf2c79b, shirt: 0xff9800, pants: 0x607d8b, hair: 0x263238 },
  { skin: 0x8d5524, shirt: 0x26a69a, pants: 0x37474f, hair: 0x120a06 },
  { skin: 0xffdbac, shirt: 0xef5350, pants: 0x283593, hair: 0x6d4c41 },
  { skin: 0xc68642, shirt: 0x7e57c2, pants: 0x263238, hair: 0x1a1a1a },
  { skin: 0xf1c27d, shirt: 0x42a5f5, pants: 0x5d4037, hair: 0xf9a825 },
  { skin: 0xe0ac69, shirt: 0xec407a, pants: 0x37474f, hair: 0x3e2723 },
];

export function createPerson(palette: PersonPalette): Person {
  const body = new THREE.Group();

  // Legs pivot at the hip so they can swing.
  const makeLeg = (side: number): THREE.Group => {
    const hip = new THREE.Group();
    hip.position.set(0.17 * side, 0.82, 0);
    const leg = capsule(0.15, 0.42, palette.pants, 0, -0.34, 0);
    const shoe = box(0.24, 0.13, 0.38, 0x4e342e, 0, -0.74, 0.06);
    hip.add(leg, shoe);
    return hip;
  };
  const legL = makeLeg(-1);
  const legR = makeLeg(1);

  // Arms pivot at the shoulder.
  const makeArm = (side: number): THREE.Group => {
    const shoulder = new THREE.Group();
    shoulder.position.set(0.5 * side, 1.42, 0);
    const arm = capsule(0.13, 0.4, palette.shirt, 0.05 * side, -0.32, 0);
    const hand = ball(0.13, palette.skin, 0.08 * side, -0.66, 0);
    shoulder.add(arm, hand);
    shoulder.rotation.z = 0.14 * side;
    return shoulder;
  };
  const armL = makeArm(-1);
  const armR = makeArm(1);

  // Torso: overalls (pants color) with a shirt chest.
  const hips = capsule(0.4, 0.28, palette.pants, 0, 0.95, 0);
  hips.scale.set(1, 1, 0.78);
  const chest = capsule(0.42, 0.34, palette.shirt, 0, 1.32, 0);
  chest.scale.set(1.05, 1, 0.8);
  const bib = box(0.46, 0.42, 0.1, palette.pants, 0, 1.22, 0.3);
  const buttonL = ball(0.05, 0xffd43b, -0.16, 1.4, 0.36);
  const buttonR = ball(0.05, 0xffd43b, 0.16, 1.4, 0.36);

  // Big friendly head.
  const head = ball(0.44, palette.skin, 0, 1.98, 0);
  const eyeL = ball(0.055, 0x263238, -0.15, 2.02, 0.4);
  const eyeR = ball(0.055, 0x263238, 0.15, 2.02, 0.4);
  const nose = ball(0.07, palette.skin, 0, 1.92, 0.44);
  const cheekL = ball(0.09, 0xff8a80, -0.28, 1.88, 0.34);
  cheekL.scale.set(1, 0.7, 0.5);
  const cheekR = ball(0.09, 0xff8a80, 0.28, 1.88, 0.34);
  cheekR.scale.set(1, 0.7, 0.5);

  body.add(legL, legR, armL, armR, hips, chest, bib, buttonL, buttonR, head, eyeL, eyeR, nose, cheekL, cheekR);

  if (palette.hat) {
    const brim = mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.07, 20), 0xf6c453, 0, 2.3, 0);
    const dome = ball(0.38, 0xffd166, 0, 2.36, 0);
    dome.scale.set(1, 0.72, 1);
    const band = mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.12, 20), 0xd96f1e, 0, 2.32, 0);
    body.add(brim, dome, band);
  } else {
    const hair = ball(0.46, palette.hair, 0, 2.1, -0.05);
    hair.scale.set(1, 0.82, 1);
    body.add(hair);
  }

  const group = new THREE.Group();
  group.add(body);
  return { group, body, legL, legR, armL, armR, phase: Math.random() * Math.PI * 2, facing: 0 };
}

/**
 * Walk cycle: limb swing + bob + forward lean, scaled by speed factor (0..1).
 * Call every frame; blends back to idle when speedFactor is 0.
 */
export function animatePerson(person: Person, speedFactor: number, deltaSec: number): void {
  person.phase += deltaSec * (4 + speedFactor * 7) * Math.min(1, speedFactor * 3);
  const swing = Math.sin(person.phase) * 0.8 * speedFactor;
  person.legL.rotation.x = swing;
  person.legR.rotation.x = -swing;
  person.armL.rotation.x = -swing * 0.85;
  person.armR.rotation.x = swing * 0.85;
  person.body.position.y = Math.abs(Math.cos(person.phase)) * 0.11 * speedFactor;
  person.body.rotation.x = THREE.MathUtils.lerp(person.body.rotation.x, speedFactor * 0.17, 0.12);
}

/** Smoothly turn a person toward a movement direction. */
export function faceDirection(person: Person, dx: number, dz: number, deltaSec: number): void {
  if (Math.hypot(dx, dz) < 0.01) return;
  const target = Math.atan2(dx, dz);
  let diff = target - person.facing;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  person.facing += diff * Math.min(1, deltaSec * 11);
  person.group.rotation.y = person.facing;
}

/* ------------------------------- Items ------------------------------- */

/**
 * Shared unit geometries for carried/dropped goods. Items are pooled by
 * product in Game.ts, and their parts reuse these geometries + the cached
 * materials above, so spawning a drop never allocates geometry/materials.
 */
const ITEM_GEO = {
  box: new THREE.BoxGeometry(1, 1, 1),
  sphere: new THREE.SphereGeometry(1, 16, 12),
  cylinder: new THREE.CylinderGeometry(1, 1, 1, 16),
  tapered: new THREE.CylinderGeometry(0.78, 1, 1, 16),
  torus: new THREE.TorusGeometry(1, 0.09, 8, 24),
  rock: new THREE.DodecahedronGeometry(1, 0),
};

const metalCache = new Map<number, THREE.MeshStandardMaterial>();
function metal(color: number): THREE.MeshStandardMaterial {
  let material = metalCache.get(color);
  if (!material) {
    material = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.38,
      metalness: 0.72,
      flatShading: true,
    });
    metalCache.set(color, material);
  }
  return material;
}

function part(
  geometry: THREE.BufferGeometry,
  color: number,
  x: number,
  y: number,
  z: number,
  sx: number,
  sy: number,
  sz: number,
  options: { rx?: number; ry?: number; rz?: number; cast?: boolean; metallic?: boolean } = {},
): THREE.Mesh {
  const m = new THREE.Mesh(geometry, options.metallic ? metal(color) : mat(color));
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  m.rotation.set(options.rx ?? 0, options.ry ?? 0, options.rz ?? 0);
  // Only the main silhouette casts: a 30-high stack of multi-part goods
  // would otherwise multiply shadow-pass draw calls for tiny details.
  m.castShadow = options.cast ?? false;
  m.receiveShadow = true;
  return m;
}

/** Vertical space each good occupies in the carried stack. */
export const ITEM_STACK_HEIGHTS: Record<ProductId, number> = {
  wheat: 0.5,
  egg: 0.4,
  apple: 0.56,
  milk: 0.74,
  pumpkin: 0.62,
  corn: 0.52,
  berry: 0.5,
  honey: 0.58,
  flower: 0.66,
};

/**
 * A sellable good, origin at center. Every product has its own silhouette
 * and container so a mixed stack/drop reads at a glance:
 * golden hay bale, egg tray, apple basket, milk can, ribbed pumpkin,
 * corn cob bundle, berry basket, honey jar, flower bouquet.
 */
export function createItem(product: ProductId): THREE.Group {
  const group = new THREE.Group();
  group.userData.product = product;
  group.userData.stackHeight = ITEM_STACK_HEIGHTS[product];
  if (product === 'wheat') {
    // Rectangular golden hay bale with twine bands and straw-toned ends.
    group.add(part(ITEM_GEO.box, 0xf2c14e, 0, 0, 0, 0.82, 0.48, 0.54, { cast: true }));
    group.add(part(ITEM_GEO.box, 0xffd970, 0, 0.2, 0, 0.84, 0.1, 0.56));
    for (const x of [-0.26, 0.26]) {
      group.add(part(ITEM_GEO.box, 0xb97a1e, x, 0, 0, 0.07, 0.52, 0.58));
    }
    for (const x of [-0.42, 0.42]) {
      group.add(part(ITEM_GEO.cylinder, 0xe8b84b, x, 0, 0, 0.2, 0.03, 0.2, { rz: Math.PI / 2 }));
    }
  } else if (product === 'egg') {
    // Brown pulp tray holding six white eggs (2 x 3).
    group.add(part(ITEM_GEO.box, 0xb08954, 0, -0.14, 0, 0.82, 0.14, 0.6, { cast: true }));
    group.add(part(ITEM_GEO.box, 0x966f3f, 0, -0.05, 0, 0.88, 0.07, 0.66));
    for (const x of [-0.26, 0, 0.26]) {
      for (const z of [-0.15, 0.15]) {
        group.add(part(ITEM_GEO.sphere, 0xfff8ec, x, 0.08, z, 0.13, 0.17, 0.13));
      }
    }
  } else if (product === 'apple') {
    // Woven basket of red apples with stems and a leaf.
    group.add(part(ITEM_GEO.tapered, 0xa9743f, 0, -0.16, 0, 0.42, 0.34, 0.42, { cast: true }));
    group.add(part(ITEM_GEO.torus, 0x7c5225, 0, 0.02, 0, 0.36, 0.36, 0.36, { rx: Math.PI / 2 }));
    group.add(part(ITEM_GEO.box, 0x8a5a2b, 0, -0.18, 0.34, 0.62, 0.07, 0.05));
    for (const [x, z] of [[-0.18, -0.12], [0.18, -0.12], [-0.16, 0.16], [0.17, 0.15], [0, 0.02]] as const) {
      const y = x === 0 ? 0.22 : 0.12;
      group.add(part(ITEM_GEO.sphere, 0xe53935, x, y, z, 0.17, 0.16, 0.17));
      group.add(part(ITEM_GEO.cylinder, 0x6d421c, x, y + 0.18, z, 0.025, 0.13, 0.025, { rz: 0.18 }));
    }
    group.add(part(ITEM_GEO.sphere, 0x43a047, 0.13, 0.42, 0.02, 0.15, 0.05, 0.08, { rz: -0.45 }));
  } else if (product === 'milk') {
    // Galvanized milk can: silver body, blue band, neck, lid, side handles.
    group.add(part(ITEM_GEO.cylinder, 0xcfd8dc, 0, -0.14, 0, 0.3, 0.56, 0.3, { cast: true, metallic: true }));
    group.add(part(ITEM_GEO.cylinder, 0x42a5f5, 0, -0.16, 0, 0.315, 0.16, 0.315, { metallic: true }));
    group.add(part(ITEM_GEO.tapered, 0xb0bec5, 0, 0.24, 0, 0.24, 0.22, 0.24, { metallic: true }));
    group.add(part(ITEM_GEO.cylinder, 0x90a4ae, 0, 0.39, 0, 0.2, 0.09, 0.2, { metallic: true }));
    group.add(part(ITEM_GEO.sphere, 0x78909c, 0, 0.47, 0, 0.09, 0.07, 0.09, { metallic: true }));
    for (const sx of [-1, 1]) {
      group.add(part(ITEM_GEO.torus, 0x90a4ae, 0.34 * sx, 0.02, 0, 0.14, 0.14, 0.14, {
        ry: Math.PI / 2,
        metallic: true,
      }));
    }
  } else if (product === 'corn') {
    // Bundle of three yellow corn cobs with green husks.
    for (const [x, z, tilt] of [[-0.2, -0.08, -0.22], [0.02, 0.14, 0.05], [0.24, -0.1, 0.24]] as const) {
      group.add(part(ITEM_GEO.cylinder, 0xffd43b, x, 0.02, z, 0.13, 0.62, 0.13, { rz: tilt, cast: x === 0.02 }));
      group.add(part(ITEM_GEO.sphere, 0xffe066, x - Math.sin(tilt) * 0.3, 0.34, z, 0.12, 0.14, 0.12));
      group.add(part(ITEM_GEO.sphere, 0x43a047, x + 0.1, -0.24, z + 0.05, 0.16, 0.2, 0.07, { rz: -0.7 }));
      group.add(part(ITEM_GEO.sphere, 0x66bb3a, x - 0.1, -0.24, z - 0.04, 0.16, 0.2, 0.07, { rz: 0.7 }));
    }
    group.add(part(ITEM_GEO.torus, 0xb97a1e, 0.02, -0.16, 0, 0.34, 0.3, 0.34, { rx: Math.PI / 2 }));
  } else if (product === 'berry') {
    // Small punnet of blueberries with leaves.
    group.add(part(ITEM_GEO.tapered, 0xd7b98a, 0, -0.16, 0, 0.4, 0.32, 0.4, { cast: true }));
    group.add(part(ITEM_GEO.torus, 0xb08954, 0, 0.0, 0, 0.34, 0.34, 0.34, { rx: Math.PI / 2 }));
    for (const [x, z, y] of [
      [-0.18, -0.12, 0.1], [0.16, -0.14, 0.1], [-0.14, 0.16, 0.1], [0.18, 0.14, 0.1],
      [0, 0, 0.2], [-0.08, -0.02, 0.22], [0.1, 0.05, 0.22],
    ] as const) {
      group.add(part(ITEM_GEO.sphere, 0x3f51b5, x, y, z, 0.13, 0.12, 0.13));
      group.add(part(ITEM_GEO.sphere, 0x7986cb, x + 0.04, y + 0.07, z + 0.05, 0.045, 0.04, 0.045));
    }
    group.add(part(ITEM_GEO.sphere, 0x43a047, 0.22, 0.24, -0.1, 0.15, 0.05, 0.08, { rz: -0.5 }));
  } else if (product === 'honey') {
    // Amber honey jar with a wooden dipper.
    group.add(part(ITEM_GEO.cylinder, 0xf9a825, 0, -0.12, 0, 0.3, 0.52, 0.3, { cast: true }));
    group.add(part(ITEM_GEO.cylinder, 0xffca28, 0, 0.08, 0, 0.31, 0.14, 0.31));
    group.add(part(ITEM_GEO.cylinder, 0x8a5a2b, 0, 0.22, 0, 0.24, 0.1, 0.24));
    group.add(part(ITEM_GEO.cylinder, 0xa9743f, 0.16, 0.42, 0, 0.035, 0.5, 0.035, { rz: -0.5 }));
    for (const [y, r] of [[0.34, 0.11], [0.46, 0.13], [0.58, 0.1]] as const) {
      group.add(part(ITEM_GEO.cylinder, 0xc98d4b, 0.16 - (y - 0.42) * 0.5, y, 0, r, 0.07, r, { rz: -0.5 }));
    }
    group.add(part(ITEM_GEO.box, 0xfff3d6, 0, -0.12, 0.29, 0.34, 0.24, 0.03));
  } else if (product === 'flower') {
    // Wrapped bouquet: paper cone, stems, sunflower + pink blooms.
    group.add(part(ITEM_GEO.tapered, 0xf8bbd0, 0, -0.22, 0, 0.3, 0.5, 0.3, { cast: true }));
    group.add(part(ITEM_GEO.torus, 0xec407a, 0, -0.08, 0, 0.26, 0.26, 0.26, { rx: Math.PI / 2 }));
    for (const [x, z, color, r] of [
      [0, 0.05, 0xffd43b, 0.19], [-0.24, -0.05, 0xec407a, 0.14], [0.24, -0.04, 0xab47bc, 0.14],
      [-0.12, 0.16, 0xff7043, 0.12], [0.13, 0.17, 0xef5350, 0.12],
    ] as const) {
      group.add(part(ITEM_GEO.cylinder, 0x43a047, x * 0.5, 0.08, z * 0.5, 0.03, 0.42, 0.03, { rz: -x * 0.9 }));
      group.add(part(ITEM_GEO.sphere, color, x, 0.34, z, r, r * 0.75, r));
      group.add(part(ITEM_GEO.sphere, 0x6d421c, x, 0.4, z + 0.05, r * 0.45, r * 0.35, r * 0.45));
    }
  } else {
    // Orange ribbed pumpkin with a curved stem and leaf.
    group.add(part(ITEM_GEO.sphere, 0xfb8c00, 0, -0.03, 0, 0.4, 0.33, 0.4, { cast: true }));
    for (const angle of [0, Math.PI / 3, (2 * Math.PI) / 3]) {
      group.add(part(ITEM_GEO.torus, 0xe65100, 0, -0.03, 0, 0.39, 0.32, 0.39, { ry: angle }));
    }
    group.add(part(ITEM_GEO.cylinder, 0x558b2f, 0.03, 0.36, 0, 0.06, 0.24, 0.06, { rz: 0.28 }));
    group.add(part(ITEM_GEO.sphere, 0x66bb3a, 0.2, 0.34, 0.05, 0.17, 0.05, 0.1, { rz: -0.4 }));
  }
  return group;
}

/** Chunky low-poly cow for the dairy pasture. Front facing +Z. */
export function createCow(): THREE.Group {
  const cow = new THREE.Group();
  const body = capsule(0.62, 1.15, 0xf7f3e8, 0, 1.12, 0);
  body.rotation.x = Math.PI / 2;
  cow.add(body);
  for (const [x, y, z, r] of [
    [-0.45, 1.35, -0.35, 0.34],
    [0.42, 1.05, 0.28, 0.3],
    [-0.3, 0.95, 0.62, 0.24],
  ] as const) {
    const spot = ball(r, 0x4e342e, x, y, z);
    spot.scale.set(0.55, 0.8, 1);
    cow.add(spot);
  }
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      cow.add(mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.85, 8), 0xf7f3e8, 0.38 * sx, 0.43, 0.62 * sz));
      cow.add(box(0.24, 0.14, 0.3, 0x4e342e, 0.38 * sx, 0.07, 0.66 * sz));
    }
  }
  const udder = ball(0.3, 0xf8bbd0, 0, 0.62, -0.55);
  udder.scale.set(1, 0.75, 1);
  cow.add(udder);
  const head = ball(0.46, 0xf7f3e8, 0, 1.45, 1.18);
  head.scale.set(0.9, 0.95, 1.05);
  cow.add(head);
  const muzzle = ball(0.3, 0xf8bbd0, 0, 1.28, 1.58);
  muzzle.scale.set(1.05, 0.72, 0.8);
  cow.add(muzzle);
  for (const sx of [-1, 1]) {
    cow.add(ball(0.07, 0x263238, 0.2 * sx, 1.58, 1.52));
    const ear = ball(0.18, 0xf7f3e8, 0.5 * sx, 1.62, 1.05);
    ear.scale.set(1.25, 0.5, 0.7);
    cow.add(ear);
    const horn = mesh(new THREE.ConeGeometry(0.08, 0.34, 8), 0xd7ccc8, 0.34 * sx, 1.92, 1.08);
    horn.rotation.z = -0.55 * sx;
    cow.add(horn);
  }
  const tail = mesh(new THREE.CylinderGeometry(0.05, 0.04, 0.95, 7), 0xf7f3e8, 0, 1.05, -1.18);
  tail.rotation.x = 0.35;
  cow.add(tail);
  cow.add(ball(0.13, 0x4e342e, 0, 0.58, -1.34));
  return cow;
}

/** One reusable bundle of cash (green bill stack with a paper band). */
export function createCashBundle(): THREE.Group {
  const bundle = new THREE.Group();
  bundle.add(box(0.62, 0.16, 0.34, 0x37b24d, 0, 0.08, 0));
  bundle.add(box(0.64, 0.05, 0.36, 0x2b8a3e, 0, 0.17, 0));
  bundle.add(box(0.14, 0.19, 0.36, 0xfff3d6, 0, 0.09, 0));
  return bundle;
}

/** A stack of cash: green bill bundles. Height grows with value tier. */
export function createCashPile(value: number): THREE.Group {
  const group = new THREE.Group();
  const bundles = Math.max(1, Math.min(9, Math.ceil(value / 18)));
  for (let i = 0; i < bundles; i++) {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const bundle = createCashBundle();
    bundle.position.set((col - 1) * 0.68, row * 0.2, (row % 2) * 0.12 - 0.06);
    bundle.rotation.y = (i % 3 - 1) * 0.16;
    group.add(bundle);
  }
  return group;
}

/* ------------------------------- Buildings ------------------------------- */

function prismRoof(width: number, height: number, depth: number, color: number): THREE.Mesh {
  const shape = new THREE.Shape();
  shape.moveTo(-width / 2, 0);
  shape.lineTo(width / 2, 0);
  shape.lineTo(0, height);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  geometry.translate(0, 0, -depth / 2);
  return mesh(geometry, color);
}

export function createBarn(): THREE.Group {
  const barn = new THREE.Group();

  // Silo.
  const silo = mesh(new THREE.CylinderGeometry(0.95, 0.95, 5.6, 18), 0xe8e2d4, -3.1, 2.8, -0.4);
  const siloTop = ball(0.98, 0xc94f38, -3.1, 5.6, -0.4);
  siloTop.scale.set(1, 0.62, 1);
  barn.add(silo, siloTop);

  // Body + roof.
  barn.add(box(4.6, 3.1, 3.8, 0xd84335, 0, 1.55, 0));
  const roof = prismRoof(5.3, 1.9, 4.4, 0xa8522a);
  roof.position.y = 3.05;
  barn.add(roof);
  // Gable (front triangle under roof).
  const gable = prismRoof(4.6, 1.65, 0.18, 0xd84335);
  gable.position.set(0, 3.05, 1.82);
  barn.add(gable);

  // White corner trim.
  for (const sx of [-1, 1]) {
    barn.add(box(0.22, 3.1, 0.22, 0xfff8ec, 2.24 * sx, 1.55, 1.84));
  }
  barn.add(box(4.7, 0.22, 0.14, 0xfff8ec, 0, 3.02, 1.92));

  // Big doors with X braces.
  barn.add(box(2.2, 2.3, 0.12, 0xb93428, 0, 1.15, 1.93));
  barn.add(box(2.34, 0.16, 0.16, 0xfff8ec, 0, 2.32, 1.95));
  barn.add(box(0.14, 2.3, 0.16, 0xfff8ec, 0, 1.15, 1.95));
  for (const sx of [-1, 1]) {
    for (const flip of [-1, 1]) {
      const brace = box(0.13, 2.55, 0.08, 0xfff8ec, 0.55 * sx, 1.15, 2.0);
      brace.rotation.z = flip * 0.46 * sx;
      barn.add(brace);
    }
  }

  // Loft window.
  barn.add(box(0.85, 0.85, 0.12, 0xfff8ec, 0, 3.75, 1.95));
  barn.add(box(0.65, 0.65, 0.14, 0x7ec8e3, 0, 3.75, 1.96));

  // Hay bales beside the barn.
  const bale1 = createItem('wheat');
  bale1.position.set(3.1, 0.3, 1.6);
  bale1.scale.setScalar(1.5);
  const bale2 = createItem('wheat');
  bale2.position.set(3.0, 1.05, 1.5);
  bale2.scale.setScalar(1.35);
  bale2.rotation.y = 0.5;
  barn.add(bale1, bale2);
  return barn;
}

export function createCoop(): THREE.Group {
  const coop = new THREE.Group();
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      coop.add(box(0.18, 0.9, 0.18, 0x8a5a2b, 1.05 * sx, 0.45, 0.75 * sz));
    }
  }
  coop.add(box(2.7, 1.7, 2.0, 0xf7d774, 0, 1.75, 0));
  const roof = prismRoof(3.2, 1.1, 2.5, 0xc94f38);
  roof.position.y = 2.58;
  coop.add(roof);
  // Door hole + ramp.
  coop.add(box(0.85, 1.05, 0.1, 0x4e342e, 0, 1.55, 1.02));
  const ramp = box(0.85, 0.09, 1.7, 0xb07a3f, 0, 0.55, 1.75);
  ramp.rotation.x = 0.62;
  coop.add(ramp);
  // Round window.
  const windowRing = mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.1, 18), 0xfff8ec, -0.85, 2.0, 1.02);
  windowRing.rotation.x = Math.PI / 2;
  const windowGlass = mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.12, 18), 0x7ec8e3, -0.85, 2.0, 1.03);
  windowGlass.rotation.x = Math.PI / 2;
  coop.add(windowRing, windowGlass);
  return coop;
}

export function createChicken(): THREE.Group {
  const chicken = new THREE.Group();
  const body = ball(0.34, 0xffffff, 0, 0.36, 0);
  body.scale.set(0.9, 0.85, 1.1);
  const head = ball(0.19, 0xffffff, 0, 0.68, 0.3);
  const comb = ball(0.1, 0xe53935, 0, 0.86, 0.3);
  const beak = mesh(new THREE.ConeGeometry(0.09, 0.22, 10), 0xff9800, 0, 0.66, 0.52);
  beak.rotation.x = Math.PI / 2;
  const tail = mesh(new THREE.ConeGeometry(0.2, 0.45, 10), 0xf1e6d2, 0, 0.55, -0.38);
  tail.rotation.x = -0.8;
  chicken.add(body, head, comb, beak, tail);
  return chicken;
}


/** Open market counter with a low sign — no canopy, so the queue behind it stays visible. */
export function createStall(): THREE.Group {
  const stall = new THREE.Group();
  stall.add(box(2.7, 0.16, 1.6, 0xb07a3f, 0, 1.05, 0)); // counter top
  stall.add(box(2.5, 0.95, 1.35, 0x9c6a33, 0, 0.52, 0));

  // Low wooden sign beside the counter instead of an overhead canopy.
  const sign = new THREE.Group();
  sign.position.set(-1.82, 0, 0.58);
  sign.rotation.y = 0.18;
  sign.add(mesh(new THREE.CylinderGeometry(0.08, 0.1, 1.55, 8), 0x7c5225, 0, 0.78, 0));
  sign.add(box(1.62, 0.68, 0.09, 0x8a5a2b, 0, 1.48, 0));
  sign.add(box(1.7, 0.1, 0.13, 0xef5350, 0, 1.86, 0));
  const signCanvas = document.createElement('canvas');
  signCanvas.width = 512;
  signCanvas.height = 192;
  const ctx = signCanvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#fff3d6';
    ctx.fillRect(0, 0, 512, 192);
    ctx.strokeStyle = '#8a5a2b';
    ctx.lineWidth = 14;
    ctx.strokeRect(7, 7, 498, 178);
    ctx.fillStyle = '#4e342e';
    ctx.font = '900 62px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🌾 FARM SHOP', 256, 100);
  }
  const signFace = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 0.56),
    new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(signCanvas), roughness: 0.85 }),
  );
  signFace.position.set(0, 1.48, 0.055);
  signFace.castShadow = true;
  sign.add(signFace);
  stall.add(sign);

  // Actual produce on the counter: an apple basket and an egg tray.
  const apples = createItem('apple');
  apples.position.set(-0.78, 1.38, 0);
  apples.rotation.y = 0.4;
  const eggs = createItem('egg');
  eggs.position.set(0.68, 1.32, 0.08);
  eggs.rotation.y = -0.3;
  const pumpkin = createItem('pumpkin');
  pumpkin.position.set(0.02, 1.42, -0.32);
  pumpkin.scale.setScalar(0.82);
  stall.add(apples, eggs, pumpkin);
  return stall;
}

/**
 * Producer stock display: a low wooden pallet holding up to three of the
 * actual product (egg trays / apple baskets / milk cans / pumpkins).
 * `userData.stockItems` lets Game.ts show/hide items with stock level.
 */
export function createCrate(product: ProductId): THREE.Group {
  const crate = new THREE.Group();
  crate.userData.product = product;
  for (const z of [-0.42, 0, 0.42]) {
    crate.add(part(ITEM_GEO.box, 0xb07a3f, 0, 0.09, z, 1.5, 0.12, 0.3, { cast: true }));
  }
  for (const x of [-0.62, 0.62]) {
    crate.add(part(ITEM_GEO.box, 0x96652f, x, 0.2, 0, 0.14, 0.12, 1.15));
  }
  const stockItems: THREE.Group[] = [];
  const spots: [number, number, number, number][] = [
    [-0.42, 0.42, -0.22, 0.35],
    [0.42, 0.42, -0.18, -0.3],
    [0, 0.78, 0.3, 0.12],
  ];
  for (const [x, y, z, rot] of spots) {
    const item = createItem(product);
    item.position.set(x, y, z);
    item.rotation.y = rot;
    item.scale.setScalar(0.95);
    crate.add(item);
    stockItems.push(item);
  }
  crate.userData.stockItems = stockItems;
  return crate;
}

/**
 * Designated market container for one product — wheat bin, egg crate
 * stack, apple crate, milk can rack, pumpkin pile. Stock items are
 * added by Game.ts into the open top so unloading visibly piles up in
 * the matching container. Origin at ground, ~1.5 units wide.
 */
export function createProductContainer(product: ProductId): THREE.Group {
  const group = new THREE.Group();
  group.userData.product = product;
  const wood = 0xb07a3f;
  const darkWood = 0x8a5a2b;
  // Pallet base shared by every container.
  for (const z of [-0.55, 0, 0.55]) group.add(box(1.6, 0.12, 0.34, wood, 0, 0.08, z));
  for (const x of [-0.68, 0.68]) group.add(box(0.16, 0.14, 1.45, darkWood, x, 0.2, 0));

  if (product === 'wheat') {
    // Open slatted hay bin with golden trim.
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        group.add(box(0.1, 0.16, 1.45, i === 2 ? 0xf2c14e : wood, 0.72 * sx, 0.42 + i * 0.3, 0));
        group.add(box(1.45, 0.16, 0.1, i === 2 ? 0xf2c14e : wood, 0, 0.42 + i * 0.3, 0.72 * sx));
      }
      group.add(box(0.14, 1.05, 0.14, darkWood, 0.72 * sx, 0.62, 0.72));
      group.add(box(0.14, 1.05, 0.14, darkWood, 0.72 * sx, 0.62, -0.72));
    }
  } else if (product === 'egg') {
    // Stacked pulp-tray crates with pale trim.
    for (let level = 0; level < 3; level++) {
      const y = 0.38 + level * 0.34;
      group.add(box(1.5, 0.1, 1.5, 0xd7b98a, 0, y, 0));
      for (const sx of [-1, 1]) {
        group.add(box(0.09, 0.3, 1.5, 0xb08954, 0.72 * sx, y + 0.12, 0));
        group.add(box(1.5, 0.3, 0.09, 0xb08954, 0, y + 0.12, 0.72 * sx));
      }
    }
  } else if (product === 'apple') {
    // Orchard crate with red corner posts.
    for (let i = 0; i < 3; i++) {
      const y = 0.42 + i * 0.3;
      for (const sx of [-1, 1]) {
        group.add(box(0.1, 0.18, 1.45, wood, 0.72 * sx, y, 0));
        group.add(box(1.45, 0.18, 0.1, wood, 0, y, 0.72 * sx));
      }
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      group.add(box(0.16, 1.1, 0.16, 0xc62828, 0.72 * sx, 0.66, 0.72 * sz));
    }
  } else if (product === 'milk') {
    // Galvanized can rack: metal rails + blue band.
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      group.add(box(0.1, 1.05, 0.1, 0x90a4ae, 0.68 * sx, 0.64, 0.68 * sz));
    }
    for (const y of [0.42, 0.78, 1.12]) {
      for (const sx of [-1, 1]) {
        group.add(box(0.07, 0.09, 1.42, y === 0.78 ? 0x42a5f5 : 0xcfd8dc, 0.68 * sx, y, 0));
        group.add(box(1.42, 0.09, 0.07, y === 0.78 ? 0x42a5f5 : 0xcfd8dc, 0, y, 0.68 * sx));
      }
    }
    group.add(box(1.4, 0.08, 1.4, 0xb0bec5, 0, 0.3, 0));
  } else if (product === 'corn') {
    // Corn crib: slatted bin with yellow trim.
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        group.add(box(0.1, 0.16, 1.45, i === 2 ? 0xffd43b : wood, 0.72 * sx, 0.42 + i * 0.3, 0));
        group.add(box(1.45, 0.16, 0.1, i === 2 ? 0xffd43b : wood, 0, 0.42 + i * 0.3, 0.72 * sx));
      }
      group.add(box(0.14, 1.05, 0.14, 0x43a047, 0.72 * sx, 0.62, 0.72));
      group.add(box(0.14, 1.05, 0.14, 0x43a047, 0.72 * sx, 0.62, -0.72));
    }
  } else if (product === 'berry') {
    // Berry punnet stack with indigo corner posts.
    for (let i = 0; i < 3; i++) {
      const y = 0.42 + i * 0.3;
      for (const sx of [-1, 1]) {
        group.add(box(0.1, 0.18, 1.45, 0xd7b98a, 0.72 * sx, y, 0));
        group.add(box(1.45, 0.18, 0.1, 0xd7b98a, 0, y, 0.72 * sx));
      }
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      group.add(box(0.16, 1.1, 0.16, 0x3f51b5, 0.72 * sx, 0.66, 0.72 * sz));
    }
  } else if (product === 'honey') {
    // Honey jar rack: amber rails on dark posts.
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      group.add(box(0.12, 1.05, 0.12, 0x6d421c, 0.68 * sx, 0.64, 0.68 * sz));
    }
    for (const y of [0.42, 0.78, 1.12]) {
      for (const sx of [-1, 1]) {
        group.add(box(0.08, 0.1, 1.42, y === 0.78 ? 0xffca28 : 0xf9a825, 0.68 * sx, y, 0));
        group.add(box(1.42, 0.1, 0.08, y === 0.78 ? 0xffca28 : 0xf9a825, 0, y, 0.68 * sx));
      }
    }
    group.add(box(1.4, 0.08, 1.4, 0xffe082, 0, 0.3, 0));
  } else if (product === 'flower') {
    // Flower stand: pink-trimmed slatted crate.
    for (let i = 0; i < 3; i++) {
      const y = 0.42 + i * 0.3;
      for (const sx of [-1, 1]) {
        group.add(box(0.1, 0.18, 1.45, i === 2 ? 0xec407a : wood, 0.72 * sx, y, 0));
        group.add(box(1.45, 0.18, 0.1, i === 2 ? 0xec407a : wood, 0, y, 0.72 * sx));
      }
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      group.add(box(0.16, 1.1, 0.16, 0x43a047, 0.72 * sx, 0.66, 0.72 * sz));
    }
  } else {
    // Pumpkin pile: low ring fence with orange trim on a pallet.
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2;
      const post = box(0.12, 0.72, 0.12, darkWood, Math.cos(angle) * 0.78, 0.48, Math.sin(angle) * 0.78);
      post.rotation.y = -angle;
      group.add(post);
    }
    for (const y of [0.42, 0.76]) {
      const ring = mesh(new THREE.TorusGeometry(0.78, 0.045, 8, 28), y > 0.5 ? 0xfb8c00 : wood, 0, y, 0);
      ring.rotation.x = Math.PI / 2;
      group.add(ring);
    }
  }
  return group;
}


/**
 * Market TABLE station for one product — a wooden table with a striped
 * cloth runner, the product's designated bin/crate on top, and a sign
 * post naming the product. Placed beside that product's field gate;
 * customers queue in front (+Z local), stock piles on the tabletop.
 */
export function createMarketTable(product: ProductId, label: string): THREE.Group {
  const group = new THREE.Group();
  group.userData.product = product;
  const wood = 0xb07a3f;
  const darkWood = 0x8a5a2b;
  // Tabletop + apron + legs (long axis = local X, front = +Z).
  group.add(box(2.5, 0.16, 1.25, wood, 0, 1.02, 0));
  group.add(box(2.3, 0.22, 1.05, darkWood, 0, 0.86, 0));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    group.add(box(0.16, 0.95, 0.16, darkWood, 1.08 * sx, 0.48, 0.46 * sz));
  }
  group.add(box(2.2, 0.1, 0.9, 0x96652f, 0, 0.28, 0)); // low shelf
  // Striped cloth runner down the middle.
  const clothColors: Record<ProductId, number> = {
    wheat: 0xf2c14e, egg: 0x29b6f6, apple: 0xe53935, milk: 0x42a5f5,
    pumpkin: 0xfb8c00, corn: 0xffd43b, berry: 0x5e35b1, honey: 0xffa000,
    flower: 0xec407a,
  };
  group.add(box(2.54, 0.05, 0.62, clothColors[product], 0, 1.12, 0));
  group.add(box(2.54, 0.05, 0.14, 0xfff8e7, 0, 1.13, 0.36));
  group.add(box(2.54, 0.05, 0.14, 0xfff8e7, 0, 1.13, -0.36));
  // The product's designated bin sits on the left half of the table;
  // loose stock piles on the right half (added by Game.ts).
  const bin = createProductContainer(product);
  bin.scale.setScalar(0.52);
  bin.position.set(-0.72, 1.1, 0);
  group.add(bin);
  // Sign post at the back-left corner naming the product.
  const sign = new THREE.Group();
  sign.position.set(-1.35, 0, -0.42);
  sign.add(mesh(new THREE.CylinderGeometry(0.07, 0.09, 2.3, 8), 0x7c5225, 0, 1.15, 0));
  sign.add(box(1.5, 0.62, 0.09, darkWood, 0.28, 2.18, 0));
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#fff3d6';
    ctx.fillRect(0, 0, 512, 192);
    ctx.strokeStyle = '#8a5a2b';
    ctx.lineWidth = 14;
    ctx.strokeRect(7, 7, 498, 178);
    ctx.fillStyle = '#4e342e';
    ctx.font = '900 74px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 256, 100);
  }
  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(1.42, 0.54),
    new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(canvas), roughness: 0.85 }),
  );
  face.position.set(0.28, 2.18, 0.055);
  face.castShadow = true;
  sign.add(face);
  group.add(sign);
  return group;
}

/* ------------------------------- Nature / fences ------------------------------- */

export function createTree(scale = 1): THREE.Group {
  const tree = new THREE.Group();
  tree.add(mesh(new THREE.CylinderGeometry(0.22, 0.32, 1.6, 10), 0x7a4a21, 0, 0.8, 0));
  tree.add(ball(1.15, 0x3e9c35, -0.55, 2.15, 0));
  tree.add(ball(1.15, 0x47ad3d, 0.55, 2.15, 0.1));
  tree.add(ball(1.35, 0x54bd47, 0, 2.85, 0));
  tree.add(ball(0.9, 0x65cc55, -0.3, 2.6, 0.45));
  for (const [x, y, z] of [[-0.9, 2.5, 0.7], [0.7, 3.1, 0.75], [1.0, 2.0, 0.6], [-0.2, 2.2, 1.05]] as const) {
    tree.add(ball(0.15, 0xe53935, x, y, z));
  }
  tree.scale.setScalar(scale);
  return tree;
}

export function createPine(scale = 1): THREE.Group {
  const pine = new THREE.Group();
  pine.add(mesh(new THREE.CylinderGeometry(0.18, 0.26, 0.9, 10), 0x6d421c, 0, 0.45, 0));
  pine.add(mesh(new THREE.ConeGeometry(1.25, 1.9, 12), 0x2e8b3a, 0, 1.65, 0));
  pine.add(mesh(new THREE.ConeGeometry(0.95, 1.6, 12), 0x37a047, 0, 2.7, 0));
  pine.add(mesh(new THREE.ConeGeometry(0.62, 1.3, 12), 0x43b455, 0, 3.65, 0));
  pine.scale.setScalar(scale);
  return pine;
}

/** White ranch fence run from (x1,z1) to (x2,z2). */
export function createFence(x1: number, z1: number, x2: number, z2: number): THREE.Group {
  const fence = new THREE.Group();
  const length = Math.hypot(x2 - x1, z2 - z1);
  const angle = Math.atan2(x2 - x1, z2 - z1);
  const posts = Math.max(2, Math.round(length / 2.6) + 1);
  for (let i = 0; i < posts; i++) {
    const t = i / (posts - 1);
    fence.add(box(0.16, 1.05, 0.16, 0xf7f3e8, x1 + (x2 - x1) * t, 0.52, z1 + (z2 - z1) * t));
  }
  for (const railY of [0.82, 0.45]) {
    const rail = box(0.09, 0.15, length, 0xf7f3e8, (x1 + x2) / 2, railY, (z1 + z2) / 2);
    rail.rotation.y = angle;
    fence.add(rail);
  }
  // Fences are thin; skipping their shadow casting saves a lot of
  // shadow-pass draw calls for almost no visual difference.
  fence.traverse((obj) => {
    if (obj instanceof THREE.Mesh) obj.castShadow = false;
  });
  return fence;
}

/* ---------------- Forest lots: obstacles, creatures, forge ---------------- */

import type { CreatureType, ResourceId, WeaponId } from '../config';

/** Mineable rock; iron-bearing rocks get rusty-orange flecks. */
export function createRock(iron: boolean): THREE.Group {
  const rock = new THREE.Group();
  const main = mesh(new THREE.DodecahedronGeometry(0.85, 0), iron ? 0x8d8577 : 0x9e9e9e, 0, 0.62, 0);
  main.scale.set(1.15, 0.85, 1);
  main.rotation.set(0.4, 0.8, 0.2);
  rock.add(main);
  const side = mesh(new THREE.DodecahedronGeometry(0.5, 0), 0x8a8a8a, 0.75, 0.35, 0.3);
  side.rotation.set(1.1, 0.3, 0.6);
  rock.add(side);
  if (iron) {
    for (const [x, y, z] of [[-0.4, 0.95, 0.55], [0.35, 0.75, 0.7], [0.05, 1.25, 0.25]] as const) {
      rock.add(ball(0.16, 0xd97b36, x, y, z));
    }
  }
  return rock;
}

/** Fallen branches/debris pile to clear for wood. */
export function createBranchPile(): THREE.Group {
  const pile = new THREE.Group();
  for (const [rot, y, len] of [[0.4, 0.14, 1.9], [1.25, 0.26, 1.6], [2.3, 0.12, 1.7], [2.95, 0.34, 1.3]] as const) {
    const log = mesh(new THREE.CylinderGeometry(0.09, 0.12, len, 8), 0x7a4a21, 0, y, 0);
    log.rotation.set(Math.PI / 2, 0, rot);
    pile.add(log);
  }
  for (const [x, z] of [[-0.5, 0.3], [0.45, -0.25], [0.1, 0.55]] as const) {
    const leaves = ball(0.32, 0x558b2f, x, 0.3, z);
    leaves.scale.set(1.2, 0.6, 1);
    pile.add(leaves);
  }
  return pile;
}

/** Dangerous forest creature (boar/wolf). Front facing +Z. */
export function createCreature(type: CreatureType): THREE.Group {
  const g = new THREE.Group();
  const bodyColor = type === 'boar' ? 0x6d4c41 : 0x78909c;
  const darkColor = type === 'boar' ? 0x4e342e : 0x546e7a;
  const body = capsule(0.48, 0.85, bodyColor, 0, 0.78, 0);
  body.rotation.x = Math.PI / 2;
  g.add(body);
  const head = ball(0.42, bodyColor, 0, 0.92, 0.78);
  head.scale.set(0.95, 0.9, 1.05);
  g.add(head);
  if (type === 'boar') {
    const snout = mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.3, 12), 0xf8bbd0, 0, 0.82, 1.18);
    snout.rotation.x = Math.PI / 2;
    g.add(snout);
    for (const sx of [-1, 1]) {
      const tusk = mesh(new THREE.ConeGeometry(0.06, 0.34, 8), 0xfff8e1, 0.24 * sx, 0.78, 1.12);
      tusk.rotation.set(-0.5, 0, -0.35 * sx);
      g.add(tusk);
      const ear = mesh(new THREE.ConeGeometry(0.13, 0.3, 8), darkColor, 0.3 * sx, 1.3, 0.62);
      ear.rotation.z = -0.3 * sx;
      g.add(ear);
    }
    const mane = box(0.24, 0.4, 1.0, darkColor, 0, 1.28, 0.05);
    mane.rotation.x = 0.15;
    g.add(mane);
  } else {
    const muzzle = box(0.34, 0.3, 0.55, darkColor, 0, 0.8, 1.18);
    g.add(muzzle);
    g.add(ball(0.09, 0x263238, 0, 0.88, 1.48));
    for (const sx of [-1, 1]) {
      const ear = mesh(new THREE.ConeGeometry(0.14, 0.42, 8), darkColor, 0.26 * sx, 1.38, 0.6);
      ear.rotation.z = -0.18 * sx;
      g.add(ear);
      const eye = ball(0.06, 0xffc107, 0.17 * sx, 1.02, 1.12);
      g.add(eye);
    }
    const tail = capsule(0.11, 0.55, darkColor, 0, 1.0, -0.95);
    tail.rotation.x = 0.9;
    g.add(tail);
  }
  for (const sx of [-1, 1]) {
    g.add(ball(0.06, 0x263238, 0.18 * sx, 1.0, 1.08));
    for (const sz of [-1, 1]) {
      g.add(mesh(new THREE.CylinderGeometry(0.1, 0.11, 0.62, 8), darkColor, 0.3 * sx, 0.31, 0.45 * sz));
    }
  }
  return g;
}

/** Smithing forge: stone hearth, chimney, glowing fire, anvil. */
export function createForge(): THREE.Group {
  const forge = new THREE.Group();
  forge.add(box(2.2, 0.5, 1.8, 0x8d8577, 0, 0.25, 0));
  forge.add(box(1.7, 1.5, 1.3, 0x9e968a, -0.2, 1.2, -0.15));
  const chimney = mesh(new THREE.CylinderGeometry(0.32, 0.42, 1.7, 10), 0x8d8577, -0.55, 2.7, -0.35);
  forge.add(chimney);
  const fire = ball(0.42, 0xff7043, 0.15, 0.95, 0.55);
  fire.scale.set(1.15, 0.8, 0.7);
  forge.add(fire);
  const coals = ball(0.3, 0xffca28, 0.15, 0.82, 0.62);
  coals.scale.set(1.2, 0.55, 0.8);
  forge.add(coals);
  // Anvil in front.
  forge.add(box(0.55, 0.5, 0.55, 0x6d4c41, 1.15, 0.25, 0.75));
  forge.add(box(1.05, 0.28, 0.4, 0x546e7a, 1.15, 0.68, 0.75));
  const horn = mesh(new THREE.ConeGeometry(0.18, 0.55, 10), 0x607d8b, 1.85, 0.68, 0.75);
  horn.rotation.z = -Math.PI / 2;
  forge.add(horn);
  return forge;
}

/** Weapon held in hand; origin at the grip, blade/head up (+Y). */
export function createWeapon(id: WeaponId): THREE.Group {
  const g = new THREE.Group();
  const handleColor = id === 'woodenAxe' ? 0xa9743f : 0x6d421c;
  const handle = mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.95, 8), handleColor, 0, 0.32, 0);
  g.add(handle);
  if (id === 'woodenAxe' || id === 'stoneAxe') {
    const headColor = id === 'woodenAxe' ? 0xc98d4b : 0x90a4ae;
    const head = box(0.16, 0.42, 0.55, headColor, 0, 0.72, 0.22);
    head.rotation.x = 0.25;
    g.add(head);
    g.add(box(0.18, 0.2, 0.2, 0x5d4037, 0, 0.72, 0));
  } else {
    const bladeColor = id === 'ironSword' ? 0xb0bec5 : 0xeceff1;
    const blade = box(0.05, 1.05, 0.16, bladeColor, 0, 1.05, 0);
    g.add(blade);
    const tip = mesh(new THREE.ConeGeometry(0.09, 0.3, 4), bladeColor, 0, 1.72, 0);
    tip.scale.set(0.35, 1, 1);
    g.add(tip);
    g.add(box(0.34, 0.08, 0.24, 0xffb300, 0, 0.5, 0));
    if (id === 'steelSword') g.add(ball(0.08, 0x42a5f5, 0, 0.38, 0));
  }
  return g;
}

/**
 * Resource drop visual, origin at center: tied log bundle (wood), gray
 * rock chunks (stone), dark ore chunk with orange metallic flecks (iron).
 * Pooled by resource type in Game.ts; parts share ITEM_GEO + materials.
 */
export function createResourceItem(resource: ResourceId): THREE.Group {
  const g = new THREE.Group();
  g.userData.resource = resource;
  if (resource === 'wood') {
    for (const [y, z] of [[-0.1, -0.16], [-0.1, 0.16], [0.14, 0]] as const) {
      g.add(part(ITEM_GEO.cylinder, 0xa9743f, 0, y, z, 0.15, 0.78, 0.15, {
        rz: Math.PI / 2,
        cast: y > 0,
      }));
      for (const sx of [-1, 1]) {
        g.add(part(ITEM_GEO.cylinder, 0xe8c48a, 0.4 * sx, y, z, 0.13, 0.035, 0.13, {
          rz: Math.PI / 2,
        }));
      }
    }
    for (const x of [-0.22, 0.22]) {
      g.add(part(ITEM_GEO.torus, 0x6d421c, x, 0.02, 0, 0.3, 0.3, 0.3, { ry: Math.PI / 2 }));
    }
  } else if (resource === 'stone') {
    const main = part(ITEM_GEO.rock, 0x9e9e9e, 0, 0, 0, 0.34, 0.3, 0.34, { cast: true });
    main.rotation.set(0.5, 0.9, 0.2);
    g.add(main);
    const side = part(ITEM_GEO.rock, 0x8a8a8a, 0.3, -0.14, 0.14, 0.2, 0.18, 0.2);
    side.rotation.set(1.1, 0.3, 0.6);
    g.add(side);
    const top = part(ITEM_GEO.rock, 0xbdbdbd, -0.2, 0.18, -0.08, 0.17, 0.15, 0.17);
    top.rotation.set(0.2, 1.6, 0.9);
    g.add(top);
  } else {
    const nugget = part(ITEM_GEO.rock, 0x6e6259, 0, 0, 0, 0.34, 0.3, 0.34, { cast: true });
    nugget.rotation.set(0.3, 1.2, 0.5);
    g.add(nugget);
    const side = part(ITEM_GEO.rock, 0x7d7166, 0.3, -0.16, 0.1, 0.19, 0.17, 0.19);
    side.rotation.set(0.9, 0.4, 1.2);
    g.add(side);
    for (const [x, y, z, r] of [
      [0.14, 0.16, 0.2, 0.11],
      [-0.16, 0.08, 0.22, 0.09],
      [0.02, 0.28, 0.05, 0.08],
      [0.26, -0.02, 0.18, 0.07],
    ] as const) {
      g.add(part(ITEM_GEO.sphere, 0xff8f2e, x, y, z, r, r * 0.8, r, { metallic: true }));
    }
  }
  return g;
}

/** Wooden gate (two posts + crossbar + swinging door slab). */
export function createGate(): THREE.Group {
  const gate = new THREE.Group();
  for (const sx of [-1, 1]) {
    gate.add(box(0.24, 2.1, 0.24, 0x7a4a21, 1.15 * sx, 1.05, 0));
    gate.add(ball(0.17, 0x5d4037, 1.15 * sx, 2.2, 0));
  }
  gate.add(box(2.7, 0.22, 0.18, 0x8a5a2b, 0, 1.95, 0));
  const door = new THREE.Group();
  door.name = 'gate-door';
  door.position.set(-1.05, 0, 0);
  for (let i = 0; i < 4; i++) {
    door.add(box(0.42, 1.35, 0.09, i % 2 ? 0xa9743f : 0x9c6a36, 0.28 + i * 0.46, 0.78, 0));
  }
  door.add(box(1.95, 0.16, 0.12, 0x7a4a21, 1.0, 1.32, 0.06));
  door.add(box(1.95, 0.16, 0.12, 0x7a4a21, 1.0, 0.3, 0.06));
  gate.add(door);
  return gate;
}

/* ---------------- Field props for the newer extension fields ---------------- */

/** Corn stalk with cobs, for the cornfield. */
export function createCornStalk(): THREE.Group {
  const stalk = new THREE.Group();
  stalk.add(mesh(new THREE.CylinderGeometry(0.05, 0.07, 2.1, 7), 0x43a047, 0, 1.05, 0));
  for (const [y, rz] of [[0.7, 0.9], [1.15, -0.9], [1.55, 0.7]] as const) {
    const leaf = ball(0.42, 0x66bb3a, Math.sin(rz) * 0.35, y, 0);
    leaf.scale.set(1.3, 0.22, 0.45);
    leaf.rotation.z = rz;
    stalk.add(leaf);
  }
  for (const sx of [-1, 1]) {
    const cob = mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.55, 9), 0xffd43b, 0.2 * sx, 1.35, 0.08);
    cob.rotation.z = -0.5 * sx;
    stalk.add(cob);
  }
  const tassel = mesh(new THREE.ConeGeometry(0.16, 0.5, 8), 0xe8c48a, 0, 2.3, 0);
  stalk.add(tassel);
  return stalk;
}

/** Berry bush dotted with blueberries. */
export function createBerryBush(): THREE.Group {
  const bush = new THREE.Group();
  bush.add(mesh(new THREE.CylinderGeometry(0.09, 0.13, 0.5, 8), 0x6d421c, 0, 0.25, 0));
  bush.add(ball(0.72, 0x2e8b3a, 0, 0.95, 0));
  bush.add(ball(0.52, 0x37a047, -0.5, 0.75, 0.25));
  bush.add(ball(0.52, 0x43b455, 0.5, 0.8, -0.2));
  for (const [x, y, z] of [
    [-0.55, 1.15, 0.45], [0.3, 1.4, 0.4], [0.65, 0.95, 0.3], [-0.2, 0.8, 0.65],
    [0.05, 1.55, -0.1], [-0.7, 0.7, -0.2], [0.45, 1.2, -0.45],
  ] as const) {
    bush.add(ball(0.11, 0x3f51b5, x, y, z));
  }
  return bush;
}

/** Stacked beehive boxes (meadow prop and placeable share the model). */
export function createBeehive(): THREE.Group {
  const hive = new THREE.Group();
  hive.add(box(1.05, 0.16, 1.05, 0x8a5a2b, 0, 0.1, 0));
  for (let i = 0; i < 3; i++) {
    hive.add(box(0.92, 0.34, 0.92, i % 2 ? 0xffca28 : 0xffd54f, 0, 0.36 + i * 0.36, 0));
    hive.add(box(0.96, 0.07, 0.96, 0xf9a825, 0, 0.53 + i * 0.36, 0));
  }
  const roof = prismRoof(1.15, 0.42, 1.15, 0xc94f38);
  roof.position.y = 1.42;
  hive.add(roof);
  hive.add(box(0.4, 0.12, 0.06, 0x4e342e, 0, 0.3, 0.48));
  for (const [x, y, z] of [[0.65, 1.15, 0.35], [-0.6, 1.45, 0.2], [0.25, 1.75, -0.4]] as const) {
    hive.add(ball(0.09, 0xffd43b, x, y, z));
    hive.add(ball(0.055, 0x263238, x, y, z + 0.02));
  }
  return hive;
}

/** Flower bed clump: green mound with bright blooms. */
export function createFlowerClump(color: number): THREE.Group {
  const clump = new THREE.Group();
  const mound = ball(0.62, 0x43a047, 0, 0.28, 0);
  mound.scale.set(1.25, 0.55, 1);
  clump.add(mound);
  for (const [x, z] of [[-0.45, 0.2], [0, -0.25], [0.45, 0.15], [-0.2, -0.4], [0.25, 0.42], [0, 0.1]] as const) {
    clump.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.55, 6), 0x2e8b3a, x, 0.55, z));
    clump.add(ball(0.17, color, x, 0.9, z));
    clump.add(ball(0.08, 0x6d421c, x, 0.98, z + 0.06));
  }
  return clump;
}

/* ---------------- Placeable upgrade items (cleared lots) ---------------- */

/**
 * Buyable structure placed on a pad in a cleared forest lot.
 * Windmill blades carry userData.spin so Game.ts can rotate them.
 */
export function createPlaceable(id: PlaceableId): THREE.Group {
  const g = new THREE.Group();
  g.userData.placeable = id;
  if (id === 'sprinkler') {
    g.add(mesh(new THREE.CylinderGeometry(0.09, 0.12, 1.15, 9), 0x90a4ae, 0, 0.58, 0));
    g.add(mesh(new THREE.CylinderGeometry(0.34, 0.42, 0.22, 12), 0x546e7a, 0, 0.11, 0));
    g.add(ball(0.17, 0x42a5f5, 0, 1.28, 0));
    for (let i = 0; i < 4; i++) {
      const angle = (i / 4) * Math.PI * 2 + 0.4;
      const arm = box(0.85, 0.07, 0.07, 0x78909c, Math.cos(angle) * 0.42, 1.22, Math.sin(angle) * 0.42);
      arm.rotation.y = -angle;
      g.add(arm);
      for (let d = 0; d < 3; d++) {
        const dist = 0.75 + d * 0.42;
        g.add(ball(0.075 - d * 0.015, 0x64b5f6,
          Math.cos(angle) * dist, 1.35 + d * 0.22 - d * d * 0.16, Math.sin(angle) * dist));
      }
    }
  } else if (id === 'scarecrow') {
    g.add(mesh(new THREE.CylinderGeometry(0.07, 0.09, 2.5, 8), 0x7a4a21, 0, 1.25, 0));
    const arms = box(2.0, 0.11, 0.11, 0x7a4a21, 0, 1.95, 0);
    arms.rotation.z = 0.08;
    g.add(arms);
    g.add(box(0.72, 0.95, 0.34, 0x42a5f5, 0, 1.62, 0)); // shirt
    g.add(box(0.58, 0.62, 0.3, 0x5d4037, 0, 0.92, 0)); // trousers
    for (const sx of [-1, 1]) {
      g.add(ball(0.16, 0xf2c14e, 1.02 * sx, 1.98, 0)); // straw hands
      g.add(ball(0.14, 0xf2c14e, 0.18 * sx, 0.52, 0)); // straw feet
    }
    g.add(ball(0.36, 0xf7d774, 0, 2.48, 0)); // head
    g.add(ball(0.05, 0x263238, -0.12, 2.54, 0.32));
    g.add(ball(0.05, 0x263238, 0.12, 2.54, 0.32));
    const brim = mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.07, 16), 0xf6c453, 0, 2.76, 0);
    brim.rotation.z = 0.14;
    g.add(brim);
    g.add(ball(0.32, 0xffd166, 0.04, 2.84, 0));
  } else if (id === 'greenhouse') {
    g.add(box(2.1, 0.22, 1.7, 0x8a5a2b, 0, 0.11, 0));
    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(1.95, 1.25, 1.55),
      new THREE.MeshStandardMaterial({
        color: 0xb3e5fc, transparent: true, opacity: 0.42, roughness: 0.25, flatShading: true,
      }),
    );
    glass.position.y = 0.85;
    glass.castShadow = true;
    g.add(glass);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      g.add(box(0.1, 1.35, 0.1, 0x43a047, 0.98 * sx, 0.85, 0.78 * sz));
    }
    const roof = prismRoof(2.15, 0.62, 1.75, 0x81d4fa);
    roof.position.y = 1.48;
    g.add(roof);
    for (const x of [-0.55, 0, 0.55]) {
      g.add(ball(0.3, 0x43b455, x, 0.55, 0));
      g.add(ball(0.11, 0xe53935, x + 0.16, 0.78, 0.18));
    }
  } else if (id === 'storageShed') {
    g.add(box(1.9, 1.55, 1.6, 0xa9743f, 0, 0.78, 0));
    const roof = prismRoof(2.25, 0.75, 1.95, 0x6d4c41);
    roof.position.y = 1.55;
    g.add(roof);
    g.add(box(0.85, 1.25, 0.1, 0x7c5225, 0, 0.66, 0.82));
    g.add(ball(0.06, 0xffd43b, 0.3, 0.68, 0.9));
    g.add(box(0.55, 0.55, 0.08, 0xfff8ec, -0.58, 1.12, 0.82));
    g.add(box(0.42, 0.42, 0.09, 0x7ec8e3, -0.58, 1.12, 0.83));
    const crate = createCrate('apple');
    crate.position.set(1.25, 0, 0.55);
    crate.scale.setScalar(0.8);
    g.add(crate);
  } else if (id === 'windmill') {
    const tower = mesh(new THREE.CylinderGeometry(0.42, 0.72, 3.1, 10), 0xf7f3e8, 0, 1.55, 0);
    g.add(tower);
    g.add(box(0.55, 0.95, 0.1, 0x7c5225, 0, 0.5, 0.62));
    const cap = mesh(new THREE.ConeGeometry(0.62, 0.8, 10), 0xc94f38, 0, 3.45, 0);
    g.add(cap);
    const blades = new THREE.Group();
    blades.name = 'windmill-blades';
    blades.userData.spin = true;
    blades.position.set(0, 3.15, 0.62);
    for (let i = 0; i < 4; i++) {
      const blade = box(0.34, 1.55, 0.06, 0xfff3d6, 0, 0.85, 0);
      const holder = new THREE.Group();
      holder.rotation.z = (i / 4) * Math.PI * 2 + 0.4;
      holder.add(blade);
      blades.add(holder);
    }
    blades.add(ball(0.17, 0x8a5a2b, 0, 0, 0.05));
    g.add(blades);
  } else {
    // beehive
    const hive = createBeehive();
    hive.scale.setScalar(1.25);
    g.add(hive);
  }
  return g;
}
