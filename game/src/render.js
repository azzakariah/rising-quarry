// Everything the player sees. Three value layers on purpose: a dark sky, a
// bright foam band at the tideline, and a black foreground silhouette, so even
// a 150-pixel thumbnail keeps the waterline. All geometry is generated here
// from the voxel world; there are no image files and no network requests.

import * as THREE from '../vendor/three.module.min.js';
import { WORLD, BLOCKS, BLOCK_STYLE, STAIN_BANDS, HIGH_WATER_BAND, BEACON, TIDE } from './config.js';

const CHUNK = WORLD.chunk;

// Six face directions: the plane they sit on and the shade each gets, which
// is what gives the island its carved, legible value structure without real
// shadows. Corners are wound counter-clockwise seen from outside.
const FACES = [
  { dir: [0, 1, 0], shade: 1.0, corners: [[0, 1, 1], [1, 1, 1], [0, 1, 0], [1, 1, 0]], side: false },
  { dir: [0, -1, 0], shade: 0.5, corners: [[1, 0, 1], [0, 0, 1], [1, 0, 0], [0, 0, 0]], side: false },
  { dir: [1, 0, 0], shade: 0.9, corners: [[1, 1, 1], [1, 0, 1], [1, 1, 0], [1, 0, 0]], side: true },
  { dir: [-1, 0, 0], shade: 0.74, corners: [[0, 1, 0], [0, 0, 0], [0, 1, 1], [0, 0, 1]], side: true },
  { dir: [0, 0, 1], shade: 0.84, corners: [[0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]], side: true },
  { dir: [0, 0, -1], shade: 0.66, corners: [[1, 0, 0], [0, 0, 0], [1, 1, 0], [0, 1, 0]], side: true },
];
const FACE_INDICES = [0, 1, 2, 2, 1, 3];

function hash3(x, y, z) {
  let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** A soft round dot, drawn once and reused by every glow and particle. */
function makeRadialTexture(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)') {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, inner);
  grad.addColorStop(0.45, 'rgba(255,255,255,0.55)');
  grad.addColorStop(1, outer);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Dusk sky: near-black overhead, an amber burn at the horizon, cold below. */
function makeDuskSkyTexture() {
  const w = 8;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  // v=0 (canvas bottom) is the sphere's nadir, v=0.5 the horizon, v=1 the zenith.
  grad.addColorStop(0.0, '#0b1826'); // zenith: near black-blue
  grad.addColorStop(0.26, '#12303f');
  grad.addColorStop(0.4, '#26505c');
  grad.addColorStop(0.468, '#6d8f8b');
  grad.addColorStop(0.497, '#d99a5c'); // the burn right on the horizon
  grad.addColorStop(0.512, '#9a6a46');
  grad.addColorStop(0.55, '#3c4d55');
  grad.addColorStop(0.74, '#182028');
  grad.addColorStop(1.0, '#080e13');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

/** The tide's surface banding: bright foam ribs on a deep teal field. */
function makeBrineBandTexture() {
  const w = 128;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, 'rgba(24,120,132,0.28)');
  grad.addColorStop(0.34, 'rgba(120,231,240,0.5)');
  grad.addColorStop(0.5, 'rgba(226,255,255,0.66)');
  grad.addColorStop(0.64, 'rgba(96,214,230,0.4)');
  grad.addColorStop(1.0, 'rgba(18,84,98,0.26)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(9, 9);
  return tex;
}

/**
 * Stamps the submerged tint into any block material: everything below the
 * waterline turns dark teal, without rebuilding a single chunk mesh each time
 * the tide moves. One uniform, one shader edit.
 */
function applyBrineTint(material, brineUniform) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uBrineY = brineUniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vQuarryY;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvQuarryY = position.y;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uBrineY;\nvarying float vQuarryY;')
      .replace(
        '#include <dithering_fragment>',
        `#include <dithering_fragment>
        float drowned = smoothstep(uBrineY + 0.35, uBrineY - 0.9, vQuarryY);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.03, 0.13, 0.17), drowned * 0.46);`,
      );
  };
  material.customProgramCacheKey = () => 'quarry-brine';
  return material;
}

