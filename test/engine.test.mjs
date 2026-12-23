// node test/engine.test.mjs — the engine, without a browser.
import { createRequire } from 'module';
import { childify, scribble, traceAlong, rng } from './childify.mjs';
const require = createRequire(import.meta.url);
const P = require('../engine.js');

let pass = 0, fail = 0;
const ok = (c, m, x = '') => { c ? (pass++, console.log('  ✓ ' + m)) : (fail++, console.log('  ✗ ' + m + (x ? '   <- ' + x : ''))); };
const section = s => console.log('\n' + s);
const ids = Object.keys(P.G);
const letters = ids.filter(id => P.G[id].kind === 'letter');
const pct = x => (100 * x).toFixed(1) + '%';

/* ------------------------------------------------------------------ */
section('templates follow the school rules');
{
  const bad = ids.filter(id => P.G[id].strokes.some(s => !s.pts.length || s.pts.some(p => isNaN(p.x) || isNaN(p.y))));
  ok(!bad.length, 'every glyph parses into finite points', bad.join(' '));
  const late = [...letters, ...P.DIGITS].filter(id => {
    const g = P.G[id], p = g.strokes[0].pts[0];
    return p.y > g.body.y0 + g.body.h * 0.45;
  });
  ok(!late.length, 'every letter and digit starts in its top half', late.join(' '));
  const wrongWay = [];
  ids.forEach(id => {
    const g = P.G[id];
    g.src.forEach((src, i) => {
      if (g.mark.includes(i)) return;
      const m = src.match(/^M ([-\d.]+) ([-\d.]+) L ([-\d.]+) ([-\d.]+)$/);
      if (!m) return;
      const dx = m[3] - m[1], dy = m[4] - m[2];
      if (Math.abs(dy) > 2 * Math.abs(dx) && dy < 0) wrongWay.push(id + ' stroke ' + (i + 1) + ' goes up');
      if (Math.abs(dx) > 2 * Math.abs(dy) && dx < 0) wrongWay.push(id + ' stroke ' + (i + 1) + ' goes left');
    });
  });
  ok(!wrongWay.length, 'straight strokes go down, and across from left to right', wrongWay.join('; '));
  const round = ['O', 'C', 'G', 'Q', 'S', 'o', '0'].filter(id => {
    const p = P.G[id].strokes[0].pts; return !(p[6].x < p[0].x);
  });
  ok(!round.length, 'round letters start at the top going anticlockwise', round.join(' '));
  ok(['T'].every(id => P.G.T.src[0].indexOf('M 35 0 L 35 100') === 0), 'T: the stem first, then the bar (every model found)');
  ok(P.G['Ż'].strokes[1].dot && P.G['Ż'].strokes.length === 2, 'Ż is Z plus a dot, never a crossed Z');
  const marksLast = letters.filter(id => P.G[id].mark.length && P.G[id].mark.some(i => i !== P.G[id].strokes.length - 1));
  ok(!marksLast.length, 'accents, dots, ogonki, rings and slashes come last', marksLast.join(' '));
  const all = new Set(ids);
  const missing = [...P.SHAPES, ...P.LETTERS.pl, ...P.LETTERS.nb, ...P.DIGITS].filter(id => !all.has(id));
  ok(!missing.length, 'every curriculum entry is a glyph', missing.join(' '));
  const needMissing = ids.filter(id => P.G[id].needs.some(n => !all.has(n)));
  ok(!needMissing.length, 'every prerequisite exists', needMissing.join(' '));
  ok(!['Q', 'V', 'X'].some(c => P.LETTERS.pl.includes(c)), 'Polish list has no Q, V, X');
  ok(['Æ', 'Ø', 'Å'].every(c => P.LETTERS.nb.includes(c)) && ['Ą', 'Ć', 'Ę', 'Ł', 'Ń', 'Ó', 'Ś', 'Ź', 'Ż'].every(c => P.LETTERS.pl.includes(c)),
     'Norwegian has Æ Ø Å, Polish has all nine diacritic letters');
  // shapes in the order children can copy them: | before -, / before \
  ok(P.SHAPES.indexOf('|') < P.SHAPES.indexOf('-') && P.SHAPES.indexOf('/') < P.SHAPES.indexOf('\\') && P.SHAPES.indexOf('+') < P.SHAPES.indexOf('x'),
     'shape order follows the developmental sequence (| - o + / \\ □ x)');
}

