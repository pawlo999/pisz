// node test/e2e.test.mjs [webkit|chromium|all]
// The real app in a real browser engine, driven like a child and a parent.
// Needs the app served: python3 serve.py 8791 (PISZ_URL overrides).
import { createRequire } from 'module';
import { childify, scribble } from './childify.mjs';
import { launch, open, draw, sleep, until, templateStrokes, IPAD, IPAD_LAND, BASE as BASE_URL } from './harness.mjs';
import { playSitting } from './play.mjs';
import worker from '../sync/src/worker.js';
import { fakeKV } from './fakekv.mjs';
const require = createRequire(import.meta.url);
const P = require('../engine.js');

const which = process.argv[2] || 'all';
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { c ? (pass++, console.log('  ✓ ' + m)) : (fail++, console.log('  ✗ ' + m + (x ? '   <- ' + x : ''))); };
const DAY = 86400000;
const SYNC = 'https://pisz-sync.pawlo999.workers.dev';

function rowsFor(g, lv, t0) {
  const out = []; let t = t0;
  if (lv >= 1) out.push({ t: t++, l: 'pl', g, st: 'R', ok: 1 });
  if (lv >= 2) out.push({ t: t++, l: 'pl', g, st: 'T', ok: 1 });
  if (lv >= 3) out.push({ t: t++, l: 'pl', g, st: 'C', ok: 1 });
  /* from memory 15 minutes after the copy: sooner is a copy since b15 */
  if (lv >= 4) out.push({ t: t + 15 * 60000, l: 'pl', g, st: 'M', ok: 1 });
  if (lv >= 5) out.push({ t: t + DAY, l: 'pl', g, st: 'M', ok: 1 });
  return out;
}
function seedLog(spec, daysAgo = 3) {
  let t = Date.now() - daysAgo * DAY, log = [];
  for (const [g, lv] of spec) { log = log.concat(rowsFor(g, lv, t)); t += 100; }
  return log;
}
const SHAPES2 = [['|', 2], ['-', 2], ['o', 2]];
const state = page => page.evaluate(() => {
  const a = window.__pisz;
  return { screen: a.current(), st: a.STEP && a.STEP.st, ready: !!(a.STEP && a.STEP.ready), g: a.STEP && a.STEP.g && a.STEP.g.id,
           item: a.RUN && a.RUN.item.g, rows: a.LOG.length, items: a.SES && a.SES.items.map(i => i.g + ':' + i.steps.join('')) };
});
const ready = (page, st, ms = 15000) => until(page, s => { const a = window.__pisz; return a.STEP && a.STEP.ready && !a.STEP.intro && (!s || a.STEP.st === s); }, st, ms, 'step ' + st);
/* one sitting of exactly these items, started on the first */
const sitting = (page, items) => page.evaluate(items => { const s = window.__pisz.SES; s.items = items; s.done = {}; window.__pisz.runItem(0); }, items);
async function enter(page) {
  await page.click('#avatar'); await sleep(2100);
  await page.click('.flag[data-lang="pl"]'); await sleep(300);
}
async function runItemOf(page, g) {
  const i = await page.evaluate(g => window.__pisz.SES.items.findIndex(it => it.g === g), g);
  if (i < 0) throw new Error(g + ' not in this sitting: ' + JSON.stringify((await state(page)).items));
  await page.evaluate(i => window.__pisz.runItem(i), i);
}
const rowsOf = (page, g) => page.evaluate(g => window.__pisz.LOG.filter(r => r.g === g).map(r => ({ st: r.st, ok: r.ok, e: r.e || '', h: r.h || 0, s: !!r.s })), g);
function speechOk(said) {
  const bare = said.filter(s => s.trim().length <= 1);
  const unsafe = said.filter(s => /^(ą|ę|ń|ó|ø|å) /.test(s));
  const upper = said.filter(s => s !== s.toLowerCase());
  return { good: !bare.length && !unsafe.length && !upper.length, why: JSON.stringify({ bare, unsafe, upper }) };
}

/* b15 (his calls of 12 Nov): where a letter starts, on the model; her name
   without the model; the crayon prompt after her name, once a day.
   PISZ_ONLY=b15 runs just these.                                        */
const greenOnModel = page => page.evaluate(() => {
  const c = document.getElementById('modelc'), x = c.getContext('2d');
  if (!c.width || !c.height) return 0;
  const d = x.getImageData(0, 0, c.width, c.height).data; let n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200 && d[i + 1] > 130 && d[i] < 70 && d[i + 2] < 110) n++;
  return n;
});
const modelOn = page => page.evaluate(() => document.getElementById('model').classList.contains('on'));
function nameDays(name, days) {
  const out = [];
  for (let d = days; d >= 1; d--) name.split('').forEach((g, i) => out.push({ t: Date.now() - d * DAY + i, l: 'pl', g, st: 'N', ok: 1 }));
  return out;
}
async function b15(b) {
  console.log('\nb15: the parent report says why a letter is not in her sittings');
  {
    const log = seedLog([...SHAPES2, ['/', 2], ['C', 3], ['Ć', 2], ['Z', 3]], 6);
    [3, 2, 1].forEach(d => log.push({ t: Date.now() - d * DAY, l: 'pl', g: 'Z', st: 'M', ok: 0, e: 'shape' }));
    const { page, errors } = await open(b, { seed: { name: 'ADA', lang: 'pl' }, log });
    await page.dispatchEvent('#gear', 'mousedown'); await sleep(1350); await page.dispatchEvent('#gear', 'mouseup');
    await page.click('#statsbtn'); await sleep(300);
    const txt = await page.textContent('#rep');
    ok(/resting until \d\d\.\d\d/.test(txt), 'three misses alone: "resting until <date>"', (txt.match(/resting[^,]{0,30}/) || [''])[0]);
    ok(/waits for C from memory/.test(txt), 'Ć: "waits for C from memory"');
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }
  console.log('\nb15: the copy model shows where every line starts');
  {
    const { page, errors } = await open(b, { seed: { name: 'ADA', lang: 'pl' }, log: seedLog([...SHAPES2, ['E', 2], ['C', 4], ['L', 4]]) });
    await enter(page);
    await sitting(page, [{ g: 'E', why: 't', steps: ['C'] }]);
    await ready(page, 'C', 20000); await sleep(300);
    const g1 = await greenOnModel(page);
    ok(g1 > 200, 'copying E: green starts, arrows and numbers on the model', 'green px ' + g1);
    await page.click('#model');
    await until(page, () => !window.__pisz.DEMO_ON, null, 15000, 'replay end').catch(() => {});
    await sleep(800);
    const g2 = await greenOnModel(page);
    ok(g2 > 200, 'after the replay on tap they are painted again', 'green px ' + g2);
    await page.evaluate(() => document.getElementById('wback').click()); await sleep(300);
    await sitting(page, [{ g: 'Ć', why: 't', steps: ['C'] }]);
    await ready(page, 'C', 20000); await sleep(300);
    const gc = await greenOnModel(page), ge = g1;
    ok(gc > 50 && gc < ge, 'Ć: one start (the arc), none on the accent', `Ć ${gc}, E ${ge}`);
    await page.evaluate(() => document.getElementById('wback').click()); await sleep(300);
    await sitting(page, [{ g: 'L', why: 't', steps: ['M'] }]);
    await ready(page, 'M', 20000);
    ok(!(await modelOn(page)), 'from memory: still no model');
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }
  console.log('\nb15: her name without the model, and to paper once a day');
  {
    const log = seedLog([...SHAPES2, ['/', 2], ['\\', 2], ['A', 3], ['D', 3]], 4).concat(nameDays('ADA', 2));
    const { page, errors, said } = await open(b, { seed: { name: 'ADA', lang: 'pl' }, log });
    await enter(page);
    await runItemOf(page, 'ADA');
    await ready(page, 'N');
    ok(!(await modelOn(page)), 'every letter right on two days: the name is written without the model');
    ok(await page.evaluate(() => document.querySelectorAll('#namestrip canvas.cur').length === 1), 'the strip still shows which letter is next');
    const inked = await page.evaluate(() => [...document.querySelectorAll('#namestrip canvas')].map(c => {
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i] > 40) n++;
      return n;
    }));
    ok(inked.every(n => n === 0), 'but not the letters themselves: nothing to copy from (review)', JSON.stringify(inked));
    // a miss on the first A: its model comes back for the retry
    await draw(page, [[{ x: 0, y: 50 }, { x: 30, y: 52 }, { x: 60, y: 50 }, { x: 90, y: 52 }]]);
    await until(page, () => document.getElementById('model').classList.contains('on'), null, 15000, 'model back').catch(() => {});
    ok(await modelOn(page), 'a missed letter gets its model back for its retry');
    const miss = await page.evaluate(() => window.__pisz.LOG.filter(r => r.st === 'N').pop());
    ok(miss.ok === 0 && miss.nm === 1, 'the miss is logged as an N row with nm:1 (no model)', JSON.stringify({ ok: miss.ok, nm: miss.nm }));
    await ready(page, 'N', 20000);
    await draw(page, templateStrokes(P, 'A'));
    await until(page, () => { const a = window.__pisz; return a.STEP && a.STEP.g && a.STEP.g.id === 'D' && a.STEP.ready; }, null, 20000, 'D ready');
    const retry = await page.evaluate(() => window.__pisz.LOG.filter(r => r.st === 'N').pop());
    ok(retry.ok === 1 && !retry.nm, 'the retry with the model is not marked nm', JSON.stringify({ ok: retry.ok, nm: retry.nm }));
    ok(!(await modelOn(page)), 'the next letter is again without the model');
    await draw(page, templateStrokes(P, 'D'));
    await until(page, () => { const a = window.__pisz; return a.STEP && a.STEP.g && a.STEP.g.id === 'A' && a.STEP.ready; }, null, 20000, 'last A');
    await draw(page, templateStrokes(P, 'A'));
    await until(page, () => window.__pisz.current() !== 'write', null, 15000, 'name end');
    const rows = await page.evaluate(() => window.__pisz.LOG.filter(r => r.st === 'N').slice(-2).map(r => r.g + r.ok + (r.nm || 0)).join(' '));
    ok(rows === 'D11 A11', 'written alone: logged with nm:1', rows);
    const paper = (await said()).filter(s => /swoje imię kredką/.test(s));
    ok(paper.length === 1, 'after her name: "napisz swoje imię kredką na kartce…", sitting finished or not', JSON.stringify(paper));
    // the same day again: not a second time, and the end screen does not repeat paper either
    await page.evaluate(() => { const a = window.__pisz; a.S.sessionsAll = 2; });
    await page.evaluate(() => { window.__pisz.startSession(); });
    await sitting(page, [{ g: 'ADA', why: 'name', steps: ['N'], name: true }]);
    for (const ch of ['A', 'D', 'A']) {
      await until(page, ch => { const a = window.__pisz; return a.STEP && a.STEP.g && a.STEP.g.id === ch && a.STEP.ready; }, ch, 20000, ch);
      await draw(page, templateStrokes(P, ch));
      await sleep(400);
    }
    await until(page, () => window.__pisz.current() === 'end', null, 20000, 'end screen');
    const again = (await said()).filter(s => /kredką/.test(s));
    ok(again.length === 1, 'said once a day: not after her name again, nor at the end of the third sitting', JSON.stringify(again));
    ok(!/kredką/.test(await page.textContent('#esub')), 'the end screen keeps its own words', await page.textContent('#esub'));
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }
  {
    const log = seedLog([...SHAPES2, ['/', 2], ['\\', 2], ['A', 3], ['D', 3]], 4).concat(nameDays('ADA', 1));
    const { page, errors } = await open(b, { seed: { name: 'ADA', lang: 'pl' }, log });
    await enter(page);
    await runItemOf(page, 'ADA');
    await ready(page, 'N');
    ok(await modelOn(page), 'her name right on one day only: still beside the model');
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }
}

