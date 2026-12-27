// Audio check: builds every sound and song the way the game does, prints length / peak / loudness / crest per SFX,
// loudness per category, music and ambience levels, build time and memory, and checks the limits in
// docs/design/audio.md section 7. Exit code 1 if any check fails.
//   node tools/audio-check.mjs              table + checks
//   node tools/audio-check.mjs --quiet      checks only
//   node tools/audio-check.mjs --wav DIR    also write 16-bit WAVs of every SFX, bed and song (for listening)
import { mkdirSync, writeFileSync } from 'node:fs';
import { SR, loudOut as loud, peak, db, rms } from '../src/audio/dsp.js';
import { buildAll, buildAmb, rawBytes, unpack, BUS_LEVEL, MUSIC_LEVEL, AMB_LEVEL } from '../src/audio/engine.js';
import { SFX_META, LEVEL, metaOf, CATEGORY } from '../src/audio/extra.js';
import { makeSuite, composeSong, THREAT_GAINS, FULL_GAINS, LAYERS, SONG_IDS, REALM_IDS } from '../src/audio/music.js';
import { renderSong, maxVoicesPerStep, wav, bandShare, seamClick } from '../src/audio/render.js';

const args = process.argv.slice(2), quiet = args.includes('--quiet'), wavDir = args.includes('--wav') ? args[args.indexOf('--wav') + 1] : null;
const log = (...a) => { if (!quiet) console.log(...a); };
const fails = [];
const check = (ok, msg) => { if (!ok) fails.push(msg); return ok; };
const f1 = x => x.toFixed(1), f2 = x => x.toFixed(2);

// --------------------------------------------------------------------------------------------- build
const t0 = performance.now(), c0 = process.cpuUsage();
const { raw, ms, sfxMs, musicMs } = buildAll();
const cu = process.cpuUsage(c0), cpuMs = (cu.user + cu.system) / 1000;
const ambT = performance.now(), amb = Object.fromEntries(REALM_IDS.map(r => [r, buildAmb(r)])), ambMs = performance.now() - ambT;
const bytes = rawBytes(raw), ambBytes = Object.values(amb).flat().reduce((n, b) => n + b.p.d.byteLength, 0);
const heap = process.memoryUsage();
log(`build ${f1(ms)} ms wall, ${f1(cpuMs)} ms CPU (sfx ${f1(sfxMs)}, instruments+drums ${f1(musicMs)}), ambience beds ${f1(ambMs)} ms for all three realms`);
log(`raw buffers ${f2(bytes / 1048576)} MB (16-bit), beds ${f2(ambBytes / 1048576)} MB for all three realms (one at a time in play); heap used ${f1(heap.heapUsed / 1048576)} MB`);
check(Math.min(ms, cpuMs) <= 1000, `build ${f1(ms)} ms wall / ${f1(cpuMs)} ms CPU > 1000 ms`);
check(bytes + ambBytes / 3 <= 9 * 1048576, `raw buffers ${f2(bytes / 1048576)} MB > 9 MB`);

// --------------------------------------------------------------------------------------------- SFX table
const S = {}; for (const k in raw.sfx) S[k] = unpack(raw.sfx[k]);
const rows = Object.keys(S).sort((a, b) => metaOf(a).cat.localeCompare(metaOf(b).cat) || a.localeCompare(b));
log('\nname                 cat       len s   peak   loud dB  target  crest dB');
const perCat = {};
for (const k of rows) {
  const f = S[k], m = metaOf(k), L = db(loud(f)), P = peak(f);
  (perCat[m.cat] ||= []).push(L);
  log(`${k.padEnd(20)} ${m.cat.padEnd(8)} ${f2(f.length / SR).padStart(6)} ${f2(P).padStart(6)} ${f1(L).padStart(8)} ${String(m.db).padStart(7)} ${f1(db(P) - L).padStart(9)}`);
  check(!f.some(Number.isNaN), `${k}: NaN`);
  check(Math.abs(L - m.db) <= 1.5, `${k}: loudness ${f1(L)} dB, target ${m.db} +-1.5`);
  check(P <= 0.951, `${k}: peak ${f2(P)} > 0.95`);
  check(f.length / SR <= 6.05, `${k}: ${f2(f.length / SR)} s long`);
}
check(rows.every(k => SFX_META[k]), `SFX without a category: ${rows.filter(k => !SFX_META[k]).join(' ')}`);
log('\ncategory   target  min loud  max loud  bus    at master input (dBFS, loudest 100 ms)');
for (const c in perCat) {
  const [bus] = CATEGORY[c], g = bus === 'amb' ? AMB_LEVEL : BUS_LEVEL[bus] ?? 1, L = perCat[c];
  log(`${c.padEnd(10)} ${String(LEVEL[c]).padStart(6)} ${f1(Math.min(...L)).padStart(9)} ${f1(Math.max(...L)).padStart(9)}  ${bus.padEnd(7)} ${f1(LEVEL[c] + db(g) + db(0.8))}`);
}

