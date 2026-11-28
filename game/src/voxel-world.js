// 28 Nov revision: same seeded island, restaged for the monotonic tide 6.1-9.6-14.8-26.5 and the first-person mining/building cues.
// Seeded world generation for The Rising Quarry.
//
// The island is carved into three flat terrace treads between cliff risers,
// each tread ringed with a collapsed causeway and rope posts so the waterline
// has buildings to cut through. A spiral stair climbs the mesa to the beacon
// with one three-step gap punched out of it: the summit needs a final block.
// Eight Suncore veins are buried in the rock, one of them sunk in a basin
// below the starting tide.

import { WORLD, TERRACES, SUMMIT, BEACON, BLOCK } from './config.js';

/** Deterministic 32-bit hash of a grid cell, as a float in [0, 1). */
function hash2(x, z, seed) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Bilinear value noise over the hash, smoothstepped. */
function valueNoise(x, z, seed) {
  const x0 = Math.floor(x);
  const z0 = Math.floor(z);
  const fx = x - x0;
  const fz = z - z0;
  const sx = fx * fx * (3 - 2 * fx);
  const sz = fz * fz * (3 - 2 * fz);
  const a = hash2(x0, z0, seed);
  const b = hash2(x0 + 1, z0, seed);
  const c = hash2(x0, z0 + 1, seed);
  const d = hash2(x0 + 1, z0 + 1, seed);
  const ab = a + (b - a) * sx;
  const cd = c + (d - c) * sx;
  return ab + (cd - ab) * sz;
}

/** Three octaves of value noise, in [0, 1). */
function fbm(x, z, seed, octaves = 3) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise(x, z, seed + i * 101) * amp;
    norm += amp;
    x *= 2.03;
    z *= 2.03;
    amp *= 0.5;
  }
  return sum / norm;
}

/** A small flat islet far enough out to read as open water around it. */
function isletHeight(x, z) {
  const islets = [
    [18, 100, 11, 11],
    [106, 30, 8, 9],
    [98, 100, 6, 8],
  ];
  let best = -99;
  for (const [ix, iz, radius, top] of islets) {
    const d = Math.hypot(x - ix, z - iz);
    if (d < radius) best = Math.max(best, top - (d / radius) * (d / radius) * 3.5);
  }
  return Math.round(best);
}

/** The height of one column of the archipelago, before ruins are laid on it. */
function columnHeight(x, z, seed) {
  const half = WORLD.half;
  const dx = x + 0.5 - half;
  const dz = z + 0.5 - half;
  // An ellipse plus a low-frequency warp gives the rim coves and buttresses.
  let r = Math.hypot(dx * 0.98, dz * 1.03) + (fbm(x * 0.055, z * 0.055, seed, 3) - 0.5) * 9;

  let h;
  if (r < SUMMIT.radius) h = SUMMIT.y;
  else if (r < 11) h = 28 - (r - 5) * (8 / 6);
  else if (r < 20) h = 20;
  else if (r < 23) h = 20 - (r - 20) * (7 / 3);
  else if (r < 33) h = 13;
  else if (r < 36) h = 13 - (r - 33) * (8 / 3);
  else if (r < 46) h = 5;
  else if (r < 49) h = 5 - (r - 46) * (2 / 3);
  else if (r < 58) h = 3;
  else if (r < 65) h = 3 - (r - 58) * (5 / 7);
  else h = -3 - (r - 65) * 0.12;

  h = Math.max(h, isletHeight(x, z));
  // Rough up treads only so summits and terrace floors still take stairs.
  if (h > 2) h += (valueNoise(x * 0.33, z * 0.33, seed + 31) - 0.5) * 0.7;
  return Math.max(0, Math.round(h));
}

/** The block a column's top course is made of. One colour per terrace band. */
function surfaceKind(h) {
  if (h <= 7) return BLOCK.AMBER_SAND;
  if (h <= 17) return BLOCK.MOSS_STONE;
  if (h <= 25) return BLOCK.SLATE_ROCK;
  return BLOCK.CAUSEWAY;
}

/** The block just under the top course. */
function subsurfaceKind(h) {
  if (h >= 18) return BLOCK.SLATE_ROCK;
  if (h >= 8) return BLOCK.MOSS_STONE;
  return BLOCK.AMBER_SAND;
}

/**
 * The voxel grid. A flat Uint8Array indexable as blocks[x + size*(z + size*y)],
 * with a cached surface height per column so collisions and staging scenes stay
 * cheap. Editing a column keeps that cache honest.
 */
export class VoxelWorld {
  constructor(seed = WORLD.seed) {
    this.size = WORLD.size;
    this.height = WORLD.height;
    this.half = WORLD.half;
    this.seed = seed;
    this.blocks = new Uint8Array(this.size * this.size * this.height);
    this.topAt = new Int16Array(this.size * this.size).fill(-1);
    this.sunCoreSites = [];
    this.ropeRuns = [];
    this.beacon = { ...BEACON };
    generateQuarryArchipelago(this, seed);
  }

  index(x, y, z) {
    return x + this.size * (z + this.size * y);
  }

