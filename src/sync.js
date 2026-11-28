/*
 * Synchronizace dat aplikace s jedním souborem na Google Disku (přenos: drive.js).
 *
 * Data jsou rozdělena na klíče: „settings“ (nastavení) a měsíce („2026-12“ …).
 * Soubor na Disku má formát zálohy (lze ho načíst i tlačítkem „Načíst zálohu“) a navíc
 * u každého klíče revizi (čas změny + náhodný kód). Prohlížeč si pamatuje:
 *   base  – revizi z Disku, ze které místní data vycházejí,
 *   dirty – klíče změněné zde od poslední synchronizace (s novou revizí).
 * Při synchronizaci se pro každý klíč rozhodne:
 *   – změněn jen na Disku   → převezme se,
 *   – změněn jen zde        → nahraje se,
 *   – změněn na obou místech → uživatel vybere, kterou verzi ponechat
 *     (starší verze zůstanou v historii souboru na Disku).
 * Smazaný měsíc se na Disk zapíše jako null, aby se z jiného zařízení nevrátil.
 *
 * Sdílený soubor: vlastník sdílí svůj soubor na Disku s kolegou (Čtenář / Editor), kolega
 * ho v aplikaci vybere (Google Picker). Bez práva úprav (Čtenář) se nic nenahrává a místní
 * změny se vrátí podle Disku.
 */
