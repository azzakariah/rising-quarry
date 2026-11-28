// First-person movement and camera. Walks the voxel grid with axis-separated
// AABB collision, jumps, and can be lifted into a free photo camera so the
// same island can be orbited for screenshots without touching the run.

import * as THREE from '../vendor/three.module.min.js';
import { PLAYER, WORLD } from './config.js';

const UP = new THREE.Vector3(0, 1, 0);

export class FirstPersonControls {
  constructor(renderer, world) {
    this.renderer = renderer;
    this.camera = renderer.camera;
    this.world = world;

    this.position = new THREE.Vector3(); // the player's feet
    this.velocity = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = 0;
    this.onGround = false;
    this.enabled = false;
    this.locked = false;
    this.photoMode = false;

    this.keys = new Set();
    this.photo = { yaw: 0.7, pitch: -0.28, distance: 34, target: new THREE.Vector3(WORLD.sizeX / 2, 16, WORLD.sizeZ / 2) };

    this.forward = new THREE.Vector3();
    this.right = new THREE.Vector3();
    this.lookDirection = new THREE.Vector3();

    this.bindEvents();
    this.spawnAt(PLAYER.spawn.x, PLAYER.spawn.z);
  }

  spawnAt(x, z) {
    const top = this.world.heightAt(Math.floor(x), Math.floor(z));
    this.position.set(x, Math.max(1, top + 1.2), z);
    this.velocity.set(0, 0, 0);
    // Face the mesa: the beacon beam is the first landmark, the terraces the
    // first problem.
    this.yaw = 0.02;
    this.pitch = 0.08;
    this.onGround = false;
  }

  bindEvents() {
    this.canvas = this.renderer.canvas;
    this.onMouseMove = (event) => {
      if (!this.locked && !this.photoMode) return;
      const scale = PLAYER.mouseSensitivity;
      if (this.photoMode) {
        this.photo.yaw -= event.movementX * scale;
        this.photo.pitch = THREE.MathUtils.clamp(this.photo.pitch - event.movementY * scale, -1.45, 0.35);
        return;
      }
      this.yaw -= event.movementX * scale;
      this.pitch = THREE.MathUtils.clamp(this.pitch - event.movementY * scale, -1.52, 1.52);
    };
    this.onWheel = (event) => {
      if (!this.photoMode) return;
      event.preventDefault();
      this.photo.distance = THREE.MathUtils.clamp(this.photo.distance + event.deltaY * 0.03, 6, 120);
    };
    this.onKeyDown = (event) => {
      if (event.code === 'Space') event.preventDefault();
      this.keys.add(event.code);
    };
    this.onKeyUp = (event) => this.keys.delete(event.code);
    this.onPointerLockChange = () => {
      this.locked = document.pointerLockElement === this.canvas;
    };
    this.onBlur = () => this.keys.clear();

    document.addEventListener('mousemove', this.onMouseMove);
    document.addEventListener('keydown', this.onKeyDown);
    document.addEventListener('keyup', this.onKeyUp);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    window.addEventListener('blur', this.onBlur);
    this.canvas.addEventListener('wheel', this.onWheel, { passive: false });
  }

  requestLock() {
    if (this.photoMode) return;
    if (document.pointerLockElement === this.canvas) return;
    try {
      // Chrome returns a promise here and rejects it when the document is not
      // focused; an unhandled rejection there would be the only error in a frame.
      const request = this.canvas.requestPointerLock?.();
      if (request && typeof request.catch === 'function') request.catch(() => {});
    } catch {
      /* pointer lock is a convenience, never a requirement */
    }
  }

  releaseLock() {
    try {
      if (document.pointerLockElement === this.canvas) document.exitPointerLock?.();
    } catch {
      /* already released */
    }
  }

  /** Detach every listener, so a restart does not stack a second controller. */
  dispose() {
    document.removeEventListener('mousemove', this.onMouseMove);
    document.removeEventListener('keydown', this.onKeyDown);
    document.removeEventListener('keyup', this.onKeyUp);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    window.removeEventListener('blur', this.onBlur);
    this.canvas.removeEventListener('wheel', this.onWheel);
  }

  togglePhotoMode() {
    this.photoMode = !this.photoMode;
    if (this.photoMode) {
      this.releaseLock();
      this.photo.target.set(this.position.x, this.position.y + 1.2, this.position.z);
    } else {
      this.requestLock();
    }
    return this.photoMode;
  }

  /** The unit vector the player is looking along (world space). */
  computeLook() {
    const euler = new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ');
    this.lookDirection.set(0, 0, -1).applyEuler(euler);
    return this.lookDirection;
  }

  collidesAt(x, y, z) {
    const r = PLAYER.radius;
    const h = PLAYER.bodyHeight;
    const minX = Math.floor(x - r);
    const maxX = Math.floor(x + r - 1e-4);
    const minY = Math.floor(y + 0.02);
    const maxY = Math.floor(y + h - 0.02);
    const minZ = Math.floor(z - r);
    const maxZ = Math.floor(z + r - 1e-4);
    for (let bx = minX; bx <= maxX; bx++) {
      for (let by = minY; by <= maxY; by++) {
        for (let bz = minZ; bz <= maxZ; bz++) {
          if (this.world.isSolid(bx, by, bz)) return true;
        }
      }
    }
    return false;
  }

  /**
   * Walk up a single-block ledge instead of stopping dead on it. The island is
   * made of one-block steps, so without this every shelf edge is a jump.
   */
  tryStepUp(dx, dz) {
    if (!this.onGround) return false;
    const x = this.position.x + dx;
    const z = this.position.z + dz;
    if (!this.collidesAt(x, this.position.y, z)) return false;
    if (this.collidesAt(x, this.position.y + 1.02, z)) return false;
    this.position.x = x;
    this.position.y += 1.02;
    this.position.z = z;
    return true;
  }

