// The run itself: title → play → win or drown → play again. Owns the frame
// loop, the input wiring, and the two endings.

import * as THREE from '../vendor/three.module.min.js';
import { QuarryRenderer } from './render.js';
import { generateQuarryArchipelago } from './voxel-world.js';
import { FirstPersonControls } from './player-controls.js';
import { RisingTide } from './tide-system.js';
import { SuncoreObjective } from './objective-system.js';
import { BlockInteraction } from './block-interaction.js';
import { QuarryAudio } from './audio-feedback.js';
import { QuarryHUD, formatClock } from './presentation.js';
import { SUN, TIDE, WORLD, BEACON, PLAYER } from './config.js';

export class GameSession {
  constructor(canvas) {
    this.canvas = canvas;
    this.state = 'title';
    this.paused = false;
    this.avatarVisible = true;
    this.elapsed = 0;
    this.audio = new QuarryAudio();
    this.hud = new QuarryHUD(document);
    this.lastFrame = performance.now();
    this.accumulatedTime = 0;

    this.buildWorld();
    this.bindInput();
    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.hud.showTitle(true);
    this.hud.setVisible(false);
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  buildWorld() {
    // A restart is the same fixed island, rebuilt from its seed: every block the
    // last run broke or placed comes back, and every Suncore is buried again.
    if (this.controls) this.controls.dispose();
    this.world = generateQuarryArchipelago(WORLD.seed);
    if (!this.renderer) {
      this.renderer = new QuarryRenderer(this.canvas);
    }
    this.renderer.buildWorld(this.world);
    this.tide = new RisingTide(this.world, this.renderer);
    this.controls = new FirstPersonControls(this.renderer, this.world);
    this.objective = new SuncoreObjective(this.world, this.renderer, this.tide, this.audio, this.hud);
    this.interaction = new BlockInteraction({
      world: this.world,
      renderer: this.renderer,
      tide: this.tide,
      controls: this.controls,
      audio: this.audio,
      hud: this.hud,
      objective: this.objective,
    });
  }

  bindInput() {
    const startButtons = document.querySelectorAll('[data-action="start"]');
    startButtons.forEach((button) => button.addEventListener('click', () => this.startRun()));

    this.canvas.addEventListener('mousedown', (event) => {
      if (this.state !== 'playing') return;
      if (this.controls.photoMode) return;
      if (!this.controls.locked) {
        this.controls.requestLock();
        return;
      }
      if (event.button === 0) this.interaction.mine();
      else if (event.button === 2) this.interaction.place();
    });
    this.canvas.addEventListener('contextmenu', (event) => event.preventDefault());
    this.canvas.addEventListener('click', () => {
      if (this.state === 'playing' && !this.controls.photoMode && !this.controls.locked) this.controls.requestLock();
    });

    document.addEventListener('keydown', (event) => {
      if (event.code === 'KeyR') {
        if (this.state === 'playing' || this.state === 'won' || this.state === 'lost') this.startRun();
      }
      if (event.code === 'KeyP' && this.state !== 'title') {
        const active = this.controls.togglePhotoMode();
        this.hud.setPhotoMode(active);
      }
      if (event.code === 'KeyM') this.audio.toggleMute();
      if (event.code === 'Escape' && this.controls.photoMode) {
        this.controls.togglePhotoMode();
        this.hud.setPhotoMode(false);
      }
    });
  }

  resize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    this.renderer.setSize(width, height);
  }

  /** Begin (or begin again) a run on the same fixed island. */
  startRun() {
    this.audio.unlock();
    if (this.hasRun) this.buildWorld();
    this.hasRun = true;
    this.avatarVisible = true;
    this.paused = false;
    this.elapsed = 0;
    this.state = 'playing';
    this.controls.enabled = true;
    if (this.controls.photoMode) {
      this.controls.photoMode = false;
      this.hud.setPhotoMode(false);
    }
    this.controls.spawnAt(PLAYER.spawn.x, PLAYER.spawn.z);
    this.tide.reset();
    this.objective.reset();
    this.interaction.reset();
    this.hud.hideResult();
    this.hud.showTitle(false);
    this.hud.setVisible(true);
    this.hud.setLookHint(false);
    this.hud.setScore(0, 0);
    this.controls.requestLock();
    this.updateHud(0);
  }

