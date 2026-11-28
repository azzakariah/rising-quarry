// Reproducible screenshot scenes: ?shot=cover|mine|build|end&seed=N. Each one
// sets up a state the game can really reach (a tide height, a Suncore count, a
// built ramp, a player standing somewhere) and then holds the camera still, so
// every tile on the contact sheet is a true render of this game's own code.

import * as THREE from '../vendor/three.module.min.js';
import { TIDE, SUN, BEACON, BLOCKS } from './config.js';

const CAUSEWAY_KIND = BLOCKS.CAUSEWAY;
const MESA_KIND = BLOCKS.MESA;

/** Point the camera by hand; staged scenes never let the controls overwrite it. */
function look(session, position, target) {
  const camera = session.renderer.camera;
  camera.position.set(position[0], position[1], position[2]);
  camera.lookAt(new THREE.Vector3(target[0], target[1], target[2]));
}

function enterStage(session) {
  session.state = 'staged';
  session.paused = true;
  session.controls.enabled = false;
  session.controls.photoMode = false;
  session.hud.showTitle(false);
  session.hud.setVisible(true);
  session.hud.hideResult();
}

function setTide(session, level) {
  session.tide.level = level;
  session.tide.peak = Math.max(session.tide.peak, level);
  session.renderer.setTideLevel(level);
  session.renderer.updateFoam(session.world, level);
}

function placePlayer(session, x, z) {
  const top = session.world.heightAt(Math.floor(x), Math.floor(z));
  session.controls.position.set(x, top + 1.04, z);
  session.controls.velocity.set(0, 0, 0);
}

/**
 * A line of masonry climbing the slope: the route a player actually builds.
 * `gaps` punches out stretches of it so an older one reads as ruined.
 */
function raiseSteppedRamp(world, x0, z0, x1, z1, baseY, rise, options = {}) {
  const { width = 1, gaps = 0 } = options;
  // 'ground' starts the stair on the slope it is built against, never floating.
  const startY = baseY === 'ground' ? world.heightAt(Math.round(x0), Math.round(z0)) + 1 : baseY;
  const steps = Math.max(2, Math.round(Math.hypot(x1 - x0, z1 - z0) * 1.4));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    if (gaps > 0 && Math.floor(t * steps) % gaps === 0) continue;
    const x = Math.round(x0 + (x1 - x0) * t);
    const z = Math.round(z0 + (z1 - z0) * t);
    const y = startY + Math.floor(t * rise + 0.001);
    for (let w = 0; w < width; w++) world.set(x + w, y, z, CAUSEWAY_KIND);
    if (i % 4 === 0) world.set(x, y + 1, z, BLOCKS.DRIFTWOOD);
  }
}

/**
 * A solid stone stair: the wedge a player actually raises when a slope is too
 * steep to walk. It is filled down to the ground, so its drowned lower steps
 * and its dry top both read as one structure cut by the tide.
 */
function raiseStoneStair(world, x, z0, z1, yStart, yEnd, width) {
  const steps = Math.abs(z1 - z0);
  const floors = [];
  for (let i = 0; i <= steps; i++) {
    const z = Math.round(z0 + ((z1 - z0) * i) / steps);
    floors.push(world.heightAt(x, z));
  }
  for (let i = 0; i <= steps; i++) {
    const z = Math.round(z0 + ((z1 - z0) * i) / steps);
    const top = Math.round(yStart + ((yEnd - yStart) * i) / steps);
    const floor = Math.max(0, floors[i]);
    for (let y = floor + 1; y <= top; y++) {
      for (let w = 0; w < width; w++) world.set(x + w, y, z, CAUSEWAY_KIND);
    }
  }
}

/** A broken, low causeway: the route that drowned, for comparison. */
function raiseDrownedRuin(world, x, z0, z1) {
  for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z++) {
    if (z % 4 === 1) continue; // gaps
    const floor = world.heightAt(x, z);
    if (floor < 1) continue;
    world.set(x, floor + 1, z, CAUSEWAY_KIND);
    if (z % 8 === 0) world.set(x, floor + 2, z, BLOCKS.DRIFTWOOD);
  }
}

