// main.js — the browser shell of When the Mountain Calls. Wires the keyboard
// to the game state machine and draws the state on a canvas. No game logic
// lives here: game.js decides, render.js draws, shots.js stages screenshots.

import { createGame, applyInput } from './game.js';
import { draw, CANVAS_W, CANVAS_H } from './render.js';
import { stageShot } from './shots.js';
import { adjacentEnemy } from './combat.js';
import { randomSeedText } from './rng.js';

const params = new URLSearchParams(location.search);
const seed = params.get('seed') || randomSeedText();
const shot = params.get('shot');

const canvas = document.getElementById('game');
canvas.width = CANVAS_W;
canvas.height = CANVAS_H;
const ctx = canvas.getContext('2d');

let state;
if (shot) {
  // Screenshot staging: play the real game until the scene is ready.
  state = stageShot(shot, seed);
  document.title = `When the Mountain Calls — shot ${shot} (seed ${seed})`;
} else {
  state = createGame(seed);
}

draw(ctx, state);
window.__mountain = state;
window.__mountainReady = true;

// 'a' is both "step left" and "strike": it strikes when a foe is adjacent,
// otherwise it steps left. Every other key has one job.
const KEYS = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  w: 'up', s: 'down', d: 'right',
  k: 'up', j: 'down', h: 'left', l: 'right',
  '.': 'wait', ' ': 'wait',
  e: 'interact', E: 'interact',
  f: 'feint', F: 'feint',
  t: 'flare', T: 'flare',
  H: 'eat',
  r: 'restart', R: 'restart',
  n: 'newseed', N: 'newseed',
};

window.addEventListener('keydown', (ev) => {
  if (ev.key === 'a' || ev.key === 'A') {
    ev.preventDefault();
    if (state.phase === 'play' && adjacentEnemy(state)) applyInput(state, 'strike');
    else applyInput(state, 'left');
    draw(ctx, state);
    return;
  }
  const action = KEYS[ev.key];
  if (!action) return;
  ev.preventDefault();
  applyInput(state, action);
  draw(ctx, state);
});
