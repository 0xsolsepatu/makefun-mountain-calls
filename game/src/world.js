// world.js — builds the seeded mountain pass: nine connected regions, one
// quest, one true clue, and the gear that gates the dangers. Everything is
// derived from the seed string, so the same seed always builds the same pass.
// No DOM here: this module runs in Node for the determinism test too.

import { makeRng } from './rng.js';
import { REGION_ARCHETYPES, QUESTS, RUMORS, ENEMIES } from './data.js';

export const MAP_W = 46;
export const MAP_H = 20;

// Enemy mix per region index: later regions are meaner.
const REGION_ENEMIES = [
  ['bat'],
  ['bat', 'wolf'],
  ['wolf', 'wolf'],
  ['wolf', 'sentinel'],
  ['bat', 'bat', 'wraith'],
  ['wraith', 'sentinel'],
  ['sentinel', 'wraith', 'wolf'],
  ['wolf', 'sentinel', 'wraith'],
  ['sentinel', 'sentinel', 'wraith'],
];

/** Flood fill from (sx, sy) over walkable tiles; returns a Set of "x,y". */
function flood(tiles, sx, sy) {
  const seen = new Set();
  const stack = [[sx, sy]];
  while (stack.length) {
    const [x, y] = stack.pop();
    const k = x + ',' + y;
    if (seen.has(k)) continue;
    if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) continue;
    const t = tiles[y][x];
    if (t === 'wall' || t === 'chasm') continue;
    seen.add(k);
    stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }
  return seen;
}

function carveCorridor(tiles, x0, y0, x1, y1) {
  // Carves a path from (x0, y0) to (x1, y1), opening rock — and, where it
  // must cross the chasm, laying a rope-span of floor across it. A carved
  // crossing is a bridge the pass provides, never a dead end.
  let x = x0, y = y0;
  const open = (x, y) => { if (tiles[y][x] === 'wall' || tiles[y][x] === 'chasm') tiles[y][x] = 'floor'; };
  while (x !== x1) { open(x, y); x += Math.sign(x1 - x); }
  while (y !== y1) { open(x, y); y += Math.sign(y1 - y); }
  open(x, y);
}

/** Scatter patches of a terrain key inside a region. */
function scatter(rng, tiles, key, patches, sizeMin, sizeMax) {
  for (let p = 0; p < patches; p++) {
    const cx = rng.int(3, MAP_W - 4);
    const cy = rng.int(3, MAP_H - 4);
    const n = rng.int(sizeMin, sizeMax);
    for (let i = 0; i < n; i++) {
      const x = Math.max(1, Math.min(MAP_W - 2, cx + rng.int(-2, 2)));
      const y = Math.max(1, Math.min(MAP_H - 2, cy + rng.int(-1, 1)));
      if (tiles[y][x] === 'floor') tiles[y][x] = key;
    }
  }
}

