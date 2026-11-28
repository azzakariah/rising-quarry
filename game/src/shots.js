// Reproducible screenshot scenes: ?shot=cover|mine|build|end&seed=N. Each scene
// puts the game into a state a real run could reach — a tide height, a Suncore
// tally, a ramp the player built — aims the camera by hand and raises
// window.__shotReady once the frame settles. Same fixed seed for every tile, so
// the contact sheet tells one story.

import * as THREE from '../vendor/three.module.min.js';
import { BLOCK } from './config.js';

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
  session.photoActive = false;
  session.hud.showTitle(false);
  session.hud.setVisible(true);
  session.hud.hideResult();
  session.hud.setClock(164);
  session.score = 1236;
  session.hud.setScore(1236);
}

function setTide(session, level) {
  session.tide.level = level;
  session.tide.peak = Math.max(session.tide.peak, level);
  session.renderer.setTideLevel(level);
  session.renderer.updateFoam(session.world, level, true);
  session.hud.setTide(level);
}

/** Lay a stepped causeway the way a player would, then re-mesh the island. */
function raiseSteppedRamp(session, x0, z0, x1, z1, y0, y1, width = 2) {
  const world = session.world;
  const steps = Math.max(4, Math.round(Math.hypot(x1 - x0, z1 - z0) * 1.4));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = Math.round(x0 + (x1 - x0) * t);
    const z = Math.round(z0 + (z1 - z0) * t);
    const y = Math.round(y0 + (y1 - y0) * t);
    for (let w = 0; w < width; w++) {
      world.set(x + w, y, z, BLOCK.CAUSEWAY);
      world.set(x + w, y + 1, z, BLOCK.AIR);
      world.set(x + w, y + 2, z, BLOCK.AIR);
    }
  }
  session.renderer.rebuildAllTerrain();
}

/** A dry lookout platform at the top of a built ramp. */
function raisePlatform(session, x, z, y, size = 3) {
  const world = session.world;
  for (let dx = 0; dx < size; dx++) {
    for (let dz = 0; dz < size; dz++) {
      world.set(x + dx, y, z + dz, BLOCK.CAUSEWAY);
      world.set(x + dx, y + 1, z + dz, BLOCK.AIR);
      world.set(x + dx, y + 2, z + dz, BLOCK.AIR);
    }
  }
  world.set(x + 1, y + 1, z + 1, BLOCK.ROPE_POST);
  session.renderer.rebuildAllTerrain();
}

const STAGES = {
  spawn(session) {
    setTide(session, 5.4);
    look(session, [64.5, 15.5, 90.5], [64.5, 22, 64.5]);
    session.hud.setSuncore(session.objective.collected, 8);
  },

  cover(session) {
    setTide(session, 9.6);
    look(session, [88, 10.8, 116], [64, 18, 64]);
    session.hud.setSuncore(2, 8);
    session.hud.setAltitude(14);
    session.renderer.effects.ring(76, 9.6, 96, 0xbafff2);
  },

  mine(session) {
    setTide(session, 6.1);
    // Break the ledge at the waterline itself, so the notch and the spill are
    // both in frame over the amber terrace showing through the shallows.
    const x = 64;
    const z = 97;
    for (let y = 6; y <= 7; y++) {
      session.world.set(x, y, z, BLOCK.AIR);
      session.world.set(x + 1, y, z, BLOCK.AIR);
    }
    session.renderer.rebuildAt(x, 6, z);
    session.renderer.effects.burst(x + 0.8, 6.9, z + 0.6, 0xdcc79c, 30, 4.4);
    session.renderer.effects.burst(x + 0.8, 6.4, z + 0.6, 0x6d9689, 16, 3.2);
    session.renderer.effects.splash(x + 0.8, 6.1, z + 1.1, 30);
    session.renderer.effects.ring(x + 0.8, 6.1, z + 2.2, 0xd7fff6);
    session.renderer.setTideLevel(6.1);
    look(session, [60.5, 9.4, 114], [65, 7.2, 98]);
    session.hud.setSuncore(4, 8);
    session.hud.setTide(6.1);
    session.hud.showTideNotice(0.06, 120000);
  },

  build(session) {
    setTide(session, 14.8);
    // The route upward: a new stair from the drowned causeway to a dry lookout.
    raiseSteppedRamp(session, 80, 94, 70, 79, 14, 21, 2);
    raisePlatform(session, 69, 76, 22, 3);
    look(session, [88, 25, 101], [64, 16, 80]);
    session.hud.setSuncore(6, 8);
    session.hud.setAltitude(22);
    session.renderer.effects.ring(78, 14.8, 96, 0x9fffe6);
  },

  end(session) {
    setTide(session, 26.5);
    session.objective.collected = 8;
    session.objective.summitActions = 1;
    session.tide.firstCore = true;
    session.renderer.updateFoam(session.world, 26.5, true);
    look(session, [72.5, 35.5, 78.5], [64.5, 30.2, 64.5]);
    session.hud.setSuncore(8, 8);
    session.hud.setClock(252);
    session.hud.setScore(2648);
    session.hud.showVictorySummary({ collected: 8, total: 8, elapsed: 252, score: 2648 });
  },
};

/** Stage the scene named by ?shot=, or return null to play normally. */
export function stageFromQuery(session) {
  const params = new URLSearchParams(window.location.search);
  const name = params.get('shot');
  if (!name || !STAGES[name]) return null;
  enterStage(session);
  STAGES[name](session);
  let frames = 0;
  const settle = () => {
    frames++;
    if (frames >= 5) window.__shotReady = true;
    else requestAnimationFrame(settle);
  };
  requestAnimationFrame(settle);
  return name;
}
