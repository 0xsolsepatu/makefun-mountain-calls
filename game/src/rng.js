// rng.js — deterministic seeded random numbers for When the Mountain Calls.
// One seed string drives the whole pass: the same seed always builds the same
// nine regions, the same quest, the same clue and the same gear. Nothing here
// touches the DOM or the clock, so a run can be replayed exactly in Node.

/** FNV-1a hash of a string into a 32-bit unsigned integer. */
export function hashSeed(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Mulberry32: a small fast seeded PRNG. Returns a function yielding [0, 1). */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A named stream of random numbers, so world generation and combat rolls
 *  never steal from each other's sequence. */
export function makeRng(seedText, stream) {
  const next = mulberry32(hashSeed(seedText + '::' + stream));
  return {
    /** Float in [0, 1). */
    f() { return next(); },
    /** Integer in [min, max] inclusive. */
    int(min, max) { return min + Math.floor(next() * (max - min + 1)); },
    /** True with probability p. */
    chance(p) { return next() < p; },
    /** One element of an array, uniformly. */
    pick(arr) { return arr[Math.floor(next() * arr.length)]; },
    /** A shuffled copy of an array (Fisher-Yates). */
    shuffle(arr) {
      const out = arr.slice();
      for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        const t = out[i]; out[i] = out[j]; out[j] = t;
      }
      return out;
    },
  };
}

/** A short readable seed from the clock, for the "new run" key. */
export function randomSeedText() {
  const words = ['hare', 'stone', 'wind', 'pine', 'snow', 'crow', 'fern', 'ash'];
  const n = Math.floor(Math.random() * 10000);
  return words[Math.floor(Math.random() * words.length)] + '-' + n;
}