  /** Can the player be pushed up onto a block placed where they stand? */
  canLiftOntoBlock(x, y, z) {
    const target = y + 1;
    if (target <= this.position.y) return false;
    return !this.collidesAt(this.position.x, target + 0.02, this.position.z);
  }

  /** Pillar-building: set a block under yourself and rise onto it. */
  liftOntoBlock(x, y, z) {
    if (!this.canLiftOntoBlock(x, y, z)) return false;
    this.position.y = y + 1.02;
    this.velocity.y = 0;
    this.onGround = true;
    return true;
  }

  /** Whether the block the player stands in is occupied (for placement rules). */
  blocksPlayer(x, y, z) {
    const r = PLAYER.radius + 0.02;
    const minX = x + 1 > this.position.x - r && x < this.position.x + r;
    const minZ = z + 1 > this.position.z - r && z < this.position.z + r;
    const minY = y + 1 > this.position.y && y < this.position.y + PLAYER.bodyHeight;
    return minX && minZ && minY;
  }

  moveAndCollide(dx, dy, dz) {
    const step = 0.16;
    const steps = Math.max(1, Math.ceil((Math.abs(dx) + Math.abs(dy) + Math.abs(dz)) / step));
    const sx = dx / steps;
    const sy = dy / steps;
    const sz = dz / steps;

    for (let i = 0; i < steps; i++) {
      // X
      if (sx !== 0) {
        if (!this.collidesAt(this.position.x + sx, this.position.y, this.position.z)) this.position.x += sx;
        else if (!this.tryStepUp(sx, 0)) this.velocity.x = 0;
      }
      // Z
      if (sz !== 0) {
        if (!this.collidesAt(this.position.x, this.position.y, this.position.z + sz)) this.position.z += sz;
        else if (!this.tryStepUp(0, sz)) this.velocity.z = 0;
      }
      // Y
      if (sy !== 0) {
        if (!this.collidesAt(this.position.x, this.position.y + sy, this.position.z)) {
          this.position.y += sy;
          if (sy < 0) this.onGround = false;
        } else {
          if (sy < 0) this.onGround = true;
          this.velocity.y = 0;
        }
      }
    }
    // Keep the player inside the generated columns.
    this.position.x = THREE.MathUtils.clamp(this.position.x, 0.4, WORLD.sizeX - 0.4);
    this.position.z = THREE.MathUtils.clamp(this.position.z, 0.4, WORLD.sizeZ - 0.4);
  }

  update(dt) {
    if (this.photoMode) {
      this.updatePhotoCamera(dt);
      return;
    }
    const sprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const speed = sprint ? PLAYER.sprintSpeed : PLAYER.walkSpeed;

    let ix = 0;
    let iz = 0;
    if (this.enabled) {
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) iz += 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) iz -= 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) ix -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) ix += 1;
    }

    this.forward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    this.right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

    const wish = new THREE.Vector3();
    wish.addScaledVector(this.forward, iz);
    wish.addScaledVector(this.right, ix);
    if (wish.lengthSq() > 0) wish.normalize().multiplyScalar(speed);

    // Snappy ground control, a little float in the air.
    const response = this.onGround ? 18 : 5.5;
    this.velocity.x += (wish.x - this.velocity.x) * Math.min(1, response * dt);
    this.velocity.z += (wish.z - this.velocity.z) * Math.min(1, response * dt);

    if (this.enabled && this.keys.has('Space') && this.onGround) {
      this.velocity.y = PLAYER.jumpSpeed;
      this.onGround = false;
    }
    this.velocity.y -= PLAYER.gravity * dt;
    if (this.velocity.y < -46) this.velocity.y = -46;

    this.moveAndCollide(this.velocity.x * dt, this.velocity.y * dt, this.velocity.z * dt);

    // A gentle ground probe keeps the player from floating on a ledge lip.
    if (!this.onGround && this.velocity.y <= 0) {
      this.onGround = this.collidesAt(this.position.x, this.position.y - 0.06, this.position.z);
    }

    this.camera.position.set(this.position.x, this.position.y + PLAYER.eyeHeight, this.position.z);
    const euler = new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ');
    this.camera.quaternion.setFromEuler(euler);
  }

  updatePhotoCamera(dt) {
    const speed = (this.keys.has('ShiftLeft') ? 34 : 14) * dt;
    const dir = new THREE.Vector3();
    if (this.keys.has('KeyW')) dir.z -= 1;
    if (this.keys.has('KeyS')) dir.z += 1;
    if (this.keys.has('KeyA')) dir.x -= 1;
    if (this.keys.has('KeyD')) dir.x += 1;
    if (dir.lengthSq() > 0) {
      dir.normalize().applyAxisAngle(UP, this.photo.yaw);
      this.photo.target.addScaledVector(dir, speed);
    }
    const offset = new THREE.Vector3(
      Math.sin(this.photo.yaw) * Math.cos(this.photo.pitch),
      -Math.sin(this.photo.pitch),
      Math.cos(this.photo.yaw) * Math.cos(this.photo.pitch),
    ).multiplyScalar(this.photo.distance);
    this.camera.position.copy(this.photo.target).add(offset);
    this.camera.lookAt(this.photo.target);
  }

  /** True when the player's eyes are under the brine. */
  eyePosition() {
    return new THREE.Vector3(this.position.x, this.position.y + PLAYER.eyeHeight, this.position.z);
  }

  setPhotoView(yaw, pitch, distance, target) {
    this.photoMode = true;
    this.photo.yaw = yaw;
    this.photo.pitch = pitch;
    this.photo.distance = distance;
    this.photo.target.copy(target);
  }
}
