/*
 * Testy synchronizace s Google Diskem (src/sync.js) – běží v gjs, Disk je nahrazen
 * pamětí (dvě „zařízení“ sdílejí jeden falešný Disk):
 *     gjs tests/test_sync.js            (spouštět z kořenové složky projektu)
 */
const GLib = imports.gi.GLib;
const System = imports.system;

const ROOT = (typeof ARGV !== 'undefined' && ARGV[0]) || GLib.get_current_dir();
function read(p) { const [, bytes] = GLib.file_get_contents(ROOT + '/' + p); return new TextDecoder().decode(bytes); }
(0, eval)(read('src/sync.js'));
const Y = globalThis.RozpisSync;

let passed = 0, failed = 0;
const tests = [];
function test(name, fn) { tests.push([name, fn]); }
function eq(a, b, msg) {
  const sa = JSON.stringify(a), sb = JSON.stringify(b);
  if (sa !== sb) throw new Error((msg || 'eq') + ': ' + sa + ' !== ' + sb);
}
function ok(v, msg) { if (!v) throw new Error(msg || 'expected truthy'); }

// ------------------------------------------------------------ falešný Disk
function Cloud() {
  const files = {};
  let next = 1, clock = 0;
  // účty: vlastník souboru (f.owner) a sdílení (f.shares = {účet: 'reader' | 'writer'})
  const role = (f, acc) => (f.owner === acc ? 'owner' : (f.shares || {})[acc] || null);
  const pub = (f, acc) => ({
    id: f.id, name: 'Rozpis – data.json', version: String(f.version), trashed: f.trashed, webViewLink: 'https://drive/' + f.id,
    ownedByMe: f.owner === acc, owners: [{ emailAddress: f.owner + '@example.com' }],
    capabilities: { canEdit: role(f, acc) !== 'reader' },
  });
  return {
    files,
    hooks: {},
    count: { read: 0, write: 0 },
    view(dev) {
      const c = this, acc = dev.account;
      const get = id => (files[id] && role(files[id], acc) ? files[id] : null);
      return {
        hasToken: () => dev.token,
        signIn: () => { dev.token = true; return Promise.resolve(); },
        signOut: () => { dev.token = false; },
        user: async () => ({ email: acc + '@example.com' }),
        find: async () => { // jen vlastní soubory ('me' in owners)
          const f = Object.values(files).filter(x => !x.trashed && x.owner === acc).sort((a, b) => b.mt - a.mt)[0];
          return f ? pub(f, acc) : null;
        },
        meta: async id => {
          if (c.hooks.beforeMeta) { const h = c.hooks.beforeMeta; c.hooks.beforeMeta = null; await h(); }
          return get(id) ? pub(get(id), acc) : null;
        },
        read: async id => { c.count.read++; return get(id) ? get(id).text : null; },
        create: async text => { c.count.write++; const id = 'f' + next++; files[id] = { id, text, version: 1, trashed: false, mt: ++clock, owner: acc, shares: {} }; return pub(files[id], acc); },
        update: async (id, text) => {
          c.count.write++;
          const f = get(id);
          if (!f) return null;
          if (role(f, acc) === 'reader') throw Object.assign(new Error('Google Disk odpověděl chybou 403'), { status: 403 });
          if (c.hooks.duringUpload) { const h = c.hooks.duringUpload; c.hooks.duringUpload = null; h(); }
          f.text = text; f.version++; f.mt = ++clock;
          return pub(f, acc);
        },
        pickShared: async () => {
          const f = Object.values(files).find(x => !x.trashed && (x.shares || {})[acc]);
          return f ? { id: f.id, name: 'Rozpis – data.json' } : null;
        },
      };
    },
    doc() { const f = Object.values(this.files).find(x => !x.trashed); return f ? JSON.parse(f.text) : null; },
  };
}

const DEFAULT_SETTINGS = { department: 'NEUROLOGIE', employees: [] };

