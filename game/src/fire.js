// Ember Drop — the wildfires. Three zones with their own intensity, flame
// cones that flicker, smoke columns that rise, and a target ring on the
// ground so the pilot always knows where the drop has to land.

import * as THREE from 'three';
import { FIRE, FIRE_ZONES, TANK } from './config.js';
import { createRandom } from './random.js';

const SMOKE_PER_ZONE = 42;

export function createFires(scene, seed) {
  const rand = createRandom(seed + 99);
  const zones = FIRE_ZONES.map((def, index) => {
    const group = new THREE.Group();
    group.position.set(def.x, 0, def.z);

    // Target ring on the ground: the drop zone the pilot aims for.
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(96, 110, 48),
      new THREE.MeshBasicMaterial({
        color: 0xff7a1a, transparent: true, opacity: 0.85, side: THREE.DoubleSide,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 1.2;
    group.add(ring);
    const innerRing = new THREE.Mesh(
      new THREE.RingGeometry(28, 34, 32),
      new THREE.MeshBasicMaterial({
        color: 0xffd23f, transparent: true, opacity: 0.9, side: THREE.DoubleSide,
      }),
    );
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = 1.2;
    group.add(innerRing);

    // Flame cones: emissive, so they glow against the dusk terrain.
    const flameMat = new THREE.MeshBasicMaterial({
      color: 0xff6a1a, transparent: true, opacity: 0.85,
    });
    const flames = [];
    for (let i = 0; i < 7; i += 1) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(7 + rand() * 6, 26 + rand() * 22, 7), flameMat);
      const a = rand() * Math.PI * 2;
      const r = rand() * 46;
      cone.position.set(Math.cos(a) * r, 12, Math.sin(a) * r);
      group.add(cone);
      flames.push({ mesh: cone, phase: rand() * Math.PI * 2, base: cone.scale.x });
    }

    // One warm point light per fire, so the smoke and trees catch the glow.
    const light = new THREE.PointLight(0xff7a2a, 900, 320, 1.8);
    light.position.set(0, 26, 0);
    group.add(light);

    // Smoke: one pooled Points cloud per zone, recycled as it rises.
    const smokeGeo = new THREE.BufferGeometry();
    const smokePos = new Float32Array(SMOKE_PER_ZONE * 3);
    const smokeSeed = [];
    for (let i = 0; i < SMOKE_PER_ZONE; i += 1) {
      smokeSeed.push({
        a: rand() * Math.PI * 2,
        r: rand() * 40,
        h: rand() * 120,
        speed: 9 + rand() * 8,
      });
    }
    smokeGeo.setAttribute('position', new THREE.BufferAttribute(smokePos, 3));
    const smoke = new THREE.Points(smokeGeo, new THREE.PointsMaterial({
      color: 0x4a4440, size: 16, transparent: true, opacity: 0.55, depthWrite: false,
    }));
    smoke.frustumCulled = false;
    group.add(smoke);

    scene.add(group);
    return {
      ...def,
      index,
      group,
      ring,
      innerRing,
      flames,
      flameMat,
      light,
      smoke,
      smokePos,
      smokeSeed,
      groundY: 0, // set by the caller once the terrain exists
    };
  });

  let time = 0;
  return {
    zones,
    /** Set each zone's ground height (called once, after the terrain). */
    setGround(terrainHeight) {
      for (const zone of zones) {
        zone.groundY = terrainHeight(zone.x, zone.z);
        zone.group.position.y = zone.groundY;
      }
    },

    /** Slow regrowth while a fire is still burning above the floor. */
    update(dt, terrainHeight) {
      time += dt;
      for (const zone of zones) {
        if (zone.intensity > 0 && zone.intensity > FIRE.regrowFloor) {
          zone.intensity = Math.min(100, zone.intensity + FIRE.regrowRate * dt);
        }
        const burn = zone.intensity / 100;
        zone.flameMat.opacity = 0.25 + burn * 0.65;
        zone.light.intensity = burn * 900;
        zone.ring.material.opacity = 0.35 + 0.5 * burn + Math.sin(time * 2.4 + zone.index) * 0.12;
        zone.innerRing.material.opacity = 0.4 + 0.5 * burn;
        const visible = burn > 0.02;
        zone.group.visible = visible || zone.intensity > 0;
        for (const flame of zone.flames) {
          const flicker = 0.75 + Math.sin(time * 7 + flame.phase) * 0.25;
          flame.mesh.scale.set(flame.base * flicker * (0.4 + burn), (0.4 + burn) * flicker, flame.base * flicker);
          flame.mesh.visible = visible;
        }
        // Smoke rises and drifts; dead fires stop smoking.
        for (let i = 0; i < SMOKE_PER_ZONE; i += 1) {
          const s = zone.smokeSeed[i];
          s.h += s.speed * dt * (0.3 + burn);
          if (s.h > 150) {
            s.h = 0;
            s.a = Math.random() * Math.PI * 2;
            s.r = Math.random() * 40;
          }
          const spread = 1 + s.h * 0.02;
          zone.smokePos[i * 3] = Math.cos(s.a) * s.r * spread + s.h * 0.12;
          zone.smokePos[i * 3 + 1] = s.h + 8;
          zone.smokePos[i * 3 + 2] = Math.sin(s.a) * s.r * spread;
        }
        zone.smoke.geometry.attributes.position.needsUpdate = true;
        zone.smoke.visible = visible;
        zone.smoke.material.opacity = 0.15 + burn * 0.45;
      }
    },

    /**
     * A drop landed at (x, z) with `amount` percent of tank. Every zone in
     * range loses intensity, strongest at the centre. Returns the zones hit.
     */
    applyDrop(x, z, amount) {
      const hit = [];
      for (const zone of zones) {
        if (zone.intensity <= 0) continue;
        const d = Math.hypot(x - zone.x, z - zone.z);
        if (d > TANK.dropRadius) continue;
        const falloff = 1 - d / TANK.dropRadius;
        const removed = TANK.dropPower * (amount / 100) * (0.35 + 0.65 * falloff);
        const before = zone.intensity;
        zone.intensity = Math.max(0, zone.intensity - removed);
        hit.push({ zone, before, after: zone.intensity, removed });
      }
      return hit;
    },

    get remaining() {
      return zones.filter((z) => z.intensity > 0).length;
    },
    get allOut() {
      return zones.every((z) => z.intensity <= 0);
    },
  };
}