// --------------------------------------------------------------------------------------------- specific limits
const len = k => S[k].length / SR;
for (const [k, max] of Object.entries({ sabre: 0.35, revolver: 0.5, coachgun: 0.95, rifle: 1.25, dryfire: 0.1 })) check(len(k) <= max, `${k} ${f2(len(k))} s > ${max}`);
for (const [k, want] of Object.entries({ banish: 0.8, flame: 1.1, leech: 0.9, dread: 1.4, medkit: 0.6 })) check(Math.abs(len(k) - want) <= 0.1, `${k} ${f2(len(k))} s, spec ${want} +-0.1`);
for (const k in S) if (k.startsWith('v_')) check(len(k) <= 1.6, `${k} ${f2(len(k))} s > 1.6`);
const sabreHi = bandShare(S.sabre, 1500, SR / 2), cgMid = bandShare(S.coachgun, 150, 800), rvMid = bandShare(S.revolver, 150, 800);
log(`\nsabre energy above 1.5 kHz ${f1(sabreHi * 100)} %, 150-800 Hz share: coach gun ${f1(cgMid * 100)} %, revolver ${f1(rvMid * 100)} %`);
check(sabreHi >= 0.7, `sabre energy > 1.5 kHz ${f1(sabreHi * 100)} % < 70 %`);
check(cgMid > rvMid, `coach gun 150-800 Hz share ${f1(cgMid * 100)} % not above revolver ${f1(rvMid * 100)} %`);
const out = k => db(loud(S[k])) + db(BUS_LEVEL[metaOf(k).bus] ?? 1);
log(`growl ${f1(db(loud(S.rifle)) - db(loud(S.growl)))} dB under rifle in the buffers, ${f1(out('rifle') - out('growl'))} dB after the buses`);
check(out('rifle') - out('growl') >= 6, 'growl not 6 dB under rifle at the bus outputs');
for (const k of ['spinLoop', 'gambleLoop', 'nearMiss']) { const { jump, click } = seamClick(S[k]); log(`${k} seam jump ${jump.toFixed(4)}, click ${click.toFixed(4)}`); check(click < 0.02, `${k} loop seam click ${click.toFixed(4)}`); }

// --------------------------------------------------------------------------------------------- ambience
log('');
for (const r of REALM_IDS) {
  const beds = amb[r].map(b => unpack(b.p)), n = Math.max(...beds.map(b => b.length)), sum = new Float32Array(n);
  for (const b of beds) for (let i = 0; i < n; i++) sum[i] += b[i % b.length];
  const L = db(rms(sum));
  for (const [i, b] of beds.entries()) {
    const { jump, click } = seamClick(b), seam = jump;
    check(click < 0.02, `${r} bed ${amb[r][i].name} seam click ${click.toFixed(4)}`);
    check(b.length / SR <= 6.5, `${r} bed ${amb[r][i].name} ${f2(b.length / SR)} s > 6.5`);
    log(`amb ${r.padEnd(8)} ${amb[r][i].name.padEnd(7)} ${f2(b.length / SR)} s  rms ${f1(db(rms(b)))} dB  seam jump ${seam.toFixed(4)}, click ${click.toFixed(4)}`);
  }
  log(`amb ${r.padEnd(8)} total rms ${f1(L)} dB (target -26 +-2), at master input ${f1(L + db(AMB_LEVEL) + db(0.8))} dBFS`);
  check(Math.abs(L + 26) <= 2, `${r} ambience ${f1(L)} dB, target -26 +-2`);
}

// --------------------------------------------------------------------------------------------- music
log('\nsong            bpm  bar  bars  max voices/step  layers                         loud dB at master input (threat 0 / 1 / 2 / 3)');
const musicGain = 0.5 * MUSIC_LEVEL * 0.8;
for (const id of SONG_IDS) {
  const s = makeSuite(id), layers = new Set(s.events.map(e => e[4])), mv = maxVoicesPerStep(s);
  check(mv <= 12, `${id}: ${mv} voices on one step > 12`);
  check(JSON.stringify(composeSong(id).events) === JSON.stringify(s.events), `${id}: not deterministic`);
  check(s.events.every(e => raw.inst[e[1]] || raw.drum[e[1]]), `${id}: unknown voice`);
  if (REALM_IDS.includes(id)) check(LAYERS.every(l => layers.has(l)), `${id}: missing layers ${LAYERS.filter(l => !layers.has(l))}`);
  const levels = (s.layered ? THREAT_GAINS : [0, 1, 2, 3].map(FULL_GAINS)).map(g => renderSong(raw, s, g, 1, musicGain));
  const L = levels.map(b => db(loud(b))), P = Math.max(...levels.map(peak));
  log(`${id.padEnd(15)} ${String(s.bpm).padStart(3)} ${String(s.barSteps).padStart(4)} ${String(s.bars).padStart(5)} ${String(mv).padStart(16)}  ${[...layers].join(' ').padEnd(30)} ${L.map(f1).join(' / ')}  (peak ${f2(P)})`);
  check(P < 1, `${id}: rendered peak ${f2(P)} at the default music level`);
  if (wavDir) { mkdirSync(wavDir + '/music', { recursive: true }); levels.forEach((b, t) => { if (s.layered || t === 0) writeFileSync(`${wavDir}/music/${id.replace(':', '-')}${s.layered ? '-threat' + t : ''}.wav`, wav(b.map(x => x / musicGain * 0.3))); }); }
}
check(makeSuite('mansion').barSteps === 12, 'manor suite is not in 12-step bars');

if (wavDir) {
  mkdirSync(wavDir + '/sfx', { recursive: true }); mkdirSync(wavDir + '/amb', { recursive: true });
  for (const k in S) writeFileSync(`${wavDir}/sfx/${k}.wav`, wav(S[k]));
  for (const r of REALM_IDS) for (const b of amb[r]) writeFileSync(`${wavDir}/amb/${r}-${b.name}.wav`, wav(unpack(b.p)));
  log(`\nWAVs written to ${wavDir}`);
}
log(`\ntotal ${f1(performance.now() - t0)} ms`);
if (fails.length) { console.error(`\naudio-check: ${fails.length} failed\n  ` + fails.join('\n  ')); process.exit(1); }
console.log(`audio-check: all checks passed (${rows.length} SFX, ${SONG_IDS.length} songs, build ${f1(ms)} ms, ${f2(bytes / 1048576)} MB)`);