/* ------------------------------------------------------------------ */
section('tracing');
function trace(stroke, pts, opt) {
  const t = new P.Tracer(stroke, opt);
  const why = t.begin(pts[0]);
  for (const p of pts.slice(1)) t.move(p);
  t.end();
  return { t, why };
}
{
  let perfect = 0, total = 0, wob = 0, rev = 0, revTotal = 0, off = 0;
  ids.forEach(id => P.G[id].strokes.forEach((st, i) => {
    total++;
    if (trace(st, st.dot ? [st.pts[0]] : traceAlong(st)).t.done) perfect++;
    if (trace(st, st.dot ? [st.pts[0]] : traceAlong(st, { amp: 8, seed: i + 3 }), { tol: 13 }).t.done) wob++;
    if (!st.dot && st.len > 30 && P.geo.dist(st.pts[0], st.pts[st.pts.length - 1]) > 30 && !P.G[id].mark.includes(i)) {
      revTotal++;
      const r = trace(st, traceAlong(st, { reverse: true }));
      if (!r.t.done && r.why === 'end') rev++;
    }
    if (!st.dot && trace(st, traceAlong(st).map(p => ({ x: p.x + 26, y: p.y }))).t.done) off++;
  }));
  ok(perfect === total, `a stroke traced exactly is done (${perfect}/${total})`);
  ok(wob === total, `wobbling 8 units either side still counts (${wob}/${total})`);
  ok(rev === revTotal, `begun at the far end it never completes, and says why (${rev}/${revTotal})`);
  ok(off === 0, `26 units beside the line never completes (${off} did)`);

  const L = P.G.L.strokes[0], pts = traceAlong(L);
  const t = new P.Tracer(L); t.begin(pts[0]);
  pts.slice(1, 25).forEach(p => t.move(p)); t.end();
  const mid = t.progress();
  t.begin(pts[24]); pts.slice(25).forEach(p => t.move(p)); t.end();
  ok(mid > 0.2 && mid < 0.8 && t.done && t.lifts === 1, 'lifting half way and carrying on finishes the stroke', `mid ${mid.toFixed(2)} lifts ${t.lifts}`);

  /* 7 Oct: lifted half way round her O, told "start from the green dot", she
     went back to it — and it was refused 12 times on one O               */
  {
    const O = P.G.O.strokes[0], op = traceAlong(O);
    const h = Math.round(op.length * 0.45);
    const t2 = new P.Tracer(O, { tol: 13 }); t2.begin(op[0]);
    op.slice(1, h).forEach(p => t2.move(p)); t2.end();
    const at = t2.progress();
    const why = t2.begin(op[0]);
    op.slice(1).forEach(p => t2.move(p)); t2.end();
    ok(at > 0.3 && why === 'ok' && t2.done, `after a lift at ${Math.round(at * 100)}%, a touch back on the start dot carries on`, why);
    ok(t2.off < 1, 'going over the part already drawn, on her way back, is not counted as off the line', t2.off.toFixed(1));
    const t3 = new P.Tracer(O, { tol: 13 }); t3.begin(op[0]); op.slice(1, h).forEach(p => t3.move(p)); t3.end();
    const back = op[Math.round(h * 0.6)];
    ok(t3.begin(back) === 'ok', 'a touch anywhere on the part already drawn carries on too');
    const t4 = new P.Tracer(O, { tol: 13 }); t4.begin(op[0]); op.slice(1, h).forEach(p => t4.move(p)); t4.end();
    const ahead = op[h + Math.round(op.length * 0.2)];          /* a fifth of the way further round */
    ok(t4.begin(ahead) !== 'ok' && t4.begin({ x: 50, y: 50 }) !== 'ok', 'a touch ahead of where she stopped, or off the letter, is still refused');
  }

  const fast = P.geo.bySpacing(P.G.L.strokes[0].pts, 22);
  ok(trace(P.G.L.strokes[0], fast).t.done, 'a fast swipe with events 22 units apart still fills in');

  const O = P.G.O.strokes[0];
  const cw = traceAlong(O, { reverse: true });
  const tc = new P.Tracer(O); tc.begin(cw[0]); let back = false;
  cw.slice(1).forEach(p => { if (tc.move(p).back) back = true; });
  ok(!tc.done && back, 'a circle drawn clockwise never completes, and the tracer can tell she went backwards');

  ok(new P.Tracer(P.G.L.strokes[0]).begin({ x: 60, y: 40 }) === 'off', 'a touch nowhere near the line is "off"');
  ok(new P.Tracer(P.G.L.strokes[0]).begin({ x: 0, y: 60 }) === 'start', 'a touch on the line but not at its start is "start"');
  const dot = new P.Tracer(P.G['Ż'].strokes[1]);
  ok(dot.begin({ x: 35, y: -14 }) === 'ok' && dot.done, 'the dot of Ż is done with one tap near it');

  const kreska = P.G['Ś'].strokes[1];
  const k1 = trace(kreska, traceAlong(kreska, { reverse: true }), { bidir: true });
  const k2 = trace(kreska, traceAlong(kreska), { bidir: true });
  ok(k1.t.done && k2.t.done, 'an accent can be traced from either end (no source says which way)');
}

/* ------------------------------------------------------------------ */
section('judging free writing');
const all = ids;
{
  const cleanBad = [];
  for (const id of ids) for (const s of ['gentle', 'normal', 'strict']) {
    if (!P.judge(childify(P.G[id], { noise: 'clean', seed: 1 }), id, s).ok) cleanBad.push(id + '/' + s);
  }
  ok(!cleanBad.length, 'the template itself passes at every strictness', cleanBad.join(' '));

  const N = 6;
  for (const [noise, floor] of [['moderate', 0.97], ['heavy', 0.9]]) {
    let n = 0, good = 0; const miss = {};
    for (const id of ids) for (let s = 1; s <= N; s++) {
      n++;
      if (P.verify(childify(P.G[id], { noise, seed: s * 7919 + id.charCodeAt(0) * 3 }), id, 'gentle', all).ok) good++;
      else miss[id] = (miss[id] || 0) + 1;
    }
    ok(good / n >= floor, `a child's ${noise} attempt is accepted ${pct(good / n)} (floor ${pct(floor)})`, JSON.stringify(miss));
  }

  let wrong = 0, m = 0; const leaks = [];
  const r = rng(99);
  for (const drawn of ids) for (let k = 0; k < 12; k++) {
    const asked = ids[Math.floor(r() * ids.length)];
    if (asked === drawn || (P.SAME || []).some(g => g.includes(asked) && g.includes(drawn))) continue;
    m++;
    if (P.verify(childify(P.G[drawn], { noise: 'moderate', seed: k + 11 }), asked, 'gentle', all).ok) { wrong++; leaks.push(drawn + '>' + asked); }
  }
  ok(wrong / m <= 0.03, `another letter is accepted ${pct(wrong / m)} of the time (ceiling 3%)`, leaks.join(' '));

  let sc = 0;
  for (let s = 1; s <= 150; s++) if (P.verify(scribble(s * 5 + 2, 1 + s % 3), ids[s % ids.length], 'gentle', all).ok) sc++;
  ok(sc / 150 <= 0.08, `scribbles accepted ${pct(sc / 150)} (ceiling 8%)`);

  // marks
  const marked = letters.filter(id => P.G[id].mark.length);
  let markHit = 0, markN = 0; const markMiss = [];
  for (const id of marked) for (let s = 1; s <= 4; s++) {
    markN++;
    const r2 = P.judge(childify(P.G[id], { noise: 'moderate', seed: s * 13, drop: P.G[id].mark }), id, 'gentle');
    if (!r2.ok && r2.errors.includes('mark')) markHit++; else markMiss.push(id + (r2.ok ? ' passed' : ' ' + r2.errors));
  }
  ok(markHit / markN >= 0.9, `a forgotten accent/dot/ogonek/ring/slash is caught and named ${pct(markHit / markN)}`, markMiss.join('; '));
  const zz = P.verify(childify(P.G.Z, { noise: 'moderate', seed: 3 }), 'Ż', 'gentle', all);
  const zk = P.verify(childify(P.G['Ź'], { noise: 'moderate', seed: 3 }), 'Ż', 'gentle', all);
  ok(!zz.ok && !zk.ok, 'asked for Ż: a plain Z is not it, and neither is Ź', `${zz.ok} ${zk.ok}`);

  // mirror
  const asym = ['B', 'C', 'D', 'E', 'F', 'G', 'J', 'K', 'L', 'N', 'P', 'R', 'S', 'Z', '2', '3', '4', '5', '6', '7', '9'];
  let mir = 0, mirN = 0; const mirMiss = [];
  for (const id of asym) for (let s = 1; s <= 3; s++) {
    mirN++;
    const r3 = P.judge(childify(P.G[id], { noise: 'moderate', seed: s * 17, mirror: true }), id, 'gentle');
    if (!r3.ok && r3.errors.includes('mirror')) mir++; else mirMiss.push(id + (r3.ok ? ' passed' : ' ' + r3.errors));
  }
  ok(mir / mirN >= 0.75, `a mirrored letter is recognised as mirrored ${pct(mir / mirN)}`, mirMiss.join('; '));

  // direction and order: the shape still counts, the habit is logged
  let dirOk = 0, dirN = 0; const dirMiss = [];
  for (const id of ['L', 'T', 'H', 'E', 'F', 'V', 'Z', 'O', 'C', 'S', 'U', 'M', 'N']) for (let s = 1; s <= 3; s++) {
    dirN++;
    const r4 = P.judge(childify(P.G[id], { noise: 'moderate', seed: s * 19, reverse: [0] }), id, 'gentle');
    if (r4.ok && (r4.errors.includes('dir') || r4.errors.includes('start'))) dirOk++; else dirMiss.push(id + ' ' + r4.ok + ' ' + r4.errors);
  }
  ok(dirOk / dirN >= 0.9, `a stroke drawn backwards still counts as the letter, but is flagged ${pct(dirOk / dirN)}`, dirMiss.join('; '));
  const eo = P.judge(childify(P.G.E, { noise: 'moderate', seed: 5, order: [3, 2, 1, 0] }), 'E', 'gentle');
  ok(eo.ok && eo.errors.includes('order'), 'E with its strokes in reverse order passes and is flagged for order', eo.errors.join(','));
  ok(P.judge([], 'L').errors.includes('empty'), 'no ink is "empty", not a crash');
  ok(!P.judge([[{ x: 5, y: 5 }]], 'L').ok, 'a single tap is not an L');

  // time per verdict
  const t0 = Date.now(); let k = 0;
  for (const id of ['A', 'E', 'S', 'Ż', 'W', 'Æ']) for (let s = 1; s <= 4; s++) { P.verify(childify(P.G[id], { noise: 'moderate', seed: s }), id, 'gentle', all); k++; }
  const each = (Date.now() - t0) / k;
  ok(each < 150, `a full verdict against all ${all.length} rivals takes ${each.toFixed(0)} ms in node (ceiling 150)`);
}

