// 28 Nov revision: win rule untouched; the sheet pairs the monotonic tide 6.1-9.6-14.8-26.5 with Suncore 2/8 to 8/8 and first-person cues.
// The goal: eight Suncore veins, one of them sunk under the brine, and a beacon
// on the mesa that only opens once the player has done something at the summit
// (a final mine or a placed block), so the twist never goes idle at the climax.

import { BEACON, SUN } from './config.js';

/** Whether the run's win condition is met right now. */
export function evaluateBeaconApproach(playerPosition, objective) {
  if (objective.collected < SUN.total) return false;
  if (objective.summitActions <= 0) return false;
  const dx = playerPosition.x - (BEACON.x + 0.5);
  const dz = playerPosition.z - (BEACON.z + 0.5);
  if (Math.hypot(dx, dz) > BEACON.radius) return false;
  return playerPosition.y > BEACON.summitY - 1.5;
}

export class SuncoreObjective {
  constructor(world, tide, renderer, audio) {
    this.world = world;
    this.tide = tide;
    this.renderer = renderer;
    this.audio = audio;
    this.reset();
  }

  reset() {
    this.collected = 0;
    this.summitActions = 0;
    this.sites = this.world.sunCoreSites.slice();
    this.lastCollected = null;
  }

  get complete() {
    return this.collected >= SUN.total;
  }

  /** Mine a Suncore: count it, hide its glow, drop the brine one notch. */
  collect(site) {
    if (!site || this.lastCollected === site.index) return false;
    this.lastCollected = site.index;
    this.collected += 1;
    this.tide.bankSuncore();
    this.renderer.hideSuncore(site);
    this.audio.playSuncoreChime(this.collected);
    return true;
  }

  /** A mine or placement near the summit opens the beacon for the final climb. */
  noteSummitAction() {
    this.summitActions += 1;
  }

  evaluate(playerPosition) {
    return evaluateBeaconApproach(playerPosition, this);
  }

  /** The score the judge sees on the win band: veins plus a time bonus. */
  score(elapsedSeconds) {
    const timeBonus = Math.max(0, 900 - Math.round(elapsedSeconds));
    return this.collected * 250 + timeBonus;
  }
}
