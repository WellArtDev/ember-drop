// Ember Drop — bootstrap, game loop, state machine and mission logic.
// The sortie: take off from the airstrip, scoop water from the lake, drop
// it on three wildfires, and land back on the strip to complete the mission.
//
// The simulation runs on a fixed 60 Hz timestep fed by an accumulator, so
// the flight model advances in real time even when the renderer is slow
// (software rendering); rendering and the camera just follow the state.

import * as THREE from 'three';
import { FIRE, LOW_FUEL, SCORE, START } from './config.js';
import { createRandom } from './random.js';
import { createInput } from './input.js';
import { createFlightState, onRunway, resetFlight, stepFlight } from './flight.js';
import { createWorld } from './world.js';
import { createPlane } from './plane.js';
import { createWaterEffects } from './water.js';
import { createFires } from './fire.js';
import { createHud } from './hud.js';
import { createAudio } from './audio.js';
import { createCameras } from './camera.js';
import { applyShot } from './shots.js';

const MS_TO_KT = 1.94384;
const M_TO_FT = 3.28084;
const SIM_STEP = 1 / 60;
const MAX_SIM_PER_FRAME = 0.25; // seconds of simulation per rendered frame

const params = new URLSearchParams(window.location.search);
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);
const shotName = params.get('shot');
const lowQuality = params.get('quality') === 'low'; // test mode: no AA/shadows
const rand = createRandom(seed);

// --- renderer / scene ------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ antialias: !lowQuality });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(lowQuality ? 1 : Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = !lowQuality;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
document.getElementById('game').appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.5, 9000);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// --- world, plane, systems ---------------------------------------------------
const world = createWorld(scene, seed, { lowQuality });
const plane = createPlane();
scene.add(plane.group);
const fires = createFires(scene, seed);
fires.setGround(world.terrainHeight);
const waterFx = createWaterEffects(scene);
const hud = createHud();
const audio = createAudio();
const input = createInput(renderer.domElement);
const cameras = createCameras(camera);

const flight = createFlightState(START);
flight.y = world.terrainHeight(START.x, START.z) + 1.2;

let view = 'chase';
let phase = 'start'; // start | flying | paused | crashed | complete
let score = 0;
let missionTime = 0;
let missionStarted = false;
let refuelTimer = 0;
let frozen = false; // screenshot mode: stage, then hold the frame
let splashCooldown = 0;
let wasScooping = false;
let beepCooldown = 0;
let simAccumulator = 0;

function setView(next) {
  view = next;
  // The bomber stays visible in cockpit view on purpose: the camera sits
  // inside the front-face-culled hull, so the nose and the spinning props
  // read as the cockpit's own airframe instead of the aircraft vanishing.
}

function setScore(value) {
  score = value;
}
function setTime(value) {
  missionTime = value;
}

