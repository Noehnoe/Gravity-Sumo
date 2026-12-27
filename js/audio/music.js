// Orchestral score, synthesized live. Every arena has its own composed themes (A + B sections)
// and its own ensemble; each pass through the form re-orchestrates the melody (horn → trumpets,
// flute → strings …) so the music keeps developing instead of looping one sound.
// Sudden death adds a percussion + brass "intensity" layer and pushes the tempo a little.
import { Instruments } from './instruments.js';

const CH = { dim: [0, 3, 6], m: [0, 3, 7], M: [0, 4, 7], m7: [0, 3, 7, 10], M7: [0, 4, 7, 11], d7: [0, 4, 7, 10], sus: [0, 5, 7] };
// "n:len n:len r:len" — n = semitones above the key root, len in 16th notes
const mel = (s) => { const out = []; let at = 0; for (const tok of s.trim().split(/\s+/)) { const [n, l] = tok.split(':'); if (n !== 'r') out.push({ at, n: +n, len: +l }); at += +l; } return out; };

// ------------------------------------------------------------------ the score
export const SCORE = {
  // gentle, warm: piano + strings + celesta (menus / lobby)
  menu: {
    vol: 1.2, bpm: 84, beats: 4, root: 60,
    themes: {
      A: { bars: [[0, 'M'], [9, 'm'], [5, 'M'], [7, 'M'], [0, 'M'], [9, 'm'], [2, 'm'], [7, 'd7']],
        mel: mel('4:4 7:4 12:6 11:2  12:8 9:4 7:4  9:6 7:2 5:4 9:4  7:12 r:4  4:4 7:4 12:4 16:4  16:6 14:2 12:4 9:4  14:4 12:4 9:4 5:4  7:4 11:4 14:8') },
      B: { bars: [[5, 'M'], [7, 'M'], [4, 'm'], [9, 'm'], [5, 'M'], [7, 'M'], [0, 'M'], [0, 'M']],
        mel: mel('17:8 21:4 17:4  19:12 r:4  16:8 19:4 23:4  21:12 r:4  21:4 24:4 21:4 17:4  19:4 23:4 26:8  24:12 19:4  16:4 12:4 7:8') },
    },
    form: [
      { th: 'A', lead: [['piano', -12, 0.8]], acc: 'alberti', accI: 'piano', bass: 'long', pad: null, perc: 'none' },
      { th: 'A', lead: [['flute', 0, 0.8]], acc: 'alberti', accI: 'piano', bass: 'long', pad: 'strings', perc: 'none' },
      { th: 'B', lead: [['strings', 0, 0.85]], acc: 'harp', bass: 'long', pad: null, perc: 'light' },
      { th: 'A', lead: [['celesta', 12, 0.7], ['piano', -12, 0.5]], acc: 'harp', bass: 'long', pad: 'strings', perc: 'light' },
    ],
  },
  // holiday menu: an original arrangement of "Jingle Bells" (J. L. Pierpont, 1857, public domain) —
  // celesta + glockenspiel lead, pizzicato and harp, a bouncy bass, sleigh bells throughout
  xmas: {
    vol: 1.15, bpm: 118, beats: 4, root: 60,
    themes: {
      A: { bars: [[0, 'M'], [0, 'M'], [0, 'M'], [0, 'M'], [5, 'M'], [0, 'M'], [2, 'd7'], [7, 'M']],
        mel: mel('4:4 4:4 4:8  4:4 4:4 4:8  4:4 7:4 0:6 2:2  4:16  5:4 5:4 5:6 5:2  5:4 4:4 4:4 4:2 4:2  4:4 2:4 2:4 4:4  2:8 7:8') },
      B: { bars: [[0, 'M'], [0, 'M'], [0, 'M'], [0, 'M'], [5, 'M'], [0, 'M'], [7, 'd7'], [0, 'M']],
        mel: mel('4:4 4:4 4:8  4:4 4:4 4:8  4:4 7:4 0:6 2:2  4:16  5:4 5:4 5:6 5:2  5:4 4:4 4:4 4:2 4:2  7:4 7:4 5:4 2:4  0:16') },
    },
    form: [
      { th: 'A', lead: [['celesta', 12, 0.8]], acc: 'pizz', bass: 'march', bassI: 'cello', pad: null, perc: 'light' },
      { th: 'B', lead: [['celesta', 12, 0.75], ['glock', 12, 0.35]], acc: 'pizz', bass: 'march', bassI: 'cello', pad: 'strings', perc: 'light' },
      { th: 'A', lead: [['flute', 12, 0.8], ['pizz', 0, 0.45]], acc: 'harp', bass: 'march', bassI: 'cello', pad: null, perc: 'light' },
      { th: 'B', lead: [['brass', 0, 0.6], ['glock', 24, 0.3], ['celesta', 12, 0.5]], acc: 'harp', bass: 'march', bassI: 'cello', pad: 'strings', perc: 'timp' },
    ],
  },
  // halloween menu: an original macabre waltz in D minor — music-box celesta, a gypsy violin,
  // a creaky oboe, ghost choir, pizzicato skeleton strings and a tolling church bell
  spooky: {
    vol: 1.25, bpm: 138, beats: 3, root: 50,
    themes: {
      A: { bars: [[0, 'm'], [5, 'm'], [0, 'm'], [7, 'd7'], [0, 'm'], [-4, 'M'], [1, 'dim'], [7, 'd7']],
        mel: mel('12:4 13:2 12:2 11:2 12:2  17:6 15:2 13:2 12:2  12:4 15:2 12:2 8:4  7:6 r:2 11:4  12:4 13:2 12:2 11:2 12:2  20:6 19:2 17:2 15:2  13:4 16:4 19:4  19:4 17:2 15:2 14:2 11:2') },
      B: { bars: [[3, 'M'], [-2, 'M'], [5, 'm'], [0, 'm'], [3, 'M'], [-4, 'M'], [7, 'd7'], [0, 'm']],
        mel: mel('15:6 19:2 22:4  22:6 19:2 17:4  20:4 17:4 12:4  15:6 14:2 12:4  15:2 19:2 22:2 27:6  24:6 20:2 15:4  23:4 19:4 17:2 14:2  12:12') },
    },
    form: [
      { th: 'A', lead: [['celesta', 12, 0.8]], acc: 'waltz', accI: 'pizz', bass: 'waltz', pad: null, perc: 'none' },
      { th: 'A', lead: [['violin', 12, 0.85]], acc: 'waltz', accI: 'pizz', bass: 'waltz', pad: 'choir', perc: 'light' },
      { th: 'B', lead: [['oboe', 12, 0.8], ['celesta', 24, 0.3]], acc: 'harpsi', bass: 'long', bassI: 'cello', pad: 'strings', perc: 'light' },
      { th: 'A', lead: [['violin', 12, 0.85], ['brass', 0, 0.45]], acc: 'waltz', accI: 'pizz', bass: 'waltz', pad: 'choir', perc: 'timp' },
    ],
  },
  // epic march: taiko, horns → trumpets, driving string ostinato, choir in the B section
  moon: {
    bpm: 112, beats: 4, root: 50,
    themes: {
      A: { bars: [[0, 'm'], [-4, 'M'], [3, 'M'], [-2, 'M'], [0, 'm'], [5, 'm'], [7, 'M'], [0, 'm']],
        mel: mel('0:6 3:2 7:4 5:2 3:2  3:6 2:2 0:8  7:6 5:2 3:4 7:4  5:12 2:2 3:2  0:6 3:2 7:4 10:4  12:6 10:2 8:4 5:4  11:6 7:2 11:4 14:4  12:12 r:4') },
      B: { bars: [[-4, 'M'], [-2, 'M'], [3, 'M'], [0, 'm'], [-4, 'M'], [-2, 'M'], [7, 'M'], [7, 'd7']],
        mel: mel('12:8 15:4 12:4  14:8 17:4 14:4  15:6 14:2 12:4 10:4  12:12 r:4  12:4 15:4 20:8  19:4 17:4 14:8  14:4 11:4 14:4 19:4  17:4 14:4 11:8') },
    },
    form: [
      { th: 'A', lead: [['horn', 0, 0.9]], acc: 'ostinato', bass: 'march', pad: null, perc: 'taiko' },
      { th: 'A', lead: [['brass', 12, 0.85], ['strings', 12, 0.5]], acc: 'ostinato', bass: 'march', pad: 'horns', perc: 'taiko' },
      { th: 'B', lead: [['strings', 12, 0.9]], acc: 'pizz', bass: 'long', pad: 'choir', perc: 'timp' },
      { th: 'A', lead: [['brass', 12, 0.9], ['horn', 0, 0.7]], acc: 'ostinato', bass: 'march', pad: 'choir', perc: 'taiko' },
    ],
  },
  // icy waltz in 3/4: harp, celesta and glockenspiel, flute, strings
  ice: {
    vol: 1.5, bpm: 150, beats: 3, root: 64,
    themes: {
      A: { bars: [[0, 'm'], [5, 'm'], [-2, 'M'], [3, 'M'], [-4, 'M'], [5, 'm'], [7, 'M'], [7, 'M']],
        mel: mel('7:6 8:2 7:2 3:2  12:8 8:4  14:6 12:2 10:4  7:12  12:6 15:2 12:2 8:2  8:6 5:2 8:2 12:2  11:6 7:2 11:2 14:2  14:6 12:2 11:4') },
      B: { bars: [[3, 'M'], [-2, 'M'], [-4, 'M'], [0, 'm'], [3, 'M'], [-2, 'M'], [7, 'M'], [7, 'M']],
        mel: mel('15:8 19:4  17:8 14:4  15:6 12:2 15:2 20:2  19:12  22:6 19:2 15:4  17:6 14:2 10:4  19:6 14:2 19:2 23:2  26:6 23:2 19:4') },
    },
    form: [
      { th: 'A', lead: [['celesta', 0, 0.85]], acc: 'harp', bass: 'waltz', pad: 'strings', perc: 'light' },
      { th: 'A', lead: [['flute', 0, 0.85], ['glock', 12, 0.35]], acc: 'waltz', accI: 'pizz', bass: 'waltz', pad: null, perc: 'light' },
      { th: 'B', lead: [['strings', -12, 0.85]], acc: 'harp', bass: 'waltz', pad: 'choir', perc: 'light' },
      { th: 'A', lead: [['flute', 0, 0.8], ['strings', -12, 0.55]], acc: 'harp', bass: 'waltz', pad: 'strings', perc: 'timp' },
    ],
  },
  // baroque drive: harpsichord arpeggios, solo violin / oboe, cello and timpani
  twin: {
    vol: 2.6, bpm: 126, beats: 4, root: 57,
    themes: {
      A: { bars: [[0, 'm'], [5, 'm'], [-2, 'M'], [3, 'M'], [-4, 'M'], [5, 'm'], [7, 'M'], [7, 'M']],
        mel: mel('12:2 11:2 12:2 7:2 3:2 7:2 0:4  17:2 15:2 17:2 12:2 8:2 12:2 5:4  14:2 12:2 14:2 10:2 5:2 10:2 2:4  15:2 14:2 15:2 10:2 7:2 10:2 3:4  8:4 12:4 15:4 20:4  17:4 15:2 14:2 12:4 8:4  11:2 12:2 14:2 11:2 7:2 8:2 11:2 14:2  19:8 r:8') },
      B: { bars: [[3, 'M'], [-2, 'M'], [0, 'm'], [-4, 'M'], [5, 'm'], [3, 'M'], [7, 'M'], [7, 'M']],
        mel: mel('19:8 22:4 19:4  17:8 14:4 17:4  15:12 12:4  12:8 20:4 15:4  17:4 20:4 24:8  22:4 19:4 15:8  14:4 11:4 14:4 19:4  23:8 19:8') },
    },
    form: [
      { th: 'A', lead: [['violin', 0, 0.9]], acc: 'harpsi', bass: 'eighths', bassI: 'cello', pad: null, perc: 'none' },
      { th: 'A', lead: [['violin', 0, 0.85], ['flute', 12, 0.5]], acc: 'harpsi', bass: 'eighths', bassI: 'cello', pad: null, perc: 'timp' },
      { th: 'B', lead: [['oboe', 0, 0.9]], acc: 'pizz', bass: 'long', pad: 'strings', perc: 'none' },
      { th: 'A', lead: [['brass', 0, 0.75], ['violin', 12, 0.5]], acc: 'harpsi', bass: 'eighths', bassI: 'cello', pad: null, perc: 'timp' },
    ],
  },
  // action: staccato strings, heroic brass, choir chant, taiko + snare
  asteroid: {
    bpm: 138, beats: 4, root: 55,
    themes: {
      A: { bars: [[0, 'm'], [0, 'm'], [-4, 'M'], [-4, 'M'], [3, 'M'], [3, 'M'], [-2, 'M'], [7, 'M']],
        mel: mel('7:12 3:2 5:2  7:6 10:2 12:8  12:12 10:2 8:2  8:6 7:2 8:8  10:12 12:2 14:2  15:6 14:2 10:8  14:8 12:4 10:4  11:8 14:8') },
      B: { bars: [[-4, 'M'], [-2, 'M'], [0, 'm'], [0, 'm'], [-4, 'M'], [-2, 'M'], [7, 'M'], [7, 'M']],
        mel: mel('12:4 12:2 12:2 15:4 12:4  14:4 14:2 14:2 17:4 14:4  15:8 19:8  24:12 r:4  20:4 19:4 15:4 12:4  17:4 14:4 10:4 14:4  19:8 14:8  23:12 r:4') },
    },
    form: [
      { th: 'A', lead: [['horn', 0, 0.95]], acc: 'ostinato', bass: 'eighths', pad: null, perc: 'action' },
      { th: 'A', lead: [['brass', 12, 0.85], ['horn', 0, 0.6]], acc: 'ostinato', bass: 'eighths', pad: 'choir', perc: 'action' },
      { th: 'B', lead: [['choir', 0, 0.9]], acc: 'stabs', bass: 'long', pad: 'strings', perc: 'taiko' },
      { th: 'A', lead: [['brass', 12, 0.9], ['strings', 12, 0.6]], acc: 'ostinato', bass: 'eighths', pad: 'horns', perc: 'action' },
    ],
  },
  // ---------------- seasonal battle music (picked by the Music setting) ----------------
  // christmas battle 1: epic arrangement of "God Rest Ye Merry, Gentlemen" (traditional, public domain) in E minor
  xmasGod: {
    vol: 1.05, bpm: 132, beats: 4, root: 52,
    themes: {
      A: { bars: [[0, 'm'], [0, 'm'], [-2, 'M'], [7, 'M'], [0, 'm'], [5, 'm'], [-2, 'M'], [7, 'd7']],
        mel: mel('12:4 12:4 19:4 19:4  17:4 15:4 14:4 12:4  10:4 12:4 14:4 15:4  17:4 19:12  12:4 12:4 19:4 19:4  17:4 15:4 14:4 12:4  10:4 12:4 14:4 15:4  17:4 19:12') },
      B: { bars: [[3, 'M'], [5, 'm'], [0, 'm'], [-2, 'M'], [8, 'M'], [0, 'm'], [-2, 'M'], [0, 'm']],
        mel: mel('15:4 17:4 14:4 15:4  17:4 19:4 20:4 19:4  17:4 15:4 12:4 14:4  15:4 17:12  19:4 20:4 19:4 19:4  17:4 15:4 14:4 12:4  15:6 14:2 12:4 10:4  12:16') },
    },
    form: [
      { th: 'A', lead: [['horn', 0, 0.9]], acc: 'ostinato', bass: 'march', pad: null, perc: 'taiko' },
      { th: 'A', lead: [['brass', 0, 0.85], ['glock', 12, 0.3]], acc: 'ostinato', bass: 'march', pad: 'choir', perc: 'taiko' },
      { th: 'B', lead: [['strings', 0, 0.9], ['celesta', 12, 0.35]], acc: 'pizz', bass: 'long', pad: 'choir', perc: 'timp' },
      { th: 'A', lead: [['brass', 0, 0.9], ['horn', -12, 0.6]], acc: 'stabs', bass: 'eighths', pad: 'horns', perc: 'action' },
    ],
  },
  // christmas battle 2: bright, bouncy "Deck the Halls" (traditional Welsh, public domain) in G major
  xmasDeck: {
    vol: 1.1, bpm: 144, beats: 4, root: 55,
    themes: {
      A: { bars: [[0, 'M'], [0, 'M'], [7, 'd7'], [0, 'M'], [0, 'M'], [0, 'M'], [7, 'd7'], [0, 'M']],
        mel: mel('7:6 5:2 4:4 2:4  0:4 2:4 4:4 0:4  2:2 4:2 5:2 2:2 4:6 2:2  0:4 -1:4 0:8  7:6 5:2 4:4 2:4  0:4 2:4 4:4 0:4  2:2 4:2 5:2 2:2 4:6 2:2  0:4 -1:4 0:8') },
      B: { bars: [[2, 'm'], [0, 'M'], [2, 'd7'], [7, 'M'], [0, 'M'], [0, 'M'], [5, 'M'], [0, 'M']],
        mel: mel('2:6 4:2 5:4 2:4  4:6 5:2 7:4 2:4  4:2 6:2 7:4 9:2 11:2 12:4  11:4 9:4 7:8  7:6 5:2 4:4 2:4  0:4 2:4 4:4 0:4  9:2 9:2 9:2 9:2 7:6 5:2  4:4 2:4 0:8') },
    },
    form: [
      { th: 'A', lead: [['flute', 12, 0.85], ['pizz', 0, 0.4]], acc: 'pizz', bass: 'eighths', bassI: 'cello', pad: null, perc: 'light' },
      { th: 'A', lead: [['brass', 12, 0.8], ['glock', 24, 0.35]], acc: 'stabs', bass: 'march', pad: 'strings', perc: 'action' },
      { th: 'B', lead: [['violin', 12, 0.85]], acc: 'harp', bass: 'march', bassI: 'cello', pad: 'choir', perc: 'light' },
      { th: 'A', lead: [['brass', 12, 0.85], ['celesta', 24, 0.4], ['strings', 12, 0.5]], acc: 'ostinato', bass: 'eighths', pad: 'horns', perc: 'taiko' },
    ],
  },
  // halloween battle 1 (original): "Grave Rush" — driving C minor with a Phrygian Db, oboe → gypsy violin → brass
  hRush: {
    vol: 1.05, bpm: 150, beats: 4, root: 48,
    themes: {
      A: { bars: [[0, 'm'], [1, 'M'], [0, 'm'], [-4, 'M'], [0, 'm'], [1, 'M'], [-2, 'M'], [7, 'd7']],
        mel: mel('12:2 12:2 15:2 12:2 13:4 12:4  13:2 13:2 17:2 13:2 20:4 17:4  15:4 14:2 12:2 11:4 12:4  8:6 7:2 8:4 12:4  12:2 12:2 15:2 12:2 13:4 12:4  13:2 17:2 20:2 17:2 25:6 r:2  22:4 20:2 19:2 17:4 15:4  19:4 17:4 14:4 11:4') },
      B: { bars: [[-4, 'M'], [-2, 'M'], [0, 'm'], [0, 'm'], [-4, 'M'], [-2, 'M'], [1, 'M'], [7, 'd7']],
        mel: mel('20:8 19:4 15:4  17:8 14:4 10:4  15:6 12:2 15:4 19:4  24:12 r:4  20:4 24:4 27:8  26:4 22:4 17:8  25:6 24:2 20:4 17:4  19:4 23:4 26:8') },
    },
    form: [
      { th: 'A', lead: [['oboe', 12, 0.8]], acc: 'ostinato', bass: 'eighths', pad: null, perc: 'action' },
      { th: 'A', lead: [['violin', 12, 0.85], ['celesta', 24, 0.3]], acc: 'ostinato', bass: 'eighths', pad: 'choir', perc: 'taiko' },
      { th: 'B', lead: [['choir', 0, 0.8], ['brass', 0, 0.5]], acc: 'harpsi', bass: 'long', pad: 'strings', perc: 'timp' },
      { th: 'A', lead: [['brass', 12, 0.85], ['violin', 24, 0.5]], acc: 'stabs', bass: 'eighths', pad: 'choir', perc: 'taiko' },
    ],
  },
  // halloween battle 2 (original): "Witch's Reel" — a fast, chromatic A-minor dance in 3
  hReel: {
    vol: 1.3, bpm: 168, beats: 3, root: 57,
    themes: {
      A: { bars: [[0, 'm'], [0, 'm'], [5, 'm'], [0, 'm'], [-4, 'M'], [-2, 'M'], [7, 'd7'], [0, 'm']],
        mel: mel('12:2 15:2 19:2 18:2 19:2 15:2  12:2 15:2 19:2 24:6  22:2 20:2 17:2 20:2 24:4  19:6 15:2 12:4  20:2 19:2 20:2 24:2 20:2 15:2  22:2 21:2 22:2 26:2 22:2 17:2  23:4 20:2 19:2 17:2 14:2  12:6 r:6') },
      B: { bars: [[3, 'M'], [3, 'M'], [-2, 'M'], [0, 'm'], [5, 'm'], [1, 'M'], [7, 'd7'], [7, 'd7']],
        mel: mel('15:4 19:4 22:4  27:6 26:2 22:4  22:4 17:4 14:4  15:6 12:6  17:2 20:2 24:2 29:6  25:4 20:4 17:4  23:4 19:4 17:4  16:2 17:2 19:2 20:2 23:4') },
    },
    form: [
      { th: 'A', lead: [['flute', 12, 0.8]], acc: 'waltz', accI: 'pizz', bass: 'waltz', pad: null, perc: 'light' },
      { th: 'A', lead: [['violin', 12, 0.85]], acc: 'waltz', accI: 'pizz', bass: 'waltz', pad: 'choir', perc: 'light' },
      { th: 'B', lead: [['celesta', 12, 0.8], ['oboe', 0, 0.5]], acc: 'harp', bass: 'waltz', pad: 'strings', perc: 'light' },
      { th: 'A', lead: [['brass', 0, 0.7], ['violin', 12, 0.6]], acc: 'waltz', accI: 'pizz', bass: 'waltz', pad: 'choir', perc: 'timp' },
    ],
  },
  // ---------------------------------------------------------------- event music (original)
  // fighter select / lobby: bouncy and confident — pizzicato + glockenspiel, brass stabs
  lobby: {
    vol: 1.75, bpm: 116, beats: 4, root: 58,
    themes: {
      A: { bars: [[0, 'M'], [5, 'M'], [7, 'M'], [0, 'M'], [9, 'm'], [5, 'M'], [2, 'm'], [7, 'd7']],
        mel: mel('7:2 r:2 7:2 9:2 12:4 9:4  10:2 r:2 10:2 12:2 14:8  14:2 12:2 11:2 12:2 14:4 7:4  12:12 r:4  16:2 r:2 16:2 14:2 12:4 9:4  9:2 10:2 12:2 14:2 17:8  17:4 16:2 14:2 12:4 9:4  11:8 14:4 19:4') },
      B: { bars: [[5, 'M'], [7, 'M'], [4, 'm'], [9, 'm'], [2, 'm'], [7, 'M'], [0, 'M'], [0, 'M']],
        mel: mel('17:4 21:4 24:8  23:4 19:4 14:8  16:4 19:4 23:4 19:4  21:12 r:4  17:2 19:2 21:2 17:2 14:8  19:2 21:2 23:2 19:2 14:8  16:4 19:4 24:4 28:4  24:12 r:4') },
    },
    form: [
      { th: 'A', lead: [['pizz', 12, 0.8], ['glock', 24, 0.3]], acc: 'stabs', bass: 'march', bassI: 'cello', pad: null, perc: 'light' },
      { th: 'A', lead: [['flute', 12, 0.8]], acc: 'pizz', bass: 'march', bassI: 'cello', pad: 'strings', perc: 'light' },
      { th: 'B', lead: [['strings', 12, 0.85]], acc: 'harp', bass: 'long', pad: null, perc: 'light' },
      { th: 'A', lead: [['brass', 0, 0.7], ['celesta', 24, 0.35]], acc: 'stabs', bass: 'march', bassI: 'cello', pad: 'strings', perc: 'timp' },
    ],
  },
  // match point (someone is one round from winning): heroic and tense — horns, choir, taiko
  matchPoint: {
    vol: 0.82, bpm: 124, beats: 4, root: 52,
    themes: {
      A: { bars: [[0, 'm'], [-4, 'M'], [-2, 'M'], [3, 'M'], [0, 'm'], [-4, 'M'], [5, 'm'], [7, 'M']],
        mel: mel('7:8 12:8  11:6 12:2 7:8  10:4 7:4 5:4 7:4  10:12 r:4  7:8 15:8  14:6 12:2 11:8  12:4 15:4 17:4 15:4  14:12 r:4') },
      B: { bars: [[5, 'm'], [-2, 'M'], [3, 'M'], [0, 'm'], [5, 'm'], [-2, 'M'], [7, 'M'], [7, 'd7']],
        mel: mel('17:4 20:4 24:8  22:6 19:2 17:8  19:4 22:4 26:4 22:4  24:12 r:4  20:4 24:4 27:8  26:6 22:2 19:8  23:4 26:4 23:4 19:4  19:8 23:8') },
    },
    form: [
      { th: 'A', lead: [['horn', 0, 0.9]], acc: 'ostinato', bass: 'march', pad: 'strings', perc: 'taiko' },
      { th: 'A', lead: [['choir', 12, 0.8], ['horn', 0, 0.5]], acc: 'ostinato', bass: 'march', pad: 'horns', perc: 'taiko' },
      { th: 'B', lead: [['strings', 12, 0.9], ['brass', 0, 0.5]], acc: 'stabs', bass: 'march', pad: 'choir', perc: 'action' },
      { th: 'A', lead: [['brass', 12, 0.9], ['choir', 12, 0.5]], acc: 'ostinato', bass: 'march', pad: 'choir', perc: 'taiko' },
    ],
  },
  // sudden death: the arena is collapsing — fast D-minor string ostinato, brass, relentless drums
  sudden: {
    vol: 1.05, bpm: 156, beats: 4, root: 50,
    themes: {
      A: { bars: [[0, 'm'], [0, 'm'], [-2, 'M'], [-2, 'M'], [-4, 'M'], [-4, 'M'], [-5, 'M'], [7, 'd7']],
        mel: mel('12:2 12:2 12:2 15:2 14:4 12:4  17:6 15:2 14:4 12:4  14:2 14:2 14:2 17:2 15:4 14:4  12:12 r:4  15:2 15:2 15:2 19:2 17:4 15:4  20:6 19:2 17:4 15:4  13:4 16:4 19:4 22:4  21:12 r:4') },
      B: { bars: [[5, 'm'], [0, 'm'], [5, 'm'], [7, 'M'], [3, 'M'], [-2, 'M'], [7, 'M'], [7, 'd7']],
        mel: mel('17:8 20:8  19:8 15:8  17:4 20:4 24:4 20:4  19:12 r:4  15:4 19:4 22:4 19:4  17:4 14:4 10:4 14:4  19:4 23:4 26:4 23:4  24:4 19:4 r:8') },
    },
    form: [
      { th: 'A', lead: [['strings', 12, 0.9]], acc: 'ostinato', bass: 'eighths', pad: 'horns', perc: 'action' },
      { th: 'A', lead: [['brass', 12, 0.85], ['violin', 24, 0.4]], acc: 'ostinato', bass: 'eighths', pad: 'choir', perc: 'action' },
      { th: 'B', lead: [['choir', 12, 0.8], ['brass', 0, 0.6]], acc: 'stabs', bass: 'eighths', pad: 'strings', perc: 'taiko' },
      { th: 'A', lead: [['brass', 12, 0.9], ['strings', 24, 0.5]], acc: 'ostinato', bass: 'eighths', pad: 'choir', perc: 'action' },
    ],
  },
  // podium, you won: a triumphant C-major anthem — brass, choir, glockenspiel, harp
  victory: {
    vol: 1.0, bpm: 100, beats: 4, root: 60,
    themes: {
      A: { bars: [[0, 'M'], [5, 'M'], [7, 'M'], [0, 'M'], [9, 'm'], [5, 'M'], [2, 'm'], [7, 'd7']],
        mel: mel('0:4 4:4 7:6 12:2  12:6 9:2 5:8  7:4 11:4 14:6 12:2  12:12 r:4  16:4 12:4 9:6 16:2  17:6 16:2 14:8  14:4 17:4 21:4 17:4  19:12 r:4') },
      B: { bars: [[5, 'M'], [0, 'M'], [7, 'M'], [0, 'M'], [5, 'M'], [0, 'M'], [7, 'd7'], [0, 'M']],
        mel: mel('17:8 21:8  19:6 16:2 12:8  14:4 17:4 19:4 23:4  24:12 r:4  21:4 17:4 21:4 24:4  24:6 19:2 16:8  17:4 19:4 23:4 26:4  24:16') },
    },
    form: [
      { th: 'A', lead: [['brass', 12, 0.85], ['strings', 12, 0.4]], acc: 'harp', bass: 'march', pad: 'strings', perc: 'timp' },
      { th: 'A', lead: [['choir', 12, 0.8], ['glock', 24, 0.3]], acc: 'alberti', accI: 'piano', bass: 'long', pad: 'horns', perc: 'light' },
      { th: 'B', lead: [['strings', 12, 0.9], ['horn', 0, 0.5]], acc: 'harp', bass: 'long', pad: 'choir', perc: 'timp' },
      { th: 'A', lead: [['brass', 12, 0.9], ['choir', 12, 0.5], ['glock', 24, 0.3]], acc: 'harp', bass: 'march', pad: 'choir', perc: 'timp' },
    ],
  },
  // podium, someone else won: bittersweet "next time" in A minor — piano, oboe, strings
  defeat: {
    vol: 1.3, bpm: 76, beats: 4, root: 57,
    themes: {
      A: { bars: [[0, 'm'], [-4, 'M'], [3, 'M'], [-2, 'M'], [5, 'm'], [0, 'm'], [-5, 'M'], [-5, 'M']],
        mel: mel('12:6 11:2 12:4 7:4  8:8 7:4 3:4  7:6 5:2 3:4 7:4  5:12 r:4  8:6 7:2 5:4 8:4  7:6 3:2 0:8  2:4 4:4 7:4 11:4  11:12 r:4') },
      B: { bars: [[3, 'M'], [-2, 'M'], [5, 'm'], [0, 'm'], [3, 'M'], [-2, 'M'], [-5, 'M'], [0, 'm']],
        mel: mel('15:6 14:2 12:8  14:6 12:2 10:8  12:4 15:4 17:4 20:4  19:12 r:4  15:4 19:4 22:8  21:6 17:2 14:8  16:4 14:4 11:4 8:4  12:16') },
    },
    form: [
      { th: 'A', lead: [['piano', 0, 0.8]], acc: 'alberti', accI: 'piano', bass: 'long', pad: null, perc: 'none' },
      { th: 'A', lead: [['oboe', 0, 0.75]], acc: 'harp', bass: 'long', pad: 'strings', perc: 'none' },
      { th: 'B', lead: [['strings', 0, 0.8]], acc: 'harp', bass: 'long', pad: null, perc: 'none' },
      { th: 'A', lead: [['celesta', 12, 0.6], ['piano', 0, 0.5]], acc: 'alberti', accI: 'piano', bass: 'long', pad: 'strings', perc: 'none' },
    ],
  },
  // easter menu (original): "Spring Meadow" - a D-major country waltz: flute, oboe, harp, birdsong
  eMenu: {
    vol: 1.5, bpm: 96, beats: 3, root: 62,
    themes: {
      A: { bars: [[0, 'M'], [7, 'M'], [9, 'm'], [5, 'M'], [0, 'M'], [5, 'M'], [7, 'M'], [0, 'M']],
        mel: mel('4:4 7:4 12:4  11:6 9:2 7:4  9:4 12:4 16:4  14:8 r:4  12:4 16:4 19:4  17:6 16:2 14:4  14:4 11:4 7:4  12:8 r:4') },
      B: { bars: [[5, 'M'], [0, 'M'], [7, 'M'], [9, 'm'], [5, 'M'], [0, 'M'], [2, 'm'], [7, 'M']],
        mel: mel('17:4 21:4 24:4  19:6 16:2 12:4  14:4 19:4 23:4  21:8 r:4  17:4 21:4 26:4  24:6 19:2 16:4  17:4 14:4 9:4  11:8 14:4') },
    },
    form: [
      { th: 'A', lead: [['flute', 0, 0.8]], acc: 'harp', bass: 'waltz', pad: null, perc: 'light' },
      { th: 'A', lead: [['oboe', 0, 0.75], ['glock', 12, 0.25]], acc: 'waltz', accI: 'pizz', bass: 'waltz', pad: 'strings', perc: 'light' },
      { th: 'B', lead: [['strings', 0, 0.8]], acc: 'harp', bass: 'waltz', pad: null, perc: 'light' },
      { th: 'A', lead: [['celesta', 12, 0.5], ['flute', 0, 0.6]], acc: 'harp', bass: 'waltz', pad: 'strings', perc: 'light' },
    ],
  },
  // easter battle 1 (original): "Bunny Hop" - bouncy C major, marimba then flute and brass
  eHop: {
    vol: 1.05, bpm: 138, beats: 4, root: 60,
    themes: {
      A: { bars: [[0, 'M'], [0, 'M'], [5, 'M'], [7, 'M'], [0, 'M'], [9, 'm'], [5, 'M'], [7, 'd7']],
        mel: mel('12:2 r:2 12:2 14:2 16:4 12:4  19:2 r:2 19:2 16:2 12:8  17:2 r:2 17:2 21:2 24:4 21:4  19:4 17:4 14:4 11:4  12:2 r:2 12:2 14:2 16:4 19:4  21:2 r:2 21:2 19:2 16:8  17:4 21:4 19:4 17:4  14:4 16:4 19:8') },
      B: { bars: [[5, 'M'], [0, 'M'], [5, 'M'], [7, 'M'], [9, 'm'], [4, 'm'], [5, 'M'], [7, 'M']],
        mel: mel('21:4 24:4 21:4 17:4  19:4 16:4 12:8  17:2 19:2 21:2 22:2 24:4 21:4  19:12 r:4  21:2 r:2 21:2 24:2 28:4 24:4  23:4 19:4 16:8  17:4 21:4 24:4 21:4  19:4 23:4 26:8') },
    },
    form: [
      { th: 'A', lead: [['marimba', 0, 0.9]], acc: 'pizz', bass: 'march', pad: null, perc: 'light' },
      { th: 'A', lead: [['flute', 12, 0.8], ['marimba', 0, 0.4]], acc: 'alberti', accI: 'marimba', bass: 'march', pad: 'strings', perc: 'timp' },
      { th: 'B', lead: [['strings', 12, 0.85], ['glock', 24, 0.3]], acc: 'harp', bass: 'long', pad: null, perc: 'light' },
      { th: 'A', lead: [['brass', 0, 0.8], ['flute', 12, 0.5]], acc: 'stabs', bass: 'march', pad: 'strings', perc: 'action' },
    ],
  },
  // easter battle 2 (original): "Egg Hunt" - a quick G-major dance in 3, flute, fiddle and oboe
  eGarden: {
    vol: 1.4, bpm: 168, beats: 3, root: 55,
    themes: {
      A: { bars: [[0, 'M'], [0, 'M'], [7, 'M'], [7, 'M'], [5, 'M'], [0, 'M'], [2, 'm'], [7, 'M']],
        mel: mel('12:2 14:2 16:4 19:4  16:4 12:4 7:4  11:2 12:2 14:4 19:4  14:8 r:4  17:2 16:2 14:4 21:4  19:4 16:4 12:4  14:2 16:2 17:4 14:4  11:8 r:4') },
      B: { bars: [[9, 'm'], [5, 'M'], [0, 'M'], [7, 'M'], [9, 'm'], [5, 'M'], [7, 'M'], [0, 'M']],
        mel: mel('21:4 24:4 28:4  24:6 21:2 17:4  19:4 24:4 28:4  26:8 r:4  24:2 26:2 28:4 24:4  21:4 17:4 21:4  23:4 26:4 23:4  24:8 r:4') },
    },
    form: [
      { th: 'A', lead: [['flute', 12, 0.85]], acc: 'waltz', accI: 'pizz', bass: 'waltz', pad: null, perc: 'light' },
      { th: 'A', lead: [['violin', 12, 0.8], ['glock', 24, 0.25]], acc: 'waltz', accI: 'marimba', bass: 'waltz', pad: 'strings', perc: 'light' },
      { th: 'B', lead: [['oboe', 12, 0.8]], acc: 'harp', bass: 'waltz', pad: null, perc: 'timp' },
      { th: 'A', lead: [['flute', 12, 0.7], ['brass', 0, 0.5]], acc: 'waltz', accI: 'pizz', bass: 'waltz', pad: 'choir', perc: 'timp' },
    ],
  },
  // summer menu (original): "Sunset Beach" - laid-back C major sevenths, steel pan over offbeat guitar
  sMenu: {
    vol: 2.7, bpm: 96, beats: 4, root: 60,
    themes: {
      A: { bars: [[0, 'M7'], [9, 'm7'], [5, 'M7'], [7, 'd7'], [0, 'M7'], [9, 'm7'], [2, 'm7'], [7, 'd7']],
        mel: mel('16:4 14:2 12:2 14:8  16:2 19:2 21:4 19:8  17:4 16:2 14:2 12:4 9:4  11:12 r:4  16:4 14:2 12:2 14:4 16:4  19:2 21:2 24:4 21:8  17:4 21:4 17:4 14:4  14:12 r:4') },
      B: { bars: [[5, 'M7'], [4, 'm7'], [2, 'm7'], [7, 'd7'], [5, 'M7'], [4, 'm7'], [2, 'm7'], [0, 'M7']],
        mel: mel('21:4 19:4 17:4 16:4  19:6 16:2 11:8  17:4 14:4 12:4 9:4  11:4 14:4 19:8  21:2 24:2 26:4 24:4 21:4  23:4 19:4 16:8  17:2 16:2 14:4 17:4 14:4  12:16') },
    },
    form: [
      { th: 'A', lead: [['steel', 0, 0.85]], acc: 'skank', bass: 'march', bassI: 'pluck', pad: null, perc: 'light' },
      { th: 'A', lead: [['marimba', 12, 0.7], ['steel', 0, 0.5]], acc: 'skank', bass: 'march', bassI: 'pluck', pad: 'strings', perc: 'light' },
      { th: 'B', lead: [['flute', 12, 0.75]], acc: 'harp', accI: 'pluck', bass: 'long', pad: null, perc: 'light' },
      { th: 'A', lead: [['steel', 12, 0.7], ['strings', 0, 0.4]], acc: 'skank', bass: 'march', bassI: 'pluck', pad: 'strings', perc: 'light' },
    ],
  },
  // summer battle 1 (original): "Surf's Up" - sunny D major, steel pans, brass hits, beach percussion
  sSurf: {
    vol: 1.4, bpm: 150, beats: 4, root: 62,
    themes: {
      A: { bars: [[0, 'M'], [5, 'M'], [7, 'M'], [5, 'M'], [0, 'M'], [5, 'M'], [7, 'M'], [0, 'M']],
        mel: mel('12:2 12:2 14:2 16:2 19:4 16:4  17:2 17:2 16:2 14:2 12:4 9:4  11:2 11:2 12:2 14:2 19:4 14:4  17:8 21:8  12:2 12:2 14:2 16:2 19:4 21:4  24:2 21:2 19:2 17:2 21:4 17:4  19:2 17:2 16:2 14:2 11:4 14:4  12:12 r:4') },
      B: { bars: [[9, 'm'], [5, 'M'], [0, 'M'], [7, 'M'], [9, 'm'], [5, 'M'], [2, 'm'], [7, 'M']],
        mel: mel('21:4 24:4 28:4 24:4  21:4 17:4 21:8  19:4 24:4 28:4 31:4  26:12 r:4  28:2 26:2 24:4 21:4 24:4  29:4 24:4 21:8  26:2 24:2 21:4 17:4 14:4  19:16') },
    },
    form: [
      { th: 'A', lead: [['steel', 0, 0.9]], acc: 'skank', bass: 'eighths', bassI: 'pluck', pad: null, perc: 'action' },
      { th: 'A', lead: [['brass', 0, 0.8], ['steel', 12, 0.4]], acc: 'stabs', bass: 'eighths', bassI: 'pluck', pad: null, perc: 'action' },
      { th: 'B', lead: [['marimba', 0, 0.85], ['flute', 12, 0.5]], acc: 'skank', bass: 'march', bassI: 'pluck', pad: 'strings', perc: 'light' },
      { th: 'A', lead: [['steel', 0, 0.85], ['brass', -12, 0.5]], acc: 'skank', bass: 'eighths', bassI: 'pluck', pad: 'horns', perc: 'action' },
    ],
  },
  // summer battle 2 (original): "Tiki Torch" - A-minor island groove, marimba and flute over hand drums
  sTiki: {
    vol: 1.15, bpm: 132, beats: 4, root: 57,
    themes: {
      A: { bars: [[0, 'm'], [0, 'm'], [5, 'm'], [7, 'M'], [0, 'm'], [8, 'M'], [5, 'm'], [7, 'd7']],
        mel: mel('12:3 10:3 12:2 15:4 12:4  10:2 12:2 7:4 r:8  8:3 10:3 12:2 17:4 15:4  14:8 11:8  12:3 10:3 12:2 15:4 19:4  20:3 19:3 15:2 12:8  17:4 15:4 14:4 12:4  11:12 r:4') },
      B: { bars: [[8, 'M'], [3, 'M'], [10, 'M'], [7, 'M'], [8, 'M'], [3, 'M'], [5, 'm'], [7, 'M']],
        mel: mel('20:4 24:4 27:4 24:4  22:6 19:2 15:8  22:4 26:4 29:4 26:4  23:12 r:4  24:3 22:3 20:2 24:4 27:4  26:3 22:3 19:2 15:8  17:4 20:4 24:4 20:4  19:16') },
    },
    form: [
      { th: 'A', lead: [['marimba', 12, 0.9]], acc: 'skank', bass: 'march', bassI: 'pluck', pad: null, perc: 'taiko' },
      { th: 'A', lead: [['flute', 12, 0.8], ['marimba', 0, 0.4]], acc: 'skank', bass: 'march', bassI: 'pluck', pad: 'choir', perc: 'taiko' },
      { th: 'B', lead: [['steel', 0, 0.85]], acc: 'harp', accI: 'marimba', bass: 'long', pad: 'strings', perc: 'timp' },
      { th: 'A', lead: [['brass', 0, 0.8], ['marimba', 12, 0.5]], acc: 'stabs', bass: 'eighths', pad: 'choir', perc: 'action' },
    ],
  },
  // autumn menu (original): "Falling Leaves" - a cosy A-minor waltz, guitar, oboe and fiddle
  aMenu: {
    vol: 1.25, bpm: 88, beats: 3, root: 57,
    themes: {
      A: { bars: [[0, 'm'], [-2, 'M'], [-4, 'M'], [-5, 'M'], [0, 'm'], [-2, 'M'], [5, 'm'], [7, 'M']],
        mel: mel('12:4 15:4 14:4  14:6 12:2 10:4  8:4 12:4 15:4  14:8 r:4  12:4 15:4 19:4  17:6 15:2 14:4  17:4 15:4 12:4  11:8 r:4') },
      B: { bars: [[3, 'M'], [-2, 'M'], [5, 'm'], [0, 'm'], [3, 'M'], [-2, 'M'], [-4, 'M'], [-5, 'M']],
        mel: mel('15:4 19:4 22:4  22:6 19:2 17:4  17:4 20:4 24:4  24:8 r:4  22:4 19:4 15:4  17:6 14:2 10:4  12:4 15:4 20:4  19:8 r:4') },
    },
    form: [
      { th: 'A', lead: [['pluck', 12, 0.8]], acc: 'waltz', accI: 'pluck', bass: 'waltz', pad: null, perc: 'none' },
      { th: 'A', lead: [['oboe', 12, 0.75]], acc: 'harp', accI: 'pluck', bass: 'waltz', pad: 'strings', perc: 'light' },
      { th: 'B', lead: [['violin', 12, 0.8]], acc: 'waltz', accI: 'pizz', bass: 'waltz', pad: null, perc: 'light' },
      { th: 'A', lead: [['flute', 12, 0.7], ['pluck', 0, 0.4]], acc: 'harp', accI: 'pluck', bass: 'waltz', pad: 'strings', perc: 'light' },
    ],
  },
  // autumn battle 1 (original): "Harvest Jig" - a fast D-major fiddle reel with guitar and cello
  aReel: {
    vol: 1.55, bpm: 152, beats: 4, root: 62,
    themes: {
      A: { bars: [[0, 'M'], [0, 'M'], [7, 'M'], [7, 'M'], [0, 'M'], [5, 'M'], [7, 'M'], [0, 'M']],
        mel: mel('12:2 14:2 16:2 12:2 19:2 16:2 12:2 16:2  14:2 16:2 17:2 14:2 16:4 12:4  11:2 12:2 14:2 11:2 19:2 14:2 11:2 14:2  12:4 14:4 11:8  12:2 14:2 16:2 12:2 19:2 21:2 24:2 21:2  17:2 21:2 24:2 21:2 17:4 14:4  19:2 17:2 16:2 14:2 11:2 14:2 7:4  12:12 r:4') },
      B: { bars: [[9, 'm'], [5, 'M'], [0, 'M'], [7, 'M'], [9, 'm'], [5, 'M'], [7, 'M'], [0, 'M']],
        mel: mel('21:2 24:2 21:2 16:2 21:4 24:4  24:2 21:2 17:2 21:2 24:8  24:2 19:2 16:2 19:2 24:4 28:4  26:2 23:2 19:2 23:2 26:8  28:2 24:2 21:2 24:2 28:4 24:4  29:2 24:2 21:2 17:2 21:8  26:2 23:2 19:2 23:2 26:4 23:4  24:12 r:4') },
    },
    form: [
      { th: 'A', lead: [['violin', 0, 0.9]], acc: 'alberti', accI: 'pluck', bass: 'eighths', bassI: 'cello', pad: null, perc: 'light' },
      { th: 'A', lead: [['flute', 12, 0.75], ['violin', 0, 0.5]], acc: 'alberti', accI: 'pluck', bass: 'eighths', bassI: 'cello', pad: 'strings', perc: 'timp' },
      { th: 'B', lead: [['violin', 0, 0.85]], acc: 'pizz', bass: 'march', bassI: 'cello', pad: null, perc: 'light' },
      { th: 'A', lead: [['violin', 0, 0.85], ['brass', -12, 0.4]], acc: 'stabs', bass: 'eighths', bassI: 'cello', pad: 'strings', perc: 'action' },
    ],
  },
  // autumn battle 2 (original): "Bonfire Stomp" - a heavy E-minor stomp, fiddle and horns over frame drum
  aStomp: {
    vol: 1.0, bpm: 128, beats: 4, root: 52,
    themes: {
      A: { bars: [[0, 'm'], [0, 'm'], [-4, 'M'], [-2, 'M'], [0, 'm'], [3, 'M'], [-2, 'M'], [7, 'M']],
        mel: mel('7:4 12:4 10:2 12:2 7:4  15:4 14:4 12:8  8:4 12:4 15:4 12:4  14:12 r:4  7:4 12:4 15:4 19:4  19:4 15:4 10:8  14:4 17:4 14:4 10:4  11:12 r:4') },
      B: { bars: [[-4, 'M'], [-2, 'M'], [3, 'M'], [0, 'm'], [-4, 'M'], [-2, 'M'], [7, 'M'], [7, 'M']],
        mel: mel('15:4 20:4 24:4 20:4  22:6 19:2 17:8  19:4 22:4 27:4 22:4  24:12 r:4  20:4 24:4 27:4 24:4  26:6 22:2 17:8  23:4 26:4 30:4 26:4  23:16') },
    },
    form: [
      { th: 'A', lead: [['violin', 12, 0.9]], acc: 'ostinato', bass: 'march', bassI: 'cello', pad: null, perc: 'taiko' },
      { th: 'A', lead: [['horn', 12, 0.8], ['violin', 24, 0.4]], acc: 'ostinato', bass: 'march', pad: 'strings', perc: 'taiko' },
      { th: 'B', lead: [['oboe', 12, 0.8]], acc: 'alberti', accI: 'pluck', bass: 'long', pad: 'choir', perc: 'timp' },
      { th: 'A', lead: [['brass', 12, 0.85], ['violin', 24, 0.5]], acc: 'stabs', bass: 'eighths', pad: 'choir', perc: 'action' },
    ],
  },
  // lunar new year menu (original): "Lantern Festival" - D-major pentatonic, flute over zither arpeggios
  lMenu: {
    vol: 1.4, bpm: 92, beats: 4, root: 62,
    themes: {
      A: { bars: [[0, 'M'], [7, 'M'], [9, 'm'], [4, 'm'], [5, 'M'], [0, 'M'], [2, 'm'], [7, 'M']],
        mel: mel('9:4 7:2 4:2 7:8  2:4 4:2 7:2 14:8  12:4 9:4 7:2 9:2 12:4  16:12 r:4  21:4 19:2 16:2 14:4 12:4  14:4 16:2 19:2 16:8  14:2 12:2 9:4 7:4 9:4  7:12 r:4') },
      B: { bars: [[9, 'm'], [7, 'M'], [5, 'M'], [4, 'm'], [9, 'm'], [7, 'M'], [2, 'm'], [0, 'M']],
        mel: mel('21:4 24:4 21:2 19:2 16:4  19:8 14:8  21:4 19:4 16:4 14:4  16:12 r:4  24:4 26:4 28:2 26:2 24:4  26:8 19:8  21:2 19:2 16:4 14:4 9:4  12:16') },
    },
    form: [
      { th: 'A', lead: [['flute', 12, 0.8]], acc: 'harp', accI: 'pluck', bass: 'long', pad: null, perc: 'light' },
      { th: 'A', lead: [['pluck', 12, 0.8]], acc: 'harp', accI: 'pluck', bass: 'long', pad: 'strings', perc: 'light' },
      { th: 'B', lead: [['strings', 12, 0.8]], acc: 'harp', accI: 'pluck', bass: 'long', pad: null, perc: 'timp' },
      { th: 'A', lead: [['flute', 12, 0.75], ['glock', 24, 0.25]], acc: 'harp', accI: 'pluck', bass: 'long', pad: 'strings', perc: 'light' },
    ],
  },
  // lunar new year battle 1 (original): "Dragon Dance" - A-minor pentatonic drive, flute and brass over big drums
  lDragon: {
    vol: 1.0, bpm: 146, beats: 4, root: 57,
    themes: {
      A: { bars: [[0, 'm'], [0, 'm'], [-2, 'M'], [-2, 'M'], [-4, 'M'], [-2, 'M'], [0, 'm'], [0, 'm']],
        mel: mel('12:2 12:2 15:2 17:2 19:4 17:4  15:2 12:2 10:2 12:2 7:8  10:2 10:2 14:2 17:2 22:4 19:4  17:2 14:2 12:2 10:2 14:8  15:2 15:2 19:2 20:2 24:4 22:4  19:2 17:2 14:2 17:2 22:8  19:2 17:2 15:2 12:2 10:2 12:2 15:2 17:2  12:12 r:4') },
      B: { bars: [[5, 'm'], [3, 'M'], [-2, 'M'], [0, 'm'], [5, 'm'], [3, 'M'], [7, 'M'], [7, 'M']],
        mel: mel('24:4 22:4 20:4 17:4  19:4 22:4 27:8  26:4 22:4 17:4 14:4  15:12 r:4  17:2 20:2 24:2 20:2 29:4 24:4  27:4 22:4 19:8  23:4 26:4 23:4 19:4  19:8 23:8') },
    },
    form: [
      { th: 'A', lead: [['flute', 12, 0.85]], acc: 'ostinato', bass: 'eighths', pad: null, perc: 'taiko' },
      { th: 'A', lead: [['brass', 12, 0.8], ['pluck', 12, 0.4]], acc: 'ostinato', bass: 'eighths', pad: 'horns', perc: 'taiko' },
      { th: 'B', lead: [['strings', 12, 0.85], ['flute', 24, 0.4]], acc: 'harp', accI: 'pluck', bass: 'march', pad: 'choir', perc: 'taiko' },
      { th: 'A', lead: [['brass', 12, 0.85], ['flute', 24, 0.5]], acc: 'stabs', bass: 'eighths', pad: 'choir', perc: 'action' },
    ],
  },
  // lunar new year battle 2 (original): "Firecracker" - a quick D-major pentatonic dance in 3, zither and flute
  lFire: {
    vol: 1.6, bpm: 160, beats: 3, root: 62,
    themes: {
      A: { bars: [[0, 'M'], [0, 'M'], [7, 'M'], [9, 'm'], [5, 'M'], [0, 'M'], [7, 'M'], [0, 'M']],
        mel: mel('12:2 14:2 16:4 19:4  21:4 19:4 16:4  14:2 16:2 19:4 14:4  16:8 r:4  21:2 19:2 17:4 14:4  16:4 12:4 9:4  7:4 11:4 14:4  12:8 r:4') },
      B: { bars: [[9, 'm'], [7, 'M'], [5, 'M'], [7, 'M'], [9, 'm'], [4, 'm'], [7, 'M'], [0, 'M']],
        mel: mel('21:4 24:4 28:4  26:6 23:2 19:4  24:4 21:4 17:4  19:8 r:4  28:2 26:2 24:4 21:4  23:4 19:4 16:4  19:2 21:2 23:4 26:4  24:8 r:4') },
    },
    form: [
      { th: 'A', lead: [['pluck', 12, 0.85]], acc: 'waltz', accI: 'pluck', bass: 'waltz', pad: null, perc: 'light' },
      { th: 'A', lead: [['flute', 12, 0.8], ['pluck', 0, 0.4]], acc: 'waltz', accI: 'marimba', bass: 'waltz', pad: 'strings', perc: 'timp' },
      { th: 'B', lead: [['strings', 12, 0.8]], acc: 'harp', accI: 'pluck', bass: 'waltz', pad: null, perc: 'timp' },
      { th: 'A', lead: [['brass', 0, 0.8], ['flute', 12, 0.5]], acc: 'waltz', accI: 'pluck', bass: 'waltz', pad: 'choir', perc: 'timp' },
    ],
  },
  // arcade menu (original): "Insert Coin" - a C-major chiptune, square leads over 16th arpeggios
  cMenu: {
    vol: 1.3, bpm: 112, beats: 4, root: 60,
    themes: {
      A: { bars: [[0, 'M'], [9, 'm'], [5, 'M'], [7, 'M'], [0, 'M'], [9, 'm'], [5, 'M'], [7, 'd7']],
        mel: mel('12:2 16:2 19:2 24:2 19:2 16:2 12:4  21:2 24:2 28:2 24:2 21:4 16:4  17:2 21:2 24:2 29:2 24:4 21:4  19:4 23:4 26:8  12:2 16:2 19:2 24:2 28:4 24:4  21:2 24:2 28:2 33:2 28:4 24:4  29:2 28:2 26:2 24:2 21:4 17:4  19:12 r:4') },
      B: { bars: [[5, 'M'], [7, 'M'], [4, 'm'], [9, 'm'], [2, 'm'], [7, 'M'], [0, 'M'], [0, 'M']],
        mel: mel('17:4 21:4 24:4 21:4  19:4 23:4 26:8  28:4 23:4 19:4 16:4  21:12 r:4  26:2 24:2 21:2 17:2 14:8  19:2 23:2 26:2 31:2 26:8  24:2 28:2 31:2 36:2 31:4 28:4  24:16') },
    },
    form: [
      { th: 'A', lead: [['chip', -12, 0.8]], acc: 'arp', accI: 'chip', bass: 'march', bassI: 'chipBass', pad: null, perc: 'none' },
      { th: 'A', lead: [['chip', -12, 0.75], ['chip', 0, 0.3]], acc: 'arp', accI: 'chip', bass: 'march', bassI: 'chipBass', pad: null, perc: 'none' },
      { th: 'B', lead: [['chip', -12, 0.8]], acc: 'arp', accI: 'chip', bass: 'long', bassI: 'chipBass', pad: null, perc: 'none' },
      { th: 'A', lead: [['chip', -12, 0.8], ['glock', 0, 0.3]], acc: 'arp', accI: 'chip', bass: 'march', bassI: 'chipBass', pad: null, perc: 'none' },
    ],
  },
  // arcade battle 1 (original): "Boss Stage" - a fast A-minor chiptune with octave-jumping square leads
  cBoss: {
    vol: 1.25, bpm: 160, beats: 4, root: 57,
    themes: {
      A: { bars: [[0, 'm'], [0, 'm'], [-4, 'M'], [-2, 'M'], [0, 'm'], [0, 'm'], [-4, 'M'], [7, 'M']],
        mel: mel('12:2 12:2 24:2 12:2 22:2 12:2 19:2 17:2  15:4 17:2 19:2 15:4 12:4  8:2 8:2 20:2 8:2 19:2 8:2 15:2 12:2  14:4 15:2 17:2 14:4 10:4  12:2 12:2 24:2 12:2 22:2 12:2 19:2 22:2  24:4 22:2 19:2 15:4 19:4  20:2 19:2 17:2 15:2 12:4 15:4  14:4 11:4 7:8') },
      B: { bars: [[5, 'm'], [3, 'M'], [-2, 'M'], [0, 'm'], [5, 'm'], [3, 'M'], [7, 'M'], [7, 'd7']],
        mel: mel('17:4 20:4 24:4 29:4  27:4 22:4 19:8  22:4 26:4 29:4 26:4  24:12 r:4  29:2 27:2 24:2 20:2 17:4 20:4  22:2 19:2 15:2 19:2 22:8  23:4 26:4 31:4 26:4  23:8 19:8') },
    },
    form: [
      { th: 'A', lead: [['chip', 0, 0.85]], acc: 'arp', accI: 'chip', bass: 'eighths', bassI: 'chipBass', pad: null, perc: 'none' },
      { th: 'A', lead: [['chip', 0, 0.8], ['chip', -12, 0.4]], acc: 'arp', accI: 'chip', bass: 'eighths', bassI: 'chipBass', pad: null, perc: 'action' },
      { th: 'B', lead: [['chip', 0, 0.8]], acc: 'arp', accI: 'chip', bass: 'eighths', bassI: 'chipBass', pad: null, perc: 'action' },
      { th: 'A', lead: [['chip', 0, 0.85], ['chip', 12, 0.3]], acc: 'arp', accI: 'chip', bass: 'eighths', bassI: 'chipBass', pad: null, perc: 'action' },
    ],
  },
  // arcade battle 2 (original): "Turbo Level" - a bright D-major racing chiptune
  cTurbo: {
    vol: 1.2, bpm: 150, beats: 4, root: 62,
    themes: {
      A: { bars: [[0, 'M'], [7, 'M'], [9, 'm'], [5, 'M'], [0, 'M'], [7, 'M'], [5, 'M'], [7, 'M']],
        mel: mel('12:2 r:2 12:2 16:2 19:2 r:2 24:4  23:2 r:2 19:2 14:2 11:4 14:4  16:2 r:2 16:2 21:2 24:2 r:2 28:4  24:2 21:2 17:2 21:2 24:8  28:2 r:2 28:2 26:2 24:2 r:2 19:4  23:2 26:2 23:2 19:2 14:8  17:2 21:2 24:2 29:2 28:4 24:4  26:12 r:4') },
      B: { bars: [[5, 'M'], [0, 'M'], [7, 'M'], [9, 'm'], [5, 'M'], [0, 'M'], [7, 'M'], [7, 'M']],
        mel: mel('29:4 24:4 21:4 17:4  19:4 24:4 28:8  26:4 23:4 19:4 23:4  24:12 r:4  29:2 28:2 26:2 24:2 21:4 24:4  28:2 24:2 19:2 16:2 12:8  14:4 19:4 23:4 26:4  31:12 r:4') },
    },
    form: [
      { th: 'A', lead: [['chip', -12, 0.85]], acc: 'arp', accI: 'chip', bass: 'eighths', bassI: 'chipBass', pad: null, perc: 'none' },
      { th: 'A', lead: [['chip', -12, 0.8], ['chip', 0, 0.3]], acc: 'arp', accI: 'chip', bass: 'eighths', bassI: 'chipBass', pad: null, perc: 'action' },
      { th: 'B', lead: [['chip', -12, 0.8]], acc: 'arp', accI: 'chip', bass: 'march', bassI: 'chipBass', pad: null, perc: 'light' },
      { th: 'A', lead: [['chip', -12, 0.85], ['glock', 0, 0.3]], acc: 'arp', accI: 'chip', bass: 'eighths', bassI: 'chipBass', pad: null, perc: 'action' },
    ],
  },
  // christmas character select (original): "Toy Workshop" - a busy D-major march, celesta, glockenspiel, pizzicato
  xLobby: {
    vol: 1.0, bpm: 120, beats: 4, root: 62,
    themes: {
      A: { bars: [[0, 'M'], [9, 'm'], [2, 'm'], [7, 'd7'], [0, 'M'], [9, 'm'], [2, 'm'], [7, 'd7']],
        mel: mel('12:2 14:2 16:2 12:2 19:4 16:4  21:2 19:2 16:2 12:2 16:8  14:2 16:2 17:2 14:2 21:4 17:4  19:4 17:4 14:4 11:4  12:2 14:2 16:2 12:2 19:4 24:4  21:2 24:2 21:2 16:2 21:8  17:2 21:2 19:2 17:2 14:4 17:4  19:12 r:4') },
      B: { bars: [[5, 'M'], [0, 'M'], [5, 'M'], [7, 'M'], [4, 'm'], [9, 'm'], [2, 'm'], [7, 'M']],
        mel: mel('21:4 24:4 21:4 17:4  19:4 16:4 12:8  17:2 21:2 24:2 21:2 17:4 21:4  23:12 r:4  23:4 19:4 16:4 19:4  21:4 24:4 28:8  26:2 24:2 21:2 17:2 14:4 17:4  19:16') },
    },
    form: [
      { th: 'A', lead: [['celesta', 12, 0.6]], acc: 'pizz', bass: 'march', pad: null, perc: 'light' },
      { th: 'A', lead: [['glock', 12, 0.4], ['flute', 12, 0.6]], acc: 'pizz', bass: 'march', pad: 'strings', perc: 'light' },
      { th: 'B', lead: [['strings', 12, 0.8]], acc: 'harp', bass: 'long', pad: null, perc: 'light' },
      { th: 'A', lead: [['brass', 0, 0.7], ['celesta', 12, 0.4]], acc: 'stabs', bass: 'march', pad: 'strings', perc: 'timp' },
    ],
  },
  // halloween character select (original): "Haunted Mansion" - a creeping D-minor waltz, celesta and violin
  hLobby: {
    vol: 1.4, bpm: 132, beats: 3, root: 50,
    themes: {
      A: { bars: [[0, 'm'], [0, 'm'], [-4, 'M'], [-4, 'M'], [5, 'm'], [0, 'm'], [7, 'M'], [7, 'M']],
        mel: mel('12:4 15:4 14:4  12:8 9:4  10:4 14:4 17:4  15:8 r:4  17:4 20:4 19:4  15:4 14:4 12:4  13:4 16:4 19:4  16:8 r:4') },
      B: { bars: [[3, 'M'], [-2, 'M'], [5, 'm'], [0, 'm'], [3, 'M'], [-2, 'M'], [7, 'M'], [0, 'm']],
        mel: mel('15:4 19:4 22:4  22:6 19:2 17:4  17:4 20:4 24:4  24:8 r:4  22:4 19:4 15:4  17:6 14:2 10:4  13:4 16:4 19:4  12:8 r:4') },
    },
    form: [
      { th: 'A', lead: [['celesta', 12, 0.6]], acc: 'waltz', accI: 'pizz', bass: 'waltz', pad: null, perc: 'light' },
      { th: 'A', lead: [['violin', 12, 0.8]], acc: 'waltz', accI: 'pizz', bass: 'waltz', pad: 'choir', perc: 'light' },
      { th: 'B', lead: [['oboe', 12, 0.75]], acc: 'harp', bass: 'waltz', pad: null, perc: 'light' },
      { th: 'A', lead: [['violin', 12, 0.8], ['brass', 0, 0.4]], acc: 'waltz', accI: 'pizz', bass: 'waltz', pad: 'choir', perc: 'timp' },
    ],
  },
  // easter character select (original): "Basket Parade" - a sunny F-major strut, marimba and flute
  eLobby: {
    vol: 1.05, bpm: 116, beats: 4, root: 65,
    themes: {
      A: { bars: [[0, 'M'], [5, 'M'], [0, 'M'], [7, 'M'], [0, 'M'], [5, 'M'], [7, 'M'], [0, 'M']],
        mel: mel('7:4 12:4 16:4 12:4  17:4 14:4 9:8  7:2 9:2 12:2 16:2 19:4 16:4  14:12 r:4  7:4 12:4 16:4 19:4  21:4 17:4 14:8  14:2 16:2 17:2 19:2 23:4 19:4  24:12 r:4') },
      B: { bars: [[9, 'm'], [5, 'M'], [2, 'm'], [7, 'M'], [9, 'm'], [5, 'M'], [7, 'M'], [7, 'M']],
        mel: mel('21:4 24:4 28:4 24:4  21:4 17:4 21:8  21:2 19:2 17:2 14:2 17:4 21:4  19:12 r:4  24:4 21:4 16:4 21:4  24:4 29:4 24:8  23:2 21:2 19:2 23:2 26:4 23:4  19:16') },
    },
    form: [
      { th: 'A', lead: [['marimba', 0, 0.85]], acc: 'pizz', bass: 'march', pad: null, perc: 'light' },
      { th: 'A', lead: [['flute', 0, 0.75], ['marimba', -12, 0.4]], acc: 'alberti', accI: 'marimba', bass: 'march', pad: 'strings', perc: 'light' },
      { th: 'B', lead: [['strings', 0, 0.8], ['glock', 12, 0.3]], acc: 'harp', bass: 'long', pad: null, perc: 'light' },
      { th: 'A', lead: [['flute', 0, 0.7], ['marimba', 0, 0.45]], acc: 'pizz', bass: 'march', pad: 'strings', perc: 'light' },
    ],
  },
  // summer character select (original): "Boardwalk" - breezy D-major sevenths, steel pan over offbeat guitar
  sLobby: {
    vol: 2.4, bpm: 104, beats: 4, root: 62,
    themes: {
      A: { bars: [[0, 'M7'], [5, 'M7'], [0, 'M7'], [7, 'd7'], [0, 'M7'], [5, 'M7'], [2, 'm7'], [7, 'd7']],
        mel: mel('16:2 19:2 21:2 19:2 16:4 12:4  14:2 17:2 21:2 17:2 16:8  16:2 19:2 23:2 19:2 16:4 14:4  11:12 r:4  16:2 19:2 21:2 24:2 23:4 19:4  21:2 24:2 26:2 24:2 21:8  17:4 21:4 19:4 17:4  14:12 r:4') },
      B: { bars: [[9, 'm7'], [2, 'm7'], [7, 'd7'], [0, 'M7'], [9, 'm7'], [2, 'm7'], [7, 'd7'], [0, 'M7']],
        mel: mel('21:4 24:4 28:4 24:4  26:6 21:2 17:8  19:4 23:4 26:4 23:4  24:12 r:4  28:2 26:2 24:4 21:4 24:4  26:4 21:4 17:8  23:2 21:2 19:4 17:4 14:4  12:16') },
    },
    form: [
      { th: 'A', lead: [['steel', 0, 0.85]], acc: 'skank', bass: 'march', bassI: 'pluck', pad: null, perc: 'light' },
      { th: 'A', lead: [['marimba', 0, 0.75], ['steel', -12, 0.4]], acc: 'skank', bass: 'march', bassI: 'pluck', pad: 'strings', perc: 'light' },
      { th: 'B', lead: [['flute', 0, 0.75]], acc: 'harp', accI: 'pluck', bass: 'long', pad: null, perc: 'light' },
      { th: 'A', lead: [['steel', 0, 0.8], ['strings', -12, 0.35]], acc: 'skank', bass: 'march', bassI: 'pluck', pad: 'strings', perc: 'light' },
    ],
  },
  // autumn character select (original): "Cider Market" - a lilting G-major dance in 3, guitar and fiddle
  aLobby: {
    vol: 1.6, bpm: 120, beats: 3, root: 55,
    themes: {
      A: { bars: [[0, 'M'], [5, 'M'], [0, 'M'], [7, 'M'], [0, 'M'], [5, 'M'], [7, 'M'], [0, 'M']],
        mel: mel('12:4 16:4 19:4  17:6 16:2 14:4  12:4 16:4 19:4  14:8 r:4  16:4 19:4 24:4  21:6 19:2 17:4  14:4 17:4 23:4  24:8 r:4') },
      B: { bars: [[9, 'm'], [5, 'M'], [0, 'M'], [7, 'M'], [4, 'm'], [5, 'M'], [7, 'M'], [7, 'M']],
        mel: mel('21:4 24:4 28:4  24:6 21:2 17:4  19:4 24:4 28:4  26:8 r:4  23:4 28:4 31:4  29:6 26:2 24:4  23:4 26:4 30:4  26:8 r:4') },
    },
    form: [
      { th: 'A', lead: [['pluck', 12, 0.8]], acc: 'waltz', accI: 'pluck', bass: 'waltz', pad: null, perc: 'light' },
      { th: 'A', lead: [['violin', 12, 0.8]], acc: 'waltz', accI: 'pluck', bass: 'waltz', pad: 'strings', perc: 'light' },
      { th: 'B', lead: [['oboe', 0, 0.75]], acc: 'harp', accI: 'pluck', bass: 'waltz', pad: null, perc: 'light' },
      { th: 'A', lead: [['flute', 12, 0.7], ['pluck', 0, 0.4]], acc: 'waltz', accI: 'pluck', bass: 'waltz', pad: 'strings', perc: 'light' },
    ],
  },
  // lunar new year character select (original): "Paper Lanterns" - a graceful A-minor pentatonic tune, zither and flute
  lLobby: {
    vol: 1.2, bpm: 108, beats: 4, root: 57,
    themes: {
      A: { bars: [[0, 'm'], [-4, 'M'], [-2, 'M'], [0, 'm'], [0, 'm'], [-4, 'M'], [7, 'm'], [0, 'm']],
        mel: mel('12:4 15:4 17:2 15:2 12:4  8:4 12:4 15:8  10:4 14:4 17:2 14:2 10:4  12:12 r:4  15:4 17:4 19:2 22:2 24:4  20:4 19:2 15:2 12:8  14:4 19:4 17:4 14:4  12:12 r:4') },
      B: { bars: [[5, 'm'], [3, 'M'], [-2, 'M'], [0, 'm'], [5, 'm'], [3, 'M'], [7, 'm'], [0, 'm']],
        mel: mel('17:4 20:4 24:4 22:4  19:4 22:4 27:8  22:4 26:4 29:4 26:4  24:12 r:4  29:4 27:4 24:2 20:2 17:4  19:4 15:4 22:8  19:2 22:2 24:4 26:4 22:4  24:16') },
    },
    form: [
      { th: 'A', lead: [['pluck', 12, 0.8]], acc: 'harp', accI: 'pluck', bass: 'long', pad: null, perc: 'light' },
      { th: 'A', lead: [['flute', 12, 0.8]], acc: 'harp', accI: 'pluck', bass: 'long', pad: 'strings', perc: 'light' },
      { th: 'B', lead: [['strings', 12, 0.8]], acc: 'harp', accI: 'pluck', bass: 'long', pad: null, perc: 'light' },
      { th: 'A', lead: [['flute', 12, 0.75], ['glock', 24, 0.25]], acc: 'harp', accI: 'pluck', bass: 'long', pad: 'strings', perc: 'light' },
    ],
  },
  // arcade character select (original): "Player Select" - a bouncy C-major chiptune
  cLobby: {
    vol: 1.33, bpm: 128, beats: 4, root: 60,
    themes: {
      A: { bars: [[0, 'M'], [0, 'M'], [5, 'M'], [7, 'M'], [9, 'm'], [5, 'M'], [7, 'M'], [7, 'd7']],
        mel: mel('24:2 r:2 24:2 28:2 31:4 28:4  26:2 24:2 21:2 24:2 19:8  21:2 r:2 21:2 24:2 29:4 24:4  26:4 23:4 19:8  28:2 r:2 28:2 31:2 33:4 28:4  29:2 28:2 24:2 21:2 24:8  23:2 26:2 31:2 26:2 23:4 26:4  31:12 r:4') },
      B: { bars: [[5, 'M'], [7, 'M'], [4, 'm'], [9, 'm'], [5, 'M'], [7, 'M'], [0, 'M'], [0, 'M']],
        mel: mel('29:4 28:4 26:4 24:4  26:4 23:4 19:8  28:4 26:4 23:4 19:4  21:12 r:4  29:2 33:2 36:2 33:2 29:4 24:4  31:2 35:2 38:2 35:2 31:4 26:4  28:2 31:2 36:2 31:2 28:4 24:4  24:16') },
    },
    form: [
      { th: 'A', lead: [['chip', -12, 0.8]], acc: 'arp', accI: 'chip', bass: 'march', bassI: 'chipBass', pad: null, perc: 'none' },
      { th: 'A', lead: [['chip', -12, 0.75], ['chip', -24, 0.35]], acc: 'arp', accI: 'chip', bass: 'march', bassI: 'chipBass', pad: null, perc: 'none' },
      { th: 'B', lead: [['chip', -12, 0.8]], acc: 'arp', accI: 'chip', bass: 'long', bassI: 'chipBass', pad: null, perc: 'none' },
      { th: 'A', lead: [['chip', -12, 0.8], ['glock', -12, 0.3]], acc: 'arp', accI: 'chip', bass: 'march', bassI: 'chipBass', pad: null, perc: 'none' },
    ],
  },
};

