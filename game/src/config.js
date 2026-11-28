// All tuning for The Rising Quarry in one place: world extents, the three
// pre-drowned terrace bands, the tide's speed and ceiling, the Suncore count,
// and the player's body. Nothing else in the game hard-codes a magic number
// that a designer would want to turn.

export const WORLD = {
  sizeX: 88,
  sizeZ: 88,
  height: 44,
  chunk: 16,
  seed: 20261128,
};

// The island's shape: a stepped cone that rises to a mesa. Each radius band
// gets its own surface height, so the strata read as horizontal shelves.
export const TERRAIN = {
  centerX: 44,
  centerZ: 44,
  // radius band -> top height. Inner bands first.
  shelves: [
    { radius: 8, top: 27 }, // mesa crown, the beacon's plinth
    { radius: 11, top: 24 }, // mesa shoulder
    { radius: 14, top: 20 }, // terrace C: the highest shelf that survives
    { radius: 18, top: 16 }, // terrace C's skirt
    { radius: 22, top: 14 }, // terrace B
    { radius: 26, top: 11 }, // terrace B's skirt
    { radius: 31, top: 9 }, // terrace A: the first shelf the brine eats
    { radius: 38, top: 7 }, // lowland sand the tide crosses first
  ],
  seaFloor: 2,
  // Terrace tops, low to high. The level generator lays causeways and rope
  // posts along each, and paints a waterline stain at each height.
  terraceHeights: [9, 14, 20],
  // How far the tide may climb. The high-water band is painted just under it.
  highWater: 21,
  // Two outlying islets so the archipelago reads as more than one rock.
  islets: [
    { x: 13, z: 21, radius: 8, top: 5 },
    { x: 75, z: 71, radius: 9, top: 5 },
  ],
};

export const TIDE = {
  start: 6.2,
  ceiling: 21.0,
  // Every block mined lifts the brine this much.
  liftPerMine: 0.11,
  // Passive drift per second, flat while the first Suncore is still buried.
  passiveBeforeFirst: 0.0,
  passiveBase: 0.008,
  passivePerSuncore: 0.0042,
  // Waterline shimmer and foam pulse.
  foamPulse: 1.9,
  // How long the player's lungs last under the brine.
  breathSeconds: 9.0,
  // Depth below the surface at which a mine's splash is drawn from.
  splashSearchRadius: 26,
};

export const SUN = {
  count: 8,
  // The one vein that sits below the starting waterline: grabbing it is a dive.
  // Low in the amber sand on the south shore, four blocks under the tide, so the
  // player is under the brine with a lungful of air before they can reach it.
  drownedVein: { x: 44, z: 79, y: 3 },
  // How close a buried vein must be before its glow bleeds through the rock.
  senseRadius: 15,
  veinDepthMin: 3,
  veinDepthMax: 7,
  glowRadius: 9,
};

export const PLAYER = {
  eyeHeight: 1.58,
  bodyHeight: 1.72,
  radius: 0.33,
  walkSpeed: 4.6,
  sprintSpeed: 6.4,
  jumpSpeed: 7.4,
  gravity: 22.0,
  reach: 5.6,
  // Down in the amber lowland facing the terraces, so the very first frame is
  // the whole proposition: shelves climbing to a beacon, brine at your heels.
  spawn: { x: 46, z: 80 },
  mouseSensitivity: 0.0022,
};

export const BEACON = {
  x: 44,
  z: 44,
  baseY: 27,
  beamTop: 96,
  winRadius: 4.2,
  // A block broken or placed at or above this height arms the beacon.
  summitHeight: 23,
};

export const SCORE = {
  perSuncore: 100,
  timeBonusSeconds: 600,
  timeBonusPerSecond: 2,
};

// The one palette. Deliberately not Minecraft's: amber sand, teal brine,
// moss stone, slate rock, pale mesa stone, bone causeway, driftwood posts.
export const BLOCKS = {
  AIR: 0,
  SAND: 1,
  MOSS: 2,
  SLATE: 3,
  MESA: 4,
  CAUSEWAY: 5,
  DRIFTWOOD: 6,
  SUNCORE: 7,
};

export const BLOCK_STYLE = {
  1: { name: 'Amber sand', color: 0xd8a04c, rough: 1.0 },
  2: { name: 'Moss stone', color: 0x4a8578, rough: 0.95 },
  3: { name: 'Slate rock', color: 0x4d5b72, rough: 1.0 },
  4: { name: 'Mesa stone', color: 0xa6a99e, rough: 0.9 },
  5: { name: 'Old causeway', color: 0x8b97a4, rough: 0.95 },
  6: { name: 'Driftwood', color: 0xc4bda9, rough: 1.0 },
  7: { name: 'Suncore', color: 0xffcf62, rough: 0.4, emissive: 0xffb03a, glow: 1.0 },
};

// The three heights at which old water left a stain, plus the tide's own
// ceiling. Used by the mesher to paint dark bands into the cliff faces.
export const STAIN_BANDS = [
  { y: 9, height: 1 },
  { y: 14, height: 1 },
  { y: 20, height: 1 },
];
export const HIGH_WATER_BAND = { y: 21, height: 1 };
