// combat.js — what happens when the adventurer meets something with teeth.
// The tactical heart of the game: every ordinary enemy telegraphs its next
// move, and the player answers with a real choice — strike, feint, brace,
// flare, or step away and eat the opportunity hit. No DOM here.

import { ENEMIES } from './data.js';

/** Damage of one strike: base 3, +2 with the iron pick. */
export function strikeDamage(state) {
  return 3 + (hasGear(state, 'pick') ? 2 : 0);
}

export function hasGear(state, key) {
  return state.gear.some((g) => g === key);
}

export function countGear(state, key) {
  return state.gear.filter((g) => g === key).length;
}

/** The enemy adjacent to the player, if any (8-way adjacency counts). */
export function adjacentEnemy(state) {
  const region = state.pass.regions[state.region];
  return region.enemies.find(
    (e) => !e.fled && e.hp > 0 &&
      Math.abs(e.x - state.x) <= 1 && Math.abs(e.y - state.y) <= 1 &&
      !(e.x === state.x && e.y === state.y),
  ) || null;
}

/** All living enemies adjacent to the player. */
export function adjacentEnemies(state) {
  const region = state.pass.regions[state.region];
  return region.enemies.filter(
    (e) => !e.fled && e.hp > 0 &&
      Math.abs(e.x - state.x) <= 1 && Math.abs(e.y - state.y) <= 1,
  );
}

/**
 * Strike the enemy at (x, y). Returns a list of log lines.
 * A feinted enemy (player feinted last turn) takes +2 and does not counter.
 * A braced sentinel takes half damage.
 */
export function strike(state, enemy) {
  const lines = [];
  let dmg = strikeDamage(state);
  if (state.feintArmed) { dmg += 2; state.feintArmed = false; lines.push('Your feint opens it up — the blow lands true.'); }
  if (enemy.braced) { dmg = Math.max(1, Math.floor(dmg / 2)); lines.push(`The ${ENEMIES[enemy.type].name} braces — your blow glances off.`); enemy.braced = false; }
  enemy.hp -= dmg;
  lines.push(`You strike the ${ENEMIES[enemy.type].name} for ${dmg}. (${Math.max(0, enemy.hp)}/${enemy.maxHp} HP)`);
  if (enemy.hp <= 0) {
    lines.push(`The ${ENEMIES[enemy.type].name} falls.`);
    if (enemy.isQuest) lines.push('THE BEAST IS DRIVEN OUT — the den is yours. Head back to the Trailhead!');
    return { lines, killed: true };
  }
  return { lines, killed: false };
}

/**
 * One enemy takes its turn after the player. Returns log lines.
 * Intent cycle: wolf lunges (big hit, telegraphed), sentinel braces every
 * other turn, wraith drifts, bat flutters in. A pinned enemy (flared) skips.
 * An enemy only acts when within 6 cells of the player; otherwise it waits.
 */
export function enemyTurn(state, enemy, rng) {
  const lines = [];
  if (enemy.hp <= 0 || enemy.fled) return lines;
  if (enemy.pinned > 0) { enemy.pinned--; lines.push(`The ${ENEMIES[enemy.type].name} is blinded by the flare and cowers.`); return lines; }
  const def = ENEMIES[enemy.type];
  const dx = state.x - enemy.x, dy = state.y - enemy.y;
  const dist = Math.abs(dx) + Math.abs(dy);
  if (dist > 6) return lines; // too far to care
  if (dist > 1) {
    // Step toward the player (wraiths slip two cells).
    const steps = enemy.type === 'wraith' ? 2 : 1;
    for (let s = 0; s < steps; s++) {
      const nx = enemy.x + Math.sign(state.x - enemy.x);
      const ny = enemy.y + Math.sign(state.y - enemy.y);
      if (!canOccupy(state, enemy, nx, ny)) break;
      // Prefer the axis with the larger gap.
      if (Math.abs(state.x - enemy.x) >= Math.abs(state.y - enemy.y)) {
        if (canOccupy(state, enemy, nx, enemy.y)) enemy.x = nx;
        else if (canOccupy(state, enemy, enemy.x, ny)) enemy.y = ny;
        else break;
      } else {
        if (canOccupy(state, enemy, enemy.x, ny)) enemy.y = ny;
        else if (canOccupy(state, enemy, nx, enemy.y)) enemy.x = nx;
        else break;
      }
    }
    if (enemy.type === 'wolf' && dist <= 3) lines.push(`The crag wolf closes in, hackles up — it will LUNGE next turn.`);
    if (enemy.type === 'sentinel') {
      enemy.braced = true;
      lines.push(`The stone sentinel sets its feet and BRACES.`);
    }
    return lines;
  }
  // Adjacent: act on its telegraphed intent.
  if (enemy.type === 'sentinel' && !enemy.braced) {
    enemy.braced = true;
    lines.push(`The stone sentinel BRACES — half damage this turn.`);
    return lines;
  }
  let dmg = def.dmg;
  if (state.braced) { dmg = Math.max(1, Math.floor(dmg / 2)); state.braced = false; lines.push('Your brace turns the worst of it aside.'); }
  if (state.feintActive) { state.feintActive = false; lines.push(`The ${def.name} lunges at empty air — your feint worked!`); return lines; }
  state.hp -= dmg;
  state.lastHarm = enemy.type;
  lines.push(`The ${def.name} hits you for ${dmg}. (${Math.max(0, state.hp)}/20 HP)`);
  if (enemy.type === 'wolf') lines.push('The wolf circles back, ready to lunge again.');
  return lines;
}

/** Can an enemy step onto (x, y)? Walls, chasms, gates and other bodies block. */
export function canOccupy(state, self, x, y) {
  const region = state.pass.regions[state.region];
  if (x < 1 || y < 1 || x >= 46 - 1 || y >= 20 - 1) return false;
  const t = region.tiles[y][x];
  if (t === 'wall' || t === 'chasm' || t === 'gateUp' || t === 'gateDn') return false;
  if (x === state.x && y === state.y) return false;
  return !region.enemies.some((e) => e !== self && e.hp > 0 && !e.fled && e.x === x && e.y === y);
}

/** Use a flare on the adjacent enemy: it flees 3 cells and is pinned a turn. */
export function useFlare(state, enemy) {
  const lines = [];
  const idx = state.gear.indexOf('flare');
  if (idx < 0) return { lines: ['You have no flare to throw.'], ok: false };
  state.gear.splice(idx, 1);
  enemy.pinned = 1;
  // Flee: step away from the player up to 3 cells.
  for (let s = 0; s < 3; s++) {
    const nx = enemy.x + Math.sign(enemy.x - state.x);
    const ny = enemy.y + Math.sign(enemy.y - state.y);
    if (!canOccupy(state, enemy, nx, ny)) break;
    enemy.x = nx; enemy.y = ny;
  }
  if (enemy.isQuest) {
    enemy.fled = true;
    lines.push('The flare bursts white — THE BEAST shrieks and flees the den for good!');
    lines.push('THE BEAST IS DRIVEN OUT — head back to the Trailhead!');
    return { lines, droveOut: true };
  }
  lines.push(`The flare bursts — the ${ENEMIES[enemy.type].name} flees, blinded.`);
  return { lines, ok: true };
}