  inBounds(x, y, z) {
    return x >= 0 && z >= 0 && y >= 0 && x < this.size && z < this.size && y < this.height;
  }

  get(x, y, z) {
    if (x < 0 || z < 0 || y < 0 || x >= this.size || z >= this.size || y >= this.height) return BLOCK.AIR;
    return this.blocks[this.index(x, y, z)];
  }

  set(x, y, z, kind) {
    if (x < 0 || z < 0 || y < 0 || x >= this.size || z >= this.size || y >= this.height) return;
    this.blocks[this.index(x, y, z)] = kind;
    const col = x + z * this.size;
    const top = this.topAt[col];
    if (kind !== BLOCK.AIR) {
      if (y > top) this.topAt[col] = y;
    } else if (y === top) {
      let y2 = y - 1;
      while (y2 >= 0 && this.blocks[this.index(x, y2, z)] === BLOCK.AIR) y2--;
      this.topAt[col] = y2;
    }
  }

  isSolid(x, y, z) {
    return this.get(x, y, z) !== BLOCK.AIR;
  }

  /** The topmost solid block in a column, or -1 for open water. */
  heightAt(x, z) {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    if (ix < 0 || iz < 0 || ix >= this.size || iz >= this.size) return -1;
    return this.topAt[ix + iz * this.size];
  }

  /** Whether an axis-aligned box overlaps any solid block. */
  boxHits(x, y, z, halfWidth, height) {
    const x0 = Math.floor(x - halfWidth);
    const x1 = Math.floor(x + halfWidth);
    const z0 = Math.floor(z - halfWidth);
    const z1 = Math.floor(z + halfWidth);
    const y0 = Math.floor(y + 0.02);
    const y1 = Math.floor(y + height);
    for (let bx = x0; bx <= x1; bx++) {
      for (let bz = z0; bz <= z1; bz++) {
        for (let by = y0; by <= y1; by++) {
          if (this.isSolid(bx, by, bz)) return true;
        }
      }
    }
    return false;
  }

  /**
   * The nearest place where a ledge meets open water within `radius` blocks of
   * (x, z): the point the brine splashes over when a block is mined nearby.
   * Returns {x, y, z} or null.
   */
  closestShore(x, z, tideLevel, radius = 16) {
    const cx = Math.floor(x);
    const cz = Math.floor(z);
    for (let ring = 1; ring <= radius; ring++) {
      let best = null;
      let bestDist = Infinity;
      for (let dz = -ring; dz <= ring; dz++) {
        for (let dx = -ring; dx <= ring; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== ring) continue;
          const bx = cx + dx;
          const bz = cz + dz;
          const h = this.heightAt(bx, bz);
          if (h < tideLevel - 0.4) continue;
          const wet = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([ox, oz]) => this.heightAt(bx + ox, bz + oz) < tideLevel - 0.2);
          if (!wet) continue;
          const dist = dx * dx + dz * dz;
          if (dist < bestDist) {
            bestDist = dist;
            best = { x: bx + 0.5, y: tideLevel, z: bz + 0.5 };
          }
        }
      }
      if (best) return best;
    }
    return null;
  }
}

/** Lay the collapsed causeway rings and their rope posts on each tread. */
function buildRuinedTerraces(world) {
  const { half, seed } = world;
  world.ropeRuns = [];
  TERRACES.forEach((band, bandIndex) => {
    const radius = (band.inner + band.outer) * 0.5;
    const steps = Math.round(radius * 2 * Math.PI * 0.85);
    const run = [];
    let lastPost = null;
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const x = Math.round(half + Math.cos(a) * radius);
      const z = Math.round(half + Math.sin(a) * radius);
      const ground = world.heightAt(x, z);
      const broken = hash2(i, bandIndex * 37 + 5, seed);
      if (ground < 2 || broken < 0.26) {
        lastPost = null;
        continue;
      }
      const y = Math.max(ground + 1, band.floorY + 1);
      world.set(x, y, z, BLOCK.CAUSEWAY);
      if (broken > 0.88) world.set(x, y + 1, z, BLOCK.CAUSEWAY);
      if (i % 7 === 0) {
        const px = Math.round(half + Math.cos(a) * (radius + 1.4));
        const pz = Math.round(half + Math.sin(a) * (radius + 1.4));
        const pg = world.heightAt(px, pz);
        if (pg < 2) {
          lastPost = null;
          continue;
        }
        world.set(px, pg + 1, pz, BLOCK.ROPE_POST);
        world.set(px, pg + 2, pz, BLOCK.ROPE_POST);
        if (lastPost) {
          run.push([lastPost[0], lastPost[1], lastPost[2], px + 0.5, pg + 2.55, pz + 0.5]);
        }
        lastPost = [px + 0.5, pg + 2.55, pz + 0.5];
      }
    }
    if (run.length > 0) world.ropeRuns.push(run);
  });
}

