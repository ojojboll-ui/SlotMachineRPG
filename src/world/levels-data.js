// Level design data: room archetypes, encounter templates, threat costs and per-realm generator parameters.
// Read by src/world/maze.js only. Keyed by realm id ('forest', 'mansion', 'crypt'); values here override the
// matching fields of REALMS in data.js for the generator (size, roomMax, chest count).
//
// SOLID PROPS (L.props: { x, y, kind, landmark? }). They block movement like a chest and never block sight.
// Graphics draws them; until a sprite exists the UI draws nothing for the kind. The full list of kinds:
//   forest:  'log'          a fallen trunk, waist high
//            'headstone'    an old grave stone (graveyard rooms set them in rows of three)
//            'standing_stone' landmark: a tall carved menhir (one per arena / vault)
//            'hanging_tree'   landmark: a dead tree with a noose
//   mansion: 'table'        long dining table
//            'piano'        grand piano
//            'sofa'         high-backed sofa
//            'grand_clock'  landmark: a long-case clock taller than a man
//            'organ'        landmark: a chapel organ
//   crypt:   'sarcophagus'  stone coffin, waist high
//            'altar'        a slab altar with candles
//            'idol'         landmark: a squat idol on a plinth
//            'bone_throne'  landmark: a throne of bones
// Pillars are wall tiles (they block sight too); their tiles are also listed in L.pillars for tools and tests.

// Threat cost of an enemy in an encounter budget.
export const THREAT = { ghoul: 2, hound: 2, cultist: 2, servant: 3, shade: 3, priest: 3, drowned: 4, mass: 5 };

// Room archetypes. budget: threat for zone 0 (zone multipliers below). maxN / minN: enemies in the room's group.
//  start     where the hunter wakes; calm
//  boss      the guardian's hall, 4 pillars, boss + 2 escorts by the way out
//  ante      the calm room before the boss: supplies for the boss's weakness
//  arena     the zone's set piece: big, a pillar grid, 4-6 enemies, a cache behind the back line
//  gallery   long room: ranged at the far end behind a pillar row or a prop line
//  vault     dead end: chest(s) and a major pickup, 2-3 guards (the key vaults hold the keys)
//  ambush    flankers out of sight of the entry, bait in the middle
//  skirmish  2-3 enemies
//  rest      the calm beat after an arena: at most a lone sentry
//  choke     small connecting room
export const ARCHETYPES = {
  start:    { budget: 0,  maxN: 0, minN: 0 },
  boss:     { budget: 0,  maxN: 3, minN: 3 },
  ante:     { budget: 0,  maxN: 0, minN: 0 },
  arena:    { budget: 16, maxN: 8, minN: 6, lights: 2 },
  gallery:  { budget: 13,  maxN: 6, minN: 5 },
  vault:    { budget: 10,  maxN: 5, minN: 4 },
  ambush:   { budget: 10, maxN: 5, minN: 4 },
  skirmish: { budget: 10,  maxN: 5, minN: 4 },
  rest:     { budget: 2,  maxN: 1, minN: 0 },
  choke:    { budget: 2,  maxN: 1, minN: 0 },
};
export const ZONE_MULT = [0.7, 1.3, 2.1];
export const KEY_VAULT_MULT = 1.3;
export const FIRST_SKIRMISH_BUDGET = 4;

