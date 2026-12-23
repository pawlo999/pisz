// node test/sw.test.mjs — the offline copy: sw.js run in node with a fake
// network and cache. No browser, no server.
import fs from 'fs';
import vm from 'vm';
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { c ? (pass++, console.log('  ✓ ' + m)) : (fail++, console.log('  ✗ ' + m + '   <- ' + x)); };
const src = fs.readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
const APP = 'https://pawlo999.github.io/x/', SYNC = 'https://pisz-sync.pawlo999.workers.dev/a/k/pl/s';
function boot(net) {
  const store = new Map(), on = {};
  const url = r => new URL(typeof r === 'string' ? r : r.url, APP).href;
  const cache = { put: async (r, res) => { store.set(url(r), res); }, addAll: async () => {} };
  const ctx = { URL, Response, Promise, console, setTimeout: (f, ms) => setTimeout(f, ms / 100), fetch: r => net(r),
    caches: { open: async () => cache, keys: async () => [], match: async r => { const x = store.get(url(r)); return x && x.clone(); } } };
  ctx.self = { addEventListener: (n, f) => { on[n] = f; }, location: new URL(APP), skipWaiting() {}, clients: { claim() {} } };
  vm.runInNewContext(src, ctx);
  store.set(APP + 'index.html', new Response('GOOD COPY')); store.set(APP, new Response('GOOD COPY'));
  return { store, get: async (u, mode = 'navigate') => {
    let p; on.fetch({ request: { url: u, method: 'GET', mode }, waitUntil() {}, respondWith: x => { p = x; } });
    if (!p) return 'not ours';
    const r = await Promise.race([p, new Promise(r => setTimeout(() => r(null), 500))]);
    await new Promise(r => setTimeout(r, 5));
    return r ? (r.type === 'error' ? 'error' : await r.text()) : 'BLANK';
  } };
}
let a = boot(async () => new Response('new build'));
ok(await a.get(APP) === 'new build', 'online: the new build at once');
ok(await a.store.get(APP).clone().text() === 'new build', 'and it is kept for offline');
a = boot(async () => new Response('ERROR PAGE', { status: 503 }));
let r = await a.get(APP);
ok(r === 'GOOD COPY', "the host answers 503: this device's copy opens", r);
r = await a.store.get(APP).clone().text(); ok(r === 'GOOD COPY', 'and the error page is never kept', r);
a = boot(() => new Promise(() => {}));
r = await a.get(APP); ok(r === 'GOOD COPY', "a network that never answers: this device's copy after 4 s", r);
let slowPage = true;
a = boot(r => new Promise(done => setTimeout(() => done(new Response('NEW ' + (r.mode === 'navigate' ? 'page' : 'script'))), r.mode === 'navigate' && slowPage ? 60 : 1)));
a.store.set(APP + 'app.js', new Response('OLD script'));
r = await a.get(APP); const scr = await a.get(APP + 'app.js', 'no-cors'); await new Promise(r => setTimeout(r, 80));
ok(r === 'GOOD COPY' && scr === 'OLD script', "a slow page opened from the copy gets the copy's scripts, not a new build's", r + ' + ' + scr);
r = await a.store.get(APP).clone().text(); ok(r === 'GOOD COPY', 'and the late page is not kept beside old scripts', r);
slowPage = false; r = await a.get(APP); const scr2 = await a.get(APP + 'app.js', 'no-cors');
ok(r === 'NEW page' && scr2 === 'NEW script', 'the next quick opening is the new build, whole', r + ' + ' + scr2);
a = boot(async () => new Response('404', { status: 404 }));
r = await a.get(APP + 'parent.html'); ok(r === '404', 'a page this device never kept is not answered with the game', r);
a = boot(async () => { throw new TypeError('offline'); });
r = await a.get(APP); ok(r === 'GOOD COPY', 'offline: opens', r);
r = await a.get(SYNC, 'cors'); ok(r === 'not ours', 'a sound that cannot be fetched is not answered with a page', r);
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
