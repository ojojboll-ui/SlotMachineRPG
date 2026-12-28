// Game data for the dungeon: the hunter, weapons, black magic, enemies, realms and what each reel symbol means down
// here. Nothing in this file touches credits. The slot machine in src/slot/ is the same certified machine as in
// One-Armed Hero; the dungeon only reads its outcomes.

export const HERO = { hp: 60, medkitHeal: 25, startMedkits: 2, startBullets: 12 };

// Whiff pity: an attack spin that deals nothing steadies the hand. The next strike that lands gets +3 per whiff (max 9).
export const STEADY = { per: 3, max: 9 };

// The symbol keys are those of src/slot/machine.js. Only names and pictures change.
export const THEME = {
  crown:  { name: 'Elder Sign',      short: 'ELDER SIGN' },
  tome:   { name: 'Forbidden Tome',  short: 'TOME' },
  flask:  { name: 'Laudanum',        short: 'LAUDANUM' },
  sword:  { name: 'Sabre',           short: 'SABRE' },
  fire:   { name: 'Gunshot',         short: 'GUNSHOT' },
  shield: { name: 'Lantern Ward',    short: 'WARD' },
  eye:    { name: 'The Open Eye (Wild)', short: 'EYE' },
  obol:   { name: 'Silver Bullet',   short: 'SILVER' },
  moon:   { name: 'Blood Moon',      short: 'BLOOD MOON' },
  skull:  { name: 'Skull',           short: 'SKULL' },
};

// Weapons decide which symbols on the middle row strike, how far, and how wide.
//  row:    damage per matching cell on the middle row
//  range:  reach in tiles (1 = next to you, diagonals included)
//  ammo:   the pouch a paid spin draws one round from
//  spread: share of the damage that also hits every enemy next to the target
//  noise:  gunfire wakes every sleeping enemy within this many steps (the sabre is silent)
//  knockback (coach gun): a strike of at least this much pushes the target one tile away; into a wall or another
//            enemy it deals slam damage instead (to both)
//  pierce (rifle): damage beyond what kills the target goes on to the next enemy on the same line
//  riposte (sabre): lanterns on the middle row block wardRow each, and any lantern returns the first melee blow for this
export const WEAPONS = {
  sabre:    { name: 'Cavalry Sabre',    short: 'SABRE',   key: 'sword', row: 3, range: 1, ammo: null, kind: 'blade', noise: 0, riposte: 3, wardRow: 3 },
  revolver: { name: 'Service Revolver', short: 'REVOLV',  key: 'fire',  row: 5, range: 5, ammo: 'bullets', kind: 'shot', noise: 9 },
  shotgun:  { name: 'Coach Gun',        short: 'SHOTGN',  key: 'fire',  row: 5, range: 3, ammo: 'shells', spread: 0.6, kind: 'scatter', noise: 12, knockback: 8, slam: 3 },
  rifle:    { name: 'Elephant Rifle',   short: 'RIFLE',   key: 'fire',  row: 8, range: 10, ammo: 'cartridges', kind: 'heavy', noise: 14, pierce: true },
};
// Attack kinds. Every enemy is weak to some (double damage) and resists others (half damage).
export const KINDS = { blade: 'Blade', shot: 'Pistol', scatter: 'Scatter', heavy: 'Heavy', magic: 'Magic' };
// The weakness rules, said plainly (rules screen and target card).
export const WEAK_RULES = [
  'Those who strike from afar are weak up close: blade and scatter.',
  'The big and slow are weak to heavy rounds from afar.',
  'The swift and swarming are weak to a spread of shot.',
  'The dead and the unseen are weak to magic.',
];
export const WEAK_MULT = 2, RESIST_MULT = 0.5;
export const WEAPON_ORDER = ['sabre', 'revolver', 'shotgun', 'rifle'];
export const AMMO_NAMES = { bullets: 'rounds', shells: 'shells', cartridges: 'cartridges' };

