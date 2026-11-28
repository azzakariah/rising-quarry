// Reproducible screenshot scenes: ?shot=cover|mine|build|end&seed=N. Each scene
// puts the game into a state a real run could reach — a tide height, a Suncore
// tally, a ramp the player built — aims the camera by hand and raises
// window.__shotReady once the frame settles. Same fixed seed for every tile, so
// the contact sheet tells one story: the tide climbs 6.1 -> 9.6 -> 14.8 -> 26.5
// while the Suncore tally climbs 2 -> 4 -> 6 -> 8.

import * as THREE from '../vendor/three.module.min.js';
import { BLOCK, BLOCK_COLORS } from './config.js';

function look(session, position, target) {
  const camera = session.renderer.camera;
  camera.position.set(position[0], position[1], position[2]);
  camera.lookAt(new THREE.Vector3(target[0], target[1], target[2]));
}

function enterStage(session, hud) {
  session.state = 'staged';
  session.paused = true;
  session.controls.enabled = false;
  session.controls.photoMode = false;
  session.photoActive = false;
  session.hud.showTitle(false);
  session.hud.setVisible(true);
  session.hud.hideResult();
  session.hud.hideHotbar();
  session.renderer.setViewmodel(null);
  session.hud.setClock(hud.clock);
  session.hud.setScore(hud.score);
  session.hud.setAltitude(hud.altitude);
  session.hud.setSuncore(hud.suncore, 8);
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

/**
 * A chunky voxel wireframe cube: twelve solid bars so the highlight survives a
 * 150-pixel thumbnail instead of thinning to one sub-pixel line.
 */
function wireCube(session, cell, color = 0xeafffb, thickness = 0.07, size = 1.03) {
  const group = new THREE.Group();
  group.position.set(cell.x + 0.5, cell.y + 0.5, cell.z + 0.5);
  const material = new THREE.MeshBasicMaterial({ color });
  const bar = (w, h, d, x, y, z) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    group.add(mesh);
  };
  const half = size / 2;
  for (const ay of [-half, half]) {
    for (const az of [-half, half]) bar(size, thickness, thickness, 0, ay, az);
  }
  for (const ax of [-half, half]) {
    for (const az of [-half, half]) bar(thickness, size, thickness, ax, 0, az);
  }
  for (const ax of [-half, half]) {
    for (const ay of [-half, half]) bar(thickness, thickness, size, ax, ay, 0);
  }
  session.renderer.scene.add(group);
  return group;
}

/** A translucent fill cube so the outlined cell reads as solid, not empty. */
function ghostFill(session, cell, color = 0x9dffe9, opacity = 0.2) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.98, 0.98, 0.98),
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  mesh.position.set(cell.x + 0.5, cell.y + 0.5, cell.z + 0.5);
  session.renderer.scene.add(mesh);
  return mesh;
}

/**
 * Set a Suncore block on top of a terrace and hang a bright golden crystal,
 * halo and light over it, so the counter's story has visible gold in the frame.
 */