// Music styles: each swaps the menu theme and the four arena tracks, and adds its own percussion
// layer over every track (event tracks - lobby, match point, sudden death, podium - included).
export const MUSIC_STYLES = {
  original: { label: 'Original' },
  christmas: { label: '🎄 Christmas', menu: 'xmas', lobby: 'xLobby', moon: 'xmasGod', twin: 'xmasGod', ice: 'xmasDeck', asteroid: 'xmasDeck' },
  halloween: { label: '🎃 Halloween', menu: 'spooky', lobby: 'hLobby', moon: 'hRush', asteroid: 'hRush', ice: 'hReel', twin: 'hReel' },
  easter: { label: '🐣 Easter', menu: 'eMenu', lobby: 'eLobby', moon: 'eHop', asteroid: 'eHop', ice: 'eGarden', twin: 'eGarden' },
  summer: { label: '☀️ Summer', menu: 'sMenu', lobby: 'sLobby', moon: 'sSurf', ice: 'sSurf', twin: 'sTiki', asteroid: 'sTiki' },
  autumn: { label: '🍂 Autumn', menu: 'aMenu', lobby: 'aLobby', moon: 'aReel', twin: 'aReel', ice: 'aStomp', asteroid: 'aStomp' },
  lunar: { label: '🏮 Lunar New Year', menu: 'lMenu', lobby: 'lLobby', moon: 'lDragon', asteroid: 'lDragon', ice: 'lFire', twin: 'lFire' },
  arcade: { label: '🕹️ Arcade', menu: 'cMenu', lobby: 'cLobby', moon: 'cBoss', asteroid: 'cBoss', ice: 'cTurbo', twin: 'cTurbo' },
};
const NON_BATTLE = new Set(['menu', 'lobby', 'victory', 'defeat', ...Object.values(MUSIC_STYLES).flatMap((x) => [x.menu, x.lobby]).filter(Boolean)]);
// every battle track, for Settings -> Match music (play one favourite in every match)
export const BATTLE_TRACKS = [
  ['moon', 'Moon Classic', 'original'], ['ice', 'Ice Comet', 'original'], ['twin', 'Twin Moons', 'original'], ['asteroid', 'Asteroid Alley', 'original'],
  ['xmasGod', 'God Rest Ye Merry', 'christmas'], ['xmasDeck', 'Deck the Halls', 'christmas'],
  ['hRush', 'Grave Rush', 'halloween'], ['hReel', "Witch's Reel", 'halloween'],
  ['eHop', 'Bunny Hop', 'easter'], ['eGarden', 'Egg Hunt', 'easter'],
  ['sSurf', "Surf's Up", 'summer'], ['sTiki', 'Tiki Torch', 'summer'],
  ['aReel', 'Harvest Jig', 'autumn'], ['aStomp', 'Bonfire Stomp', 'autumn'],
  ['lDragon', 'Dragon Dance', 'lunar'], ['lFire', 'Firecracker', 'lunar'],
  ['cBoss', 'Boss Stage', 'arcade'], ['cTurbo', 'Turbo Level', 'arcade'],
];
// Settings -> Match music, grouped by style and named by where each track normally plays
export const TRACK_GROUPS = Object.entries(MUSIC_STYLES).map(([st, x]) => {
  const fights = BATTLE_TRACKS.filter((t) => t[2] === st);
  return { style: st, label: x.label, tracks: [[x.menu || 'menu', 'Menu'], [x.lobby || 'lobby', 'Lobby'],
    ...fights.map(([id], i) => [id, fights.length > 1 ? `In-game ${i + 1}` : 'In-game'])] };
});
// which style's percussion layer belongs to a track (a favourite track keeps its own colour)
const TRACK_STYLE = Object.fromEntries([...BATTLE_TRACKS.map(([id, , st]) => [id, st]),
  ...Object.entries(MUSIC_STYLES).flatMap(([st, x]) => [x.menu, x.lobby].filter(Boolean).map((id) => [id, st]))]);