// Black magic. Found as pages of forbidden books; casting needs no spin but takes a turn.
export const SPELLS = {
  banish: { name: 'Sign of Banishing', short: 'BANISH', desc: '25 damage to your target.', dmg: 25, noise: 6 },
  flame:  { name: 'Black Flame',       short: 'FLAME',  desc: '9 damage to every enemy you can see.', dmg: 9, all: true, noise: 6 },
  leech:  { name: 'Blood Leech',       short: 'LEECH',  desc: '14 damage to your target, and you heal as much.', dmg: 14, leech: true, noise: 6 },
  dread:  { name: 'Veil of Dread',     short: 'DREAD',  desc: 'Every enemy you can see loses its next 2 turns, and whatever it was readying.', stun: 2, all: true, noise: 6 },
};
export const SPELL_ORDER = ['banish', 'flame', 'leech', 'dread'];

// Every winning line fires its symbol's power, whatever weapon is drawn.
export const LINE_HIT = { 3: 6, 4: 14, 5: 32 };     // sabre and gunshot lines
export const LINE_WARD = { 3: 5, 4: 10, 5: 22 };    // block until the enemies' next blow
export const LINE_HEAL = { 3: 6, 4: 12, 5: 25 };
export const LINE_TOME = { 3: 4, 4: 10, 5: 24 };    // eldritch damage; the target also loses turns
export const TOME_STUN = { 3: 1, 4: 2, 5: 3 };
export const ROW_TOME = 1;                          // each tome on the row whispers for 1
export const ROW_WARD = 2;                          // each lantern on the row blocks 2
export const EYE_HIT = 3;                           // each reel the Eye covers
export const SILVER_HIT = 3;                        // each silver bullet in Hold & Spin
export const SILVER_GRAND = 60;                     // a full screen of silver

// What a chest gives for what the reels show.
export const CHEST = {
  bulletsPerGun: 1,             // each gunshot on the row
  bulletLine: { 3: 4, 4: 8, 5: 16 },
  shellLine: { 3: 3, 4: 6, 5: 12 },  // gunshot lines also give shells once you carry the coach gun
  medkitLine: { 3: 1, 4: 2, 5: 3 },
  wardLine: { 3: 6, 4: 12, 5: 25 },   // a lasting ward that soaks damage before health
  hpLine: { 3: 5, 4: 10, 5: 20 },     // elder sign line: more maximum health
  spellLine: { 3: 1, 4: 2, 5: 3 },    // tome line: pages of black magic
  honeLine: { 3: 1, 4: 1, 5: 2 },     // sabre line: the sabre gets sharper
  silverPerObol: 1,                    // each silver bullet anywhere: one rifle cartridge
  wardPerLantern: 2,                   // each lantern on the row
  flasksForMedkit: 2,                  // two or more laudanum on the row: a medkit
  tomesForSpell: 2,                    // two or more tomes on the row: a page of black magic
};

