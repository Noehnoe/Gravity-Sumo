// Build environment. The GitHub / LAN version runs straight from these sources; the IU Arena
// package (arena/, built by tools/build-arena.mjs) defines globalThis.__GS_ARENA__ = true.
// Only packaging, storage and the online transport differ between the two: same game everywhere.
export const ARENA = !!globalThis.__GS_ARENA__;
// (code that must vanish from the Arena bundle tests globalThis.__GS_ARENA__ directly so the
// build's define turns it into a constant and drops the LAN-only branch)
// IU Arena injects this in published builds; it is absent in previews and outside Arena.
export const iu = () => globalThis.IUArena || null;
// IU nicknames are shown as plain text: no control or direction characters, never too long
export const iuName = (n) => (typeof n === 'string' ? [...n.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, '').trim()].slice(0, 24).join('') : '');
