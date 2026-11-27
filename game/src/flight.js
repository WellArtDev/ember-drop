// Ember Drop — the flight model. Arcade and forgiving, but with real stakes:
// throttle and turns cost speed, slow flight stalls, and the ground is hard.
// All speeds in m/s, angles in radians, heading 0 = north (-Z), clockwise.

import { FLIGHT, FUEL_DRAIN, GRAVITY, LAKE, RUNWAY, TANK, WATER_LEVEL } from './config.js';

export function createFlightState(start) {
  return {
    x: start.x,
    y: start.y,
    z: start.z,
    heading: start.heading,
    pitch: 0,
    pitchTarget: 0, // elevator trim: ArrowUp/Down move it, it stays put
    bank: 0,
    speed: start.speed,
    throttle: 0,
    fuel: 100,
    tank: 0,
    onGround: true,
    crashed: false,
    crashReason: '',
    ditched: false,
    landed: false, // wheels on the strip, refuelling
    scooping: false,
    stalled: false,
    verticalSpeed: 0,
  };
}

/** Is (x, z) inside the runway strip (with a small margin)? */
export function onRunway(x, z) {
  return (
    Math.abs(x - RUNWAY.x) <= RUNWAY.width / 2 + 6 &&
    Math.abs(z - RUNWAY.z) <= RUNWAY.length / 2 + 6
  );
}

