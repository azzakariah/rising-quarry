// Eight Suncore veins, one beacon, and the arithmetic of a good run. The vein
// sunk under the tide is the one that makes the twist bite: sometimes mining
// more is the correct move, and sometimes it costs you your lungs.

import { SUN, BEACON, SCORE, BLOCKS } from './config.js';

export class SuncoreObjective {
  constructor(world, renderer, tide, audio, hud) {
    this.world = world;
    this.renderer = renderer;
    this.tide = tide;
    this.audio = audio;
    this.hud = hud;
    this.collected = 0;
    this.summitActions = 0;
    this.lastAction = null;
    this.sites = world.sunCoreSites;
  }

  reset() {
    this.collected = 0;
    this.summitActions = 0;
    this.lastAction = null;
    for (const site of this.sites) site.collected = false;
    this.renderer.buildSuncoreGlows(this.world);
  }

  get total() {
    return SUN.count;
  }

  get complete() {
    return this.collected >= SUN.count;
  }

  /** Which site a broken Suncore block belongs to, if any. */
  siteFor(hit) {
    let best = null;
    let bestDist = 3.2;
    for (const site of this.sites) {
      if (site.collected) continue;
      const dx = site.x - hit.x;
      const dz = site.z - hit.z;
      const dy = site.y - hit.y;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d < bestDist) {
        bestDist = d;
        best = site;
      }
    }
    return best;
  }

  /** A Suncore came out of the ground: clear its cluster, bank it, chime it. */
  collectSuncoreAt(hit) {
    const site = this.siteFor(hit);
    if (!site) return false;
    site.collected = true;
    // Remove the rest of the vein so one pocket cannot be farmed twice, but
    // leave the shaft walls and floor intact or the diver falls into a void.
    for (let dy = -1; dy <= 1; dy++) {
      if (this.world.get(site.x, site.y + dy, site.z) === BLOCKS.SUNCORE) {
        this.world.set(site.x, site.y + dy, site.z, BLOCKS.AIR);
      }
    }
    this.collected += 1;
    this.audio.playSuncoreChime(this.collected, SUN.count);
    this.renderer.highlightSuncore(site, true);
    this.renderer.burstBlock(site.x, site.y, site.z, 0xffd166);
    this.tide.holdFromSuncore(site.drowned ? 8 : 12);
    this.hud.announceSuncore(this.collected, SUN.count, site.drowned);
    return true;
  }

  /** A block broken or placed high on the island arms the beacon's finale. */
  noteSummitAction(kind) {
    this.summitActions += 1;
    this.lastAction = kind;
    if (this.summitActions === 1) this.hud.announceSummitArmed();
  }

  distanceToBeacon(position) {
    const dx = position.x - (BEACON.x + 0.5);
    const dz = position.z - (BEACON.z + 0.5);
    return Math.sqrt(dx * dx + dz * dz);
  }

  /**
   * The climax stays active: the beacon will not answer until a block has been
   * broken or placed up here, so the twist never goes idle at the finish.
   */
  evaluateBeaconApproach(position) {
    const atBeacon = this.distanceToBeacon(position) <= BEACON.winRadius && position.y >= BEACON.baseY - 1.5;
    const ready = this.complete && this.summitActions > 0;
    return {
      atBeacon,
      ready,
      needsSuncores: SUN.count - this.collected,
      needsSummitWork: this.summitActions === 0,
      win: atBeacon && ready,
    };
  }

  computeScore(elapsedSeconds) {
    const timeLeft = Math.max(0, SCORE.timeBonusSeconds - elapsedSeconds);
    return Math.round(this.collected * SCORE.perSuncore + timeLeft * SCORE.timeBonusPerSecond);
  }

  /** The nearest vein still in the ground, for the HUD's direction hint. */
  nearestRemaining(position) {
    let best = null;
    let bestDist = Infinity;
    for (const site of this.sites) {
      if (site.collected) continue;
      const dx = site.x + 0.5 - position.x;
      const dz = site.z + 0.5 - position.z;
      const d = Math.sqrt(dx * dx + dz * dz);
      if (d < bestDist) {
        bestDist = d;
        best = { site, distance: d };
      }
    }
    return best;
  }
}
