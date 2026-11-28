// THE TWIST. Every block mined lifts the brine, and the brine never stops
// creeping up on its own once the first Suncore is out of the ground. This
// module owns the waterline, the lungs, and the moment the sea wins.

import { TIDE, TERRAIN, PLAYER } from './config.js';

export class RisingTide {
  constructor(world, renderer) {
    this.world = world;
    this.renderer = renderer;
    this.level = TIDE.start;
    this.peak = TIDE.start;
    this.frozenFor = 0;
    this.breath = TIDE.breathSeconds;
    this.submerged = false;
    this.drowned = false;
    this.lastNotice = 0;
    this.heldNotices = 0;
    renderer.setTideLevel(this.level);
  }

  reset() {
    this.level = TIDE.start;
    this.peak = TIDE.start;
    this.frozenFor = 0;
    this.breath = TIDE.breathSeconds;
    this.submerged = false;
    this.drowned = false;
    this.renderer.setTideLevel(this.level);
    this.renderer.updateFoam(this.world, this.level);
  }

  /** Mining is progress AND cost: this is the cost, in metres of sea. */
  liftFromMine() {
    const before = this.level;
    this.level = Math.min(TIDE.ceiling, this.level + TIDE.liftPerMine);
    this.peak = Math.max(this.peak, this.level);
    const gain = this.level - before;
    this.renderer.setTideLevel(this.level);
    return gain;
  }

  /** A Suncore buys a moment of calm: the passive drift stops for a while. */
  holdFromSuncore(seconds = 12) {
    this.frozenFor = Math.max(this.frozenFor, seconds);
  }

  /**
   * The passive rise. Zero until the first Suncore is found, so the opening
   * minute teaches the rule before it punishes: mining lifts the water and you
   * watch it happen, and only then does it start climbing on its own.
   */
  advanceQuarryWaterline(dt, suncoresHeld) {
    if (this.frozenFor > 0) {
      this.frozenFor = Math.max(0, this.frozenFor - dt);
      return 0;
    }
    let rate;
    if (suncoresHeld <= 0) rate = TIDE.passiveBeforeFirst;
    else rate = TIDE.passiveBase + TIDE.passivePerSuncore * suncoresHeld;
    if (this.level >= TIDE.ceiling) return 0;
    const before = this.level;
    this.level = Math.min(TIDE.ceiling, this.level + rate * dt);
    this.peak = Math.max(this.peak, this.level);
    return this.level - before;
  }

  /** Re-find the shoreline and drip particles at the new waterline. */
  refresh(dt) {
    this.renderer.setTideLevel(this.level);
    this.renderer.updateFoam(this.world, this.level);
    this.renderer.dripAtWaterline(this.world, dt);
  }

  /** Is this point wet? Used for the eye tint and the lung check. */
  isUnder(point) {
    return this.level > point;
  }

  /**
   * Breath and drowning. The only way to lose is to be in the brine when the
   * lungs run out: there are no falls to die from, because the tide is the
   * whole game.
   */
  updateBreath(dt, playerPosition) {
    const chest = playerPosition.y + 1.0;
    const eyes = playerPosition.y + PLAYER.eyeHeight;
    const inBrine = this.level > chest;
    this.submerged = this.level > eyes;
    if (inBrine) {
      this.breath = Math.max(0, this.breath - dt);
      if (this.breath <= 0 && !this.drowned) this.drowned = true;
    } else {
      this.breath = Math.min(TIDE.breathSeconds, this.breath + dt * 2.6);
    }
    return { inBrine, submerged: this.submerged, breath: this.breath, drowned: this.drowned };
  }

  breathFraction() {
    return this.breath / TIDE.breathSeconds;
  }

  /** How much dry margin the player has left before the sea reaches them. */
  marginAbove(playerPosition) {
    return this.level - playerPosition.y;
  }

  /** The nearest shoreline within reach, so a mine visibly spills somewhere. */
  spillNearestShore(point) {
    const cell = this.renderer.nearestShoreCell(this.world, point, TIDE.splashSearchRadius);
    if (cell) {
      this.renderer.burstSplash(cell);
      return cell;
    }
    return null;
  }

  ceilingFraction() {
    return (this.level - TIDE.start) / (TERRAIN.highWater - TIDE.start);
  }
}