/** Is (x, z) over open lake water (terrain below the water level)? */
export function overLake(x, z, terrainHeight) {
  const dx = x - LAKE.x;
  const dz = z - LAKE.z;
  if (dx * dx + dz * dz > LAKE.radius * LAKE.radius) return false;
  return terrainHeight(x, z) < WATER_LEVEL - 0.5;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function approach(value, target, rate, dt) {
  if (value < target) return Math.min(target, value + rate * dt);
  return Math.max(target, value - rate * dt);
}

/**
 * Advance the aircraft one step. `input` is the shared input state,
 * `terrainHeight(x, z)` the world height function, `dt` seconds.
 * Returns an event string ('crash' | 'ditch' | 'land' | 'takeoff' | '').
 */
export function stepFlight(state, input, terrainHeight, dt) {
  if (state.crashed) return '';

  // --- throttle -----------------------------------------------------------
  if (input.throttleUp) state.throttle = clamp(state.throttle + 0.55 * dt, 0, 1);
  if (input.throttleDown) state.throttle = clamp(state.throttle - 0.55 * dt, 0, 1);
  if (input.wheel !== 0) {
    state.throttle = clamp(state.throttle - input.wheel * 0.0006, 0, 1);
  }
  if (state.fuel <= 0) state.throttle = 0; // engine out: glide only

  // --- fuel ---------------------------------------------------------------
  if (state.throttle > 0 && state.fuel > 0) {
    state.fuel = Math.max(0, state.fuel - state.throttle * FUEL_DRAIN * dt);
  }

  // --- speed --------------------------------------------------------------
  const targetSpeed = FLIGHT.minSpeed + state.throttle * (FLIGHT.maxSpeed - FLIGHT.minSpeed);
  const rate = state.speed < targetSpeed ? FLIGHT.accel : FLIGHT.decel;
  state.speed = approach(state.speed, targetSpeed, rate, dt);

  // --- attitude -----------------------------------------------------------
  // Pitch is a trim: tapping Up/Down moves the target a little and it stays,
  // so a keyboard pilot can hold a shallow climb or descent. Bank is direct
  // and returns to level when the key is released.
  state.pitchTarget = clamp(
    state.pitchTarget + input.pitch * 0.4 * dt,
    -FLIGHT.maxPitch,
    FLIGHT.maxPitch,
  );
  const bankTarget = input.roll * FLIGHT.maxBank;
  state.pitch = approach(state.pitch, state.pitchTarget, FLIGHT.pitchRate, dt);
  state.bank = approach(state.bank, bankTarget, FLIGHT.bankRate, dt);

  // Coordinated turn: bank rolls the nose around the heading.
  const turnRate = (GRAVITY * Math.tan(state.bank)) / Math.max(state.speed, 20);
  state.heading -= turnRate * dt;

  // --- stall --------------------------------------------------------------
  state.stalled = state.speed < FLIGHT.stallSpeed && !state.onGround;
  if (state.stalled) {
    // The nose drops on its own when the wing stops flying.
    state.pitchTarget = approach(state.pitchTarget, -0.18, 0.9 * dt, dt);
  }

  // --- motion -------------------------------------------------------------
  const cosPitch = Math.cos(state.pitch);
  const forward = {
    x: Math.sin(state.heading) * cosPitch,
    y: Math.sin(state.pitch),
    z: -Math.cos(state.heading) * cosPitch,
  };
  let vy = forward.y * state.speed;
  if (state.stalled) vy -= (FLIGHT.stallSpeed - state.speed) * FLIGHT.sinkBelowStall;
  state.verticalSpeed = vy;

  state.x += forward.x * state.speed * dt;
  state.y += vy * dt;
  state.z += forward.z * state.speed * dt;

  // --- world bounds: the valley rim turns the plane back gently -----------
  const half = 1950;
  if (Math.abs(state.x) > half || Math.abs(state.z) > half) {
    state.heading += Math.PI * dt * 0.5; // slow U-turn at the rim
    state.x = clamp(state.x, -half, half);
    state.z = clamp(state.z, -half, half);
  }

  // --- lake skimming (scoop) ----------------------------------------------
  // Checked on its own, not only at contact: a bomber skimming at 2-6 m
  // above the water is scooping, even though it never touches down.
  const ground = terrainHeight(state.x, state.z);
  const lakeHere = overLake(state.x, state.z, terrainHeight);
  const surface = lakeHere ? WATER_LEVEL : ground;
  const clearance = state.y - surface;

  state.scooping = false;
  if (
    !state.onGround &&
    lakeHere &&
    clearance <= TANK.scoopMaxHeight &&
    state.speed > TANK.scoopMinSpeed
  ) {
    state.scooping = true;
    state.y = WATER_LEVEL + 0.8;
    state.tank = clamp(state.tank + TANK.scoopRate * dt, 0, 100);
  }

  // --- ground / water contact ---------------------------------------------
  if (clearance <= 1.2) {
    if (lakeHere) {
      if (state.scooping) {
        // Still skimming: the scoop block above already handled it.
      } else if (state.speed > 14 || state.verticalSpeed < -4) {
        state.crashed = true;
        state.crashReason = 'Hit the lake too hard';
        return 'crash';
      } else {
        state.ditched = true;
        return 'ditch';
      }
    } else if (state.onGround) {
      state.y = ground + 1.2;
    } else {
      // Touchdown: hard or sideways means a crash; gentle means wheels down.
      const aligned = onRunway(state.x, state.z)
        ? Math.abs(Math.sin(state.heading)) < 0.45
        : true;
      if (state.verticalSpeed < -7 || state.speed > 55 || !aligned) {
        state.crashed = true;
        state.crashReason = state.verticalSpeed < -7
          ? 'Came down too hard'
          : !aligned
            ? 'Landed across the runway'
            : 'Hit the ground too fast';
        return 'crash';
      }
      state.onGround = true;
      state.y = ground + 1.2;
      state.pitch = 0;
      state.pitchTarget = 0;
      state.bank = 0;
      if (onRunway(state.x, state.z)) {
        state.landed = true;
        return 'land';
      }
      return '';
    }
  }

  // --- takeoff ------------------------------------------------------------
  if (state.onGround) {
    if (state.speed > FLIGHT.stallSpeed + 4 && state.pitch > 0.06) {
      state.onGround = false;
      state.landed = false;
      return 'takeoff';
    }
    // Rolling: keep the nose level and bleed speed slowly off-throttle.
    state.pitch = approach(state.pitch, 0, 2 * dt, dt);
    state.bank = approach(state.bank, 0, 2 * dt, dt);
    if (state.throttle < 0.05) state.speed = approach(state.speed, 0, 6 * dt, dt);
    state.y = ground + 1.2;
  } else {
    state.landed = false;
  }

  return '';
}

/** Put the aircraft back on the strip after a ditch or a restart. */
export function resetFlight(state, start) {
  state.x = start.x;
  state.y = start.y;
  state.z = start.z;
  state.heading = start.heading;
  state.pitch = 0;
  state.pitchTarget = 0;
  state.bank = 0;
  state.speed = 0;
  state.throttle = 0;
  state.fuel = 100;
  state.tank = 0;
  state.onGround = true;
  state.crashed = false;
  state.crashReason = '';
  state.ditched = false;
  state.landed = false;
  state.scooping = false;
  state.stalled = false;
  state.verticalSpeed = 0;
}
