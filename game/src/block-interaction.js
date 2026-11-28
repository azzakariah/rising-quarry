// The verbs. Left-click breaks the block you are looking at, right-click sets
// one down against its face, and both answer the same frame with particles, a
// sound and — for breaking — a visible lift of the sea.

import { BLOCKS, BLOCK_STYLE, PLAYER, BEACON } from './config.js';

/** What the player is pointing at, and the empty cell on the near side of it. */
export function resolveTargetedBlock(world, origin, direction, maxDistance) {
  const hit = world.raycast(origin, direction, maxDistance);
  if (!hit) return { hit: null, placement: null };
  const placement = {
    x: hit.x + (hit.normal ? hit.normal.x : 0),
    y: hit.y + (hit.normal ? hit.normal.y : 1),
    z: hit.z + (hit.normal ? hit.normal.z : 0),
  };
  return { hit, placement };
}

export class BlockInteraction {
  constructor(context) {
    this.ctx = context; // { world, renderer, tide, controls, audio, hud, objective }
    this.placeKind = BLOCKS.SLATE;
    this.cooldown = 0;
    this.lastActionAt = 0;
  }

  reset() {
    this.placeKind = BLOCKS.SLATE;
    this.cooldown = 0;
  }

  currentTarget() {
    const { world, controls } = this.ctx;
    const origin = controls.eyePosition();
    const direction = controls.computeLook().clone().normalize();
    return resolveTargetedBlock(world, origin, direction, PLAYER.reach);
  }

  updatePreview() {
    const { renderer } = this.ctx;
    const { placement } = this.currentTarget();
    if (!placement) {
      renderer.setPlacementPreview(null);
      return;
    }
    const { world, controls } = this.ctx;
    const solid = world.isSolid(placement.x, placement.y, placement.z);
    const insidePlayer = controls.blocksPlayer(placement.x, placement.y, placement.z);
    renderer.setPlacementPreview(solid || insidePlayer ? null : placement);
  }

  /** Break the targeted block. Returns the block that came out, or null. */
  mine() {
    if (this.cooldown > 0) return null;
    const { world, renderer, tide, audio, hud, objective } = this.ctx;
    const { hit } = this.currentTarget();
    if (!hit) return null;
    this.cooldown = 0.11;
    this.lastActionAt = performance.now();

    const kind = hit.kind;
    world.set(hit.x, hit.y, hit.z, BLOCKS.AIR);
    this.placeKind = kind;

    const style = BLOCK_STYLE[kind] || BLOCK_STYLE[BLOCKS.SLATE];
    renderer.burstBlock(hit.x, hit.y, hit.z, style.color);
    audio.playBlockBreakCue(kind === BLOCKS.SUNCORE);

    if (kind === BLOCKS.SUNCORE) {
      objective.collectSuncoreAt(hit);
      return kind;
    }

    // Mining is progress AND cost: the brine gains a little sea, right now.
    const gain = tide.liftFromMine();
    hud.notifyTideLift(gain);
    // And the nearest shore visibly spills over the closest ledge.
    tide.spillNearestShore({ x: hit.x, y: hit.y, z: hit.z });

    if (hit.y >= BEACON.summitHeight) objective.noteSummitAction('break');
    return kind;
  }

  /** Set a block down against the targeted face. Returns true when it stuck. */
  place() {
    if (this.cooldown > 0) return false;
    const { world, renderer, controls, audio, hud, objective } = this.ctx;
    const { placement } = this.currentTarget();
    if (!placement) return false;
    if (!world.inBounds(placement.x, placement.y, placement.z)) return false;
    if (world.isSolid(placement.x, placement.y, placement.z)) return false;

    // A block where the player already stands is still legal: they step up onto
    // it. Without this, a shaft dug straight down is a place you can never leave.
    const underfoot = controls.blocksPlayer(placement.x, placement.y, placement.z);
    if (underfoot && !controls.canLiftOntoBlock(placement.x, placement.y, placement.z)) return false;

    this.cooldown = 0.13;
    world.set(placement.x, placement.y, placement.z, this.placeKind);
    if (underfoot) controls.liftOntoBlock(placement.x, placement.y, placement.z);
    renderer.burstBlock(placement.x, placement.y, placement.z, 0xcfe8ff);
    audio.playPlaceCue();
    hud.notifyPlacement(BLOCK_STYLE[this.placeKind]?.name ?? 'stone');
    if (placement.y >= BEACON.summitHeight) objective.noteSummitAction('place');
    return true;
  }

  tick(dt) {
    if (this.cooldown > 0) this.cooldown = Math.max(0, this.cooldown - dt);
  }
}
