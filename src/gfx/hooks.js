// Glue between the game screen (src/ui/app.js) and the renderer: the sprite list for a frame (enemy animation
// frames, corpses, props), particles and dynamic lights for game events. Kept here so the UI can be reworked
// without touching the art.
//
// Graphics API for the UI (everything is generated in code at start-up or on realm entry):
//   SPR = buildSprites()                       sprites.js  SPR[look] = { img, h, frames?: { idle[2], walk[4], attack[2|3],
//                                                          hurt[1], death[4] (last = corpse), summon[1] (bosses) }, eye }
//                                                          props: log table sarcophagus statue bookcase pew altar tombstone
//                                                          barrel cage ({ img, h, prop: 1 }); unknown kinds: SPR[k] lacks img
//   enemyFrame(SPR[look], { die, hurt, atk, walking, summon }, now, id)   sprites.js  the image for an animation state
//   RG = buildRealmGfx(L, realmId, SPR)        realm.js    textures, look (fog, fog2, ambient, rim), light maps, floors, stains
//   view.render({ L, ...RG, sky, cam, sprites, doorAnim, particles: PFX, dyn: PFX.lights(), time })   raycast.js
//        sprite fields: x y img h lift dx flip alpha bright fogK minLight maxLight rimK (1 = target) flash (white 0..1)
//        tintC [r,g,b] + tintK, shadow (radius, 0 = none). view.ms = last render time, view.lightAt(x, y) = light there.
//   PFX = createParticles(); PFX.setRealm(RG, id); PFX.update(dt, cam)   particles.js
//        PFX.spawn(kind, x, y, { z, n, pal, col, to, r, zr })  kinds: blood ichor chunk bone sparks smoke flame leech
//        banish heal gold muzzle motes.  PFX.light(x, y, r, [r,g,b], ms) = a dynamic light (max 6).
//   gfxEvent(e, { PFX, A, cam, run, ENEMIES, WEAPONS })   below: particles + lights for game events, and { type: 'fire', weapon }
//   sceneSprites(L, SPR, A, ENEMIES, cam, now, targetId, RG.dressing)  below: the billboards for a frame
//   FPW = buildFirstPerson(); drawWeapon(ctx, FPW, key, { fire, swing, bob, sway, light }, VW, VH, now)   weapons.js
//   buildSymbols() / symbolWins(img)           icons.js    reel symbols and 4 glint frames for wins
//   presenter.present(canvas, { shake, tint, flash, aberr, bloom })   crt.js

import { enemyFrame } from './sprites.js';

const ICHOR = { drowned: 'ichorGreen', mass: 'gore', waiter: 'ichorGreen', shade: 'ichorViolet', widow: 'ichorViolet' };

/**
 * Billboards for one frame. A(e) is the UI's per-enemy animation state ({ x, y, hurt, atk, die, heal, wake }),
 * targetId the chosen target (it gets a full-strength rim light).
 */
/** Enemies far off are drawn a little larger than life, so a pack across the hall can still be read. */
export const farScale = (h, d) => Math.max(h, Math.min(1.1, h * (1 + 0.3 * Math.max(0, Math.min(1, (d - 2) / 3)))));

