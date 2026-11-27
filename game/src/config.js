// Ember Drop — world and flight constants. One place for every number the
// game balances on, so tuning never means hunting through the other files.
export const WORLD_SIZE = 4000; // metres, square terrain centred on (0, 0)
export const WATER_LEVEL = 2; // metres above datum; the lake surface
export const GRAVITY = 9.81;

// The lake basin, south-west quadrant. Scooping only works over this water.
export const LAKE = { x: -1400, z: 1150, radius: 520 };

// The airstrip, flat ground in the east, running north-south (heading 0/360).
export const RUNWAY = { x: 1400, z: 0, length: 620, width: 44 };

// Wildfire zones: position, starting intensity (0-100) and a short name.
export const FIRE_ZONES = [
  { x: 0, z: -1300, intensity: 100, name: 'North Ridge' },
  { x: -420, z: -320, intensity: 85, name: 'Miller Creek' },
  { x: -1250, z: 320, intensity: 90, name: 'West Pine' },
];

// Flight model (speeds in m/s; the HUD converts to knots).
export const FLIGHT = {
  maxSpeed: 92, // ~179 kt
  stallSpeed: 28, // ~54 kt
  minSpeed: 12, // rolling on the strip
  accel: 7, // m/s^2 at full throttle
  decel: 4.5,
  maxPitch: 0.38, // radians, about 22 degrees
  maxBank: 0.65, // radians, about 37 degrees
  pitchRate: 1.4, // rad/s the nose follows the stick
  bankRate: 1.8,
  sinkBelowStall: 0.9, // extra m/s of sink per m/s under stall
};

// Water tank and firefighting.
export const TANK = {
  capacity: 100,
  scoopRate: 25, // percent per second while skimming the lake
  scoopMinSpeed: 31, // ~60 kt, must be moving to scoop
  scoopMaxHeight: 6, // metres above the water surface
  dropRadius: 130, // metres of fire the plume covers on the ground
  dropPower: 45, // intensity removed by one full tank, at the centre
};

// Fuel: percent per second at full throttle, scaled by throttle.
export const FUEL_DRAIN = 0.32;
export const LOW_FUEL = 20;

// Fire behaviour.
export const FIRE = {
  regrowRate: 0.5, // intensity per second, only while intensity > 20
  regrowFloor: 20,
  extinguishScore: 500,
};

// Mission scoring.
export const SCORE = {
  extinguish: 500,
  timeBonusBase: 1200, // minus 2 points per elapsed second, floored at 0
  timeBonusRate: 2,
};

// Where the sortie starts: parked on the strip, nose north.
export const START = { x: 1400, y: 0, z: 260, heading: 0, speed: 0 };

// Late-afternoon palette, shared by the sky, fog, sun and terrain tints.
export const PALETTE = {
  skyTop: 0x6fa8d8,
  skyHorizon: 0xffd9a0,
  sun: 0xffb066,
  fog: 0xf0c48d,
  grass: 0x7d8f43,
  dryGrass: 0xb59a55,
  rock: 0x8a7f74,
  sand: 0xd9c08a,
  water: 0x3f7d9e,
  fire: 0xff6a1a,
  smoke: 0x55504a,
};