/* b16: the review of 23 Dec. PISZ_ONLY=b16 runs just these. */
async function b16(b) {
  console.log('\nb16: a new day, the top, the panel, another app');
  const DOWN = [...Array(21)].map((_, i) => ({ x: 0, y: i * 5 }));
  const one = (page, items) => page.evaluate(items => { const a = window.__pisz; a.startSession(); a.SES.items = items; a.runItem(0); }, items);
  const isReady = page => until(page, () => { const s = window.__pisz.STEP; return s && s.ready; }, null, 20000, 'ready');
  const C = g => ({ g, why: 't', steps: ['C'] });
  const tomorrow = page => page.evaluate(() => { const n = Date.now.bind(Date); Date.now = () => n() + 86400000; });
  const hide = (page, h) => page.evaluate(h => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => h }); document.dispatchEvent(new Event('visibilitychange')); }, h);
  const today = P.dayKey(Date.now()), night = { name: 'ADA', lang: 'pl', day: today, sessionsToday: 3, maxS: 3 };
  for (const f of [
    (async () => {
      const { page } = await open(b, { seed: night });
      await enter(page); ok((await page.textContent('#esub')).includes('Do jutra'), 'after three sittings: "Do jutra!"');
      await page.evaluate(() => document.getElementById('again').click()); await sleep(100);
      ok((await state(page)).screen === 'end', 'the same evening the moon stays');
      await tomorrow(page); await page.evaluate(() => document.getElementById('again').click()); await sleep(300);
      ok((await state(page)).screen === 'path', 'THE NEXT DAY, the app never closed: the moon starts a sitting', (await state(page)).screen);
      await page.context().close();
    }),
    (async () => {
      const { page } = await open(b, { seed: { name: 'ADA', lang: 'pl' } });
      await enter(page); await one(page, [C('E')]); await isReady(page); await draw(page, [DOWN]);
      await hide(page, true); await sleep(300); await hide(page, false); await sleep(9000);
      const n = await page.evaluate(() => window.__pisz.LOG.filter(r => r.g === 'E').length);
      ok(n === 0 && (await state(page)).ready, 'back to one line of an E: it waits for her, no miss', String(n));
      await page.context().close();
    }),
    (async () => {
      const { page } = await open(b, { seed: { name: 'ADA', lang: 'pl' } });
      await enter(page); await one(page, [C('C')]); await isReady(page);
      const c = templateStrokes(P, 'C')[0]; await draw(page, [c.slice(0, c.length >> 1)]);
      await hide(page, true); await sleep(300); await hide(page, false); await sleep(9000);
      const n = await page.evaluate(() => window.__pisz.LOG.filter(r => r.g === 'C').length);
      ok(n === 0 && (await state(page)).ready, 'back to half of a C, its only line: no miss either', String(n));
      await page.context().close();
    }),
    (async () => {
      /* the pad made writable (watchdog) while the missed strokes still lie on it */
      const { page } = await open(b, { seed: { name: 'ADA', lang: 'pl' } });
      await enter(page); await one(page, [C('L')]); await isReady(page);
      await draw(page, [DOWN]); await draw(page, [DOWN.map(p => ({ x: p.x + 60, y: 100 - p.y }))]);
      const misses = () => page.evaluate(() => window.__pisz.LOG.filter(r => r.g === 'L' && !r.ok).length);
      await until(page, () => window.__pisz.LOG.some(r => r.g === 'L' && !r.ok), null, 20000, 'a miss');
      await page.evaluate(() => { const st = window.__pisz.STEP; window.__was = st.reset; st.ready = true; st.resume(); });
      const was = await page.evaluate(() => window.__was); await sleep(9000);
      ok(was && await misses() === 1, 'the old strokes of a miss are not judged a second time', was + ' ' + await misses());
      await page.context().close();
    }),
    (async () => {
      const { page } = await open(b, { seed: night });
      await enter(page); await hide(page, true); await tomorrow(page); await hide(page, false); await sleep(200);
      ok((await state(page)).screen === 'home', 'woken the next day it opens on her home screen', (await state(page)).screen);
      await page.context().close();
    }),
    (async () => {
      const { page } = await open(b, { seed: { ...night, sessionsToday: 2 } });
      await tomorrow(page); await one(page, [C('|')]); await isReady(page); await draw(page, [DOWN]);
      await until(page, () => window.__pisz.current() === 'end', null, 15000, 'end');
      ok(await page.evaluate(() => window.__pisz.S.sessionsToday) === 1 && (await page.textContent('#again')) === '▶', "yesterday's sittings do not count today");
      await page.context().close();
    }),
    async () => {
      const { page } = await open(b, { seed: night });
      await enter(page); await page.evaluate(() => document.getElementById('endbook').click()); await hide(page, true); await tomorrow(page); await hide(page, false); await sleep(200);
      await page.evaluate(() => document.getElementById('bookback').click()); await sleep(100); await page.evaluate(() => document.getElementById('again').click()); await sleep(300);
      ok((await state(page)).screen === 'path', 'asleep overnight in her book: back at the moon, a tap starts a sitting', (await state(page)).screen);
      await page.context().close();
    },
    ...['-', '^', 'L'].map(g => async () => {
      const { page, said } = await open(b, { seed: { name: 'ADA', lang: 'pl' } });
      await page.evaluate(() => { Math.random = () => 0.1; }); await one(page, [C(g), C('|')]); await isReady(page);
      await draw(page, templateStrokes(P, g)); await sleep(1500);
      const top = (await said()).some(x => /od samej góry/.test(x));
      ok(top === (g === 'L'), g === 'L' ? '"od samej góry!" for L, begun at the top' : 'never "od samej góry!" for ' + g + ', which does not start there');
      await page.context().close();
    }),
    (async () => {
      const { page } = await open(b, { seed: { name: 'ADA', lang: 'pl' } });
      await one(page, [C('|'), C('-')]); await isReady(page); await draw(page, [DOWN]);
      await until(page, () => Object.keys(window.__pisz.SES.done).length === 1, null, 12000, 'done');
      await page.evaluate(() => window.__pisz.openParent()); await sleep(4500); await page.evaluate(() => document.getElementById('pback').click()); await sleep(1200);
      ok((await state(page)).screen === 'path', 'the panel opened over a finished letter: closing it leads on', (await state(page)).screen);
      await page.context().close();
    }),
    (async () => {
      const { page } = await open(b, { seed: { name: 'ADA', lang: 'pl' } });
      await one(page, [C('L'), C('-')]); await isReady(page); await draw(page, templateStrokes(P, 'L'));
      await page.evaluate(() => window.__pisz.openParent()); await sleep(900); await page.evaluate(() => document.getElementById('pback').click()); await sleep(1500);
      ok(await page.evaluate(() => window.__pisz.LOG.filter(r => r.st && r.ok).length) === 1, 'the panel opened just after she drew: her letter is judged when it closes');
      await page.context().close();
    }),
    (async () => {
      const { page } = await open(b, { seed: { name: 'ADA', lang: 'pl' } });
      await one(page, [C('E'), C('-')]); await isReady(page); await draw(page, [DOWN]); await sleep(800); await hide(page, true); await sleep(7500);
      ok(await page.evaluate(() => window.__pisz.LOG.filter(r => r.st).length) === 0, 'half a letter and the app in the background: no miss');
      await hide(page, false); await draw(page, templateStrokes(P, 'E').slice(1)); await sleep(1500);
      ok(await page.evaluate(() => window.__pisz.LOG.filter(r => r.st && r.ok).length) === 1, 'back again she finishes it, and it counts');
      await page.context().close();
    }),
  ]) await f();
}

async function recallPath(b) {
  console.log('\na letter from memory is not shown on the path');
  const log = seedLog([...SHAPES2, ['/', 2], ['\\', 2], ['A', 3], ['D', 3], ['T', 4], ['K', 1]], 4).concat(nameDays('NADIA', 2));
  const { page } = await open(b, { seed: { name: 'NADIA', lang: 'pl' }, log });
  await page.evaluate(() => { window.__drawn = []; const f = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function (t, ...a) { window.__drawn.push(t); return f.call(this, t, ...a); }; });
  await page.evaluate(() => { const a = window.__pisz; a.startSession(); a.SES.items = [{ g: 'T', why: 't', steps: ['M'] }, { g: 'K', why: 't', steps: ['T', 'C'] }, { g: 'NADIA', why: 'name', steps: ['N'], name: true }]; a.runItem(0); });
  await until(page, () => window.__pisz.STEP && window.__pisz.STEP.ready, null, 20000, 'ready');
  await page.evaluate(() => document.getElementById('wback').click());
  await until(page, () => { const c = document.querySelectorAll('.bub canvas')[2]; return c && c.width !== 300 && c.width > 0 && c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some(v => v); }, null, 8000, 'bubbles drawn');
  const look = () => page.evaluate(() => [...document.querySelectorAll('.bub')].map(x => (x.querySelector('.pic') || {}).textContent || 'letter').join(' '));
  ok(await look() === '🎂 letter letter', 'T from memory: its bubble is 🎂; K over the dots: the letter', await look());
  const inked = await page.evaluate(() => [...document.querySelectorAll('.bub canvas')].map(c => { if (c.style.display === 'none' || !c.width) return 0; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 40) n++; return n; }));
  ok(inked[0] === 0 && inked[1] > 50 && inked[2] > 50, 'the others are drawn', JSON.stringify(inked));
  const names = await page.evaluate(() => window.__drawn.filter(t => /_|NAD/.test(t)));
  ok(names.length && names[names.length - 1] === '_ _ _ _ _', 'a five-letter name she writes alone: five lines, no letters', JSON.stringify(names));
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  /* first tries, and after a month away: shown */
  for (const [what, lv, days] of [['never right from memory yet', 3, 4], ['not written for 30 days', 4, 30]]) {
    const o = await open(b, { seed: { name: 'NADIA', lang: 'pl' }, log: seedLog([...SHAPES2, ['T', lv]], days).concat(nameDays('NADIA', 2).map(r => ({ ...r, t: r.t - days * DAY }))) });
    await o.page.evaluate(() => { window.__drawn = []; const f = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function (t, ...a) { window.__drawn.push(t); return f.call(this, t, ...a); };
      const a = window.__pisz; a.startSession(); a.SES.items = [{ g: 'T', why: 't', steps: ['M'] }, { g: 'NADIA', why: 'name', steps: ['N'], name: true }]; a.runItem(0); });
    await until(o.page, () => window.__pisz.STEP && window.__pisz.STEP.ready, null, 20000, 'ready');
    await o.page.evaluate(() => { window.__drawn = []; });
    await o.page.evaluate(() => document.getElementById('wback').click());
    await until(o.page, () => window.__drawn.some(t => /_|NAD/.test(t)), null, 8000, 'name drawn');
    const r = await o.page.evaluate(() => [document.querySelectorAll('.bub .pic').length, window.__drawn.filter(t => /_|NAD/.test(t)).pop()]);
    ok(r[0] === 0 && (days < 21 || r[1] === 'NADIA'), 'T ' + what + ': the letter is shown first', JSON.stringify(r));
    await o.page.context().close();
  }
  {
    const at = (g, st, ok, d) => ({ t: Date.now() - d * DAY, l: 'pl', g, st, ok });
    const path = async (log, items) => {
      const o = await open(b, { seed: { name: 'NADIA', lang: 'pl' }, log });
      const r = await o.page.evaluate(async items => { window.__drawn = []; const f = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function (t, ...a) { window.__drawn.push(t); return f.call(this, t, ...a); };
        const a = window.__pisz; a.startSession(); a.SES.items.splice(0, 99, ...items); window.__drawn = []; a.paintPath(); await new Promise(r => setTimeout(r, 1200));
        return [...document.querySelectorAll('.bub')].map(x => (x.querySelector('.pic') || {}).textContent || 'letter').join(' ') + ' ' + (window.__drawn.filter(t => /_|NAD|UCJ/.test(t)).pop() || ''); }, items);
      await o.page.context().close(); return r.trim();
    };
    const M = g => ({ g, why: 't', steps: ['M'] }), N = { g: 'NADIA', why: 'name', steps: ['N'], name: true };
    const know = (...gs) => seedLog([...SHAPES2, ...gs.map(g => [g, 4])], 4);
    let r = await path(know('N', 'A', 'D').concat(nameDays('NADIA', 1)), [M('A'), { g: 'Ą', why: 't', steps: ['T'] }, N]);
    ok(!/letter/.test(r.split(' ').slice(0, 2).join(' ')) && r.endsWith('_ _ _ _ _'), 'A hidden: neither Ą nor her name beside it shows an A', r);
    r = await path(know('Y', 'C', 'Ć'), [M('Y'), M('Ć')]); ok(r === '🦋 letter', 'Y and Ć are both 🦋: never two bubbles alike', r);
    r = await path(know('Y', 'C', 'Ć'), [M('Y'), M('C'), M('Ć')]); ok(new Set(r.split(' ')).size === 3 && !/letter/.test(r), 'Y, C and Ć together: three different bubbles, no C to see', r);
    r = await path(know('A', 'E'), [M('A'), M('E'), { g: 'Æ', why: 't', steps: ['T'] }]); ok(!/letter/.test(r), 'Æ does not show the A and E hidden beside it', r);
    r = await path(know('L'), [M('L'), { ...N, g: 'ŁUCJA' }], 'ŁUCJA'); ok(r.endsWith('_ _ _ _ _'), 'nor does the Ł of a name show the L', r);
    r = await path(know('T').concat([{ ...at('T', 'C', 0, 1), h: 1 }]), [M('T')]); ok(r === 'letter', 'T missed after 👀: shown first again', r);
    r = await path(nameDays('NADIA', 3).concat([at('D', 'N', 0, .5), { ...at('D', 'N', 1, .4), h: 1 }]), [N]); ok(r.endsWith('NADIA'), 'a letter of her name missed yesterday, then done over the dots: the name is shown', r);
    const again = g => [{ ...at(g, 'C', 0, .5), ag: 1 }, { ...at(g, 'C', 1, .4), h: 1, ag: 1 }];
    r = await path(know('T').concat(again('T')), [M('T')]); ok(r === '🎂', 'T once more for prettiness, missed and helped: still hers by heart', r);
    r = await path(nameDays('NADIA', 3).concat(again('D').map(x => ({ ...x, st: 'N' }))), [N]); ok(r.endsWith('_ _ _ _ _'), 'nor does her name once more bring the whole name back', r);
    r = await path(know('T').concat([at('T', 'M', 0, 1)]), [M('T')]); ok(r === 'letter', 'T missed from memory yesterday: shown first again', r);
    const old = nameDays('NADIA', 2).map(x => ({ ...x, t: x.t - 35 * DAY }));
    r = await path(old.concat([at('N', 'N', 1, 0)]), [N]); ok(r.endsWith('NADIA'), 'one letter of her name after a month does not hide the rest', r);
  }
  await page.evaluate(() => window.__pisz.runItem(0)); await until(page, () => window.__pisz.STEP && window.__pisz.STEP.ready, null, 20000, 'ready');
  await draw(page, templateStrokes(P, 'T')); await until(page, () => window.__pisz.current() === 'path', null, 20000, 'path');
  ok(await look() === 'letter letter letter', 'written: her own T takes its place', await look());
  await page.context().close();
}