export function sceneSprites(L, SPR, A, ENEMIES, cam, now, targetId, dressing) {
  const out = dressing ? dressing.slice() : [];
  for (const d of L.decos) { const s = SPR[d.kind]; if (s && s.img) out.push({ x: d.x + 0.5, y: d.y + 0.5, img: s.img, h: s.h, bright: s.light ? 0.5 : 0, shadow: s.light ? 0 : 0.25 }); }
  for (const p of L.props || []) { const s = SPR[p.kind]; if (s && s.img) out.push({ x: p.x + 0.5, y: p.y + 0.5, img: s.img, h: s.h, shadow: 0.42, minLight: 0.3 }); }
  for (const c of L.chests) { const s = c.open ? SPR.chestOpen : SPR.chest; out.push({ x: c.x + 0.5, y: c.y + 0.5, img: s.img, h: s.h, shadow: 0.3, minLight: 0.45, bright: 0.15 }); }
  for (const p of L.pickups) {
    const s = SPR[{ brass: 'keyBrass', bone: 'keyBone' }[p.kind] || p.kind] || SPR.bullets;
    out.push({ x: p.x + 0.5, y: p.y + 0.5, img: s.img, h: s.h, lift: 0.06 + Math.sin(now / 300 + p.x) * 0.03, bright: 0.35, minLight: 0.6, shadow: 0.16 });
  }
  for (const e of L.enemies) {
    const a = A(e), D = ENEMIES[e.type], s = SPR[D.look]; if (!s) continue;
    if (e.dead && a.die >= 1) { out.push({ x: a.x, y: a.y, img: s.frames ? s.frames.death[s.frames.death.length - 1] : s.img, h: s.h, shadow: 0, minLight: 0.25, fogK: 1 }); continue; }
    const lunge = a.atk > 0 ? Math.sin(a.atk * Math.PI) * 0.12 : 0, toward = Math.hypot(cam.x - a.x, cam.y - a.y) || 1;
    const walking = !e.dead && Math.hypot(e.x + 0.5 - a.x, e.y + 0.5 - a.y) > 0.04;
    const img = enemyFrame(s, { die: e.dead ? Math.max(0.001, a.die) : 0, hurt: a.hurt > 0.25 ? a.hurt : 0, atk: a.atk, walking, summon: a.summon || 0 }, now, e.id);
    out.push({
      x: a.x + (cam.x - a.x) / toward * lunge, y: a.y + (cam.y - a.y) / toward * lunge, img, h: farScale(s.h, toward),
      lift: e.dead ? 0 : Math.sin(now / 420 + e.id) * 0.01,
      flash: a.hurt > 0.82 ? 1 : 0,                                   // one white frame on the hit
      tintC: a.heal > 0.3 ? [90, 255, 110] : e.elite && !e.dead ? [255, 200, 70] : null,      // elites shimmer gold
      tintK: a.heal > 0.3 ? a.heal * 0.5 : e.elite ? 0.16 + Math.sin(now / 260 + e.id) * 0.08 : 0,
      dx: a.hurt > 0 ? a.hurt * 0.04 : 0,
      bright: e.awake ? 0.5 : 0.3, fogK: e.awake ? 0.35 : 0.55, minLight: 0.55,
      rimK: e.id === targetId && !e.dead ? 1.0 : undefined, shadow: D.boss ? 0.45 : 0.3,
    });
  }
  return out;
}

/**
 * Particles and lights for a game event (the same event objects the UI plays). g: { PFX, A, cam, run, ENEMIES, WEAPONS }.
 * Extra event types the UI may send: { type: 'fire', weapon } when the hunter shoots or swings.
 */
