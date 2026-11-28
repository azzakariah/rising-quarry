// First-person body and camera: WASD along the view, mouse look under pointer
// lock, jumping, swimming through brine, and a photo-mode orbit that lets the
// screenshot pass look without touching the run.

import * as THREE from '../vendor/three.module.min.js';
import { PLAYER } from './config.js';

/** The camera look direction from a yaw/pitch pair (yaw 0 faces -z). */
function lookDirection(yaw, pitch) {
  return new THREE.Vector3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
}

/**
 * Walk one frame of the body: desired horizontal speed, gravity or swim,
 * then axis-separated voxel collision. Mutates the controls.
 */
export function updatePlayerMovement(controls, dt, tideLevel) {
  const world = controls.world;
  const keys = controls.keys;
  const position = controls.position;
  const velocity = controls.velocity;

  const headUnder = position.y + PLAYER.eye < tideLevel + 0.05;
  const swim = headUnder;

  const forward = new THREE.Vector3(-Math.sin(controls.yaw), 0, -Math.cos(controls.yaw));
  const right = new THREE.Vector3(Math.cos(controls.yaw), 0, -Math.sin(controls.yaw));
  const wish = new THREE.Vector3();
  if (keys.has('KeyW')) wish.add(forward);
  if (keys.has('KeyS')) wish.sub(forward);
  if (keys.has('KeyD')) wish.add(right);
  if (keys.has('KeyA')) wish.sub(right);
  if (wish.lengthSq() > 0) wish.normalize();

  const sprinting = keys.has('ShiftLeft') || keys.has('ShiftRight');
  const speed = (swim ? PLAYER.walkSpeed * 0.72 : sprinting ? PLAYER.sprintSpeed : PLAYER.walkSpeed) * (controls.enabled ? 1 : 0);
  const accel = controls.onGround || swim ? 14 : 5;
  velocity.x += (wish.x * speed - velocity.x) * Math.min(1, accel * dt);
  velocity.z += (wish.z * speed - velocity.z) * Math.min(1, accel * dt);
  if (wish.lengthSq() === 0 && controls.onGround) {
    velocity.x *= Math.max(0, 1 - 12 * dt);
    velocity.z *= Math.max(0, 1 - 12 * dt);
  }

  if (swim) {
    velocity.y += (keys.has('Space') ? PLAYER.swimRise * 6 : 0) * dt;
    velocity.y -= 7 * dt;
    velocity.y *= Math.max(0, 1 - 2.6 * dt);
    if (keys.has('Space')) velocity.y = PLAYER.swimRise;
  } else {
    velocity.y -= PLAYER.gravity * dt;
    if (keys.has('Space') && controls.onGround) {
      velocity.y = PLAYER.jumpSpeed;
      controls.onGround = false;
    }
  }
  if (velocity.y < -42) velocity.y = -42;

  // Horizontal axes, each stepped in slices short enough not to tunnel.
  const half = PLAYER.radius;
  const height = PLAYER.height;
  const step = (axis, delta) => {
    if (delta === 0) return false;
    const slices = Math.max(1, Math.ceil(Math.abs(delta) / 0.16));
    const inc = delta / slices;
    for (let i = 0; i < slices; i++) {
      position[axis] += inc;
      if (world.boxHits(position.x, position.y, position.z, half, height)) {
        position[axis] -= inc;
        return true;
      }
    }
    return false;
  };

  if (step('x', velocity.x * dt)) velocity.x = 0;
  if (step('z', velocity.z * dt)) velocity.z = 0;
  controls.onGround = false;
  if (step('y', velocity.y * dt)) {
    if (velocity.y < 0) {
      controls.onGround = true;
      for (let i = 0; i < 40; i++) {
        position.y -= 0.01;
        if (world.boxHits(position.x, position.y, position.z, half, height)) {
          position.y += 0.01;
          break;
        }
      }
    }
    velocity.y = 0;
  }

  // Keep the body inside the grid instead of falling out of the world.
  position.x = Math.min(world.size - 0.5, Math.max(0.5, position.x));
  position.z = Math.min(world.size - 0.5, Math.max(0.5, position.z));
  if (position.y < 0) {
    position.y = 0;
    velocity.y = 0;
  }

  controls.updateCamera(swim);
}

export class FirstPersonControls {
  constructor(camera, world) {
    this.camera = camera;
    this.world = world;
    this.position = new THREE.Vector3();
    this.velocity = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = -0.06;
    this.onGround = false;
    this.locked = false;
    this.enabled = true;
    this.photoMode = false;
    this.keys = new Set();
    this.bob = 0;
    this.photo = { yaw: 0.6, pitch: -0.28, distance: 22, target: new THREE.Vector3(64, 14, 64) };
    this.dragging = false;
    camera.rotation.order = 'YXZ';
  }

  spawn(x, y, z, yaw = 0) {
    this.position.set(x, y, z);
    this.velocity.set(0, 0, 0);
    this.yaw = yaw;
    this.pitch = -0.06;
    this.onGround = false;
    this.updateCamera(false);
  }

  /** Look direction of the camera for ray targets and staging. */
  direction() {
    return lookDirection(this.yaw, this.pitch);
  }

  aim(dx, dy) {
    this.yaw -= dx * 0.0022;
    this.pitch -= dy * 0.0022;
    this.pitch = Math.max(-1.52, Math.min(1.52, this.pitch));
  }

  update(dt, tideLevel) {
    if (!this.enabled) return;
    updatePlayerMovement(this, dt, tideLevel);
  }

  updateCamera(swim) {
    if (this.photoMode) {
      const p = this.photo;
      const cosPitch = Math.cos(p.pitch);
      this.camera.position.set(
        p.target.x + Math.sin(p.yaw) * cosPitch * p.distance,
        p.target.y + Math.sin(-p.pitch) * p.distance,
        p.target.z + Math.cos(p.yaw) * cosPitch * p.distance,
      );
      this.camera.lookAt(p.target);
      return;
    }
    this.bob += swim ? 0 : 0;
    this.camera.position.set(this.position.x, this.position.y + PLAYER.eye, this.position.z);
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }

  /** Whether a block column sits over the player's footprint, ignoring height. */
  overlapsColumn(x, z) {
    const half = PLAYER.radius + 0.04;
    return (
      x + 1 > this.position.x - half &&
      x < this.position.x + half &&
      z + 1 > this.position.z - half &&
      z < this.position.z + half
    );
  }

  /** Whether a block at (x, y, z) would intersect the player's body. */
  blocksPlayer(x, y, z) {
    const half = PLAYER.radius + 0.04;
    const minX = this.position.x - half;
    const maxX = this.position.x + half;
    const minZ = this.position.z - half;
    const maxZ = this.position.z + half;
    const minY = this.position.y + 0.02;
    const maxY = this.position.y + PLAYER.height;
    return x + 1 > minX && x < maxX && z + 1 > minZ && z < maxZ && y + 1 > minY && y < maxY;
  }

  enterPhotoMode(target) {
    this.photoMode = true;
    this.enabled = false;
    if (target) this.photo.target.copy(target);
  }

  exitPhotoMode() {
    this.photoMode = false;
    this.enabled = true;
  }

  orbit(dx, dy) {
    this.photo.yaw -= dx * 0.005;
    this.photo.pitch = Math.max(-1.2, Math.min(0.45, this.photo.pitch - dy * 0.004));
  }

  zoom(delta) {
    this.photo.distance = Math.max(5, Math.min(90, this.photo.distance + delta * 0.03));
  }
}