export class Music {
  constructor(audio) { this.a = audio; this.track = null; this.intensity = 0; this.theme = 'original'; this.casual = true; }
  get I() { return this.a.I; }

  play(name, out) {
    // music style: replaces the menu theme and arena tracks, and layers its percussion over every track
    const style = MUSIC_STYLES[this.theme];
    if (name[0] === '=') name = name.slice(1); // '=id': this exact track (the player's favourite), no style mapping
    else if (style?.[name] && name !== 'label') name = style[name];
    const sc = SCORE[name] || SCORE.moon;
    const spb = sc.beats * 4;
    // flatten the form into a timeline of sections
    let at = 0; const tl = [];
    for (const [idx, sec] of sc.form.entries()) { const th = sc.themes[sec.th]; const len = th.bars.length * spb; tl.push({ ...sec, theme: th, at, len, idx }); at += len; }
    const lv = this.a.ctx.createGain(); lv.gain.value = sc.vol || 1; lv.connect(out); // per-score levelling
    const battle = !NON_BATTLE.has(name); // in-match tracks get the drum kit + driving bass
    const layer = TRACK_STYLE[name] || this.theme; // percussion colour (sleigh bells, gongs, ...)
    this.track = { name, sc, spb, tl, total: at, step: 0, next: this.a.ctx.currentTime + 0.15, out: lv, battle, layer };
  }
  stop() { this.track = null; }

