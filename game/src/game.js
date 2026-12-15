// game.js — the state machine of When the Mountain Calls. One turn at a
// time: move, act, then the mountain answers. No DOM here: the browser shell
// in main.js feeds it keys and render.js draws the state it returns.

import { buildPass, spawnOf, MAP_W, MAP_H } from './world.js';
import { makeRng } from './rng.js';
import { TERRAIN, ENEMIES, GEAR, DEATH_CAUSES } from './data.js';
import { adjacentEnemy, adjacentEnemies, strike, enemyTurn, useFlare, hasGear, strikeDamage } from './combat.js';

export const MAX_HP = 20;
export const MAX_STAMINA = 10;

/** A fresh run for a seed. */
export function createGame(seed) {
  const pass = buildPass(seed);
  const spawn = spawnOf(pass);
  const state = {
    seed, pass,
    phase: 'title', // title | play | dead | won
    region: spawn.region, x: spawn.x, y: spawn.y,
    hp: MAX_HP, stamina: MAX_STAMINA,
    gear: [], questDone: false, clueKnown: false,
    turns: 0, kills: 0, itemsFound: 0,
    visited: new Set([0]),
    log: [],
    braced: false, feintArmed: false, feintActive: false,
    lastHarm: null, deathCause: null,
    passChanged: false, changes: [],
    blizzardTurns: 0,
    rng: makeRng(seed, 'play'),
    banner: null,
  };
  log(state, `Seed ${seed} — ${pass.quest.verb}: ${pass.quest.title}.`);
  log(state, 'Nine regions stand between you and the far side. Press any key.');
  return state;
}

export function log(state, line) {
  state.log.push(line);
  if (state.log.length > 40) state.log.splice(0, state.log.length - 40);
}

/** Vision radius: dark hollows and blizzards shrink it; a torch opens it. */
export function visionRadius(state) {
  const region = state.pass.regions[state.region];
  let r = 9;
  if (region.dark && !hasGear(state, 'torch')) r = 2;
  if (region.dark && hasGear(state, 'torch')) r = 9;
  if (region.blizzard) r -= 2;
  return Math.max(2, r);
}

/** Tiles the player can currently see (radius + line of sight). */
export function visibleTiles(state) {
  const region = state.pass.regions[state.region];
  const r = visionRadius(state);
  const seen = new Set();
  const blocks = (x, y) => {
    if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) return true;
    const t = region.tiles[y][x];
    return t === 'wall' || t === 'pine';
  };
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      if (dx * dx + dy * dy > r * r + r) continue;
      const tx = state.x + dx, ty = state.y + dy;
      if (tx < 0 || ty < 0 || tx >= MAP_W || ty >= MAP_H) continue;
      // Bresenham line of sight.
      let x0 = state.x, y0 = state.y;
      const sx = Math.sign(tx - x0), sy = Math.sign(ty - y0);
      let blocked = false;
      let x = x0, y = y0;
      while (x !== tx || y !== ty) {
        if (Math.abs(tx - x) > Math.abs(ty - y)) x += sx; else y += sy;
        if ((x !== tx || y !== ty) && blocks(x, y)) { blocked = true; break; }
      }
      if (!blocked) seen.add(tx + ',' + ty);
    }
  }
  seen.add(state.x + ',' + state.y);
  return seen;
}

function tileAt(state, x, y) {
  return state.pass.regions[state.region].tiles[y][x];
}

function enemyAt(state, x, y) {
  const region = state.pass.regions[state.region];
  return region.enemies.find((e) => e.hp > 0 && !e.fled && e.x === x && e.y === y) || null;
}

function canWalk(state, x, y) {
  if (x < 1 || y < 1 || x >= MAP_W - 1 || y >= MAP_H - 1) return false;
  const t = tileAt(state, x, y);
  if (t === 'wall') return false;
  if (t === 'chasm' && !hasGear(state, 'rope')) return false;
  if (enemyAt(state, x, y)) return false;
  return true;
}

/** End one player turn: enemies act, stamina trickles back, cold bites. */
function endTurn(state) {
  state.turns++;
  state.braced = false;
  if (state.stamina < MAX_STAMINA) state.stamina++;
  const region = state.pass.regions[state.region];
  // Blizzard cold: without the storm cloak, the wind takes its due.
  if (region.blizzard && !hasGear(state, 'cloak')) {
    state.blizzardTurns++;
    if (state.blizzardTurns % 8 === 0) {
      state.hp -= 1;
      state.lastHarm = 'cold';
      log(state, 'The blizzard bites — 1 HP lost to the cold. (A storm cloak would stop this.)');
    }
  }
  for (const e of region.enemies) {
    if (state.hp <= 0) break;
    for (const line of enemyTurn(state, e, state.rng)) log(state, line);
    if (e.hp <= 0 && !e.countedDead) { e.countedDead = true; state.kills++; }
  }
  if (state.hp <= 0) die(state);
}

