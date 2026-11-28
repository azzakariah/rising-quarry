// 28 Nov revision: tuning unchanged for the monotonic tide 6.1-9.6-14.8-26.5 and the first-person cue screenshot pass.
// Every tuning number for The Rising Quarry lives here: the world grid, the
// three terrace bands the island is carved into, the tide's pacing, and the
// player's body. The game reads these and nothing else, so one edit retunes it.

export const WORLD = {
  size: 128,
  height: 56,
  seed: 20261128,
  half: 64,
  seaFloor: -3,
};

// The island is generated as a summit cone, three flat terrace treads and a
// drowned lowland. Each tread is an annulus: inner/outer radius in blocks and
// the elevation its floor sits at. The tide is meant to cross all three.
export const TERRACES = [
  { floorY: 5, inner: 36, outer: 46 },
  { floorY: 13, inner: 23, outer: 33 },
  { floorY: 21, inner: 11, outer: 20 },
];

export const SUMMIT = { y: 28, radius: 5 };

export const TIDE = {
  start: 5.4,
  highWaterMark: 26.5,
  earlyRise: 0.006, // m/s before the first Suncore: the intro must not punish
  passiveRise: 0.042, // m/s once the first Suncore is banked
  mineRise: 0.055, // metres of brine per block broken
  coreDrop: 0.55, // a Suncore buys back some margin
  breathSeconds: 8,
  breathRefillSeconds: 2.6,
  foamRefresh: 0.07,
};

export const SUN = { total: 8 };

export const BEACON = {
  x: 64,
  z: 64,
  summitY: 28,
  radius: 2.7, // horizontal reach for the win check
  actionRadius: 13, // a mine or placement this near the beacon arm it
};

export const PLAYER = {
  spawnX: 64,
  spawnZ: 90,
  height: 1.74,
  eye: 1.56,
  radius: 0.34,
  walkSpeed: 5.6,
  sprintSpeed: 8.4,
  jumpSpeed: 7.6,
  gravity: 24,
  swimRise: 3.4,
  reach: 5.8,
};

// Own palette and own names. Nothing here is borrowed from another game: the
// island is teal brine, amber sand, moss stone, slate rock in dusk light.
export const BLOCK = {
  AIR: 0,
  AMBER_SAND: 1,
  MOSS_STONE: 2,
  SLATE_ROCK: 3,
  CAUSEWAY: 4,
  ROPE_POST: 5,
  SUNCORE: 6,
  STAIN: 7,
  BASALT: 8,
  BEACON_STONE: 9,
};

export const BLOCK_COLORS = {
  [BLOCK.AMBER_SAND]: 0xeab765,
  [BLOCK.MOSS_STONE]: 0x6d9689,
  [BLOCK.SLATE_ROCK]: 0x8490a5,
  [BLOCK.CAUSEWAY]: 0xdcc79c,
  [BLOCK.ROPE_POST]: 0x41323c,
  [BLOCK.SUNCORE]: 0xffc85e,
  [BLOCK.STAIN]: 0x2b444c,
  [BLOCK.BASALT]: 0x4a5a6b,
  [BLOCK.BEACON_STONE]: 0xc3d0e2,
};

export const BLOCK_NAMES = {
  [BLOCK.AMBER_SAND]: 'amber sand',
  [BLOCK.MOSS_STONE]: 'moss stone',
  [BLOCK.SLATE_ROCK]: 'slate rock',
  [BLOCK.CAUSEWAY]: 'old causeway stone',
  [BLOCK.ROPE_POST]: 'rope post',
  [BLOCK.SUNCORE]: 'Suncore',
  [BLOCK.STAIN]: 'stained rock',
  [BLOCK.BASALT]: 'basalt',
  [BLOCK.BEACON_STONE]: 'beacon stone',
};

// The old high-water lines a stranger reads as geology: dark bands painted at
// each terrace's elevation on every exposed face.
export const STAIN_LEVELS = [7.4, 14.4, 21.6];

export const SKY = {
  top: 0x27335c,
  horizon: 0xb4633f,
  bottom: 0x2a3a46,
  sunColor: 0xffd08f,
  fog: 0x4a4058,
};