(function (root) {
  'use strict';
  const META_KEY = 'rozpis.sync.v1';
  const SETTINGS = 'settings';

  function newRev(now) { return new Date(now == null ? Date.now() : now).toISOString() + '#' + Math.random().toString(36).slice(2, 6); }
  function revTime(rev) { return rev && rev !== 'legacy' ? String(rev).split('#')[0] : null; }
  const same = (a, b) => JSON.stringify(a == null ? null : a) === JSON.stringify(b == null ? null : b);

  /**
   * Porovná místní data s obsahem souboru na Disku (čistá funkce).
   *   local:   { get(k) → hodnota | null, base: {k: rev}, dirty: {k: rev} }
   *   remote:  { values: {k: hodnota | null}, revs: {k: rev} }, nebo null = soubor není
   *   resolve: {k: 'local' | 'remote'} – rozhodnutí uživatele u konfliktů
   *   readOnly: soubor jen ke čtení → místní změny se zahodí (platí verze z Disku)
   * Vrací { take: {k: hodnota | null} (zapsat místně), conflicts: [k], base, dirty }.
   */
  function merge(local, remote, resolve, readOnly) {
    resolve = resolve || {};
    const base = Object.assign({}, local.base), dirty = Object.assign({}, local.dirty);
    const R = remote || { values: {}, revs: {} };
    const take = {}, conflicts = [];
    const keys = new Set([...Object.keys(R.revs), ...Object.keys(dirty), ...Object.keys(base)]);
    for (const k of keys) {
      const rr = R.revs[k];
      const rv = R.values[k] == null ? null : R.values[k];
      if (dirty[k] && readOnly) {
        delete dirty[k];
        if (rr !== undefined) { if (!same(local.get(k), rv)) take[k] = rv; base[k] = rr; }
        continue;
      }
      if (dirty[k]) {
        if (rr === undefined || rr === base[k]) continue;            // na Disku beze změny → nahrát
        if (same(local.get(k), rv)) { base[k] = rr; delete dirty[k]; continue; } // obsah stejný
        if (resolve[k] === 'remote') { take[k] = rv; base[k] = rr; delete dirty[k]; }
        else if (resolve[k] === 'local') { base[k] = rr; dirty[k] = newRev(); }
        else conflicts.push(k);
      } else if (rr === undefined) {
        if (base[k] !== undefined) dirty[k] = base[k];                // soubor na Disku byl nahrazen → nahrát znovu
      } else if (rr !== base[k]) {
        if (!same(local.get(k), rv)) take[k] = rv;
        base[k] = rr;
      }
    }
    return { take, conflicts, base, dirty };
  }

  /** Obsah souboru na Disku: formát zálohy + revize klíčů. */
  function buildDoc(keys, get, revs, now) {
    const doc = { app: 'rozpis', version: 1, exported: new Date(now == null ? Date.now() : now).toISOString(), settings: null, months: {}, revs: {} };
    for (const k of keys) {
      const v = get(k);
      if (k === SETTINGS) doc.settings = v == null ? null : v;
      else doc.months[k] = v == null ? null : v;
      doc.revs[k] = revs[k];
    }
    return doc;
  }

  function parseDoc(text) {
    let d;
    try { d = JSON.parse(text); } catch (e) { throw new Error('soubor na Google Disku není platný JSON'); }
    if (!d || d.app !== 'rozpis') throw new Error('soubor na Google Disku není záloha aplikace Rozpis');
    const values = {}, revs = {}, r = d.revs || {};
    if (d.settings) { values[SETTINGS] = d.settings; revs[SETTINGS] = r[SETTINGS] || 'legacy'; }
    for (const k in d.months || {}) { values[k] = d.months[k]; revs[k] = r[k] || 'legacy'; }
    return { values, revs, exported: d.exported || null };
  }

  /**
   * Řízení synchronizace. o = {
   *   drive    – RozpisDrive (nebo náhrada v testech),
   *   store    – { keys(), get(k), set(k, v | null) } místní data (set nesmí volat touched),
   *   kv       – { get(key), set(key, v) } úložiště stavu synchronizace,
   *   meaningful(k, v) – má klíč smysl nahrát při prvním připojení (není prázdný / výchozí)?
   *   flush()  – zapsat rozpracovaný stav aplikace do store,
   *   applied(keys) – store byl změněn daty z Disku → znovu načíst a překreslit,
   *   askConflicts(list) → Promise<'local' | 'remote' | null>,
   *   status(info), busy() → true = teď nesahat na data (otevřený dialog),
   *   timers, now – jen pro testy }
   */
  function create(o) {
    const now = o.now || (() => Date.now());
    const timers = o.timers || { set: (f, ms) => setTimeout(f, ms), clear: id => clearTimeout(id) };
    const blank = () => ({
      linked: false, shared: false, readOnly: false, owner: '',
      fileId: null, version: null, email: '', fileLink: '', base: {}, dirty: {}, lastSync: null,
    });
    let meta = Object.assign(blank(), o.kv.get(META_KEY) || {});
    let state = meta.linked ? 'auth' : 'off', error = '', running = null, again = false, timer = null, offline = false, userTried = false;

    const saveMeta = () => o.kv.set(META_KEY, meta);
    const nDirty = () => Object.keys(meta.dirty).length;
    function info() {
      return {
        state, error, linked: meta.linked, email: meta.email, lastSync: meta.lastSync, fileLink: meta.fileLink,
        pending: meta.readOnly ? 0 : nDirty(), offline, shared: meta.shared, readOnly: meta.readOnly, owner: meta.owner,
      };
    }
    function setState(s, err) { state = s; error = err || ''; if (o.status) o.status(info()); }
    function idle() { return !meta.linked ? 'off' : !o.drive.hasToken() ? 'auth' : nDirty() && !meta.readOnly ? 'pending' : 'ok'; }

    /** Místní změna klíče k (volá úložiště aplikace). */
    function touched(k) {
      if (!meta.linked) return;
      meta.dirty[k] = newRev(now());
      saveMeta();
      schedule(1500);
    }
    function schedule(ms) {
      if (!meta.linked) return;
      timers.clear(timer);
      timer = null;
      if (!o.drive.hasToken()) { if (!running) setState(idle()); return; }
      if (!running && !meta.readOnly) setState('pending');
      timer = timers.set(() => { timer = null; run(); }, ms);
    }

    function run() {
      if (running) { again = true; return running; }
      if (!meta.linked) return Promise.resolve();
      timers.clear(timer);
      timer = null;
      running = Promise.resolve().then(async () => {
        try {
          let n = 0;
          do { again = false; await step(); } while (again && ++n < 5);
          setState(idle());
          if (again) schedule(10000);
        } catch (e) {
          if (e && e.auth) setState('auth');
          else if (e && e.conflict) setState('conflict', 'Data byla změněna na Disku i zde – vyberte, kterou verzi ponechat.');
          else if (e && e.busy) { setState(idle()); schedule(4000); }
          else setState('error', (e && e.message) || String(e));
        } finally { running = null; }
      });
      return running;
    }

    function localView() { return { get: k => o.store.get(k), base: meta.base, dirty: meta.dirty }; }

    async function step() {
      if (!o.drive.hasToken()) throw Object.assign(new Error('auth'), { auth: true });
      if (o.busy && o.busy()) throw Object.assign(new Error('busy'), { busy: true });
      if (!meta.email && !userTried) {
        userTried = true;
        try { const u = await o.drive.user(); if (u) meta.email = u.email; } catch (e) { if (e && e.auth) throw e; }
      }
      // 1. najít soubor na Disku
      let file = meta.fileId ? await o.drive.meta(meta.fileId) : null;
      if (file && file.trashed) file = null;
      if (!file && meta.shared) {
        throw new Error('sdílený soubor není dostupný – vlastník ho možná přestal sdílet nebo ho smazal');
      }
      if (!file) {
        file = await o.drive.find();
        meta.fileId = file ? file.id : null;
        meta.version = null;
      }
      if (file) {
        meta.fileLink = file.webViewLink || meta.fileLink;
        meta.readOnly = !!(file.capabilities && file.capabilities.canEdit === false);
        const own = file.owners && file.owners[0];
        meta.owner = file.ownedByMe === false && own ? (own.emailAddress || own.displayName || '') : '';
      }
      // jen ke čtení a místní změny → stáhnout a vrátit je podle Disku
      const revert = meta.readOnly && nDirty() > 0;
      // 2. stáhnout a sloučit, pokud se soubor od poslední synchronizace změnil (nebo neexistuje)
      if (!file || String(file.version) !== String(meta.version) || revert) {
        if (file) setState('sync');
        const remote = file ? parseDoc(await o.drive.read(file.id)) : null;
        if (o.busy && o.busy()) throw Object.assign(new Error('busy'), { busy: true });
        o.flush();
        let res = merge(localView(), remote, null, meta.readOnly);
        if (res.conflicts.length) {
          setState('conflict');
          const choice = await o.askConflicts(res.conflicts.map(k => ({
            key: k, localTime: revTime(meta.dirty[k]), remoteTime: revTime(remote.revs[k]),
          })));
          if (choice !== 'local' && choice !== 'remote') throw Object.assign(new Error('conflict'), { conflict: true });
          o.flush();
          const resolve = {};
          for (const k of res.conflicts) resolve[k] = choice;
          res = merge(localView(), remote, resolve);
          if (res.conflicts.length) { again = true; return; } // mezitím další změna
        }
        const changed = Object.keys(res.take);
        for (const k of changed) o.store.set(k, res.take[k]);
        meta.base = res.base;
        meta.dirty = res.dirty;
        meta.version = file ? String(file.version) : null;
        saveMeta();
        if (changed.length) o.applied(changed, { reverted: revert });
      }
      if (meta.readOnly) { // nic se nenahrává
        meta.dirty = {};
        meta.lastSync = new Date(now()).toISOString();
        saveMeta();
        return;
      }
      // 3. nahrát místní změny (nový soubor vždy obsahuje aspoň nastavení)
      o.flush();
      if (!file && !nDirty() && o.store.get(SETTINGS) != null) meta.dirty[SETTINGS] = newRev(now());
      const dirty = Object.assign({}, meta.dirty);
      const keys = Object.keys(dirty);
      if (keys.length) {
        if (file) {
          const m2 = await o.drive.meta(file.id);
          if (!m2 || m2.trashed || String(m2.version) !== String(meta.version)) { again = true; return; } // mezitím zápis jinde
        }
        const all = Array.from(new Set([...Object.keys(meta.base), ...keys]));
        const revs = {};
        for (const k of all) revs[k] = dirty[k] || meta.base[k];
        const text = JSON.stringify(buildDoc(all, k => o.store.get(k), revs, now()));
        setState('sync');
        const res = file ? await o.drive.update(file.id, text) : await o.drive.create(text);
        if (!res || !res.id) { meta.fileId = null; again = true; return; }
        meta.fileId = res.id;
        meta.version = String(res.version);
        meta.fileLink = res.webViewLink || meta.fileLink;
        for (const k of keys) {
          meta.base[k] = dirty[k];
          if (meta.dirty[k] === dirty[k]) delete meta.dirty[k];
        }
        if (nDirty()) again = true; // změna během nahrávání → hned znovu
      }
      meta.lastSync = new Date(now()).toISOString();
      saveMeta();
    }

    /** Připojit (z kliknutí – otevře okno přihlášení Google) a synchronizovat. */
    function connect() {
      offline = false;
      let p;
      try { p = o.drive.signIn(meta.email); } catch (e) { p = Promise.reject(e); }
      return p.then(() => {
        if (!meta.linked) {
          o.flush(); // uložit stav aplikace ještě před propojením (jinak by se první zápis bral jako změna zde)
          meta = Object.assign(blank(), { linked: true });
          for (const k of o.store.keys()) if (o.meaningful(k, o.store.get(k))) meta.dirty[k] = newRev(now());
          saveMeta();
        }
        return run();
      }, e => { setState(idle(), meta.linked ? '' : e.message); throw e; });
    }
    /**
     * Používat soubor, který s uživatelem sdílí jiný účet ({ id } z výběru souborů Google).
     * Data v prohlížeči se nahradí obsahem souboru; vlastní soubor na Disku zůstane beze změny.
     */
    function useShared(f) {
      o.flush();
      timers.clear(timer);
      meta = Object.assign(blank(), { linked: true, shared: true, fileId: f.id, email: meta.email });
      saveMeta();
      return run();
    }
    /** Přihlásit (je-li třeba – z kliknutí), vybrat sdílený soubor a načíst ho. null = výběr zrušen. */
    function connectShared() {
      offline = false;
      let p;
      try { p = o.drive.hasToken() ? Promise.resolve() : o.drive.signIn(meta.email); } catch (e) { p = Promise.reject(e); }
      return p.then(() => o.drive.pickShared()).then(f => (f ? useShared(f).then(() => f) : null));
    }
    /** Odpojit toto zařízení (data v prohlížeči i na Disku zůstanou). */
    function unlink() {
      timers.clear(timer);
      meta = blank();
      saveMeta();
      o.drive.signOut();
      setState('off');
    }
    function workOffline() { offline = true; setState(idle()); }

    return {
      touched, run, connect, connectShared, useShared, unlink, workOffline, info,
      linked: () => meta.linked,
      offline: () => offline,
      /** Neuložené změny, které by se zavřením stránky na Disk nedostaly. */
      unsaved: () => meta.linked && !meta.readOnly && o.drive.hasToken() && (nDirty() > 0 || !!running),
      refresh: () => setState(running ? 'sync' : state === 'conflict' || state === 'error' ? state : idle(), error),
    };
  }

  root.RozpisSync = { create, merge, buildDoc, parseDoc, newRev, revTime, META_KEY };
})(typeof globalThis !== 'undefined' ? globalThis : this);