  schedule() {
    const tr = this.track, c = this.a.ctx; if (!tr || !c || c.state !== 'running' || tr.paused) return;
    const now = c.currentTime, s16 = 60 / (tr.sc.bpm * (1 + this.intensity * 0.06)) / 4;
    // Never schedule a note in the past: a note that should already have started comes out clipped,
    // which sounds like crackling. After a stall longer than the queue, skip the missed steps and rejoin in time.
    if (tr.next < now + 0.02) { const miss = Math.ceil((now + 0.05 - tr.next) / s16); tr.step += miss; tr.next += miss * s16; }
    // Background tabs (Brave, Chrome energy saving) can pause page code for seconds at a time:
    // queue 12 s of music whenever the window is hidden or not focused, so those pauses never reach the speakers
    const ahead = document.hidden || (document.hasFocus && !document.hasFocus()) ? 12 : 0.2;
    while (tr.next < now + ahead) { this.step(tr, tr.step, tr.next, s16); tr.step++; tr.next += s16; }
  }

  step(tr, step, t, s16) {
    const I = this.I, out = tr.out, sc = tr.sc, spb = tr.spb, beat4 = sc.beats === 4;
    const pos = step % tr.total; let sec = tr.tl[0]; for (const x of tr.tl) if (pos >= x.at) sec = x;
    const ls = pos - sec.at, bar = Math.floor(ls / spb), st = ls % spb, th = sec.theme;
    const [ro, q] = th.bars[bar], root = sc.root + ro, tri = CH[q] || CH.M;
    const lastBar = bar === th.bars.length - 1, firstStep = ls === 0, K = this.intensity;
    const chord = (o) => tri.map((iv) => root + iv + o);

    // ---------------- melody (one or more instruments in octaves)
    for (const ev of th.mel) if (ev.at === ls) for (const [inst, oct, v] of sec.lead) this.note(inst, sc.root + ev.n + oct, t, ev.len * s16, v, out);

    // ---------------- pads (sustained chord each bar)
    if (st === 0 && sec.pad) {
      const dur = spb * s16;
      if (sec.pad === 'strings') for (const n of chord(0)) I.strings(n, t, dur * 0.95, 0.45, out, { att: 0.35, rel: 0.5 });
      if (sec.pad === 'choir') for (const n of chord(0)) I.choir(n, t, dur * 0.95, 0.35, out, { att: 0.45, rel: 0.6 });
      if (sec.pad === 'horns') for (const n of chord(-12).slice(0, 2)) I.horn(n, t, dur * 0.9, 0.5, out);
    }

    // ---------------- accompaniment
    const acc = sec.acc;
    if (acc === 'ostinato') { // driving spiccato strings
      const pat = [0, 0, 2, 0, 0, 2, 3, 2], tone = [root - 12, root - 12 + tri[1], root - 12 + tri[2], root];
      this.stac(tone[pat[st % 8]], t, st % 4 === 0 ? 0.8 : 0.5, out);
    } else if (acc === 'harp') { // flowing arpeggios, up and back down
      if (st % 2 === 0) { const seq = [0, 1, 2, 3, 4, 5, 4, 3, 2, 1, 2, 3], ext = [...tri, ...tri.map((x) => x + 12), tri[0] + 24], i = seq[(st / 2) % seq.length], n = root + ext[Math.min(i, ext.length - 1)]; if (sec.accI) this.note(sec.accI, n, t, s16 * 3, 0.5, out); else I.harp(n, t, 0.55, out); }
    } else if (acc === 'alberti') { // low-high-mid-high
      if (st % 2 === 0) { const a = [0, 2, 1, 2][(st / 2) % 4]; this.note(sec.accI || 'piano', root - 12 + tri[a] + (a ? 12 : 0), t, s16 * 2, 0.4, out); }
    } else if (acc === 'waltz') { // oom-pah-pah: chord on beats 2 and 3
      if (st === 4 || st === 8) for (const n of chord(0)) this.note(sec.accI || 'piano', n, t, s16 * 3, 0.38, out);
    } else if (acc === 'harpsi') { // baroque broken chords in 16ths
      const pat = [0, 2, 1, 2, 3, 2, 1, 2], ext = [tri[0], tri[1], tri[2], 12], n = root + ext[pat[st % 8]];
      this.harpsi(n, t, st % 4 === 0 ? 0.75 : 0.55, out);
    } else if (acc === 'pizz') {
      if (st % 4 === 0) I.pizz(root + tri[(st / 4) % 3] + (st >= 8 ? 12 : 0), t, 0.7, out);
    } else if (acc === 'skank') { // offbeat guitar chops (island / reggae feel)
      if (st % 4 === 2) for (const n of chord(0)) this.note(sec.accI || 'pluck', n, t, s16 * 1.2, 0.3, out);
    } else if (acc === 'arp') { // chiptune 16th-note arpeggio over two octaves
      const ext = [...tri, ...tri.map((x) => x + 12)], seq = [0, 1, 2, 3, 4, 5, 4, 3];
      this.note(sec.accI || 'chip', root + ext[seq[st % 8]] - (sec.accI === 'chip' || !sec.accI ? 12 : 0), t, s16 * 0.85, st % 4 === 0 ? 0.42 : 0.3, out);
    } else if (acc === 'stabs') { // syncopated brass hits
      if (st === 0 || st === 6 || st === 12) for (const n of chord(-12)) I.brass(n, t, s16 * 1.6, 0.6, out, { att: 0.02, rel: 0.1 });
    }

    // ---------------- bass
    const bn = root - 12 - (root - 12 > 45 ? 12 : 0);
    const bi = sec.bassI || 'contrabass';
    if (sec.bass === 'long' && st === 0) this.note(bi, bn, t, spb * s16 * 0.95, 0.6, out);
    if (sec.bass === 'march' && (st === 0 || st === 8 || (st === 14 && !lastBar))) this.note(bi, st === 8 ? bn + 7 : bn, t, s16 * (st === 14 ? 2 : 6), 0.75, out);
    if (sec.bass === 'eighths' && st % 2 === 0) this.note(bi, bn + (st === 12 && beat4 ? 7 : 0), t, s16 * 1.7, st % 4 === 0 ? 0.75 : 0.55, out);
    if (sec.bass === 'waltz' && st === 0) { I.pizz(bn, t, 0.9, out); this.note('contrabass', bn, t, spb * s16 * 0.9, 0.35, out); }

    // ---------------- battle drums + driving bass (in-match only): the groove builds over the form —
    // the first pass is kick + hats + backbeat, then full kit, and the last pass doubles the hats to 16ths
    // live style switch: the riser/roll was queued by switchStyle(); the new style lands on this bar with a drop
    let dropNow = false;
    if (tr.switchAt !== undefined && step >= tr.switchAt) { this.casual = tr.switchTo; tr.switchAt = undefined; dropNow = true; }
    if (tr.switchAt !== undefined) { // quick build into the switch: a short 16th-note snare roll getting louder
      const k = 1 - (tr.switchAt - step) / Math.max(1, tr.switchAt - tr.switchFrom);
      I.bigSnare(t, 0.12 + 0.3 * k, out);
    }
    if (dropNow) {
      if (!this.casual) { I.subDrop(t, 0.26, out); I.kick(t, 0.4, out); I.clap(t, 0.35, out); for (const n of [root - 12, root - 5, root]) I.brass(n, t + 0.012, s16 * 3, 0.32, out, { att: 0.012, rel: 0.15 }); }
      I.cymbal(t, 0.55, out, 2.4);
    }
    if (!this.casual) this.hype(tr, sec, bar, st, lastBar, firstStep, root, tri, bn, t, s16, out);
    else if (tr.battle) {
      const full = sec.idx > 0, last = sec.idx === tr.tl.length - 1;
      const fill = lastBar && st >= spb - 4; // tom fill into the next section
      if (beat4) {
        if (!fill) {
          const kk = { 0: 1, 3: full ? 0.55 : 0, 8: 0.95, 10: full ? 0.7 : 0, 14: full && bar % 2 ? 0.6 : 0 }[st];
          if (kk) I.kick(t, kk * 0.42, out);
          if (st === 4 || st === 12) I.bigSnare(t, full ? 0.42 : 0.32, out);
          if (full && st === 15 && bar % 2) I.bigSnare(t, 0.12, out); // ghost note
        } else I.tom(t, 0.4, out, [210, 175, 140, 110][st - (spb - 4)]);
      } else {
        if (!fill) {
          const kk = { 0: 1, 6: full ? 0.75 : 0, 8: full && bar % 2 ? 0.55 : 0 }[st];
          if (kk) I.kick(t, kk * 0.42, out);
          if (st === 4 || st === 10) I.bigSnare(t, full ? 0.4 : 0.3, out);
        } else I.tom(t, 0.38, out, [200, 165, 135, 105][st - (spb - 4)]);
      }
      if (!fill && (last ? true : st % 2 === 0)) I.hat(t, (st % 4 === 0 ? 0.75 : st % 2 === 0 ? 0.5 : 0.3) * (full ? 1 : 0.8), out, beat4 && st === 14 && full);
      if (firstStep) I.cymbal(t, 0.55, out, 2);
      // driving low-string eighths under the march/long basslines (4/4 tracks) for weight
      if (beat4 && full && sec.bass !== 'eighths' && st % 2 === 0 && !(st === 0 || st === 8)) this.note('contrabass', bn, t, s16 * 1.5, 0.45, out);
    }

    // ---------------- percussion
    const p = sec.perc;
    if (p === 'taiko' || p === 'action') {
      const hits = beat4 ? { 0: 1, 6: 0.55, 8: 0.9, 11: 0.4, 12: 0.7, 14: 0.45 } : { 0: 1, 4: 0.5, 8: 0.6 };
      if (hits[st] !== undefined) I.taiko(t, hits[st] * 0.75, out, st === 0 ? 95 : 120);
      if (st === 0 && bar % 2 === 0) I.timpani(sc.root - 24 + (root - sc.root) % 12, t, 0.6, out);
    }
    if (p === 'action' && beat4 && (st === 4 || st === 12)) I.snare(t, 0.55, out);
    if (p === 'timp' && (st === 0 || (beat4 && st === 8))) I.timpani(st === 0 ? bn + 12 : bn + 19, t, 0.55, out);
    if (p === 'light' && st === 0 && bar % 2 === 0) I.triangleBell(t, 0.7, out);
    const layer = tr.layer || this.theme;
    // holiday: sleigh bells shaken on the 8ths, accented on the beat, over every track
    if (layer === 'christmas' && st % 2 === 0) I.sleigh(t, (st % 4 === 0 ? 0.75 : 0.42) * (sc.beats === 3 ? 0.8 : 1), out);
    // halloween: a church bell tolls every other bar, bone-rattle woodblocks between the beats
    if (layer === 'halloween') {
      if (st === 0 && bar % 2 === 0) I.toll(bn + 24, t, 0.55, out);
      if (st % 4 === 2) I.woodblock(t, 0.16, out, 1500 + (st % 8) * 60);
    }
    // easter: songbirds answering each other, a soft shaker between the beats
    if (layer === 'easter') {
      if (bar % 2 === 1 && st === 2) I.chirp(t, 0.7, out, 2700);
      if (bar % 4 === 3 && st === spb - 6) I.chirp(t, 0.55, out, 3400);
      if (st % 4 === 2) I.shaker(t, 0.38, out);
    }
    // summer: shaker 16ths, a son clave (4/4) and conga slaps
    if (layer === 'summer') {
      I.shaker(t, st % 4 === 0 ? 0.5 : 0.26, out);
      if (beat4 && (bar % 2 === 0 ? [0, 6, 12] : [4, 8]).includes(st)) I.woodblock(t, 0.3, out, 2400);
      if (st % 8 === 6) I.tom(t, 0.2, out, 330); else if (st % 8 === 7) I.tom(t, 0.14, out, 260);
    }
    // autumn: a bodhran frame drum and a tambourine on the backbeat
    if (layer === 'autumn') {
      if (st % 4 === 0) I.tom(t, 0.3, out, 92); else if (st % 4 === 3) I.tom(t, 0.13, out, 110);
      if (beat4 ? (st === 4 || st === 12) : (st === 4 || st === 8)) I.sleigh(t, 0.32, out);
    }
    // lunar new year: a gong at every new section, small cymbals, temple blocks
    if (layer === 'lunar') {
      if (firstStep) I.gong(t, 0.5, out);
      if (st === 0 && bar % 2 === 1) I.cymbal(t, 0.22, out, 0.45);
      if (st % 4 === 0) I.woodblock(t, 0.22, out, st % 8 === 0 ? 880 : 1320);
    }
    // arcade: chiptune noise hats, a noise snare on the backbeat
    if (layer === 'arcade') {
      if (st % 2 === 0) I.chipNoise(t, st % 4 === 0 ? 0.4 : 0.25, out);
      if (beat4 ? (st === 4 || st === 12) : st === 8) I.chipNoise(t, 0.55, out, true);
    }
    // section transitions: timpani roll into a cymbal crash
    if (p !== 'none' && lastBar && st === spb / 2) I.timpRoll(bn + 12, t, s16 * (spb / 2), 0.55, out);
    if (firstStep && p !== 'none' && p !== 'light') I.cymbal(t, 0.45, out, 2.2);

    // ---------------- sudden-death intensity layer
    if (K > 0) {
      if (beat4 ? st % 2 === 1 : st % 4 === 2) I.snare(t, 0.18 * K, out);
      if (st % 4 === 0) I.taiko(t, 0.5 * K, out, 110);
      if (st === 0) { for (const n of chord(0)) I.brass(n, t, s16 * 3, 0.55 * K, out, { att: 0.02 }); if (bar % 2 === 0) I.cymbal(t, 0.4 * K, out, 1.6); }
      if (acc !== 'ostinato' && st % 2 === 0) this.stac(root - 12 + tri[(st / 2) % 3], t, 0.45 * K, out);
    }
  }

