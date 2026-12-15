// tools/test-play.mjs — headless tests for When the Mountain Calls.
// 1. Determinism: buildPass twice per seed, hashes must match; and a
//    scripted playthrough replayed twice must end in the same state hash.
// 2. Full loop: stageShot('end') must reach phase 'won' (quest done, return
//    to the Trailhead) on several seeds, exercising clue, gear, quest,
//    pass-changes and the return journey.
// Run: node tools/test-play.mjs
import { createHash } from 'node:crypto';
import { buildPass } from '../game/src/world.js';
import { createGame, applyInput, runSummary } from '../game/src/game.js';
import { stageShot } from '../game/src/shots.js';
import { adjacentEnemy } from '../game/src/combat.js';

const sha = (s) => createHash('sha256').update(s).digest('hex').slice(0, 16);

function passFingerprint(pass) {
  return sha(JSON.stringify({
    q: pass.questKind, qr: pass.questRegion,
    regions: pass.regions.map((r) => ({
      n: r.name, tiles: r.tiles.map((row) => row.join('')).join('|'),
      items: r.items.map((i) => [i.x, i.y, i.gear]),
      foes: r.enemies.map((e) => [e.type, e.x, e.y, e.hp]),
    })),
  }));
}

function stateFingerprint(state) {
  return sha(JSON.stringify({
    phase: state.phase, region: state.region, x: state.x, y: state.y,
    hp: state.hp, stamina: state.stamina, gear: state.gear,
    questDone: state.questDone, turns: state.turns, kills: state.kills,
    foes: state.pass.regions.map((r) => r.enemies.map((e) => [e.type, e.x, e.y, e.hp, !!e.fled])),
    items: state.pass.regions.map((r) => r.items.map((i) => i.taken)),
  }));
}

let failures = 0;
const check = (name, ok, extra = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ' — ' + extra : ''}`);
  if (!ok) failures++;
};

const seeds = ['pine-1042', 'hare-771', 'stone-3301', 'crow-55', 'snow-90210'];

// Regression: no rock blob may pave over a gate — every region's up-gate
// must be reachable from its down-gate (or centre) by flood fill.
{
  const flood = (tiles, sx, sy) => {
    const seen = new Set();
    const stack = [[sx, sy]];
    while (stack.length) {
      const [x, y] = stack.pop();
      const k = x + ',' + y;
      if (seen.has(k) || x < 0 || y < 0 || x >= 46 || y >= 20) continue;
      const t = tiles[y][x];
      if (t === 'wall' || t === 'chasm') continue;
      seen.add(k);
      stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
    }
    return seen;
  };
  let bad = 0;
  for (let n = 0; n < 30; n++) {
    const p = buildPass('gatecheck-' + n);
    p.regions.forEach((r, i) => {
      const sx = r.gateDn ? r.gateDn.x : 23, sy = r.gateDn ? r.gateDn.y : 10;
      const reach = flood(r.tiles, sx, sy);
      if (r.gateUp && !reach.has(r.gateUp.x + ',' + r.gateUp.y)) { bad++; console.log(`  gate unreachable: seed gatecheck-${n} region ${i}`); }
      if (r.gateDn && !reach.has(r.gateDn.x + ',' + r.gateDn.y)) { bad++; console.log(`  down-gate unreachable: seed gatecheck-${n} region ${i}`); }
    });
  }
  check('gates: all 9 regions connected on 30 seeds', bad === 0, bad === 0 ? '270 regions' : `${bad} broken`);
}

for (const seed of seeds) {
  const a = passFingerprint(buildPass(seed));
  const b = passFingerprint(buildPass(seed));
  check(`determinism: buildPass(${seed})`, a === b, a);
}

// Same scripted input sequence twice -> same end state.
for (const seed of seeds.slice(0, 2)) {
  const run = () => {
    const s = createGame(seed);
    applyInput(s, 'wait');
    const keys = ['right', 'right', 'down', 'down', 'left', 'up', 'wait', 'right', 'down', 'interact', 'wait', 'up', 'left', 'down', 'right', 'wait'];
    for (const k of keys) applyInput(s, k);
    return stateFingerprint(s);
  };
  const f1 = run(), f2 = run();
  check(`determinism: scripted play (${seed})`, f1 === f2, f1);
}

// Full loop per seed via the screenshot driver (real playthrough).
for (const seed of seeds) {
  const t0 = Date.now();
  const cover = stageShot('cover', seed);
  check(`cover (${seed}): clue read, in play`, cover.clueKnown && cover.phase === 'play', `turns=${cover.turns} hp=${cover.hp}`);
  const enc = stageShot('encounter', seed);
  const foe = adjacentEnemy(enc);
  check(`encounter (${seed}): foe adjacent, panel live`, !!foe && enc.phase === 'play', foe ? foe.type : 'none');
  const ret = stageShot('return', seed);
  check(`return (${seed}): quest done + pass changed`, ret.questDone && ret.passChanged, `changes=${ret.changes.length} hp=${ret.hp} turns=${ret.turns}`);
  const end = stageShot('end', seed);
  const sum = runSummary(end);
  check(`end (${seed}): victory at Trailhead`, end.phase === 'won', `${sum.outcome} turns=${sum.turns} kills=${sum.kills} (${Date.now() - t0}ms)`);
}

console.log(failures === 0 ? '\nALL TESTS PASSED' : `\n${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