/* ------------------------------------------------------------------ */
section('stored drawings');
{
  const s = childify(P.G.S, { noise: 'moderate', seed: 4 });
  const packed = P.pack(s), back = P.unpack(packed);
  const bytes = JSON.stringify(packed).length;
  ok(back.length === s.length && bytes < 900, `a drawing packs to ${bytes} bytes and unpacks to the same strokes`);
  ok(P.judge(back, 'S', 'gentle').ok, 'an unpacked drawing is still judged the same');
}

/* ------------------------------------------------------------------ */
section('unfinished letters (11 Oct: a V passed as a Y)');
{
  const line = (a, b, n = 30) => Array.from({ length: n + 1 }, (_, i) => ({ x: a.x + (b.x - a.x) * i / n, y: a.y + (b.y - a.y) * i / n }));
  const all = P.allFor('pl', false);
  const both = [...new Set([...P.allFor('pl', true), ...P.allFor('nb', true)])];
  /* a V the way she drew it for a Y on 11 Oct (straight lines through her
     line ends): the stem never drawn                                     */
  const V = [line({ x: -2, y: -12 }, { x: 36, y: 56 }), line({ x: 81, y: 0 }, { x: 32, y: 56 })];
  const r = P.verify(V, 'Y', 'gentle', all);
  ok(!r.ok && r.errors.includes('unfinished') && (r.gap || []).some(k => Math.abs(k.x - 36) < 2 && Math.abs(k.y - 50) < 2),
     'a Y without its stem (a V) is unfinished, and what is missing is the middle', JSON.stringify([r.errors, r.gap]));
  const Y = V.concat([line({ x: 34, y: 56 }, { x: 34, y: 112 })]);
  ok(P.verify(Y, 'Y', 'gentle', all).ok, 'the same V with the stem drawn is a Y');
  /* her second V, stretched further by the fit: its point fell 29 from the
     Y's middle — inside the reach, but it is already the stem's foot      */
  const V2 = [[{ x: 79, y: -2 }], line({ x: 76, y: -5 }, { x: 38, y: 51 }), line({ x: 1, y: -1 }, { x: 37, y: 47 })];
  const r2 = P.verify(V2, 'Y', 'gentle', all);
  ok(!r2.ok && r2.errors.includes('unfinished'), 'a V with a speck is unfinished too: its one point cannot be both the middle and the foot', JSON.stringify(r2.errors));
  /* 12 Oct: a small V, two specks first; stretched to the model's height
     its two bottom ends come out about 13 apart — still one point         */
  const V3 = [[{ x: -6, y: 0 }], line({ x: -3, y: 0 }, { x: 1, y: 0 }, 4), line({ x: 3, y: 0 }, { x: 37, y: 55 }), line({ x: 72, y: -1 }, { x: 41, y: 48 })];
  const r3 = P.verify(V3, 'Y', 'gentle', all);
  ok(!r3.ok && r3.errors.includes('unfinished'), 'a small V whose legs end a little apart is unfinished too', JSON.stringify(r3.errors));
  const Z = [line({ x: 0, y: 0 }, { x: 80, y: 0 }).concat(line({ x: 80, y: 0 }, { x: 0, y: 100 }).slice(1))];
  const rz = P.verify(Z, 'Z', 'gentle', all);
  ok(!rz.ok && rz.errors.includes('unfinished'), 'a Z without its bottom bar is unfinished', JSON.stringify(rz.errors));
  /* a P for an R: she is asked to finish, and the parent still learns it was a P */
  const g = P.G.P, rp = P.verify(childify(g, { noise: 'moderate', seed: 5 }), 'R', 'gentle', all.filter(x => x !== 'R'));
  ok(!rp.ok && rp.errors.includes('unfinished') && rp.other === 'P', 'a P asked for R: unfinished, and recorded as a P', JSON.stringify([rp.errors, rp.other]));

  /* whole letters are never unfinished */
  const box = s => { const p = s.flatMap(t => t.pts), xs = p.map(q => q.x), ys = p.map(q => q.y);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    return { x0, x1, y0, y1, w: x1 - x0, h: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 }; };
  const glyph = strokes => ({ strokes, box: box(strokes), mark: [] });
  /* a 4 with its stem from the top, beside the slant — a usual way to write it */
  const g4 = P.G['4'], top4 = glyph([g4.strokes[0], { ...g4.strokes[1], pts: line({ x: 50, y: 0 }, { x: 50, y: 100 }, 100) }]);
  let four = 0;
  for (let s = 1; s <= 8; s++) if (P.verify(childify(top4, { noise: 'moderate', seed: s * 131 }), '4', 'gentle', both.filter(x => x !== '4')).ok) four++;
  ok(four >= 7, `a 4 with its stem from the top is finished (${four}/8)`);
  /* an F's top bar and stem in one go, the corner drawn round: her corner
     stands for the line ends that meet there (unfinished with a corner
     window of 8 units or less)                                          */
  const gamma = [{ x: 56, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 100 }].reduce((acc, q, i, arr) => i ? acc.concat(line(arr[i - 1], q, 100).slice(1)) : [q], []);
  const round = gamma.map((q, i) => { let x = 0, y = 0, n = 0; for (let j = Math.max(0, i - 20); j <= Math.min(gamma.length - 1, i + 20); j++) { x += gamma[j].x; y += gamma[j].y; n++; } return { x: x / n, y: y / n }; });
  const rf = P.verify([round, line({ x: 0, y: 50 }, { x: 48, y: 50 })], 'F', 'gentle', all.filter(x => x !== 'F'));
  ok(!(rf.errors || []).includes('unfinished'), 'an F with its top corner drawn round in one go is finished', JSON.stringify(rf.errors));
  const bad = [];
  for (const w of [0.7, 1.3, 1.6]) for (const id of both) {
    const g = P.G[id]; if (!g || g.kind === 'shape') continue;
    const strokes = g.strokes.map(s => ({ ...s, pts: s.pts.map(p => ({ x: g.box.cx + (p.x - g.box.cx) * w, y: p.y })) }));
    for (let s = 1; s <= 2; s++) {
      const e = P.verify(childify({ strokes, box: box(strokes), mark: g.mark }, { noise: 'moderate', seed: s * 31 + id.charCodeAt(0) }), id, 'gentle', both.filter(x => x !== id)).errors || [];
      if (e.includes('unfinished')) bad.push(id + '×' + w);
    }
  }
  ok(!bad.length, 'whole letters drawn narrow (×0.7) or wide (×1.3, ×1.6) are never taken for unfinished', bad.join(' '));
  /* at every level, wobbly whole letters: rarely; shapes: never asked */
  for (const lvl of ['gentle', 'normal', 'strict']) {
    let n = 0, unf = 0, shapeUnf = 0;
    for (const id of both) {
      const g = P.G[id]; if (!g) continue;
      for (let s = 1; s <= 3; s++) {
        const e = P.judge(childify(g, { noise: 'heavy', seed: s * 7919 + id.charCodeAt(0) * 3 }), id, lvl).errors || [];
        if (g.kind === 'shape') { if (e.includes('unfinished')) shapeUnf++; continue; }
        n++; if (e.includes('unfinished')) unf++;
      }
    }
    ok(unf / n <= 0.06 && !shapeUnf, `${lvl}: wobbly whole letters taken for unfinished ${pct(unf / n)} (ceiling 6%), shapes ${shapeUnf}`);
  }
}