  updateHud(dt) {
    this.hud.setSuncores(this.objective.collected, SUN.count);
    this.hud.setTide(this.tide.level, this.tide.peak);
    this.hud.setAltitude(this.controls.position.y);
    this.hud.setScore(this.objective.computeScore(this.elapsed), this.elapsed);
    this.hud.setLookHint(!this.controls.locked && !this.controls.photoMode);
    this.hud.tick(dt);

    const dist = this.objective.distanceToBeacon(this.controls.position);
    if (this.objective.complete) {
      this.hud.setBeaconHint(
        this.objective.summitActions === 0
          ? 'BANKED · TOUCH THE BEACON AFTER A MINE AT THE SUMMIT'
          : `BEACON ${dist.toFixed(0)}m`,
      );
    } else {
      this.hud.setBeaconHint(
        `BEACON ${dist.toFixed(0)}m · ${SUN.count - this.objective.collected} SUNCORE LEFT${this.veinBearingText()}`,
      );
    }
  }

  /** A compass line to the nearest vein still in the ground, so digging has aim. */
  veinBearingText() {
    const nearest = this.objective.nearestRemaining(this.controls.position);
    if (!nearest || nearest.distance > 26) return '';
    const dx = nearest.site.x + 0.5 - this.controls.position.x;
    const dz = nearest.site.z + 0.5 - this.controls.position.z;
    const fx = -Math.sin(this.controls.yaw);
    const fz = -Math.cos(this.controls.yaw);
    const angle = Math.atan2(fx * dz - fz * dx, fx * dx + fz * dz);
    const arrows = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];
    const index = ((Math.round((angle / (Math.PI * 2)) * 8) % 8) + 8) % 8;
    return ` · VEIN ${nearest.distance.toFixed(0)}m ${arrows[index]}`;
  }

  updatePlaying(dt) {
    if (this.paused) {
      this.controls.update(dt);
      this.interaction.updatePreview();
      this.renderer.rebuildDirtyChunks(this.world);
      this.updateHud(dt);
      return;
    }
    this.elapsed += dt;
    this.controls.update(dt);

    const rise = this.tide.advanceQuarryWaterline(dt, this.objective.collected);
    if (rise > 0) this.tide.refresh(dt);

    const breathState = this.tide.updateBreath(dt, this.controls.position);
    this.hud.showBreath(this.tide.breathFraction(), breathState.inBrine, breathState.submerged);

    this.interaction.tick(dt);
    this.interaction.updatePreview();
    this.renderer.updateSuncoreProximity(this.controls.position, SUN.senseRadius);
    this.renderer.rebuildDirtyChunks(this.world);

    if (breathState.drowned) {
      this.showFloodedSummary();
      return;
    }

    const approach = this.objective.evaluateBeaconApproach(this.controls.position);
    if (approach.win) this.showVictorySummary();

    this.updateHud(dt);
  }

  updateIdle(dt) {
    // Title and end states still breathe: the water keeps shimmering so the
    // islands in the background look alive behind the panels.
    this.renderer.animate(dt, performance.now() / 1000);
    if (this.state === 'staged' && this.stagedTick) this.stagedTick();
  }

  showVictorySummary() {
    this.state = 'won';
    this.controls.enabled = false;
    this.controls.releaseLock();
    this.tide.frozenFor = 9999;
    this.audio.playWinArpeggio();
    this.renderer.burstSplash({ x: BEACON.x + 0.5, y: BEACON.baseY + 1, z: BEACON.z + 0.5 });
    const score = this.objective.computeScore(this.elapsed);
    this.hud.setVisible(false);
    this.hud.showRunResult({
      outcome: 'win',
      collected: this.objective.collected,
      elapsed: this.elapsed,
      score,
      onRestart: () => this.startRun(),
    });
  }

  showFloodedSummary() {
    this.state = 'lost';
    this.controls.enabled = false;
    this.controls.releaseLock();
    this.audio.playFloodedCue();
    const score = this.objective.computeScore(this.elapsed);
    this.hud.setVisible(false);
    this.hud.showRunResult({
      outcome: 'lost',
      title: 'THE BRINE TOOK YOU',
      reason: `You ran out of air under the tide at ${this.tide.level.toFixed(1)}m. The sea is the only thing that can kill you here.`,
      collected: this.objective.collected,
      elapsed: this.elapsed,
      score,
      onRestart: () => this.startRun(),
    });
  }

  loop(now) {
    requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, Math.max(0, (now - this.lastFrame) / 1000));
    this.lastFrame = now;
    this.renderer.animate(dt, now / 1000);
    if (this.state === 'playing') this.updatePlaying(dt);
    else this.updateIdle(dt);
    // The diver is a third-person affordance: photo mode and staged shots only.
    const showAvatar =
      this.avatarVisible && (this.state === 'staged' || (this.state === 'playing' && this.controls.photoMode));
    this.renderer.updateAvatar(this.controls.position, this.controls.yaw, showAvatar);
    this.renderer.render();
  }
}
