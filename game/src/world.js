// Ember Drop — the valley: procedural terrain, lake, airstrip, forest, sky.
// One seeded build, so the same seed always grows the same valley. The
// height function here is the same one the flight model trusts for the ground.

import * as THREE from 'three';
import { FIRE_ZONES, LAKE, PALETTE, RUNWAY, WATER_LEVEL, WORLD_SIZE } from './config.js';
import { createFractalNoise, createRandom } from './random.js';

const HALF = WORLD_SIZE / 2;

function smoothstep(a, b, t) {
  const x = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return x * x * (3 - 2 * x);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function createWorld(scene, seed, opts = {}) {
  const rand = createRandom(seed);
  const hills = createFractalNoise(seed * 7 + 11, 4);
  const patch = createFractalNoise(seed * 13 + 5, 3);

  // --- height field -------------------------------------------------------
  // Rolling hills, a mountain rim at the edges, a basin for the lake, and a
  // flat shelf for the airstrip. Every query below uses this one function.
  function terrainHeight(x, z) {
    let h = hills(x * 0.00045, z * 0.00045) * 62 - 8;
    h += hills(x * 0.0021 + 40, z * 0.0021 + 40) * 7;
    const rim = Math.max(Math.abs(x), Math.abs(z)) / HALF;
    h += smoothstep(0.72, 1.0, rim) * 240;
    const dl = Math.hypot(x - LAKE.x, z - LAKE.z);
    h = lerp(h, -7, smoothstep(LAKE.radius + 90, LAKE.radius - 60, dl));
    const runwayPad =
      smoothstep(RUNWAY.width / 2 + 90, RUNWAY.width / 2, Math.abs(x - RUNWAY.x)) *
      smoothstep(RUNWAY.length / 2 + 90, RUNWAY.length / 2, Math.abs(z - RUNWAY.z));
    h = lerp(h, 4, runwayPad);
    return h;
  }

  // --- terrain mesh -------------------------------------------------------
  // Low quality (software rendering) uses a coarser mesh; the height
  // function — and therefore the flying — is identical either way.
  const SEGMENTS = opts.lowQuality ? 96 : 160;
  const terrainGeo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, SEGMENTS, SEGMENTS);
  terrainGeo.rotateX(-Math.PI / 2);
  const pos = terrainGeo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const grass = new THREE.Color(PALETTE.grass);
  const dry = new THREE.Color(PALETTE.dryGrass);
  const rock = new THREE.Color(PALETTE.rock);
  const sand = new THREE.Color(PALETTE.sand);
  const scorch = new THREE.Color(0x2e241c);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const h = terrainHeight(x, z);
    pos.setY(i, h);
    const n = patch(x * 0.0016, z * 0.0016);
    tmp.copy(grass).lerp(dry, n);
    if (h > 46) tmp.lerp(rock, smoothstep(46, 90, h));
    if (h < WATER_LEVEL + 1.6) tmp.lerp(sand, smoothstep(WATER_LEVEL + 1.6, WATER_LEVEL + 0.2, h));
    for (const zone of FIRE_ZONES) {
      const d = Math.hypot(x - zone.x, z - zone.z);
      tmp.lerp(scorch, smoothstep(170, 60, d) * 0.55);
    }
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();
  const terrain = new THREE.Mesh(
    terrainGeo,
    new THREE.MeshLambertMaterial({ vertexColors: true }),
  );
  terrain.receiveShadow = true;
  scene.add(terrain);

  // --- lake water ---------------------------------------------------------
  const waterMat = new THREE.MeshPhongMaterial({
    color: PALETTE.water,
    transparent: true,
    opacity: 0.78,
    shininess: 120,
    specular: 0x99ccdd,
  });
  const water = new THREE.Mesh(new THREE.CircleGeometry(LAKE.radius, 48), waterMat);
  water.rotation.x = -Math.PI / 2;
  water.position.set(LAKE.x, WATER_LEVEL, LAKE.z);
  scene.add(water);

  // --- runway: a canvas-drawn strip (asphalt, centreline, thresholds, 19/01)
  const runwayTexture = makeRunwayTexture();
  const runway = new THREE.Mesh(
    new THREE.PlaneGeometry(RUNWAY.width, RUNWAY.length),
    new THREE.MeshLambertMaterial({ map: runwayTexture }),
  );
  runway.rotation.x = -Math.PI / 2;
  runway.position.set(RUNWAY.x, 4.25, RUNWAY.z);
  runway.receiveShadow = true;
  scene.add(runway);

  // --- forest: instanced trunks and cones ---------------------------------
  const treeSpots = [];
  let guard = 0;
  while (treeSpots.length < 1500 && guard < 20000) {
    guard += 1;
    const x = (rand() - 0.5) * (WORLD_SIZE - 260);
    const z = (rand() - 0.5) * (WORLD_SIZE - 260);
    const h = terrainHeight(x, z);
    if (h < WATER_LEVEL + 1 || h > 70) continue;
    if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.radius + 25) continue;
    if (
      Math.abs(x - RUNWAY.x) < RUNWAY.width / 2 + 30 &&
      Math.abs(z - RUNWAY.z) < RUNWAY.length / 2 + 30
    ) continue;
    let nearFire = false;
    for (const zone of FIRE_ZONES) {
      if (Math.hypot(x - zone.x, z - zone.z) < 45) nearFire = true;
    }
    if (nearFire) continue;
    treeSpots.push({ x, z, h, s: 0.8 + rand() * 0.9, rot: rand() * Math.PI * 2 });
  }
  const trunkGeo = new THREE.CylinderGeometry(0.5, 0.8, 5, 5);
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x5a4128 });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeSpots.length);
  const coneGeo = new THREE.ConeGeometry(4.2, 13, 6);
  const coneMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const cones = new THREE.InstancedMesh(coneGeo, coneMat, treeSpots.length);
  const dummy = new THREE.Object3D();
  const leaf = new THREE.Color();
  treeSpots.forEach((spot, i) => {
    dummy.position.set(spot.x, spot.h + 2.5 * spot.s, spot.z);
    dummy.scale.setScalar(spot.s);
    dummy.rotation.y = spot.rot;
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
    dummy.position.y = spot.h + (5 + 6.5) * spot.s;
    dummy.updateMatrix();
    cones.setMatrixAt(i, dummy.matrix);
    const warm = patch(spot.x * 0.004, spot.z * 0.004);
    leaf.setHSL(0.26 - warm * 0.09, 0.5, 0.26 + rand() * 0.1);
    cones.setColorAt(i, leaf);
  });
  trunks.instanceMatrix.needsUpdate = true;
  cones.instanceMatrix.needsUpdate = true;
  scene.add(trunks);
  scene.add(cones);

  // --- rocks --------------------------------------------------------------
  const rockGeo = new THREE.DodecahedronGeometry(2.2, 0);
  const rockMat = new THREE.MeshLambertMaterial({ color: 0x8a7f74 });
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, 90);
  for (let i = 0; i < 90; i += 1) {
    const x = (rand() - 0.5) * (WORLD_SIZE - 200);
    const z = (rand() - 0.5) * (WORLD_SIZE - 200);
    dummy.position.set(x, terrainHeight(x, z) + 0.5, z);
    dummy.scale.set(0.6 + rand() * 1.8, 0.5 + rand() * 1.2, 0.6 + rand() * 1.8);
    dummy.rotation.set(rand() * 3, rand() * 3, rand() * 3);
    dummy.updateMatrix();
    rocks.setMatrixAt(i, dummy.matrix);
  }
  rocks.instanceMatrix.needsUpdate = true;
  scene.add(rocks);

  // --- sky dome, sun and clouds -------------------------------------------
  const skyUniforms = {
    topColor: { value: new THREE.Color(PALETTE.skyTop) },
    horizonColor: { value: new THREE.Color(PALETTE.skyHorizon) },
    sunDirection: { value: new THREE.Vector3(-0.55, 0.42, -0.35).normalize() },
    sunColor: { value: new THREE.Color(PALETTE.sun) },
  };
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(4300, 24, 16),
    new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 horizonColor;
        uniform vec3 sunDirection;
        uniform vec3 sunColor;
        varying vec3 vDir;
        void main() {
          vec3 dir = normalize(vDir);
          float h = clamp(dir.y, -0.1, 1.0);
          vec3 col = mix(horizonColor, topColor, smoothstep(0.02, 0.55, h));
          float sunAmount = max(dot(dir, normalize(sunDirection)), 0.0);
          col += sunColor * (pow(sunAmount, 220.0) * 1.4 + pow(sunAmount, 10.0) * 0.30);
          gl_FragColor = vec4(col, 1.0);
        }`,
    }),
  );
  scene.add(sky);

  const cloudTexture = makeCloudTexture();
  const clouds = [];
  for (let i = 0; i < 16; i += 1) {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: cloudTexture,
      transparent: true,
      opacity: 0.55 + rand() * 0.3,
      depthWrite: false,
    }));
    const a = rand() * Math.PI * 2;
    const r = 600 + rand() * 2600;
    sprite.position.set(Math.cos(a) * r, 320 + rand() * 220, Math.sin(a) * r);
    sprite.scale.set(420 + rand() * 420, 110 + rand() * 90, 1);
    scene.add(sprite);
    clouds.push(sprite);
  }

  // --- lights ---------------------------------------------------------------
  const sun = new THREE.DirectionalLight(PALETTE.sun, 2.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -260;
  sun.shadow.camera.right = 260;
  sun.shadow.camera.top = 260;
  sun.shadow.camera.bottom = -260;
  sun.shadow.camera.near = 10;
  sun.shadow.camera.far = 2600;
  sun.shadow.bias = -0.0006;
  scene.add(sun);
  scene.add(sun.target);
  const hemi = new THREE.HemisphereLight(PALETTE.skyTop, 0x8a6f4d, 0.9);
  scene.add(hemi);
  scene.fog = new THREE.Fog(PALETTE.fog, 900, 3900);

  function placeSun(elevation, azimuth) {
    const dir = new THREE.Vector3(
      Math.cos(elevation) * Math.sin(azimuth),
      Math.sin(elevation),
      Math.cos(elevation) * Math.cos(azimuth),
    );
    skyUniforms.sunDirection.value.copy(dir);
    sun.position.copy(dir).multiplyScalar(1200);
  }
  placeSun(0.42, -2.2);

  let time = 0;
  return {
    terrainHeight,
    /** Move the shadow frustum with the plane and drift the clouds. */
    update(dt, planePos) {
      time += dt;
      sun.position.set(
        planePos.x + skyUniforms.sunDirection.value.x * 1200,
        planePos.y + 500,
        planePos.z + skyUniforms.sunDirection.value.z * 1200,
      );
      sun.target.position.set(planePos.x, 0, planePos.z);
      waterMat.opacity = 0.74 + Math.sin(time * 0.7) * 0.04;
      water.position.y = WATER_LEVEL + Math.sin(time * 0.5) * 0.08;
      for (const cloud of clouds) {
        cloud.position.x += dt * 2.2;
        if (cloud.position.x > 3600) cloud.position.x = -3600;
      }
    },
    /** Re-light the valley for a different time of day (the dusk shot). */
    setTimeOfDay({ elevation, azimuth, skyTop, skyHorizon, fog, sunColor, sunIntensity }) {
      skyUniforms.topColor.value.set(skyTop);
      skyUniforms.horizonColor.value.set(skyHorizon);
      skyUniforms.sunColor.value.set(sunColor);
      sun.color.set(sunColor);
      sun.intensity = sunIntensity;
      scene.fog.color.set(fog);
      placeSun(elevation, azimuth);
    },
  };
}

/** The runway strip, drawn once on a canvas: asphalt, edge lines, dashes, 19/01. */
function makeRunwayTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#333336';
  ctx.fillRect(0, 0, 128, 1024);
  ctx.fillStyle = '#3d3d40';
  for (let i = 0; i < 400; i += 1) {
    ctx.fillRect(Math.random() * 128, Math.random() * 1024, 2, 2);
  }
  ctx.fillStyle = '#f2f2e8';
  ctx.fillRect(6, 0, 4, 1024);
  ctx.fillRect(118, 0, 4, 1024);
  ctx.fillRect(61, 40, 6, 40);
  for (let y = 120; y < 900; y += 80) ctx.fillRect(61, y, 6, 44);
  ctx.fillRect(61, 944, 6, 40);
  // Threshold bars at both ends.
  for (let x = 16; x < 116; x += 14) {
    ctx.fillRect(x, 14, 8, 26);
    ctx.fillRect(x, 984, 8, 26);
  }
  ctx.fillStyle = '#f2f2e8';
  ctx.font = 'bold 44px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.save();
  ctx.translate(64, 120);
  ctx.rotate(Math.PI);
  ctx.fillText('19', 0, 0);
  ctx.restore();
  ctx.fillText('01', 64, 950);
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 4;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** One soft cloud puff, drawn on a canvas and reused by every cloud sprite. */
function makeCloudTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const puffs = [
    [70, 80, 52], [120, 66, 62], [175, 82, 54], [100, 92, 46], [150, 94, 44],
  ];
  for (const [x, y, r] of puffs) {
    const g = ctx.createRadialGradient(x, y, 4, x, y, r);
    g.addColorStop(0, 'rgba(255, 250, 244, 0.85)');
    g.addColorStop(1, 'rgba(255, 250, 244, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 128);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