function plantSuncore(session, x, z) {
  const ground = session.world.heightAt(x, z) + 1;
  if (ground < 1) return;
  session.world.set(x, ground, z, BLOCK.SUNCORE);
  session.renderer.rebuildAt(x, ground, z);

  const group = new THREE.Group();
  const crystal = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.44, 0),
    new THREE.MeshBasicMaterial({ color: 0xffd95e }),
  );
  crystal.position.set(x + 0.5, ground + 1.35, z + 0.5);
  group.add(crystal);

  const halo = new THREE.Mesh(
    new THREE.SphereGeometry(0.8, 12, 10),
    new THREE.MeshBasicMaterial({
      color: 0xffb62e,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  halo.position.copy(crystal.position);
  group.add(halo);

  // A soft golden pool of light on the terrace makes the vein findable at
  // thumbnail scale without competing with the blue-white beacon beam.
  const pool = new THREE.Mesh(
    new THREE.CylinderGeometry(1.5, 2.1, 0.12, 12, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xffc44e,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  pool.position.set(x + 0.5, ground + 0.06, z + 0.5);
  group.add(pool);

  const light = new THREE.PointLight(0xffbe4a, 18, 13, 2);
  light.position.set(x + 0.5, ground + 1.8, z + 0.5);
  group.add(light);

  session.renderer.scene.add(group);
  // Reuse the renderer's own Suncore animation (spin + bob) for the staged gold.
  session.renderer.suncoreVisuals.push({ site: { x, y: ground + 0.9, z, index: 90 }, group, crystal, plume: null });
}

const STAGES = {
  spawn(session) {
    setTide(session, 5.4);
    look(session, [64.5, 15.5, 90.5], [64.5, 22, 64.5]);
    session.hud.setSuncore(session.objective.collected, 8);
  },

  // Tide 6.1: the brine has just closed over the lowest terrace. The drowned
  // causeway ring laps in the foreground and the foam waterline cuts the frame.
  cover(session) {
    setTide(session, 6.1);
    plantSuncore(session, 74, 92);
    plantSuncore(session, 54, 91);
    look(session, [70, 8.6, 112], [64, 17, 64]);
    session.renderer.effects.ring(76, 6.1, 99, 0xbafff2);
  },

  // Tide 9.6: swimming at the drowned waterline, pickaxe in hand, the face is
  // mid-break: wireframe on the target, voxel shards bursting out of it.
  mine(session) {
    setTide(session, 9.6);
    // Mining the waterline block of the terrace, sea to the left and the
    // drowned quarry behind: the tide is already lapping this ledge.
    const target = { x: 64, y: 9, z: 96 };
    wireCube(session, target, 0xffffff, 0.09, 1.05);
    ghostFill(session, target, 0xaffff0, 0.26);
    session.renderer.effects.chunks(64.5, 9.6, 97.1, BLOCK_COLORS[BLOCK.MOSS_STONE], 18, 3.8);
    session.renderer.effects.chunks(64.5, 9.6, 97.1, BLOCK_COLORS[BLOCK.AMBER_SAND], 8, 3.0);
    session.renderer.effects.burst(64.5, 9.6, 97.1, 0xd8fff4, 24, 3.6);
    session.renderer.effects.splash(64.5, 9.6, 97.2, 18);
    look(session, [68.5, 10.6, 102], [64.3, 9.7, 97.6]);
    session.renderer.setViewmodel('pickaxe');
    session.hud.setHotbar(['pickaxe', 'sand', null, 'stone', null, null, 'suncore', null, null], 0);
  },

  // Tide 14.8: the mid terrace is drowned; the route upward is half built,
  // held block in hand with the next placement outlined ahead.
  build(session) {
    setTide(session, 14.8);
    raiseSteppedRamp(session, 80, 94, 70, 79, 14, 21, 2);
    raisePlatform(session, 69, 76, 22, 3);
    // Stand on the causeway the player just laid, mid-climb: the ghost step is
    // where the next block in hand will land, with the lookout and mesa beyond.
    look(session, [81.5, 19.5, 93.5], [76.5, 19.6, 88.5]);
    session.renderer.effects.ring(78, 14.8, 96, 0x9fffe6);
    const ghost = { x: 76, y: 19, z: 88 };
    ghostFill(session, ghost, 0xa8ffe6, 0.3);
    wireCube(session, ghost, 0xd8fff8, 0.08, 1.06);
    session.renderer.setViewmodel('block');
    session.hud.setHotbar(['causeway', 'sand', null, 'slate', null, null, 'suncore', null, null], 0);
    plantSuncore(session, 74, 79);
    plantSuncore(session, 62, 74);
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
    session.hud.setAltitude(30.2);
    session.hud.showVictorySummary({ collected: 8, total: 8, elapsed: 252, score: 2648 });
  },
};

// The running order of the contact sheet and its HUD story: both counters climb
// monotonically with the tide.
const SHOT_HUD = {
  cover: { clock: 164, score: 1236, suncore: 2, altitude: 12.6 },
  mine: { clock: 186, score: 1712, suncore: 4, altitude: 10.9 },
  build: { clock: 221, score: 2184, suncore: 6, altitude: 22.0 },
  end: { clock: 252, score: 2648, suncore: 8, altitude: 30.2 },
};

/** Stage the scene named by ?shot=, or return null to play normally. */
export function stageFromQuery(session) {
  const params = new URLSearchParams(window.location.search);
  const name = params.get('shot');
  if (!name || !STAGES[name]) return null;
  enterStage(session, SHOT_HUD[name]);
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