  // Called when the Casual switch changes: a quick riser + snare roll, then the new style drops in on the
  // next beat (at least 2 sixteenths away, so there's always a tiny build-up) - well under a second.
  switchStyle(casual) {
    const tr = this.track;
    if (!tr || !this.a.ctx) { this.casual = casual; return; }
    if ((tr.switchAt !== undefined ? tr.switchTo : this.casual) === casual) return;
    const at = Math.ceil((tr.step + 2) / 4) * 4;
    tr.switchAt = at; tr.switchFrom = tr.step; tr.switchTo = casual;
    const s16 = 60 / (tr.sc.bpm * (1 + this.intensity * 0.06)) / 4;
    this.I.riser(tr.next, (at - tr.step) * s16, casual ? 0.5 : 0.85, tr.out);
  }

  // ---------------- HYPE mode (Casual music unticked): funk groove + beat drops
  // syncopated kicks, snare + clap backbeat with ghost notes, 16th hats with open offbeats, slap bass,
  // chicken-scratch guitar; the last bar of every section builds (riser + snare roll + cut) into a drop.
  hype(tr, sec, bar, st, lastBar, firstStep, root, tri, bn, t, s16, out) {
    const I = this.I, spb = tr.spb, beat4 = spb === 16, first = sec.idx === 0;
    const half = spb / 2, build = lastBar && st >= half, cut = lastBar && st >= spb - 2; // silence right before the drop
    // the drop: everything slams in on the first step of each section
    if (firstStep && !(first && tr.step < spb)) {
      I.subDrop(t, 0.26, out); I.kick(t, 0.4, out); I.cymbal(t, 0.55, out, 2.4); I.clap(t, 0.35, out);
      for (const n of [root - 12, root - 5, root]) I.brass(n, t + 0.012, s16 * 3, 0.32, out, { att: 0.012, rel: 0.15 });
    }
    if (lastBar && st === 0) I.riser(t, s16 * (spb - 1), 0.8, out);
    if (cut) return;
    if (build) { // accelerating snare roll: 8ths, then 16ths, getting louder
      const k = (st - half) / half;
      if (k > 0.5 || st % 2 === 0) I.bigSnare(t, 0.12 + 0.3 * k, out);
      if (st % 4 === 0) I.kick(t, 0.35, out);
      return;
    }
    const groove = first ? 0.75 : 1;
    // kick: funky syncopation (4/4) or a bouncing pattern in 3
    const K = beat4 ? { 0: 1, 3: 0.6, 6: 0.75, 8: 0.9, 10: 0.55, 11: 0.65, 14: bar % 2 ? 0.6 : 0 } : { 0: 1, 3: 0.55, 6: 0.85, 9: 0.6 };
    if (K[st]) I.kick(t, K[st] * 0.45 * groove, out);
    // backbeat: snare + clap, ghost notes around it
    const back = beat4 ? (st === 4 || st === 12) : (st === 4 || st === 10);
    if (back) { I.bigSnare(t, 0.4 * groove, out); I.clap(t, 0.35 * groove, out); }
    const ghosts = beat4 ? [7, 9, 15] : [7, 11];
    if (!first && ghosts.includes(st)) I.bigSnare(t, 0.09, out);
    // hats: 16ths, accented on the 'and', open on the offbeat 8ths
    const off8 = st % 4 === 2;
    I.hat(t, (off8 ? 0.85 : st % 2 ? 0.35 : 0.55) * groove, out, off8 && !first && st % 8 === 6);
    // slap bass: root / octave pops / 7th / 5th in a syncopated 16th line
    const BL = beat4 ? { 0: 0, 3: 12, 4: 0, 6: 10, 7: 12, 10: 7, 11: 12, 14: 10 } : { 0: 0, 3: 12, 4: 0, 6: 7, 8: 10, 9: 12 };
    if (BL[st] !== undefined) I.funkBass(bn + BL[st], t, (st === 0 ? 0.85 : BL[st] === 12 ? 0.7 : 0.6) * groove, out, s16 * (st === 0 ? 1.6 : 0.9));
    // chicken-scratch guitar on the offbeats (from the second pass)
    if (!first && (off8 || st === 7 || st === 15)) I.chick(tri.map((iv) => root + iv + 12), t, off8 ? 0.8 : 0.5, out);
  }

