// 28 Nov revision: rise rules untouched; screenshots stage the monotonic tide 6.1-9.6-14.8-26.5 so the waterline visibly climbs.
// The twist, in one class: the brine level, the slow passive rise that only
// starts once you have banked a Suncore, the jolt every broken block adds, the
// splash it throws over the nearest ledge, and the breath that runs out when
// the water gets over your head.

import { TIDE } from './config.js';

/**
 * Advance the waterline for one frame. Returns the metres gained. Before the
 * first Suncore the rise is nearly nothing, so the opening minute is a choice,
 * not a punishment; afterwards it creeps up on its own as well.
 */
export function advanceQuarryWaterline(tide, dt, context = {}) {
  if (tide.frozen) return 0;
  const rate = context.firstCore ? TIDE.passiveRise : TIDE.earlyRise;
  const before = tide.level;
  tide.level = Math.min(TIDE.highWaterMark, tide.level + rate * dt);
  tide.peak = Math.max(tide.peak, tide.level);
  const gained = tide.level - before;
  if (gained > 0) tide.renderer.setTideLevel(tide.level);
  return gained;
}

export class RisingTide {
  constructor(world, renderer) {
    this.world = world;
    this.renderer = renderer;
    this.reset();
  }

  reset() {
    this.level = TIDE.start;
    this.startLevel = TIDE.start;
    this.peak = TIDE.start;
    this.breath = TIDE.breathSeconds;
    this.frozen = false;
    this.firstCore = false;
    this.drowned = false;
    this.underwater = false;
    this.lastMineNotice = 0;
    this.renderer.setTideLevel(this.level);
    this.renderer.updateFoam(this.world, this.level, true);
  }

  /** One frame of rise plus the player's air budget. */
  update(dt, playerPosition) {
    advanceQuarryWaterline(this, dt, { firstCore: this.firstCore });

    const eye = playerPosition.y + 1.56;
    this.underwater = eye < this.level - 0.02;
    if (this.underwater) {
      this.breath = Math.max(0, this.breath - dt);
      if (this.breath <= 0) this.drowned = true;
    } else {
      this.breath = Math.min(TIDE.breathSeconds, this.breath + dt * (TIDE.breathSeconds / TIDE.breathRefillSeconds));
    }
    return this.level;
  }

  /** A mined block lifts the brine and spills it over the closest shoreline. */
  riseFromMine(x, y, z) {
    const before = this.level;
    this.level = Math.min(TIDE.highWaterMark + 0.15, this.level + TIDE.mineRise);
    this.peak = Math.max(this.peak, this.level);
    const gained = this.level - before;
    this.renderer.setTideLevel(this.level);

    // Local causality: the nearest ledge the water can cross gets the splash.
    const shore = this.world.closestShore(x, z, this.level, 15);
    if (shore) {
      this.renderer.effects.splash(shore.x, shore.y, shore.z, 22);
      this.renderer.effects.ring(shore.x, shore.y, shore.z);
    }
    return gained;
  }

  /** A Suncore buys back a little margin and arms the passive rise. */
  bankSuncore() {
    this.firstCore = true;
    this.level = Math.max(this.startLevel, this.level - TIDE.coreDrop);
    this.renderer.setTideLevel(this.level);
    this.renderer.updateFoam(this.world, this.level, true);
    return TIDE.coreDrop;
  }

  freeze() {
    this.frozen = true;
  }
}