// Encounter templates. Slots are filled in order until the room's budget is reached (overshoot <= 1), so the
// first slots are the core of the group. role: front (melee near the entry), back (ranged / healer at the far side),
// flank (out of sight of the entry), guard (beside the loot). kinds: room archetypes that may draw the template.
const S = (type, post) => ({ type, post });
export const ENCOUNTERS = {
  forest: [
    // Every forest native is weak to the blade, so a forest group of 3+ always brings a Hollow Servant (weak to the
    // pistol, resists the blade): the sabre alone never answers a whole pack.
    { id: 'pack',  kinds: ['ambush', 'skirmish', 'arena'], minZone: 0, weight: 3, slots: [S('hound', 'flank'), S('servant', 'front'), S('hound', 'flank'), S('ghoul', 'front')] },
    { id: 'vigil', kinds: ['arena', 'skirmish', 'vault', 'gallery'], minZone: 0, weight: 3, slots: [S('ghoul', 'front'), S('cultist', 'back'), S('servant', 'front'), S('cultist', 'back')] },
    { id: 'rite',  kinds: ['arena', 'vault', 'gallery'], minZone: 0, weight: 2, slots: [S('servant', 'front'), S('priest', 'back'), S('ghoul', 'front'), S('hound', 'flank')] },
    { id: 'hunt',  kinds: ['arena', 'ambush', 'gallery'], minZone: 1, weight: 2, slots: [S('hound', 'flank'), S('cultist', 'back'), S('servant', 'front'), S('cultist', 'back'), S('hound', 'flank')] },
    { id: 'pair',  kinds: ['skirmish', 'vault', 'rest', 'choke'], minZone: 0, weight: 1, slots: [S('ghoul', 'front'), S('hound', 'front')] },
  ],
  mansion: [
    { id: 'staff',  kinds: ['arena', 'skirmish', 'vault', 'gallery'], minZone: 0, weight: 3, slots: [S('servant', 'front'), S('cultist', 'back'), S('servant', 'front'), S('priest', 'back')] },
    { id: 'seance', kinds: ['arena', 'gallery', 'vault'], minZone: 0, weight: 2, slots: [S('shade', 'front'), S('priest', 'back'), S('shade', 'front'), S('cultist', 'back')] },
    { id: 'haunt',  kinds: ['ambush', 'skirmish', 'arena'], minZone: 0, weight: 2, slots: [S('shade', 'flank'), S('ghoul', 'front'), S('shade', 'flank'), S('cultist', 'back')] },
    { id: 'choir',  kinds: ['gallery', 'arena'], minZone: 0, weight: 2, slots: [S('servant', 'front'), S('cultist', 'back'), S('cultist', 'back'), S('priest', 'back')] },
    { id: 'pair',   kinds: ['skirmish', 'vault', 'rest', 'choke'], minZone: 0, weight: 1, slots: [S('servant', 'front'), S('ghoul', 'front')] },
  ],
  crypt: [
    { id: 'tide',     kinds: ['arena', 'skirmish', 'vault', 'gallery'], minZone: 0, weight: 3, slots: [S('drowned', 'front'), S('priest', 'back'), S('drowned', 'front'), S('ghoul', 'front')] },
    { id: 'wall',     kinds: ['arena', 'gallery', 'vault'], minZone: 1, weight: 2, slots: [S('mass', 'front'), S('cultist', 'back'), S('cultist', 'back'), S('ghoul', 'front')] },
    { id: 'feast',    kinds: ['arena', 'skirmish', 'ambush'], minZone: 0, weight: 2, slots: [S('ghoul', 'front'), S('drowned', 'front'), S('cultist', 'back'), S('ghoul', 'front'), S('ghoul', 'front')] },
    { id: 'grasp',    kinds: ['ambush', 'skirmish'], minZone: 0, weight: 2, slots: [S('drowned', 'front'), S('ghoul', 'flank'), S('cultist', 'back'), S('ghoul', 'flank')] },
    { id: 'conclave', kinds: ['arena', 'gallery'], minZone: 2, weight: 2, slots: [S('mass', 'front'), S('priest', 'back'), S('cultist', 'back'), S('priest', 'back')] },
    { id: 'choir',    kinds: ['gallery'], minZone: 0, weight: 2, slots: [S('drowned', 'front'), S('cultist', 'back'), S('cultist', 'back'), S('ghoul', 'front')] },
    { id: 'pair',     kinds: ['skirmish', 'vault', 'rest', 'choke'], minZone: 0, weight: 1, slots: [S('ghoul', 'front'), S('drowned', 'front')] },
  ],
};

// Loot classes. Minor pickups may lie about freely; major ones are always behind enemies or in a vault.
export const MINOR = ['bullets', 'shells'];
// What the ante room supplies for the boss's weakness (by attack kind).
export const ANTE_SUPPLY = { blade: 'medkit', shot: 'bullets', scatter: 'shells', heavy: 'cartridges', magic: 'banish' };