section('rivals: what she might have written instead');
{
  /* one list for the app and tools/rejudge.cjs (b10, moved out of app.js) */
  const M = P.rebuild([{ t: 1, g: 'L', st: 'C', ok: 1 }, { t: 2, g: 'T', st: 'C', ok: 0 }, { t: 3, g: 'o', st: 'R', ok: 1 }]);
  const r = typeof P.rivals === 'function' ? P.rivals(M, 'T') : [];
  ok(P.SHAPES.every(x => r.includes(x)) && r.includes('L') && !r.includes('T') && !r.includes('E') && new Set(r).size === r.length,
     'the shapes and every glyph she has met, never the one asked, nothing twice', JSON.stringify(r));
}

section('what she knows, rebuilt from the log');
const DAY = 86400000, T0 = Date.UTC(2026, 9, 1, 9);
{
  /* his 🐞 marks sit in her log (12 Oct): never a level, never a day she played */
  const base = [{ t: T0, g: 'L', st: 'R', ok: 1 }, { t: T0 + 1, g: 'L', st: 'T', ok: 1 }, { t: T0 + 2, g: 'L', st: 'C', ok: 1 }];
  const marked = base.concat([{ t: T0 + 3 * DAY, k: 'B', l: 'pl', p: 1, x: JSON.stringify({ scr: 'write', st: 'C', g: 'L', ink: [] }) }]);
  const days = l => Object.keys(P.summary(l, T0 + 4 * DAY).days);
  ok(JSON.stringify(P.rebuild(marked)) === JSON.stringify(P.rebuild(base)) && days(marked).length === days(base).length,
     'a 🐞 mark in her log changes no level and adds no day she played', JSON.stringify([days(base), days(marked)]));
  /* 13 Oct: the judge's size, on the ink it looks at, against the letter's body */
  const scale = (g, k, at = { x: 40, y: 40 }) => g.strokes.map(s => s.pts.map(p => ({ x: at.x + (p.x - g.box.cx) * k, y: at.y + (p.y - g.box.cy) * k })));
  const all = P.allFor('pl', false);
  const tiny = P.verify(scale(P.G.S, 0.14), 'S', 'gentle', all), whole = P.verify(scale(P.G.S, 1), 'S', 'gentle', all);
  const stippled = [].concat(...P.G.S.strokes.map(s => P.geo.bySpacing(s.pts, 6).map(p => [p, { x: p.x + 1, y: p.y + 1 }])));
  const st = P.verify(stippled, 'S', 'gentle', all);
  const stray = P.verify(scale(P.G.S, 0.12).concat([[{ x: 95, y: 95 }, { x: 96, y: 96 }]]), 'S', 'gentle', all);
  const oBody = P.verify(scale(P.G.O, 0.3), 'Ó', 'gentle', all);
  ok(tiny.small && !whole.small && !st.small && stray.small && !oBody.small,
     'size: a tiny S is small, a whole one is not, a big dotted S is not, a tiny S with a stray dab still is, an O body at 30% for Ó is not',
     JSON.stringify([tiny.size, whole.size, st.size, stray.size, oBody.size]));
  /* 13 Oct: "draw it bigger" rows (k:'Z') are not attempts either */
  const small = base.concat([{ t: T0 + 2 * DAY, k: 'Z', l: 'pl', x: 'L', q: 'C', n: 6 }, { t: T0 + 4 * DAY, k: 'Q', l: 'pl', x: 'cut | w dół' }]);
  ok(JSON.stringify(P.rebuild(small)) === JSON.stringify(P.rebuild(base)) && days(small).length === days(base).length,
     'a "narysuj większą" (or a sentence cut short) in her log is not a miss and not a day she played', JSON.stringify(days(small)));
}
{
  const log = [
    { t: T0, g: 'L', st: 'R', ok: 1 }, { t: T0 + 1, g: 'L', st: 'T', ok: 1 }, { t: T0 + 2, g: 'L', st: 'C', ok: 1 },
  ];
  let M = P.rebuild(log);
  ok(M.L.lv === 3, 'road, dots, copy in one item: level 3 (copied)');
  log.push({ t: T0 + DAY, g: 'L', st: 'M', ok: 1 });
  M = P.rebuild(log); ok(M.L.lv === 4, 'from memory the next day: level 4');
  log.push({ t: T0 + DAY + 5, g: 'L', st: 'M', ok: 1 });
  M = P.rebuild(log); ok(M.L.lv === 4, 'a second success the SAME day does not make it owned');
  log.push({ t: T0 + 2 * DAY, g: 'L', st: 'M', ok: 1 });
  M = P.rebuild(log); ok(M.L.lv === 5, 'from memory on a second day: owned (level 5)');
  log.push({ t: T0 + 3 * DAY, g: 'L', st: 'M', ok: 0, e: 'shape' }, { t: T0 + 3 * DAY + 1, g: 'L', st: 'M', ok: 0, e: 'shape' });
  M = P.rebuild(log); ok(M.L.lv === 3, 'two misses in a row from memory: back to copying');
  const mlog = [{ t: T0, g: 'S', st: 'C', ok: 1 }, { t: T0 + DAY, g: 'S', st: 'M', ok: 0, e: 'mirror' }, { t: T0 + DAY + 1, g: 'S', st: 'M', ok: 0, e: 'mirror' }];
  ok(P.rebuild(mlog).S.lv === 3, 'mirrored attempts are never counted against her');
  /* 10 Oct: writing a finished letter once more, for a prettier one */
  const alog = [{ t: T0, g: 'O', st: 'C', ok: 1 }, { t: T0 + 1, g: 'O', st: 'C', ok: 0, e: 'shape', ag: 1 }, { t: T0 + 2, g: 'O', st: 'C', ok: 0, e: 'shape', ag: 1 }];
  ok(P.rebuild(alog).O.lv === 3 && P.rebuild(alog).O.n === 1, 'misses while writing it once more never count against her');
  alog.push({ t: T0 + DAY, g: 'O', st: 'M', ok: 1, ag: 1 });
  ok(P.rebuild(alog).O.lv === 4, 'a good once-more counts like any letter');
  const sm = P.summary(alog), day0 = sm.days[P.dayKey(T0)];
  ok(day0.steps === 1 && day0.ok === 1 && sm.samples.O === undefined, 'nor in the parent report: not in steps or % right, no red sample', JSON.stringify(day0));
  const shuffled = log.slice().sort(() => Math.random() - 0.5);
  ok(JSON.stringify(P.rebuild(shuffled)) === JSON.stringify(P.rebuild(log)), 'the order rows arrive in does not matter (two devices merge)');
}