function die(state) {
  state.hp = 0;
  state.phase = 'dead';
  state.deathCause = DEATH_CAUSES[state.lastHarm] || 'claimed by the mountain';
  log(state, `You die, ${state.deathCause}. The mountain keeps your bones.`);
}

/** The return journey: the pass changes behind you. Runs once, when the
 *  quest is completed. Returns the list of changes for the log. */
export function applyPassChanges(state) {
  if (state.passChanged) return [];
  state.passChanged = true;
  const rng = makeRng(state.seed, 'return');
  const changes = [];
  const regions = state.pass.regions;
  // 1. A rockfall blocks the old way on in one middle region; a new gap opens.
  const fallRegion = regions[rng.int(2, 6)];
  if (fallRegion.gateUp) {
    const old = fallRegion.gateUp;
    fallRegion.tiles[old.y][old.x] = 'wall';
    let ny = rng.int(2, MAP_H - 3);
    while (Math.abs(ny - old.y) < 4) ny = rng.int(2, MAP_H - 3);
    fallRegion.tiles[ny][MAP_W - 2] = 'gateUp';
    fallRegion.gateUp = { x: MAP_W - 2, y: ny };
    // Carve a short cut west from the new gap so it is reachable from inside.
    for (let x = MAP_W - 3; x >= MAP_W - 9; x--) {
      if (fallRegion.tiles[ny][x] === 'wall') fallRegion.tiles[ny][x] = 'floor';
    }
    changes.push(`ROCKFALL in ${fallRegion.name} — the old pass is buried; a new gap opens ${ny > old.y ? 'lower' : 'higher'} up the slope.`);
  }
  // 2. Something followed you down: fresh enemies in two visited regions.
  const visited = [...state.visited].filter((i) => i > 0);
  for (const ri of rng.shuffle(visited).slice(0, 2)) {
    const region = regions[ri];
    const type = rng.pick(['wolf', 'wraith']);
    let placed = false;
    for (let tries = 0; tries < 60 && !placed; tries++) {
      const x = rng.int(2, MAP_W - 3), y = rng.int(2, MAP_H - 3);
      const t = region.tiles[y][x];
      if (t !== 'floor' && t !== 'grass' && t !== 'snow') continue;
      if (Math.abs(x - state.x) + Math.abs(y - state.y) < 5 && ri === state.region) continue;
      region.enemies.push({
        id: 900 + ri * 10 + tries, type, x, y,
        hp: ENEMIES[type].hp, maxHp: ENEMIES[type].hp,
        intent: ENEMIES[type].intent, braced: false, pinned: 0, fled: false, follower: true,
      });
      placed = true;
    }
    if (placed) changes.push(`Something followed you down — a ${ENEMIES[type].name} now hunts ${region.name}.`);
  }
  // 3. The blizzard comes in over the high regions.
  for (let i = 5; i < 9; i++) {
    regions[i].blizzard = true;
    for (let n = 0; n < 24; n++) {
      const x = rng.int(1, MAP_W - 2), y = rng.int(1, MAP_H - 2);
      if (regions[i].tiles[y][x] === 'floor') regions[i].tiles[y][x] = 'snow';
    }
  }
  changes.push('A BLIZZARD rolls over the high pass — sight shrinks, snow deepens.');
  // 4. A shortcut: a collapsed wall opens a new cut-through in one region.
  const cut = regions[rng.int(1, 5)];
  for (let tries = 0; tries < 80; tries++) {
    const x = rng.int(2, MAP_W - 3), y = rng.int(2, MAP_H - 3);
    if (cut.tiles[y][x] === 'wall' && cut.tiles[y][x + 1] === 'floor' && cut.tiles[y][x - 1] === 'floor') {
      cut.tiles[y][x] = 'floor';
      changes.push(`A wall in ${cut.name} has collapsed — a shortcut cut through the rock.`);
      break;
    }
  }
  state.changes = changes;
  state.banner = 'THE PASS HAS CHANGED';
  for (const c of changes) log(state, c);
  log(state, 'The way back is not the way up. Find the Trailhead.');
  return changes;
}

function completeQuest(state) {
  if (state.questDone) return;
  state.questDone = true;
  log(state, `QUEST COMPLETE — ${state.pass.quest.objective}`);
  log(state, 'Now get back to the Trailhead, Region 1, alive.');
  applyPassChanges(state);
}

