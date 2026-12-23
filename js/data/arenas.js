// Arena definitions: gameplay shape + visual theme.
export const ARENAS = [
  {
    id: 'moon', name: 'MOON CLASSIC', desc: 'A cratered moon. Pure sumo.',
    shape: 'disc', radius: 11, minRadius: 0.62, sdRadius: 0.38,
    friction: 3.2, accelMul: 1, rotation: 0,
    theme: {
      rock: 0x2a2440, rock2: 0x4b4170, grid: 0x7b5cff, edge: 0x33f0ff,
      nebulaA: 0x2b0a5e, nebulaB: 0xff2f8f, nebulaC: 0x0a1a5a, planet: 'ringed', planetColor: 0xff7ab8, planetColor2: 0x4a2b9a,
      key: 0xfff0e0, rim: 0x6a4dff, fill: 0xff3fa4, fog: 0x07021a,
    },
  },
  {
    id: 'ice', name: 'ICE COMET', desc: 'Frictionless frost. Momentum is everything.',
    shape: 'disc', radius: 11.5, minRadius: 0.6, sdRadius: 0.38,
    friction: 0.75, accelMul: 0.55, rotation: 0,
    theme: {
      rock: 0x123a66, rock2: 0x3f8cc4, grid: 0x5fe8ff, edge: 0x9ffcff, ice: true,
      nebulaA: 0x03224a, nebulaB: 0x1fe0ff, nebulaC: 0x251a6a, planet: 'ice', planetColor: 0x8fe8ff, planetColor2: 0x1b3d8a,
      key: 0xe8f6ff, rim: 0x5fe8ff, fill: 0x7b6bff, fog: 0x020a1a,
    },
  },
  {
    id: 'twin', name: 'TWIN MOONS', desc: 'Two moons, one bridge. Not for long.',
    shape: 'twin', radius: 6.2, offset: 7.1, bridgeWidth: 2.4, bridgeBreak: 22, minRadius: 0.68, sdRadius: 0.5,
    friction: 3.2, accelMul: 1, rotation: 0,
    theme: {
      rock: 0x3a2130, rock2: 0x7a3a50, grid: 0xff5f6d, edge: 0xffb347,
      nebulaA: 0x3a0820, nebulaB: 0xff7a3d, nebulaC: 0x1a0a3a, planet: 'gas', planetColor: 0xffa35c, planetColor2: 0x8a1f3d,
      key: 0xffe8d0, rim: 0xff5f6d, fill: 0xffb347, fog: 0x12030c,
    },
  },
  {
    id: 'asteroid', name: 'ASTEROID ALLEY', desc: 'A spinning rock in a meteor shower.',
    shape: 'disc', radius: 11.5, minRadius: 0.62, sdRadius: 0.4,
    friction: 3.0, accelMul: 1, rotation: 0.16, asteroids: true,
    theme: {
      rock: 0x1f2a2a, rock2: 0x3f5f58, grid: 0x3dff9a, edge: 0xc6ff3d,
      nebulaA: 0x032a22, nebulaB: 0x3dff9a, nebulaC: 0x1a1a4a, planet: 'earthy', planetColor: 0x3dd6ff, planetColor2: 0x0a3a2a,
      key: 0xf0fff4, rim: 0x3dff9a, fill: 0x4d7bff, fog: 0x02100c,
    },
  },
];
export const ARENA_INDEX = Object.fromEntries(ARENAS.map((a, i) => [a.id, i]));
