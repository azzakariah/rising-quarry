// The generated world. One seeded island-archipelago at dusk: a stepped mesa
// with a beacon plinth, three pre-drowned terrace shelves joined by ruined
// causeways and rope posts, amber lowlands the brine crosses first, two
// outlying islets, and eight Suncore veins (one of them sunk below the tide).
// Everything here is deterministic from WORLD.seed, so every screenshot and
// every run shows the same island.

import { WORLD, TERRAIN, SUN, BEACON, BLOCKS } from './config.js';

const { AIR, SAND, MOSS, SLATE, MESA, CAUSEWAY, DRIFTWOOD, SUNCORE } = BLOCKS;

// ---------------------------------------------------------------- noise

/** A tiny deterministic PRNG, so the island is identical on every load. */
export function makeRng(seed) {
  let state = seed >>> 0 || 1;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(seed, x, y) {
  let h = (seed ^ Math.imul(x, 374761393) ^ Math.imul(y, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const smooth = (t) => t * t * (3 - 2 * t);

/** Smooth value noise in [0,1), cheap enough to call per column at load. */
export function noise2(seed, x, y) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const u = smooth(x - xi);
  const v = smooth(y - yi);
  const a = hash2(seed, xi, yi);
  const b = hash2(seed, xi + 1, yi);
  const c = hash2(seed, xi, yi + 1);
  const d = hash2(seed, xi + 1, yi + 1);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

/** Two octaves of noise, centred on zero, for the island's ragged outline. */
function wobble(seed, x, z) {
  return (noise2(seed, x * 0.11, z * 0.11) - 0.5) * 5.2 + (noise2(seed + 91, x * 0.35, z * 0.35) - 0.5) * 1.6;
}

// ---------------------------------------------------------------- the world

export class VoxelWorld {
  constructor(seed = WORLD.seed) {
    this.seed = seed;
    this.sizeX = WORLD.sizeX;
    this.sizeZ = WORLD.sizeZ;
    this.height = WORLD.height;
    this.blocks = new Uint8Array(this.sizeX * this.sizeZ * this.height);
    this.sunCoreSites = [];
    this.dirtyChunks = new Set();
  }

  index(x, y, z) {
    return (y * this.sizeZ + z) * this.sizeX + x;
  }

  inBounds(x, y, z) {
    return x >= 0 && z >= 0 && x < this.sizeX && z < this.sizeZ && y >= 0 && y < this.height;
  }

  get(x, y, z) {
    if (x < 0 || z < 0 || x >= this.sizeX || z >= this.sizeZ) return AIR;
    if (y < 0) return SLATE; // bedrock
    if (y >= this.height) return AIR;
    return this.blocks[this.index(x, y, z)];
  }

  set(x, y, z, kind) {
    if (!this.inBounds(x, y, z)) return;
    this.blocks[this.index(x, y, z)] = kind;
    this.markDirty(x, z);
  }

  /** Out-of-bounds rock counts as solid so the player can never walk off the mesh. */
  isSolid(x, y, z) {
    if (x < 0 || z < 0 || x >= this.sizeX || z >= this.sizeZ) return false;
    if (y < 0) return true;
    if (y >= this.height) return false;
    return this.blocks[this.index(x, y, z)] !== AIR;
  }

  markDirty(x, z) {
    const c = WORLD.chunk;
    this.dirtyChunks.add(`${Math.floor(x / c)},${Math.floor(z / c)}`);
  }

  heightAt(x, z) {
    for (let y = this.height - 1; y >= 0; y--) if (this.get(x, y, z) !== AIR) return y;
    return -1;
  }

  /** The first solid block along a ray, with the face normal that was crossed. */
  raycast(origin, direction, maxDistance) {
    let x = Math.floor(origin.x);
    let y = Math.floor(origin.y);
    let z = Math.floor(origin.z);
    const stepX = direction.x > 0 ? 1 : -1;
    const stepY = direction.y > 0 ? 1 : -1;
    const stepZ = direction.z > 0 ? 1 : -1;
    const inv = (v) => (v === 0 ? Infinity : Math.abs(1 / v));
    const tDeltaX = inv(direction.x);
    const tDeltaY = inv(direction.y);
    const tDeltaZ = inv(direction.z);
    let tMaxX = direction.x === 0 ? Infinity : ((direction.x > 0 ? Math.floor(origin.x) + 1 - origin.x : origin.x - Math.floor(origin.x)) * tDeltaX);
    let tMaxY = direction.y === 0 ? Infinity : ((direction.y > 0 ? Math.floor(origin.y) + 1 - origin.y : origin.y - Math.floor(origin.y)) * tDeltaY);
    let tMaxZ = direction.z === 0 ? Infinity : ((direction.z > 0 ? Math.floor(origin.z) + 1 - origin.z : origin.z - Math.floor(origin.z)) * tDeltaZ);
    let normal = { x: 0, y: 0, z: 0 };
    let travelled = 0;
    while (travelled <= maxDistance) {
      if (this.isSolid(x, y, z) && y >= 0) {
        return { x, y, z, normal, distance: travelled, kind: this.get(x, y, z) };
      }
      if (tMaxX < tMaxY && tMaxX < tMaxZ) {
        x += stepX;
        travelled = tMaxX;
        tMaxX += tDeltaX;
        normal = { x: -stepX, y: 0, z: 0 };
      } else if (tMaxY < tMaxZ) {
        y += stepY;
        travelled = tMaxY;
        tMaxY += tDeltaY;
        normal = { x: 0, y: -stepY, z: 0 };
      } else {
        z += stepZ;
        travelled = tMaxZ;
        tMaxZ += tDeltaZ;
        normal = { x: 0, y: 0, z: -stepZ };
      }
    }
    return null;
  }
}

// ---------------------------------------------------------------- generation

/** Which block a shelf's walking surface is made of: strata by altitude. */
function surfaceKindFor(top) {
  if (top >= 22) return MESA;
  if (top >= 17) return SLATE;
  if (top >= 12) return MOSS;
  return SAND;
}

/** The shelf height for a point, from the island's stepped radius bands. */
function shelfTop(world, x, z) {
  const dx = x - TERRAIN.centerX;
  const dz = z - TERRAIN.centerZ;
  let radius = Math.sqrt(dx * dx + dz * dz) + wobble(world.seed, x, z);
  for (const shelf of TERRAIN.shelves) {
    if (radius < shelf.radius) return shelf.top;
  }
  // Outside the last shelf: a shallow reef that drops to the sea floor.
  const over = Math.max(0, radius - TERRAIN.shelves[TERRAIN.shelves.length - 1].radius);
  return Math.max(TERRAIN.seaFloor, Math.round(6 - over * 0.55));
}

function pickIsletTop(x, z) {
  for (const islet of TERRAIN.islets) {
    const dx = x - islet.x;
    const dz = z - islet.z;
    const d = Math.sqrt(dx * dx + dz * dz);
    if (d < islet.radius) return Math.round(islet.top + (islet.radius - d) * 0.22);
  }
  return null;
}

function fillColumn(world, x, z, top) {
  const surface = surfaceKindFor(top);
  for (let y = 0; y <= top; y++) {
    let kind;
    if (y > top - 3) kind = surface;
    else kind = y > 3 ? SLATE : CAUSEWAY;
    world.blocks[world.index(x, y, z)] = kind;
  }
}

/** A ruined walkway that lies ON the ground, so nothing floats over the brine. */
function layCauseway(world, x0, z0, x1, z1, rng, gapChance = 0.26) {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const steps = Math.max(Math.abs(dx), Math.abs(dz)) * 2;
  let postClock = 0;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = Math.round(x0 + dx * t);
    const z = Math.round(z0 + dz * t);
    if (x < 1 || z < 1 || x >= world.sizeX - 1 || z >= world.sizeZ - 1) continue;
    if (rng() < gapChance) {
      postClock = 0;
      continue;
    }
    const ground = world.heightAt(x, z);
    if (ground < 1) continue;
    const y = ground + 1;
    if (world.get(x, y, z) === AIR) world.set(x, y, z, CAUSEWAY);
    // A pale rope post every few blocks, two high, leaning on nothing.
    postClock++;
    if (postClock % 5 === 0 && world.get(x, y + 1, z) === AIR) {
      world.set(x, y + 1, z, DRIFTWOOD);
      if (rng() < 0.45) world.set(x, y + 2, z, DRIFTWOOD);
    }
  }
}

/** The terraces' ruins: radial spokes of old causeway across every shelf. */
function layTerraceRuins(world, rng) {
  const spokes = [0.3, 1.9, 3.5, 5.0];
  for (const height of TERRAIN.terraceHeights) {
    const shelf = TERRAIN.shelves.find((s) => s.top === height);
    if (!shelf) continue;
    for (const angle of spokes) {
      const inner = (shelf.radius - 7) * 0.9;
      const outer = shelf.radius - 1;
      const x0 = TERRAIN.centerX + Math.cos(angle) * inner;
      const z0 = TERRAIN.centerZ + Math.sin(angle) * inner;
      const x1 = TERRAIN.centerX + Math.cos(angle) * outer;
      const z1 = TERRAIN.centerZ + Math.sin(angle) * outer;
      layCauseway(world, x0, z0, x1, z1, rng, 0.3);
    }
  }
  // Two long ruined causeways running out across the lowland toward the islets.
  layCauseway(world, 40, 56, 24, 32, rng, 0.34);
  layCauseway(world, 50, 52, 72, 66, rng, 0.34);
}

/** Carve the Suncore veins: exposed in cliff faces, buried in the rock, one drowned. */
function seedSuncoreVeins(world, rng) {
  const sites = [];
  const playable = TERRAIN.shelves.filter((s) => s.top >= 9);
  // Four veins buried a few blocks under the shelves, spread around the island.
  const buriedAngles = [0.9, 2.5, 4.0, 5.6];
  for (const angle of buriedAngles) {
    const shelf = playable[Math.floor(rng() * playable.length)];
    const radius = shelf.radius * (0.55 + rng() * 0.3);
    const x = Math.round(TERRAIN.centerX + Math.cos(angle) * radius);
    const z = Math.round(TERRAIN.centerZ + Math.sin(angle) * radius);
    const top = world.heightAt(x, z);
    if (top < 3) continue;
    const depth = SUN.veinDepthMin + Math.floor(rng() * (SUN.veinDepthMax - SUN.veinDepthMin + 1));
    const y = Math.max(2, top - depth);
    world.set(x, y, z, SUNCORE);
    world.set(x, y + 1, z, SUNCORE);
    sites.push({ x, y, z, drowned: false, collected: false });
  }
  // Three veins exposed on cliff faces, so they glow from a distance.
  const faceAngles = [1.2, 3.4, 4.9];
  for (const angle of faceAngles) {
    let placed = false;
    for (let attempt = 0; attempt < 40 && !placed; attempt++) {
      const radius = 16 + rng() * 20;
      const a = angle + (rng() - 0.5) * 0.9;
      const x = Math.round(TERRAIN.centerX + Math.cos(a) * radius);
      const z = Math.round(TERRAIN.centerZ + Math.sin(a) * radius);
      const top = world.heightAt(x, z);
      if (top < 6) continue;
      // A cliff face looks like a column far taller than its neighbour.
      const neighbour = world.heightAt(x + 1, z);
      if (top - neighbour < 2) continue;
      const y = top - 1 - Math.floor(rng() * 2);
      if (y < 3) continue;
      world.set(x, y, z, SUNCORE);
      sites.push({ x, y, z, drowned: false, collected: false });
      placed = true;
    }
  }
  // The drowned vein: one block, low in the amber sand under the waterline, so
  // digging it out means working a shaft that is already full of brine.
  const d = SUN.drownedVein;
  world.set(d.x, d.y, d.z, SUNCORE);
  sites.push({ x: d.x, y: d.y, z: d.z, drowned: true, collected: false });

  // Keep the count exact: if the cliff pass dropped one, bury a spare.
  let guard = 0;
  while (sites.length < SUN.count && guard++ < 60) {
    const angle = rng() * Math.PI * 2;
    const radius = 10 + rng() * 26;
    const x = Math.round(TERRAIN.centerX + Math.cos(angle) * radius);
    const z = Math.round(TERRAIN.centerZ + Math.sin(angle) * radius);
    const top = world.heightAt(x, z);
    if (top < 6) continue;
    const y = Math.max(2, top - (3 + Math.floor(rng() * 4)));
    world.set(x, y, z, SUNCORE);
    sites.push({ x, y, z, drowned: false, collected: false });
  }
  world.sunCoreSites = sites;
}

/** The beacon's plinth: a small stepped pillar on the mesa crown. */
function raiseBeaconPlinth(world) {
  const { x, z, baseY } = BEACON;
  for (let ox = -1; ox <= 1; ox++) {
    for (let oz = -1; oz <= 1; oz++) {
      world.set(x + ox, baseY, z + oz, MESA);
      world.set(x + ox, baseY + 1, z + oz, MESA);
    }
  }
  for (let ox = -1; ox <= 1; ox++) {
    for (let oz = -1; oz <= 1; oz++) {
      if (Math.abs(ox) === 1 && Math.abs(oz) === 1) continue;
      if (ox === 0 && oz === 0) {
        world.set(x, baseY + 2, z, SUNCORE);
      } else {
        world.set(x + ox, baseY + 2, z + oz, CAUSEWAY);
      }
    }
  }
}

/**
 * Build the island. The order matters: shape first, strata, then ruins, the
 * beacon, and the veins last so nothing overwrites them.
 */
export function generateQuarryArchipelago(seed = WORLD.seed) {
  const world = new VoxelWorld(seed);
  const rng = makeRng(seed);

  for (let x = 0; x < world.sizeX; x++) {
    for (let z = 0; z < world.sizeZ; z++) {
      const islet = pickIsletTop(x, z);
      const top = islet !== null ? islet : shelfTop(world, x, z);
      if (top < TERRAIN.seaFloor) continue;
      fillColumn(world, x, z, top);
      if (islet === null) {
        // Ragged sand skirt right at the water's edge.
        if (top <= TERRAIN.shelves[TERRAIN.shelves.length - 1].top) {
          for (let y = top + 1; y <= top + 1; y++) {
            if (noise2(seed + 7, x * 0.4, z * 0.4) > 0.72 && world.get(x, y, z) === AIR) world.set(x, y, z, SAND);
          }
        }
      }
    }
  }

  layTerraceRuins(world, rng);
  raiseBeaconPlinth(world);
  seedSuncoreVeins(world, rng);
  world.dirtyChunks.clear();
  return world;
}
