// Rebindable keyboard controls: every action has up to two keys (stored as KeyboardEvent.code values).
// Left/right modifier keys count as one key (Shift, Control, Alt, Meta), so either side works.
export const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent || '');

export const KEY_ACTIONS = [
  ['up', 'Move up'], ['down', 'Move down'], ['left', 'Move left'], ['right', 'Move right'],
  ['pulse', 'Pulse'], ['dash', 'Dash'], ['abil', 'Ability'], ['aim', 'Aim (face the mouse)'],
  ['emote1', 'Dance: Disco'], ['emote2', 'Dance: Floss'], ['emote3', 'Dance: Headspin'], ['emote4', 'Dance: Sumo stomp'],
];

// On a Mac, Ctrl+arrows switches desktops, so aim defaults to R there.
export function defaultKeys() {
  return {
    up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
    pulse: ['Space', 'KeyJ'], dash: ['Shift', 'KeyK'], abil: ['KeyE', 'KeyQ'], aim: [IS_MAC ? 'KeyR' : 'Control', ''],
    emote1: ['Digit1', 'Numpad1'], emote2: ['Digit2', 'Numpad2'], emote3: ['Digit3', 'Numpad3'], emote4: ['Digit4', 'Numpad4'],
  };
}

export const MODIFIERS = new Set(['Shift', 'Control', 'Alt', 'Meta']);
export const normCode = (c) => (/^(Shift|Control|Alt|Meta)(Left|Right)$/.test(c) ? c.replace(/(Left|Right)$/, '') : c);

// keep only known actions and sane key codes from a save; anything missing falls back to the default
export function sanitizeKeys(o) {
  const d = defaultKeys();
  if (!o || typeof o !== 'object') return d;
  const out = {}, used = new Set();
  for (const [act] of KEY_ACTIONS) {
    const v = Array.isArray(o[act]) ? o[act] : d[act];
    out[act] = [0, 1].map((i) => {
      const c = typeof v[i] === 'string' && /^[A-Za-z0-9]{0,24}$/.test(v[i]) && v[i] !== 'Escape' ? normCode(v[i]) : '';
      if (!c || used.has(c)) return '';
      used.add(c); return c;
    });
  }
  return out;
}

const NAMED = {
  Space: 'SPACE', Shift: 'SHIFT', Control: 'CTRL', Alt: IS_MAC ? 'OPT' : 'ALT', Meta: IS_MAC ? 'CMD' : 'WIN',
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Enter: 'ENTER', Tab: 'TAB', Backspace: 'BKSP',
  CapsLock: 'CAPS', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';',
  Quote: "'", Comma: ',', Period: '.', Slash: '/', Backquote: '`', NumpadEnter: 'NUM ENTER', NumpadAdd: 'NUM +',
  NumpadSubtract: 'NUM -', NumpadMultiply: 'NUM *', NumpadDivide: 'NUM /', NumpadDecimal: 'NUM .',
};
export function keyLabel(code) {
  if (!code) return '—';
  if (NAMED[code]) return NAMED[code];
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (/^Numpad\d$/.test(code)) return 'NUM ' + code.slice(6);
  return code.replace(/([a-z])([A-Z])/g, '$1 $2').toUpperCase().slice(0, 10);
}
// "E" or "E / Q" — the primary key first
export const keysLabel = (list) => list.filter(Boolean).map(keyLabel).join(' / ') || '—';
