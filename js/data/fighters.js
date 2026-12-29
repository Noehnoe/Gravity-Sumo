// Fighter tuning table. All gameplay numbers for characters live here.
// Every fighter shares the same base stats: what sets them apart is their signature ABILITY.
export const BASE = {
  radius: 0.9,          // collision radius (world units)
  mass: 1.0,
  accel: 30,            // control acceleration
  maxSpeed: 7.2,        // control-limited top speed
  pushRadius: 3.1,      // tap pulse reach (from body surface)
  pushForce: 12.5,      // delta-v applied to a mass-1 target at point blank
  chargeBonus: 1.1,     // extra force multiplier at full charge
  pullRadius: 5.6,
  pullForce: 13,        // pull acceleration while charging
  chargeTime: 1.0,      // seconds to full charge
  pulseCooldown: 1.4,
  dashSpeed: 15.5,
  dashCooldown: 1.6,
  dashTime: 0.2,
  bump: 1.0,            // ram strength multiplier
};

export const FIGHTERS = [
  {
    id: 'bulwark', name: 'BULWARK',
    abilityCd: 8,
    color: 0xff6a1f, color2: 0x3a1f17, glow: 0xff9a3c,
    mod: {},
    stats: { weight: 3, speed: 3, power: 3, reach: 3, control: 3 },
  },
  {
    id: 'zip', name: 'ZIP',
    abilityCd: 6,
    color: 0x2ef2ff, color2: 0x0b3a66, glow: 0x7ffbff,
    mod: {},
    stats: { weight: 3, speed: 3, power: 3, reach: 3, control: 3 },
  },
  {
    id: 'nova', name: 'NOVA',
    abilityCd: 7,
    color: 0xffd23f, color2: 0xff7a1a, glow: 0xfff1a8,
    mod: {},
    stats: { weight: 3, speed: 3, power: 3, reach: 3, control: 3 },
  },
  {
    id: 'vortex', name: 'VORTEX',
    abilityCd: 9,
    color: 0xa64dff, color2: 0x12002a, glow: 0xd59bff,
    mod: {},
    stats: { weight: 3, speed: 3, power: 3, reach: 3, control: 3 },
  },
  {
    id: 'orbit', name: 'ORBIT',
    abilityCd: 15,
    color: 0x3dff9a, color2: 0xdfe8f0, glow: 0x9dffcc,
    mod: {},
    stats: { weight: 3, speed: 3, power: 3, reach: 3, control: 3 },
  },
  {
    id: 'flare', name: 'FLARE',
    abilityCd: 11,
    color: 0xff3fa4, color2: 0x5a0b46, glow: 0xff9bd6,
    mod: {},
    stats: { weight: 3, speed: 3, power: 3, reach: 3, control: 3 },
  },
  {
    id: 'frostbite', name: 'FROSTBITE',
    abilityCd: 9,
    color: 0x7fd4ff, color2: 0x1b4a7a, glow: 0xc8f0ff,
    mod: {},
    stats: { weight: 3, speed: 3, power: 3, reach: 3, control: 3 },
  },
  {
    id: 'magnus', name: 'MAGNUS',
    abilityCd: 8,
    color: 0xff3b4e, color2: 0x3a3f4a, glow: 0xff8a95,
    mod: {},
    stats: { weight: 3, speed: 3, power: 3, reach: 3, control: 3 },
  },
  {
    id: 'wisp', name: 'WISP',
    abilityCd: 10,
    color: 0xb8a6ff, color2: 0x2a2060, glow: 0xe4dcff,
    mod: {},
    stats: { weight: 3, speed: 3, power: 3, reach: 3, control: 3 },
  },
  {
    id: 'starfall', name: 'STARFALL',
    abilityCd: 9,
    color: 0x4d6bff, color2: 0x1a1d3a, glow: 0x9db0ff,
    mod: {},
    stats: { weight: 3, speed: 3, power: 3, reach: 3, control: 3 },
  },
  {
    id: 'mossy', name: 'MOSSY',
    abilityCd: 9,
    color: 0x9be22e, color2: 0x2a4a12, glow: 0xd4ff8a,
    mod: {},
    stats: { weight: 3, speed: 3, power: 3, reach: 3, control: 3 },
  },
  {
    id: 'ringo', name: 'RINGO',
    abilityCd: 7,
    color: 0xffb347, color2: 0x7a3d12, glow: 0xffe0a8,
    mod: {},
    stats: { weight: 3, speed: 3, power: 3, reach: 3, control: 3 },
  },
];

export const FIGHTER_INDEX = Object.fromEntries(FIGHTERS.map((f, i) => [f.id, i]));

export function fighterStats(id) {
  const f = FIGHTERS[FIGHTER_INDEX[id] ?? 0];
  const s = { ...BASE };
  for (const k in f.mod) s[k] = BASE[k] * f.mod[k];
  return s;
}

// Slot colours used for name tags / UI ring so 2 players on the same fighter stay distinct.
export const SLOT_COLORS = [0xff3fa4, 0x2ef2ff, 0xffd23f, 0x3dff9a];

export const ABILITY_CD = Object.fromEntries(FIGHTERS.map((f) => [f.id, f.abilityCd]));