function movePlayer(state, dx, dy) {
  const nx = state.x + dx, ny = state.y + dy;
  if (nx < 0 || ny < 0 || nx >= MAP_W || ny >= MAP_H) return;
  const foe = enemyAt(state, nx, ny);
  if (foe) {
    // Bump attack.
    if (state.stamina <= 0) { log(state, 'You are spent — catch your breath (wait a turn).'); return; }
    state.stamina = Math.max(0, state.stamina - 1);
    const res = strike(state, foe);
    for (const l of res.lines) log(state, l);
    if (res.killed) { foe.countedDead = true; state.kills++; if (foe.isQuest) completeQuest(state); }
    endTurn(state);
    return;
  }
  const t = tileAt(state, nx, ny);
  if (t === 'wall') { log(state, 'Solid rock. The mountain does not move.'); return; }
  if (t === 'chasm' && !hasGear(state, 'rope')) {
    log(state, 'A black chasm. You need a climbing rope to cross it.');
    return;
  }
  if (!canWalk(state, nx, ny)) return;
  // Opportunity hit: stepping away from an adjacent enemy is not free.
  const near = adjacentEnemies(state);
  if (near.length > 0 && !state.braced && !state.feintActive) {
    const foe2 = near[0];
    const dmg = Math.max(1, Math.floor(ENEMIES[foe2.type].dmg / 2));
    state.hp -= dmg;
    state.lastHarm = foe2.type;
    log(state, `The ${ENEMIES[foe2.type].name} snaps at you as you pull away — ${dmg} HP.`);
    if (state.hp <= 0) { state.x = nx; state.y = ny; die(state); return; }
  }
  state.x = nx; state.y = ny;
  if (t === 'snow') state.stamina = Math.max(0, state.stamina - 1);
  if (t === 'ice' && !hasGear(state, 'crampons')) {
    // Slide one more cell the same way, if it is open.
    const sx = nx + dx, sy = ny + dy;
    if (canWalk(state, sx, sy) && tileAt(state, sx, sy) !== 'wall') {
      state.x = sx; state.y = sy;
      log(state, 'Blue ice — you slide a step further!');
    } else {
      log(state, 'Blue ice — you skid to a stop at the edge.');
    }
  }
  if (t === 'scree') log(state, 'Scree rattles underfoot — everything nearby hears you.');
  if (t === 'chasm') log(state, 'You rope across the chasm, one careful span.');
  if (t === 'stream') log(state, 'Cold water to the knees. Bracing, in a bad way.');
  // Gates.
  if (t === 'gateUp' || t === 'gateDn') {
    const next = t === 'gateUp' ? state.region + 1 : state.region - 1;
    const target = state.pass.regions[next];
    state.region = next;
    state.visited.add(next);
    const gate = t === 'gateUp' ? target.gateDn : target.gateUp;
    state.x = gate.x; state.y = gate.y;
    log(state, `Region ${next + 1}/9 — ${target.name}. ${target.flavor}`);
    if (state.questDone && next === 0) { win(state); return; }
    endTurn(state);
    return;
  }
  // Pick up gear lying here.
  const region = state.pass.regions[state.region];
  const item = region.items.find((it) => !it.taken && it.x === state.x && it.y === state.y);
  if (item) {
    item.taken = true;
    if (item.gear === '__relic') {
      state.itemsFound++;
      log(state, 'You lift the SUNKEN BELL — cold, heavy, humming. It is yours.');
      completeQuest(state);
    } else {
      state.gear.push(item.gear);
      state.itemsFound++;
      log(state, `You take the ${GEAR[item.gear].name}. ${GEAR[item.gear].desc}`);
    }
  }
  // Standing stone / sign: reading happens with E, but stepping on one hints.
  if (t === 'stone') log(state, 'A standing stone, carved deep. Press E to read it.');
  if (t === 'sign') log(state, 'A weathered sign leans here. Press E to read it.');
  if (t === 'shrine') log(state, 'An old shrine. Press E — with a ward charm, it can end a curse.');
  endTurn(state);
}

function win(state) {
  state.phase = 'won';
  log(state, 'THE PASS IS CROSSED — you stand at the Trailhead, quest done, alive.');
}

function interact(state) {
  const t = tileAt(state, state.x, state.y);
  const region = state.pass.regions[state.region];
  if (t === 'stone') {
    state.clueKnown = true;
    log(state, state.pass.clueText);
    endTurn(state);
    return;
  }
  if (t === 'sign') {
    log(state, `The sign reads: "${state.pass.rumor}"`);
    log(state, 'But the standing stone\'s clue is the true one — trust the stone, not the sign.');
    endTurn(state);
    return;
  }
  if (t === 'shrine') {
    if (state.pass.questKind === 'curse' && hasGear(state, 'charm')) {
      log(state, 'You press the ward charm to the shrine. The wrong note stops. THE CURSE IS BROKEN.');
      completeQuest(state);
    } else if (state.pass.questKind === 'curse') {
      log(state, 'The shrine hums a wrong note. You need a ward charm to break it.');
    } else {
      log(state, 'The shrine is quiet. Wind moves the prayer flags.');
    }
    endTurn(state);
    return;
  }
  log(state, 'Nothing here answers.');
}

