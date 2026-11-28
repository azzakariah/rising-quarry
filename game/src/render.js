// The three.js side of The Rising Quarry: a dusk sky, a voxel island meshed in
// chunks, a luminous brine plane that owns the waterline, foam strips rebuilt
// wherever land meets water, the beacon beam, buried Suncore glows and the
// particle effects mining and placing throw off.

import * as THREE from '../vendor/three.module.min.js';
import { WORLD, TIDE, BEACON, BLOCK, BLOCK_COLORS, STAIN_LEVELS, SKY } from './config.js';

const CHUNK = 32;
const WATER_COLORS = { deep: 0x0f5c66, shallow: 0x45d4c0, foam: 0xf0fffa };

const FACE_TABLE = [
  { dir: [1, 0, 0], shade: 0.86, corners: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]] },
  { dir: [-1, 0, 0], shade: 0.74, corners: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
  { dir: [0, 1, 0], shade: 1.0, corners: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]] },
  { dir: [0, -1, 0], shade: 0.5, corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { dir: [0, 0, 1], shade: 0.94, corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { dir: [0, 0, -1], shade: 0.8, corners: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]] },
];

function colorFor(kind) {
  const hex = BLOCK_COLORS[kind] ?? 0xff00ff;
  return new THREE.Color(hex);
}

/** A tiny deterministic value for per-block colour jitter. */
function cellNoise(x, y, z) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** One burst of additive/tinted points used for break, splash and drip effects. */
export class QuarryEffects {
  constructor(scene) {
    this.max = 720;
    this.cursor = 0;
    this.positions = new Float32Array(this.max * 3);
    this.colors = new Float32Array(this.max * 3);
    this.velocities = new Float32Array(this.max * 3);
    this.life = new Float32Array(this.max);
    this.positions.fill(-999);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    this.points = new THREE.Points(
      geometry,
      new THREE.PointsMaterial({
        size: 0.17,
        vertexColors: true,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        sizeAttenuation: true,
      }),
    );
    this.points.frustumCulled = false;
    scene.add(this.points);
    this.scene = scene;
    this.rings = [];
    this.debris = [];
  }

  /** Throw a handful of points from a block that just broke. */
  burst(x, y, z, hex, count = 16, power = 3.6) {
    const color = new THREE.Color(hex);
    for (let i = 0; i < count; i++) {
      const at = this.cursor;
      this.cursor = (this.cursor + 1) % this.max;
      this.positions[at * 3] = x + (Math.random() - 0.5) * 0.8;
      this.positions[at * 3 + 1] = y + (Math.random() - 0.5) * 0.8;
      this.positions[at * 3 + 2] = z + (Math.random() - 0.5) * 0.8;
      this.velocities[at * 3] = (Math.random() - 0.5) * power;
      this.velocities[at * 3 + 1] = Math.random() * power + 1.2;
      this.velocities[at * 3 + 2] = (Math.random() - 0.5) * power;
      this.colors[at * 3] = color.r;
      this.colors[at * 3 + 1] = color.g;
      this.colors[at * 3 + 2] = color.b;
      this.life[at] = 0.5 + Math.random() * 0.7;
    }
    this.points.geometry.attributes.color.needsUpdate = true;
  }

  /** Brine thrown up where a mined block's nearest ledge spills. */
  splash(x, y, z, count = 18) {
    this.burst(x, y + 0.1, z, 0xd7fff4, count, 2.4);
  }

  /** One brine drip off a drowned ledge, falling back into the water. */
  drip(x, y, z) {
    const at = this.cursor;
    this.cursor = (this.cursor + 1) % this.max;
    this.positions[at * 3] = x;
    this.positions[at * 3 + 1] = y;
    this.positions[at * 3 + 2] = z;
    this.velocities[at * 3] = (Math.random() - 0.5) * 0.25;
    this.velocities[at * 3 + 1] = -0.6;
    this.velocities[at * 3 + 2] = (Math.random() - 0.5) * 0.25;
    this.colors[at * 3] = 0.55;
    this.colors[at * 3 + 1] = 0.95;
    this.colors[at * 3 + 2] = 0.9;
    this.life[at] = 0.7;
    this.points.geometry.attributes.color.needsUpdate = true;
  }

