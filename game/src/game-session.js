// The run: owns the world, the camera, the tide, the Suncore hunt and the HUD,
// and is the one place where a broken block, a placed block, a dive or the
// beacon turn into a scored outcome. Restart rebuilds the seeded island.

import * as THREE from '../vendor/three.module.min.js';
import { WORLD, PLAYER, BEACON, BLOCK, TIDE, SUN } from './config.js';
import { VoxelWorld } from './voxel-world.js';
import { QuarryRenderer } from './render.js';
import { FirstPersonControls } from './player-controls.js';
import { BlockInteraction } from './block-interaction.js';
import { RisingTide } from './tide-system.js';
import { SuncoreObjective } from './objective-system.js';
import { QuarryHUD, showRunResult } from './presentation.js';
import { QuarryAudio } from './audio-feedback.js';

export class GameSession {
  constructor(canvas) {
    this.canvas = canvas;
    this.state = 'title';
    this.elapsed = 0;
    this.lastFrame = performance.now();
    this.photoActive = false;

    this.world = new VoxelWorld();
    this.pristineBlocks = this.world.blocks.slice();
    this.pristineTops = this.world.topAt.slice();

    this.renderer = new QuarryRenderer(canvas, this.world);
    this.controls = new FirstPersonControls(this.renderer.camera, this.world);
    this.tide = new RisingTide(this.world, this.renderer);
    this.audio = new QuarryAudio();
    this.hud = new QuarryHUD();
    this.objective = new SuncoreObjective(this.world, this.tide, this.renderer, this.audio);
    this.interaction = new BlockInteraction(this.world, this.renderer, this);
    this.score = 0;

    this.bindInput();
    this.placePlayerAtSpawn();
    this.hud.setVisible(false);
    this.hud.showTitle(true);
    this.hud.setSuncore(0, SUN.total);
    this.hud.setTide(this.tide.level);

    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  placePlayerAtSpawn() {
    const x = PLAYER.spawnX + 0.5;
    const z = PLAYER.spawnZ + 0.5;
    const top = this.world.heightAt(PLAYER.spawnX, PLAYER.spawnZ) + 1;
    this.controls.spawn(x, top, z, 0);
  }

  bindInput() {
    window.addEventListener('keydown', (event) => {
      if (event.code === 'Space' || event.code.startsWith('Arrow')) event.preventDefault();
      this.controls.keys.add(event.code);
      if (event.repeat) return;
      if (event.code === 'KeyR') {
        this.startRun();
      } else if (event.code === 'KeyP') {
        this.togglePhotoMode();
      }
    });
    window.addEventListener('keyup', (event) => this.controls.keys.delete(event.code));
    window.addEventListener('blur', () => this.controls.keys.clear());

    document.addEventListener('pointerlockchange', () => {
      this.controls.locked = document.pointerLockElement === this.canvas;
    });

    document.addEventListener('mousemove', (event) => {
      if (this.photoActive) {
        if (this.draggingPhoto) this.controls.orbit(event.movementX || 0, event.movementY || 0);
        return;
      }
      if (this.controls.locked && this.state === 'playing') this.controls.aim(event.movementX || 0, event.movementY || 0);
    });

    this.canvas.addEventListener('mousedown', (event) => {
      if (this.photoActive) {
        this.draggingPhoto = true;
        return;
      }
      if (this.state !== 'playing') return;
      if (!this.controls.locked) {
        this.requestLock();
        return;
      }
      if (event.button === 0) this.interaction.mine();
      else if (event.button === 2) this.interaction.place();
    });
    window.addEventListener('mouseup', () => {
      this.draggingPhoto = false;
    });
    this.canvas.addEventListener('contextmenu', (event) => event.preventDefault());
    this.canvas.addEventListener(
      'wheel',
      (event) => {
        if (this.photoActive) {
          event.preventDefault();
          this.controls.zoom(event.deltaY);
        }
      },
      { passive: false },
    );
    window.addEventListener('resize', () => this.renderer.resize());
  }

  /** Begin (or restart) a run on the same seeded island. */
  startRun() {
    this.restorePristineWorld();
    this.tide.reset();
    this.objective.reset();
    this.elapsed = 0;
    this.score = 0;
    this.placePlayerAtSpawn();
    this.renderer.setTideLevel(this.tide.level);
    this.renderer.updateFoam(this.world, this.tide.level, true);
    this.renderer.suncoreVisuals.forEach((visual) => {
      visual.group.visible = true;
    });
    this.photoActive = false;
    this.controls.exitPhotoMode();
    this.hud.setPhotoMode(false);
    this.state = 'playing';
    this.hud.showTitle(false);
    this.hud.hideResult();
    this.hud.setVisible(true);
    this.hud.hideHotbar();
    this.renderer.setViewmodel(null);
    this.hud.setSuncore(0, SUN.total);
    this.hud.setTide(this.tide.level);
    this.audio.ensure();
    this.requestLock();
  }

  /** Pointer lock can reject (headless, iframe); a refusal is not an error. */
  requestLock() {
    try {
      const request = this.canvas.requestPointerLock?.();
      if (request && typeof request.catch === 'function') request.catch(() => {});
    } catch {
      /* the next click will ask again */
    }
  }

  restorePristineWorld() {
    this.world.blocks.set(this.pristineBlocks);
    this.world.topAt.set(this.pristineTops);
    this.renderer.world = this.world;
    this.renderer.rebuildAllTerrain();
  }

  onBlockMined({ x, y, z, kind }) {
    this.audio.playBlockBreakCue(kind === BLOCK.CAUSEWAY ? 1.15 : 1);
    if (this.distanceToBeacon(x, z) < BEACON.actionRadius) this.objective.noteSummitAction();

    if (kind === BLOCK.SUNCORE) {
      const site = this.world.sunCoreSites.find((s) => s.x === x && s.y === y && s.z === z);
      if (site && this.objective.collect(site)) {
        this.hud.setSuncore(this.objective.collected, SUN.total);
        this.hud.showBanner(
          this.objective.complete ? 'EVERY SUNCORE BANKED — CLIMB TO THE BEACON' : `SUNCORE ${this.objective.collected}/${SUN.total}`,
        );
      }
      return;
    }

    const gained = this.tide.riseFromMine(x, y, z);
    this.hud.showTideNotice(gained);
    this.hud.setTide(this.tide.level);
  }

  onBlockPlaced({ x, z }) {
    if (this.distanceToBeacon(x, z) < BEACON.actionRadius) this.objective.noteSummitAction();
    this.hud.setTide(this.tide.level);
  }

  playBlockPlacedCue() {
    this.audio.playBlockBreakCue(1.7);
  }

  distanceToBeacon(x, z) {
    return Math.hypot(x + 0.5 - (BEACON.x + 0.5), z + 0.5 - (BEACON.z + 0.5));
  }

  togglePhotoMode() {
    if (this.state !== 'playing' && this.state !== 'staged') return;
    this.photoActive = !this.photoActive;
    if (this.photoActive) {
      const eye = this.controls.position.clone();
      const ahead = eye.add(this.controls.direction().multiplyScalar(9));
      this.controls.enterPhotoMode(ahead);
      this.controls.photo.pitch = -0.22;
      this.controls.photo.distance = 20;
      this.controls.photo.yaw = this.controls.yaw + Math.PI;
      if (document.pointerLockElement) document.exitPointerLock();
    } else {
      this.controls.exitPhotoMode();
    }
    this.hud.setPhotoMode(this.photoActive);
  }

  win() {
    if (this.state !== 'playing') return;
    this.state = 'won';
    this.tide.freeze();
    this.score = this.objective.score(this.elapsed);
    this.audio.playWinArpeggio();
    if (document.pointerLockElement) document.exitPointerLock();
    showRunResult(this.hud, 'won', {
      score: this.score,
      elapsed: this.elapsed,
      collected: this.objective.collected,
      total: SUN.total,
    });
  }

  lose() {
    if (this.state !== 'playing') return;
    this.state = 'lost';
    this.tide.freeze();
    this.score = this.objective.score(this.elapsed);
    if (document.pointerLockElement) document.exitPointerLock();
    showRunResult(this.hud, 'lost', {
      score: this.score,
      elapsed: this.elapsed,
      collected: this.objective.collected,
      total: SUN.total,
      level: this.tide.level,
    });
  }

  updateHud() {
    this.hud.setSuncore(this.objective.collected, SUN.total);
    this.hud.setTide(this.tide.level);
    this.hud.setAltitude(this.controls.position.y);
    this.hud.setClock(this.elapsed);
    this.hud.setScore(this.objective.score(this.elapsed));
    const showBreath = this.tide.underwater || this.tide.breath < TIDE.breathSeconds - 0.05;
    this.hud.setBreath(this.tide.breath / TIDE.breathSeconds, showBreath);
  }

  loop(now) {
    requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrame) / 1000));
    this.lastFrame = now;

    if (this.state === 'playing') {
      this.elapsed += dt;
      this.tide.update(dt, this.controls.position);
      if (!this.photoActive) this.controls.update(dt, this.tide.level);
      else this.controls.updateCamera(true);
      this.interaction.update();
      if (this.tide.drowned) this.lose();
      else if (this.objective.evaluate(this.controls.position)) this.win();
      this.updateHud();
    } else if (this.state === 'title') {
      this.titleCamera(now);
    } else if (this.photoActive) {
      this.controls.updateCamera(false);
    }

    this.renderer.render(dt);
  }

  /** A slow orbit of the threatened island behind the title card. */
  titleCamera(now) {
    const angle = now * 0.00006;
    const camera = this.renderer.camera;
    camera.position.set(
      WORLD.half + Math.sin(angle) * 72,
      30 + Math.sin(angle * 1.7) * 3,
      WORLD.half + Math.cos(angle) * 72,
    );
    camera.lookAt(new THREE.Vector3(WORLD.half, 14, WORLD.half));
  }
}
