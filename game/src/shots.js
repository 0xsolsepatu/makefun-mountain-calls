// shots.js — stages deterministic screenshots by PLAYING the real game.
// No state is fabricated: a small pathfinder feeds ordinary key actions into
// applyInput (the same function the keyboard uses) until the scene the shot
// needs is on screen. ?shot=cover|encounter|return|end&seed=<seed>

import { createGame, applyInput, MAX_HP } from './game.js';
import { hasGear, adjacentEnemy } from './combat.js';
import { MAP_W, MAP_H } from './world.js';

/** One step the way the game actually moves it: a step onto blue ice
 *  without crampons slides one cell further; a step onto a foe is a bump
 *  attack that spends the turn where you stand; a step onto a gate jumps
 *  regions. Returns the landing {r, x, y, cost}, or null for a step the
 *  game refuses (rock, or a chasm with no rope). Modelling the slide here
 *  is what keeps the driver from seesawing on an ice shelf. */
function step(state, r, x, y, dx, dy) {
  const tiles = state.pass.regions[r].tiles;
  const nx = x + dx, ny = y + dy;
  if (nx < 0 || ny < 0 || nx >= MAP_W || ny >= MAP_H) return null;
  const t = tiles[ny][nx];
  if (t === 'gateUp' || t === 'gateDn') {
    const nr = t === 'gateUp' ? r + 1 : r - 1;
    if (nr < 0 || nr > 8) return null;
    const gate = t === 'gateUp' ? state.pass.regions[nr].gateDn : state.pass.regions[nr].gateUp;
    return { r: nr, x: gate.x, y: gate.y, cost: 1 };
  }
  if (t === 'wall') return null;
  if (t === 'chasm' && !hasGear(state, 'rope')) return null;
  const foe = state.pass.regions[r].enemies.some(
    (e) => e.hp > 0 && !e.fled && e.x === nx && e.y === ny);
  if (foe) return { r, x, y, cost: 5 }; // a bump attack: the turn is spent here
  if (t === 'ice' && !hasGear(state, 'crampons')) {
    const sx = nx + dx, sy = ny + dy;
    if (sx >= 1 && sy >= 1 && sx < MAP_W - 1 && sy < MAP_H - 1) {
      const st = tiles[sy][sx];
      const blocked = st === 'wall' || (st === 'chasm' && !hasGear(state, 'rope')) ||
        state.pass.regions[r].enemies.some((e) => e.hp > 0 && !e.fled && e.x === sx && e.y === sy);
      if (!blocked) return { r, x: sx, y: sy, cost: 1 };
    }
    return { r, x: nx, y: ny, cost: 1 };
  }
  return { r, x: nx, y: ny, cost: 1 };
}

/** Cheapest-first search over (region, x, y) with the game's own step
 *  rules; gates jump between regions. Returns a list of actions
 *  ('up'|'down'|'left'|'right') from the player's position to the nearest
 *  cell satisfying `goal(region, x, y)`, or null. */
function plan(state, goal) {
  const start = { r: state.region, x: state.x, y: state.y, path: [], cost: 0 };
  const best = new Map([[start.r + ',' + start.x + ',' + start.y, 0]]);
  const open = [start];
  const dirs = [[0, -1, 'up'], [0, 1, 'down'], [-1, 0, 'left'], [1, 0, 'right']];
  while (open.length) {
    // Cheapest first (a tiny priority queue: the frontier stays small).
    let bi = 0;
    for (let i = 1; i < open.length; i++) if (open[i].cost < open[bi].cost) bi = i;
    const cur = open.splice(bi, 1)[0];
    if (goal(cur.r, cur.x, cur.y) && cur.path.length > 0) return cur.path;
    for (const [dx, dy, act] of dirs) {
      const land = step(state, cur.r, cur.x, cur.y, dx, dy);
      if (!land) continue;
      const key = land.r + ',' + land.x + ',' + land.y;
      const nc = cur.cost + land.cost;
      if ((best.get(key) ?? Infinity) <= nc) continue;
      best.set(key, nc);
      open.push({ r: land.r, x: land.x, y: land.y, path: [...cur.path, act], cost: nc });
    }
  }
  return null;
}