// Enemies. Their actions are fixed and shown a turn ahead (e.intent); the randomness lives in the reels.
//  hp; atk: the damage of the blow they show; range in tiles (1 = melee); speed (moves per turn); sight in tiles.
//  pattern:  melee   step in, show a strike, hit next turn (step away and it pursues: 1 step, half damage)
//            lunge   from 2-3 tiles away, bound up to 2 tiles and strike in the same turn
//            ranged  aim one turn (needs a clear line), fire the next; break the line to waste the shot
//            brute   wind up a smash over 3 tiles in an arc, smash next turn; slow (moves every other turn)
//            sweep   (immobile) wind up a sweep over 3 tiles within reach 2
// weak / resist: attack kinds that do double / half damage. Those who strike from afar are weak up close; the quick
// are weak to a spread of shot; the huge are weak to heavy rounds; the dead and the unseen are weak to magic.
// role is what makes each one worth killing first:
//   ranged  hits from afar        fast   lunges from afar      heal   mends the most hurt ally in sight
//   tank    slow, hits very hard  phase  walks through doors   summon calls a minion every few turns
// unmoved: knockback cannot push it (slams it for the extra damage instead). tell: one line for the target card.
export const ENEMIES = {
  ghoul:    { name: 'Ghoul',           hp: 11, atk: 3,  range: 1, speed: 1, sight: 7, look: 'ghoul', pattern: 'melee', weak: ['blade'], resist: [],
              tell: 'Closes in and claws.' },
  hound:    { name: 'Fen Hound',       hp: 8,  atk: 3,  range: 1, speed: 2, sight: 9, look: 'hound', role: 'fast', pattern: 'lunge', weak: ['scatter', 'blade'], resist: ['heavy'],
              tell: 'Lunges from three tiles away.' },
  cultist:  { name: 'Hooded Cultist',  hp: 10, atk: 4,  range: 5, speed: 1, sight: 8, look: 'cultist', role: 'ranged', pattern: 'ranged', keep: 3, drops: 'bullets', weak: ['blade', 'scatter'], resist: ['shot'],
              tell: 'Aims, then fires. Break its line of sight.' },
  shade:    { name: 'Shade',           hp: 13, atk: 4,  range: 1, speed: 1, sight: 8, look: 'shade', role: 'phase', pattern: 'melee', unmoved: true, weak: ['magic'], resist: ['shot', 'heavy'],
              tell: 'Drifts through doors. Shrugs off being pushed.' },
  servant:  { name: 'Hollow Servant',  hp: 16, atk: 4,  range: 1, speed: 1, sight: 6, look: 'servant', pattern: 'melee', guard: true, weak: ['shot'], resist: ['blade'],
              tell: 'Shields the cultists behind it.' },
  drowned:  { name: 'Drowned One',     hp: 18, atk: 4,  range: 1, speed: 1, sight: 7, look: 'drowned', pattern: 'melee', relentless: true, weak: ['heavy', 'magic'], resist: ['shot'],
              tell: 'Relentless: follows and strikes at full force.' },
  mass:     { name: 'Crawling Mass',   hp: 28, atk: 11, range: 1, speed: 1, sight: 6, look: 'mass', role: 'tank', pattern: 'brute', slow: true, unmoved: true, weak: ['heavy'], resist: ['blade', 'scatter'],
              tell: 'Winds up a crushing smash. Step back.' },
  priest:   { name: 'Cult Priest',     hp: 13, atk: 3,  range: 5, speed: 1, sight: 8, look: 'priest', role: 'heal', pattern: 'ranged', keep: 3, heal: 8, drops: 'cartridges', weak: ['blade', 'scatter'], resist: ['magic'],
              tell: 'Mends the most hurt ally, else shoots.' },
  // bosses guard the way out of each realm and call for help; phase 2 at half health
  stag:     { name: 'The Antlered Shepherd',  hp: 70,  atk: 8,  range: 1, speed: 1, sight: 7, look: 'stag', boss: true, role: 'summon', pattern: 'melee', summon: 'hound', every: 4, charge: 12, unmoved: true, weak: ['blade'], resist: ['magic'],
              tell: 'Calls hounds. Wounded, it charges in a line: sidestep.' },
  widow:    { name: 'The Widow in the Paper', hp: 95,  atk: 8,  range: 4, speed: 1, sight: 7, look: 'widow', boss: true, role: 'summon', pattern: 'ranged', summon: 'shade', every: 4, shroud: true, weak: ['scatter', 'blade'], resist: ['shot'],
              tell: 'Calls shades. Wounded, she hides in paper: only blade and scatter bite.' },
  waiter:   { name: 'That Which Waits Below', hp: 130, atk: 10,  range: 2, speed: 0, sight: 7, look: 'waiter', boss: true, role: 'summon', pattern: 'sweep', summon: 'drowned', every: 3, grasp: true, unmoved: true, weak: ['heavy'], resist: ['blade'],
              tell: 'Sweeps all within two tiles. Wounded, it drags you in: break its sight.' },
};
// Older screens read dmg as [min, max]; the blow is fixed now.
for (const E of Object.values(ENEMIES)) E.dmg = [E.atk, E.atk];