function buildRegion(rng, index, archetype, questHere) {
  const tiles = [];
  for (let y = 0; y < MAP_H; y++) {
    const row = [];
    for (let x = 0; x < MAP_W; x++) {
      row.push(x === 0 || y === 0 || x === MAP_W - 1 || y === MAP_H - 1 ? 'wall' : 'floor');
    }
    tiles.push(row);
  }
  // Base ground by archetype — dense, so the visible circle reads as a place.
  if (archetype.terrain === 'grass') scatter(rng, tiles, 'grass', 10, 10, 22);
  if (archetype.terrain === 'pine') scatter(rng, tiles, 'pine', 11, 8, 18);
  if (archetype.terrain === 'scree') scatter(rng, tiles, 'scree', 10, 10, 22);
  if (archetype.terrain === 'snow') scatter(rng, tiles, 'snow', 11, 10, 22);
  if (archetype.terrain === 'ice') {
    scatter(rng, tiles, 'ice', 8, 12, 26);
    scatter(rng, tiles, 'snow', 7, 6, 14);
  }
  if (archetype.terrain === 'cave') {
    // Pillars of rock inside the hollow.
    for (let i = 0; i < 14; i++) {
      const x = rng.int(3, MAP_W - 4), y = rng.int(3, MAP_H - 4);
      tiles[y][x] = 'wall';
      if (rng.chance(0.6)) tiles[y][x + 1] = 'wall';
    }
  }
  // A cold stream crosses one middle region; a chasm crosses the shrine region.
  if (index === 3) {
    const y = rng.int(6, 13);
    for (let x = 1; x < MAP_W - 1; x++) if (tiles[y][x] === 'floor') tiles[y][x] = 'stream';
  }
  if (index === 5) {
    const x = rng.int(14, 30);
    for (let y = 1; y < MAP_H - 1; y++) {
      if (tiles[y][x] === 'floor') tiles[y][x] = 'chasm';
      if (y % 4 === 0 && tiles[y][x - 1] === 'floor') tiles[y][x - 1] = 'floor';
    }
    // One rope-span across the chasm (a single floor tile the rope lets you use).
    tiles[rng.int(4, 15)][x] = 'floor';
  }
  // Gates first: down-gate on the west edge, up-gate on the east edge.
  // (Rock blobs below must never pave over a gate, or the pass dead-ends.)
  const gateDn = index === 0 ? null : { x: 1, y: rng.int(2, MAP_H - 3) };
  const gateUp = index === 8 ? null : { x: MAP_W - 2, y: rng.int(2, MAP_H - 3) };
  if (gateDn) tiles[gateDn.y][gateDn.x] = 'gateDn';
  if (gateUp) tiles[gateUp.y][gateUp.x] = 'gateUp';
  // Shrine tile in the shrine region, standing stone handled by caller.
  if (archetype.terrain === 'shrine') {
    const sx = rng.int(18, 27), sy = rng.int(4, 14);
    tiles[sy][sx] = 'shrine';
  }
  // Random rock blobs, then guarantee the gates connect.
  for (let i = 0; i < 12; i++) {
    const x = rng.int(3, MAP_W - 4), y = rng.int(3, MAP_H - 4);
    if (tiles[y][x] === 'gateUp' || tiles[y][x] === 'gateDn') continue;
    tiles[y][x] = 'wall';
    if (rng.chance(0.5) && tiles[y][x + 1] !== 'gateUp' && tiles[y][x + 1] !== 'gateDn') tiles[y][x + 1] = 'wall';
    if (rng.chance(0.4) && tiles[y + 1] && tiles[y + 1][x] !== 'gateUp' && tiles[y + 1][x] !== 'gateDn') tiles[y + 1][x] = 'wall';
  }
  // Connectivity: flood from the down-gate (or centre) and carve to the up-gate.
  const sx = gateDn ? gateDn.x : Math.floor(MAP_W / 2);
  const sy = gateDn ? gateDn.y : Math.floor(MAP_H / 2);
  let reach = flood(tiles, sx, sy);
  if (gateUp && !reach.has(gateUp.x + ',' + gateUp.y)) {
    carveCorridor(tiles, sx, sy, gateUp.x, gateUp.y);
    reach = flood(tiles, sx, sy);
  }
  if (gateDn && !reach.has(gateDn.x + ',' + gateDn.y)) carveCorridor(tiles, sx, sy, gateDn.x, gateDn.y);
  return {
    index, name: archetype.name, flavor: archetype.flavor,
    archetype: archetype.terrain, tiles,
    gateDn, gateUp,
    items: [], enemies: [], features: {},
    dark: archetype.terrain === 'cave',
    questHere: !!questHere,
  };
}

function freeSpot(rng, region, avoid) {
  for (let tries = 0; tries < 200; tries++) {
    const x = rng.int(2, MAP_W - 3), y = rng.int(2, MAP_H - 3);
    const t = region.tiles[y][x];
    if (t !== 'floor' && t !== 'grass' && t !== 'snow' && t !== 'scree' && t !== 'pine') continue;
    if (avoid.some((a) => a.x === x && a.y === y)) continue;
    if (region.gateDn && Math.abs(region.gateDn.x - x) + Math.abs(region.gateDn.y - y) < 3) continue;
    if (region.gateUp && Math.abs(region.gateUp.x - x) + Math.abs(region.gateUp.y - y) < 3) continue;
    return { x, y };
  }
  return { x: 5, y: 5 };
}

