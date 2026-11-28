/*
 * Google Disk: přihlášení (Google Identity Services) a čtení/zápis jednoho souboru
 * přes Drive API v3. Žádná logika synchronizace – ta je v sync.js.
 *
 * Oprávnění drive.file: aplikace vidí jen soubory, které uživatel s aplikací vytvořil nebo
 * v ní vybral ve výběru souborů Google (Picker) – tak se otevře soubor sdílený jiným účtem.
 * Soubor je soukromý ve vašem Disku; přístupový token platí hodinu a drží se jen v této kartě
 * prohlížeče (sessionStorage).
 */
(function (root) {
  'use strict';
  const SCOPE = 'https://www.googleapis.com/auth/drive.file';
  const API = 'https://www.googleapis.com/drive/v3';
  const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
  const GIS_SRC = 'https://accounts.google.com/gsi/client';
  const GAPI_SRC = 'https://apis.google.com/js/api.js';
  const TOKEN_KEY = 'rozpis.gtoken.v1';
  const FIELDS = 'id,name,version,modifiedTime,webViewLink,trashed,ownedByMe,owners(emailAddress,displayName),capabilities(canEdit)';
  const TAG = "appProperties has { key='rozpis' and value='data' }";

  const cfg = () => root.ROZPIS_CONFIG || {};
  let tokenClient = null, pending = null, token = null, readyPromise = null;

  /** Online verze (http/https) s vyplněným Client ID. */
  function supported() {
    return typeof location !== 'undefined' && /^https?:$/.test(location.protocol) && !!cfg().googleClientId;
  }

  // ------------------------------------------------------------------ token
  function loadToken() {
    try { const t = JSON.parse(sessionStorage.getItem(TOKEN_KEY) || 'null'); if (t && t.exp > Date.now()) token = t; } catch (e) { /* nic */ }
  }
  function setToken(access, expiresIn) {
    token = { t: access, exp: Date.now() + (Number(expiresIn) || 3600) * 1000 };
    try { sessionStorage.setItem(TOKEN_KEY, JSON.stringify(token)); } catch (e) { /* nic */ }
  }
  function clearToken() {
    token = null;
    try { sessionStorage.removeItem(TOKEN_KEY); } catch (e) { /* nic */ }
  }
  /** Zbývající platnost tokenu v ms (0 = žádný). */
  function tokenLeft() { return token ? Math.max(0, token.exp - Date.now()) : 0; }
  function hasToken() { return tokenLeft() > 60000; }

  // ------------------------------------------------------------- přihlášení
  /** Načte knihovnu Google pro přihlášení (jednou). */
  function ready() {
    if (!supported()) return Promise.reject(new Error('Google Disk není nastaven'));
    if (readyPromise) return readyPromise;
    readyPromise = new Promise((resolve, reject) => {
      const init = () => {
        try {
          tokenClient = root.google.accounts.oauth2.initTokenClient({
            client_id: cfg().googleClientId,
            scope: SCOPE,
            callback: resp => {
              const p = pending; pending = null;
              if (!p) return;
              if (!resp || resp.error) return p.reject(new Error(resp && (resp.error_description || resp.error) || 'přihlášení se nezdařilo'));
              if (!root.google.accounts.oauth2.hasGrantedAllScopes(resp, SCOPE)) return p.reject(new Error('nebyl povolen přístup k souborům na Google Disku'));
              setToken(resp.access_token, resp.expires_in);
              p.resolve();
            },
            error_callback: err => {
              const p = pending; pending = null;
              if (!p) return;
              const type = err && err.type;
              p.reject(Object.assign(new Error(
                type === 'popup_closed' ? 'okno přihlášení bylo zavřeno'
                  : type === 'popup_failed_to_open' ? 'prohlížeč zablokoval okno přihlášení (povolte vyskakovací okna)'
                    : (err && err.message) || 'přihlášení se nezdařilo'), { popup: type }));
            },
          });
          resolve();
        } catch (e) { reject(e); }
      };
      if (root.google && root.google.accounts && root.google.accounts.oauth2) return init();
      const s = document.createElement('script');
      s.src = GIS_SRC; s.async = true;
      s.onload = init;
      s.onerror = () => { readyPromise = null; reject(new Error('nelze načíst přihlášení Google (jste připojeni k internetu?)')); };
      document.head.append(s);
    });
    return readyPromise;
  }
  function isReady() { return !!tokenClient; }

  /**
   * Otevře okno přihlášení Google. Musí se volat přímo z kliknutí, jinak ho
   * prohlížeč zablokuje. S již uděleným souhlasem se okno samo hned zavře.
   */
  function signIn(hint) {
    if (!tokenClient) return Promise.reject(new Error('přihlášení Google se ještě načítá, zkuste to za chvíli'));
    if (pending) { pending.reject(new Error('přerušeno')); pending = null; }
    return new Promise((resolve, reject) => {
      pending = { resolve, reject };
      const opt = { prompt: '' };
      if (hint) opt.login_hint = hint;
      tokenClient.requestAccessToken(opt);
    });
  }
  function signingIn() { return !!pending; }

  function signOut() {
    const t = token && token.t;
    clearToken();
    try { if (t && root.google) root.google.accounts.oauth2.revoke(t, () => {}); } catch (e) { /* nic */ }
  }

  // ---------------------------------------------------------------- Drive API
  function authError() { return Object.assign(new Error('přihlášení ke Google Disku vypršelo'), { auth: true }); }

  async function call(method, url, body, type) {
    if (!hasToken()) throw authError();
    const headers = { Authorization: 'Bearer ' + token.t };
    if (type) headers['Content-Type'] = type;
    let r;
    try { r = await fetch(url, { method, headers, body, cache: 'no-store' }); } catch (e) { throw new Error('Google Disk není dostupný (' + e.message + ')'); }
    if (r.status === 401) { clearToken(); throw authError(); }
    if (r.status === 404) return null;
    if (!r.ok) {
      let msg = '';
      try { const j = await r.json(); msg = j.error && j.error.message || ''; } catch (e) { /* nic */ }
      throw Object.assign(new Error('Google Disk odpověděl chybou ' + r.status + (msg ? ': ' + msg : '')), { status: r.status });
    }
    return r;
  }
  const json = async r => r && r.json();

  /** Účet, ke kterému je aplikace připojena: { email, name }. */
  async function user() {
    const j = await json(await call('GET', API + '/about?fields=user(emailAddress,displayName)'));
    return j && j.user ? { email: j.user.emailAddress || '', name: j.user.displayName || '' } : null;
  }
  /** Nejnovější vlastní datový soubor aplikace na Disku (nebo null). */
  async function find() {
    const q = new URLSearchParams({ q: TAG + " and 'me' in owners and trashed = false", orderBy: 'modifiedTime desc', pageSize: '10', spaces: 'drive', fields: 'files(' + FIELDS + ')' });
    const j = await json(await call('GET', API + '/files?' + q));
    return (j && j.files && j.files[0]) || null;
  }
  async function meta(id) { return json(await call('GET', API + '/files/' + encodeURIComponent(id) + '?fields=' + FIELDS)); }
  async function read(id) {
    const r = await call('GET', API + '/files/' + encodeURIComponent(id) + '?alt=media');
    return r ? r.text() : null;
  }
  // Jednoduché nahrání (multipart / media) zvládne soubor do 5 MB – data aplikace mají
  // řádově desítky kB na měsíc, takže to stačí na roky. Pak by bylo potřeba „resumable“ nahrávání.
  async function create(text) {
    const boundary = 'rozpis' + Math.random().toString(36).slice(2);
    const metaJson = JSON.stringify({ name: cfg().driveFileName || 'Rozpis – data.json', mimeType: 'application/json', appProperties: { rozpis: 'data' } });
    const body = new Blob([
      '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + metaJson + '\r\n',
      '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n', text, '\r\n--' + boundary + '--',
    ]);
    return json(await call('POST', UPLOAD + '?uploadType=multipart&fields=' + FIELDS, body, 'multipart/related; boundary=' + boundary));
  }
  async function update(id, text) {
    return json(await call('PATCH', UPLOAD + '/' + encodeURIComponent(id) + '?uploadType=media&fields=' + FIELDS, text, 'application/json; charset=UTF-8'));
  }

  // ------------------------------------------------- výběr sdíleného souboru
  /** Výběr souborů Google potřebuje klíč API (config.js → googleApiKey). */
  function pickerSupported() { return supported() && !!cfg().googleApiKey; }
  /** Číslo projektu Google Cloud = začátek Client ID („674730267302-…“). */
  function appId() { return String(cfg().googleAppId || String(cfg().googleClientId).split('-')[0]); }
  let pickerPromise = null;
  function loadPicker() {
    if (root.google && root.google.picker) return Promise.resolve();
    if (!pickerPromise) {
      pickerPromise = new Promise((resolve, reject) => {
        const fail = () => { pickerPromise = null; reject(new Error('nelze načíst výběr souborů Google')); };
        const load = () => root.gapi.load('picker', { callback: resolve, onerror: fail });
        if (root.gapi && root.gapi.load) return load();
        const s = document.createElement('script');
        s.src = GAPI_SRC; s.async = true;
        s.onload = load;
        s.onerror = fail;
        document.head.append(s);
      });
    }
    return pickerPromise;
  }
  /**
   * Okno Google pro výběr souboru, který s uživatelem sdílí jiný účet. Výběr zároveň
   * aplikaci k souboru povolí. Vrací { id, name }, nebo null, když uživatel okno zavře.
   */
  async function pickShared() {
    if (!pickerSupported()) throw new Error('výběr sdíleného souboru není nastaven (chybí klíč API v src/config.js)');
    await loadPicker();
    if (!hasToken()) throw authError();
    const P = root.google.picker;
    return new Promise(resolve => {
      const view = new P.DocsView(P.ViewId.DOCS)
        .setMimeTypes('application/json')
        .setOwnedByMe(false)
        .setMode(P.DocsViewMode.LIST);
      new P.PickerBuilder()
        .addView(view)
        .setOAuthToken(token.t)
        .setDeveloperKey(cfg().googleApiKey)
        .setAppId(appId())
        .setLocale('cs')
        .setTitle('Vyberte soubor „' + (cfg().driveFileName || 'Rozpis – data.json') + '“, který s vámi někdo sdílí')
        .setCallback(d => {
          const action = d[P.Response.ACTION];
          if (action === P.Action.PICKED) {
            const doc = d[P.Response.DOCUMENTS][0];
            resolve({ id: doc[P.Document.ID], name: doc[P.Document.NAME] });
          } else if (action === P.Action.CANCEL) resolve(null);
        })
        .build()
        .setVisible(true);
    });
  }

  loadToken();
  root.RozpisDrive = {
    supported, ready, isReady, signIn, signingIn, signOut, hasToken, tokenLeft,
    user, find, meta, read, create, update, pickerSupported, pickShared,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
