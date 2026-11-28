// Mining and placing: a voxel raycast to whatever the crosshair is on, a solid
// translucent cube showing where the next block would land, break particles,
// and the two verbs' consequences handed to the session (the tide for mining,
// the aim for placing).

import * as THREE from '../vendor/three.module.min.js';
import { PLAYER, BLOCK, BLOCK_COLORS, BEACON } from './config.js';

/**
 * Walk a voxel grid with the Amanatides & Woo DDA and return the first solid
 * block along the ray plus the empty cell in front of it (where a block would
 * be placed), or nulls when the ray reaches nothing.
 */
export function resolveTargetedBlock(world, origin, direction, reach) {
  let x = Math.floor(origin.x);
  let y = Math.floor(origin.y);
  let z = Math.floor(origin.z);
  const dir = direction.clone().normalize();
  const stepX = dir.x > 0 ? 1 : -1;
  const stepY = dir.y > 0 ? 1 : -1;
  const stepZ = dir.z > 0 ? 1 : -1;
  const tDeltaX = Math.abs(1 / dir.x);
  const tDeltaY = Math.abs(1 / dir.y);
  const tDeltaZ = Math.abs(1 / dir.z);
  let tMaxX = dir.x === 0 ? Infinity : ((dir.x > 0 ? x + 1 - origin.x : origin.x - x) / Math.abs(dir.x));
  let tMaxY = dir.y === 0 ? Infinity : ((dir.y > 0 ? y + 1 - origin.y : origin.y - y) / Math.abs(dir.y));
  let tMaxZ = dir.z === 0 ? Infinity : ((dir.z > 0 ? z + 1 - origin.z : origin.z - z) / Math.abs(dir.z));

  let normal = null;
  for (let i = 0; i < 160; i++) {
    if (world.isSolid(x, y, z)) {
      return {
        hit: { x, y, z },
        normal,
        placement: normal ? { x: x + normal[0], y: y + normal[1], z: z + normal[2] } : null,
      };
    }
    if (tMaxX < tMaxY && tMaxX < tMaxZ) {
      if (tMaxX > reach) break;
      x += stepX;
      normal = [-stepX, 0, 0];
      tMaxX += tDeltaX;
    } else if (tMaxY < tMaxZ) {
      if (tMaxY > reach) break;
      y += stepY;
      normal = [0, -stepY, 0];
      tMaxY += tDeltaY;
    } else {
      if (tMaxZ > reach) break;
      z += stepZ;
      normal = [0, 0, -stepZ];
      tMaxZ += tDeltaZ;
    }
  }
  return { hit: null, normal: null, placement: null };
}

/** The two verbs, their feedback, and the aiming cube. */
export class BlockInteraction {
  constructor(world, renderer, session) {
    this.world = world;
    this.renderer = renderer;
    this.session = session;
    this.controls = session.controls;
    this.lastMinedKind = BLOCK.CAUSEWAY;
    this.aimTarget = { hit: null, normal: null, placement: null };

    const geometry = new THREE.BoxGeometry(0.98, 0.98, 0.98);
    const material = new THREE.MeshBasicMaterial({
      color: 0xa9fff0,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.cube = new THREE.Mesh(geometry, material);
    this.cube.visible = false;
    this.cube.renderOrder = 5;
    renderer.scene.add(this.cube);
  }

  eyePosition() {
    return new THREE.Vector3(this.controls.position.x, this.controls.position.y + PLAYER.eye, this.controls.position.z);
  }

  currentTarget() {
    return resolveTargetedBlock(this.world, this.eyePosition(), this.controls.direction(), PLAYER.reach);
  }

  /** Keep the placement cube on the cell the crosshair is aimed at. */
  update() {
    if (this.session.state !== 'playing') {
      this.cube.visible = false;
      return;
    }
    const target = this.currentTarget();
    this.aimTarget = target;
    const p = target.placement;
    this.cube.visible = !!p && !this.world.isSolid(p.x, p.y, p.z);
    if (this.cube.visible) this.cube.position.set(p.x + 0.5, p.y + 0.5, p.z + 0.5);
  }

  /** Break the targeted block. Returns the broken cell, or null. */
  mine() {
    const target = this.currentTarget();
    if (!target.hit) return null;
    const { x, y, z } = target.hit;
    const kind = this.world.get(x, y, z);
    if (kind === BLOCK.AIR) return null;

    this.world.set(x, y, z, BLOCK.AIR);
    this.renderer.rebuildAt(x, y, z);
    const hex = BLOCK_COLORS[kind] ?? 0xd8a45a;
    this.renderer.effects.burst(x + 0.5, y + 0.5, z + 0.5, hex, 18, 3.4);
    if (kind !== BLOCK.SUNCORE) this.lastMinedKind = kind;
    this.session.onBlockMined({ x, y, z, kind });
    return target.hit;
  }

  /** Place the last-mined kind on the aimed face. Returns the placed cell, or null. */
  place() {
    const target = this.currentTarget();
    if (!target.placement) return null;
    const p = target.placement;
    if (!this.world.inBounds(p.x, p.y, p.z) || this.world.isSolid(p.x, p.y, p.z)) return null;

    const kind = this.lastMinedKind === BLOCK.SUNCORE ? BLOCK.CAUSEWAY : this.lastMinedKind;
    // A block placed in the cell the feet occupy is legal: it lifts the player
    // onto it, so a shaft never soft-locks you at the bottom. The feet settle a
    // couple of centimetres into the surface they rest on, so match the cell to
    // the footprint and the feet height with that sink taken into account.
    const feetY = this.controls.position.y;
    const overlaps = this.controls.blocksPlayer(p.x, p.y, p.z);
    const liftsPlayer =
      this.controls.overlapsColumn(p.x, p.z) && p.y + 1 >= feetY - 0.08 && p.y <= feetY + 0.35;
    if (overlaps && !liftsPlayer) return null;

    this.world.set(p.x, p.y, p.z, kind);
    this.renderer.rebuildAt(p.x, p.y, p.z);
    this.renderer.effects.burst(p.x + 0.5, p.y + 0.5, p.z + 0.5, BLOCK_COLORS[kind] ?? 0xc4b18a, 8, 1.8);
    this.session.playBlockPlacedCue();
    if (liftsPlayer) {
      this.controls.position.y = p.y + 1;
      this.controls.velocity.y = 0;
      this.controls.onGround = true;
    }
    this.session.onBlockPlaced({ x: p.x, y: p.y, z: p.z, kind });
    return p;
  }

  distanceToBeacon(x, z) {
    return Math.hypot(x + 0.5 - (BEACON.x + 0.5), z + 0.5 - (BEACON.z + 0.5));
  }
}