  /** Chunky voxel shards thrown out of a broken block. */
  chunks(x, y, z, hex, count = 18, power = 4.6) {
    const base = new THREE.Color(hex);
    const geometry = new THREE.BoxGeometry(0.22, 0.22, 0.22);
    for (let i = 0; i < count; i++) {
      const shade = 0.78 + Math.random() * 0.5;
      const mesh = new THREE.Mesh(
        geometry,
        new THREE.MeshBasicMaterial({ color: base.clone().multiplyScalar(shade), transparent: true }),
      );
      mesh.position.set(x + (Math.random() - 0.5) * 0.7, y + (Math.random() - 0.5) * 0.7, z + (Math.random() - 0.5) * 0.7);
      mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      this.scene.add(mesh);
      this.debris.push({
        mesh,
        vx: (Math.random() - 0.5) * power,
        vy: Math.random() * power + 1.6,
        vz: (Math.random() - 0.5) * power,
        spin: (Math.random() - 0.5) * 9,
        age: 0,
        life: 1.15 + Math.random() * 0.5,
      });
    }
  }

  /** A ripple ring that widens and fades at a shoreline point. */
  ring(x, y, z, hex = 0xa8fff0) {
    const geometry = new THREE.RingGeometry(0.35, 0.52, 24);
    const material = new THREE.MeshBasicMaterial({
      color: hex,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, y + 0.05, z);
    this.scene.add(mesh);
    this.rings.push({ mesh, age: 0, life: 1.1 });
  }

  update(dt) {
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.positions[i * 3 + 1] = -999;
        continue;
      }
      this.velocities[i * 3 + 1] -= 13 * dt;
      this.positions[i * 3] += this.velocities[i * 3] * dt;
      this.positions[i * 3 + 1] += this.velocities[i * 3 + 1] * dt;
      this.positions[i * 3 + 2] += this.velocities[i * 3 + 2] * dt;
    }
    this.points.geometry.attributes.position.needsUpdate = true;

    for (let i = this.debris.length - 1; i >= 0; i--) {
      const shard = this.debris[i];
      shard.age += dt;
      shard.vy -= 17 * dt;
      shard.mesh.position.x += shard.vx * dt;
      shard.mesh.position.y += shard.vy * dt;
      shard.mesh.position.z += shard.vz * dt;
      shard.mesh.rotation.x += shard.spin * dt;
      shard.mesh.rotation.z += shard.spin * 0.7 * dt;
      const t = shard.age / shard.life;
      shard.mesh.material.opacity = Math.max(0, 1 - Math.max(0, t - 0.65) / 0.35);
      if (t >= 1) {
        this.scene.remove(shard.mesh);
        shard.mesh.material.dispose();
        this.debris.splice(i, 1);
      }
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const ring = this.rings[i];
      ring.age += dt;
      const t = ring.age / ring.life;
      ring.mesh.scale.setScalar(1 + t * 6);
      ring.mesh.material.opacity = 0.85 * (1 - t);
      if (t >= 1) {
        this.scene.remove(ring.mesh);
        ring.mesh.geometry.dispose();
        ring.mesh.material.dispose();
        this.rings.splice(i, 1);
      }
    }
  }
}

/** The whole world's look: sky, lights, terrain, brine, foam, beacon, glows. */
export class QuarryRenderer {
  constructor(canvas, world) {
    this.world = world;
    this.canvas = canvas;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(SKY.bottom);
    this.scene.fog = new THREE.FogExp2(SKY.fog, 0.0036);

    this.camera = new THREE.PerspectiveCamera(72, 1, 0.1, 420);
    this.camera.position.set(WORLD.half, 20, WORLD.half + 34);

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(1);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.4;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.blockColors = new Map();
    for (const kind of Object.values(BLOCK)) this.blockColors.set(kind, colorFor(kind));

    this.tint = {
      uTide: { value: TIDE.start },
      uHighWater: { value: TIDE.highWaterMark },
      uStainY: { value: STAIN_LEVELS.slice() },
    };

    this.chunks = new Map();
    this.suncoreVisuals = [];
    this.waterLevel = TIDE.start;
    this.time = 0;

    this.buildSky();
    this.buildLights();
    this.buildTerrain();
    this.buildRopes();
    this.buildWater();
    this.buildBeacon();
    this.buildSuncoreGlows();
    this.effects = new QuarryEffects(this.scene);
    this.buildViewmodel();
    this.resize();
  }