/** A small lookout platform at the top of that route. */
function raisePlatform(world, cx, cy, cz, radius) {
  for (let dx = -radius; dx <= radius; dx++) {
    for (let dz = -radius; dz <= radius; dz++) {
      world.set(cx + dx, cy, cz + dz, MESA_KIND);
    }
  }
  for (const [dx, dz] of [[-radius, -radius], [radius, -radius], [-radius, radius], [radius, radius]]) {
    world.set(cx + dx, cy + 1, cz + dz, BLOCKS.DRIFTWOOD);
  }
}

const SCENES = {
  // Title card: the island at dusk with the brine already on the move behind it.
  start(session) {
    session.state = 'title';
    session.hud.showTitle(true);
    session.hud.setVisible(false);
    setTide(session, 11.8);
    look(session, [86, 30, 88], [16, 15, 44]);
  },

  // 1-cover: low at the waterline, looking up the terraces at the beacon.
  cover(session) {
    enterStage(session);
    setTide(session, 8.6);
    session.objective.collected = 2;
    placePlayer(session, 46, 78);
    session.controls.yaw = Math.PI * 1.04;
    session.updateHud(0);
    look(session, [44, 9.15, 84], [44, 13.5, 52]);
  },

  // 2-mine: first person. A block comes out of the ledge and the sea spills in.
  mine(session) {
    enterStage(session);
    session.avatarVisible = false;
    setTide(session, 7.8);
    session.objective.collected = 3;
    placePlayer(session, 48, 80);
    // Cut a basin out of the waterline shelf: the brine fills it immediately.
    for (let x = 43; x <= 46; x++) {
      for (let z = 74; z <= 76; z++) {
        session.world.set(x, 8, z, BLOCKS.AIR);
        session.world.set(x, 7, z, BLOCKS.AIR);
      }
    }
    session.renderer.rebuildDirtyChunks(session.world);
    session.renderer.invalidateHeights();
    session.updateHud(0);
    session.hud.notifyTideLift(0.1);
    look(session, [49.5, 11.2, 83], [44.5, 7.9, 74.5]);
    let burstFrame = 0;
    session.stagedTick = () => {
      if (burstFrame++ % 3 !== 0) return;
      session.renderer.burstBlock(45, 8, 70, 0xd8a04c);
      session.renderer.burstSplash({ x: 44.5, y: 7.8, z: 73.5 });
    };
  },

  // 3-build: the drowned old ramp on the left, the new stepped route on the right.
  build(session) {
    enterStage(session);
    setTide(session, 12.7);
    session.objective.collected = 5;
    // The route that drowned: a broken causeway lying on the slope to the left.
    raiseDrownedRuin(session.world, 56, 66, 82);
    // The route that wins: one solid stair from the drowned shelf to a dry top.
    raiseStoneStair(session.world, 47, 82, 66, 9, 20, 3);
    raisePlatform(session.world, 48, 21, 66, 1);
    session.renderer.rebuildDirtyChunks(session.world);
    session.renderer.invalidateHeights();
    placePlayer(session, 48, 66);
    session.controls.yaw = Math.PI * 1.25;
    session.updateHud(0);
    look(session, [55, 17.5, 90], [49.5, 13.5, 75]);
  },

  // 4-win: the beacon answers, the whole archipelago is under, the band reads out.
  end(session) {
    enterStage(session);
    setTide(session, 17.4);
    session.objective.collected = SUN.count;
    session.objective.summitActions = 1;
    session.elapsed = 252;
    placePlayer(session, 44.5, 47.5);
    session.hud.setVisible(false);
    session.hud.showRunResult({
      outcome: 'win',
      collected: SUN.count,
      elapsed: session.elapsed,
      score: session.objective.computeScore(session.elapsed),
      onRestart: () => session.startRun(),
    });
    look(session, [35, 31, 24], [46, 26.5, 47]);
  },
};

/** Called from main.js. Returns the staged shot's name, or null for a real run. */
export function stageFromQuery(session) {
  const params = new URLSearchParams(window.location.search);
  const shot = params.get('shot');
  if (!shot || !SCENES[shot]) return null;
  window.__shotReady = false;
  session.stagedTick = null;

  const run = SCENES[shot];
  let frames = 0;
  const settle = () => {
    frames += 1;
    if (frames === 2) run(session);
    if (session.stagedTick) session.stagedTick();
    if (frames < 12) requestAnimationFrame(settle);
    else window.__shotReady = true;
  };
  requestAnimationFrame(settle);
  return shot;
}