/**
 * One key of input. `key` is a normalized action: up/down/left/right,
 * wait, strike, feint, brace, flare, eat, interact, restart, newseed.
 * Returns true when the state visibly changed.
 */
export function applyInput(state, key) {
  if (state.phase === 'title') {
    if (key === 'restart' || key === 'newseed') return false;
    state.phase = 'play';
    log(state, 'You shoulder your pack and step onto the trail. (Arrows/WASD move. E reads. H eats.)');
    return true;
  }
  if (state.phase === 'dead' || state.phase === 'won') {
    if (key === 'restart') { const s = createGame(state.seed); Object.assign(state, s); state.phase = 'play'; return true; }
    if (key === 'newseed') { const s = createGame(randomSeed()); Object.assign(state, s); state.phase = 'play'; return true; }
    return false;
  }
  state.banner = null;
  const moves = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  if (moves[key]) { movePlayer(state, moves[key][0], moves[key][1]); return true; }
  if (key === 'wait') { log(state, 'You hold still, catch your breath, and listen.'); endTurn(state); return true; }
  if (key === 'interact') { interact(state); return true; }
  if (key === 'strike' || key === 'feint' || key === 'brace' || key === 'flare') {
    const foe = adjacentEnemy(state);
    if (!foe && key !== 'brace') { log(state, 'No enemy in reach — that move needs a foe beside you.'); return true; }
    if (key === 'brace') {
      state.braced = true;
      state.stamina = Math.min(MAX_STAMINA, state.stamina + 2);
      log(state, 'You set your feet and BRACE — the next hit will land soft, and you catch your breath.');
      endTurn(state);
      return true;
    }
    if (key === 'strike') {
      if (state.stamina <= 0) { log(state, 'You are spent — catch your breath (wait a turn).'); return true; }
      state.stamina = Math.max(0, state.stamina - 1);
      const res = strike(state, foe);
      for (const l of res.lines) log(state, l);
      if (res.killed) { foe.countedDead = true; state.kills++; if (foe.isQuest) completeQuest(state); }
      endTurn(state);
      return true;
    }
    if (key === 'feint') {
      if (state.stamina < 2) { log(state, 'A feint costs 2 stamina — you have none to spend.'); return true; }
      state.stamina -= 2;
      state.feintArmed = true;
      state.feintActive = true;
      log(state, 'You FEINT — a false step, a dropped shoulder. Its next blow will meet air; your next strike will bite (+2).');
      endTurn(state);
      return true;
    }
    if (key === 'flare') {
      const res = useFlare(state, foe);
      for (const l of res.lines) log(state, l);
      if (res.droveOut) completeQuest(state);
      endTurn(state);
      return true;
    }
  }
  if (key === 'eat') {
    const idx = state.gear.indexOf('rations');
    if (idx < 0) { log(state, 'No rations left. The mountain provides nothing for free.'); return true; }
    if (state.hp >= MAX_HP) { log(state, 'You are hale — save the rations for worse days.'); return true; }
    state.gear.splice(idx, 1);
    state.hp = Math.min(MAX_HP, state.hp + 6);
    log(state, `You eat your rations. +6 HP (${state.hp}/${MAX_HP}).`);
    endTurn(state);
    return true;
  }
  if (key === 'restart') { const s = createGame(state.seed); Object.assign(state, s); state.phase = 'play'; return true; }
  if (key === 'newseed') { const s = createGame(randomSeed()); Object.assign(state, s); state.phase = 'play'; return true; }
  return false;
}

function randomSeed() {
  return 'run-' + Math.floor(Math.random() * 90000 + 10000);
}

/** A one-line summary of the run for the end screen. */
export function runSummary(state) {
  return {
    seed: state.seed,
    quest: `${state.pass.quest.verb}: ${state.pass.quest.title}`,
    outcome: state.phase === 'won' ? 'QUEST COMPLETE — the pass is crossed' : state.phase === 'dead' ? `DIED — ${state.deathCause}` : 'IN PROGRESS',
    turns: state.turns,
    regions: state.visited.size,
    kills: state.kills,
    items: state.itemsFound,
    questDone: state.questDone,
  };
}