function formatClock(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

const shotCtx = {
  flight,
  fires,
  waterFx,
  terrainHeight: world.terrainHeight,
  hud,
  setView,
  setScore,
  setTime,
  setTimeOfDay: (opts) => world.setTimeOfDay(opts),
};

// --- mission events ----------------------------------------------------------
function onPlumeLand(drop) {
  const hits = fires.applyDrop(drop.x, drop.z, drop.amount);
  for (const hit of hits) {
    if (hit.after <= 0 && hit.before > 0) {
      score += FIRE.extinguishScore;
      audio.chime();
      hud.message(`${hit.zone.name} fire is out! +${FIRE.extinguishScore}`, 4);
    }
  }
  if (hits.length === 0) {
    hud.message('Drop missed — the water fell on cold ground', 3);
  }
  if (fires.allOut) {
    hud.message('All fires out! Land on the airstrip to complete the sortie', 6);
  }
}

function completeMission() {
  phase = 'complete';
  const bonus = Math.max(0, SCORE.timeBonusBase - Math.floor(missionTime) * SCORE.timeBonusRate);
  score += bonus;
  hud.showScreen('complete', {
    stats: `Fires out: 3 / 3 · Time: ${formatClock(missionTime)} · Time bonus: +${bonus} · Final score: ${score}`,
  });
  audio.chime();
}

function restart() {
  resetFlight(flight, START);
  flight.y = world.terrainHeight(START.x, START.z) + 1.2;
  for (const zone of fires.zones) {
    zone.intensity = { 0: 100, 1: 85, 2: 90 }[zone.index];
  }
  score = 0;
  missionTime = 0;
  missionStarted = false;
  refuelTimer = 0;
  simAccumulator = 0;
  phase = 'flying';
  hud.showScreen(null);
  hud.message('Take off, scoop from the lake, drop on the fires', 4);
}

// --- debug hook (used by the self-test; harmless in play) -------------------
window.__game = {
  version: 'ember-drop-1',
  get phase() {
    return phase;
  },
  get view() {
    return view;
  },
  flight,
  fires,
  get score() {
    return score;
  },
  get missionTime() {
    return missionTime;
  },
  start() {
    if (phase === 'start') {
      phase = 'flying';
      hud.showScreen(null);
    }
  },
  teleport(x, y, z, heading, speed) {
    flight.x = x;
    flight.y = y;
    flight.z = z;
    flight.heading = heading;
    flight.speed = speed;
    flight.onGround = false;
    flight.crashed = false;
    flight.pitch = 0;
    flight.pitchTarget = 0;
    flight.bank = 0;
  },
  setTank(value) {
    flight.tank = value;
  },
  setFuel(value) {
    flight.fuel = value;
  },
  setFire(index, value) {
    fires.zones[index].intensity = value;
  },
  drop() {
    if (flight.tank > 0) {
      const amount = flight.tank;
      flight.tank = 0;
      waterFx.releaseDrop(
        { x: flight.x, y: flight.y - 2, z: flight.z },
        { x: Math.sin(flight.heading), z: -Math.cos(flight.heading) },
        amount,
        flight.speed,
      );
      audio.whoosh();
    }
  },
};

// --- one fixed simulation step ----------------------------------------------
function stepSim(dt) {
  const inp = input.state;
  missionTime += missionStarted ? dt : 0;

  const event = stepFlight(flight, inp, world.terrainHeight, dt);
  if (event === 'takeoff' && !missionStarted) {
    missionStarted = true;
    hud.message('Airborne — head for the lake, south-west', 4);
  }
  if (event === 'land') {
    if (fires.allOut) {
      completeMission();
    } else if (refuelTimer <= 0) {
      hud.message('On the strip — refuelling...', 2);
    }
  }
  if (event === 'crash') {
    phase = 'crashed';
    audio.crash();
    hud.showScreen('crash', { reason: flight.crashReason });
  }
  if (event === 'ditch') {
    audio.crash();
    hud.message('Ditched in the lake — back to the airstrip', 4);
    resetFlight(flight, START);
    flight.y = world.terrainHeight(START.x, START.z) + 1.2;
    missionStarted = false;
  }

  // Refuel while parked on the strip.
  if (flight.landed && onRunway(flight.x, flight.z) && flight.fuel < 100) {
    refuelTimer += dt;
    flight.fuel = Math.min(100, flight.fuel + 50 * dt);
    if (flight.fuel >= 100 && refuelTimer > 0.2) {
      hud.message('Refuelled — full tank of fuel', 3);
      refuelTimer = 0;
    }
  } else {
    refuelTimer = 0;
  }

  // Scooping: spray, splash sound, HUD note.
  if (flight.scooping) {
    splashCooldown -= dt;
    if (splashCooldown <= 0) {
      audio.splash();
      splashCooldown = 1.4;
    }
    waterFx.emitSpray(
      { x: flight.x, y: flight.y, z: flight.z },
      { x: Math.sin(flight.heading), z: -Math.cos(flight.heading) },
      flight.speed,
      dt,
    );
    if (!wasScooping) hud.message('Scooping...', 2);
  }
  wasScooping = flight.scooping;

  // Drop the tank.
  if (inp.drop && flight.tank > 0 && !flight.onGround) {
    const amount = flight.tank;
    flight.tank = 0;
    waterFx.releaseDrop(
      { x: flight.x, y: flight.y - 2, z: flight.z },
      { x: Math.sin(flight.heading), z: -Math.cos(flight.heading) },
      amount,
      flight.speed,
    );
    audio.whoosh();
    hud.message('Water away!', 2);
  }

  // Warnings.
  let warning = '';
  if (flight.stalled) warning = 'STALL';
  else if (flight.fuel < LOW_FUEL && flight.fuel > 0) warning = 'LOW FUEL';
  else if (flight.fuel <= 0) warning = 'ENGINE OUT — GLIDE';
  else {
    const clearance = flight.y - world.terrainHeight(flight.x, flight.z);
    if (!flight.onGround && clearance < 45 && flight.verticalSpeed < -4) warning = 'PULL UP';
  }
  if (warning === 'STALL' || warning === 'LOW FUEL') {
    beepCooldown -= dt;
    if (beepCooldown <= 0) {
      audio.beep();
      beepCooldown = 1.0;
    }
  }
  stepSim.warning = warning;

  // Audio layers follow the aircraft and the nearest fire.
  let nearestFire = null;
  let nearestDist = Infinity;
  for (const zone of fires.zones) {
    if (zone.intensity <= 0) continue;
    const d = Math.hypot(flight.x - zone.x, flight.z - zone.z);
    if (d < nearestDist) {
      nearestDist = d;
      nearestFire = zone;
    }
  }
  audio.update({
    throttle: flight.throttle,
    speed: flight.speed,
    onGround: flight.onGround,
    nearestFireDistance: nearestDist,
    nearestFireIntensity: nearestFire ? nearestFire.intensity : 0,
  });

  waterFx.update(dt, world.terrainHeight, onPlumeLand);
  fires.update(dt, world.terrainHeight);
}

/** One HUD frame from the current flight state. */
function updateHud(warning = '') {
  const headingDeg = (((flight.heading * 180) / Math.PI) % 360 + 360) % 360;
  hud.update({
    speedKt: flight.speed * MS_TO_KT,
    altFt: Math.max(0, (flight.y - world.terrainHeight(flight.x, flight.z)) * M_TO_FT),
    headingDeg,
    score,
    firesLeft: fires.remaining,
    time: missionTime,
    fuel: flight.fuel,
    tank: flight.tank,
    warning,
  });
}

// --- screenshot mode ---------------------------------------------------------
if (shotName) {
  const staged = applyShot(shotCtx, shotName);
  if (staged) {
    phase = 'flying';
    frozen = true;
    hud.showScreen(null);
    updateHud('');
    renderer.render(scene, camera);
    requestAnimationFrame(() => {
      window.__shotReady = true;
    });
  }
} else {
  hud.showScreen('start');
}

// --- main loop ---------------------------------------------------------------
const clock = new THREE.Clock();

function frame() {
  requestAnimationFrame(frame);
  const frameDt = Math.min(clock.getDelta(), MAX_SIM_PER_FRAME);
  const inp = input.state;

  if (inp.anyGesture) audio.ensure();

  // One-frame edges, whatever the phase.
  if (inp.mute) audio.toggleMute();
  if (inp.camera) {
    setView(view === 'chase' ? 'cockpit' : 'chase');
    audio.click();
  }
  if (inp.restart && phase !== 'start') restart();
  if (inp.pause && (phase === 'flying' || phase === 'paused')) {
    phase = phase === 'flying' ? 'paused' : 'flying';
    hud.showScreen(phase === 'paused' ? 'pause' : null);
  }

  if (phase === 'flying' && !frozen) {
    simAccumulator += frameDt;
    let steps = 0;
    while (simAccumulator >= SIM_STEP && steps < 15) {
      stepSim(SIM_STEP);
      simAccumulator -= SIM_STEP;
      steps += 1;
      if (phase !== 'flying') break; // crashed or completed mid-step
    }
    if (steps >= 15) simAccumulator = 0; // drop the backlog, never spiral
    updateHud(stepSim.warning ?? '');
  }

  // Start screen: slow orbit around the parked bomber.
  if (phase === 'start') {
    const t = performance.now() * 0.00008;
    const cx = START.x + Math.sin(t) * 26;
    const cz = START.z + 230 + Math.cos(t) * 26;
    camera.position.set(cx, world.terrainHeight(START.x, START.z) + 12, cz);
    camera.lookAt(START.x, world.terrainHeight(START.x, START.z) + 3, START.z);
    world.update(frameDt, { x: START.x, y: 0, z: START.z });
    fires.update(frameDt, world.terrainHeight);
  } else {
    world.update(frameDt, { x: flight.x, y: flight.y, z: flight.z });
  }

  // Aircraft mesh follows the flight state; props spin with throttle.
  // Euler order YXZ is yaw, then pitch, then roll — the aircraft convention.
  // Note the signs: the mesh faces -Z, so heading rotates it by -heading
  // and a positive pitch (nose up) is a positive rotation about X.
  plane.group.position.set(flight.x, flight.y, flight.z);
  plane.group.rotation.set(0, 0, 0);
  plane.group.rotation.order = 'YXZ';
  plane.group.rotation.y = -flight.heading;
  plane.group.rotation.x = flight.pitch;
  plane.group.rotation.z = flight.bank;
  plane.update(frameDt, flight.throttle, flight.tank, flight.speed);

  if (phase !== 'start') {
    if (view === 'chase') {
      cameras.chase(flight, { x: flight.x, y: flight.y, z: flight.z }, input.state.dragX, input.state.dragY, frameDt);
    } else {
      cameras.cockpit(flight, { x: flight.x, y: flight.y, z: flight.z });
    }
  }

  renderer.render(scene, camera);
  input.consumeEdges();
}

// Clicking the start overlay (or pressing any key) begins the sortie.
document.getElementById('screen-start').addEventListener('click', () => {
  audio.ensure();
  if (phase === 'start') {
    phase = 'flying';
    hud.showScreen(null);
    hud.message('Take off, scoop from the lake, drop on the fires', 4);
  }
});
window.addEventListener('keydown', () => {
  if (phase === 'start') {
    phase = 'flying';
    hud.showScreen(null);
  }
});

frame();