// Per-realm generator parameters.
//  size, roomMax       map size and largest room interior side (BSP); maxRooms: more are merged into halls
//  merge, mergePattern chance (%) to merge two neighbouring rooms into a hall, and how the shared wall opens
//  loop                chance (%) for an extra doorway between two rooms of the same zone
//  widen               chance (%) that an open doorway becomes a 2-wide arch
//  doors               chance (%) of a door in an entry doorway of doorKinds rooms, and in any other doorway
//  varietyTries        extra layouts tried for one with both a gallery and an ambush
//  bossMin             smallest boss room area
//  chests              chests per level, the two key chests included
//  enemies, pickups    target range per level (boss excluded); budgetScale tunes the room budgets toward it
//  maxGroup            largest group
//  roster              native enemy types (zone 0 never draws 'mass' or two healers)
//  props, landmarks    solid prop kinds (see the list above)
export const LEVELS = {
  forest: {
    size: 21, roomMax: 9, maxRooms: 10, varietyTries: 8, merge: 35, mergePattern: 'trees', maxMerges: 2, mergeMaxArea: 72, loop: 45, widen: 60,
    doors: { entry: 0, other: 0 }, doorKinds: [], bossMin: 36, chests: 5, enemies: [36, 42], pickups: [22, 26],
    maxGroup: 7, budgetScale: 1.3, trees: true, graveyard: true,
    roster: ['ghoul', 'hound', 'cultist', 'priest', 'servant'],
    props: ['log', 'headstone'], landmarks: ['standing_stone', 'hanging_tree'],
    labels: { start: ['Edge of the Wood'], boss: ['The Shepherd\'s Fold'], ante: ['Quiet Hollow'], arena: ['Clearing', 'Old Graveyard', 'Burnt Glade'],
      gallery: ['Long Ride', 'Bramble Path'], vault: ['Hunter\'s Blind', 'Charnel Pit', 'Woodcutter\'s Hut'], ambush: ['Thicket', 'Fen'],
      skirmish: ['Glade', 'Stump Field'], rest: ['Brook'], choke: ['Gap'] },
  },
  mansion: {
    size: 23, roomMax: 9, maxRooms: 12, merge: 10, mergePattern: 'arch', maxMerges: 2, mergeMaxArea: 72, loop: 45, widen: 0,
    doors: { entry: 100, other: 60 }, doorKinds: ['arena', 'gallery', 'vault'], bossMin: 42, chests: 6, enemies: [40, 46], pickups: [24, 28],
    maxGroup: 8, budgetScale: 1.3,
    roster: ['shade', 'servant', 'cultist', 'priest', 'ghoul'],
    props: ['table', 'piano', 'sofa'], landmarks: ['grand_clock', 'organ'],
    labels: { start: ['Vestibule'], boss: ['The Widow\'s Parlour'], ante: ['Dressing Room'], arena: ['Ballroom', 'Great Hall', 'Dining Hall'],
      gallery: ['Portrait Gallery', 'Long Corridor'], vault: ['Study', 'Strongroom', 'Nursery'], ambush: ['Conservatory', 'Servants\' Hall'],
      skirmish: ['Library', 'Drawing Room', 'Kitchen'], rest: ['Linen Room'], choke: ['Pantry'] },
  },
  crypt: {
    size: 23, roomMax: 10, maxRooms: 11, varietyTries: 8, merge: 30, mergePattern: 'colonnade', maxMerges: 2, mergeMaxArea: 72, loop: 45, widen: 50,
    doors: { entry: 100, other: 25 }, doorKinds: ['arena', 'vault'], bossMin: 42, chests: 6, enemies: [37, 43], pickups: [26, 30],
    maxGroup: 8, budgetScale: 1.3,
    roster: ['drowned', 'mass', 'priest', 'cultist', 'ghoul'],
    props: ['sarcophagus', 'altar'], landmarks: ['idol', 'bone_throne'],
    labels: { start: ['Stair Foot'], boss: ['The Drowned Seal'], ante: ['Antechamber'], arena: ['Undercroft', 'Pillared Hall', 'Cistern'],
      gallery: ['Catacomb Run', 'Burial Gallery'], vault: ['Ossuary', 'Reliquary', 'Sealed Tomb'], ambush: ['Charnel House', 'Flooded Vault'],
      skirmish: ['Crypt', 'Bone Chapel'], rest: ['Niche'], choke: ['Crawlway'] },
  },
};

/** Generator parameters for a realm: the realm's own values with the level designer's overrides. */
export function levelParams(realm) {
  const P = LEVELS[realm.id];
  if (P) return P;
  // an unknown realm: derive what we can from data.js
  return { ...LEVELS.crypt, size: realm.size, roomMax: realm.roomMax + 2, chests: (realm.chests || 4) + 2,
    roster: (realm.enemies || []).map(e => e[0]), props: [], landmarks: [], labels: {} };
}
