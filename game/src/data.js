// data.js — the tables of When the Mountain Calls: region archetypes, terrain,
// gear, enemies and quests. All numbers here are the game's balance; the
// generation code in world.js picks from these tables with the seeded RNG.

// ---- terrain ---------------------------------------------------------------
export const TERRAIN = {
  wall:   { ch: '#', name: 'rock',        solid: true,  color: '#6b6f7a' },
  floor:  { ch: '.', name: 'trail',       solid: false, color: '#8a7f6a' },
  grass:  { ch: ',', name: 'meadow',      solid: false, color: '#6f8f5a' },
  pine:   { ch: '"', name: 'pines',       solid: false, color: '#4e7a4a', blocksSight: true },
  scree:  { ch: '^', name: 'scree',       solid: false, color: '#a89a7c', noisy: true },
  snow:   { ch: ':', name: 'deep snow',   solid: false, color: '#cdd7e0', slow: true },
  ice:    { ch: '=', name: 'blue ice',    solid: false, color: '#7fc4d8', slippery: true },
  stream: { ch: '~', name: 'cold stream', solid: false, color: '#5a9ec4' },
  chasm:  { ch: ' ', name: 'chasm',       solid: true,  color: '#10141c', gap: true },
  rubble: { ch: '%', name: 'rubble',      solid: false, color: '#9a8a72' },
  gateUp: { ch: '>', name: 'pass onward', solid: false, color: '#ffd75e' },
  gateDn: { ch: '<', name: 'way back',    solid: false, color: '#ffd75e' },
  shrine: { ch: '*', name: 'old shrine',  solid: false, color: '#c9a2ff' },
  stone:  { ch: '?', name: 'standing stone', solid: false, color: '#e8dcc0' },
  sign:   { ch: 'i', name: 'weathered sign', solid: false, color: '#c9b48a' },
};

// ---- the nine regions -------------------------------------------------------
// Each region is built from one archetype. The quest region (index 6, 7 or 8
// by seed) is renamed and restocked for the seed's quest.
export const REGION_ARCHETYPES = [
  { name: 'Trailhead Meadow', terrain: 'grass', flavor: 'The last green grass before the stone.' },
  { name: 'Pinewood Trail',   terrain: 'pine',  flavor: 'Needles hush your steps. Something moves.' },
  { name: 'Scree Slope',      terrain: 'scree', flavor: 'Every step rattles loose stone downhill.' },
  { name: 'Icefall Shelf',    terrain: 'ice',   flavor: 'Blue ice. One wrong step and you slide.' },
  { name: 'Dark Hollow',      terrain: 'cave',  flavor: 'No sky here. Your torch is your horizon.' },
  { name: 'Shrine of Winds',  terrain: 'shrine',flavor: 'Prayer flags snap. The wind knows your name.' },
  { name: 'The High Col',     terrain: 'snow',  flavor: 'Wind scour. The summit watches.' },
  { name: 'Beastwood',        terrain: 'pine',  flavor: 'Gnawed trees. The air smells of musk.' },
  { name: 'The Summit Seat',  terrain: 'snow',  flavor: 'Stone thrones for a mountain that never sits.' },
];

// ---- gear -------------------------------------------------------------------
export const GEAR = {
  torch:    { name: 'Torch',        glyph: ')', desc: 'Light for the Dark Hollow; flares scare beasts.', slot: 'light' },
  crampons: { name: 'Crampons',     glyph: ')', desc: 'Spikes for blue ice: no sliding, no falls.', slot: 'feet' },
  rope:     { name: 'Climbing rope',glyph: ')', desc: 'Crosses a chasm one span at a time.', slot: 'tool' },
  cloak:    { name: 'Storm cloak',  glyph: ')', desc: 'Turns the blizzard from a killer to a nuisance.', slot: 'body' },
  charm:    { name: 'Ward charm',   glyph: ')', desc: 'Cold iron. Breaks curses; stills shrine guardians.', slot: 'ward' },
  pick:     { name: 'Iron pick',    glyph: ')', desc: 'A miner\'s pick. +2 damage on every strike.', slot: 'weapon' },
  flare:    { name: 'Flare',        glyph: ')', desc: 'One bright burst. Beasts and wolves flee 3 steps.', slot: 'use', consumable: true },
  rations:  { name: 'Rations',      glyph: '%', desc: 'Eat to heal 6 HP. (H to eat.)', slot: 'use', consumable: true },
};