section('what an item asks for');
{
  /* 10 Oct: from memory only on another day than she last got it right */
  const today = Date.UTC(2026, 9, 10, 9), m = (lastOk) => ({ lv: 3, recent: [], lastOk });
  ok(P.plan(m(today - 60000), { now: today }).join('') === 'C', 'copied right two minutes ago: copy again, not memory');
  ok(P.plan(m(today - DAY), { now: today }).join('') === 'M', 'copied right yesterday: from memory');
  ok(P.plan({ lv: 5, recent: [], lastOk: today - 1000 }, { now: today }).join('') === 'C', 'even an owned letter already written today is copied the second time');
  const midnight = Date.UTC(2026, 9, 11, 0, 3);
  ok(P.plan(m(midnight - 10 * 60000), { now: midnight }).join('') === 'C', 'across midnight it still waits some hours, not five minutes');
  const hl = [{ t: T0, g: 'K', st: 'R', ok: 1 }, { t: T0 + 1, g: 'K', st: 'T', ok: 1 }, { t: T0 + 2, g: 'K', st: 'C', ok: 1, h: 1 }];
  ok(P.rebuild(hl).K.lv === 2, 'a helped copy counts as the dots, not as copying it alone');
}
{
  const plan = lv => P.plan(lv === null ? null : { lv, recent: [] });
  ok(plan(null).join() === 'R,T,C', 'something new: road, dots, then copy');
  ok(plan(1).join() === 'T,C' && plan(2).join() === 'C', 'then dots and copy, then copy');
  ok(plan(3).join() === 'M' && plan(5).join() === 'M', 'once copied: from memory only');
  ok(P.plan(null, { shape: true }).join() === 'R,T' && P.plan({ lv: 2, recent: [] }, { shape: true }).join() === 'C', 'shapes: road and dots, then copy; never memory');
  const formErr = { lv: 4, recent: [{ st: 'M', ok: 1, e: 'start' }, { st: 'M', ok: 1, e: 'dir' }] };
  ok(P.plan(formErr).join() === 'M', 'starting points keep going wrong: no trace is added (b15: the copy model shows the starts)', P.plan(formErr).join());
}