export function gfxEvent(e, g) {
  const { PFX, A, cam, ENEMIES } = g;
  const at = en => { const a = A(en), dx = cam.x - a.x, dy = cam.y - a.y, d = Math.hypot(dx, dy) || 1; return { x: a.x + dx / d * 0.22, y: a.y + dy / d * 0.22, h: SPRH(ENEMIES[en.type]) }; };
  switch (e.type) {
    case 'hurt': {
      const p = at(e.enemy), look = ENEMIES[e.enemy.type].look, kind = g.WEAPONS[g.run.weapon]?.kind;
      const n = Math.min(26, 8 + e.n * 1.2), z = p.h * 0.55;
      if (e.mod === 'resist') PFX.spawn('sparks', p.x, p.y, { z, n: 10 });
      const ich = ICHOR[look];
      if (ich === 'gore' || !ich) PFX.spawn('blood', p.x, p.y, { z, n, zr: 0.2 }); else PFX.spawn('ichor', p.x, p.y, { z, n, zr: 0.2, pal: ich });
      if (kind === 'blade' && (look === 'ghoul' || look === 'stag')) PFX.spawn('bone', p.x, p.y, { z, n: 5 });
      if (e.mod === 'weak') PFX.light(p.x, p.y, 2, [1.2, 0.7, 0.3], 140);
      break;
    }
    case 'kill': {
      const p = at(e.enemy), look = ENEMIES[e.enemy.type].look, ich = ICHOR[look];
      PFX.spawn('chunk', p.x, p.y, { z: p.h * 0.5, n: 16, zr: 0.3, pal: ich && ich !== 'gore' ? ich : 'gore' });
      PFX.spawn(ich && ich !== 'gore' ? 'ichor' : 'blood', p.x, p.y, { z: p.h * 0.45, n: 18, zr: 0.3, pal: ich && ich !== 'gore' ? ich : undefined });
      break;
    }
    case 'fire': {
      const fx = cam.x + Math.cos(cam.ang) * 0.45, fy = cam.y + Math.sin(cam.ang) * 0.45;
      if (e.weapon === 'sabre') { PFX.light(fx, fy, 1.5, [1.0, 0.8, 0.5], 90); break; }
      PFX.light(cam.x + Math.cos(cam.ang) * 0.3, cam.y + Math.sin(cam.ang) * 0.3, 4, [2.2, 1.9, 1.3], 90);
      PFX.spawn('smoke', fx, fy, { z: 0.42, n: 3, r: 0.1 });
      break;
    }
    case 'spell': {
      const list = g.run.level.enemies.filter(o => !o.dead && o.awake && Math.hypot(o.x - g.run.level.player.x, o.y - g.run.level.player.y) < 7);
      if (e.key === 'banish') { PFX.spawn('banish', cam.x, cam.y, {}); PFX.light(cam.x, cam.y, 6, [0.6, 1.4, 0.5], 600); }
      for (const o of list) {
        const p = at(o);
        if (e.key === 'flame') { PFX.spawn('flame', p.x, p.y, { z: p.h * 0.3, n: 24, r: 0.35, zr: 0.4 }); PFX.light(p.x, p.y, 3.5, [0.7, 0.3, 1.4], 600); }
        if (e.key === 'leech') { PFX.spawn('leech', p.x, p.y, { z: p.h * 0.5, n: 10, to: { x: cam.x, y: cam.y } }); PFX.light(p.x, p.y, 2.5, [1.4, 0.2, 0.3], 500); }
        if (e.key === 'dread') PFX.spawn('smoke', p.x, p.y, { z: p.h * 0.7, n: 6, r: 0.3, col: 0xff8a3a6a });
      }
      break;
    }
    case 'enemyAtk': {
      const a = A(e.enemy);
      if (e.ranged) { PFX.light(a.x, a.y, 3, [1.6, 1.2, 0.6], 110); PFX.spawn('muzzle', at(e.enemy).x, at(e.enemy).y, { z: 0.55, n: 6 }); }
      break;
    }
    case 'enemyHeal': { if (e.enemy) A(e.enemy).atk = 1; const p = at(e.ally); PFX.spawn('heal', p.x, p.y, { z: 0.3, n: 16, r: 0.3, zr: 0.4 }); PFX.light(p.x, p.y, 3, [0.4, 1.3, 0.5], 500); break; }
    case 'summon': { if (e.enemy) A(e.enemy).atk = 1; const p = at(e.minion); PFX.spawn('flame', p.x, p.y, { z: 0.2, n: 26, r: 0.5, col: 0xffff3aff }); PFX.light(p.x, p.y, 3.5, [1.3, 0.3, 1.3], 600); break; }
    case 'key': case 'weapon': { const fx = cam.x + Math.cos(cam.ang) * 0.8, fy = cam.y + Math.sin(cam.ang) * 0.8; PFX.spawn('gold', fx, fy, { z: 0.3, n: 14 }); break; }
  }
}
let SPRH = D => (D.boss ? 1.35 : 0.9);
/** Let gfxEvent know sprite heights (optional). */
export function setSpriteHeights(SPR) { SPRH = D => (SPR[D.look] ? SPR[D.look].h : 0.9); }