/** Build the whole pass for a seed. Returns the pass object. */
export function buildPass(seed) {
  const rng = makeRng(seed, 'world');
  const questKind = rng.pick(['relic', 'curse', 'beast']);
  const quest = QUESTS[questKind];
  const questRegion = rng.int(6, 8);
  const regions = REGION_ARCHETYPES.map((a, i) => buildRegion(makeRng(seed, 'region' + i), i, a, i === questRegion));

  // Quest region renames for its quest.
  const qr = regions[questRegion];
  if (questKind === 'relic') qr.name = 'The Sunken Vault';
  if (questKind === 'curse') qr.name = 'The Cursed Shrine';
  if (questKind === 'beast') qr.name = 'The Beast\'s Den';
  qr.flavor = questKind === 'relic'
    ? 'Something glints under black water. The Bell waits.'
    : questKind === 'curse'
      ? 'The shrine hums a wrong note. Cold iron will end it.'
      : 'Gnawed bones everywhere. The Beast is home.';

  // The true clue: a standing stone in region 1 or 2, naming the quest region
  // and the gear the quest needs.
  const clueRegion = rng.int(1, 2);
  const stone = freeSpot(rng, regions[clueRegion], []);
  regions[clueRegion].tiles[stone.y][stone.x] = 'stone';
  regions[clueRegion].features.stone = stone;
  const clueText = `TRUE CLUE — ${quest.verb}: ${quest.title} waits in Region ${questRegion + 1}, ${qr.name}. Bring ${gearName(quest.needGear)}: ${quest.needText}.`;
  const rumor = rng.pick(RUMORS);

  // A weathered sign in region 0 carries the false rumor.
  const sign = freeSpot(rng, regions[0], []);
  regions[0].tiles[sign.y][sign.x] = 'sign';
  regions[0].features.sign = sign;

  // Gear placement: the quest's needed gear always lands BEFORE the quest region.
  const gearPlan = [
    { gear: 'torch', region: rng.int(0, 1) },
    { gear: 'crampons', region: rng.int(2, 3) },
    { gear: 'rope', region: rng.int(3, 4) },
    { gear: 'cloak', region: rng.int(4, 5) },
    { gear: 'charm', region: rng.int(4, 5) },
    { gear: 'pick', region: rng.int(2, 3) },
    { gear: 'flare', region: rng.int(1, 4) },
    { gear: 'flare', region: rng.int(4, 6) },
    { gear: 'rations', region: rng.int(0, 2) },
    { gear: 'rations', region: rng.int(3, 5) },
    { gear: 'rations', region: rng.int(5, 7) },
  ];
  // Guarantee: needed gear is before the quest region.
  const need = gearPlan.find((g) => g.gear === quest.needGear);
  if (need.region >= questRegion) need.region = Math.max(0, questRegion - 1);
  const placed = [];
  for (const g of gearPlan) {
    const spot = freeSpot(rng, regions[g.region], placed);
    regions[g.region].items.push({ x: spot.x, y: spot.y, gear: g.gear, taken: false });
    placed.push(spot);
  }

  // Enemies, growing meaner with height. The quest beast lives in the quest region.
  let eid = 0;
  regions.forEach((region, i) => {
    const mix = REGION_ENEMIES[i];
    const count = 1 + Math.floor(i / 2) + (i === questRegion ? 1 : 0);
    const used = [];
    for (let n = 0; n < count; n++) {
      const type = mix[rng.int(0, mix.length - 1)];
      const spot = freeSpot(rng, region, used);
      used.push(spot);
      region.enemies.push({
        id: eid++, type, x: spot.x, y: spot.y,
        hp: ENEMIES[type].hp, maxHp: ENEMIES[type].hp,
        intent: ENEMIES[type].intent, braced: false, pinned: 0, fled: false,
      });
    }
  });
  if (questKind === 'beast') {
    const spot = freeSpot(rng, qr, qr.enemies.map((e) => ({ x: e.x, y: e.y })));
    qr.enemies.push({
      id: eid++, type: 'beast', x: spot.x, y: spot.y,
      hp: ENEMIES.beast.hp, maxHp: ENEMIES.beast.hp,
      intent: ENEMIES.beast.intent, braced: false, pinned: 0, fled: false, isQuest: true,
    });
  }

  // Quest objective marker: relic item / shrine use / beast.
  if (questKind === 'relic') {
    const spot = freeSpot(rng, qr, qr.enemies.map((e) => ({ x: e.x, y: e.y })));
    qr.features.relic = spot;
    qr.items.push({ x: spot.x, y: spot.y, gear: '__relic', taken: false });
  }
  if (questKind === 'curse') {
    // The shrine in the quest region is the curse site; find or place one.
    let found = null;
    for (let y = 1; y < MAP_H - 1 && !found; y++)
      for (let x = 1; x < MAP_W - 1; x++)
        if (qr.tiles[y][x] === 'shrine') { found = { x, y }; break; }
    if (!found) {
      const spot = freeSpot(rng, qr, []);
      qr.tiles[spot.y][spot.x] = 'shrine';
      found = spot;
    }
    qr.features.curseShrine = found;
  }
  if (questKind === 'beast') {
    const b = qr.enemies.find((e) => e.isQuest);
    qr.features.beast = { x: b.x, y: b.y };
  }

  return { seed, questKind, quest, questRegion, regions, clueText, rumor, clueRegion };
}

function gearName(key) {
  const names = {
    torch: 'a Torch', crampons: 'Crampons', rope: 'a Climbing rope',
    cloak: 'a Storm cloak', charm: 'a Ward charm', pick: 'an Iron pick', flare: 'a Flare',
  };
  return names[key] || key;
}

/** The region the player starts in: centre of region 0, near the down side. */
export function spawnOf(pass) {
  return { region: 0, x: 3, y: Math.floor(MAP_H / 2) };
}