section('b15: from memory straight after seeing it is a copy');
{
  const min = 60000;
  const seen = [{ t: T0, g: 'L', st: 'R', ok: 1 }, { t: T0 + 1, g: 'L', st: 'T', ok: 1 }, { t: T0 + 2, g: 'L', st: 'C', ok: 1 }];
  const at = (dt, st = 'M', extra = {}) => ({ t: T0 + dt, g: 'L', st, ok: 1, ...extra });
  let M = P.rebuild(seen.concat([at(DAY), at(2 * DAY, 'T'), at(2 * DAY + 5 * min)]));
  ok(M.L.lv === 4 && Object.keys(M.L.memDays).length === 1, 'an M five minutes after a trace is not a second memory day', JSON.stringify(M.L.memDays));
  M = P.rebuild(seen.concat([at(DAY), at(2 * DAY - 9 * min, 'C'), at(2 * DAY)]));
  ok(M.L.lv === 4, 'an M nine minutes after a copy on another day: still not owned', M.L.lv);
  M = P.rebuild(seen.concat([at(DAY), at(2 * DAY - 11 * min, 'C'), at(2 * DAY)]));
  ok(M.L.lv === 5, 'eleven minutes after the copy it counts: owned', M.L.lv);
  M = P.rebuild([{ t: T0, g: 'K', st: 'C', ok: 1 }, { t: T0 + 4 * min, g: 'K', st: 'M', ok: 1 }]);
  ok(M.K.lv === 3 && !Object.keys(M.K.memDays).length, 'primed: counts as a copy (level 3 at most)', JSON.stringify([M.K.lv, M.K.memDays]));
  /* review: two misses from memory just after a copy step back one level, not two */
  const four = seen.concat([at(DAY), at(3 * DAY, 'C'), { t: T0 + 3 * DAY + 2 * min, g: 'L', st: 'M', ok: 0, e: 'shape' }, { t: T0 + 3 * DAY + 3 * min, g: 'L', st: 'M', ok: 0, e: 'shape' }]);
  ok(P.rebuild(four).L.lv === 3, 'two primed misses from memory: back to copying (3), not to the dots', P.rebuild(four).L.lv);
}

section('b16: a second look before a miss');
{
  const line = (...p) => { const o = []; for (let i = 0; i + 3 < p.length; i += 2) for (let k = 0; k < 20; k++) o.push({ x: p[i] + (p[i + 2] - p[i]) * k / 20, y: p[i + 1] + (p[i + 3] - p[i + 1]) * k / 20 }); o.push({ x: p[p.length - 2], y: p[p.length - 1] }); return o; };
  const rivals = P.SHAPES.concat(P.LETTERS.pl);
  const wideT = [line(0, 0, 160, 3), line(64, 0, 64, 60)];
  let r = P.verify(wideT, 'T', 'gentle', rivals); ok(r.ok, 'a T with a very long bar is a T', r.errors.join());
  const wideX = [line(0, 0, 160, 60), line(160, 0, 0, 60)];
  r = P.verify(wideX, 'x', 'gentle', rivals); ok(r.ok, 'a very wide X is an X', r.errors.join());
  const wideOf = (id, k) => P.G[id].strokes.map(s => s.pts.map(p => ({ x: p.x * k, y: p.y })));
  for (const [drawn, asked, k] of [['H', 'A', 1.7], ['H', 'R', 1.7], ['K', 'Y', 1.9], ['Ł', 'L', 1.9]]) {
    r = P.verify(wideOf(drawn, k), asked, 'gentle', rivals); ok(!r.ok, `a wide ${drawn} is no ${asked}`, r.score + ' ' + r.errors.join());
  }
  { const R0 = wideOf('R', 1.85), leg = R0[R0.length - 1]; R0[R0.length - 1] = leg.slice(0, Math.ceil(leg.length * 0.8));
    r = P.verify(R0, 'R', 'gentle', rivals); ok(r.ok || r.errors.includes('unfinished'), 'a wide R with a short leg: asked for the rest, not only called a P', r.errors.join()); }
  const V = [line(0, 0, 38, 100), line(76, 0, 38, 100)];
  r = P.verify(V, 'Y', 'gentle', rivals); ok(!r.ok, 'a V for a Y is still not finished', r.errors.join());
  r = P.verify([line(0, 0, 0, 100)], 'L', 'gentle', rivals); ok(!r.ok, 'one line is still no L', r.errors.join());
}

section('b15: a letter rests after three misses alone');
{
  const miss = (g, dt, st = 'M', extra = {}) => ({ t: T0 + dt, g, st, ok: 0, e: 'shape', ...extra });
  const base = [...['|', '-', '/', '\\'].map((g, i) => ({ t: T0 - DAY + i, g, st: 'C', ok: 1 })),
                { t: T0, g: 'Z', st: 'R', ok: 1 }, { t: T0 + 1, g: 'Z', st: 'T', ok: 1 }, { t: T0 + 2, g: 'Z', st: 'C', ok: 1 }];
  const three = base.concat([miss('Z', DAY), miss('Z', 2 * DAY, 'C'), miss('Z', 3 * DAY)]);
  let M = P.rebuild(three);
  const until = P.resting(M, 'Z', T0 + 4 * DAY);
  ok(until === T0 + 3 * DAY + 14 * DAY, 'three misses alone: rests two weeks from the latest', until);
  ok(!P.session(M, { lang: 'pl', now: T0 + 4 * DAY }).some(i => i.g === 'Z'), 'a resting letter is not put into a sitting');
  ok(!P.resting(M, 'Z', T0 + 17 * DAY + 1) && P.session(M, { lang: 'pl', now: T0 + 18 * DAY }).some(i => i.g === 'Z'), 'after two weeks it comes back');
  const helped = base.concat([miss('Z', DAY), { t: T0 + DAY + 1, g: 'Z', st: 'C', ok: 0, h: 1 }, miss('Z', 2 * DAY, 'C', { ag: 1 }), miss('Z', 3 * DAY)]);
  ok(!P.resting(P.rebuild(helped), 'Z', T0 + 4 * DAY), 'a helped try or a once-more does not count toward it');
  const good = base.concat([miss('Z', DAY), { t: T0 + 2 * DAY, g: 'Z', st: 'M', ok: 1 }, miss('Z', 3 * DAY), miss('Z', 4 * DAY)]);
  ok(!P.resting(P.rebuild(good), 'Z', T0 + 5 * DAY), 'one success among the last three: no rest');
  const mir = base.concat([miss('Z', DAY), miss('Z', 2 * DAY, 'M', { e: 'mirror' }), miss('Z', 3 * DAY)]);
  ok(!P.resting(P.rebuild(mir), 'Z', T0 + 4 * DAY), 'a mirrored try is not a miss here either');
  const shp = [miss('o', 0, 'C'), miss('o', DAY, 'C'), miss('o', 2 * DAY, 'C')];
  ok(!P.resting(P.rebuild(shp), 'o', T0 + 3 * DAY), 'shapes never rest');
}