// ---- enemies ----------------------------------------------------------------
export const ENEMIES = {
  bat: {
    name: 'Cave bat', glyph: 'b', hp: 4, dmg: 2, color: '#b08fd8',
    intent: 'flutters', intentText: 'Flutters — strikes for 2 if you stay close.',
    tactic: 'Weak and fast. Strike once and it falls; never worth a feint.',
  },
  wolf: {
    name: 'Crag wolf', glyph: 'w', hp: 7, dmg: 4, color: '#d88a4a',
    intent: 'lunges', intentText: 'LUNGES next turn for 4 — step away or feint!',
    tactic: 'Its lunge is telegraphed. Feint (F) wastes it, or step aside.',
  },
  sentinel: {
    name: 'Stone sentinel', glyph: 's', hp: 10, dmg: 2, color: '#9aa4b5',
    intent: 'braces', intentText: 'BRACES — takes half damage this turn, hits back for 2.',
    tactic: 'Brace (D) through its hit, then strike while it recovers.',
  },
  wraith: {
    name: 'Wind wraith', glyph: 'g', hp: 6, dmg: 3, color: '#8fd0d8',
    intent: 'drifts', intentText: 'DRIFTS — slips 2 cells; hard to pin down.',
    tactic: 'Corner it against rock. A flare pins it in place for a turn.',
  },
  beast: {
    name: 'The Mountain Beast', glyph: 'B', hp: 16, dmg: 5, color: '#e05a4a',
    intent: 'rears', intentText: 'REARS — a crushing blow of 5 is coming. Feint or flee!',
    tactic: 'The quest beast. Feint its rear, flare it back, strike twice.',
  },
};

// ---- quests -----------------------------------------------------------------
export const QUESTS = {
  relic: {
    kind: 'relic',
    verb: 'Recover the relic',
    title: 'the Sunken Bell',
    objective: 'Take the Sunken Bell and carry it back to the Trailhead.',
    needGear: 'crampons',
    needText: 'the ice past the Hollow will slide you off the edge',
    beast: false,
  },
  curse: {
    kind: 'curse',
    verb: 'Break the curse',
    title: 'the Shrine Curse',
    objective: 'Break the curse at the old shrine with the ward charm.',
    needGear: 'charm',
    needText: 'only cold iron breaks what the shrine holds',
    beast: false,
  },
  beast: {
    kind: 'beast',
    verb: 'Drive out the beast',
    title: 'the Mountain Beast',
    objective: 'Drive the Mountain Beast from its den — slay it or flare it off.',
    needGear: 'flare',
    needText: 'the beast fears bright fire more than steel',
    beast: true,
  },
};

// ---- flavour ------------------------------------------------------------------
export const RUMORS = [
  'Some say the prize lies in the Dark Hollow — the stone says otherwise.',
  'A shepherd swears the summit is empty. Shepherds lie about mountains.',
  'Old maps mark the beast in the Pinewood. Old maps are drawn by the afraid.',
];

export const DEATH_CAUSES = {
  wolf: 'torn by a crag wolf',
  beast: 'crushed by the Mountain Beast',
  sentinel: 'broken on a stone sentinel',
  wraith: 'unmade by a wind wraith',
  bat: 'bled out by cave bats',
  cold: 'frozen in the blizzard',
  fall: 'lost to the icefall',
};
