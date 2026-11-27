// Ember Drop — the water bomber. Built from Three.js primitives only:
// a fat-bellied hull, high wings, twin props, floats and an amber-red
// livery with a "01" on the tail, so the aircraft reads as built, not drawn.

import * as THREE from 'three';

export function createPlane() {
  const group = new THREE.Group();

  const amber = new THREE.MeshStandardMaterial({ color: 0xd8542e, roughness: 0.5, metalness: 0.25 });
  const cream = new THREE.MeshStandardMaterial({ color: 0xf3e6c8, roughness: 0.55, metalness: 0.15 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2c2c30, roughness: 0.6, metalness: 0.3 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x1a2e3d, roughness: 0.15, metalness: 0.7 });
  const yellow = new THREE.MeshStandardMaterial({ color: 0xf2b705, roughness: 0.5, metalness: 0.2 });

  // Fuselage: a rounded hull, belly-heavy for the water tank.
  const hull = new THREE.Mesh(new THREE.CapsuleGeometry(1.5, 6.5, 6, 12), amber);
  hull.rotation.x = Math.PI / 2;
  hull.castShadow = true;
  group.add(hull);

  // Nose cone and cockpit glass.
  const nose = new THREE.Mesh(new THREE.SphereGeometry(1.5, 12, 10), cream);
  nose.scale.set(1, 1, 1.4);
  nose.position.set(0, 0.15, -4.4);
  nose.castShadow = true;
  group.add(nose);
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(1.15, 12, 10), glass);
  canopy.scale.set(0.95, 0.75, 1.5);
  canopy.position.set(0, 1.05, -2.6);
  group.add(canopy);

  // High wing with cream tips.
  const wing = new THREE.Mesh(new THREE.BoxGeometry(15, 0.28, 2.6), amber);
  wing.position.set(0, 1.15, -0.4);
  wing.castShadow = true;
  group.add(wing);
  for (const side of [-1, 1]) {
    const tip = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.3, 2.6), cream);
    tip.position.set(side * 7.1, 1.15, -0.4);
    group.add(tip);
  }

  // Tail: horizontal stabiliser, vertical fin, and the "01" marker.
  const tailplane = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.22, 1.5), cream);
  tailplane.position.set(0, 0.55, 4.3);
  group.add(tailplane);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.6, 2.2), amber);
  fin.position.set(0, 1.5, 4.4);
  fin.castShadow = true;
  group.add(fin);
  const marker = makeNumberTexture('01');
  const markerMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 1.5),
    new THREE.MeshBasicMaterial({ map: marker, transparent: true }),
  );
  markerMesh.position.set(0.14, 1.55, 4.4);
  markerMesh.rotation.y = Math.PI / 2;
  group.add(markerMesh);
  const markerMeshLeft = markerMesh.clone();
  markerMeshLeft.position.x = -0.14;
  markerMeshLeft.rotation.y = -Math.PI / 2;
  group.add(markerMeshLeft);

  // Twin engines with spinning props, mounted on the wing.
  const props = [];
  for (const side of [-1, 1]) {
    const nacelle = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.7, 2.4, 10), dark);
    nacelle.rotation.x = Math.PI / 2;
    nacelle.position.set(side * 3.1, 0.75, -1.2);
    nacelle.castShadow = true;
    group.add(nacelle);
    const prop = new THREE.Group();
    const bladeGeo = new THREE.BoxGeometry(0.28, 4.6, 0.12);
    const bladeMat = new THREE.MeshStandardMaterial({ color: 0x222226, roughness: 0.5 });
    for (let i = 0; i < 3; i += 1) {
      const blade = new THREE.Mesh(bladeGeo, bladeMat);
      blade.rotation.z = (i * Math.PI * 2) / 3;
      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.7, 0.14), yellow);
      tip.position.y = 2.05;
      blade.add(tip);
      prop.add(blade);
    }
    const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.1, 10), cream);
    spinner.rotation.x = -Math.PI / 2;
    prop.add(spinner);
    prop.position.set(side * 3.1, 0.75, -2.6);
    group.add(prop);
    props.push(prop);
  }

  // Belly floats, so the skimming run over the lake reads as a seaplane.
  for (const side of [-1, 1]) {
    const float = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 3.4, 4, 8), cream);
    float.rotation.x = Math.PI / 2;
    float.position.set(side * 2.1, -1.35, -0.6);
    float.castShadow = true;
    group.add(float);
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.1, 0.5), dark);
    strut.position.set(side * 2.1, -0.75, -0.6);
    group.add(strut);
  }

  // Tank hatch on the belly, glowing faintly when full.
  const hatchMat = new THREE.MeshStandardMaterial({
    color: 0x3f7d9e, roughness: 0.4, metalness: 0.4, emissive: 0x0a2a3a, emissiveIntensity: 0.6,
  });
  const hatch = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.3, 2.6), hatchMat);
  hatch.position.set(0, -1.35, 0.6);
  group.add(hatch);

  return {
    group,
    /** Spin the props with throttle, and glow the tank hatch with the load. */
    update(dt, throttle, tank, speed) {
      const spin = 4 + throttle * 38 + speed * 0.15;
      for (const prop of props) prop.rotation.z += spin * dt;
      hatchMat.emissiveIntensity = 0.3 + (tank / 100) * 1.4;
    },
  };
}

/** A small canvas texture with a number, for the tail marker. */
function makeNumberTexture(text) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 128, 128);
  ctx.fillStyle = '#f3e6c8';
  ctx.font = 'bold 84px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 64, 68);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