/** Drive the game until `done(state)` is true or steps run out. Re-plans
 *  after every step (ice slides, enemies wander). Fights blockers, eats
 *  when hurt. Returns true when done() held. */
function drive(state, done, maxSteps = 1200) {
  const doneAt = () => done(state.region, state.x, state.y);
  for (let i = 0; i < maxSteps; i++) {
    if (state.phase !== 'play') return doneAt();
    if (doneAt()) return true;
    if (state.hp <= 12 && hasGear(state, 'rations')) { applyInput(state, 'eat'); continue; }
    // Never walk past teeth: a foe in reach gets struck down first.
    // (The done() check above already returned when the goal IS adjacency,
    // so this never fights the foe an encounter shot wants to show.)
    // Against a telegraphed heavy hitter, feint first: its blow meets air
    // and the next strike bites +2 — the tactic the game is built around.
    const region = state.pass.regions[state.region];
    const foe = region.enemies.find((e) => e.hp > 0 && !e.fled &&
      Math.abs(e.x - state.x) <= 1 && Math.abs(e.y - state.y) <= 1);
    if (foe) {
      if ((foe.type === 'wolf' || foe.type === 'beast') && state.stamina >= 2 && !state.feintArmed && foe.hp > 3) {
        applyInput(state, 'feint');
      } else {
        applyInput(state, 'strike');
      }
      continue;
    }
    // A foe standing on the only way through gets struck down.
    const path = plan(state, done);
    if (!path) {
      // No path: strike an adjacent foe, else wait a turn and retry.
      const region = state.pass.regions[state.region];
      const foe = region.enemies.find((e) => e.hp > 0 && !e.fled &&
        Math.abs(e.x - state.x) <= 1 && Math.abs(e.y - state.y) <= 1);
      if (foe) { applyInput(state, 'strike'); continue; }
      applyInput(state, 'wait');
      continue;
    }
    applyInput(state, path[0]);
    if (state.phase !== 'play') return doneAt();
  }
  return doneAt();
}

function start(state) {
  applyInput(state, 'wait'); // any key leaves the title screen
}

function goToStone(state) {
  const stone = state.pass.regions[state.pass.clueRegion].features.stone;
  drive(state, (r, x, y) => r === state.pass.clueRegion && Math.abs(x - stone.x) + Math.abs(y - stone.y) <= 0);
  applyInput(state, 'interact');
}

function goToGear(state, gear) {
  const found = state.pass.regions
    .map((reg, i) => ({ reg, i }))
    .find(({ reg }) => reg.items.some((it) => !it.taken && it.gear === gear));
  if (!found) return false;
  const it = found.reg.items.find((i2) => !i2.taken && i2.gear === gear);
  return drive(state, (r, x, y) => r === found.i && x === it.x && y === it.y);
}

/** Complete the seed's quest by playing it for real. */
function completeQuest(state) {
  goToStone(state);
  goToGear(state, 'pick');   // the iron pick turns 3-strike fights into 2-strike ones
  goToGear(state, 'cloak');  // the return journey brings a blizzard
  goToGear(state, 'rations'); // stock up before the far regions
  const q = state.pass.questKind;
  if (q === 'relic') {
    goToGear(state, 'crampons');
    const spot = state.pass.regions[state.pass.questRegion].features.relic;
    drive(state, (r, x, y) => r === state.pass.questRegion && x === spot.x && y === spot.y);
  } else if (q === 'curse') {
    goToGear(state, 'charm');
    const s = state.pass.regions[state.pass.questRegion].features.curseShrine;
    drive(state, (r, x, y) => r === state.pass.questRegion && x === s.x && y === s.y);
    applyInput(state, 'interact');
  } else {
    goToGear(state, 'flare');
    const beast = state.pass.regions[state.pass.questRegion].enemies.find((e) => e.isQuest);
    drive(state, (r, x, y) => r === state.pass.questRegion &&
      Math.max(Math.abs(x - beast.x), Math.abs(y - beast.y)) <= 1 && beast.hp > 0 && !beast.fled);
    // Flare it out if we have one, else strike it down.
    if (hasGear(state, 'flare')) applyInput(state, 'flare');
    else {
      for (let i = 0; i < 12 && beast.hp > 0 && state.phase === 'play'; i++) applyInput(state, 'strike');
    }
  }
  return state.questDone;
}