  /**
   * The held tools: a chunky voxel pickaxe and a held block, parented to the
   * camera so they sit in the lower right of the frame like a first-person
   * game. Staged shots raise them; normal play never does.
   */
  buildViewmodel() {
    this.scene.add(this.camera);
    const flat = (hex) => new THREE.MeshBasicMaterial({ color: hex });
    const view = new THREE.Group();
    view.visible = false;
    this.camera.add(view);
    this.viewmodel = view;

    const pickaxe = new THREE.Group();
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.5, 0.055), flat(0x6d4a2e));
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.13, 0.07), flat(0x46301f));
    grip.position.y = -0.2;
    const collar = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 0.1), flat(0x3b2a1c));
    collar.position.y = 0.22;
    const headBar = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.07, 0.1), flat(0xc6d8e2));
    headBar.position.y = 0.28;
    const tipL = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.07, 0.09), flat(0x7d94a4));
    tipL.position.set(-0.1, 0.235, 0);
    tipL.rotation.z = 1.45;
    const tipR = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.07, 0.09), flat(0x7d94a4));
    tipR.position.set(0.1, 0.235, 0);
    tipR.rotation.z = -1.45;
    pickaxe.add(handle, grip, collar, headBar, tipL, tipR);
    pickaxe.position.set(0.45, -0.45, -0.62);
    pickaxe.rotation.set(0.15, -0.35, 0.62);
    pickaxe.scale.setScalar(0.5);
    view.add(pickaxe);
    this.viewmodelPickaxe = pickaxe;

    const held = new THREE.Group();
    const cube = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.22), flat(0xdcc79c));
    held.add(cube);
    const edgeMat = flat(0x8d7752);
    const edgeBar = (w, h, d, x, y, z) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), edgeMat);
      mesh.position.set(x, y, z);
      held.add(mesh);
    };
    const e = 0.028;
    const h = 0.115;
    for (const ay of [-h, h]) for (const az of [-h, h]) edgeBar(0.23, e, e, 0, ay, az);
    for (const ax of [-h, h]) for (const az of [-h, h]) edgeBar(e, 0.23, e, ax, 0, az);
    for (const ax of [-h, h]) for (const ay of [-h, h]) edgeBar(e, e, 0.23, ax, ay, 0);
    held.position.set(0.42, -0.27, -0.6);
    held.rotation.set(0.3, 0.65, 0.18);
    held.scale.setScalar(0.55);
    view.add(held);
    this.viewmodelBlock = held;
  }

  setViewmodel(kind) {
    this.viewmodel.visible = !!kind;
    this.viewmodelPickaxe.visible = kind === 'pickaxe';
    this.viewmodelBlock.visible = kind === 'block';
  }

  buildSky() {
    const geometry = new THREE.SphereGeometry(240, 32, 20);
    const material = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTop: { value: new THREE.Color(SKY.top) },
        uHorizon: { value: new THREE.Color(SKY.horizon) },
        uBottom: { value: new THREE.Color(SKY.bottom) },
        uSunColor: { value: new THREE.Color(SKY.sunColor) },
        uSunDir: { value: new THREE.Vector3(-0.62, 0.16, 0.77).normalize() },
      },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec3 vDir;
        uniform vec3 uTop, uHorizon, uBottom, uSunColor, uSunDir;
        void main() {
          vec3 dir = normalize(vDir);
          float h = dir.y;
          vec3 col = mix(uHorizon, uTop, smoothstep(0.0, 0.6, h));
          col = mix(uBottom, col, smoothstep(-0.3, 0.02, h));
          float sun = pow(max(dot(dir, normalize(uSunDir)), 0.0), 48.0);
          col += uSunColor * sun * 2.2;
          float glow = pow(max(dot(dir, normalize(vec3(uSunDir.x, 0.02, uSunDir.z))), 0.0), 5.0);
          col += uSunColor * glow * smoothstep(-0.05, 0.18, h) * 0.32;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    // The dome follows the camera (see render) so its far side never clips
    // against the camera's far plane and shows the raw background colour.
    this.sky = new THREE.Mesh(geometry, material);
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -1;
    this.scene.add(this.sky);
  }

  buildLights() {
    this.scene.add(new THREE.HemisphereLight(0xa8b8e8, 0x14242a, 1.55));
    const sun = new THREE.DirectionalLight(0xffb173, 3.0);
    sun.position.set(-70, 34, 92);
    this.scene.add(sun);
    const fill = new THREE.DirectionalLight(0x9fb4e6, 1.5);
    fill.position.set(90, 40, 40);
    this.scene.add(fill);
    const bounce = new THREE.DirectionalLight(0x4f86c8, 0.8);
    bounce.position.set(-40, 18, -90);
    this.scene.add(bounce);
  }

  terrainMaterial() {
    if (this.terrainMat) return this.terrainMat;
    const material = new THREE.MeshLambertMaterial({ vertexColors: true });
    const tint = this.tint;
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uTide = tint.uTide;
      shader.uniforms.uHighWater = tint.uHighWater;
      shader.uniforms.uStainY = tint.uStainY;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float vWY;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWY = (modelMatrix * vec4(position, 1.0)).y;');
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nvarying float vWY;\nuniform float uTide;\nuniform float uHighWater;\nuniform float uStainY[3];',
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float submerged = 1.0 - smoothstep(uTide - 0.7, uTide + 0.12, vWY);
          diffuseColor.rgb = mix(diffuseColor.rgb * vec3(0.9, 1.02, 1.02), vec3(0.015, 0.10, 0.115), submerged * 0.86);
          float wetEdge = 1.0 - smoothstep(0.0, 0.55, abs(vWY - uTide));
          diffuseColor.rgb += vec3(0.02, 0.075, 0.075) * wetEdge * 0.55;
          for (int i = 0; i < 3; i++) {
            float stain = 1.0 - smoothstep(0.0, 0.24, abs(vWY - uStainY[i]));
            diffuseColor.rgb *= 1.0 - stain * 0.5;
          }
          float mark = 1.0 - smoothstep(0.05, 0.3, abs(vWY - uHighWater));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.015, 0.16, 0.18), mark * 0.9);
          float markEdge = 1.0 - smoothstep(0.0, 0.06, abs(vWY - uHighWater - 0.32));
          diffuseColor.rgb += vec3(0.1, 0.42, 0.4) * markEdge;`,
        );
    };
    this.terrainMat = material;
    return material;
  }

  buildTerrain() {
    const count = Math.ceil(this.world.size / CHUNK);
    for (let cz = 0; cz < count; cz++) {
      for (let cx = 0; cx < count; cx++) this.rebuildChunk(cx, cz);
    }
  }

  /** Rebuild every terrain chunk from the current block grid (used on restart). */
  rebuildAllTerrain() {
    const count = Math.ceil(this.world.size / CHUNK);
    for (let cz = 0; cz < count; cz++) {
      for (let cx = 0; cx < count; cx++) this.rebuildChunk(cx, cz);
    }
    this.updateFoam(this.world, this.waterLevel, true);
  }

  rebuildChunk(cx, cz) {
    const world = this.world;
    const size = world.size;
    const x0 = cx * CHUNK;
    const z0 = cz * CHUNK;
    const x1 = Math.min(size - 1, x0 + CHUNK - 1);
    const z1 = Math.min(size - 1, z0 + CHUNK - 1);
    const positions = [];
    const normals = [];
    const colors = [];

    for (let y = 0; y < world.height; y++) {
      for (let z = z0; z <= z1; z++) {
        for (let x = x0; x <= x1; x++) {
          const kind = world.get(x, y, z);
          if (kind === BLOCK.AIR) continue;
          const base = this.blockColors.get(kind);
          for (const face of FACE_TABLE) {
            if (y === 0 && face.dir[1] === -1) continue;
            if (world.isSolid(x + face.dir[0], y + face.dir[1], z + face.dir[2])) continue;
            const jitter = 0.9 + cellNoise(x, y, z) * 0.17;
            // Horizontal strata: reads as geology and keeps a single palette
            // from turning the island into one flat colour.
            const strata = 0.94 + 0.06 * (0.5 + 0.5 * Math.sin(y * 0.85 + 0.4));
            const shade = face.shade * jitter * strata;
            const [a, b, c, d] = face.corners;
            for (const corner of [a, b, c, a, c, d]) {
              positions.push(x + corner[0], y + corner[1], z + corner[2]);
              normals.push(face.dir[0], face.dir[1], face.dir[2]);
              const lower = corner[1] === 0 ? 0.84 : 1;
              colors.push(base.r * shade * lower, base.g * shade * lower, base.b * shade * lower);
            }
          }
        }
      }
    }

    const key = `${cx},${cz}`;
    let mesh = this.chunks.get(key);
    if (!mesh) {
      mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.terrainMaterial());
      mesh.matrixAutoUpdate = false;
      this.scene.add(mesh);
      this.chunks.set(key, mesh);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.computeBoundingSphere();
    mesh.geometry.dispose();
    mesh.geometry = geometry;
  }

  /** Rebuild the one chunk a mined or placed block belongs to. */
  rebuildAt(x, y, z) {
    const cx = Math.floor(x / CHUNK);
    const cz = Math.floor(z / CHUNK);
    this.rebuildChunk(cx, cz);
    const lx = x % CHUNK;
    const lz = z % CHUNK;
    if (lx <= 0) this.rebuildChunk(cx - 1, cz);
    if (lx >= CHUNK - 1) this.rebuildChunk(cx + 1, cz);
    if (lz <= 0) this.rebuildChunk(cx, cz - 1);
    if (lz >= CHUNK - 1) this.rebuildChunk(cx, cz + 1);
  }

  buildRopes() {
    const points = [];
    for (const run of this.world.ropeRuns) {
      for (const [x1, y1, z1, x2, y2, z2] of run) {
        const segments = 6;
        for (let i = 0; i < segments; i++) {
          const t0 = i / segments;
          const t1 = (i + 1) / segments;
          const sag0 = Math.sin(t0 * Math.PI) * 0.32;
          const sag1 = Math.sin(t1 * Math.PI) * 0.32;
          points.push(x1 + (x2 - x1) * t0, y1 + (y2 - y1) * t0 - sag0, z1 + (z2 - z1) * t0);
          points.push(x1 + (x2 - x1) * t1, y1 + (y2 - y1) * t1 - sag1, z1 + (z2 - z1) * t1);
        }
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    const material = new THREE.LineBasicMaterial({ color: 0xd9c9a4, transparent: true, opacity: 0.75 });
    this.scene.add(new THREE.LineSegments(geometry, material));
  }

  buildWater() {
    const span = this.world.size + 30;
    const geometry = new THREE.PlaneGeometry(span, span, 1, 1);
    const uniforms = {
      uTime: { value: 0 },
      uDeep: { value: new THREE.Color(WATER_COLORS.deep) },
      uShallow: { value: new THREE.Color(WATER_COLORS.shallow) },
      uFoam: { value: new THREE.Color(WATER_COLORS.foam) },
    };
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      uniforms,
      vertexShader: `
        varying vec3 vWorld;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorld = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uDeep, uShallow, uFoam;
        varying vec3 vWorld;
        void main() {
          float band = sin(vWorld.x * 0.3 + uTime * 0.65)
                     + sin(vWorld.z * 0.24 - uTime * 0.9)
                     + sin((vWorld.x + vWorld.z) * 0.11 + uTime * 0.35);
          float stripes = smoothstep(-0.7, 1.5, band);
          vec3 col = mix(uDeep, uShallow, 0.1 + stripes * 0.82);
          float glint = pow(max(0.0, sin(vWorld.x * 0.65 + vWorld.z * 0.5 + uTime * 1.2)), 18.0);
          col += uFoam * glint * 0.22;
          gl_FragColor = vec4(col, 0.66 + stripes * 0.16);
        }
      `,
    });
    this.waterUniforms = uniforms;
    this.water = new THREE.Mesh(geometry, material);
    this.water.rotation.x = -Math.PI / 2;
    this.water.position.set(WORLD.half, TIDE.start, WORLD.half);
    this.water.renderOrder = 3;
    this.water.frustumCulled = false;
    this.scene.add(this.water);

    const foamCore = new THREE.MeshBasicMaterial({
      color: 0xdcfff6,
      transparent: true,
      opacity: 0.96,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const foamGlow = new THREE.MeshBasicMaterial({
      color: 0x3fe3d2,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.foamCoreMesh = new THREE.Mesh(new THREE.BufferGeometry(), foamCore);
    this.foamGlowMesh = new THREE.Mesh(new THREE.BufferGeometry(), foamGlow);
    this.foamCoreMesh.renderOrder = 4;
    this.foamGlowMesh.renderOrder = 3;
    this.foamCoreMesh.frustumCulled = false;
    this.foamGlowMesh.frustumCulled = false;
    this.scene.add(this.foamGlowMesh, this.foamCoreMesh);
    this.foamTide = -999;
    this.updateFoam(this.world, TIDE.start, true);
  }

  /**
   * Rebuild the bright foam line exactly where the brine meets land: one thin
   * vertical strip per shoreline cell edge. This is the loudest thing in the
   * lowlands and the reason the twist survives a 150-pixel thumbnail.
   */
  updateFoam(world, level, force = false) {
    if (!force && Math.abs(level - this.foamTide) < TIDE.foamRefresh) return;
    this.foamTide = level;
    const core = [];
    const glow = [];
    const shorePoints = [];
    const size = world.size;
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (let z = 1; z < size - 1; z++) {
      for (let x = 1; x < size - 1; x++) {
        const top = world.heightAt(x, z) + 1;
        if (top < level - 0.02) continue;
        for (const [dx, dz] of dirs) {
          const ntop = world.heightAt(x + dx, z + dz) + 1;
          if (ntop > level - 0.04) continue;
          const ex = x + 0.5 + dx * 0.5;
          const ez = z + 0.5 + dz * 0.5;
          const ax = dx === 0 ? 0.5 : 0;
          const az = dz === 0 ? 0.5 : 0;
          const quad = (y0, y1, out) => {
            out.push(ex - ax, y0, ez - az, ex + ax, y0, ez + az, ex + ax, y1, ez + az);
            out.push(ex - ax, y0, ez - az, ex + ax, y1, ez + az, ex - ax, y1, ez - az);
          };
          quad(level - 0.06, level + 0.19, core);
          quad(level - 0.3, level + 0.42, glow);
          if (dx === 1 || dz === 1) shorePoints.push({ x: ex, y: level + 0.22, z: ez });
        }
      }
    }
    const build = (positions, mesh) => {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      mesh.geometry.dispose();
      mesh.geometry = geometry;
    };
    build(core, this.foamCoreMesh);
    build(glow, this.foamGlowMesh);
    this.shorePoints = shorePoints;
  }

  buildBeacon() {
    const { x, z } = BEACON;
    const baseY = this.world.beacon.groundY ?? BEACON.summitY;
    const beamGeo = new THREE.CylinderGeometry(0.9, 2.5, 44, 14, 1, true);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xa9d8ff,
      transparent: true,
      opacity: 0.17,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.beam = new THREE.Mesh(beamGeo, beamMat);
    this.beam.position.set(x + 0.5, baseY + 3 + 22, z + 0.5);
    this.beam.renderOrder = 2;
    this.scene.add(this.beam);

    const coreGeo = new THREE.CylinderGeometry(0.22, 0.6, 44, 8, 1, true);
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xf2fbff,
      transparent: true,
      opacity: 0.5,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.beamCore = new THREE.Mesh(coreGeo, coreMat);
    this.beamCore.position.copy(this.beam.position);
    this.beamCore.renderOrder = 2;
    this.scene.add(this.beamCore);

    const orb = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.62, 0),
      new THREE.MeshBasicMaterial({ color: 0xfff8d8 }),
    );
    orb.position.set(x + 0.5, baseY + 3.4, z + 0.5);
    this.scene.add(orb);
    this.orb = orb;

    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(1.5, 12, 10),
      new THREE.MeshBasicMaterial({
        color: 0xffe3a6,
        transparent: true,
        opacity: 0.3,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    halo.position.copy(orb.position);
    this.scene.add(halo);
    this.halo = halo;

    const light = new THREE.PointLight(0xffd9a1, 26, 40, 2);
    light.position.copy(orb.position);
    this.scene.add(light);
  }

  buildSuncoreGlows() {
    for (const site of this.world.sunCoreSites) {
      const group = new THREE.Group();
      const crystal = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.34, 0),
        new THREE.MeshBasicMaterial({ color: 0xffd271 }),
      );
      crystal.position.set(site.x + 0.5, site.y + 0.5, site.z + 0.5);
      group.add(crystal);

      const ground = this.world.heightAt(site.x, site.z) + 1;
      const plumeTop = Math.max(ground + 3.2, TIDE.start + 2.4);
      const count = 14;
      const positions = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        positions[i * 3] = site.x + 0.5 + (Math.random() - 0.5) * 1.0;
        positions[i * 3 + 1] = ground + Math.random() * (plumeTop - ground);
        positions[i * 3 + 2] = site.z + 0.5 + (Math.random() - 0.5) * 1.0;
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const plume = new THREE.Points(
        geometry,
        new THREE.PointsMaterial({
          color: 0xffb849,
          size: 0.12,
          transparent: true,
          opacity: 0.6,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          sizeAttenuation: true,
        }),
      );
      group.add(plume);
      this.scene.add(group);
      this.suncoreVisuals.push({ site, group, crystal, plume });
    }
  }

  hideSuncore(site) {
    const visual = this.suncoreVisuals.find((v) => v.site === site || (v.site.index === site.index && v.site.x === site.x));
    if (visual) visual.group.visible = false;
  }

  setTideLevel(level) {
    this.waterLevel = level;
    this.water.position.y = level;
    this.tint.uTide.value = level;
    this.updateFoam(this.world, level);
  }

  setTideFrozen(frozen) {
    this.waterUniforms.uTime.value = frozen ? this.waterUniforms.uTime.value : this.time;
  }

  resize() {
    const width = this.canvas.clientWidth || window.innerWidth;
    const height = this.canvas.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  render(dt) {
    this.time += dt;
    if (this.sky) this.sky.position.copy(this.camera.position);
    // A few drips off the nearest ledges keep the drowned rock wet-looking.
    this.dripClock = (this.dripClock ?? 0) + dt;
    if (this.dripClock > 0.14 && this.shorePoints && this.shorePoints.length > 0) {
      this.dripClock = 0;
      for (let i = 0; i < 3; i++) {
        const point = this.shorePoints[Math.floor(Math.random() * this.shorePoints.length)];
        this.effects.drip(point.x, point.y, point.z);
      }
    }
    this.waterUniforms.uTime.value = this.time;
    this.effects.update(dt);
    if (this.beam) {
      this.beam.material.opacity = 0.15 + Math.sin(this.time * 1.7) * 0.03;
      this.beamCore.material.opacity = 0.44 + Math.sin(this.time * 2.3) * 0.08;
    }
    if (this.halo) this.halo.scale.setScalar(1 + Math.sin(this.time * 2.1) * 0.08);
    for (const visual of this.suncoreVisuals) {
      if (!visual.group.visible) continue;
      visual.crystal.rotation.y += dt * 1.4;
      visual.crystal.rotation.x += dt * 0.7;
      visual.crystal.position.y = visual.site.y + 0.5 + Math.sin(this.time * 2 + visual.site.index) * 0.06;
    }
    this.renderer.render(this.scene, this.camera);
  }
}
