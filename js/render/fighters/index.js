import { OrbitView } from './orbit.js';
import { BulwarkView } from './bulwark.js';
import { ZipView } from './zip.js';
import { NovaView } from './nova.js';
import { VortexView } from './vortex.js';
import { FlareView } from './flare.js';
import { FIGHTERS, FIGHTER_INDEX } from '../../data/fighters.js';

const VIEWS = { orbit: OrbitView, bulwark: BulwarkView, zip: ZipView, nova: NovaView, vortex: VortexView, flare: FlareView };

export function createFighterView(id, opts) {
  const def = FIGHTERS[FIGHTER_INDEX[id] ?? 0];
  const C = VIEWS[id] || OrbitView;
  return new C(def, opts);
}
export function registerFighterView(id, C) { VIEWS[id] = C; }
