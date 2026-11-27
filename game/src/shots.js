// Ember Drop — scripted screenshot scenes. Each one stages the real game
// (real flight state, real fires, real particles) at a chosen moment, steps
// it forward a fixed number of ticks, then freezes it — so the frame the
// screenshot takes is a frame the game itself really reached.

import { FIRE_ZONES } from './config.js';
import { stepFlight } from './flight.js';

const STEP = 1 / 60;

function headingTo(x1, z1, x2, z2) {
  return Math.atan2(x2 - x1, -(z2 - z1));
}

function fakeInput(overrides = {}) {
  return {
    pitch: 0,
    roll: 0,
    throttleUp: false,
    throttleDown: false,
    wheel: 0,
    drop: false,
    ...overrides,
  };
}

function runSteps(ctx, count, input) {
  for (let i = 0; i < count; i += 1) {
    stepFlight(ctx.flight, input, ctx.terrainHeight, STEP);
    if (ctx.flight.scooping) {
      ctx.waterFx.emitSpray(
        { x: ctx.flight.x, y: ctx.flight.y, z: ctx.flight.z },
        { x: Math.sin(ctx.flight.heading), z: -Math.cos(ctx.flight.heading) },
        ctx.flight.speed,
        STEP,
      );
    }
    ctx.waterFx.update(STEP, ctx.terrainHeight, () => {});
    ctx.fires.update(STEP, ctx.terrainHeight);
  }
}

function placePlane(ctx, { x, y, z, heading, speed, throttle, tank, fuel }) {
  const f = ctx.flight;
  f.x = x;
  f.y = y;
  f.z = z;
  f.heading = heading;
  f.pitch = 0;
  f.pitchTarget = 0;
  f.bank = 0;
  f.speed = speed;
  f.throttle = throttle;
  f.tank = tank;
  f.fuel = fuel;
  f.onGround = false;
  f.crashed = false;
  f.landed = false;
  f.scooping = false;
}

/** Stage one named scene. Returns the message to show on the HUD. */
export function applyShot(ctx, name) {
  const { flight, fires, waterFx, terrainHeight } = ctx;
  ctx.setScore(0);
  ctx.setTime(0);

  if (name === 'drop') {
    // Water away over Miller Creek: the plume is mid-fall, the ring ahead.
    const zone = FIRE_ZONES[1];
    ctx.setTime(154);
    placePlane(ctx, {
      x: -180,
      y: terrainHeight(-180, -750) + 165,
      z: -750,
      heading: headingTo(-180, -750, zone.x, zone.z),
      speed: 55,
      throttle: 0.7,
      tank: 100,
      fuel: 78,
    });
    ctx.setView('chase');
    ctx.hud.message('Water away!', 6);
    const drop = waterFx.releaseDrop(
      { x: flight.x, y: flight.y - 2, z: flight.z },
      { x: Math.sin(flight.heading), z: -Math.cos(flight.heading) },
      100,
      flight.speed,
    );
    flight.tank = 0;
    runSteps(ctx, 42, fakeInput({ throttleUp: true }));
    void drop;
    return 'drop';
  }

  if (name === 'scoop') {
    // Skimming the lake south-west, spray flying, West Pine's ring ahead.
    const zone = FIRE_ZONES[2];
    ctx.setTime(96);
    placePlane(ctx, {
      x: -1420,
      y: 3.2,
      z: 1420,
      heading: headingTo(-1420, 1420, zone.x, zone.z),
      speed: 42,
      throttle: 0.8,
      tank: 25,
      fuel: 64,
    });
    ctx.setView('chase');
    ctx.hud.message('Scooping...', 6);
    runSteps(ctx, 45, fakeInput({ throttleUp: true }));
    return 'scoop';
  }

  if (name === 'cockpit-dusk') {
    // Dusk in the cockpit, North Ridge glowing ahead, gauges lit.
    const zone = FIRE_ZONES[0];
    ctx.setTime(187);
    ctx.setTimeOfDay({
      elevation: 0.1,
      azimuth: -2.5,
      skyTop: 0x35456e,
      skyHorizon: 0xff9a5c,
      fog: 0xdd8855,
      sunColor: 0xff7a3c,
      sunIntensity: 1.7,
    });
    placePlane(ctx, {
      x: 620,
      y: terrainHeight(620, -520) + 235,
      z: -520,
      heading: headingTo(620, -520, zone.x, zone.z),
      speed: 50,
      throttle: 0.6,
      tank: 60,
      fuel: 72,
    });
    ctx.setView('cockpit');
    ctx.hud.message('North Ridge ahead — drop ready', 6);
    runSteps(ctx, 30, fakeInput());
    return 'cockpit-dusk';
  }

  if (name === 'approach') {
    // Final approach to runway 01 after all three fires are out.
    for (const zone of fires.zones) zone.intensity = 0;
    ctx.setScore(1500);
    ctx.setTime(245);
    placePlane(ctx, {
      x: 1400,
      y: terrainHeight(1400, 950) + 105,
      z: 950,
      heading: 0,
      speed: 46,
      throttle: 0.35,
      tank: 0,
      fuel: 38,
    });
    ctx.setView('chase');
    ctx.hud.message('All fires out! Land on the airstrip to complete the sortie', 8);
    runSteps(ctx, 36, fakeInput({ pitch: -0.15 }));
    return 'approach';
  }

  return null;
}
