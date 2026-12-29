// First import of main.js. Only when IU Arena is recording the demo: every random number comes from a seeded
// generator, so two recordings are identical picture by picture. In normal play this file does nothing.
export const RECORDING = globalThis.IUArenaRecording === true;
let a = 1;
export const seed = (n) => { a = n | 0; };
if (RECORDING) {
  Math.random = () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
