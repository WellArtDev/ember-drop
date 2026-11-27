// Ember Drop — the cameras. A smoothed chase camera that never fights the
// pilot (mouse drag only nudges it), and a cockpit camera fixed to the nose.

import * as THREE from 'three';

export function createCameras(camera) {
  const chasePos = new THREE.Vector3();
  const chaseLook = new THREE.Vector3();
  const desired = new THREE.Vector3();
  const lookTarget = new THREE.Vector3();
  let initialised = false;

  function forwardOf(heading, pitch) {
    return new THREE.Vector3(
      Math.sin(heading) * Math.cos(pitch),
      Math.sin(pitch),
      -Math.cos(heading) * Math.cos(pitch),
    );
  }

  return {
    /** Chase view: behind and above the tail, eased toward its slot. */
    chase(plane, planePos, dragX, dragY, dt) {
      const fwd = forwardOf(plane.heading, plane.pitch);
      const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
      const up = new THREE.Vector3(0, 1, 0);
      const orbit = new THREE.Vector3()
        .copy(right).multiplyScalar(Math.sin(dragX) * 14)
        .addScaledVector(up, dragY * 8);
      desired.copy(planePos).addScaledVector(fwd, -24).addScaledVector(up, 7.5).add(orbit);
      lookTarget.copy(planePos).addScaledVector(fwd, 26).addScaledVector(up, 1);
      if (!initialised) {
        chasePos.copy(desired);
        chaseLook.copy(lookTarget);
        initialised = true;
      }
      const k = 1 - Math.exp(-5.5 * dt);
      chasePos.lerp(desired, k);
      chaseLook.lerp(lookTarget, 1 - Math.exp(-8 * dt));
      camera.position.copy(chasePos);
      camera.lookAt(chaseLook);
      camera.fov = 62;
      camera.updateProjectionMatrix();
    },

    /** Cockpit view: at the pilot's eyes, looking down the nose. The eye
     *  sits just ahead of the canopy and above the nose, so the nose reads
     *  as a low hump at the bottom of the frame instead of a wall, and the
     *  engine nacelles stay behind the camera. */
    cockpit(plane, planePos) {
      const fwd = forwardOf(plane.heading, plane.pitch);
      const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
      const up = new THREE.Vector3().crossVectors(right, fwd).normalize();
      camera.position.copy(planePos).addScaledVector(fwd, 3.2).addScaledVector(up, 1.9);
      camera.lookAt(
        planePos.x + fwd.x * 60,
        planePos.y + fwd.y * 60,
        planePos.z + fwd.z * 60,
      );
      camera.fov = 74;
      camera.updateProjectionMatrix();
    },
  };
}