  // instrument dispatcher for melodic lines
  note(inst, n, t, dur, v, out) {
    const I = this.I;
    switch (inst) {
      case 'piano': return I.piano(n, t, v, out, dur);
      case 'celesta': return I.celesta(n, t, v, out);
      case 'glock': return I.glock(n, t, v, out);
      case 'harp': return I.harp(n, t, v, out);
      case 'pizz': return I.pizz(n, t, v, out);
      case 'flute': return I.flute(n, t, dur * 0.95, v, out);
      case 'strings': return I.strings(n, t, dur * 0.95, v, out, { att: Math.min(0.12, dur * 0.3), rel: 0.25 });
      case 'violin': return this.violin(n, t, dur, v, out);
      case 'oboe': return this.oboe(n, t, dur, v, out);
      case 'horn': return I.horn(n, t, dur * 0.95, v, out);
      case 'brass': return I.brass(n, t, dur * 0.92, v, out);
      case 'choir': return I.choir(n, t, dur * 0.95, v, out, { att: 0.12, rel: 0.4 });
      case 'cello': return this.cello(n, t, dur, v, out);
      case 'contrabass': return this.contrabass(n, t, dur, v, out);
      case 'marimba': return I.marimba(n, t, v, out);
      case 'steel': return I.steel(n, t, v, out);
      case 'pluck': return I.pluck(n, t, v, out, dur);
      case 'chip': return I.chip(n, t, dur * 0.9, v, out);
      case 'chipBass': return I.chipBass(n, t, dur * 0.9, v, out);
    }
  }