section('b15: what a sitting is built from');
/* a stretch item: a letter she is still learning (level 0-3), not her name */
const isStretch = (M, i) => !i.name && P.G[i.g] && P.G[i.g].kind !== 'shape' && (!M[i.g] || M[i.g].lv <= 3);
{
  const now = T0 + 30 * DAY;
  const rows = (g, lv, t) => {
    const out = [];
    if (lv >= 1) out.push({ t: t, g, st: 'R', ok: 1 });
    if (lv >= 2) out.push({ t: t + 1, g, st: 'T', ok: 1 });
    if (lv >= 3) out.push({ t: t + 2, g, st: 'C', ok: 1 });
    if (lv >= 4) out.push({ t: t + DAY, g, st: 'M', ok: 1 });
    if (lv >= 5) out.push({ t: t + 2 * DAY, g, st: 'M', ok: 1 });
    return out;
  };
  const shapes = P.SHAPES.flatMap((g, i) => rows(g, 2, T0 + i * 10));
  const build = spec => P.rebuild(shapes.concat(...spec.map(([g, lv], i) => rows(g, lv, T0 + DAY + i * 100))));
  /* accents wait for their base at level 4 */
  let M = build([['Z', 3], ['Ż', 2], ['C', 3], ['A', 4], ['E', 3]]);
  let gs = P.session(M, { lang: 'pl', now, size: 6 }).map(i => i.g);
  ok(!gs.includes('Ż'), 'Ż waits while Z is not yet from memory', gs.join(' '));
  M = build([['Z', 4], ['Ż', 2]]);
  gs = P.session(M, { lang: 'pl', now, size: 6 }).map(i => i.g);
  ok(gs.includes('Ż'), 'Ż comes once Z is at level 4', gs.join(' '));
  M = build([['C', 3]]);
  ok(P.waits(M, 'Ć') && !P.waits(build([['C', 4]]), 'Ć'), 'a new Ć is not offered while C is at level 3');
  ok(P.waits(build([['A', 4], ['E', 3]]), 'Æ') && !P.waits(build([['A', 4], ['E', 4]]), 'Æ'), 'Æ: both A and E at level 4');
  /* three in progress, her name's letters first */
  M = build([['L', 2], ['T', 3], ['H', 1], ['O', 3], ['D', 2], ['N', 2]]);
  const ses = P.session(M, { lang: 'pl', name: 'NADIA', now, size: 6 });
  const st = ses.filter(i => isStretch(M, i)).map(i => i.g);
  ok(st.length <= 2 && st.every(g => ['N', 'D', 'L'].includes(g)), 'of six in progress, only her name\'s (N, D) then L are scheduled', ses.map(i => i.g + (i.stretch ? '*' : '')).join(' '));
  ok(!ses.some(i => !M[i.g] && P.G[i.g].kind === 'letter'), 'no new letter while three are in progress');
  M = build([['L', 3], ['T', 3], ['H', 3], ['O', 3], ['D', 3]].concat([['I', 4], ['F', 4], ['E', 4]]));
  const s2 = P.session(M, { lang: 'pl', now, size: 6 });
  ok(s2.filter(i => isStretch(M, i)).length === 2 && !isStretch(M, s2[s2.length - 1]) && s2.every(i => !!i.stretch === isStretch(M, i)), 'at most two stretch items, and never last', s2.map(i => i.g + (i.stretch ? '*' : '')).join(' '));
  const sch = new Set(), played = [];
  for (let d = 0; d < 6; d++) {
    const Md = P.rebuild(shapes.concat(...[['L', 3], ['T', 3], ['H', 3], ['O', 3], ['D', 3], ['I', 4], ['F', 4], ['E', 4]].map(([g, lv], i) => rows(g, lv, T0 + DAY + i * 100)), played));
    /* she writes what she is given: a copy that misses, so nothing moves on */
    P.session(Md, { lang: 'pl', now: now + d * DAY, size: 6 }).filter(i => isStretch(Md, i))
      .forEach(i => { sch.add(i.g); played.push({ t: now + d * DAY, g: i.g, st: 'T', ok: 1 }); });
  }
  ok([...sch].sort().join('') === 'HLT', 'the three scheduled take turns; the "tried" ones wait', [...sch].join(''));
  /* resting and waiting letters do not count toward the three: a new one comes */
  M = build([['L', 3], ['Ż', 2], ['Z', 3]]);
  const s3 = P.session(M, { lang: 'pl', now, size: 6 });
  ok(s3.some(i => i.why === 'new' || i.why === 'name'), 'with one scheduled (Ż waits), a new letter is offered', s3.map(i => i.g + ':' + i.why).join(' '));
  ok(s3.filter(i => isStretch(M, i)).length <= 2, 'still at most two stretch items with the new one');
  /* review: the warm-up stays first when her name follows anyway */
  M = build([['N', 3], ['A', 3], ['D', 3], ['I', 3]]);
  const s5 = P.session(M, { lang: 'pl', name: 'NADIA', now, size: 3 });
  ok(P.G[s5[0].g].kind === 'shape' && s5[s5.length - 1].name, 'a small sitting with her name: warm-up first, name last', s5.map(i => i.g).join(' '));
  /* review: a small sitting keeps the place for the new letter */
  M = build([['L', 3]]);
  const s6 = P.session(M, { lang: 'pl', now, size: 2 });
  ok(s6.some(i => i.why === 'new'), 'size 2, one in progress: the new letter still comes', s6.map(i => i.g + ':' + i.why).join(' '));
  /* her name stays last */
  M = build([['N', 3], ['A', 3], ['D', 3], ['I', 3], ['L', 4]]);
  const s4 = P.session(M, { lang: 'pl', name: 'NADIA', now, size: 5 });
  ok(s4[s4.length - 1].name && !isStretch(M, s4[s4.length - 2]), 'her name last, and no stretch just before it', s4.map(i => i.g + (i.stretch ? '*' : '')).join(' '));
}