/** Set a run of steps from one tread to the next, clearing headroom over each. */
function layAscendingStair(world, angle, r0, r1, y0, y1, steps) {
  const { half } = world;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = angle + t * 0.5;
    const r = r0 + (r1 - r0) * t;
    const x = Math.round(half + Math.cos(a) * r);
    const z = Math.round(half + Math.sin(a) * r);
    const y = Math.round(y0 + (y1 - y0) * t);
    for (let dy = 1; dy <= 3; dy++) world.set(x, y + dy, z, BLOCK.AIR);
    world.set(x, y, z, BLOCK.CAUSEWAY);
    world.set(x, y - 1, z, world.get(x, y - 1, z) || BLOCK.SLATE_ROCK);
  }
}

/** The spiral stair to the summit, with one three-step gap to build over. */
function carveSummitStair(world) {
  const { half } = world;
  const steps = 44;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = -Math.PI * 0.55 + t * 4.9;
    const r = 17.5 - t * 13.4;
    const x = Math.round(half + Math.cos(a) * r);
    const z = Math.round(half + Math.sin(a) * r);
    const y = Math.round(21 + t * 7);
    for (let dy = 1; dy <= 3; dy++) world.set(x, y + dy, z, BLOCK.AIR);
    // The gap: three consecutive steps knocked out near the top, so the last
    // climb costs a placed block (or a final mine) at the beacon.
    const inGap = i >= 29 && i <= 31;
    world.set(x, y, z, inGap ? BLOCK.AIR : BLOCK.CAUSEWAY);
  }
}

/** Bury seven Suncore veins in the rock and sink the eighth in a brine basin. */
function burySuncores(world) {
  const { half, seed } = world;
  const plans = [
    { angle: 1.55, radius: 29, depth: 4 },
    { angle: 3.45, radius: 26, depth: 3 },
    { angle: 5.5, radius: 30, depth: 5 },
    { angle: 0.85, radius: 16, depth: 3 },
    { angle: 3.95, radius: 17, depth: 4 },
    { angle: 2.95, radius: 8, depth: 2 },
    { angle: 4.85, radius: 6.5, depth: 3 },
  ];
  plans.forEach((plan, i) => {
    const x = Math.round(half + Math.cos(plan.angle) * plan.radius);
    const z = Math.round(half + Math.sin(plan.angle) * plan.radius);
    const ground = world.heightAt(x, z);
    const y = Math.max(2, ground - plan.depth);
    world.set(x, y, z, BLOCK.SUNCORE);
    world.sunCoreSites.push({ x, y, z, index: i, drowned: false });
  });

  // The drowned vein: an open shaft through the first tread, then a tunnel east
  // under solid rock into a flooded chamber. You cannot reach it from above;
  // you have to dive, swim the tunnel, mine, and swim out on one breath.
  const bx = half + 40;
  const bz = half;
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      for (let y = 2; y <= 6; y++) world.set(bx + dx, y, bz + dz, BLOCK.AIR);
    }
  }
  for (let x = bx; x <= bx + 5; x++) {
    for (let y = 3; y <= 4; y++) {
      for (let dz = -1; dz <= 1; dz++) world.set(x, y, bz + dz, BLOCK.AIR);
    }
  }
  for (let dx = 4; dx <= 6; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      for (let y = 2; y <= 4; y++) world.set(bx + dx, y, bz + dz, BLOCK.AIR);
    }
  }
  world.set(bx + 5, 2, bz, BLOCK.SUNCORE);
  world.sunCoreSites.push({ x: bx + 5, y: 2, z: bz, index: 7, drowned: true });
}

/** The beacon plinth on the summit: a two-block dais 5x5, cleared above. */
function buildBeacon(world) {
  const { x, z } = world.beacon;
  const ground = world.heightAt(x, z);
  for (let dx = -2; dx <= 2; dx++) {
    for (let dz = -2; dz <= 2; dz++) {
      world.set(x + dx, ground, z + dz, BLOCK.BEACON_STONE);
      for (let h = 1; h <= 4; h++) world.set(x + dx, ground + h, z + dz, BLOCK.AIR);
    }
  }
  // One course high, so the dais is a step the player can jump onto rather
  // than a two-block wall that would need a placed block after the win is due.
  world.set(x, ground + 1, z, BLOCK.BEACON_STONE);
  world.beacon.groundY = ground;
}

/** Build the fixed island. Same seed, same island, every run and every shot. */
export function generateQuarryArchipelago(world, seed = WORLD.seed) {
  const size = world.size;
  for (let z = 0; z < size; z++) {
    for (let x = 0; x < size; x++) {
      const h = columnHeight(x, z, seed);
      const surface = surfaceKind(h);
      const sub = subsurfaceKind(h);
      for (let y = 0; y <= h; y++) {
        let kind;
        if (y === h) kind = surface;
        else if (y > h - 4) kind = sub;
        else kind = h > 1 ? BLOCK.SLATE_ROCK : BLOCK.BASALT;
        world.set(x, y, z, kind);
      }
    }
  }

  buildRuinedTerraces(world);
  layAscendingStair(world, 0.35, 37, 24, 5, 13, 11);
  layAscendingStair(world, 3.55, 34, 21, 13, 21, 11);
  carveSummitStair(world);
  burySuncores(world);
  buildBeacon(world);
  return world;
}