  // ---- extra voices specific to the score
  stac(n, t, v, out) { // spiccato strings
    const I = this.I, f = 440 * Math.pow(2, (n - 69) / 12), lp = I.filt('lowpass', 2600, out, 0.8), g = I.gain(lp, 0);
    const end = I.strike(g, t, 0.006, v * 0.09, 0.13); for (const d of [-7, 6]) I.osc('sawtooth', f, t, end, g, d);
  }
  harpsi(n, t, v, out) {
    const I = this.I, f = 440 * Math.pow(2, (n - 69) / 12), hp = I.filt('highpass', 260, out, 0.7), lp = I.filt('lowpass', 5200, hp, 0.9);
    const g = I.gain(lp, 0), end = I.strike(g, t, 0.002, v * 0.07, Math.max(0.25, 0.9 - (n - 60) * 0.02));
    I.osc('sawtooth', f, t, end, g); I.osc('square', f * 2, t, end, I.gain(g, 0.3));
  }
  violin(n, t, dur, v, out) { // solo string: brighter, more vibrato, quick bow attack
    const I = this.I, f = 440 * Math.pow(2, (n - 69) / 12), bp = I.filt('peaking', 2800, out, 1.2); bp.gain.value = 5;
    const lp = I.filt('lowpass', 6500, bp, 0.6), g = I.gain(lp, 0), end = I.hold(g, t, Math.min(0.06, dur * 0.3), v * 0.085, dur * 0.95, 0.12);
    const o = I.osc('sawtooth', f, t, end, g); I.vibrato([o], t, end, 5.8, 16, 0.12);
  }
  oboe(n, t, dur, v, out) { // reedy, nasal
    const I = this.I, f = 440 * Math.pow(2, (n - 69) / 12), bp = I.filt('bandpass', 1300, out, 1.4), g = I.gain(bp, 0);
    const end = I.hold(g, t, 0.04, v * 0.28, dur * 0.95, 0.1); const o = I.osc('square', f, t, end, g); I.vibrato([o], t, end, 5.2, 9, 0.2);
  }
  cello(n, t, dur, v, out) {
    const I = this.I, f = 440 * Math.pow(2, (n - 69) / 12), lp = I.filt('lowpass', 900 + f * 2, out, 0.8), g = I.gain(lp, 0);
    const end = I.hold(g, t, 0.03, v * 0.16, dur * 0.9, 0.1); const o = I.osc('sawtooth', f, t, end, g); I.vibrato([o], t, end, 5, 6, 0.2);
  }
  contrabass(n, t, dur, v, out) {
    const I = this.I, f = 440 * Math.pow(2, (n - 69) / 12), lp = I.filt('lowpass', 420 + f * 1.5, out, 0.9), g = I.gain(lp, 0);
    const end = I.hold(g, t, 0.04, v * 0.22, dur, 0.15); I.osc('sawtooth', f, t, end, g); I.osc('sine', f, t, end, I.gain(g, 0.8));
  }
}