section('b15: her name without the model');
{
  const n = (g, dt, extra = {}) => ({ t: T0 + dt, g, st: 'N', ok: 1, ...extra });
  const day1 = ['A', 'D', 'A'].map((g, i) => n(g, i));
  ok(!P.nameAlone(day1, 'ADA'), 'one day of her name: still with the model');
  const day2 = day1.concat(['A', 'D', 'A'].map((g, i) => n(g, DAY + i)));
  ok(P.nameAlone(day2, 'ADA'), 'every letter right on two days: without the model');
  const helped = day1.concat([n('A', DAY), n('D', DAY + 1, { h: 1 })]);
  ok(!P.nameAlone(helped, 'ADA'), 'a letter written with help does not count');
  const nm = day2.concat([{ t: T0 + 2 * DAY, g: 'D', st: 'N', ok: 1, nm: 1 }]);
  ok(P.rebuild(nm).D.lv === P.rebuild(day2).D.lv && P.rebuild(nm).D.n === 3, 'a row written without the model is an N row like any other');
}

/* ------------------------------------------------------------------ */
section('forty days of a simulated child');
for (const lang of ['pl', 'nb']) {
  const r = rng(lang === 'pl' ? 7 : 8);
  const log = []; let t = T0;
  const seen = {}; let violations = [];
  let newPerSitting = [], maxLearning = 0, nameAt = null, firstLetterDay = null;
  const name = lang === 'pl' ? 'NADIA' : 'ADA';
  for (let day = 0; day < 40; day++) {
    for (let sitting = 0; sitting < 2; sitting++) {
      t = T0 + day * DAY + sitting * 3 * 3600000;
      const M = P.rebuild(log);
      const items = P.session(M, { lang, name, size: 5, now: t });
      const gs = items.map(i => i.g);
      if (new Set(gs).size !== gs.length) violations.push('duplicate item ' + gs);
      if (P.SAME.some(g => g.filter(x => gs.includes(x)).length > 1)) violations.push('look-alikes together ' + gs);
      if (items.length > 6) violations.push('too many items ' + items.length);
      const fresh = items.filter(i => !M[i.g] && P.G[i.g] && P.G[i.g].kind !== 'shape');
      newPerSitting.push(fresh.length);
      fresh.forEach(i => {
        if (P.G[i.g].needs.some(n => !M[n] || M[n].lv < 2)) violations.push(i.g + ' before its strokes');
        if (firstLetterDay === null) firstLetterDay = day;
      });
      const learning = Object.keys(M).filter(k => P.G[k] && P.G[k].kind !== 'shape' && M[k].lv >= 1 && M[k].lv <= 3 &&
                                                  !P.resting(M, k, t) && !P.waits(M, k)).length;
      maxLearning = Math.max(maxLearning, learning);
      /* the spec's measure: a new letter only while fewer than three are in progress */
      if (items.some(i => P.G[i.g] && P.G[i.g].kind !== 'shape' && !M[i.g]) && learning >= 3) violations.push('new letter with ' + learning + ' in progress ' + gs);
      const last = items.filter(i => !i.name).pop();
      if (last && isStretch(M, last) && items.length > 1) violations.push('ends on a stretch ' + gs);
      if (items.filter(i => isStretch(M, i)).length > 2) violations.push('three stretch items ' + gs);
      items.forEach(i => {
        if (!P.G[i.g]) return;
        if (P.resting(M, i.g, t)) violations.push(i.g + ' while resting');
        if (P.G[i.g].base && !(M[P.G[i.g].base] && M[P.G[i.g].base].lv >= 4)) violations.push(i.g + ' before ' + P.G[i.g].base + ' is level 4');
        const notLetter = ['Æ'].includes(i.g) && P.G[i.g].needs.some(n => !(M[n] && M[n].lv >= 4));
        if (notLetter) violations.push(i.g + ' before its letters are level 4');
      });
      if (items.some(i => i.name) && nameAt === null) nameAt = day;
      // play: tracing always gets done; copying and memory succeed more with practice
      items.forEach(it => {
        const letters = it.name ? it.g.split('') : [it.g];
        letters.forEach(g => it.steps.forEach(st => {
          t += 20000;
          const tries = (seen[g + st] = (seen[g + st] || 0) + 1);
          const p = st === 'R' || st === 'T' ? 1 : Math.min(0.95, 0.55 + 0.12 * tries);
          log.push({ t, g, st, ok: r() < p ? 1 : 0 });
        }));
      });
    }
  }
  const M = P.rebuild(log);
  const owned = Object.keys(M).filter(k => P.G[k].kind === 'letter' && M[k].lv >= 4).length;
  ok(!violations.length, `${lang}: no duplicates, no oversized sitting, nothing before its strokes; never ends on a stretch, never more than two, nothing resting, no accent before its base is level 4, no new letter while three are in progress`, violations.slice(0, 5).join('; '));
  ok(Math.max(...newPerSitting) <= 1, `${lang}: at most one new letter per sitting`);
  /* b15: more than three can be at level 1-3 (one back from a rest, one
     stepped back from memory) — the others are "tried", not scheduled; what
     holds is that no new letter comes while three are in progress (checked
     with the violations above)                                           */
  ok(maxLearning <= 5, `${lang}: letters at level 1-3 that neither rest nor wait stay few (max ${maxLearning})`);
  ok(firstLetterDay !== null && firstLetterDay <= 2, `${lang}: the first letter arrives on day ${firstLetterDay} (after the opening strokes)`);
  ok(owned >= 12, `${lang}: ${owned} letters written from memory after 40 days of two short sittings`);
  ok(nameAt !== null, `${lang}: her name comes up as soon as she can copy its letters (day ${nameAt})`);
  const nameLetters = name.split('').filter(c => P.G[c]);
  const order = Object.keys(M).filter(k => P.G[k].kind === 'letter').sort((a, b) => M[a].firstAt - M[b].firstAt);
  const nameFirst = nameLetters.filter(c => order.indexOf(c) >= 0 && order.indexOf(c) < 8).length;
  ok(nameFirst >= Math.min(3, nameLetters.length), `${lang}: letters of her name are among the first eight (${order.slice(0, 8).join('')})`);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