/** Zařízení = localStorage + synchronizace. put/del napodobují úložiště aplikace. */
function Device(cloud, opts) {
  opts = opts || {};
  const ls = {}, kv = {};
  const dev = { token: true, account: opts.account || 'ja', applied: [], appliedHow: [], asked: [], choice: 'choice' in opts ? opts.choice : 'remote', states: [] };
  const store = {
    keys: () => Object.keys(ls),
    get: k => (k in ls ? JSON.parse(ls[k]) : null),
    set: (k, v) => { if (v == null) delete ls[k]; else ls[k] = JSON.stringify(v); },
  };
  dev.sync = Y.create({
    drive: cloud.view(dev),
    store,
    kv: { get: k => (k in kv ? JSON.parse(kv[k]) : null), set: (k, v) => { kv[k] = JSON.stringify(v); } },
    meaningful: (k, v) => (k === 'settings' ? JSON.stringify(v) !== JSON.stringify(DEFAULT_SETTINGS) : !!(v && v.data)),
    flush: () => { if (dev.flushHook) dev.flushHook(); },
    applied: (keys, how) => { dev.applied.push(...keys); dev.appliedHow.push(how || {}); },
    askConflicts: async list => { dev.asked.push(list); return dev.choice; },
    status: i => dev.states.push(i.state),
    busy: () => !!dev.busy,
    timers: { set: () => 0, clear: () => {} },
  });
  dev.put = (k, v) => { const s = JSON.stringify(v); if (ls[k] === s) return; ls[k] = s; dev.sync.touched(k); };
  dev.del = k => { if (!(k in ls)) return; delete ls[k]; dev.sync.touched(k); };
  dev.get = store.get;
  dev.ls = ls;
  dev.kv = kv;
  return dev;
}

// --------------------------------------------------------------- čistá logika
test('merge: změna jen na Disku se převezme, jen zde se nahraje', () => {
  const local = { get: k => ({ a: { v: 1 }, b: { v: 'mine' } })[k] || null, base: { a: 'r1', b: 'r1' }, dirty: { b: 'r2' } };
  const remote = { values: { a: { v: 2 }, b: { v: 1 } }, revs: { a: 'r9', b: 'r1' } };
  const r = Y.merge(local, remote);
  eq(r.take, { a: { v: 2 } });
  eq(r.conflicts, []);
  eq(r.base, { a: 'r9', b: 'r1' });
  eq(r.dirty, { b: 'r2' });
});
test('merge: změna na obou místech = konflikt; stejný obsah konflikt není', () => {
  const vals = { a: { v: 'zde' }, b: { v: 'stejne' } };
  const local = { get: k => vals[k], base: { a: 'r1', b: 'r1' }, dirty: { a: 'r2', b: 'r2' } };
  const remote = { values: { a: { v: 'disk' }, b: { v: 'stejne' } }, revs: { a: 'r5', b: 'r6' } };
  const r = Y.merge(local, remote);
  eq(r.conflicts, ['a']);
  eq(r.dirty, { a: 'r2' });
  eq(r.base.b, 'r6');
  const rr = Y.merge(local, remote, { a: 'remote' });
  eq(rr.take, { a: { v: 'disk' } });
  eq(rr.dirty, {});
  const rl = Y.merge(local, remote, { a: 'local' });
  eq(rl.take, {});
  ok(rl.dirty.a && rl.dirty.a !== 'r2', 'nová revize po volbě „tato verze“');
  eq(rl.base.a, 'r5');
});
test('merge: soubor na Disku nahrazen → vše se nahraje znovu', () => {
  const r = Y.merge({ get: () => ({ x: 1 }), base: { a: 'r1', b: 'r1' }, dirty: {} }, null);
  eq(r.dirty, { a: 'r1', b: 'r1' });
});
test('soubor na Disku má formát zálohy (lze načíst tlačítkem Načíst zálohu)', () => {
  const doc = Y.buildDoc(['settings', '2026-12', '2026-11'], k => (k === '2026-11' ? null : { k }), { settings: 's1', '2026-12': 'm1', '2026-11': 'm0' }, 0);
  eq(doc.app, 'rozpis');
  eq(doc.settings, { k: 'settings' });
  eq(doc.months, { '2026-12': { k: '2026-12' }, '2026-11': null });
  const p = Y.parseDoc(JSON.stringify(doc));
  eq(p.revs, { settings: 's1', '2026-12': 'm1', '2026-11': 'm0' });
  eq(p.values['2026-11'], null);
  const old = Y.parseDoc(JSON.stringify({ app: 'rozpis', settings: { a: 1 }, months: { '2026-01': { b: 2 } } }));
  eq(old.revs, { settings: 'legacy', '2026-01': 'legacy' });
  let threw = false;
  try { Y.parseDoc('{"app":"jine"}'); } catch (e) { threw = true; }
  ok(threw, 'cizí soubor odmítnut');
});