async function suite(engine) {
  console.log(`\n=== ${engine} ===`);
  const b = await launch(engine);
  if (process.env.PISZ_ONLY === 'recall') { await recallPath(b); await b.close(); return; }
  if (process.env.PISZ_ONLY === 'b16') { await b16(b); await b.close(); return; }
  if (process.env.PISZ_ONLY === 'b15') { await b15(b); await b.close(); return; }

  /* ---------------------------------------------------------------- */
  console.log('\nfirst launch');
  {
    const { page, errors } = await open(b, {});
    ok(await page.isVisible('#setup'), 'with no name stored, the parent is asked for one');
    await page.fill('#nameinput', 'ada'); await page.click('#namego'); await sleep(200);
    ok(await page.isVisible('#home') && (await page.textContent('#pname')) === 'Ada', 'the name is kept and shown as "Ada"');
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('pisz.child.v1')).name);
    ok(stored === 'ADA', 'stored in capitals, the way she will write it', stored);
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }

  /* ---------------------------------------------------------------- */
  console.log('\na whole first sitting');
  {
    const { page, errors, said, speech } = await open(b, { seed: { name: 'ADA', lang: 'pl' } });
    await enter(page);
    const items = (await state(page)).items;
    ok(items.join(' ') === '|:RT -:RT o:RT', 'the first sitting is the three opening strokes, road then dots', items.join(' '));
    const trace = await playSitting(page);
    ok(trace[trace.length - 1] === 'end', 'it plays through to the end screen', trace.join(' '));
    const log = await page.evaluate(() => window.__pisz.LOG);
    ok(log.filter(r => r.st).length === 6 && log.filter(r => r.k === 'S').length === 1, '6 steps and one finished sitting recorded', log.length + ' rows');
    ok(log.filter(r => r.st === 'T').every(r => r.s && r.s.length), 'her ink over the dots is kept');
    ok(await page.evaluate(() => document.querySelectorAll('#today canvas').length) === 3, 'the end screen shows the three things she drew');
    ok(await page.evaluate(() => window.__pisz.S.sessionsToday) === 1, 'one sitting counted for today');
    const M = await page.evaluate(() => window.__pisz.M);
    ok(['|', '-', 'o'].every(g => M[g].lv === 2), 'each shape is at "traced the dots"');
    const sp = speechOk(await said());
    ok(sp.good, 'the voice never got a bare letter, an unsafe letter or a capital', sp.why);
    ok((await said()).includes('narysuj kreskę w bok'), 'shapes are called what they are, in the accusative ("narysuj kreskę w bok")');
    const shapes = await page.evaluate(() => { const a = window.__pisz; return ['/', '\\', 'o', '#'].map(g => a.prompt(g, 'R')); });
    ok(shapes.join('|') === 'Narysuj skośną kreskę w lewo|Narysuj skośną kreskę w prawo|Narysuj kółko|Narysuj kwadrat',
       'the two slants have different names; kółko, kwadrat', shapes.join('|'));
    const words = await page.evaluate(() => { const a = window.__pisz;
      return ['Ć', 'Ź', 'Ó', 'S', 'Ą', 'Ę', 'Ń', 'Y'].map(g => a.letterPhrase(g)).concat([a.prompt('Y', 'M')]); });
    ok(words.join('|') === 'ć jak ćma|ź jak źrebak|ó jak ósemka|s jak sowa|ą jak w słowie wąż|ę jak w słowie ręka|ń jak w słowie koń|y jak w słowie motyl|Napisz y jak w słowie motyl',
       'one rule: "x jak słowo" when the word starts with it, "x jak w słowie …" when it cannot', words.join('|'));
    const nb = await page.evaluate(() => { const a = window.__pisz; a.S.lang = 'nb'; const r = [a.letterPhrase('Æ'), a.prompt('Æ', 'M')]; a.S.lang = 'pl'; return r; });
    ok(nb.join('|') === 'æ som i ærlig|Skriv æ som i ærlig', 'and æ som i ærlig', nb.join('|'));
    const ny = await page.evaluate(() => { const a = window.__pisz; a.S.lang = 'nb'; const r = [a.letterPhrase('Y'), a.prompt('Y', 'M')]; a.S.lang = 'pl'; return r; });
    ok(ny.join('|') === 'y som i yrke|Skriv y som i yrke', 'and y som i yrke (his word)', ny.join('|'));
    const sp1 = await speech();
    ok(!sp1.cuts.length && !sp1.dropped.length, 'a whole first sitting: no sentence cut off', JSON.stringify(sp1));
    ok(!errors.length, 'no errors', errors.join(' | '));

    await page.reload(); await sleep(400);
    const after = await page.evaluate(() => ({ n: window.__pisz.LOG.length, lv: window.__pisz.M['o'].lv }));
    ok(after.n === log.length && after.lv === 2, 'after a reload everything is still there');
    await page.context().close();
  }

  /* ---------------------------------------------------------------- */
  console.log('\na new letter: watch, road, dots, copy — and a miss on the way');
  {
    const { page, errors, said, speech } = await open(b, { seed: { name: 'ADA', lang: 'pl' }, log: seedLog(SHAPES2) });
    await enter(page);
    const items = (await state(page)).items;
    ok(items.some(s => s === 'D:RTC'), 'her name\'s letter D comes first among the new ones, as road → dots → copy', items.join(' '));
    await runItemOf(page, 'D');
    await ready(page, 'R'); await draw(page, templateStrokes(P, 'D'));
    await ready(page, 'T'); await draw(page, templateStrokes(P, 'D'));
    await ready(page, 'C');
    ok(await page.isVisible('#model'), 'when copying, the model is shown beside the pad');
    const intro = (await said()).indexOf('d jak dom. patrz!'), cue = (await said()).indexOf('w dół');
    ok(intro >= 0 && cue > intro, 'a new letter is named ("d jak dom. patrz!") before the guide draws it', JSON.stringify((await said()).slice(0, 8)));
    await draw(page, scribble(4, 9).map(s => s.map(p => ({ x: p.x * 0.6, y: p.y }))));
    await sleep(1200);
    await ready(page, 'C', 15000);
    ok((await said()).some(s => s === 'popatrz jeszcze raz.'), 'a miss: "popatrz jeszcze raz", then the guide draws it again');
    await draw(page, childify(P.G.D, { noise: 'moderate', seed: 5, place: false }));
    await until(page, () => window.__pisz.current() !== 'write', null, 8000, 'item end');
    const r = await rowsOf(page, 'D');
    ok(r.map(x => x.st + x.ok).join(' ') === 'R1 T1 C0 C1', 'logged: road, dots, a missed copy, a copy', JSON.stringify(r));
    ok(r[3].h === 1 && r[3].s && r[2].s, 'the copy after help is marked as helped; both drawings are kept');
    ok(await page.evaluate(() => window.__pisz.M.D.lv) === 2, 'D stays at the dots level: its copy was helped (since b8)');
    const sp = await speech();
    ok(!sp.cuts.length && !sp.dropped.length, 'nothing the app said was cut off or dropped — the voice finishes before the game moves on',
       JSON.stringify(sp));
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }

  /* ---------------------------------------------------------------- */
  console.log('\nfrom memory, the next day');
  {
    const { page, errors, said } = await open(b, { seed: { name: 'ADA', lang: 'pl' }, log: seedLog([...SHAPES2, ['L', 3]], 1) });
    await enter(page);
    ok((await state(page)).items.includes('L:M'), 'a copied letter comes back as "from memory"', (await state(page)).items.join(' '));
    await runItemOf(page, 'L');
    await ready(page, 'M');
    ok((await page.textContent('#wword')) === '_ODY', 'the card shows its word with her letter missing: _ODY');
    ok(!(await page.isVisible('#model')), 'no model on screen');
    ok((await said()).includes('napisz l jak lody'), 'the voice asks for "l jak lody"', JSON.stringify(await said()));
    await draw(page, childify(P.G.L, { noise: 'moderate', seed: 2, place: false }));
    await until(page, () => window.__pisz.current() !== 'write', null, 8000, 'item end');
    const r = await rowsOf(page, 'L');
    ok(r[r.length - 1].st === 'M' && r[r.length - 1].ok === 1, 'logged as written from memory');
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }

  /* ---------------------------------------------------------------- */
  console.log('\na forgotten accent');
  {
    const { page, errors, said } = await open(b, { seed: { name: 'ADA', lang: 'pl' }, log: seedLog([...SHAPES2, ['/', 2], ['\\', 2], ['L', 5], ['Ł', 2]], 3) });
    await enter(page);
    await runItemOf(page, 'Ł');
    await ready(page, 'C');
    const Lonly = childify(P.G['Ł'], { noise: 'moderate', seed: 3, place: false });
    await draw(page, [Lonly[0]]);
    await sleep(1300);
    ok((await said()).includes('a kreska?'), 'an Ł without its stroke: "a kreska?"', JSON.stringify((await said()).slice(-3)));
    ok((await state(page)).screen === 'write', 'and she is still on it, not marked wrong');
    await draw(page, [Lonly[1]]);
    await until(page, () => window.__pisz.current() !== 'write', null, 8000, 'item end');
    const r = await rowsOf(page, 'Ł');
    ok(r[r.length - 1].ok === 1 && r[r.length - 1].st === 'C', 'adding the stroke completes it', JSON.stringify(r));
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }

  /* ---------------------------------------------------------------- */
  console.log('\nher name');
  {
    const { page, errors, said } = await open(b, { seed: { name: 'ADA', lang: 'pl' },
      log: seedLog([...SHAPES2, ['/', 2], ['\\', 2], ['A', 3], ['D', 3]], 2) });
    await enter(page);
    const items = (await state(page)).items;
    ok(items.includes('ADA:N'), 'once she can copy A and D, her name is part of the sitting', items.join(' '));
    await runItemOf(page, 'ADA');
    for (const [i, ch] of ['A', 'D', 'A'].entries()) {
      await ready(page, 'N');
      await draw(page, childify(P.G[ch], { noise: 'moderate', seed: 20 + i, place: false }));
      await sleep(1100);
    }
    await until(page, () => window.__pisz.current() !== 'write', null, 9000, 'name end');
    const n = await page.evaluate(() => window.__pisz.LOG.filter(r => r.st === 'N').map(r => r.g + r.ok).join(''));
    ok(n === 'A1D1A1', 'each letter of her name is logged as she writes it', n);
    ok((await said()).some(s => s.indexOf('to twoje imię') === 0), '"to twoje imię" at the end');
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }

  /* ---------------------------------------------------------------- */
  console.log('\nthe daily limit and the test run');
  {
    const { page, errors } = await open(b, { seed: { name: 'ADA', lang: 'pl', maxS: 1 } });
    await enter(page);
    await playSitting(page);
    ok((await page.textContent('#again')) === '🌙', 'after the last sitting of the day the play button is a moon');
    await page.click('#pathback').catch(() => {});
    await page.evaluate(() => document.getElementById('again').click()); await sleep(200);
    ok((await state(page)).screen === 'end', 'tapping the moon does not start another');
    await page.reload(); await sleep(300);
    await enter(page);
    ok((await state(page)).screen === 'end' && (await page.textContent('#esub')).includes('Do jutra'), 'coming back the same day: "Do jutra!"');

    // test run
    await page.dispatchEvent('#gear', 'mousedown'); await sleep(1350); await page.dispatchEvent('#gear', 'mouseup');
    ok(await page.isVisible('#parent'), 'a long press on the gear opens the parent panel');
    await page.click('#practicebtn');
    ok((await page.textContent('#practicebtn')).includes('ON') && await page.isVisible('#band'), 'test run on, and the red band says so');
    const before = await page.evaluate(() => window.__pisz.LOG.length);
    await page.click('#pback'); await sleep(200);
    await page.evaluate(() => window.__pisz.startSession()); await sleep(300);
    await playSitting(page);
    const after = await page.evaluate(() => window.__pisz.LOG.length);
    ok(after === before, 'a test run writes nothing to her record', before + ' -> ' + after);
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }

  /* ---------------------------------------------------------------- */
  console.log('\nthe parent report');
  {
    const log = seedLog([...SHAPES2, ['L', 5], ['T', 4], ['D', 3]], 5);
    log.push({ t: Date.now() - DAY, l: 'pl', g: 'L', st: 'M', ok: 1, s: P.pack(childify(P.G.L, { seed: 3 })) });
    log.push({ t: Date.now() - DAY + 5, l: 'pl', g: 'S', st: 'C', ok: 0, e: 'mirror', s: P.pack(childify(P.G.S, { seed: 4, mirror: true })) });
    const { page, errors } = await open(b, { seed: { name: 'ADA', lang: 'pl' }, log });
    await page.dispatchEvent('#gear', 'mousedown'); await sleep(1350); await page.dispatchEvent('#gear', 'mouseup');
    await page.click('#statsbtn'); await sleep(300);
    ok(await page.isVisible('#stats'), 'the report opens');
    const txt = await page.textContent('#rep');
    ok(/letters from memory/.test(txt) && /Her handwriting over time/.test(txt) && /Her next sitting/.test(txt), 'it has the headline, her handwriting and the next sitting');
    ok(await page.evaluate(() => document.querySelectorAll('#rep .smp canvas').length) >= 2, 'her drawings are shown');
    ok(await page.evaluate(() => document.querySelectorAll('#rep .smp.bad').length) === 1, 'the one not accepted is outlined');
    await page.screenshot({ path: `test/out/${engine}-report.png`, fullPage: true });
    await page.click('#sback'); await page.click('#pback'); await sleep(200);
    ok((await state(page)).screen === 'home', 'back out to where it was opened');
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }

  /* ---------------------------------------------------------------- */
  console.log('\nsaving that fails is shown, not swallowed');
  {
    const { page } = await open(b, { seed: { name: 'ADA', lang: 'pl' } });
    await page.evaluate(() => {
      const orig = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) { if (k === 'pisz.child.log') throw new Error('QuotaExceededError (simulated)'); return orig.call(this, k, v); };
    });
    await enter(page);
    await page.evaluate(() => document.querySelector('.bub.next').click());
    await ready(page, 'R'); await draw(page, templateStrokes(P, '|')); await sleep(600);
    await page.dispatchEvent('#gear', 'mousedown'); await sleep(1350); await page.dispatchEvent('#gear', 'mouseup');
    ok((await page.textContent('#savev')).includes('FAILING'), 'the parent panel says saving is FAILING', await page.textContent('#savev'));
    await page.context().close();
  }

  /* ---------------------------------------------------------------- */
  console.log('\ntwo devices through the sync service');
  {
    const env = { STORE: fakeKV() };
    const posts = [];
    async function wire(page) {
      await page.route(SYNC + '/**', async route => {
        const req = route.request();
        const res = await worker.fetch(new Request(req.url(), { method: req.method(), headers: { 'content-type': 'application/json' },
          body: req.method() === 'POST' ? req.postData() : undefined }), env);
        if (req.method() === 'POST') posts.push(JSON.parse(req.postData()).log.length);
        route.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body: await res.text() });
      });
    }
    const KEY = 'family-key-0123456789';
    const A = await open(b, { seed: { name: 'ADA', lang: 'pl', syncKey: KEY }, log: seedLog([...SHAPES2, ['L', 3]], 2) });
    await wire(A.page); await A.page.reload(); await sleep(2200);
    const B = await open(b, { seed: { name: 'ADA', lang: 'pl', syncKey: KEY }, log: seedLog([['|', 2], ['T', 3]], 4) });
    await wire(B.page); await B.page.reload(); await sleep(2200);
    await A.page.dispatchEvent('#gear', 'mousedown'); await sleep(1350); await A.page.dispatchEvent('#gear', 'mouseup'); await sleep(800);
    const la = await A.page.evaluate(() => window.__pisz.LOG.length), lb = await B.page.evaluate(() => window.__pisz.LOG.length);
    ok(posts.length >= 3 && la === lb && la > 0, `both devices end with the same record (${la} / ${lb} rows)`);
    const Ma = await A.page.evaluate(() => window.__pisz.M), Mb = await B.page.evaluate(() => window.__pisz.M);
    ok(Ma.T && Ma.L && JSON.stringify(Ma) === JSON.stringify(Mb), 'and they agree on what she knows (T from one, L from the other)');
    ok((await A.page.textContent('#syncstat')).includes('rows in sync'), 'the panel says it is in sync', await A.page.textContent('#syncstat'));
    ok([...env.STORE.m.keys()].every(k => k.startsWith('pisz:')), 'stored under pisz: only');
    ok(!A.errors.length && !B.errors.length, 'no errors', A.errors.concat(B.errors).join(' | '));
    await A.page.context().close(); await B.page.context().close();
  }

  /* ---------------------------------------------------------------- */
  console.log('\nfingers, pens and palms');
  {
    const { page, errors } = await open(b, { seed: { name: 'ADA', lang: 'pl' } });
    await enter(page);
    await page.evaluate(() => document.querySelector('.bub.next').click());
    await ready(page, 'R');
    // a pen draws; a palm (touch) landing meanwhile is ignored
    const pts = templateStrokes(P, '|')[0];
    await page.evaluate(({ pts }) => {
      const pad = document.getElementById('pad'), c = p => window.__pisz.toClient(p.x, p.y);
      const ev = (type, p, id, kind) => pad.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: kind, isPrimary: true, bubbles: true, cancelable: true, clientX: c(p).x, clientY: c(p).y, buttons: 1 }));
      ev('pointerdown', pts[0], 5, 'pen');
      ev('pointerdown', { x: 60, y: 90 }, 6, 'touch');         // the palm
      for (let i = 1; i < pts.length; i++) { ev('pointermove', pts[i], 5, 'pen'); ev('pointermove', { x: 60 + i, y: 90 }, 6, 'touch'); }
      ev('pointerup', pts[pts.length - 1], 5, 'pen'); ev('pointerup', { x: 70, y: 90 }, 6, 'touch');
    }, { pts });
    await sleep(300);
    ok((await state(page)).st === 'T' || (await page.evaluate(() => window.__pisz.LOG.length)) >= 1, 'the pen stroke counts while a palm rests on the screen');
    const raw = await page.evaluate(() => window.__pisz.IN.pen);
    ok(raw === true, 'after a pen has been seen, the app is in pen mode (touches are palms)');
    // a hovering pen moves without going down: no ink
    await ready(page, 'T');
    const before = await page.evaluate(() => window.__pisz.STEP.raw.length);
    await page.evaluate(() => {
      const pad = document.getElementById('pad'), c = window.__pisz.toClient(0, 10);
      for (let i = 0; i < 20; i++) pad.dispatchEvent(new PointerEvent('pointermove', { pointerId: 9, pointerType: 'pen', bubbles: true, clientX: c.x, clientY: c.y + i * 5, buttons: 0 }));
    });
    ok(await page.evaluate(() => window.__pisz.STEP.raw.length) === before, 'a hovering pen leaves no ink');
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }

  if (engine === 'webkit') {
    console.log('\nwhen iPadOS stops sending pointer events (WebKit 236390), touches take over');
    const { page, errors } = await open(b, { seed: { name: 'ADA', lang: 'pl' } });
    await enter(page);
    await page.evaluate(() => document.querySelector('.bub.next').click());
    await ready(page, 'R');
    const res = await page.evaluate(async (pts) => {
      const pad = document.getElementById('pad'), c = p => window.__pisz.toClient(p.x, p.y);
      /* WPE WebKit will not construct Touch objects; an event of the same
         type carrying the same fields exercises the same handlers        */
      const mk = (type, p) => {
        const e = new Event(type, { bubbles: true, cancelable: true });
        const t = { identifier: 1, target: pad, clientX: c(p).x, clientY: c(p).y };
        Object.defineProperty(e, 'changedTouches', { value: [t] });
        Object.defineProperty(e, 'touches', { value: type === 'touchend' ? [] : [t] });
        pad.dispatchEvent(e);
      };
      mk('touchstart', pts[0]);
      await new Promise(r => setTimeout(r, 200));
      for (let i = 1; i < pts.length; i++) mk('touchmove', pts[i]);
      mk('touchend', pts[pts.length - 1]);
      await new Promise(r => setTimeout(r, 300));
      return { touchMode: window.__pisz.IN.touchMode, st: window.__pisz.STEP && window.__pisz.STEP.st, rows: window.__pisz.LOG.length };
    }, templateStrokes(P, '|')[0]);
    if (typeof res === 'string') ok(false, 'touch fallback could not be exercised: ' + res);
    else ok(res.touchMode && (res.st === 'T' || res.rows >= 1), 'a stroke made of touch events alone still completes the road', JSON.stringify(res));
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }

  if (engine === 'chromium') {
    console.log('\nthe parent panel scrolls under a real finger');
    {
      const { page } = await open(b, { seed: { name: 'ADA', lang: 'pl' }, viewport: { width: 820, height: 700 } });
      await page.dispatchEvent('#gear', 'mousedown'); await sleep(1350); await page.dispatchEvent('#gear', 'mouseup');
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 410, y: 600 }] });
      for (let y = 590; y >= 200; y -= 15) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 410, y }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(400);
      const top = await page.evaluate(() => document.getElementById('parent').scrollTop);
      ok(top > 100, 'dragging up scrolls the settings (the child screens never scroll)', 'scrollTop ' + top);
      await page.context().close();
    }
    console.log('\nreal touches from the browser (not events made by the page)');
    const { page, errors } = await open(b, { seed: { name: 'ADA', lang: 'pl' } });
    await enter(page);
    await page.evaluate(() => document.querySelector('.bub.next').click());
    await ready(page, 'R');
    const cdp = await page.context().newCDPSession(page);
    const pts = templateStrokes(P, '|')[0];
    const cl = await page.evaluate(pts => pts.map(p => window.__pisz.toClient(p.x, p.y)), pts);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cl[0].x, y: cl[0].y }] });
    for (const p of cl.slice(1)) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: p.x, y: p.y }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(500);
    const st = await state(page);
    ok(st.st === 'T' || st.rows >= 1, 'a real finger stroke completes the road', JSON.stringify(st));
    ok(await page.evaluate(() => window.__pisz.IN.types.touch === 1 && !window.__pisz.IN.touchMode), 'it arrived as pointer events of type touch');
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }

  /* ---------------------------------------------------------------- */
  console.log('\nscreens it will meet');
  const VIEWS = [['iPad 10.9 portrait', 820, 1180], ['iPad 10.9 landscape', 1180, 820], ['iPad mini portrait', 744, 1133],
                 ['iPad Pro 13 landscape', 1376, 1032], ['Android phone', 390, 844]];
  for (const [name, w, h] of VIEWS) {
    const { page, errors } = await open(b, { seed: { name: 'ADA', lang: 'pl' }, log: seedLog([...SHAPES2, ['/', 2], ['\\', 2], ['W', 2]]), viewport: { width: w, height: h } });
    await enter(page);
    await runItemOf(page, 'W');
    await ready(page, 'C');
    const m = await page.evaluate(() => {
      const r = id => { const b = document.getElementById(id).getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; };
      const L = window.__pisz.L;
      return { pad: r('pad'), model: r('model'), watch: r('watch'), clear: r('clear'), word: r('word'), gear: r('gear'), back: r('wback'),
               frameTop: L.oy + -38 * L.k, frameBottom: L.oy + 128 * L.k, frameLeft: L.ox + -14 * L.k, frameRight: L.ox + 106 * L.k,
               k: L.k, vw: innerWidth, vh: innerHeight };
    });
    const overlap = (a, b) => !(a.r <= b.l || b.r <= a.l || a.b <= b.t || b.b <= a.t);
    const inside = x => x.l >= 0 && x.t >= 0 && x.r <= m.vw + 0.5 && x.b <= m.vh + 0.5;
    const problems = [];
    if (overlap(m.pad, m.model)) problems.push('model overlaps pad');
    if (m.frameTop < -0.5 || m.frameBottom > m.pad.h + 0.5) problems.push('letter frame taller than the pad');
    if (m.frameLeft < 0 || m.frameRight > m.pad.w) problems.push('W does not fit across the pad');
    ['pad', 'watch', 'clear', 'word', 'gear', 'back'].forEach(k => { if (!inside(m[k])) problems.push(k + ' off screen'); });
    if (overlap(m.word, m.gear)) problems.push('word card under the gear');
    const capPx = 100 * m.k;
    if (w >= 700 && capPx < 220) problems.push('letters only ' + capPx.toFixed(0) + 'px tall');
    ok(!problems.length, `${name}: everything on screen, nothing overlapping, a capital is ${capPx.toFixed(0)} px tall`, problems.join('; '));
    await draw(page, childify(P.G.W, { noise: 'moderate', seed: 2, place: false }));
    await sleep(400);
    await page.screenshot({ path: `test/out/${engine}-${name.replace(/ /g, '-')}.png` });
    ok(!errors.length, `${name}: no errors`, errors.join(' | '));
    await page.context().close();
  }

  /* ---------------------------------------------------------------- */
  console.log('\nturning the iPad mid-letter');
  {
    const { page, errors } = await open(b, { seed: { name: 'ADA', lang: 'pl' }, log: seedLog([...SHAPES2, ['L', 2]]) });
    await enter(page);
    await runItemOf(page, 'L');
    await ready(page, 'C');
    const L = childify(P.G.L, { noise: 'moderate', seed: 9, place: false });
    await draw(page, [L[0].slice(0, Math.floor(L[0].length / 2))]);   // half an L
    await page.setViewportSize(IPAD_LAND); await sleep(500);
    const st = await state(page);
    ok(st.screen === 'write' && st.st === 'C', 'still on the same letter after turning');
    ok(await page.evaluate(() => window.__pisz.STEP.strokes.length) === 1, 'her half-written stroke is still there');
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }

  /* ---------------------------------------------------------------- */
  console.log('\nleaving a letter half way');
  {
    const { page, errors } = await open(b, { seed: { name: 'ADA', lang: 'pl' } });
    await enter(page);
    await page.evaluate(() => document.querySelector('.bub.next').click());
    await ready(page, 'R');
    await page.click('#wback'); await sleep(300);
    ok((await state(page)).screen === 'path', 'the back arrow returns to today\'s path');
    ok(await page.evaluate(() => document.querySelectorAll('.bub.done').length) === 0, 'the letter is not marked done');
    await page.evaluate(() => document.querySelector('.bub.next').click());
    await ready(page, 'R');
    await draw(page, templateStrokes(P, '|'));
    await ready(page, 'T');
    ok(true, 'and it can be started again');
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }

  /* ---------------------------------------------------------------- */
  console.log('\nshe watches the guide first (his call, 10 Oct), and a touch meanwhile is answered');
  {
    const { page, errors, said, speech } = await open(b, { seed: { name: 'ADA', lang: 'pl' }, log: seedLog(SHAPES2) });
    await enter(page);
    await runItemOf(page, 'D');
    await sleep(200);                                    // "d jak dom. patrz!" has only just begun
    for (let k = 0; k < 3; k++) await draw(page, [templateStrokes(P, 'D')[0]]);
    const during = await page.evaluate(() => ({ ready: window.__pisz.STEP.ready, raw: window.__pisz.STEP.raw.length, idx: window.__pisz.STEP.tr[0].idx }));
    ok(!during.ready && during.raw === 0 && during.idx === 0, 'three touches while the letter is introduced: no ink', JSON.stringify(during));
    await sleep(400);
    ok((await said()).filter(x => x === 'najpierw popatrz!').length === 1, 'and "najpierw popatrz!" once, not three times', JSON.stringify((await said()).slice(-5)));
    await ready(page, 'R');
    ok((await said()).includes('teraz ty!'), 'when the guide has drawn it: "teraz ty!"');
    await draw(page, templateStrokes(P, 'D'));
    await until(page, () => window.__pisz.STEP && window.__pisz.STEP.st === 'T', null, 6000, 'dots step');
    ok((await rowsOf(page, 'D'))[0].ok === 1, 'then her road counts');
    const sp = await speech();
    ok(!sp.cuts.length && !sp.dropped.length, 'nothing the app said was cut off', JSON.stringify(sp));
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }

  /* ---------------------------------------------------------------- */
  console.log('\n12 Oct, his round: what she hears, taps, a stuck line, the numbers');
  {
    // 1: the dot of Ż is "i kropka"; 9: no "teraz bez kropek!" — after the guide, "teraz ty!"
    const { page, errors, said } = await open(b, { seed: { name: 'ADA', lang: 'pl' }, log: seedLog([...SHAPES2, ['Z', 2], ['Ż', 2]]) });
    await enter(page);
    await sitting(page, [{ g: 'Ż', steps: ['C'] }]);
    await ready(page, 'C');
    const s1 = await said();
    ok(s1.includes('i kropka') && !s1.includes('kropka'), 'the guide names Ż\'s dot "i kropka", never "kropka" alone', JSON.stringify(s1));
    ok(!s1.includes('teraz bez kropek!') && s1[s1.length - 1] === 'teraz ty!', 'after the guide: "teraz ty!", never "teraz bez kropek!"', JSON.stringify(s1.slice(-3)));
    ok(s1.indexOf('na skos') > s1.indexOf('w prawo') && s1.lastIndexOf('w prawo') > s1.indexOf('na skos'), 'Z\'s one line is named at its corners: w prawo, na skos, w prawo', JSON.stringify(s1));
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }
  {
    // 3: Y's second line goes down at its corner, and the guide says so
    const { page, errors, said } = await open(b, { seed: { name: 'ADA', lang: 'pl' }, log: seedLog([...SHAPES2, ['/', 2], ['\\', 2], ['Y', 2]]) });
    await enter(page);
    await sitting(page, [{ g: 'Y', steps: ['C'] }]);
    await ready(page, 'C');
    const s3 = await said();
    ok(s3.indexOf('w dół') > s3.indexOf('na skos') && s3.indexOf('na skos') >= 0, 'the guide draws the Y "na skos … w dół"', JSON.stringify(s3));
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }
  {
    // 10: K in the wrong order counts, praise first, then the first line shown — never "w dobrą stronę!"
    const { page, errors, said } = await open(b, { seed: { name: 'ADA', lang: 'pl' }, log: seedLog([...SHAPES2, ['K', 2]]) });
    await enter(page);
    await sitting(page, [{ g: 'K', steps: ['C'] }]);
    await ready(page, 'C');
    const before = (await said()).length;
    await draw(page, templateStrokes(P, 'K').slice().reverse());
    await until(page, () => window.__pisz.current() !== 'write', null, 12000, 'item end');
    const s10 = (await said()).slice(before), r10 = (await rowsOf(page, 'K')).filter(x => x.st === 'C');
    const zi = s10.indexOf('zobacz, od której kreski zaczynamy.');
    ok(r10.length === 1 && r10[0].ok === 1 && /order/.test(r10[0].e), 'a K drawn in the wrong order counts', JSON.stringify(r10));
    ok(zi > 0 && /!$/.test(s10[zi - 1]) && !s10.some(x => /w dobrą stronę|od samej góry/.test(x)), 'praise, then "zobacz, od której kreski zaczynamy." — and no "w dobrą stronę!"', JSON.stringify(s10));
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }
  {
    // 10, with line 1 right: E as stem, middle, top, bottom — the line out of turn is the top bar
    const { page, errors, said } = await open(b, { seed: { name: 'ADA', lang: 'pl' }, log: seedLog([...SHAPES2, ['E', 2]]) });
    await enter(page);
    await sitting(page, [{ g: 'E', steps: ['C'] }]);
    await ready(page, 'C');
    const before = (await said()).length, e = templateStrokes(P, 'E');
    await draw(page, [e[0], e[2], e[1], e[3]]);
    await until(page, () => window.__pisz.current() !== 'write', null, 12000, 'item end');
    const se = (await said()).slice(before), re = (await rowsOf(page, 'E')).filter(x => x.st === 'C');
    ok(re.length === 1 && re[0].ok === 1 && /order/.test(re[0].e) && se.includes('zobacz, która kreska jest następna.') && !se.includes('zobacz, od której kreski zaczynamy.'),
       'E begun right, its bars swapped: "zobacz, która kreska jest następna." — not "od której zaczynamy"', JSON.stringify([re, se]));
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }
  {
    // 5, the other side: a finger still on the glass keeps her line open; ↩️ tapped then does not cut it
    const { page, errors } = await open(b, { seed: { name: 'ADA', lang: 'pl' }, log: seedLog([...SHAPES2, ['T', 2]]) });
    await enter(page);
    await sitting(page, [{ g: 'T', steps: ['C'] }]);
    await ready(page, 'C');
    const stem = templateStrokes(P, 'T')[0];
    const open1 = await page.evaluate(async stem => {
      const pad = document.getElementById('pad'), a = window.__pisz, wait = ms => new Promise(r => setTimeout(r, ms));
      const ev = (t, p) => { const c = a.toClient(p.x, p.y); pad.dispatchEvent(new PointerEvent(t, { bubbles: true, pointerId: 31, pointerType: 'touch', clientX: c.x, clientY: c.y, isPrimary: true, width: 10, height: 10 })); };
      const touch = (t, n) => document.dispatchEvent(Object.assign(new Event(t, { bubbles: true }), { touches: Array.from({ length: n }, () => ({})), changedTouches: [] }));
      touch('touchstart', 1); ev('pointerdown', stem[0]); stem.slice(0, 40).forEach(p => ev('pointermove', p));
      touch('touchstart', 2); touch('touchend', 1);              /* another finger rests, then lifts: hers is still down */
      await wait(200);
      const afterRest = !!a.STEP.cur;
      touch('touchstart', 2);                                   /* a finger taps ↩️ while hers draws */
      document.getElementById('undo').click();
      await wait(100);
      const afterUndo = { cur: !!a.STEP.cur, lines: a.STEP.strokes.length };
      stem.slice(40).forEach(p => ev('pointermove', p)); ev('pointerup', stem[stem.length - 1]); touch('touchend', 1); touch('touchend', 0);
      return { afterRest, afterUndo };
    }, stem);
    ok(open1.afterRest, 'another finger lifting while hers is down leaves her line open', JSON.stringify(open1));
    ok(open1.afterUndo.cur && open1.afterUndo.lines === 1, '↩️ tapped while she draws does not cut her line', JSON.stringify(open1));
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }
  {
    // 2: chosen in her book, the letter is named once, not again on the pad
    const { page, errors, said } = await open(b, { seed: { name: 'ADA', lang: 'pl' }, log: seedLog([...SHAPES2, ['L', 2]]) });
    await enter(page);
    await sleep(600);
    await page.evaluate(() => { window.__pisz.openBook('path'); });
    await sleep(400);
    const before = (await said()).length;
    await page.evaluate(() => { const a = window.__pisz, i = a.P.allFor(a.S.lang, a.S.digits).indexOf('L'); document.querySelectorAll('#cards > *')[i].click(); });
    await sleep(300);
    await page.evaluate(() => document.getElementById('detailwrite').click());
    await until(page, () => { const a = window.__pisz; return a.STEP && a.STEP.ready && !a.STEP.intro; }, null, 15000, 'ready');
    const s2 = (await said()).slice(before), name = s2[0];
    ok(name && s2.filter(x => x === name || x.startsWith(name + '.')).length === 1, 'the letter chosen in her book is named once: there, not again on the pad', JSON.stringify(s2));
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }
  {
    // 4: a tap whose finger moves a little (no click comes) still counts
    const { page, errors } = await open(b, { seed: { name: 'ADA', lang: 'pl' } });
    await page.evaluate(() => {
      const a = document.getElementById('avatar'), r = a.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + 12;
      const ev = (t, dx, dy) => a.dispatchEvent(new PointerEvent(t, { bubbles: true, pointerId: 7, pointerType: 'touch', clientX: x + dx, clientY: y + dy, isPrimary: true }));
      ev('pointerdown', 0, 0); ev('pointermove', 6, 9); ev('pointerup', 9, 14);
    });
    await sleep(300);
    ok(await page.evaluate(() => window.__pisz.current()) === 'welcome', 'a tap on her name that moves 15 px, with no click after it, still opens', await page.evaluate(() => window.__pisz.current()));
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }
  {
    // 5: a line whose lifting never came does not hold the pad; 8: "1" and "2" side by side
    const { page, errors } = await open(b, { seed: { name: 'ADA', lang: 'pl' }, log: seedLog([...SHAPES2, ['T', 2]]) });
    await enter(page);
    await sitting(page, [{ g: 'T', steps: ['C'] }]);
    await ready(page, 'C');
    const stem = templateStrokes(P, 'T')[0];
    await page.evaluate(stem => {
      const pad = document.getElementById('pad'), a = window.__pisz;
      const at = p => a.toClient(p.x, p.y);
      const ev = (t, p) => { const c = at(p); pad.dispatchEvent(new PointerEvent(t, { bubbles: true, pointerId: 21, pointerType: 'touch', clientX: c.x, clientY: c.y, isPrimary: true, width: 10, height: 10 })); };
      ev('pointerdown', stem[0]); stem.forEach(p => ev('pointermove', p));
      /* no pointerup: the finger leaves, only touchend says so */
      document.dispatchEvent(Object.assign(new Event('touchend', { bubbles: true }), { touches: [], changedTouches: [] }));
    }, stem);
    await sleep(900);
    const s5 = await page.evaluate(() => ({ cur: !!window.__pisz.STEP.cur, lines: window.__pisz.STEP.strokes.length }));
    ok(!s5.cur && s5.lines === 1, 'a line whose lifting never came is ended when the last finger leaves the glass', JSON.stringify(s5));
    await draw(page, [templateStrokes(P, 'T')[1]]);
    await until(page, () => window.__pisz.current() !== 'write' || (window.__pisz.STEP && window.__pisz.STEP.st !== 'C'), null, 9000, 'T done');
    ok((await rowsOf(page, 'T')).some(x => x.st === 'C' && x.ok === 1), 'and her next line draws: the T is done');
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }
  {
    // 8: after a miss, the dots: each line's number by its arrow (his idea, 12 Oct), so lines from one point stay apart
    const { page, errors } = await open(b, { seed: { name: 'ADA', lang: 'pl' }, log: seedLog([...SHAPES2, ['/', 2], ['\\', 2], ['A', 2]]) });
    await enter(page);
    await sitting(page, [{ g: 'A', steps: ['C'] }]);
    await ready(page, 'C');
    await draw(page, [Array.from({ length: 30 }, (_, i) => ({ x: 10 + i, y: 50 }))]);   /* a line across: a miss */
    await until(page, () => window.__pisz.STEP && window.__pisz.STEP.overlay === 'dots' && window.__pisz.STEP.ready, null, 20000, 'dots after the miss');
    const bd = await page.evaluate(() => window.__pisz.STEP.badges);
    const b1 = bd.find(x => x.n === 1), b2 = bd.find(x => x.n === 2);
    const d = (p, q) => Math.hypot(p.x - q.x, p.y - q.y), arrow = q => ({ x: q.ax, y: q.ay });
    ok(b1 && b2 && d(b1, b2) >= 15 && d(b1, arrow(b1)) < d(b1, arrow(b2)) && d(b2, arrow(b2)) < d(b2, arrow(b1)),
       'A\'s two lines start at one point: each number sits by its own arrow, apart from the other', JSON.stringify(bd));
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }

  console.log('\n13 Oct: what the voice says — no "kropka" read aloud, "teraz po kropkach!", S "wężykiem"');
  {
    const { page, errors, said } = await open(b, { seed: { name: 'ADA', lang: 'pl' }, log: seedLog([...SHAPES2, ['~', 2], ['S', 1]]) });
    await enter(page);
    // 1a: a recorded letter, then ". Patrz!": the voice gets "Patrz!", never a piece that starts with a stop
    const before = (await said()).length;
    await page.evaluate(() => window.__pisz.say('\u2063K\u2063. Patrz!'));
    await sleep(2500);
    const s1 = (await said()).slice(before);
    ok(s1.some(x => /^patrz!$/i.test(x)) && !s1.some(x => /^[\s.,;:!?\u2026\u2013\u2014-]/.test(x)), 'after a recorded letter: "patrz!" — no piece starting with a full stop (read as "kropka")', JSON.stringify(s1));
    // and a sentence said straight to the voice (no recording in it) is cleaned the same way
    await page.evaluate(() => window.__pisz.say('. Patrz jeszcze!'));
    await sleep(1500);
    ok((await said()).includes('patrz jeszcze!') && !(await said()).some(x => /^[.]/.test(x)), 'a sentence starting with a stop goes to the voice without it on every path');
    // 2a + 3a: the dots step for S: "wężykiem", then "teraz po kropkach!"
    await sitting(page, [{ g: 'S', steps: ['T'] }]);
    await ready(page, 'T');
    const s2 = (await said()).slice(before);
    ok(s2.includes('wężykiem') && !s2.includes('dookoła'), 'the guide draws the S "wężykiem", not "dookoła"', JSON.stringify(s2));
    ok(s2.includes('teraz po kropkach!'), 'and opens the dots with "teraz po kropkach!"', JSON.stringify(s2.slice(-3)));
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }

  console.log('\n13 Oct: too small to see — "narysuj większą!", not a miss (his 1a)');
  {
    // six dabs for an S (her S of 12 Oct 17:34): not a miss, no dots — "narysuj większą!", then her real S counts
    const { page, errors, said } = await open(b, { seed: { name: 'ADA', lang: 'pl' }, log: seedLog([...SHAPES2, ['S', 2]]) });
    await enter(page);
    await sitting(page, [{ g: 'S', steps: ['C'] }]);
    await ready(page, 'C');
    const dabs = Array.from({ length: 6 }, (_, i) => [{ x: 30 + (i % 3) * 3, y: 40 + Math.floor(i / 3) * 4 }, { x: 31 + (i % 3) * 3, y: 41 + Math.floor(i / 3) * 4 }]);
    await draw(page, dabs);
    await until(page, () => window.__said.includes('narysuj większą!'), null, 9000, 'bigger');
    const st1 = await page.evaluate(() => ({ st: window.__pisz.STEP.st, ready: window.__pisz.STEP.ready, overlay: window.__pisz.STEP.overlay || null, ink: window.__pisz.STEP.strokes.length,
                                            misses: window.__pisz.LOG.filter(r => r.g === 'S' && r.st === 'C').length, z: window.__pisz.LOG.filter(r => r.k === 'Z').length }));
    ok(st1.st === 'C' && st1.ready && !st1.overlay && st1.ink === 0 && st1.misses === 0 && st1.z === 1,
       'dabs for an S: "narysuj większą!", her ink goes, no miss, no dots, the step waits', JSON.stringify(st1));
    await draw(page, templateStrokes(P, 'S'));
    await until(page, () => window.__pisz.current() !== 'write' || (window.__pisz.LOG.some(r => r.g === 'S' && r.st === 'C')), null, 9000, 'S judged');
    ok((await rowsOf(page, 'S')).some(x => x.st === 'C' && x.ok === 1), 'then her S, drawn big, counts');
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }
  {
    // a tiny wrong shape gets "narysuj to większe!"; a tiny right one simply counts (size is not judged)
    const { page, errors } = await open(b, { seed: { name: 'ADA', lang: 'pl' }, log: seedLog([...SHAPES2, ['+', 2]]) });
    await enter(page);
    await sitting(page, [{ g: '+', steps: ['C'] }]);
    await ready(page, 'C');
    const seg = (a, z) => Array.from({ length: 8 }, (_, i) => ({ x: a.x + (z.x - a.x) * i / 7, y: a.y + (z.y - a.y) * i / 7 }));
    await draw(page, [seg({ x: 44, y: 45 }, { x: 47, y: 53 }), seg({ x: 47, y: 53 }, { x: 50, y: 45 })]);
    await until(page, () => window.__said.includes('narysuj to większe!'), null, 12000, 'bigger shape');
    ok(await page.evaluate(() => window.__pisz.LOG.filter(r => r.g === '+' && r.st === 'C').length === 0), 'a tiny wrong shape for "+": "narysuj to większe!", no miss');
    await draw(page, [seg({ x: 50, y: 44 }, { x: 50, y: 56 }), seg({ x: 44, y: 50 }, { x: 56, y: 50 })]);
    await until(page, () => window.__pisz.LOG.some(r => r.g === '+' && r.st === 'C'), null, 12000, 'judged');
    ok((await rowsOf(page, '+')).some(x => x.st === 'C' && x.ok === 1), 'a tiny right "+" counts: size is not judged');
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }
  {
    // twice at most: the third tiny try is a miss like any other — the dots come, so the road still finishes it
    const { page, errors, said } = await open(b, { seed: { name: 'ADA', lang: 'pl' }, log: seedLog([...SHAPES2, ['L', 2]]) });
    await enter(page);
    await sitting(page, [{ g: 'L', steps: ['C'] }]);
    await ready(page, 'C');
    const tinyZ = [Array.from({ length: 8 }, (_, i) => ({ x: 40 + (i % 2) * 3, y: 40 + i }))];   /* a tiny zigzag for L */
    for (let k = 0; k < 3; k++) {
      await draw(page, tinyZ);
      await sleep(k < 2 ? 2600 : 300);   /* the voice done before the next try */
    }
    await until(page, () => window.__pisz.STEP && window.__pisz.STEP.overlay === 'dots', null, 20000, 'dots after the third');
    const t3 = await page.evaluate(() => ({ z: window.__pisz.LOG.filter(r => r.k === 'Z').length, miss: window.__pisz.LOG.filter(r => r.g === 'L' && r.st === 'C' && !r.ok).length }));
    ok(t3.z === 2 && t3.miss === 1 && (await said()).filter(x => x === 'narysuj większą!').length === 2, 'asked twice to draw bigger; the third tiny try is a miss, and the dots come', JSON.stringify(t3));
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }
  {
    // her name: a tiny letter is asked bigger and the name waits on that letter
    const { page, errors } = await open(b, { seed: { name: 'ADA', lang: 'pl' }, log: seedLog([...SHAPES2, ['A', 3], ['D', 3]]) });
    await enter(page);
    await sitting(page, [{ g: 'ADA', name: true, steps: ['N'] }]);
    await until(page, () => window.__pisz.STEP && window.__pisz.STEP.st === 'N' && window.__pisz.STEP.ready, null, 20000, 'name step');
    /* three tiny strokes side by side, as many as the A has: tiny, and not an A */
    await draw(page, [0, 1, 2].map(k => Array.from({ length: 6 }, (_, i) => ({ x: 40 + k * 3, y: 45 + i * 1.6 }))));
    await until(page, () => window.__said.includes('narysuj większą!'), null, 12000, 'bigger in the name');
    const n1 = await page.evaluate(() => ({ g: window.__pisz.STEP.g.id, rows: window.__pisz.LOG.filter(r => r.st === 'N').length }));
    ok(n1.g === 'A' && n1.rows === 0, 'in her name: a tiny letter is asked bigger, and the name waits on that letter', JSON.stringify(n1));
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }

  console.log('\n12 Oct: his 🐞 bug mark — two quick taps on ⚙️');
  {
    const { page, errors, said } = await open(b, { seed: { name: 'ADA', lang: 'pl' }, log: seedLog([...SHAPES2, ['T', 2]]) });
    await enter(page);
    await sitting(page, [{ g: 'T', steps: ['C'] }]);
    await ready(page, 'C');
    await draw(page, [templateStrokes(P, 'T')[0]]);          /* the stem only: the letter is not done */
    await sleep(300);
    const gear = (...types) => page.evaluate(types => { const g = document.getElementById('gear'); types.forEach(t => g.dispatchEvent(new Event(t, { bubbles: true }))); }, types);
    const marks = () => page.evaluate(() => window.__pisz.LOG.filter(r => r.k === 'B'));
    /* one tap, and the mouse events a touch also fires: not a mark */
    await gear('touchstart', 'touchend', 'mousedown', 'mouseup');
    await sleep(600);
    ok((await marks()).length === 0, 'one tap on ⚙️ (with the mouse events a touch brings): no mark');
    const before = (await said()).length;
    await gear('touchstart', 'touchend'); await sleep(120); await gear('touchstart', 'touchend');
    await sleep(250);
    const m = await page.evaluate(() => {
      const r = window.__pisz.LOG.filter(r => r.k === 'B');
      return { n: r.length, row: r[0] && { g: r[0].g, st: r[0].st }, x: r[0] ? JSON.parse(r[0].x) : null,
               flash: document.getElementById('bugflash').classList.contains('on'), screen: window.__pisz.current(), st: window.__pisz.STEP && window.__pisz.STEP.st };
    });
    ok(m.n === 1 && m.x.scr === 'write' && m.x.st === 'C' && m.x.g === 'T' && m.x.ink.length === 1 && m.x.voice && m.x.b,
       'two quick taps: one 🐞 row with the screen, the step, the letter and her one line so far', JSON.stringify(m.x));
    ok(m.row.g === undefined && m.row.st === undefined, 'the row has no letter or step of its own: it never counts towards her progress', JSON.stringify(m.row));
    ok(m.flash && m.screen === 'write' && m.st === 'C', 'the 🐞 shows and her step goes on', JSON.stringify({ flash: m.flash, screen: m.screen, st: m.st }));
    ok((await said()).length === before, 'nothing is said', JSON.stringify((await said()).slice(before)));
    await sleep(1000);
    ok(!(await page.evaluate(() => document.getElementById('bugflash').classList.contains('on'))), 'the 🐞 is gone after a second');
    /* she can double-tap the gear too: one mark in 10 s at most */
    await gear('touchstart', 'touchend'); await sleep(120); await gear('touchstart', 'touchend');
    await sleep(250);
    ok((await marks()).length === 1, 'a second double tap within 10 s writes nothing');
    /* a touch the system takes over (touchcancel): no panel 1.2 s later */
    await gear('touchstart', 'touchcancel'); await sleep(1400);
    ok(await page.evaluate(() => window.__pisz.current()) === 'write', 'a cancelled touch on ⚙️ opens nothing');
    /* held, ⚙️ still opens the parent panel — and makes no mark */
    await gear('touchstart'); await sleep(1400);
    const held = await page.evaluate(() => window.__pisz.current());
    await gear('touchend'); await sleep(300);
    ok(held === 'parent' && (await marks()).length === 1, 'held 1.2 s, ⚙️ opens the parent panel as before, with no mark', held);
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }

  console.log('\n10 Oct: the right way shown, ↩️, once more, the whole name');
  {
    // a letter right in shape but drawn from the wrong end: it counts, and the way is shown
    const { page, errors, said } = await open(b, { seed: { name: 'ADA', lang: 'pl' }, log: seedLog([...SHAPES2, ['L', 2]]) });
    await enter(page);
    await sitting(page, [{ g: 'L', steps: ['C'] }]);
    await ready(page, 'C');
    await draw(page, templateStrokes(P, 'L', { reverse: true }));
    /* her taps on the figure, or on 👀, while the right way is shown cannot cut it short */
    await sleep(900);
    for (let k = 0; k < 3; k++) { await page.evaluate(() => { document.getElementById('model').click(); document.getElementById('watch').click(); }); await sleep(150); }
    await until(page, () => window.__pisz.current() !== 'write', null, 9000, 'item end, not stalled');
    const r = (await rowsOf(page, 'L')).filter(x => x.st === 'C');
    ok(r.length === 1 && r[0].ok === 1 && /start/.test(r[0].e), 'an L drawn from the wrong end still counts', JSON.stringify(r));
    /* praise is picked at random and "ale ładnie!" is two words: any praise, then the line */
    const sl = await said(), zi = sl.lastIndexOf('zobacz, skąd zaczynamy.');
    ok(zi > 0 && /!$/.test(sl[zi - 1]), '…and she hears praise, then "zobacz, skąd zaczynamy." on its own while its first line is drawn again (12 Oct)', JSON.stringify(sl.slice(-5)));
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }
  {
    // ↩️ in the dots step: only her last line goes, with its progress
    const { page, errors } = await open(b, { seed: { name: 'ADA', lang: 'pl' } });
    await enter(page);
    await sitting(page, [{ g: 'E', steps: ['R', 'T'] }]);
    await ready(page, 'R');
    ok(await page.evaluate(() => document.getElementById('undo').classList.contains('hide')), 'no ↩️ on the road');
    await draw(page, templateStrokes(P, 'E'));
    await ready(page, 'T');
    const E = templateStrokes(P, 'E');
    await draw(page, E.slice(0, 2));
    await page.evaluate(() => document.getElementById('undo').click());
    const u = await page.evaluate(() => ({ i: window.__pisz.STEP.i, raw: window.__pisz.STEP.raw.length, done1: window.__pisz.STEP.tr[1].done, done0: window.__pisz.STEP.tr[0].done }));
    ok(u.i === 1 && u.raw === 1 && u.done0 && !u.done1, '↩️ after two lines of E: the second goes, the first stays', JSON.stringify(u));
    await draw(page, [[{ x: 80, y: 95 }, { x: 70, y: 95 }, { x: 60, y: 95 }]]);   // a line begun in the wrong place…
    await page.evaluate(() => document.getElementById('undo').click());           // …taken back
    await draw(page, E.slice(1));
    /* the end of E takes ~8.0 s on master and b15 alike (measured 12 Nov): 12 s */
    await until(page, () => window.__pisz.current() !== 'write', null, 12000, 'E done');
    const row = await page.evaluate(() => window.__pisz.LOG.filter(r => r.g === 'E' && r.st === 'T')[0]);
    ok(row && row.ok === 1 && row.un === 2 && row.w === 0 && !row.e, 'the E is finished; two ↩️ logged, and the wrong start she took back does not count', JSON.stringify(row && { un: row.un, w: row.w, e: row.e }));
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }
  {
    // ↩️ while copying: a stray line taken back, and the L is looked at again
    const { page, errors } = await open(b, { seed: { name: 'ADA', lang: 'pl' }, log: seedLog([...SHAPES2, ['L', 2]]) });
    await enter(page);
    await sitting(page, [{ g: 'L', steps: ['C'] }]);
    await ready(page, 'C');
    await draw(page, templateStrokes(P, 'L').concat([[{ x: 70, y: 10 }, { x: 90, y: 30 }, { x: 95, y: 50 }]]));
    await page.evaluate(() => document.getElementById('undo').click());
    await until(page, () => window.__pisz.current() !== 'write', null, 8000, 'L done');
    const r = (await rowsOf(page, 'L')).filter(x => x.st === 'C');
    const n = await page.evaluate(() => window.__pisz.LOG.filter(r => r.g === 'L' && r.st === 'C').map(r => r.un));
    ok(r.length === 1 && r[0].ok === 1 && n[0] === 1, 'the stray line is gone and the L counts, with one ↩️ logged', JSON.stringify({ r, n }));
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }
  {
    // once more: a finished bubble writes it again; a miss then never counts against her
    const { page, errors } = await open(b, { seed: { name: 'ADA', lang: 'pl' }, log: seedLog(SHAPES2) });
    await enter(page);
    await sitting(page, [{ g: '|', steps: ['C'] }, { g: '-', steps: ['C'] }]);
    await ready(page, 'C');
    await draw(page, templateStrokes(P, '|'));
    await until(page, () => window.__pisz.current() === 'path', null, 15000, 'back on the path');
    const lv0 = await page.evaluate(() => window.__pisz.M['|'].lv);
    await page.evaluate(() => document.querySelectorAll('#bubbles .bub')[0].click());
    await sleep(300);
    const again = await page.evaluate(() => ({ again: !!(window.__pisz.RUN && window.__pisz.RUN.item.again), steps: window.__pisz.RUN && window.__pisz.RUN.item.steps.join(''), screen: window.__pisz.current() }));
    ok(again.again && again.steps === 'C' && again.screen === 'write', 'tapping the finished | writes it once more, as a copy', JSON.stringify(again));
    await ready(page, 'C', 4000);                                   // no intro the second time
    for (let k = 0; k < 2; k++) {
      await draw(page, templateStrokes(P, '-'));                  // a line across: not a |
      await until(page, () => window.__pisz.current() === 'path' || (window.__pisz.STEP && window.__pisz.STEP.ready && window.__pisz.STEP.strokes && !window.__pisz.STEP.strokes.length), null, 20000, 'miss ' + k);
    }
    await until(page, () => window.__pisz.current() === 'path', null, 10000, 'back after two misses');
    const st = await page.evaluate(() => ({ lv: window.__pisz.M['|'].lv, ag: window.__pisz.LOG.filter(r => r.g === '|' && r.ag).map(r => r.ok).join('') }));
    ok(st.ag === '00' && st.lv === lv0, 'two misses on the once-more: logged as such, and her level is untouched', JSON.stringify({ st, lv0 }));
    await page.evaluate(() => document.querySelectorAll('#bubbles .bub')[0].click());
    await ready(page, 'C', 4000);
    await draw(page, templateStrokes(P, '|'));
    await until(page, () => window.__pisz.current() === 'path', null, 15000, 'back on the path');
    const ok2 = await page.evaluate(() => window.__pisz.LOG.filter(r => r.g === '|' && r.ag && r.ok).length);
    ok(ok2 === 1, 'a good once-more counts', 'ok rows ' + ok2);
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }
  {
    // copying, missed twice: dots under the next try, then the road that always finishes (his call 2b)
    const { page, errors, said } = await open(b, { seed: { name: 'ADA', lang: 'pl' }, log: seedLog([...SHAPES2, ['L', 2]]) });
    await enter(page);
    await sitting(page, [{ g: 'L', steps: ['C'] }]);
    await ready(page, 'C');
    await draw(page, templateStrokes(P, 'O'));                          // not an L
    await until(page, () => window.__said.includes('spróbujmy jeszcze raz.'), null, 15000, 'first miss shown again');
    const o1 = await page.evaluate(() => window.__pisz.STEP.overlay);
    await draw(page, templateStrokes(P, 'O'));                          // not an L again
    await until(page, () => window.__pisz.STEP && window.__pisz.STEP.st === 'R', null, 15000, 'the road');
    const r1 = await page.evaluate(() => ({ steps: window.__pisz.RUN.steps.join(''), model: document.getElementById('model').classList.contains('on') }));
    ok(o1 === 'dots' && r1.steps === 'CR' && !r1.model, 'first miss: dots under her next try; second miss: the road, without the figure', JSON.stringify({ o1, r1 }));
    await ready(page, 'R');
    await draw(page, templateStrokes(P, 'L'));
    await until(page, () => window.__pisz.current() !== 'write', null, 8000, 'item end');
    const r = await rowsOf(page, 'L');
    ok(r.slice(-3).map(x => x.st + x.ok).join(' ') === 'C0 C0 R1', 'logged: two missed copies, then her road', JSON.stringify(r));
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }
  {
    // from memory, missed twice: dots (with numbered starts) and a helped copy, then the road — no third demo
    const { page, errors, said } = await open(b, { seed: { name: 'ADA', lang: 'pl' }, log: seedLog([...SHAPES2, ['L', 3]], 3) });
    await enter(page);
    await sitting(page, [{ g: 'L', steps: ['M'] }]);
    await ready(page, 'M');
    await draw(page, templateStrokes(P, 'O'));
    await until(page, () => window.__said.includes('spróbujmy jeszcze raz.'), null, 15000, 'first miss shown again');
    const help = await page.evaluate(() => {
      const a = window.__pisz, s = a.STEP.g.strokes[0].pts[0], cv = document.getElementById('dot'), rc = cv.getBoundingClientRect(), k = cv.width / rc.width, c = a.toClient(s.x + 2, s.y);   /* inside the start dot (no number in it since 12 Oct) */
      const px = cv.getContext('2d').getImageData(Math.round((c.x - rc.left) * k), Math.round((c.y - rc.top) * k), 1, 1).data;
      return { overlay: a.STEP.overlay, startDot: px[1] > 120 && px[0] < 80 };
    });
    const n0 = (await said()).length;
    await draw(page, templateStrokes(P, 'O'));
    await until(page, () => window.__pisz.STEP && window.__pisz.STEP.st === 'R' && window.__pisz.STEP.ready, null, 15000, 'the road, at once');
    const s2 = (await said()).slice(n0);
    ok(help.overlay === 'dots' && help.startDot && !s2.includes('patrz!') && s2.includes('teraz ty!'), 'memory miss: dots with the numbered green start; second miss: straight to the road, no third demo', JSON.stringify({ help, s2 }));
    await draw(page, templateStrokes(P, 'L'));
    await until(page, () => window.__pisz.current() !== 'write', null, 8000, 'item end');
    const r = await rowsOf(page, 'L');
    ok(r.slice(-3).map(x => x.st + x.ok + (x.h ? 'h' : '')).join(' ') === 'M0 C0h R1', 'logged: a missed memory, a helped copy missed, the road', JSON.stringify(r.slice(-3)));
    ok(await page.evaluate(() => !!window.__pisz.SES.done[0].s), 'and her L still shows on the path');
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }
  {
    // a Y drawn as a V: not accepted, she is asked to finish it, and the stem completes it (11 Oct)
    const { page, errors, said } = await open(b, { seed: { name: 'ADA', lang: 'pl' }, log: seedLog([...SHAPES2, ['/', 3], ['\\', 3], ['Y', 2]]) });
    await enter(page);
    await sitting(page, [{ g: 'Y', steps: ['C'] }]);
    await ready(page, 'C');
    const line = (a, b, n = 24) => Array.from({ length: n + 1 }, (_, i) => ({ x: a.x + (b.x - a.x) * i / n, y: a.y + (b.y - a.y) * i / n }));
    await draw(page, [line({ x: -2, y: -12 }, { x: 36, y: 56 }), line({ x: 81, y: 0 }, { x: 32, y: 56 })]);
    await until(page, () => window.__said.includes('dokończ literkę!'), null, 6000, 'asked to finish');
    const still = await page.evaluate(() => ({ screen: window.__pisz.current(), st: window.__pisz.STEP && window.__pisz.STEP.st, rows: window.__pisz.LOG.filter(r => r.g === 'Y' && r.st === 'C').length }));
    ok(still.screen === 'write' && still.st === 'C' && still.rows === 0, 'her V is not accepted as Y: "dokończ literkę!", and the step waits', JSON.stringify(still));
    await draw(page, [line({ x: 34, y: 56 }, { x: 34, y: 112 })]);
    await until(page, () => window.__pisz.current() !== 'write', null, 8000, 'item end');
    const r = (await rowsOf(page, 'Y')).filter(x => x.st === 'C');
    ok(r.length === 1 && r[0].ok === 1, 'the stem added: the Y counts', JSON.stringify(r));
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }
  {
    // her name: the letters she has written sit side by side above the pad, not stacked in the corner
    const { page, errors } = await open(b, { seed: { name: 'NADIA', lang: 'pl' } });
    await enter(page);
    await sitting(page, [{ g: 'NADIA', steps: ['N'], name: true }]);
    await until(page, () => window.__pisz.STEP && window.__pisz.STEP.ready, null, 15000, 'name ready');
    const cells = await page.evaluate(() => [...document.querySelectorAll('#namestrip canvas')].map(c => { const r = c.getBoundingClientRect(); return { x: Math.round(r.left), w: Math.round(r.width) }; }));
    const pad = await page.evaluate(() => { const r = document.getElementById('pad').getBoundingClientRect(); return { l: r.left, r: r.right }; });
    const row = cells.length === 5 && cells.every((c, i) => i === 0 || c.x >= cells[i - 1].x + cells[i - 1].w);
    const centred = Math.abs((cells[0].x - pad.l) - (pad.r - (cells[4].x + cells[4].w))) < 4;
    ok(row && centred, 'five cells in a row, centred over the pad', JSON.stringify({ cells, pad }));
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }
  {
    // her name fits its bubble
    const { page, errors } = await open(b, { seed: { name: 'NADIA', lang: 'pl' } });
    await enter(page);
    await page.evaluate(() => { const s = window.__pisz.SES; s.items = [{ g: 'O', steps: ['C'] }, { g: 'NADIA', steps: ['N'], name: true }]; s.done = {}; window.__pisz.runItem(0); });
    await sleep(300);
    await page.evaluate(() => document.getElementById('wback').click()); await sleep(500);
    const edge = await page.evaluate(() => {
      const c = document.querySelectorAll('#bubbles .bub canvas')[1], x = c.getContext('2d'), w = c.width, h = c.height, band = Math.max(2, Math.round(w * 0.03));
      const ink = x0 => { const d = x.getImageData(x0, 0, band, h).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 40) n++; return n; };
      const mid = x.getImageData(Math.round(w * 0.3), 0, Math.round(w * 0.4), h).data; let m = 0; for (let i = 3; i < mid.length; i += 4) if (mid[i] > 40) m++;
      return { left: ink(0), right: ink(w - band), middle: m };
    });
    ok(edge.left === 0 && edge.right === 0 && edge.middle > 100, 'a five-letter name fits its bubble, nothing cut at the edges', JSON.stringify(edge));
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }

  /* ---------------------------------------------------------------- */
  console.log('\n9 Oct: the dot on top, taps that wait, other fingers, the figure again');
  {
    // the green dot is drawn above her ink, so her line can never hide it
    const { page, errors } = await open(b, { seed: { name: 'ADA', lang: 'pl' } });
    await enter(page);
    await sitting(page, [{ g: 'O', steps: ['T'] }]);
    await ready(page, 'T');
    const O = templateStrokes(P, 'O')[0];
    await draw(page, [O.slice(0, Math.round(O.length * 0.45))]);
    const r = await page.evaluate(() => {
      const a = window.__pisz, d = a.STEP.dotAt(), kids = [...document.getElementById('pad').children].map(e => e.id);
      const at = (id, p) => { const cv = document.getElementById(id), rc = cv.getBoundingClientRect(), k = cv.width / rc.width, c = a.toClient(p.x + 2, p.y);
                              return Array.from(cv.getContext('2d').getImageData(Math.round((c.x - rc.left) * k), Math.round((c.y - rc.top) * k), 1, 1).data); };
      return { order: kids.indexOf('dot') > kids.indexOf('ink'), dot: at('dot', d), ink: at('ink', d) };
    });
    const green = px => px[1] > 120 && px[0] < 80 && px[3] > 200;
    ok(r.order && green(r.dot), 'the green dot has its own layer, above her ink', JSON.stringify(r));
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }
  {
    // her taps on the word never cut the voice; four taps are one request
    const { page, errors, said, speech } = await open(b, { seed: { name: 'ADA', lang: 'pl' }, log: seedLog(SHAPES2) });
    await enter(page);
    await runItemOf(page, 'D');
    await sleep(300);                                            // "d jak dom. patrz!" is playing
    for (let i = 0; i < 4; i++) { await page.evaluate(() => document.getElementById('word').click()); await sleep(80); }
    await until(page, () => window.__pisz.STEP && !window.__pisz.STEP.intro, null, 15000, 'intro over');
    await sleep(2500);
    const s = await said(), sp = await speech();
    ok(!sp.cuts.length && !sp.dropped.length, 'four taps on the word while the letter is introduced: nothing is cut', JSON.stringify(sp));
    ok(s.filter(x => x === 'd jak dom').length === 1, 'and "d jak dom" comes once, after the voice is free', JSON.stringify(s));
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }
  {
    // her book: tapping card after card never cuts; the last tap replaces one still waiting
    const { page, errors, said, speech } = await open(b, { seed: { name: 'ADA', lang: 'pl' } });
    await enter(page);
    await page.click('#tobook'); await sleep(300);
    await until(page, () => !window.__pisz.voiceBusy(), null, 8000, 'the voice free');
    const n0 = (await said()).length;
    await page.evaluate(() => { const ids = window.__pisz.P.allFor('pl', false), cards = [...document.querySelectorAll('#cards .card')];
      for (const id of ['A', 'B', 'C']) { cards[ids.indexOf(id)].click(); document.getElementById('detail').classList.remove('on'); } });
    await sleep(4000);
    const s = (await said()).slice(n0), sp = await speech();
    ok(!sp.cuts.length && s.join('|') === 'a jak auto|c jak cebula', 'A, B, C tapped in a row: A is finished, then C (B, still waiting, was replaced)', JSON.stringify({ s, sp }));
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }
  {
    // a sentence the iPad cuts on its own is written into her log, and shown in the report; our own stop is not
    const { page, errors } = await open(b, { seed: { name: 'ADA', lang: 'pl' } });
    await enter(page);
    await page.evaluate(() => { window.__failText = 'zacznij od zielonej kropki.'; window.__pisz.say('zacznij od zielonej kropki.'); });
    await sleep(600);
    await page.evaluate(() => { window.__pisz.say('jeden dwa trzy cztery pięć sześć'); });
    await sleep(200);
    await page.evaluate(() => window.__pisz.hush());
    await sleep(300);
    const q = await page.evaluate(() => window.__pisz.LOG.filter(r => r.k === 'Q').map(r => r.x));
    ok(q.length === 1 && /^interrupted \| zacznij od zielonej kropki\.$/.test(q[0]), 'a sentence cut by the iPad is logged (row Q); the one we stopped on leaving is not', JSON.stringify(q));
    await page.evaluate(() => window.__pisz.openParent()); await sleep(300);
    await page.click('#statsbtn'); await sleep(400);
    ok(/Speech that did not finish \(1\)/.test(await page.textContent('#rep')), 'the parent report lists it');
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }
  {
    // other fingers on the glass: a resting one is not ink, never nags, never blocks her drawing finger
    const { page, errors, said } = await open(b, { seed: { name: 'ADA', lang: 'pl' } });
    await enter(page);
    await sitting(page, [{ g: 'O', steps: ['T'] }, { g: 'L', steps: ['C'] }, { g: 'Ż', steps: ['T'] }]);
    await ready(page, 'T');
    const n0 = (await said()).length;
    const finger = (type, p, id) => page.evaluate(({ type, p, id }) => { const pad = document.getElementById('pad'), c = window.__pisz.toClient(p.x, p.y);
      pad.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', isPrimary: false, bubbles: true, cancelable: true, clientX: c.x, clientY: c.y, buttons: type === 'pointerup' ? 0 : 1 })); }, { type, p, id });
    await finger('pointerdown', { x: 110, y: 120 }, 70);          // the side of her hand, down first, far from the O
    await draw(page, templateStrokes(P, 'O'));                      // then her finger draws the O
    await finger('pointerup', { x: 110, y: 120 }, 70);
    await until(page, () => window.__pisz.current() !== 'write', null, 8000, 'O done');
    const o = (await rowsOf(page, 'O'))[0], s = (await said()).slice(n0);
    ok(o && o.ok === 1 && !s.some(x => /zacznij|rysuj dalej/.test(x)), 'a hand resting first does not block her O, and nothing tells her off', JSON.stringify({ o, s }));
    const w = await page.evaluate(() => window.__pisz.LOG.filter(r => r.g === 'O')[0].w);
    ok(w === 0, 'and it is not counted as a wrong start', 'w=' + w);
    // copying L with a finger resting on the glass: no blob of ink from it
    await page.evaluate(() => window.__pisz.runItem(1));
    await ready(page, 'C');
    await finger('pointerdown', { x: 100, y: 10 }, 80);
    await draw(page, templateStrokes(P, 'L'));
    const strokes = await page.evaluate(() => window.__pisz.STEP.strokes ? window.__pisz.STEP.strokes.length : -1);
    await finger('pointerup', { x: 100, y: 10 }, 80);
    ok(strokes === P.G.L.strokes.length, `only her ${P.G.L.strokes.length} lines are ink, the resting finger none`, 'strokes ' + strokes);
    await until(page, () => window.__pisz.current() !== 'write', null, 8000, 'L done');
    // a dot is still a tap: Ż over the dots, its dot tapped
    await page.evaluate(() => window.__pisz.runItem(2));
    await ready(page, 'T');
    await draw(page, templateStrokes(P, 'Ż'));
    await until(page, () => window.__pisz.current() !== 'write', null, 8000, 'Ż done');
    ok((await rowsOf(page, 'Ż'))[0].ok === 1, 'a short tap with no other finger down still makes the dot of Ż');
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }
  {
    // the figure above the pad writes itself again at every tap, without words, and the pad stays hers
    const { page, errors, said } = await open(b, { seed: { name: 'ADA', lang: 'pl' }, log: seedLog([...SHAPES2, ['L', 2]]) });
    await enter(page);
    await sitting(page, [{ g: 'L', steps: ['C'] }]);
    await ready(page, 'C');
    const n0 = (await said()).length;
    await page.click('#model');
    const d1 = await page.evaluate(() => { const d = window.__pisz.DEMO_ON; window.__d1 = d; return d && { where: d.where, quiet: d.quiet }; });
    await sleep(300);
    await page.click('#model');
    const again = await page.evaluate(() => !!window.__pisz.DEMO_ON && window.__pisz.DEMO_ON !== window.__d1);
    ok(d1 && d1.where === 'model' && d1.quiet && again, 'a tap on the figure writes it again, and a second tap starts it over', JSON.stringify(d1));
    ok((await said()).length === n0, 'without a word');
    await draw(page, templateStrokes(P, 'L'));
    await until(page, () => window.__pisz.current() !== 'write', null, 8000, 'L done');
    ok((await rowsOf(page, 'L')).some(r => r.st === 'C' && r.ok === 1), 'and she can copy it meanwhile');
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }

  /* ---------------------------------------------------------------- */
  console.log('\nher first real session, 7 Oct');
  {
    // a finger lifted half way round the O: back on the green dot, it carries on
    const { page, errors, said } = await open(b, { seed: { name: 'ADA', lang: 'pl' } });
    await enter(page);
    await sitting(page, [{ g: 'O', steps: ['T'] }]);
    await ready(page, 'T');
    const O = templateStrokes(P, 'O')[0], h = Math.round(O.length * 0.45);
    await draw(page, [O.slice(0, h)]);
    /* read the guide canvas itself: green where she stopped, not at the start */
    const lifted = await page.evaluate(() => {
      const a = window.__pisz, d = a.STEP.dotAt(), s0 = a.STEP.g.strokes[0].pts[0], cv = document.getElementById('dot');
      const r = cv.getBoundingClientRect(), k = cv.width / r.width, x = cv.getContext('2d');
      /* beside the centre, where the dot's white number is not */
      const green = p => { const c = a.toClient(p.x + 2, p.y), px = x.getImageData(Math.round((c.x - r.left) * k), Math.round((c.y - r.top) * k), 1, 1).data;
                           return px[1] > 120 && px[0] < 80 && px[2] < 120; };
      return { idx: a.STEP.tr[0].idx, atStop: green(d), atStart: green(s0) };
    });
    ok(lifted.idx > 0 && lifted.atStop && !lifted.atStart, 'after the lift the green dot is drawn where she stopped, and no longer at the start', JSON.stringify(lifted));
    const n0 = (await said()).length;
    await draw(page, [[{ x: 46, y: 50 }]]);                     // the middle of the O: nowhere
    await sleep(100);
    ok((await said()).slice(n0).includes('rysuj dalej od zielonej kropki.'), 'a touch elsewhere: "rysuj dalej od zielonej kropki", not "zacznij"', JSON.stringify((await said()).slice(n0)));
    await draw(page, [O]);                                       // back to the start dot, and round
    await until(page, () => window.__pisz.current() !== 'write', null, 8000, 'item end');
    const r = await rowsOf(page, 'O');
    ok(r.length === 1 && r[0].ok === 1, 'going back to the start dot, as told, finishes the O', JSON.stringify(r));
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }
  {
    // the sponge in the dots step: her ink goes, the letter starts again
    const { page, errors } = await open(b, { seed: { name: 'ADA', lang: 'pl' } });
    await enter(page);
    await sitting(page, [{ g: 'E', steps: ['R', 'T'] }]);
    await ready(page, 'R');
    ok(await page.evaluate(() => document.getElementById('clear').classList.contains('hide')), 'no sponge on the road');
    await draw(page, templateStrokes(P, 'E'));
    await ready(page, 'T');
    ok(await page.evaluate(() => !document.getElementById('clear').classList.contains('hide')), 'the sponge is there in the dots step');
    const E = templateStrokes(P, 'E');
    await draw(page, E.slice(0, 2));
    await page.evaluate(() => document.getElementById('clear').click());
    const c = await page.evaluate(() => ({ i: window.__pisz.STEP.i, raw: window.__pisz.STEP.raw.length, idx: window.__pisz.STEP.tr[0].idx, done: window.__pisz.STEP.tr[0].done }));
    ok(c.i === 0 && c.raw === 0 && c.idx === 0 && !c.done, 'tapping it wipes her two lines and the E starts again from line 1', JSON.stringify(c));
    await draw(page, E);
    await until(page, () => window.__pisz.current() !== 'write', null, 8000, 'item end');
    const row = await page.evaluate(() => window.__pisz.LOG.filter(r => r.g === 'E' && r.st === 'T')[0]);
    ok(row && row.ok === 1 && row.cl === 1 && P.unpack(row.s).length === 4, 'the dots step is logged with one wipe, and only the clean E is kept', JSON.stringify(row && { cl: row.cl, n: row.n }));
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }
  {
    // the figure above the pad: only while copying
    const { page, errors } = await open(b, { seed: { name: 'ADA', lang: 'pl' } });
    await enter(page);
    await sitting(page, [{ g: '|', steps: ['C'] }, { g: '-', steps: ['R', 'T'] }]);
    await ready(page, 'C');
    const m0 = await page.evaluate(() => document.getElementById('model').classList.contains('on'));
    await draw(page, templateStrokes(P, '|'));
    await until(page, () => window.__pisz.current() === 'path', null, 15000, 'back on the path');
    await page.evaluate(() => window.__pisz.runItem(1));
    await sleep(150);
    const m1 = await page.evaluate(() => document.getElementById('model').classList.contains('on'));
    ok(m0 && !m1, 'after copying "|", the road for "-" no longer shows "|" above the pad', JSON.stringify({ m0, m1 }));
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }
  {
    // a miss while copying: she watches it shown again, then writes it, helped
    const { page, errors, said } = await open(b, { seed: { name: 'ADA', lang: 'pl' }, log: seedLog([...SHAPES2, ['L', 2]]) });
    await enter(page);
    await sitting(page, [{ g: 'L', steps: ['C'] }]);
    await ready(page, 'C');
    await draw(page, scribble(4, 9).map(s => s.map(p => ({ x: p.x * 0.6, y: p.y }))));
    await until(page, () => window.__said.includes('popatrz jeszcze raz.'), null, 8000, 'the miss');
    const live = await page.evaluate(() => window.__pisz.STEP.ready);
    await until(page, () => window.__said.includes('spróbujmy jeszcze raz.'), null, 12000, 'the replay over');
    await draw(page, templateStrokes(P, 'L'));
    await until(page, () => window.__pisz.current() !== 'write', null, 8000, 'item end');
    const r = (await rowsOf(page, 'L')).filter(x => x.st === 'C');
    ok(!live && r.map(x => x.st + x.ok).join(' ') === 'C0 C1' && r[1].h === 1, 'after a miss she watches it shown again, then writes it — counted as helped', JSON.stringify({ live, r }));
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }
  {
    // ✏️ in her book: a letter she chooses
    const { page, errors } = await open(b, { seed: { name: 'ADA', lang: 'pl' } });
    await enter(page);
    const n0 = await page.evaluate(() => window.__pisz.SES.items.length);
    await page.click('#tobook'); await sleep(300);
    await page.evaluate(() => { const cards = [...document.querySelectorAll('#cards .card')]; const ids = window.__pisz.P.allFor('pl', false); cards[ids.indexOf('A')].click(); });
    await sleep(200);
    ok(await page.isVisible('#detailwrite'), 'the letter A in her book has a ✏️');
    await page.click('#detailwrite'); await sleep(300);
    const r = await page.evaluate(() => ({ screen: window.__pisz.current(), g: window.__pisz.RUN && window.__pisz.RUN.item.g, steps: window.__pisz.RUN && window.__pisz.RUN.item.steps.join(''),
                                           n: window.__pisz.SES.items.length }));
    ok(r.screen === 'write' && r.g === 'A' && r.steps === 'RTC' && r.n === n0 + 1, 'tapping it starts A now — road, dots, copy, as a new letter — added to this sitting', JSON.stringify(r));
    for (const st of ['R', 'T']) { await ready(page, st); await draw(page, templateStrokes(P, 'A')); }
    await ready(page, 'C'); await draw(page, templateStrokes(P, 'A'));
    await until(page, () => window.__pisz.current() === 'path', null, 15000, 'back on the path');
    const rows = await rowsOf(page, 'A');
    ok(rows.map(x => x.st + x.ok).join(' ') === 'R1 T1 C1', 'her A counts like any letter', JSON.stringify(rows));
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }
  {
    // after the day's last sitting the ✏️ is not offered; after an earlier one it starts the next sitting
    const { page, errors } = await open(b, { seed: { name: 'ADA', lang: 'pl', day: '', sessionsToday: 0, maxS: 3 } });
    await page.evaluate(() => { const a = window.__pisz; a.S.sessionsToday = 3; a.openBook('end'); });
    await page.evaluate(() => document.querySelector('#cards .card').click()); await sleep(200);
    ok(!(await page.isVisible('#detailwrite')), 'after the last sitting of the day: no ✏️');
    await page.evaluate(() => { document.getElementById('detail').classList.remove('on'); const a = window.__pisz; a.S.sessionsToday = 1; a.openBook('end'); });
    await page.evaluate(() => { const cards = [...document.querySelectorAll('#cards .card')]; const ids = window.__pisz.P.allFor('pl', false); cards[ids.indexOf('A')].click(); });
    await sleep(200);
    await page.click('#detailwrite'); await sleep(300);
    const r = await page.evaluate(() => ({ g: window.__pisz.RUN && window.__pisz.RUN.item.g, first: window.__pisz.SES.items[0].g, dup: window.__pisz.SES.items.filter(x => x.g === 'A').length }));
    ok(r.g === 'A' && r.first === 'A' && r.dup === 1, 'after an earlier sitting: the next sitting starts, with her A first', JSON.stringify(r));
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }

  /* ---------------------------------------------------------------- */
  console.log('\nher book');
  {
    const log = seedLog([...SHAPES2, ['L', 4]], 3);
    log.push({ t: Date.now() - 2 * DAY, l: 'pl', g: 'L', st: 'C', ok: 1, s: P.pack(childify(P.G.L, { seed: 1, noise: 'heavy' })) });
    log.push({ t: Date.now() - DAY, l: 'pl', g: 'L', st: 'M', ok: 1, s: P.pack(childify(P.G.L, { seed: 2 })) });
    const { page, errors, said } = await open(b, { seed: { name: 'ADA', lang: 'pl' }, log });
    await enter(page);
    await page.click('#tobook'); await sleep(300);
    const n = await page.evaluate(() => document.querySelectorAll('#cards .card').length);
    ok(n === P.allFor('pl').length, `every shape and letter has a page (${n})`);
    ok(await page.evaluate(() => document.querySelectorAll('#cards .card.none').length) === n - 1, 'only L has her ink; the rest are faint');
    await page.evaluate(() => [...document.querySelectorAll('#cards .card')].find(c => !c.classList.contains('none') && c.querySelectorAll('.lv i.on').length === 5).click());
    await sleep(300);
    ok(await page.isVisible('#detail') && await page.evaluate(() => document.querySelectorAll('#detailrow canvas').length) === 2, 'L opens her first and her latest L side by side');
    ok((await said()).includes('l jak lody'), 'and says "l jak lody"');
    await page.click('#detail'); await sleep(100);
    await page.click('#bookback'); await sleep(200);
    ok((await state(page)).screen === 'path', 'back to today\'s path');
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }

  /* ---------------------------------------------------------------- */
  console.log('\none parent dashboard for both apps, on his phone');
  {
    const env = { STORE: fakeKV() };
    const KEY = 'family-key-0123456789';
    const log = seedLog([...SHAPES2, ['L', 5], ['T', 3]], 4);
    log.push({ t: Date.now() - DAY, l: 'pl', g: 'L', st: 'M', ok: 1, s: P.pack(childify(P.G.L, { seed: 2 })) });
    await worker.fetch(new Request(SYNC + '/s/' + KEY, { method: 'POST', body: JSON.stringify({ log, name: 'ADA', settings: { size: 5 } }) }), env);
    // what Litery's service answers: its log, and the mastery it rebuilt
    const t0 = Date.now() - 2 * DAY;
    const litery = { name: 'ADA', prizes: ['⭐️', '🚀'], settings: {},
      log: [{ t: t0, l: 'pl', k: 'L', x: 's', w: 0, ms: 2100 }, { t: t0 + 1, l: 'pl', k: 'L', x: 'k', w: 1, ms: 4100 },
            { t: t0 + 2, l: 'pl', k: 'L', x: 'k', w: 0, ms: 3000 }, { t: t0 + 3, l: 'pl', k: 'P', x: '⭐️' }],
      mastery: { 'pl:L:s': { n: 46, ft: 30, box: 2, last: t0, ms: [2100] }, 'pl:L:k': { n: 43, ft: 25, box: 3, last: t0 + 2, ms: [3000] },
                 'pl:L:m': { n: 39, ft: 35, box: 5, last: t0 - DAY, ms: [1800] } } };
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    const page = await ctx.newPage();
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.route(SYNC + '/**', async route => {
      const res = await worker.fetch(new Request(route.request().url(), { method: route.request().method() }), env);
      route.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body: await res.text() });
    });
    let literyKey = '';
    await page.route('https://litery-sync.pawlo999.workers.dev/**', route => {
      literyKey = route.request().url().split('/s/')[1];
      route.fulfill({ status: 200, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' }, body: JSON.stringify(litery) });
    });
    await page.goto(BASE_URL + 'parent.html');
    await page.fill('#key', KEY); await page.click('#go'); await sleep(900);
    ok((await page.textContent('#title')) === 'How Ada is doing', 'one key loads her record');
    ok(literyKey === KEY, 'the same key asks Litery\'s service too');
    ok(/letters known/.test(await page.textContent('#litrep')) && (await page.evaluate(() => document.querySelectorAll('#litrep table tr').length)) >= 4,
       'Litery: letters by box, first try, time, last 10 days');
    const tog = await page.evaluate(() => [...document.querySelectorAll('#tletters span')].map(s => s.textContent));
    ok(await page.isVisible('#together') && tog[0] === 'K' && tog.includes('S') && !tog.includes('M'),
       'five minutes together: the letters she is on now (K, S), not the ones she knows (M)', JSON.stringify(tog));
    ok(/sound, not the name/.test(await page.textContent('#ttips')), 'with what to do: the sound, not the name');
    await page.click('#tab-pisz'); await sleep(200);
    ok(await page.isVisible('#rep') && await page.evaluate(() => document.querySelectorAll('#rep .smp canvas').length) >= 1 &&
       /Her next sitting/.test(await page.textContent('#rep')), 'Pisz tab: her handwriting and what comes next');
    await page.reload(); await sleep(900);
    ok((await page.textContent('#title')) === 'How Ada is doing' && await page.isVisible('#rep'), 'the key and the tab are remembered on that phone');
    await page.screenshot({ path: `test/out/${engine}-parent-phone.png`, fullPage: true });
    await page.click('#tab-litery'); await sleep(200);
    await page.screenshot({ path: `test/out/${engine}-parent-phone-litery.png`, fullPage: true });
    ok(!errors.length, 'no errors', errors.join(' | '));
    await ctx.close();
  }

  /* ---------------------------------------------------------------- */
  console.log('\nleft hand, and paper every third sitting');
  {
    const { page, errors, said } = await open(b, { seed: { name: 'ADA', lang: 'pl', left: true, sessionsAll: 2 }, log: seedLog([...SHAPES2, ['L', 2]]), viewport: IPAD_LAND });
    await enter(page);
    await runItemOf(page, 'L');
    await ready(page, 'C');
    const pos = await page.evaluate(() => ({ m: document.getElementById('model').getBoundingClientRect().left, p: document.getElementById('pad').getBoundingClientRect().left }));
    ok(pos.m > pos.p, 'left-handed: the model is on the right of the pad');
    await draw(page, childify(P.G.L, { seed: 4, place: false }));
    await until(page, () => window.__pisz.current() !== 'write', null, 8000, 'item end');
    await playSitting(page);
    ok((await page.textContent('#esub')).includes('kredką na kartce'), 'the third sitting ends with "napisz … kredką na kartce"', await page.textContent('#esub'));
    ok(!errors.length, 'no errors', errors.join(' | '));
    await page.context().close();
  }

  /* ---------------------------------------------------------------- */
  if (engine === 'chromium') {
    console.log('\noffline: in the car, at her grandmother\'s');
    const ctx = await b.newContext({ viewport: IPAD, hasTouch: true });
    const page = await ctx.newPage();
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(BASE_URL + 'index.html?c=0');
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await page.reload(); await sleep(800);
    const controlled = await page.evaluate(() => !!navigator.serviceWorker.controller);
    await ctx.setOffline(true);
    await page.reload(); await sleep(600);
    const up = await page.evaluate(() => !!(window.Pisz && document.getElementById('setup')));
    ok(controlled && up, 'with the network gone the app still opens, engine and all');
    ok(!errors.length, 'no errors', errors.join(' | '));
    await ctx.close();
  }

  /* ---------------------------------------------------------------- */
  console.log('\nan app error never leaves her stuck');
  {
    const { page, errors } = await open(b, { seed: { name: 'ADA', lang: 'pl' } });
    await page.evaluate(() => {
      const orig = CanvasRenderingContext2D.prototype.fillText; let once = true;
      CanvasRenderingContext2D.prototype.fillText = function (t, ...a) {
        if (once && t === '✏️') { once = false; throw new Error('simulated crash inside the demo'); }
        return orig.call(this, t, ...a);
      };
    });
    await enter(page);
    await page.evaluate(() => document.querySelector('.bub.next').click());
    const t0 = Date.now();
    await ready(page, 'R', 12000);
    ok(Date.now() - t0 < 6000, `the pad takes ink again ${((Date.now() - t0) / 1000).toFixed(1)} s after a crash in the demo`);
    const e = await page.evaluate(() => window.__pisz.LOG.filter(r => r.k === 'E').map(r => r.x));
    ok(e.length === 1 && /simulated crash/.test(e[0]), 'the error is written into her log for the parent report', JSON.stringify(e));
    ok(errors.length === 1, 'and nothing else went wrong', errors.join(' | '));
    await page.context().close();
  }

  await b16(b);
  await recallPath(b);
  await b15(b);

  await b.close();
}

for (const e of which === 'all' ? ['webkit', 'chromium'] : [which]) await suite(e);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