export class QuarryRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setClearColor(0x0b1218, 1);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0x33505a, 55, 215);
    this.camera = new THREE.PerspectiveCamera(72, 16 / 9, 0.1, 900);

    this.brineUniform = { value: TIDE.start };
    this.bandTexture = makeBrineBandTexture();
    this.dotTexture = makeRadialTexture();

    this.chunkMeshes = new Map(); // "cx,cz" -> THREE.Group
    this.materials = {};
    this.heightCache = null;
    this.foamLevel = null;

    this.buildMaterials();
    this.buildSky();
    this.buildLights();
    this.buildOcean();
    this.buildBeacon();
    this.buildParticles();
    this.buildPlacementPreview();
    this.buildAvatar();
    this.spawnPointLights = [];

    this.clockTime = 0;
  }

  // -------------------------------------------------------------- setup

  buildMaterials() {
    for (const [key, style] of Object.entries(BLOCK_STYLE)) {
      const kind = Number(key);
      let material;
      if (kind === BLOCKS.SUNCORE) {
        material = new THREE.MeshBasicMaterial({ color: style.color, vertexColors: true, fog: true });
      } else {
        material = new THREE.MeshLambertMaterial({
          color: style.color,
          vertexColors: true,
          side: THREE.DoubleSide,
        });
        applyBrineTint(material, this.brineUniform);
      }
      material.name = style.name;
      this.materials[kind] = material;
    }
    // Stained cliff bands are baked into vertex colours; nothing extra here.
  }

  buildSky() {
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(520, 24, 18),
      new THREE.MeshBasicMaterial({ map: makeDuskSkyTexture(), side: THREE.BackSide, fog: false, depthWrite: false }),
    );
    sky.name = 'dusk-sky';
    sky.renderOrder = -10;
    this.scene.add(sky);
    this.sky = sky;
  }

  buildLights() {
    const hemi = new THREE.HemisphereLight(0xb2e2ee, 0x22303b, 1.15);
    this.scene.add(hemi);

    // A low sun from the south-east: the side every screenshot camera faces, so
    // the terraces are lit rather than a black silhouette.
    const sun = new THREE.DirectionalLight(0xffc48a, 2.05);
    sun.position.set(112, 86, 132);
    sun.target.position.set(WORLD.sizeX / 2, 12, WORLD.sizeZ / 2);
    this.scene.add(sun);
    this.scene.add(sun.target);

    // A cold counter-light from the north so the far faces still read.
    const rim = new THREE.DirectionalLight(0x74d6e6, 0.7);
    rim.position.set(20, 26, -90);
    this.scene.add(rim);

    this.beaconLight = new THREE.PointLight(0xffd98a, 2.6, 60, 2);
    this.beaconLight.position.set(BEACON.x + 0.5, BEACON.baseY + 3.5, BEACON.z + 0.5);
    this.scene.add(this.beaconLight);
  }

  buildOcean() {
    // Big enough that its rim is past the fog, so the sea reads as open water
    // in every direction rather than a sheet with visible edges.
    const span = 760;
    // Subdivided on purpose: fog depth is a varying interpolated per vertex, so
    // two giant triangles would show their own diagonals as seams in the sea.
    const geometry = new THREE.PlaneGeometry(span, span, 48, 48);
    geometry.rotateX(-Math.PI / 2);
    // A deliberately non-square repeat: an even grid lines up into obvious
    // corrugation at grazing angles, which reads as a texture bug, not water.
    this.bandTexture.repeat.set(64, 96);

    // The deep body: a bright teal sheet that never fades with distance.
    this.brineBody = new THREE.Mesh(
      geometry,
      new THREE.MeshBasicMaterial({ color: 0x1a8493, transparent: true, opacity: 0.93, depthWrite: false }),
    );
    this.brineBody.name = 'brine-body';
    this.brineBody.renderOrder = 2;
    this.scene.add(this.brineBody);

    // The banding layer, scrolled every frame, additive so it glows.
    this.brineBands = new THREE.Mesh(
      geometry.clone(),
      new THREE.MeshBasicMaterial({
        map: this.bandTexture,
        transparent: true,
        opacity: 0.5,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.brineBands.name = 'brine-bands';
    this.brineBands.renderOrder = 3;
    this.scene.add(this.brineBands);

    // The foam edge: a glowing ribbon one block wide wherever water meets rock.
    // Normal blending: additive foam overlaps itself into flat white plates as
    // soon as two quads touch, which reads as ice rather than surf.
    this.foamMaterial = new THREE.MeshBasicMaterial({
      color: 0xe4fdff,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    // The halo softens the foam's edge, but additive halos stack: three touching
    // quads turn a shoreline into a pale sheet. Normal blending keeps it a rim.
    this.foamOuterMaterial = new THREE.MeshBasicMaterial({
      color: 0x7fe6ef,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.foamMesh = new THREE.Mesh(new THREE.BufferGeometry(), this.foamMaterial);
    this.foamMesh.name = 'foam-edge';
    this.foamMesh.renderOrder = 5;
    this.foamMesh.frustumCulled = false;
    this.scene.add(this.foamMesh);
    this.foamOuterMesh = new THREE.Mesh(new THREE.BufferGeometry(), this.foamOuterMaterial);
    this.foamOuterMesh.name = 'foam-halo';
    this.foamOuterMesh.renderOrder = 4;
    this.foamOuterMesh.frustumCulled = false;
    this.scene.add(this.foamOuterMesh);

    // A ring of brighter water drawn at the shore for the local mine splash.
    this.splashMaterial = new THREE.MeshBasicMaterial({
      color: 0xd9ffff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.splashMesh = new THREE.Mesh(new THREE.RingGeometry(0.4, 3.2, 22), this.splashMaterial);
    this.splashMesh.rotation.x = -Math.PI / 2;
    this.splashMesh.visible = false;
    this.splashMesh.renderOrder = 6;
    this.scene.add(this.splashMesh);
    this.splashTimer = 0;
  }

  buildBeacon() {
    const height = BEACON.beamTop - (BEACON.baseY + 2);
    const core = new THREE.Mesh(
      new THREE.CylinderGeometry(0.5, 0.95, height, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xfffdf0,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      }),
    );
    core.position.set(BEACON.x + 0.5, BEACON.baseY + 2 + height / 2, BEACON.z + 0.5);
    core.name = 'beacon-beam';
    this.scene.add(core);
    this.beam = core;

    // A wide, soft sheath around the core so the beam has body at a distance.
    const sheath = new THREE.Mesh(
      new THREE.CylinderGeometry(1.5, 2.4, height * 0.98, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xffe6ac,
        transparent: true,
        opacity: 0.16,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      }),
    );
    sheath.position.copy(core.position);
    this.scene.add(sheath);
    this.beamSheath = sheath;

    const halo = new THREE.Mesh(
      new THREE.CylinderGeometry(2.6, 3.4, height * 0.85, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xffcf7a,
        transparent: true,
        opacity: 0.12,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      }),
    );
    halo.position.copy(core.position);
    this.scene.add(halo);
    this.beamHalo = halo;

    const crownGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.dotTexture,
        color: 0xfff0c0,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      }),
    );
    crownGlow.scale.setScalar(13);
    crownGlow.position.set(BEACON.x + 0.5, BEACON.baseY + 3, BEACON.z + 0.5);
    this.scene.add(crownGlow);
    this.crownGlow = crownGlow;
  }

  buildParticles() {
    const max = 1400;
    this.particleMax = max;
    this.particlePositions = new Float32Array(max * 3);
    this.particleColors = new Float32Array(max * 3);
    this.particleVelocities = new Float32Array(max * 3);
    this.particleLife = new Float32Array(max);
    this.particleCursor = 0;
    for (let i = 0; i < max; i++) this.particlePositions[i * 3 + 1] = -999;

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.particlePositions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(this.particleColors, 3));
    const material = new THREE.PointsMaterial({
      size: 0.34,
      map: this.dotTexture,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.particleSystem = new THREE.Points(geometry, material);
    this.particleSystem.name = 'quarry-particles';
    this.particleSystem.frustumCulled = false;
    this.scene.add(this.particleSystem);
  }

  /**
   * A small blocky diver, shown only in photo mode and staged shots. Without it
   * a third-person frame has no figure to read scale against the terraces.
   */
  buildAvatar() {
    this.avatar = new THREE.Group();
    this.avatar.name = 'player-avatar';
    const legs = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.5, 0.32), new THREE.MeshLambertMaterial({ color: 0x1d2733 }));
    legs.position.y = 0.25;
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.9, 0.4), new THREE.MeshLambertMaterial({ color: 0x51778c }));
    body.position.y = 0.95;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.36, 0.36), new THREE.MeshLambertMaterial({ color: 0xe8f5f8 }));
    head.position.y = 1.56;
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.1, 0.04), new THREE.MeshBasicMaterial({ color: 0x8ff4ff }));
    visor.position.set(0, 1.58, 0.19);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffd27a }));
    lamp.position.set(0, 1.06, 0.22);
    const lampGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: this.dotTexture, color: 0xffc76a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    lampGlow.scale.setScalar(1.7);
    lampGlow.position.copy(lamp.position);
    this.avatar.add(legs, body, head, visor, lamp, lampGlow);
    this.avatar.visible = false;
    this.scene.add(this.avatar);
  }

  updateAvatar(position, yaw, visible) {
    if (!this.avatar) return;
    this.avatar.visible = visible;
    if (!visible) return;
    this.avatar.position.set(position.x, position.y, position.z);
    this.avatar.rotation.y = yaw;
  }

  buildPlacementPreview() {
    // A solid translucent cube, never a wireframe: it has to read at thumbnail size.
    this.previewMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.0, 1.0, 1.0),
      // Normal blending, not additive: over bright sand an additive ghost
      // blows out to white and hides the tide behind it.
      new THREE.MeshBasicMaterial({
        color: 0x8fe8ff,
        transparent: true,
        opacity: 0.2,
        depthWrite: false,
      }),
    );
    this.previewMesh.visible = false;
    this.previewMesh.name = 'placement-cube';
    this.scene.add(this.previewMesh);
  }

  // -------------------------------------------------------------- world meshes

  buildChunkGeometry(world, cx, cz) {
    const buckets = new Map();
    const x0 = cx * CHUNK;
    const z0 = cz * CHUNK;
    const stainHeights = STAIN_BANDS.map((b) => b.y);
    const highWater = HIGH_WATER_BAND.y;

    for (let x = x0; x < Math.min(x0 + CHUNK, world.sizeX); x++) {
      for (let z = z0; z < Math.min(z0 + CHUNK, world.sizeZ); z++) {
        for (let y = 0; y < world.height; y++) {
          const kind = world.get(x, y, z);
          if (kind === BLOCKS.AIR) continue;
          const stained = stainHeights.includes(y) || y === highWater;
          for (const face of FACES) {
            const nx = x + face.dir[0];
            const ny = y + face.dir[1];
            const nz = z + face.dir[2];
            if (world.get(nx, ny, nz) !== BLOCKS.AIR) continue;
            let bucket = buckets.get(kind);
            if (!bucket) {
              bucket = { pos: [], nor: [], col: [], idx: [] };
              buckets.set(kind, bucket);
            }
            const base = bucket.pos.length / 3;
            const jitter = 0.9 + hash3(x, y, z) * 0.2;
            const shade = face.shade * jitter;
            let r = shade;
            let g = shade;
            let b = shade;
            if (face.side && stained) {
              // The old high-water marks: a dark teal band cut into the cliff.
              r *= 0.34;
              g *= 0.52;
              b *= 0.6;
            }
            if (face.dir[1] === 1 && kind !== BLOCKS.SUNCORE) {
              // Sun-warmed shelf tops read brighter than their sides.
              r = Math.min(1.15, r * 1.06);
              g = Math.min(1.15, g * 1.02);
              b = Math.min(1.15, b * 0.98);
            }
            for (const c of face.corners) {
              bucket.pos.push(x + c[0], y + c[1], z + c[2]);
              bucket.nor.push(face.dir[0], face.dir[1], face.dir[2]);
              bucket.col.push(r, g, b);
            }
            bucket.idx.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
          }
        }
      }
    }
    return buckets;
  }

  buildChunkMeshes(world, cx, cz) {
    const key = `${cx},${cz}`;
    const existing = this.chunkMeshes.get(key);
    if (existing) {
      this.scene.remove(existing);
      this.disposeGroup(existing);
      this.chunkMeshes.delete(key);
    }
    const buckets = this.buildChunkGeometry(world, cx, cz);
    if (buckets.size === 0) return;
    const group = new THREE.Group();
    group.name = `chunk-${key}`;
    for (const [kind, bucket] of buckets) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(bucket.pos, 3));
      geometry.setAttribute('normal', new THREE.Float32BufferAttribute(bucket.nor, 3));
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(bucket.col, 3));
      geometry.setIndex(bucket.idx);
      geometry.computeBoundingSphere();
      const mesh = new THREE.Mesh(geometry, this.materials[kind]);
      mesh.name = `blocks-${BLOCK_STYLE[kind].name}`;
      group.add(mesh);
    }
    this.scene.add(group);
    this.chunkMeshes.set(key, group);
  }

  disposeGroup(group) {
    group.traverse((child) => {
      if (child.geometry) child.geometry.dispose();
    });
  }

  buildWorld(world) {
    this.world = world;
    for (const key of [...this.chunkMeshes.keys()]) {
      const group = this.chunkMeshes.get(key);
      this.scene.remove(group);
      this.disposeGroup(group);
    }
    this.chunkMeshes.clear();
    const chunksX = Math.ceil(world.sizeX / CHUNK);
    const chunksZ = Math.ceil(world.sizeZ / CHUNK);
    for (let cx = 0; cx < chunksX; cx++) {
      for (let cz = 0; cz < chunksZ; cz++) this.buildChunkMeshes(world, cx, cz);
    }
    this.heightCache = null;
    this.buildSuncoreGlows(world);
    this.invalidateHeights();
    this.updateFoam(world, this.brineUniform.value);
  }

  buildSuncoreGlows(world) {
    if (this.suncoreGroup) {
      this.scene.remove(this.suncoreGroup);
      this.disposeGroup(this.suncoreGroup);
    }
    this.suncoreGroup = new THREE.Group();
    this.suncoreGroup.name = 'suncore-glows';
    for (const site of world.sunCoreSites) {
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.dotTexture,
          color: 0xffd888,
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          opacity: 0.9,
        }),
      );
      sprite.scale.setScalar(3.4);
      sprite.position.set(site.x + 0.5, site.y + 0.8, site.z + 0.5);
      sprite.userData.site = site;
      this.suncoreGroup.add(sprite);
    }
    this.scene.add(this.suncoreGroup);
  }

  getHeightMap(world) {
    if (this.heightCache) return this.heightCache;
    const h = new Int16Array(world.sizeX * world.sizeZ);
    for (let x = 0; x < world.sizeX; x++) {
      for (let z = 0; z < world.sizeZ; z++) h[z * world.sizeX + x] = world.heightAt(x, z);
    }
    this.heightCache = h;
    return h;
  }

  invalidateHeights() {
    this.heightCache = null;
    this.foamLevel = null;
  }

  rebuildDirtyChunks(world) {
    if (world.dirtyChunks.size === 0) return;
    const chunksX = Math.ceil(world.sizeX / CHUNK);
    const chunksZ = Math.ceil(world.sizeZ / CHUNK);
    const targets = new Set();
    for (const key of world.dirtyChunks) {
      const [cx, cz] = key.split(',').map(Number);
      targets.add(key);
      // A block on a chunk edge changes its neighbour's visible faces too.
      for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + ox;
        const nz = cz + oz;
        if (nx >= 0 && nz >= 0 && nx < chunksX && nz < chunksZ) targets.add(`${nx},${nz}`);
      }
    }
    for (const key of targets) {
      const [cx, cz] = key.split(',').map(Number);
      this.buildChunkMeshes(world, cx, cz);
    }
    world.dirtyChunks.clear();
    this.invalidateHeights();
  }

  // -------------------------------------------------------------- the tide

  /** Rebuild the glowing ribbon wherever the brine meets rock at this height. */
  updateFoam(world, level) {
    if (this.foamLevel !== null && Math.abs(this.foamLevel - level) < 0.045) return;
    this.foamLevel = level;
    const heights = this.getHeightMap(world);
    const inner = { pos: [], idx: [] };
    const outer = { pos: [], idx: [] };
    const y = level + 0.06;
    let cursor = 0;
    const push = (bucket, x, z, size, lift) => {
      const half = size / 2;
      const yy = y + lift;
      const base = bucket.pos.length / 3;
      bucket.pos.push(x - half, yy, z - half, x + half, yy, z - half, x - half, yy, z + half, x + half, yy, z + half);
      bucket.idx.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    };
    const sx = world.sizeX;
    const sz = world.sizeZ;
    for (let x = 0; x < sx; x++) {
      for (let z = 0; z < sz; z++) {
        const top = heights[z * sx + x];
        if (top < 0 || top + 1 >= level) continue;
        // Foam only where water genuinely meets land, never along the map edge.
        const dryXp = x + 1 < sx && heights[z * sx + (x + 1)] + 1 >= level;
        const dryXm = x - 1 >= 0 && heights[z * sx + (x - 1)] + 1 >= level;
        const dryZp = z + 1 < sz && heights[(z + 1) * sx + x] + 1 >= level;
        const dryZm = z - 1 >= 0 && heights[(z - 1) * sx + x] + 1 >= level;
        if (!(dryXp || dryXm || dryZp || dryZm)) continue;
        push(inner, x + 0.5, z + 0.5, 0.74, 0);
        push(outer, x + 0.5, z + 0.5, 1.12, -0.02);
        cursor++;
      }
    }
    this.foamCells = cursor;
    this.swapFoamGeometry(this.foamMesh, inner);
    this.swapFoamGeometry(this.foamOuterMesh, outer);
  }

  swapFoamGeometry(mesh, bucket) {
    mesh.geometry.dispose();
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(bucket.pos, 3));
    geometry.setIndex(bucket.idx);
    mesh.geometry = geometry;
  }

  /** Find the shoreline cell nearest a point, for the mine-causes-spill effect. */
  nearestShoreCell(world, point, radius) {
    const heights = this.getHeightMap(world);
    const sx = world.sizeX;
    const sz = world.sizeZ;
    const level = this.brineUniform.value;
    let best = null;
    let bestDist = radius * radius;
    const cx = Math.floor(point.x);
    const cz = Math.floor(point.z);
    for (let x = Math.max(0, cx - radius); x < Math.min(sx, cx + radius); x++) {
      for (let z = Math.max(0, cz - radius); z < Math.min(sz, cz + radius); z++) {
        const top = heights[z * sx + x];
        if (top < 0 || top + 1 >= level) continue;
        const dry = x + 1 < sx && heights[z * sx + (x + 1)] + 1 >= level;
        if (!dry) continue;
        const d = (x - point.x) ** 2 + (z - point.z) ** 2;
        if (d < bestDist) {
          bestDist = d;
          best = { x: x + 0.5, y: level, z: z + 0.5 };
        }
      }
    }
    return best;
  }

  setTideLevel(level) {
    this.brineUniform.value = level;
    this.brineBody.position.y = level;
    this.brineBands.position.y = level + 0.03;
  }

  // -------------------------------------------------------------- effects

  emitParticle(x, y, z, vx, vy, vz, r, g, b, life) {
    const i = this.particleCursor;
    this.particleCursor = (this.particleCursor + 1) % this.particleMax;
    this.particlePositions[i * 3] = x;
    this.particlePositions[i * 3 + 1] = y;
    this.particlePositions[i * 3 + 2] = z;
    this.particleVelocities[i * 3] = vx;
    this.particleVelocities[i * 3 + 1] = vy;
    this.particleVelocities[i * 3 + 2] = vz;
    this.particleColors[i * 3] = r;
    this.particleColors[i * 3 + 1] = g;
    this.particleColors[i * 3 + 2] = b;
    this.particleLife[i] = life;
  }

  burstBlock(x, y, z, color) {
    const c = new THREE.Color(color);
    for (let i = 0; i < 22; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 1.4 + Math.random() * 3.2;
      this.emitParticle(
        x + 0.5 + (Math.random() - 0.5) * 0.8,
        y + 0.5 + Math.random() * 0.6,
        z + 0.5 + (Math.random() - 0.5) * 0.8,
        Math.cos(a) * s,
        1.5 + Math.random() * 3.6,
        Math.sin(a) * s,
        c.r, c.g, c.b,
        0.55 + Math.random() * 0.5,
      );
    }
  }

  burstSplash(point) {
    for (let i = 0; i < 46; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 1.6 + Math.random() * 5.2;
      this.emitParticle(
        point.x + (Math.random() - 0.5) * 1.6,
        point.y + 0.1,
        point.z + (Math.random() - 0.5) * 1.6,
        Math.cos(a) * s,
        3.4 + Math.random() * 6.5,
        Math.sin(a) * s,
        0.75, 1.0, 1.0,
        0.7 + Math.random() * 0.7,
      );
    }
    this.splashMesh.position.set(point.x, point.y + 0.09, point.z);
    this.splashMesh.visible = true;
    this.splashTimer = 0.85;
  }

  /** Drips falling from the waterline: the brine is chewing at the rock. */
  dripAtWaterline(world, dt) {
    if (!this.foamCells) return;
    const rate = Math.min(6, dt * 34);
    if (Math.random() > rate) return;
    const level = this.brineUniform.value;
    const x = Math.floor(Math.random() * world.sizeX);
    const z = Math.floor(Math.random() * world.sizeZ);
    const top = world.heightAt(x, z);
    if (top < 0 || top + 1 >= level) return;
    const dryNear = world.heightAt(x + 1, z) + 1 >= level || world.heightAt(x - 1, z) + 1 >= level;
    if (!dryNear) return;
    this.emitParticle(
      x + Math.random(),
      level + 0.1,
      z + Math.random(),
      0,
      -1.2 - Math.random() * 1.4,
      0,
      0.55, 0.92, 1.0,
      1.4,
    );
  }

  updateParticles(dt) {
    for (let i = 0; i < this.particleMax; i++) {
      if (this.particleLife[i] <= 0) continue;
      this.particleLife[i] -= dt;
      if (this.particleLife[i] <= 0) {
        this.particlePositions[i * 3 + 1] = -999;
        continue;
      }
      this.particleVelocities[i * 3 + 1] -= 16 * dt;
      this.particlePositions[i * 3] += this.particleVelocities[i * 3] * dt;
      this.particlePositions[i * 3 + 1] += this.particleVelocities[i * 3 + 1] * dt;
      this.particlePositions[i * 3 + 2] += this.particleVelocities[i * 3 + 2] * dt;
      const fade = Math.min(1, this.particleLife[i] * 2.4);
      this.particleColors[i * 3] *= 0.998 + fade * 0.001;
    }
    const geo = this.particleSystem.geometry;
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
    if (this.splashTimer > 0) {
      this.splashTimer -= dt;
      const t = Math.max(0, this.splashTimer / 0.85);
      this.splashMaterial.opacity = t * 0.8;
      this.splashMesh.scale.setScalar(1 + (1 - t) * 1.9);
      if (this.splashTimer <= 0) {
        this.splashMesh.visible = false;
        this.splashMaterial.opacity = 0;
      }
    }
  }

  setPlacementPreview(target) {
    if (!target) {
      this.previewMesh.visible = false;
      return;
    }
    this.previewMesh.visible = true;
    this.previewMesh.position.set(target.x + 0.5, target.y + 0.5, target.z + 0.5);
  }

  /**
   * A vein's glow brightens as the player closes in. It never draws through
   * rock — a glowing haze over the whole view would hide the tide, which is the
   * one thing that must stay readable — so the HUD carries the bearing instead.
   */
  updateSuncoreProximity(position, radius) {
    if (!this.suncoreGroup) return;
    for (const sprite of this.suncoreGroup.children) {
      const site = sprite.userData.site;
      if (!site || site.collected) continue;
      const dx = site.x + 0.5 - position.x;
      const dy = site.y + 0.5 - position.y;
      const dz = site.z + 0.5 - position.z;
      const near = dx * dx + dy * dy + dz * dz < radius * radius;
      sprite.material.opacity = near ? 0.95 : 0.4;
      sprite.scale.setScalar(near ? 2.2 : 1.5);
    }
  }

  highlightSuncore(site, collected) {
    if (!this.suncoreGroup) return;
    this.suncoreGroup.children.forEach((sprite) => {
      if (sprite.userData.site === site) sprite.visible = !collected;
    });
  }

  // -------------------------------------------------------------- frame

  /**
   * Time of day, water breathing, and the beacon's pulse. Kept cheap: two
   * texture scrolls and a couple of opacity writes per frame.
   */
  animate(dt, elapsed) {
    this.clockTime = elapsed;
    this.bandTexture.offset.y = (this.bandTexture.offset.y + dt * 0.045) % 1;
    this.bandTexture.offset.x = (this.bandTexture.offset.x + dt * 0.012) % 1;
    const pulse = 0.5 + Math.sin(elapsed * TIDE.foamPulse) * 0.5;
    this.foamMaterial.opacity = 0.62 + pulse * 0.16;
    this.foamOuterMaterial.opacity = 0.26 + pulse * 0.12;
    this.brineBands.material.opacity = 0.06 + pulse * 0.07;
    const beaconPulse = 0.5 + Math.sin(elapsed * 1.35) * 0.5;
    this.beam.material.opacity = 0.84 + beaconPulse * 0.16;
    this.beamSheath.material.opacity = 0.12 + beaconPulse * 0.08;
    this.crownGlow.scale.setScalar(13 + beaconPulse * 5);
    this.beaconLight.intensity = 2.1 + beaconPulse * 1.1;
    this.updateParticles(dt);
  }

  setSize(width, height) {
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  /** A snapshot of the drawn frame, for the screenshot harness only. */
  dataUrl() {
    return this.renderer.domElement.toDataURL('image/jpeg', 0.9);
  }
}