// ------------------------------------------------------------ dvě zařízení
test('první připojení: nový soubor s nastavením a neprázdnými měsíci', async () => {
  const cloud = Cloud();
  const A = Device(cloud);
  A.put('settings', { department: 'NEUROLOGIE', employees: ['x'] });
  A.put('2026-12', { data: 'prosinec' });
  A.put('2027-01', { data: null });         // prázdný měsíc se nenahrává
  await A.sync.connect();
  const doc = cloud.doc();
  eq(doc.settings, { department: 'NEUROLOGIE', employees: ['x'] });
  eq(Object.keys(doc.months), ['2026-12']);
  eq(A.sync.info().state, 'ok');
  eq(A.sync.info().email, 'ja@example.com');
  eq(A.sync.info().pending, 0);
});
test('druhé zařízení s výchozím nastavením převezme data z Disku bez ptaní', async () => {
  const cloud = Cloud();
  const A = Device(cloud), B = Device(cloud);
  A.put('settings', { department: 'NEUROLOGIE', employees: ['x'] });
  A.put('2026-12', { data: 'prosinec' });
  await A.sync.connect();
  B.put('settings', DEFAULT_SETTINGS);
  await B.sync.connect();
  eq(B.asked.length, 0, 'bez dotazu');
  eq(B.get('settings'), { department: 'NEUROLOGIE', employees: ['x'] });
  eq(B.get('2026-12'), { data: 'prosinec' });
  eq(B.applied.sort(), ['2026-12', 'settings']);
  eq(B.sync.info().state, 'ok');
});
test('nové zařízení, které data zapíše až při synchronizaci, nevyvolá konflikt', async () => {
  const cloud = Cloud();
  const A = Device(cloud);
  A.put('settings', { s: 'A' });
  await A.sync.connect();
  // B má nastavení jen v paměti aplikace; flush() ho zapíše teprve při synchronizaci
  const B = Device(cloud);
  let pendingWrite = true;
  B.flushHook = () => { if (pendingWrite) { pendingWrite = false; B.put('settings', DEFAULT_SETTINGS); B.put('2026-12', { data: null }); } };
  await B.sync.connect();
  eq(B.asked.length, 0, 'bez dotazu');
  eq(B.get('settings'), { s: 'A' });
});
test('změna na jednom zařízení se objeví na druhém', async () => {
  const cloud = Cloud();
  const A = Device(cloud), B = Device(cloud);
  A.put('settings', { s: 1 });
  await A.sync.connect();
  await B.sync.connect();
  A.put('2026-12', { data: 'A1' });
  eq(A.sync.info().state, 'pending');
  await A.sync.run();
  B.applied.length = 0;
  await B.sync.run();
  eq(B.get('2026-12'), { data: 'A1' });
  eq(B.applied, ['2026-12']);
  // a zpět
  B.put('settings', { s: 2 });
  await B.sync.run();
  await A.sync.run();
  eq(A.get('settings'), { s: 2 });
  eq(cloud.doc().settings, { s: 2 });
});
test('bez změn na Disku se soubor znovu nestahuje', async () => {
  const cloud = Cloud();
  const A = Device(cloud);
  A.put('settings', { s: 1 });
  await A.sync.connect();
  const r0 = cloud.count.read, w0 = cloud.count.write;
  await A.sync.run();
  await A.sync.run();
  eq([cloud.count.read - r0, cloud.count.write - w0], [0, 0]);
});
test('stejný měsíc změněn na obou zařízeních → dotaz, volba „z Disku“', async () => {
  const cloud = Cloud();
  const A = Device(cloud), B = Device(cloud, { choice: 'remote' });
  A.put('settings', { s: 1 });
  A.put('2026-12', { data: 'puvodni' });
  await A.sync.connect();
  await B.sync.connect();
  A.put('2026-12', { data: 'z A' });
  await A.sync.run();
  B.put('2026-12', { data: 'z B' });         // B změnil starou verzi (byl offline)
  await B.sync.run();
  eq(B.asked.length, 1);
  eq(B.asked[0].map(c => c.key), ['2026-12']);
  ok(B.asked[0][0].localTime && B.asked[0][0].remoteTime, 'časy obou verzí');
  eq(B.get('2026-12'), { data: 'z A' });
  eq(cloud.doc().months['2026-12'], { data: 'z A' });
  eq(B.sync.info().pending, 0);
});
test('konflikt, volba „tato verze“ → přepíše Disk a druhé zařízení ji převezme', async () => {
  const cloud = Cloud();
  const A = Device(cloud), B = Device(cloud, { choice: 'local' });
  A.put('settings', { s: 1 });
  A.put('2026-12', { data: 'puvodni' });
  await A.sync.connect();
  await B.sync.connect();
  A.put('2026-12', { data: 'z A' });
  await A.sync.run();
  B.put('2026-12', { data: 'z B' });
  await B.sync.run();
  eq(cloud.doc().months['2026-12'], { data: 'z B' });
  await A.sync.run();
  eq(A.get('2026-12'), { data: 'z B' });
  eq(A.asked.length, 0);
});
test('konflikt odložen (dialog zavřen) → nic se nepřepíše, stav „conflict“', async () => {
  const cloud = Cloud();
  const A = Device(cloud), B = Device(cloud, { choice: null });
  A.put('settings', { s: 1 });
  await A.sync.connect();
  await B.sync.connect();
  A.put('settings', { s: 'A' });
  await A.sync.run();
  B.put('settings', { s: 'B' });
  await B.sync.run();
  eq(B.sync.info().state, 'conflict');
  eq(B.get('settings'), { s: 'B' });
  eq(cloud.doc().settings, { s: 'A' });
  B.choice = 'remote';
  await B.sync.run();
  eq(B.get('settings'), { s: 'A' });
  eq(B.sync.info().state, 'ok');
});
test('první připojení zařízení s vlastními daty: rozdílné klíče → dotaz, ostatní se sloučí', async () => {
  const cloud = Cloud();
  const A = Device(cloud), B = Device(cloud, { choice: 'remote' });
  A.put('settings', { s: 'A' });
  A.put('2026-11', { data: 'listopad A' });
  await A.sync.connect();
  B.put('settings', { s: 'B' });
  B.put('2026-12', { data: 'prosinec B' });
  await B.sync.connect();
  eq(B.asked.length, 1);
  eq(B.asked[0].map(c => c.key), ['settings']);
  eq(B.get('settings'), { s: 'A' });
  eq(B.get('2026-11'), { data: 'listopad A' });
  eq(cloud.doc().months['2026-12'], { data: 'prosinec B' }, 'měsíc jen z B se nahrál');
});
test('smazaný měsíc se smaže i na druhém zařízení a nevrátí se', async () => {
  const cloud = Cloud();
  const A = Device(cloud), B = Device(cloud);
  A.put('settings', { s: 1 });
  A.put('2026-12', { data: 'x' });
  await A.sync.connect();
  await B.sync.connect();
  eq(B.get('2026-12'), { data: 'x' });
  A.del('2026-12');
  await A.sync.run();
  eq(cloud.doc().months['2026-12'], null);
  await B.sync.run();
  eq(B.get('2026-12'), null);
  ok(!('2026-12' in B.ls));
  await A.sync.run();
  eq(A.get('2026-12'), null);
});
test('soubor na Disku smazán (koš) → při další synchronizaci se vytvoří znovu se všemi daty', async () => {
  const cloud = Cloud();
  const A = Device(cloud);
  A.put('settings', { s: 1 });
  A.put('2026-12', { data: 'x' });
  await A.sync.connect();
  Object.values(cloud.files)[0].trashed = true;
  await A.sync.run();
  const live = Object.values(cloud.files).filter(f => !f.trashed);
  eq(live.length, 1);
  const doc = JSON.parse(live[0].text);
  eq(doc.settings, { s: 1 });
  eq(doc.months['2026-12'], { data: 'x' });
});
test('zápis z jiného zařízení těsně před nahráním se nepřepíše', async () => {
  const cloud = Cloud();
  const A = Device(cloud), B = Device(cloud);
  A.put('settings', { s: 1 });
  await A.sync.connect();
  await B.sync.connect();
  A.put('2026-12', { data: 'A' });
  // B nahraje mezi tím, co A zjistí verzi a začne nahrávat
  cloud.hooks.beforeMeta = async () => { cloud.hooks.beforeMeta = null; B.put('2027-01', { data: 'B' }); await B.sync.run(); };
  await A.sync.run();
  const doc = cloud.doc();
  eq(doc.months['2026-12'], { data: 'A' });
  eq(doc.months['2027-01'], { data: 'B' });
  eq(A.get('2027-01'), { data: 'B' });
});
test('změna během nahrávání zůstane označená a nahraje se příště', async () => {
  const cloud = Cloud();
  const A = Device(cloud);
  A.put('settings', { s: 1 });
  await A.sync.connect();
  A.put('2026-12', { data: 1 });
  cloud.hooks.duringUpload = () => A.put('2026-12', { data: 2 });
  await A.sync.run();
  eq(cloud.doc().months['2026-12'], { data: 2 }, 'smyčka nahrála i druhou změnu');
  eq(A.sync.info().pending, 0);
});
test('bez přihlášení: změny čekají, stav „auth“; po připojení se nahrají', async () => {
  const cloud = Cloud();
  const A = Device(cloud);
  A.put('settings', { s: 1 });
  await A.sync.connect();
  A.token = false;
  A.put('2026-12', { data: 'offline' });
  await A.sync.run();
  eq(A.sync.info().state, 'auth');
  eq(A.sync.info().pending, 1);
  ok(!A.sync.unsaved(), 'bez tokenu se při zavření neptá');
  await A.sync.connect();
  eq(cloud.doc().months['2026-12'], { data: 'offline' });
  eq(A.sync.info().state, 'ok');
});
test('otevřený dialog odloží synchronizaci', async () => {
  const cloud = Cloud();
  const A = Device(cloud);
  A.put('settings', { s: 1 });
  await A.sync.connect();
  A.put('2026-12', { data: 1 });
  A.busy = true;
  await A.sync.run();
  eq(cloud.doc().months['2026-12'], undefined);
  A.busy = false;
  await A.sync.run();
  eq(cloud.doc().months['2026-12'], { data: 1 });
});
test('nepřipojené zařízení nic nesleduje; odpojení zachová místní data', async () => {
  const cloud = Cloud();
  const A = Device(cloud);
  A.put('settings', { s: 1 });
  eq(A.sync.info().state, 'off');
  eq(A.sync.info().pending, 0);
  await A.sync.connect();
  A.sync.unlink();
  eq(A.sync.info().linked, false);
  eq(A.get('settings'), { s: 1 });
  A.put('settings', { s: 2 });
  eq(A.sync.info().pending, 0);
});
// ------------------------------------------------------- sdílení s kolegou
async function ownerWithData(cloud) {
  const A = Device(cloud);
  A.put('settings', { s: 'vlastnik' });
  A.put('2026-12', { data: 'prosinec' });
  await A.sync.connect();
  return A;
}
test('kolega (Čtenář) otevře sdílený rozpis: data převzata, nic nenahraje', async () => {
  const cloud = Cloud();
  const A = await ownerWithData(cloud);
  const file = Object.values(cloud.files)[0];
  file.shares.kolega = 'reader';
  const K = Device(cloud, { account: 'kolega' });
  K.put('settings', { s: 'kolegovo vlastni' });
  K.put('2027-01', { data: 'jen u kolegy' });
  const f = await K.sync.connectShared();
  eq(f.id, file.id);
  eq(K.get('settings'), { s: 'vlastnik' }, 'nastavení vlastníka (bez dotazu)');
  eq(K.get('2026-12'), { data: 'prosinec' });
  eq(K.asked.length, 0);
  const i = K.sync.info();
  eq([i.state, i.shared, i.readOnly, i.owner], ['ok', true, true, 'ja@example.com']);
  eq(Object.keys(cloud.files).length, 1, 'kolega si nevytvořil vlastní soubor');
  const v = file.version;
  // místní změna u čtenáře se vrátí podle Disku a nic se nenahraje
  K.put('2026-12', { data: 'zmena ctenare' });
  eq(K.sync.info().pending, 0, 'čtenář nemá neodeslané změny');
  ok(!K.sync.unsaved(), 'při zavření se neptá');
  await K.sync.run();
  eq(K.get('2026-12'), { data: 'prosinec' });
  ok(K.appliedHow.some(x => x.reverted), 'hlášení o vrácení změn');
  eq(file.version, v, 'soubor beze změny');
  eq(K.sync.info().state, 'ok');
  // vlastník změní → čtenář uvidí
  A.put('2026-12', { data: 'nova verze' });
  await A.sync.run();
  await K.sync.run();
  eq(K.get('2026-12'), { data: 'nova verze' });
});
test('kolega (Editor) může upravovat, vlastník změny vidí', async () => {
  const cloud = Cloud();
  const A = await ownerWithData(cloud);
  Object.values(cloud.files)[0].shares.kolega = 'writer';
  const K = Device(cloud, { account: 'kolega' });
  await K.sync.connectShared();
  eq(K.sync.info().readOnly, false);
  K.put('2026-12', { data: 'od kolegy' });
  await K.sync.run();
  await A.sync.run();
  eq(A.get('2026-12'), { data: 'od kolegy' });
  eq(Object.keys(cloud.files).length, 1);
});
test('výběr zrušen → nic se nezmění', async () => {
  const cloud = Cloud();
  await ownerWithData(cloud);                         // nic nesdíleno → výběr nic nevrátí
  const K = Device(cloud, { account: 'kolega' });
  K.put('settings', { s: 'k' });
  eq(await K.sync.connectShared(), null);
  eq(K.sync.linked(), false);
  eq(K.get('settings'), { s: 'k' });
});
test('vlastník přestane sdílet → chyba, žádný nový soubor u kolegy', async () => {
  const cloud = Cloud();
  await ownerWithData(cloud);
  const file = Object.values(cloud.files)[0];
  file.shares.kolega = 'reader';
  const K = Device(cloud, { account: 'kolega' });
  await K.sync.connectShared();
  delete file.shares.kolega;
  await K.sync.run();
  eq(K.sync.info().state, 'error');
  ok(/přestal sdílet/.test(K.sync.info().error), K.sync.info().error);
  eq(Object.keys(cloud.files).length, 1);
  eq(K.get('settings'), { s: 'vlastnik' }, 'data v prohlížeči zůstanou');
});
test('vlastní připojení kolegy nenajde cizí soubor (jen vlastní)', async () => {
  const cloud = Cloud();
  await ownerWithData(cloud);
  Object.values(cloud.files)[0].shares.kolega = 'writer';
  const K = Device(cloud, { account: 'kolega' });
  K.put('settings', { s: 'k' });
  await K.sync.connect();
  eq(Object.keys(cloud.files).length, 2, 'kolega má vlastní soubor');
  eq(K.sync.info().shared, false);
});