// Elites: zone 2 of every realm (the forest from zone 1, at half the rate), one per pack. Gold outline, name prefix.
export const ELITE = { hpMult: 1.5, forestZone: 1, forestChance: 50, drops: [['shells', 3], ['banish', 2], ['medkit', 1]] };
export const ELITES = {
  frenzied: { name: 'Frenzied', desc: 'Faster, and lunges like a hound.' },
  warded:   { name: 'Warded',   desc: 'The first hit each turn is halved.' },
  vengeful: { name: 'Vengeful', desc: 'Bursts for 6 on every tile around it when it dies. Kill it from afar.', dmg: 6 },
  shepherd: { name: 'Shepherd', desc: 'Mends every pack-mate in sight for 2 each turn.', heal: 2 },
  herald:   { name: 'Herald',   desc: 'Calls a pack-mate every 4 turns (2 at most).', every: 4, max: 2 },
};
export const ELITE_ORDER = ['frenzied', 'warded', 'vengeful', 'shepherd', 'herald'];

export const ROLE_TAGS = { ranged: 'RANGED', fast: 'FAST', heal: 'HEALER', tank: 'BRUTE', phase: 'PHASES', summon: 'SUMMONER' };

// size: tiles across; roomMax: largest room interior; density: enemies per 16 tiles of room
const LOOT_EARLY = [['bullets', 5], ['shells', 3], ['cartridges', 2], ['medkit', 2], ['banish', 2], ['flame', 1], ['leech', 1]];
const LOOT_LATE = [['bullets', 5], ['shells', 3], ['cartridges', 2], ['medkit', 2], ['banish', 2], ['flame', 1], ['leech', 2], ['dread', 1]];
export const REALMS = [
  { id: 'forest', name: 'The Black Wood', sub: 'Chapter I', size: 21, roomMax: 7, density: 1.1,
    enemies: [['ghoul', 4], ['hound', 3], ['cultist', 2], ['priest', 1]], boss: 'stag', chests: 4, loot: LOOT_EARLY, weapons: [['shotgun', 0], ['rifle', 1]],
    music: 'calm', fog: [26, 20, 46], fogDist: 8, sky: true, deco: ['grave', 'grave', 'stump', 'bones'], light: 'lamp', exit: 'gate',
    intro: 'The letter spoke of a manor beyond the wood. The trees lean closer as you walk.' },
  { id: 'mansion', name: 'Ashcombe Manor', sub: 'Chapter II', size: 23, roomMax: 7, density: 1.2,
    enemies: [['shade', 3], ['servant', 3], ['cultist', 3], ['priest', 2], ['ghoul', 1]], boss: 'widow', chests: 5, loot: LOOT_LATE, weapons: [],
    music: 'map', fog: [22, 10, 26], fogDist: 7.5, sky: false, deco: ['candles', 'armchair', 'clock'], light: 'candles', exit: 'stairs',
    intro: 'Every portrait in the hall has the same red eyes. The door locks behind you.' },
  { id: 'crypt', name: 'The Crypt Beneath', sub: 'Chapter III', size: 25, roomMax: 8, density: 1.25,
    enemies: [['drowned', 3], ['mass', 2], ['priest', 2], ['cultist', 2], ['ghoul', 2]], boss: 'waiter', chests: 5, loot: LOOT_LATE, weapons: [],
    music: 'title', fog: [8, 4, 10], fogDist: 6.5, sky: false, deco: ['bones', 'bones', 'brazier'], light: 'brazier', exit: 'seal',
    intro: 'Below the manor the stone is wet and warm. Something vast is breathing.' },
];

export const KEY_NAMES = { brass: 'Brass Key', bone: 'Bone Key' };
