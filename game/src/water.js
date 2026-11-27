// Ember Drop — water in motion: the scoop spray and the drop plume.
// Two pooled THREE.Points clouds, no allocation in the hot loop.

import * as THREE from 'three';
import { TANK } from './config.js';

const SPRAY_COUNT = 260;
const PLUME_COUNT = 420;

function makePoints(count, color, size, opacity) {
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) positions[i * 3 + 1] = -9999; // parked below the world
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color,
    size,
    transparent: true,
    opacity,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  return { points, positions };
}

export function createWaterEffects(scene) {
  const spray = makePoints(SPRAY_COUNT, 0xdff2f8, 2.2, 0.9);
  const plume = makePoints(PLUME_COUNT, 0x9fc8e0, 3.4, 0.85);
  scene.add(spray.points);
  scene.add(plume.points);

  const sprayVel = new Float32Array(SPRAY_COUNT * 3);
  const sprayLife = new Float32Array(SPRAY_COUNT);
  const plumeVel = new Float32Array(PLUME_COUNT * 3);
  const plumeLife = new Float32Array(PLUME_COUNT);
  let sprayCursor = 0;
  let plumeCursor = 0;

  // The falling drop, tracked so the fire knows where it lands.
  let activeDrop = null; // { x, z, amount, y }

  return {
    /** White spray kicked up behind the floats while scooping. */
    emitSpray(origin, forward, speed, dt) {
      const perFrame = Math.ceil(90 * dt);
      for (let n = 0; n < perFrame; n += 1) {
        const i = sprayCursor;
        sprayCursor = (sprayCursor + 1) % SPRAY_COUNT;
        spray.positions[i * 3] = origin.x + (Math.random() - 0.5) * 3;
        spray.positions[i * 3 + 1] = origin.y + Math.random() * 0.5;
        spray.positions[i * 3 + 2] = origin.z + (Math.random() - 0.5) * 3;
        sprayVel[i * 3] = -forward.x * speed * 0.4 + (Math.random() - 0.5) * 8;
        sprayVel[i * 3 + 1] = 4 + Math.random() * 7;
        sprayVel[i * 3 + 2] = -forward.z * speed * 0.4 + (Math.random() - 0.5) * 8;
        sprayLife[i] = 0.7 + Math.random() * 0.5;
      }
    },

    /** Open the belly doors: the tank falls as one wide plume, keeping the
        aircraft's forward speed so the water lands ahead of the bomber. */
    releaseDrop(origin, forward, amount, speed = 0) {
      for (let i = 0; i < PLUME_COUNT; i += 1) {
        plume.positions[i * 3] = origin.x + (Math.random() - 0.5) * 6;
        plume.positions[i * 3 + 1] = origin.y - Math.random() * 2;
        plume.positions[i * 3 + 2] = origin.z + (Math.random() - 0.5) * 6;
        plumeVel[i * 3] = forward.x * speed + (Math.random() - 0.5) * 6;
        plumeVel[i * 3 + 1] = -2 - Math.random() * 4;
        plumeVel[i * 3 + 2] = forward.z * speed + (Math.random() - 0.5) * 6;
        plumeLife[i] = 4;
      }
      activeDrop = { x: origin.x, z: origin.z, amount, y: origin.y, landed: false };
      return activeDrop;
    },

    /** Step both clouds. `groundAt(x, z)` lands the plume; on land, call back. */
    update(dt, groundAt, onPlumeLand) {
      for (let i = 0; i < SPRAY_COUNT; i += 1) {
        if (sprayLife[i] <= 0) {
          if (spray.positions[i * 3 + 1] > -9000) spray.positions[i * 3 + 1] = -9999;
          continue;
        }
        sprayLife[i] -= dt;
        sprayVel[i * 3 + 1] -= 14 * dt;
        spray.positions[i * 3] += sprayVel[i * 3] * dt;
        spray.positions[i * 3 + 1] += sprayVel[i * 3 + 1] * dt;
        spray.positions[i * 3 + 2] += sprayVel[i * 3 + 2] * dt;
      }
      spray.points.geometry.attributes.position.needsUpdate = true;

      if (activeDrop && !activeDrop.landed) {
        let lowest = Infinity;
        let cx = 0;
        let cz = 0;
        let alive = 0;
        for (let i = 0; i < PLUME_COUNT; i += 1) {
          if (plumeLife[i] <= 0) continue;
          alive += 1;
          plumeVel[i * 3 + 1] -= 22 * dt;
          plume.positions[i * 3] += plumeVel[i * 3] * dt;
          plume.positions[i * 3 + 1] += plumeVel[i * 3 + 1] * dt;
          plume.positions[i * 3 + 2] += plumeVel[i * 3 + 2] * dt;
          if (plume.positions[i * 3 + 1] < lowest) {
            lowest = plume.positions[i * 3 + 1];
            cx = plume.positions[i * 3];
            cz = plume.positions[i * 3 + 2];
          }
        }
        plume.points.geometry.attributes.position.needsUpdate = true;
        if (alive > 0 && lowest <= groundAt(cx, cz) + 2) {
          activeDrop.landed = true;
          activeDrop.x = cx;
          activeDrop.z = cz;
          onPlumeLand(activeDrop);
          for (let i = 0; i < PLUME_COUNT; i += 1) plumeLife[i] = Math.min(plumeLife[i], 0.8);
        }
      } else {
        for (let i = 0; i < PLUME_COUNT; i += 1) {
          if (plumeLife[i] <= 0) {
            if (plume.positions[i * 3 + 1] > -9000) plume.positions[i * 3 + 1] = -9999;
            continue;
          }
          plumeLife[i] -= dt;
        }
        plume.points.geometry.attributes.position.needsUpdate = true;
      }
    },

    /** How much water is still falling (for the HUD "dropping" state). */
    get dropping() {
      return activeDrop !== null && !activeDrop.landed;
    },
  };
}