test('stav synchronizace přežije znovunačtení stránky', async () => {
  const cloud = Cloud();
  const A = Device(cloud);
  A.put('settings', { s: 1 });
  await A.sync.connect();
  A.token = false;
  A.put('2026-12', { data: 'neodeslano' });
  // „reload“: nová instance nad stejným localStorage
  const again = Device(cloud);
  Object.assign(again.ls, A.ls); Object.assign(again.kv, A.kv);
  const fresh = Y.create({
    drive: cloud.view(again), store: { keys: () => Object.keys(again.ls), get: again.get, set: (k, v) => { if (v == null) delete again.ls[k]; else again.ls[k] = JSON.stringify(v); } },
    kv: { get: k => (k in again.kv ? JSON.parse(again.kv[k]) : null), set: (k, v) => { again.kv[k] = JSON.stringify(v); } },
    meaningful: () => true, flush: () => {}, applied: () => {}, askConflicts: async () => 'remote', timers: { set: () => 0, clear: () => {} },
  });
  eq(fresh.linked(), true);
  eq(fresh.info().pending, 1);
  await fresh.run();
  eq(cloud.doc().months['2026-12'], { data: 'neodeslano' });
});

// -------------------------------------------------------------------- běh
const loop = GLib.MainLoop.new(null, false);
(async () => {
  print('Synchronizace s Google Diskem');
  for (const [name, fn] of tests) {
    try { await fn(); passed++; print('  ok   ' + name); } catch (e) {
      failed++; print('  FAIL ' + name + '\n       ' + e.message + (e.stack ? '\n' + e.stack.split('\n').slice(0, 3).join('\n') : ''));
    }
  }
})().then(() => loop.quit(), e => { print(e); failed++; loop.quit(); });
loop.run();
print('\n' + passed + ' prošlo, ' + failed + ' selhalo');
if (failed) System.exit(1);