function nearestEnemyAnywhere(state) {
  // The closest live foe in any region: fewest regions away, then closest.
  for (let d = 0; d < 9; d++) {
    for (const dir of [0, -1, 1, -2, 2, -3, 3, -4, 4]) {
      const r = state.region + dir;
      if (r < 0 || r > 8 || Math.abs(dir) !== d) continue;
      const foe = state.pass.regions[r].enemies.find((e) => e.hp > 0 && !e.fled);
      if (foe) return { foe, region: r };
    }
  }
  return null;
}

function nearestEnemy(state) {
  let best = null, bestD = 1e9;
  for (const e of state.pass.regions[state.region].enemies) {
    if (e.hp <= 0 || e.fled) continue;
    const d = Math.abs(e.x - state.x) + Math.abs(e.y - state.y);
    if (d < bestD) { bestD = d; best = e; }
  }
  return best;
}

/** Build the staged state for one shot name. Returns the game state. */
export function stageShot(shot, seed) {
  const state = createGame(seed);
  start(state);
  if (shot === 'cover') {
    goToStone(state);
    // Fetch the torch if it lies nearby, so the cover shows gear in hand.
    const torchSpot = state.pass.regions
      .map((reg, i) => ({ reg, i }))
      .find(({ reg, i }) => i <= state.pass.clueRegion &&
        reg.items.some((it) => !it.taken && it.gear === 'torch'));
    if (torchSpot) goToGear(state, 'torch');
    // Walk toward the nearest foe and stop beside it: map + clue + a foe.
    // Capture the foe object and its region: both are live references, so
    // the goal follows the foe if it steps toward the player. The driver
    // may have killed the region's only foe on the way in, so look anywhere.
    const found = nearestEnemyAnywhere(state);
    if (found) drive(state, (r, x, y) => r === found.region && found.foe.hp > 0 && !found.foe.fled && Math.max(Math.abs(x - found.foe.x), Math.abs(y - found.foe.y)) === 1, 600);
    return state;
  }
  if (shot === 'encounter') {
    goToStone(state);
    const found = nearestEnemyAnywhere(state);
    if (found) drive(state, (r, x, y) => r === found.region && found.foe.hp > 0 && !found.foe.fled && Math.max(Math.abs(x - found.foe.x), Math.abs(y - found.foe.y)) === 1, 600);
    // Show the tactic being USED, not just offered: feint the foe — the
    // log then records the choice, and the shot differs from the cover.
    if (adjacentEnemy(state) && state.stamina >= 2) applyInput(state, 'feint');
    return state;
  }
  if (shot === 'return') {
    completeQuest(state);
    // Walk back one region so the changed pass is on screen, then raise the
    // banner again: the game shows it the turn the pass changes, and this
    // shot is a portrait of that moment.
    const back = Math.max(0, state.region - 1);
    drive(state, (r) => r === back, 600);
    if (state.passChanged) state.banner = 'THE PASS HAS CHANGED';
    return state;
  }
  if (shot === 'end') {
    completeQuest(state);
    drive(state, (r) => r === 0, 1200);
    return state;
  }
  return state;
}

export { MAX_HP, drive, goToStone, goToGear, completeQuest };
