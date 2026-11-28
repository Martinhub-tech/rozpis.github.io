/*
 * Náhrada přihlášení Google a Drive API pro test online verze (tests/e2e_firefox.py).
 * Vkládá se do Rozpis.html před ostatní skripty (dělá to testovací HTTP server).
 * „Disk“ je v localStorage pod klíčem fake.drive, takže přežije znovunačtení stránky
 * (druhé „zařízení“ = smazaná data aplikace, Disk zůstane).
 * Kontroluje i tvar požadavků (hlavičky, multipart) – chyby zapisuje do fake.drive.errors.
 */
(function () {
  'use strict';
  window.ROZPIS_CONFIG = { googleClientId: 'test-client.apps.googleusercontent.com' };
  const KEY = 'fake.drive', TOKEN = 'fake-token-' + Math.random().toString(36).slice(2, 8);
  const SCOPE = 'https://www.googleapis.com/auth/drive.file';
  const load = () => JSON.parse(localStorage.getItem(KEY) || '{"files":{},"next":1,"errors":[],"log":[],"tokens":[]}');
  const save = d => localStorage.setItem(KEY, JSON.stringify(d));
  const pub = f => ({ id: f.id, name: f.name, version: String(f.version), modifiedTime: new Date(f.mt).toISOString(), webViewLink: 'https://drive.google.com/file/d/' + f.id + '/view', trashed: !!f.trashed });
  const resp = (status, obj) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json' } });
  const err = (d, msg) => { d.errors.push(msg); save(d); };

  window.__fakeGoogle = { requests: 0, load, save, TOKEN };
  window.google = {
    accounts: {
      oauth2: {
        initTokenClient: cfg => {
          if (cfg.scope !== SCOPE) { const d = load(); err(d, 'scope ' + cfg.scope); }
          return {
            requestAccessToken: opt => {
              window.__fakeGoogle.requests++;
              window.__fakeGoogle.lastOpt = opt;
              const d = load(); d.tokens.push(TOKEN); save(d); // vydané tokeny platí i po znovunačtení stránky
              setTimeout(() => cfg.callback({ access_token: TOKEN, expires_in: 3599, scope: SCOPE, token_type: 'Bearer' }), 20);
            },
          };
        },
        hasGrantedAllScopes: (r, s) => !!r && r.scope.split(' ').indexOf(s) >= 0,
        revoke: (t, cb) => { window.__fakeGoogle.revoked = t; const d = load(); d.tokens = d.tokens.filter(x => x !== t); save(d); if (cb) cb(); },
      },
    },
  };

  const realFetch = window.fetch.bind(window);
  window.fetch = async function (url, opts) {
    url = String(url);
    if (url.indexOf('https://www.googleapis.com/') !== 0) return realFetch(url, opts);
    opts = opts || {};
    const headers = opts.headers || {};
    const d = load();
    d.log.push((opts.method || 'GET') + ' ' + url.replace('https://www.googleapis.com', '').split('?')[0]);
    save(d);
    const tok = String(headers.Authorization || '').replace(/^Bearer /, '');
    if (d.tokens.indexOf(tok) < 0) return resp(401, { error: { message: 'Invalid Credentials' } });
    const u = new URL(url), m = opts.method || 'GET', path = u.pathname;
    let mm;
    if (path === '/drive/v3/about' && m === 'GET') return resp(200, { user: { emailAddress: 'ja@example.com', displayName: 'Já' } });
    if (path === '/drive/v3/files' && m === 'GET') {
      const q = u.searchParams.get('q') || '';
      if (q.indexOf("appProperties has { key='rozpis' and value='data' }") < 0 || q.indexOf('trashed = false') < 0) err(d, 'find q: ' + q);
      if (!/files\(.*version/.test(u.searchParams.get('fields') || '')) err(d, 'find fields');
      const files = Object.values(d.files).filter(f => !f.trashed && f.appProperties && f.appProperties.rozpis === 'data').sort((a, b) => b.mt - a.mt).map(pub);
      return resp(200, { files });
    }
    if ((mm = /^\/drive\/v3\/files\/([^/]+)$/.exec(path)) && m === 'GET') {
      const f = d.files[decodeURIComponent(mm[1])];
      if (!f) return resp(404, { error: { message: 'File not found' } });
      if (u.searchParams.get('alt') === 'media') return new Response(f.text, { status: 200 });
      return resp(200, pub(f));
    }
    if (path === '/upload/drive/v3/files' && m === 'POST') {
      if (u.searchParams.get('uploadType') !== 'multipart') err(d, 'create uploadType');
      const ct = headers['Content-Type'] || '';
      const b = /boundary=(\S+)/.exec(ct);
      if (!b || ct.indexOf('multipart/related') !== 0) { err(d, 'create content-type ' + ct); return resp(400, {}); }
      const body = await new Response(opts.body).text();
      const parts = body.split('--' + b[1]);
      if (parts.length !== 4 || parts[3] !== '--') { err(d, 'multipart parts ' + parts.length); return resp(400, {}); }
      const part = s => { const i = s.indexOf('\r\n\r\n'); return { head: s.slice(0, i), body: s.slice(i + 4).replace(/\r\n$/, '') }; };
      const p1 = part(parts[1]), p2 = part(parts[2]);
      const meta = JSON.parse(p1.body);
      if (meta.mimeType !== 'application/json' || !meta.appProperties || meta.appProperties.rozpis !== 'data' || meta.name !== 'Rozpis – data.json') err(d, 'create meta ' + p1.body);
      JSON.parse(p2.body);
      const id = 'file' + d.next++;
      d.files[id] = { id, name: meta.name, appProperties: meta.appProperties, text: p2.body, version: 1, mt: Date.now(), trashed: false };
      save(d);
      return resp(200, pub(d.files[id]));
    }
    if ((mm = /^\/upload\/drive\/v3\/files\/([^/]+)$/.exec(path)) && m === 'PATCH') {
      if (u.searchParams.get('uploadType') !== 'media') err(d, 'update uploadType');
      if ((headers['Content-Type'] || '').indexOf('application/json') !== 0) err(d, 'update content-type');
      const f = d.files[decodeURIComponent(mm[1])];
      if (!f) return resp(404, { error: { message: 'File not found' } });
      f.text = await new Response(opts.body).text();
      JSON.parse(f.text);
      f.version += 1;
      f.mt = Date.now();
      save(d);
      return resp(200, pub(f));
    }
    err(d, 'neznámý požadavek ' + m + ' ' + path);
    return resp(400, { error: { message: 'fake: unknown request' } });
  };
})();
