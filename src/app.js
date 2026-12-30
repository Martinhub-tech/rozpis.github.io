/*
 * Rozpis služeb a denního provozu – uživatelské rozhraní.
 * Logika (kontroly, návrh, texty) je v core.js; zde je jen obsluha obrazovek,
 * načítání/ukládání souborů a export.
 */
(function () {
  'use strict';
  const C = window.RozpisCore;
  if (!C) { document.body.textContent = 'Chyba: nenačetlo se jádro aplikace (core.js).'; return; }

  // =================================================================== úložiště
  const KEY_SETTINGS = 'rozpis.settings.v1';
  const KEY_UI = 'rozpis.ui.v1';
  const KEY_MONTH = 'rozpis.month.';
  let storageWarned = false;

  function lsGet(k) {
    try { const s = localStorage.getItem(k); return s ? JSON.parse(s) : null; } catch (e) { return null; }
  }
  function lsSet(k, v) {
    try {
      const s = JSON.stringify(v);
      if (localStorage.getItem(k) === s) return true;
      localStorage.setItem(k, s);
      dataTouched(k);
      return true;
    } catch (e) {
      if (!storageWarned) {
        storageWarned = true;
        toast('Data nelze uložit do prohlížeče (' + e.message + '). Ukládejte zálohu do souboru (Nastavení).', 'error', 9000);
      }
      return false;
    }
  }
  function lsDel(k) {
    try { if (localStorage.getItem(k) == null) return; localStorage.removeItem(k); dataTouched(k); } catch (e) { /* nic */ }
  }
  function lsKeys() {
    try { const out = []; for (let i = 0; i < localStorage.length; i++) out.push(localStorage.key(i)); return out; } catch (e) { return []; }
  }

  // Google Disk (sync.js): data = klíč „settings“ + klíče měsíců „2026-12“; stav UI se nesynchronizuje
  const Drive = window.RozpisDrive, Sync = window.RozpisSync;
  let sync = null;
  function dataKey(k) { return k === KEY_SETTINGS ? 'settings' : String(k).indexOf(KEY_MONTH) === 0 ? k.slice(KEY_MONTH.length) : null; }
  function storageKey(dk) { return dk === 'settings' ? KEY_SETTINGS : KEY_MONTH + dk; }
  function dataTouched(k) { const dk = dataKey(k); if (dk && sync) sync.touched(dk); }

  // ======================================================================= stav
  const today = new Date();
  const defMonth = C.nextMonth(today.getFullYear(), today.getMonth() + 1);
  const uiSaved = lsGet(KEY_UI) || {};
  // první spuštění v tomto prohlížeči → nabídnout načtení zálohy
  const firstRun = lsGet(KEY_SETTINGS) == null && !lsKeys().some(k => k.indexOf(KEY_MONTH) === 0);
  const state = {
    S: C.normalizeSettings(lsGet(KEY_SETTINGS) || C.defaultSettings()),
    tab: uiSaved.tab || 'abs',
    M: null,
    wb: null, wbName: '', wbSheets: [],
    oddShowAll: false,
    navMini: !!uiSaved.navMini,
    // export a tisk: skryté sloupce (klíče) a orientace stránky; pamatuje se jen v tomto prohlížeči
    exp: {
      hide: Array.isArray(uiSaved.exp && uiSaved.exp.hide) ? uiSaved.exp.hide.slice() : [],
      orient: (uiSaved.exp && uiSaved.exp.orient) || 'auto',
    },
  };
  state.M = loadMonth(uiSaved.y || defMonth.y, uiSaved.m || defMonth.m);

  function loadMonth(y, m) {
    const M = Object.assign(C.newMonth(y, m), lsGet(KEY_MONTH + C.monthKey(y, m)) || {});
    M.year = y; M.month = m;
    if (!M.prevLast || (!M.prevLast.ST && !M.prevLast.ML)) {
      const p = C.prevMonth(y, m);
      const P = lsGet(KEY_MONTH + C.monthKey(p.y, p.m));
      const last = P && P.services && P.services[C.daysInMonth(p.y, p.m)];
      if (last) M.prevLast = { ST: last.ST || null, ML: last.ML || null, auto: true };
    }
    return M;
  }

  let saveTimer = null;
  function save() { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 200); }
  function saveNow() {
    clearTimeout(saveTimer);
    lsSet(KEY_SETTINGS, state.S);
    lsSet(KEY_MONTH + C.monthKey(state.M.year, state.M.month), state.M);
    lsSet(KEY_UI, { y: state.M.year, m: state.M.month, tab: state.tab, navMini: state.navMini, exp: state.exp });
  }
  window.addEventListener('beforeunload', e => {
    saveNow();
    // změny, které se ještě nenahrály na Google Disk → prohlížeč se zeptá, zda opravdu odejít
    if (sync && sync.unsaved()) { e.preventDefault(); e.returnValue = ''; }
  });
  window.addEventListener('pagehide', saveNow);

  function ctx() { return C.makeContext(state.S, state.M); }

  // ====================================================================== DOM
  const $ = sel => document.querySelector(sel);
  function h(tag, attrs) {
    const el = document.createElement(tag);
    if (attrs) {
      for (const k in attrs) {
        const v = attrs[k];
        if (v == null || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
        else if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
        else if (k === 'value' && (tag === 'input' || tag === 'textarea')) el.value = v;
        else if (k === 'checked') el.checked = !!v;
        else if (v === true) el.setAttribute(k, '');
        else el.setAttribute(k, v);
      }
    }
    for (let i = 2; i < arguments.length; i++) append(el, arguments[i]);
    return el;
  }
  function append(el, kid) {
    if (kid == null || kid === false) return;
    if (Array.isArray(kid)) { kid.forEach(k => append(el, k)); return; }
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  function card(title, ...kids) { return h('section', { class: 'card' }, title ? h('h2', null, title) : null, kids); }
  function btn(label, onclick, cls, title, ic) { return h('button', { type: 'button', class: 'btn ' + (cls || ''), onclick, title }, ic ? icon(ic) : null, label); }

  // ikony (vlastní jednoduché obrysy 24×24, kreslí se barvou textu)
  const ICONS = {
    abs: '<rect x="3" y="4.5" width="18" height="16" rx="2.5"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4M9.8 13.2l4.4 4.4M14.2 13.2l-4.4 4.4"/>',
    svc: '<path d="M20 14.6A8.2 8.2 0 0 1 9.4 4 8.2 8.2 0 1 0 20 14.6z"/>',
    roster: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M3 9h18M3 14.5h18M9 4v16M15 4v16"/>',
    stats: '<path d="M4 20h16M7 16.5v-5M12 16.5V6.5M17 16.5v-8"/>',
    settings: '<path d="M4 6h8.5M17.5 6H20M4 12h2.5M11.5 12H20M4 18h10.5M19.5 18h.5"/><circle cx="15" cy="6" r="2.2"/><circle cx="9" cy="12" r="2.2"/><circle cx="17" cy="18" r="2.2"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.4a2.5 2.5 0 1 1 3.6 2.3c-.7.4-1.2 1-1.2 1.8v.5M12 17.2v.1"/>',
    download: '<path d="M12 4v11M7.5 10.5l4.5 4.5 4.5-4.5M5 20h14"/>',
    upload: '<path d="M12 15V4M7.5 8.5L12 4l4.5 4.5M5 20h14"/>',
    left: '<path d="M14.5 6l-6 6 6 6"/>',
    right: '<path d="M9.5 6l6 6-6 6"/>',
    panel: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M9 4v16M15.5 10l-2 2 2 2"/>',
    sparkles: '<path d="M11 3.5l1.7 4.6 4.6 1.7-4.6 1.7L11 16.1l-1.7-4.6-4.6-1.7 4.6-1.7z"/><path d="M18.5 14.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z"/>',
    shuffle: '<path d="M3 7h3.2c2 0 3.2.9 4.2 2.7l2.6 4.6c1 1.8 2.2 2.7 4.2 2.7H21M3 17h3.2c1.4 0 2.4-.4 3.2-1.3M14.6 8.3c.8-.9 1.8-1.3 3.2-1.3H21M18 4l3 3-3 3M18 14l3 3-3 3"/>',
    eraser: '<path d="M7.5 20.5H20M5.4 14.6l8.9-8.9a2 2 0 0 1 2.8 0l2.2 2.2a2 2 0 0 1 0 2.8L11.6 18.4l-2 2H8.2l-2.8-2.8a2 2 0 0 1 0-3zM9.4 10.6l5 5"/>',
    trash: '<path d="M4 7h16M10 11v5.5M14 11v5.5M6 7l.9 12.1A2 2 0 0 0 8.9 21h6.2a2 2 0 0 0 2-1.9L18 7M9 7V4.5c0-.8.7-1.5 1.5-1.5h3c.8 0 1.5.7 1.5 1.5V7"/>',
    sheet: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M8.5 12.5h7M8.5 16.2h7M12 11v7.5"/>',
    printer: '<path d="M7 9V3.5h10V9M7 17.5H5a2 2 0 0 1-2-2V11a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4.5a2 2 0 0 1-2 2h-2"/><rect x="7" y="14" width="10" height="7" rx="1.2"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    ok: '<circle cx="12" cy="12" r="9"/><path d="M8 12.3l2.8 2.8 5.4-5.5"/>',
    alert: '<path d="M10.3 4.3L2.7 17.5a2 2 0 0 0 1.7 3h15.2a2 2 0 0 0 1.7-3L13.7 4.3a2 2 0 0 0-3.4 0zM12 9.5v4.5M12 17.2v.1"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.8v.1"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M12 11.5v6M9.2 14.7L12 17.5l2.8-2.8"/>',
    link: '<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1"/>',
    clipboard: '<rect x="5" y="4.5" width="14" height="16.5" rx="2"/><path d="M9 4.5V3.8c0-.4.4-.8.8-.8h4.4c.4 0 .8.4.8.8v.7M9 11h6M9 15h4"/>',
    wand: '<path d="M4 20L15.5 8.5M13.5 6.5l2-2 4 4-2 2M8 3v3M6.5 4.5h3M19 14v3M17.5 15.5h3"/>',
    lock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3M12 14.5v2.5"/>',
    unlock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 7.7-1.5M12 14.5v2.5"/>',
    cloud: '<path d="M7.5 19h9.8a4.2 4.2 0 0 0 .6-8.4A6 6 0 0 0 6.3 9.3 4.9 4.9 0 0 0 7.5 19z"/>',
    cloudOk: '<path d="M7.5 19h9.8a4.2 4.2 0 0 0 .6-8.4A6 6 0 0 0 6.3 9.3 4.9 4.9 0 0 0 7.5 19z"/><path d="M9.3 14.2l2 2 3.6-3.7"/>',
    cloudUp: '<path d="M7.5 19h9.8a4.2 4.2 0 0 0 .6-8.4A6 6 0 0 0 6.3 9.3 4.9 4.9 0 0 0 7.5 19z"/><path d="M12 16.6v-5M9.8 13.6l2.2-2.2 2.2 2.2"/>',
    cloudOff: '<path d="M7.5 19h9.8a4.2 4.2 0 0 0 .6-8.4A6 6 0 0 0 6.3 9.3 4.9 4.9 0 0 0 7.5 19z"/><path d="M4 4l16 16"/>',
    cloudAlert: '<path d="M7.5 19h9.8a4.2 4.2 0 0 0 .6-8.4A6 6 0 0 0 6.3 9.3 4.9 4.9 0 0 0 7.5 19z"/><path d="M12 11.2v2.8M12 16.4v.1"/>',
  };
  function icon(name) {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('class', 'ico');
    s.setAttribute('aria-hidden', 'true');
    s.innerHTML = ICONS[name] || '';
    return s;
  }
  function selectEl(options, value, onchange, placeholder) {
    const s = h('select', { onchange: e => onchange(e.target.value) });
    if (placeholder != null) s.append(h('option', { value: '' }, placeholder));
    for (const o of options) s.append(h('option', { value: o.value }, o.label));
    s.value = value == null ? '' : value;
    return s;
  }
  function addGroup(sel, label, items) {
    if (!items.length) return;
    const g = h('optgroup', { label });
    for (const it of items) g.append(h('option', { value: it.value }, it.label));
    sel.append(g);
  }
  function plural(n, one, few, many) { return n === 1 ? one : (n >= 2 && n <= 4 ? few : many); }
  function fmtDateTime(iso) {
    try { return new Date(iso).toLocaleString('cs-CZ', { day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch (e) { return iso; }
  }
  function dayTitle(cd) { return cd.dowName + ' ' + cd.day + '. ' + state.M.month + '.'; }

  function toast(msg, kind, ms) {
    const t = h('div', { class: 'toast ' + (kind || ''), role: 'status' },
      icon(kind === 'error' || kind === 'warn' ? 'alert' : kind === 'ok' ? 'ok' : 'info'), h('span', null, msg));
    $('#toasts').append(t);
    // nejvýš 4 najednou – starší zmizí
    const all = $('#toasts').children;
    while (all.length > 4) all[0].remove();
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 250); }, ms || (kind === 'error' ? 7000 : 3500));
  }

  function downloadBlob(blob, name) {
    const a = h('a', { href: URL.createObjectURL(blob), download: name });
    document.body.append(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }

  // ==================================================================== dialog
  function openDialog(title, body, buttons) {
    const dlg = $('#dlg');
    // dialog se zavře před akcí, aby akce mohla otevřít další dialog (např. hlášení problémů)
    const actions = (buttons || [{ label: 'Zavřít' }]).filter(Boolean).map(b => h('button', {
      type: 'button', class: b.primary ? 'primary' : '', title: b.title,
      onclick: () => { dlg.close(); if (b.onclick) b.onclick(); },
    }, b.label));
    dlg.replaceChildren(h('div', { class: 'dlg' }, h('h3', null, title), h('div', { class: 'dlg-body' }, body), h('div', { class: 'dlg-actions' }, actions)));
    dlg.showModal();
  }
  function messageDialog(title, lines) {
    openDialog(title, h('ul', { class: 'msglist' }, lines.map(l => h('li', null, l))));
  }
  function field(label, control) { return h('label', { class: 'field' }, h('span', null, label), control); }

  // ===================================================================== render
  // step = krok měsíčního postupu (1–3); sub = podtitul v záhlaví stránky
  const TABS = [
    { id: 'abs', label: 'Nepřítomnosti', step: 1, icon: 'abs', sub: 'Dovolené, stáže a další absence z tabulky nepřítomností' },
    { id: 'svc', label: 'Služby', step: 2, icon: 'svc', sub: 'Služba starší a mladší na každý den měsíce' },
    { id: 'roster', label: 'Rozpis', step: 3, icon: 'roster', sub: 'Denní provoz – Konz, JIP, ambulance a oddělení' },
    { id: 'stats', label: 'Přehled', icon: 'stats', sub: 'Kolik služeb a pozic má který lékař' },
    { id: 'settings', label: 'Nastavení', icon: 'settings', sub: 'Pozice, zaměstnanci, kompetence, ambulance a záloha' },
    { id: 'help', label: 'Nápověda', icon: 'help', sub: 'Postup a pravidla, která aplikace hlídá' },
  ];

  function setTab(id) { state.tab = id; save(); render(); window.scrollTo(0, 0); }

  let renderedTab = null;
  function render() {
    const c = ctx();
    const problems = C.checkMonth(c);
    const M = state.M;
    const nErr = problems.filter(p => p.sev === 'error').length, nWarn = problems.length - nErr;
    const started = Object.values(M.services).some(s => s && (s.ST || s.ML)) || Object.keys(M.assign || {}).length > 0;
    const svcDone = c.cal.every(cd => M.services[cd.day] && M.services[cd.day].ST && M.services[cd.day].ML);
    const stepDone = { abs: !!M.sheet, svc: svcDone, roster: Object.keys(M.assign || {}).length > 0 && !nErr };
    const tab = TABS.find(t => t.id === state.tab) || TABS[0];

    $('#monthLabel').textContent = C.monthTitle(M.year, M.month);
    $('#pageTitle').textContent = tab.label;
    $('#pageSub').textContent = tab.sub;
    document.title = tab.label + ' · ' + C.monthTitle(M.year, M.month) + ' – Rozpis služeb';
    const nav = [h('div', { class: 'nav-group' }, 'Postup měsíce')];
    for (const t of TABS) {
      if (t.id === 'stats') nav.push(h('div', { class: 'nav-group' }, 'Další'));
      nav.push(h('button', {
        type: 'button', class: 'nav-item' + (state.tab === t.id ? ' active' : ''), title: t.label,
        'aria-current': state.tab === t.id ? 'page' : null, onclick: () => setTab(t.id),
      }, icon(t.icon), h('span', { class: 'nav-label' }, t.label),
      t.id === 'roster' && nErr ? h('span', { class: 'badge bad', title: nErr + ' ' + plural(nErr, 'chyba', 'chyby', 'chyb') }, String(nErr))
        : t.step ? h('span', { class: 'step' + (stepDone[t.id] ? ' done' : ''), title: stepDone[t.id] ? 'Hotovo' : 'Krok ' + t.step }, stepDone[t.id] ? icon('check') : String(t.step))
          : null));
    }
    $('#tabs').replaceChildren(...nav);
    // akce stránky v záhlaví (výstupy rozpisu)
    $('#pageActions').replaceChildren(...(state.tab === 'roster' ? [
      btn('Export do Excelu', () => openExport('xlsx'), 'soft', 'Vybrat sloupce a stáhnout rozpis jako soubor .xlsx', 'sheet'),
      btn('Tisk / PDF', () => openExport('pdf'), '', 'Vybrat sloupce a vytisknout rozpis na A4 nebo ho uložit jako PDF', 'printer'),
    ] : []));
    $('#status').replaceChildren(started ? h('button', {
      type: 'button', class: 'pill ' + (nErr ? 'bad' : nWarn ? 'meh' : 'good'), title: 'Kontrola pravidel – zobrazit v rozpisu',
      onclick: () => setTab('roster'),
    }, icon(nErr || nWarn ? 'alert' : 'ok'), nErr ? nErr + ' ' + plural(nErr, 'chyba', 'chyby', 'chyb') : 'bez chyb', nWarn ? ' · ' + nWarn + ' upozornění' : '')
      : h('span', { class: 'pill neutral', title: 'Zadejte služby (krok 2) a navrhněte rozpis (krok 3)' }, icon('info'), 'rozpis zatím prázdný'));

    const views = { abs: viewAbsences, svc: viewServices, roster: viewRoster, stats: viewStats, settings: viewSettings, help: viewHelp };
    const main = $('#main');
    // tabulky se posouvají uvnitř svého rámečku – po překreslení vrátit pozici
    const keep = renderedTab === state.tab ? Array.from(main.querySelectorAll('.scroll'), s => [s.scrollTop, s.scrollLeft]) : [];
    const y = window.scrollY;
    main.replaceChildren((views[state.tab] || viewAbsences)(c, problems));
    main.querySelectorAll('.scroll').forEach((s, i) => { if (keep[i]) { s.scrollTop = keep[i][0]; s.scrollLeft = keep[i][1]; } });
    window.scrollTo(0, y);
    renderedTab = state.tab;
  }

  // postranní panel: ikony + zúžení (pamatuje se v prohlížeči)
  // na úzké obrazovce (pod 1100 px) je panel zúžený vždy
  const narrow = window.matchMedia ? window.matchMedia('(max-width: 1100px)') : { matches: false };
  function applyNav() {
    document.body.classList.toggle('nav-mini', !!state.navMini || narrow.matches);
    document.body.classList.toggle('nav-forced', narrow.matches);
  }
  if (narrow.addEventListener) narrow.addEventListener('change', applyNav);
  $('.brand-mark').append(icon('roster'));
  $('#saveBackup').append(icon('download'), h('span', { class: 'nav-label' }, 'Uložit zálohu'));
  $('#loadBackup').append(icon('upload'), h('span', { class: 'nav-label' }, 'Načíst zálohu'));
  $('#navToggle').append(icon('panel'), h('span', { class: 'nav-label' }, 'Zúžit panel'));
  $('#navToggle').addEventListener('click', () => { state.navMini = !state.navMini; applyNav(); save(); });
  $('#prevMonth').append(icon('left'));
  $('#nextMonth').append(icon('right'));
  applyNav();

  function changeMonth(delta) {
    saveNow();
    const t = delta < 0 ? C.prevMonth(state.M.year, state.M.month) : C.nextMonth(state.M.year, state.M.month);
    state.M = loadMonth(t.y, t.m);
    if (state.wb && !state.M.sheet) applyWorkbook(true);
    save();
    render();
  }
  $('#prevMonth').addEventListener('click', () => changeMonth(-1));
  $('#nextMonth').addEventListener('click', () => changeMonth(1));
  $('#saveBackup').addEventListener('click', () => exportBackup(true));
  $('#loadBackup').addEventListener('click', () => pickBackup());
  // soubor upuštěný kamkoli do okna: .json = záloha, .xlsx = nepřítomnosti
  // (bez toho by ho prohlížeč „otevřel“ místo aplikace)
  window.addEventListener('dragover', e => e.preventDefault());
  window.addEventListener('drop', e => {
    e.preventDefault();
    const f = e.dataTransfer && e.dataTransfer.files[0];
    if (f) openFile(f);
  });

  const backupInput = h('input', {
    type: 'file', accept: '.json,application/json', style: { display: 'none' },
    onchange: e => { const f = e.target.files[0]; if (f) importBackup(f); e.target.value = ''; },
  });
  document.body.append(backupInput);
  function pickBackup() { backupInput.click(); }

  function openFile(f) {
    const n = f.name.toLowerCase();
    if (n.endsWith('.json')) return importBackup(f);
    if (n.endsWith('.xlsx')) { if (state.tab !== 'abs') setTab('abs'); return loadWorkbookFile(f); }
    else toast('Soubor „' + f.name + '“ neznám. Přetáhněte zálohu (.json) nebo tabulku nepřítomností (.xlsx).', 'warn', 6000);
  }

  function welcome() {
    const drive = Drive && Drive.supported();
    openDialog('Vítejte v aplikaci Rozpis', [
      h('p', null, 'V tomto prohlížeči zatím nejsou žádná data.'),
      drive ? h('p', null, 'Ukládáte data na Google Disk (nebo chcete začít)? Připojte ho – nastavení i rozpracované měsíce se načtou a dál se budou ukládat automaticky do souboru „' + cfgFileName() + '“ na vašem Disku.') : null,
      h('p', null, 'Máte zálohu (soubor .json z tlačítka „Uložit zálohu“)? Načtěte ji. Obnoví nastavení (zaměstnance, kompetence, ambulance) i rozpracované měsíce.'),
      h('p', { class: 'muted' }, 'Bez zálohy začnete s ukázkovým nastavením a upravíte ho v záložce Nastavení. Zálohu lze načíst kdykoli tlačítkem „Načíst zálohu“ vlevo dole nebo přetažením souboru .json do okna.'),
    ], [
      drive ? { label: 'Připojit Google Disk', primary: true, onclick: connectDrive } : null,
      drive && Drive.pickerSupported() ? { label: 'Otevřít sdílený rozpis…', title: 'Rozpis, který s vámi sdílí jiný účet Google', onclick: connectSharedDrive } : null,
      { label: 'Načíst zálohu ze souboru…', primary: !drive, onclick: pickBackup },
      { label: 'Začít s ukázkovým nastavením' },
    ]);
  }

  // ============================================================ Google Disk
  // Přihlášení a přenos: drive.js, slučování změn: sync.js. Zde jen napojení na aplikaci.
  function cfgFileName() { return (window.ROZPIS_CONFIG || {}).driveFileName || 'Rozpis – data.json'; }
  function monthHasData(M) {
    if (!M) return false;
    if (M.sheet || M.jipJunior) return true;
    if (Object.values(M.services || {}).some(s => s && (s.ST || s.ML))) return true;
    return ['assign', 'notes', 'absOverrides', 'dayOverrides'].some(f => M[f] && Object.keys(M[f]).length > 0);
  }
  function keyTitle(k) {
    if (k === 'settings') return 'nastavení';
    const m = /^(\d{4})-(\d{2})$/.exec(k);
    return m ? C.monthTitle(+m[1], +m[2]) : k;
  }
  function askConflicts(list) {
    return new Promise(resolve => {
      let done = false;
      const finish = v => { if (!done) { done = true; resolve(v); } };
      openDialog('Změny na dvou místech', [
        h('p', null, 'Tyto údaje se mezitím změnily na Google Disku (na jiném zařízení) i zde v prohlížeči:'),
        h('ul', { class: 'msglist' }, list.map(c => h('li', null, h('b', null, keyTitle(c.key).replace(/^./, s => s.toUpperCase())),
          ' – na Disku ' + (c.remoteTime ? fmtDateTime(c.remoteTime) : 'dříve') + ', zde ' + (c.localTime ? fmtDateTime(c.localTime) : 'dříve')))),
        h('p', null, 'Kterou verzi ponechat? Druhá se přepíše.'),
        h('p', { class: 'muted' }, 'Přepsaná verze z Disku zůstane v historii souboru (na Disku: soubor → Spravovat verze). Před volbou „z tohoto zařízení“ si můžete stáhnout zálohu.'),
      ], [
        { label: 'Ponechat verzi z Google Disku', primary: true, onclick: () => finish('remote') },
        { label: 'Ponechat verzi z tohoto zařízení', onclick: () => finish('local') },
        { label: 'Rozhodnout později', onclick: () => finish(null) },
      ]);
      $('#dlg').addEventListener('close', () => setTimeout(() => finish(null), 0), { once: true });
    });
  }

  let sessionConnected = false, lastErrToast = '', lastState = '';
  if (Drive && Sync && Drive.supported()) {
    sync = Sync.create({
      drive: Drive,
      store: {
        keys: () => lsKeys().map(dataKey).filter(Boolean),
        get: dk => lsGet(storageKey(dk)),
        set: (dk, v) => {
          try { if (v == null) localStorage.removeItem(storageKey(dk)); else localStorage.setItem(storageKey(dk), JSON.stringify(v)); }
          catch (e) { toast('Data z Google Disku nelze uložit do prohlížeče (' + e.message + ').', 'error', 9000); }
        },
      },
      kv: { get: lsGet, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* nic */ } } },
      meaningful: (k, v) => k === 'settings' ? JSON.stringify(v) !== JSON.stringify(C.defaultSettings()) : monthHasData(v),
      flush: saveNow,
      applied: (keys, how) => {
        if (keys.indexOf('settings') >= 0) state.S = C.normalizeSettings(lsGet(KEY_SETTINGS) || C.defaultSettings());
        state.M = loadMonth(state.M.year, state.M.month);
        render();
        if (how && how.reverted) toast('Rozpis je s vámi sdílený jen ke čtení – změny se neuloží, platí verze z Google Disku.', 'warn', 7000);
        else toast('Načteno z Google Disku: ' + keys.map(keyTitle).join(', '), 'ok', 4500);
      },
      askConflicts,
      busy: () => $('#dlg').open,
      status: cloudStatus,
    });
  }

  const CLOUD_UI = {
    off: { ic: 'cloud', label: 'Google Disk', cls: '', title: 'Připojit Google Disk – data se budou ukládat online a budou na všech vašich zařízeních' },
    auth: { ic: 'cloudOff', label: 'Připojit Disk', cls: 'warn', title: 'Nepřipojeno ke Google Disku – změny se ukládají jen v prohlížeči. Kliknutím se připojíte.' },
    pending: { ic: 'cloudUp', label: 'Ukládám…', cls: '', title: 'Změny se za chvíli uloží na Google Disk' },
    sync: { ic: 'cloudUp', label: 'Ukládám…', cls: 'busy', title: 'Probíhá synchronizace s Google Diskem' },
    ok: { ic: 'cloudOk', label: 'Uloženo na Disku', cls: 'ok', title: '' },
    conflict: { ic: 'cloudAlert', label: 'Vyřešit rozdíly', cls: 'warn', title: 'Data se změnila na Disku i zde – kliknutím vyberete, kterou verzi ponechat' },
    error: { ic: 'cloudAlert', label: 'Chyba Disku', cls: 'err', title: '' },
  };
  function cloudStatus(i) {
    const b = $('#cloudBtn');
    if (b) {
      const u = CLOUD_UI[i.state] || CLOUD_UI.off;
      b.hidden = false;
      b.className = 'side-btn cloud ' + u.cls;
      const shared = i.shared ? 'Sdílený rozpis' + (i.owner ? ' od ' + i.owner : '') + (i.readOnly ? ' – jen ke čtení' : '') : '';
      b.title = i.state === 'ok' ? (shared ? shared + '. Kliknutím načtete nejnovější verzi.'
        : 'Uloženo na Google Disku' + (i.email ? ' (' + i.email + ')' : '') + (i.lastSync ? ', ' + fmtDateTime(i.lastSync) : '') + '. Kliknutím načtete změny z jiných zařízení.')
        : i.state === 'error' ? 'Chyba Google Disku: ' + i.error + ' Kliknutím zkusíte znovu.' : u.title;
      const label = i.state === 'ok' && i.readOnly ? 'Jen ke čtení' : i.state === 'ok' && i.shared ? 'Sdílený rozpis' : u.label;
      b.replaceChildren(icon(i.state === 'ok' && i.readOnly ? 'cloud' : u.ic), h('span', { class: 'nav-label' }, label));
    }
    const panel = $('#cloudPanel');
    if (panel) fillCloudPanel(panel, i);
    if (i.state === 'error' && i.error !== lastErrToast) { lastErrToast = i.error; toast('Google Disk: ' + i.error, 'error', 9000); }
    if (i.state === 'ok') lastErrToast = '';
    if (i.state === 'auth' && (lastState === 'ok' || lastState === 'pending' || lastState === 'sync') && !i.offline) {
      toast('Přihlášení ke Google Disku vypršelo. Klikněte vlevo dole na „Připojit Disk“ – změny se zatím ukládají v prohlížeči.', 'warn', 9000);
    }
    lastState = i.state;
  }

  /** Volat jen z kliknutí: otevře okno přihlášení Google (s uděleným souhlasem se hned zavře). */
  function connectDrive() {
    if (!sync) return;
    if (!Drive.isReady()) {
      toast('Přihlášení Google se ještě načítá – zkuste to za chvíli.', 'warn');
      Drive.ready().catch(e => toast(e.message, 'error', 9000));
      return;
    }
    const wasLinked = sync.linked();
    sync.connect().then(() => {
      sessionConnected = true;
      const i = sync.info();
      if (i.state === 'ok' && !wasLinked) toast('Google Disk připojen' + (i.email ? ' (' + i.email + ')' : '') + '. Data se ukládají automaticky.', 'ok', 6000);
    }, e => { if (e.message !== 'přerušeno') toast('Připojení ke Google Disku se nezdařilo: ' + e.message, 'error', 9000); });
  }
  function promptConnect() {
    if ($('#dlg').open) return;
    const i = sync.info();
    let chosen = false;
    openDialog('Google Disk', [
      h('p', null, 'Data se ukládají na váš Google Disk' + (i.email ? ' (' + i.email + ')' : '') + '. Připojte se, ať pracujete s nejnovější verzí z ostatních zařízení.'),
      h('p', { class: 'muted' }, 'Bez připojení pracujete s daty uloženými v tomto prohlížeči; změny se na Disk nahrají po připojení.' + (i.pending ? ' Neodeslané změny: ' + i.pending + '.' : '')),
    ], [
      { label: 'Připojit Google Disk', primary: true, onclick: () => { chosen = true; connectDrive(); } },
      { label: 'Pokračovat bez připojení', onclick: () => { chosen = true; sync.workOffline(); } },
    ]);
    $('#dlg').addEventListener('close', () => setTimeout(() => { if (!chosen) sync.workOffline(); }, 0), { once: true });
  }
  /** Volat z kliknutí: přihlásit (je-li třeba) a vybrat rozpis, který sdílí jiný účet. */
  function connectSharedDrive() {
    if (!sync) return;
    if (!Drive.isReady()) {
      toast('Přihlášení Google se ještě načítá – zkuste to za chvíli.', 'warn');
      Drive.ready().catch(e => toast(e.message, 'error', 9000));
      return;
    }
    sync.connectShared().then(f => {
      if (!f) return;
      sessionConnected = true;
      const i = sync.info();
      if (i.state === 'ok') {
        toast('Otevřen sdílený rozpis' + (i.owner ? ' od ' + i.owner : '') + (i.readOnly ? ' – jen ke čtení' : ' – změny se ukládají do sdíleného souboru') + '.', 'ok', 7000);
      }
    }, e => { if (e.message !== 'přerušeno') toast('Sdílený rozpis nelze otevřít: ' + e.message, 'error', 9000); });
  }
  function sharedBtn(label, cls) {
    const b = btn(label, () => {
      if (!sync.linked() || sync.info().shared) return connectSharedDrive();
      // vlastní soubor → přepnout (tlačítko v dialogu je nové kliknutí pro okno Google)
      openDialog('Otevřít sdílený rozpis', [
        h('p', null, 'Přepnout na rozpis, který s vámi sdílí jiný účet Google? Data v tomto prohlížeči se nahradí daty ze sdíleného souboru.'),
        h('p', { class: 'muted' }, 'Váš vlastní soubor na Disku zůstane beze změny; vrátit se k němu můžete tlačítkem „Přestat používat sdílený rozpis“ a novým připojením.'),
      ], [{ label: 'Vybrat sdílený soubor', primary: true, onclick: connectSharedDrive }, { label: 'Zrušit' }]);
    }, cls, 'Rozpis, který s vámi sdílí jiný účet Google', 'link');
    b.dataset.gconnect = '1';
    return b;
  }

  function cloudButtonClick() {
    if (!sync) return;
    if (!sync.linked() || !Drive.hasToken()) connectDrive();
    else sync.run();
  }
  function connectBtn(label, cls) { const b = btn(label, connectDrive, cls, null, 'cloud'); b.dataset.gconnect = '1'; return b; }

  function cloudCard() {
    const cfg = window.ROZPIS_CONFIG || {};
    if (!sync) {
      const online = /^https?:$/.test(location.protocol);
      return card('Google Disk',
        online ? h('p', { class: 'muted' }, 'Ukládání na Google Disk není zapnuté: v souboru src/config.js chybí Client ID (návod je v README, část „Online verze a Google Disk“).')
          : h('p', { class: 'muted' }, 'Ukládání na Google Disk (data na všech zařízeních) má online verze aplikace: ',
            cfg.onlineUrl ? h('a', { href: cfg.onlineUrl, target: '_blank', rel: 'noopener' }, cfg.onlineUrl) : 'viz README', '.'));
    }
    const panel = h('div', { id: 'cloudPanel' });
    fillCloudPanel(panel, sync.info());
    return card('Google Disk', panel);
  }
  function fillCloudPanel(panel, i) {
    const kids = [];
    if (!i.linked) {
      kids.push(
        h('p', null, 'Nastavení i rozpracované měsíce se mohou ukládat do souboru „' + cfgFileName() + '“ na vašem Google Disku. Pak je máte na každém zařízení, kde aplikaci otevřete a připojíte stejný účet Google.'),
        h('p', { class: 'muted' }, 'Soubor je soukromý ve vašem Disku. Aplikace vidí jen soubory, které sama vytvořila, a jen po vašem přihlášení.'),
        h('div', { class: 'row' }, connectBtn('Připojit Google Disk', 'primary'),
          Drive.pickerSupported() ? sharedBtn('Otevřít sdílený rozpis…', '') : null),
        Drive.pickerSupported() ? h('p', { class: 'muted' }, 'Sdílí s vámi rozpis kolega? Zvolte „Otevřít sdílený rozpis…“ a vyberte jeho soubor „' + cfgFileName() + '“.') : null);
    } else {
      const text = {
        ok: 'vše uloženo na Disku', pending: 'změny se ukládají…', sync: 'probíhá synchronizace…',
        auth: 'nepřipojeno – změny se ukládají jen v tomto prohlížeči, na Disk se nahrají po připojení',
        conflict: 'data se změnila na Disku i zde – klikněte na „Synchronizovat teď“ a vyberte verzi',
        error: 'chyba – ' + i.error,
      }[i.state] || '';
      kids.push(
        h('p', null, h('b', null, 'Účet: '), i.email || '–'),
        i.shared ? h('p', null, h('b', null, 'Soubor: '), 'sdílený' + (i.owner ? ' od ' + i.owner : ' jiným účtem'),
          i.readOnly ? ' – jen ke čtení (změny se neukládají)' : ' – můžete upravovat, změny vidí i vlastník') : null,
        h('p', null, h('b', null, 'Stav: '), text + (i.pending && i.state !== 'ok' ? ' (neodeslané: ' + i.pending + ')' : '') + '.',
          i.lastSync ? h('span', { class: 'muted' }, ' Poslední synchronizace ' + fmtDateTime(i.lastSync) + '.') : null),
        i.fileLink ? h('p', null, h('a', { href: i.fileLink, target: '_blank', rel: 'noopener' }, 'Otevřít soubor na Google Disku'),
          h('span', { class: 'muted' }, ' – starší verze: na Disku pravým tlačítkem na soubor → Informace o souboru → Spravovat verze.')) : null,
        !i.shared && Drive.pickerSupported() ? h('p', { class: 'muted' },
          'Sdílení s kolegy: otevřete soubor na Disku → Sdílet → e-mail kolegy (Čtenář = jen prohlíží, Editor = může i upravovat). ' +
          'Kolega musí být v Google Cloud mezi testovacími uživateli (Audience → Test users) a v aplikaci zvolí „Otevřít sdílený rozpis…“.') : null,
        h('div', { class: 'row' },
          Drive.hasToken() ? btn(i.readOnly ? 'Načíst nejnovější verzi' : 'Synchronizovat teď', () => sync.run(), 'primary', null, 'cloudUp') : connectBtn('Připojit Google Disk', 'primary'),
          Drive.pickerSupported() && !i.shared ? sharedBtn('Otevřít sdílený rozpis…', 'ghost') : null,
          btn(i.shared ? 'Přestat používat sdílený rozpis' : 'Odpojit toto zařízení', () => {
            if (confirm(i.shared ? 'Přestat používat sdílený rozpis v tomto prohlížeči? Data zůstanou v prohlížeči i ve sdíleném souboru.'
              : 'Odpojit tento prohlížeč od Google Disku? Data zůstanou v prohlížeči i na Disku, jen se přestanou synchronizovat.')) sync.unlink();
          }, 'ghost', null, 'cloudOff')));
    }
    panel.replaceChildren(...kids.filter(Boolean));
  }

  if (sync) {
    $('#cloudBtn').addEventListener('click', cloudButtonClick);
    $('#cloudBtn').dataset.gconnect = '1';
    // kontrola změn z jiných zařízení: po návratu do okna a každou minutu
    let lastPoll = 0;
    const poll = force => {
      if (!sync.linked() || !Drive.hasToken() || document.visibilityState === 'hidden') return;
      if (sync.info().state === 'conflict') return;
      if (!force && Date.now() - lastPoll < 15000) return;
      lastPoll = Date.now();
      sync.run();
    };
    setInterval(() => poll(true), 60000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') poll(false); });
    window.addEventListener('focus', () => poll(false));
    window.addEventListener('online', () => poll(true));
    // přihlášení platí hodinu: krátce před vypršením ho obnoví první kliknutí (okno Google se samo zavře)
    let lastAuto = 0;
    document.addEventListener('click', e => {
      if (!sessionConnected || !sync.linked() || sync.offline() || !Drive.isReady() || Drive.signingIn()) return;
      if (Drive.tokenLeft() > 5 * 60000 || Date.now() - lastAuto < 3 * 60000) return;
      if (e.target && e.target.closest && e.target.closest('#dlg, [data-gconnect]')) return;
      lastAuto = Date.now();
      sync.connect().then(() => {}, () => {});
    }, true);
  }

  // ============================================================ načítání xlsx
  async function loadWorkbookFile(file) {
    if (typeof ExcelJS === 'undefined') { toast('Chybí knihovna ExcelJS – soubor nelze načíst.', 'error'); return; }
    try {
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(await file.arrayBuffer());
      state.wb = wb; state.wbName = file.name; state.wbSheets = wb.worksheets.map(w => w.name);
      applyWorkbook(false);
    } catch (e) {
      toast('Soubor se nepodařilo načíst: ' + e.message, 'error');
    }
  }

  function applyWorkbook(quiet) {
    const name = C.findMonthSheet(state.wbSheets, state.M.year, state.M.month);
    if (!name) {
      if (!quiet) toast('V souboru není list pro ' + C.monthTitle(state.M.year, state.M.month) + ' – vyberte list ručně.', 'warn', 6000);
      render();
      return;
    }
    useSheet(name, quiet);
  }

  function useSheet(name, quiet) {
    const ws = state.wb.getWorksheet(name);
    if (!ws) return;
    state.M.sheet = C.modelFromExcelJS(ws);
    const nx = C.nextMonth(state.M.year, state.M.month);
    const nn = C.findMonthSheet(state.wbSheets, nx.y, nx.m);
    state.M.sheetNext = nn ? C.modelFromExcelJS(state.wb.getWorksheet(nn)) : null;
    state.M.source = { kind: 'file', name: state.wbName, sheet: name, at: new Date().toISOString() };
    save();
    render();
    if (!quiet) toast('Načten list „' + name + '“', 'ok');
  }

  // ================================================ načítání z Google tabulky
  function sheetIdFromUrl(url) {
    const m = String(url || '').match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
    if (m) return m[1];
    return /^[a-zA-Z0-9_-]{25,}$/.test(String(url || '').trim()) ? String(url).trim() : null;
  }

  /** Google Visualization API přes JSONP (funguje i u stránky otevřené ze souboru). */
  function gviz(id, sheet, range) {
    return new Promise((resolve, reject) => {
      const cb = '__rozpis_gviz_' + Math.random().toString(36).slice(2);
      const s = document.createElement('script');
      let done = false;
      const finish = (fn, arg) => { if (done) return; done = true; clearTimeout(timer); delete window[cb]; s.remove(); fn(arg); };
      const timer = setTimeout(() => finish(reject, new Error('Google neodpověděl (vypršel čas).')), 20000);
      window[cb] = resp => {
        if (resp && resp.status === 'error') {
          const er = (resp.errors && resp.errors[0]) || {};
          finish(reject, new Error(er.detailed_message || er.message || 'chyba Google'));
        } else finish(resolve, resp);
      };
      s.onerror = () => finish(reject, new Error('Tabulku nelze načíst – je sdílená „Kdokoli s odkazem“?'));
      s.onload = () => setTimeout(() => finish(reject, new Error('Tabulku nelze načíst – je sdílená „Kdokoli s odkazem“?')), 50);
      s.src = 'https://docs.google.com/spreadsheets/d/' + encodeURIComponent(id) + '/gviz/tq?tqx=out:json;responseHandler:' + cb +
        '&headers=0&sheet=' + encodeURIComponent(sheet) + '&range=' + range;
      document.head.append(s);
    });
  }

  async function gvizSheet(id, sheet) {
    const hdr = await gviz(id, sheet, 'A1:BZ1');
    const data = await gviz(id, sheet, 'A2:BZ70');
    return C.modelFromGviz(sheet, hdr, data);
  }

  async function loadFromGoogle(url, sheet, button) {
    const id = sheetIdFromUrl(url);
    if (!id) { toast('Zadejte odkaz na Google tabulku (https://docs.google.com/spreadsheets/d/…).', 'error'); return; }
    state.S.googleUrl = url; save();
    if (button) { button.disabled = true; button.textContent = 'Načítám…'; }
    try {
      // Stránka na http(s): zkusit celý xlsx (zachová barvy buněk).
      if (/^https?:$/.test(location.protocol) && typeof ExcelJS !== 'undefined') {
        try {
          const r = await fetch('https://docs.google.com/spreadsheets/d/' + id + '/export?format=xlsx');
          if (r.ok) {
            const wb = new ExcelJS.Workbook();
            await wb.xlsx.load(await r.arrayBuffer());
            state.wb = wb; state.wbName = 'Google tabulka'; state.wbSheets = wb.worksheets.map(w => w.name);
            if (state.wbSheets.indexOf(sheet) >= 0) useSheet(sheet); else applyWorkbook(false);
            return;
          }
        } catch (e) { /* pokračujeme přes gviz */ }
      }
      const model = await gvizSheet(id, sheet);
      const a1 = model.rows[0] && model.rows[0][0] ? model.rows[0][0].v : '';
      const sm = C.sheetMonth(a1);
      if (sm && sm.month !== state.M.month) {
        throw new Error('List „' + sheet + '“ v tabulce není (Google vrátil list „' + a1 + '“). Zkontrolujte název listu.');
      }
      const M = state.M;
      M.sheet = model;
      M.sheetNext = null;
      const nx = C.nextMonth(M.year, M.month);
      try {
        const nextName = C.guessSheetName(nx.y, nx.m);
        const nm = await gvizSheet(id, nextName);
        const n1 = nm.rows[0] && nm.rows[0][0] ? C.sheetMonth(nm.rows[0][0].v) : null;
        if (n1 && n1.month === nx.m) M.sheetNext = nm;
      } catch (e) { /* další měsíc není povinný */ }
      M.source = { kind: 'google', name: 'Google tabulka', sheet, at: new Date().toISOString(), unverified: !sm };
      save();
      render();
      toast('Načten list „' + sheet + '“ z Google tabulky' + (sm ? '' : ' (název listu nešlo ověřit)'), sm ? 'ok' : 'warn');
    } catch (e) {
      toast(e.message, 'error', 9000);
    } finally {
      if (button) { button.disabled = false; button.textContent = 'Načíst z Google'; }
    }
  }

  // ===================================================== 1. nepřítomnosti
  function viewAbsences(c) {
    const S = state.S, M = state.M;
    const out = h('div', { class: 'view' });

    const fileIn = h('input', {
      type: 'file', accept: '.xlsx', style: { display: 'none' },
      onchange: e => { const f = e.target.files[0]; if (f) loadWorkbookFile(f); e.target.value = ''; },
    });
    const drop = h('div', { class: 'dropzone', onclick: () => fileIn.click(), title: 'Vybrat soubor' },
      h('span', { class: 'drop-ico' }, icon('upload')),
      h('strong', null, 'Přetáhněte sem soubor .xlsx'), ' nebo klikněte a vyberte ho',
      h('div', { class: 'muted' }, 'Tabulka nepřítomností stažená z Google disku: Soubor → Stáhnout → Microsoft Excel (.xlsx)'));
    ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
    ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
    drop.addEventListener('drop', e => { e.stopPropagation(); const f = e.dataTransfer.files[0]; if (f) openFile(f); });

    const urlIn = h('input', { type: 'text', class: 'grow', placeholder: 'https://docs.google.com/spreadsheets/d/…', value: S.googleUrl || '' });
    const sheetIn = h('input', { type: 'text', class: 'w-sm', value: (M.source && M.source.kind === 'google' && M.source.sheet) || C.guessSheetName(M.year, M.month), title: 'Název listu v Google tabulce' });
    const gBtn = btn('Načíst z Google', () => loadFromGoogle(urlIn.value.trim(), sheetIn.value.trim(), gBtn));

    let status;
    const src = M.source;
    if (src && M.sheet) {
      status = h('div', { class: 'srcinfo' },
        '✔ Načteno: list „', h('b', null, src.sheet), '“ ', src.kind === 'google' ? 'z Google tabulky' : 'ze souboru ' + src.name,
        ' (' + fmtDateTime(src.at) + ') · ', c.parsed.columns.length + ' sloupců se jmény · ',
        c.parsed.days + ' dní', M.sheetNext ? ' · navazující list pro další měsíc nalezen' : '');
    } else {
      status = h('div', { class: 'srcinfo none' }, 'Pro ' + C.monthTitle(M.year, M.month) + ' zatím nejsou načtené nepřítomnosti.');
    }
    const sheetPick = state.wb ? h('div', { class: 'row', style: { marginTop: '8px' } },
      h('span', null, 'Soubor ' + state.wbName + ' – list:'),
      selectEl(state.wbSheets.map(n => ({ value: n, label: n })), (src && src.kind === 'file' && src.name === state.wbName) ? src.sheet : '', v => v && useSheet(v), '— vyberte —')) : null;

    out.append(card('Tabulka nepřítomností',
      fileIn, drop,
      h('div', { class: 'row', style: { marginTop: '12px' } }, h('b', null, 'nebo Google tabulka:'), urlIn, h('span', null, 'list'), sheetIn, gBtn),
      h('p', { class: 'muted small' }, 'Odkaz funguje jen u tabulky sdílené „Kdokoli s odkazem může zobrazit“. Přes odkaz se nenačtou barvy buněk – nepřítomnost vyznačenou jen barvou (bez textu) použijte ze staženého xlsx.'),
      src && src.kind === 'google' ? h('div', { class: 'callout' }, 'Data jsou z Google odkazu: buňky označené jen barvou (bez textu) nejsou zahrnuté.') : null,
      status, sheetPick));

    // neznámá jména
    const unknown = c.parsed.unknownNames;
    if (unknown.length) {
      const rows = unknown.map(name => {
        const sel = selectEl([{ value: '__new', label: '➕ přidat jako nového zaměstnance' }, { value: '__ignore', label: '✕ ignorovat sloupec' }]
          .concat(S.employees.map(e => ({ value: e.id, label: 'je to: ' + C.fullName(e) }))), '__new', () => {});
        return h('div', { class: 'row' }, h('b', { style: { minWidth: '140px' } }, '„' + name + '“'), sel,
          btn('Použít', () => resolveUnknown(name, sel.value), 'primary small'));
      });
      out.append(card('Neznámá jména v tabulce', h('p', { class: 'muted' }, 'Tato jména ze záhlaví tabulky neodpovídají nikomu v Nastavení. Jejich nepřítomnosti se nepoužijí, dokud je nepřiřadíte.'), rows));
    }

    // mřížka
    const emps = S.employees;
    const thead = h('thead', null, h('tr', null, h('th', { class: 'sticky-col' }, 'Den'), emps.map(e => h('th', { title: C.fullName(e) }, e.abbr))));
    const tbody = h('tbody');
    for (const cd of c.cal) {
      const tr = h('tr', { class: cd.working ? '' : 'off' }, h('th', { class: 'sticky-col', title: cd.holiday || '' }, cd.day + '. ' + cd.dowName));
      for (const e of emps) {
        const a = C.absenceOf(c, e.id, cd.day);
        const raw = c.absRaw[e.id] && c.absRaw[e.id][cd.day];
        const ov = M.absOverrides[e.id] && M.absOverrides[e.id][cd.day];
        let cls = '', txt = '';
        if (a) {
          cls = 'abs-' + a.kind;
          txt = a.kind === 'AM' ? 'dop' : a.kind === 'PM' ? 'odp' : (raw && raw.label ? raw.label.slice(0, 5) : (raw && raw.colored ? '■' : '✕'));
        } else if (ov === 'NONE') { cls = 'present'; txt = '✓'; }
        if (ov) cls += ' manual';
        const desc = a ? 'nepřítomen' + (a.kind !== 'D' ? ' – ' + C.HALF_WORD[a.kind] : '') + (a.label ? ' (' + a.label + ')' : '') : 'přítomen';
        const title = C.fullName(e) + ', ' + cd.day + '. ' + M.month + '.: ' + desc + (ov ? ' – ručně upraveno' : '') +
          (raw ? '\nV tabulce: ' + (raw.label || 'jen barva') : '') + '\nKliknutím změníte.';
        tr.append(h('td', { class: cls, title, onclick: () => cycleAbsence(e.id, cd.day, !!raw) }, txt));
      }
      tbody.append(tr);
    }
    const nOv = Object.values(M.absOverrides).reduce((n, o) => n + Object.keys(o).length, 0);
    out.append(card('Přehled nepřítomností',
      h('p', { class: 'muted' }, 'Kliknutím na buňku ji upravíte: celý den → jen dopoledne → jen odpoledne → přítomen → původní stav. Úpravy platí jen v této aplikaci, tabulku na Google disku nemění.'),
      h('div', { class: 'scroll' }, h('table', { class: 'grid abs-grid' }, thead, tbody)),
      h('div', { class: 'legend' },
        h('span', null, h('i', { style: { background: 'var(--abs)' } }), 'nepřítomen (text z tabulky, ■ = jen barva)'),
        h('span', null, h('i', { style: { background: 'var(--abs-half)' } }), 'jen dopoledne / odpoledne'),
        h('span', null, h('i', { style: { background: 'var(--present)' } }), 'ručně označen jako přítomen'),
        h('span', null, h('i', { style: { outline: '2px dashed var(--accent)', outlineOffset: '-3px' } }), 'ruční úprava')),
      nOv ? h('div', { class: 'row', style: { marginTop: '8px' } }, btn('Zrušit všechny ruční úpravy (' + nOv + ')', () => {
        if (confirm('Zrušit všechny ruční úpravy nepřítomností v tomto měsíci?')) { M.absOverrides = {}; save(); render(); }
      }, 'small')) : null));
    return out;
  }

  function cycleAbsence(empId, day, hasRaw) {
    const M = state.M;
    const o = M.absOverrides[empId] = M.absOverrides[empId] || {};
    const seq = hasRaw ? ['', 'AM', 'PM', 'NONE'] : ['', 'D', 'AM', 'PM'];
    const next = seq[(seq.indexOf(o[day] || '') + 1) % seq.length];
    if (next) o[day] = next; else delete o[day];
    if (!Object.keys(o).length) delete M.absOverrides[empId];
    save();
    render();
  }

  function resolveUnknown(name, how) {
    const S = state.S;
    if (how === '__new') {
      const e = C.newEmployee(S, name);
      S.employees.push(e);
      toast('Přidán zaměstnanec ' + e.surname + ' – doplňte mu v Nastavení kompetence.', 'ok', 6000);
    } else if (how === '__ignore') {
      S.ignoreColumns.push(name);
    } else {
      const e = S.employees.find(x => x.id === how);
      if (e) { e.aliases.push(name); toast('„' + name + '“ = ' + C.fullName(e), 'ok'); }
    }
    save();
    render();
  }

  // ============================================================ 2. služby
  function serviceSelect(c, cd, type, value, onchange) {
    const groups = { ok: [], blocked: [], nocomp: [] };
    for (const e of state.S.employees) {
      if (!C.isActive(e) && e.id !== value) continue;
      const bl = C.serviceBlockers(c, e, cd.day, type).filter(b => b !== 'nemá kompetenci');
      const label = e.surname + ' (' + e.abbr + ')' + (bl.length ? ' – ' + bl.join(', ') : '');
      (C.hasComp(e, type) ? (bl.length ? groups.blocked : groups.ok) : groups.nocomp).push({ value: e.id, label });
    }
    const sel = h('select', { class: value ? '' : 'empty', onchange: ev => onchange(ev.target.value || null) });
    sel.append(h('option', { value: '' }, '—'));
    addGroup(sel, 'K dispozici', groups.ok);
    addGroup(sel, 'S konfliktem', groups.blocked);
    addGroup(sel, 'Bez kompetence', groups.nocomp);
    if (value && !c.byId[value]) sel.append(h('option', { value }, '?' + value));
    sel.value = value || '';
    return sel;
  }

  function setService(day, type, id) {
    const sv = state.M.services[day] = state.M.services[day] || { ST: null, ML: null };
    sv[type] = id;
    save();
    render();
  }

  function importServicesText(text) {
    const r = C.parseServicesText(text, ctx());
    const n = Object.keys(r.services).length;
    if (!n) { toast('Nenašel jsem žádné řádky se službami.', 'warn'); return false; }
    Object.assign(state.M.services, r.services);
    save();
    render();
    toast('Načteny služby pro ' + n + ' ' + plural(n, 'den', 'dny', 'dní') + (r.problems.length ? ' · ' + r.problems.length + ' problémů' : ''), r.problems.length ? 'warn' : 'ok');
    if (r.problems.length) messageDialog('Problémy při načítání služeb', r.problems);
    return true;
  }

  async function importServicesFile(file) {
    try {
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(await file.arrayBuffer());
      const names = wb.worksheets.map(w => w.name);
      const guess = C.findMonthSheet(names, state.M.year, state.M.month) || names[0];
      const sel = selectEl(names.map(n => ({ value: n, label: n })), guess, () => {});
      openDialog('Služby ze souboru ' + file.name, [
        field('List se službami', sel),
        h('p', { class: 'muted' }, 'Na každém řádku: den (nepovinně), služba starší, služba mladší. Řádky bez rozpoznaného jména (záhlaví) se přeskočí.'),
      ], [
        { label: 'Načíst', primary: true, onclick: () => {
          const model = C.modelFromExcelJS(wb.getWorksheet(sel.value));
          importServicesText(model.rows.map(r => r.map(x => x.v).join('\t')).join('\n'));
        } },
        { label: 'Zrušit' },
      ]);
    } catch (e) { toast('Soubor se nepodařilo načíst: ' + e.message, 'error'); }
  }

  function viewServices(c, problems) {
    const M = state.M, S = state.S;
    const out = h('div', { class: 'view' });

    const ta = h('textarea', { rows: 5, placeholder: 'Sem vložte (Ctrl+V) řádky zkopírované z tabulky služeb, např.:\n1.11.\tne\tDr. Benešová\tDr. Holinská\n2.11.\tpo\tDr. Čermáková\tDr. Navrátilová' });
    const fileIn = h('input', { type: 'file', accept: '.xlsx', style: { display: 'none' }, onchange: e => { const f = e.target.files[0]; if (f) importServicesFile(f); e.target.value = ''; } });
    out.append(h('div', { class: 'cols2' },
      card('Načíst služby',
        h('p', { class: 'muted' }, 'V tabulce služeb označte řádky (den, služba starší, služba mladší), zkopírujte je (Ctrl+C) a vložte sem. Jména stačí příjmením nebo zkratkou, „Dr.“ nevadí.'),
        ta,
        h('div', { class: 'row', style: { marginTop: '8px' } },
          btn('Načíst vložené služby', () => { if (importServicesText(ta.value)) ta.value = ''; }, 'primary', null, 'clipboard'),
          btn('Ze souboru xlsx…', () => fileIn.click(), '', null, 'file'), fileIn)),
      card('Úpravy',
        h('div', { class: 'row' }, h('span', null, 'Služba v posledním dni předchozího měsíce (kvůli volnu 1. den):')),
        h('div', { class: 'row' },
          h('span', null, 'starší'), prevSelect('ST'), h('span', null, 'mladší'), prevSelect('ML'),
          M.prevLast && M.prevLast.auto ? h('span', { class: 'muted small' }, '(z uloženého předchozího měsíce)') : null),
        h('div', { class: 'row', style: { marginTop: '14px' } },
          btn('Doplnit prázdné služby', () => {
            const r = C.fillServices(ctx(), { seed: Math.floor(Math.random() * 1e6) + 1 });
            M.services = r.services; save(); render();
            toast(r.filled.length ? 'Doplněno ' + r.filled.length + ' služeb – zkontrolujte je.' : 'Není co doplnit (nebo nikdo nemůže).', r.filled.length ? 'ok' : 'warn');
          }, '', 'Návrh pro prázdné dny: lékař s kompetencí, přítomný, bez služby den předem a den poté, rovnoměrně', 'wand'),
          btn('Vymazat všechny služby', () => { if (confirm('Vymazat všechny služby v tomto měsíci?')) { M.services = {}; save(); render(); } }, 'ghost danger', null, 'trash')),
        h('p', { class: 'muted small' }, 'Váhy výběru (rovnoměrnost, víkendy, služby ob den, náhoda): ',
          h('a', { href: '#', onclick: e => { e.preventDefault(); setTab('settings'); setTimeout(() => { const x = document.querySelector('[data-weight]'); if (x) x.scrollIntoView({ block: 'center' }); }, 0); } }, 'Nastavení → Doplňování služeb'),
          ' (nyní ' + C.SERVICE_WEIGHT_INFO.map(w => S.serviceWeights[w.key]).join(' / ') + ').'),
        h('p', { class: 'muted small' }, 'Sloupec „Volno“ označuje dny bez denního provozu (víkendy a svátky se nastaví samy; zaškrtnutím přidáte např. ředitelské volno).'))));

    const thead = h('thead', null, h('tr', null, ['Datum', 'Den', 'Volno', 'Služba starší', 'Služba mladší', 'Kontrola'].map(t => h('th', null, t))));
    const tbody = h('tbody');
    for (const cd of c.cal) {
      const sv = M.services[cd.day] || {};
      const auto = !cd.weekend && !cd.holiday;
      const off = h('input', {
        type: 'checkbox', checked: !cd.working, title: cd.holiday || (cd.weekend ? 'víkend' : ''),
        onchange: e => {
          const wantOff = e.target.checked;
          if (wantOff === !auto) delete M.dayOverrides[cd.day]; else M.dayOverrides[cd.day] = wantOff ? 'off' : 'work';
          save(); render();
        },
      });
      const probs = problems.filter(p => p.day === cd.day && p.key && p.key.indexOf('S:') === 0);
      tbody.append(h('tr', { class: cd.working ? '' : 'off' },
        h('td', null, cd.day + '. ' + M.month + '.'), h('td', { title: cd.holiday || '' }, cd.dowName), h('td', { style: { textAlign: 'center' } }, off),
        h('td', null, serviceSelect(c, cd, 'ST', sv.ST, id => setService(cd.day, 'ST', id))),
        h('td', null, serviceSelect(c, cd, 'ML', sv.ML, id => setService(cd.day, 'ML', id))),
        h('td', { class: 'msgs' }, probs.filter(p => !/neobsazeno$/.test(p.msg)).map(p => h('div', { class: p.sev === 'error' ? 'msg-err' : 'msg-warn' }, p.msg)))));
    }
    out.append(card('Služby – ' + C.monthTitle(M.year, M.month), h('div', { class: 'scroll' }, h('table', { class: 'grid svc-grid' }, thead, tbody))));

    // počty
    const st = C.computeStats(c);
    const rows = S.employees.filter(e => C.hasComp(e, 'ST') || C.hasComp(e, 'ML') || st[e.id].ST || st[e.id].ML)
      .map(e => h('tr', null, h('td', null, C.fullName(e)), h('td', null, st[e.id].ST || ''), h('td', null, st[e.id].ML || ''), h('td', null, st[e.id].WE || ''), h('td', null, e.maxServices || '')));
    out.append(card('Počty služeb', h('table', { class: 'grid stats' }, h('thead', null, h('tr', null, ['Lékař', 'Starší', 'Mladší', 'Víkend/svátek', 'Max.'].map(t => h('th', null, t)))), h('tbody', null, rows))));
    return out;

    function prevSelect(type) {
      const v = M.prevLast ? M.prevLast[type] : null;
      return selectEl(S.employees.filter(e => C.hasComp(e, type) || e.id === v).map(e => ({ value: e.id, label: C.fullName(e) })), v, val => {
        M.prevLast = Object.assign({}, M.prevLast, { [type]: val || null, auto: false });
        save(); render();
      }, '—');
    }
  }

  // ============================================================ 3. rozpis
  function viewRoster(c, problems) {
    const M = state.M, S = state.S;
    const out = h('div', { class: 'view' });
    const model = C.rosterModel(c, problems);

    const nSvc = Object.values(M.services).filter(s => s && (s.ST || s.ML)).length;
    const jp = C.juniorPositions(S);
    const juniorOpts = S.employees.filter(e => (C.isActive(e) && C.hasComp(e, 'JIP_ML')) || e.id === M.jipJunior)
      .map(e => ({ value: e.id, label: e.surname + ' (' + e.abbr + ')' }));
    const cl = clinicLockState(c);
    out.append(h('div', { class: 'toolbar no-print' },
      h('label', { class: 'junior', title: 'Lékař s kompetencí JIP mladší, který je tento měsíc pevně na ' + C.juniorLabel(S) + '. Návrh ho tam dá, kdykoli může, a jinam ho nedá.' },
        'JIP mladší měsíce' + (jp.length ? ' (' + C.juniorLabel(S) + ')' : '') + ':',
        selectEl(juniorOpts, M.jipJunior || '', v => { M.jipJunior = v || null; save(); render(); }, '— nevybráno —')),
      h('span', { class: 'sep' }),
      // ambulance se rozepisují z Nastavení jako první (návrh denního provozu je pak obchází)
      btn('Rozepsat ambulance', proposeClinicsNow, 'soft', 'Obsadí ambulance celého měsíce podle Nastavení → Ambulance (obvyklý lékař, když může). Konz, JIP a oddělení nemění. Zamčené a zavřené ambulance zůstanou.', 'wand'),
      cl.total && cl.locked === cl.total
        ? btn('Odemknout ambulance', () => lockClinics(false), 'ghost', 'Ambulance zase může měnit „Rozepsat ambulance“ i návrh denního provozu (zavřené zůstanou zavřené).', 'unlock')
        : btn('Uzamknout ambulance', () => lockClinics(true), 'ghost', 'Zamkne všechny ambulance měsíce tak, jak jsou (dosud nerozepsané nejdřív doplní z Nastavení). Nový návrh je pak nezmění.', 'lock'),
      h('span', { class: 'sep' }),
      btn('Navrhnout denní provoz', () => propose(0), 'primary', 'Nejdřív obsadí ambulance z Nastavení, pak Konz, JIP a oddělení ve všech pracovních dnech. Ručně nastavené a zamčené buňky (modrý roh) zůstanou.', 'sparkles'),
      btn('Jiná varianta', () => propose((M.seed || 0) + 1), '', 'Jiný návrh se stejnými pravidly', 'shuffle'),
      btn('Vymazat neuzamčené', () => { clearAssign(false); }, 'ghost', 'Smaže automaticky navržené buňky, ručně nastavené ponechá', 'eraser'),
      btn('Vymazat vše', () => { if (confirm('Smazat celý denní provoz včetně ručních úprav?')) clearAssign(true); }, 'ghost danger', 'Smaže celý denní provoz včetně ručních úprav', 'trash')),
      h('p', { class: 'muted small no-print', style: { margin: '6px 0 0' } }, 'Střídání na Konz (Konz 1 nejvýš 1× týdně, různé dvojice): ',
        h('a', { href: '#', onclick: e => { e.preventDefault(); setTab('settings'); setTimeout(() => { const x = document.querySelector('[data-dweight]'); if (x) x.scrollIntoView({ block: 'center' }); }, 0); } }, 'Nastavení → Návrh Konz – váhy'),
        ' (nyní ' + C.DAILY_WEIGHT_INFO.map(w => S.dailyWeights[w.key]).join(' / ') + ').'));
    if (!M.sheet || !nSvc) {
      out.append(h('div', { class: 'banner warn no-print' }, icon('alert'), h('span', null,
        !M.sheet ? 'Nejsou načtené nepřítomnosti – návrh nebude vědět o dovolených. ' : '',
        !nSvc ? 'Nejsou zadané služby – návrh nebude hlídat volno po službě.' : '')));
    }

    // přehled problémů (seskupený podle textu)
    const groups = new Map();
    for (const p of problems) {
      const k = p.sev + '|' + p.msg;
      if (!groups.has(k)) groups.set(k, { sev: p.sev, msg: p.msg, days: [] });
      const g = groups.get(k);
      if (g.days.indexOf(p.day) < 0) g.days.push(p.day);
    }
    const list = Array.from(groups.values()).sort((a, b) => (a.sev === b.sev ? a.days[0] - b.days[0] : (a.sev === 'error' ? -1 : 1)));
    const nErr = problems.filter(p => p.sev === 'error').length, nWarn = problems.length - nErr;
    if (problems.length) {
      out.append(h('details', { class: 'card problems-box no-print' + (nErr ? ' has-err' : ''), open: nErr ? true : null },
        h('summary', null, icon(nErr ? 'alert' : 'info'), h('span', null, 'Kontrola pravidel'),
          nErr ? h('span', { class: 'chip bad' }, nErr + ' ' + plural(nErr, 'chyba', 'chyby', 'chyb')) : h('span', { class: 'chip good' }, 'bez chyb'),
          nWarn ? h('span', { class: 'chip meh' }, nWarn + ' upozornění') : null,
          h('span', { class: 'spacer' }), h('span', { class: 'muted small hint' }, 'kliknutím na řádek přejdete na den')),
        h('ul', { class: 'problems' }, list.map(g => h('li', { class: g.sev, onclick: () => flashRow(g.days[0]), title: 'Přejít na den' },
          h('b', null, g.days.map(d => d + '.').join(', ') + ' ' + M.month + '. '), g.msg)))));
    } else {
      out.append(h('div', { class: 'banner ok no-print' }, icon('ok'), h('span', null, 'Všechna pravidla jsou splněna.')));
    }

    const hidden = new Set(state.exp.hide);
    const thead = h('thead', null, h('tr', null, model.cols.map(col => hidden.has(col.key)
      ? h('th', { class: 'c-' + col.kind + ' noexp', title: 'Není v exportu ani tisku (vyberte v „Export do Excelu“ / „Tisk / PDF“)' }, col.label)
      : h('th', { class: 'c-' + col.kind }, col.label))));
    const tbody = h('tbody');
    for (const r of model.rows) {
      const tr = h('tr', { id: 'r-' + r.c.day, class: r.c.working ? '' : 'off', title: r.c.holiday || null });
      for (const col of model.cols) {
        const cell = r.cells[col.key];
        const cls = ['c-' + col.kind];
        if (cell.na) cls.push('na');
        if (cell.sev === 'error') cls.push('err'); else if (cell.sev === 'warn') cls.push('warn');
        if (cell.locked) cls.push('locked');
        if (cell.closed) cls.push('closed');
        if (cell.vacant) cls.push('vacant');
        // dopoledne / odpoledne pod sebou
        const parts = cell.text.split('\n');
        if (parts.length > 1) cls.push('halves');
        tr.append(h('td', {
          class: cls.join(' '), title: cell.msgs.length ? cell.msgs.join('\n') : null,
          onclick: () => openCellEditor(col, r),
        }, parts.length > 1 ? parts.map(t => h('div', null, t)) : cell.text));
      }
      tbody.append(tr);
    }
    const halfNote = { lines: 'Dvě zkratky v buňce: nahoře dopoledne, dole odpoledne.', slash: '„Luk/Hol“ = dopoledne Luk, odpoledne Hol.', cols: '' }[S.halfView] || '';
    out.append(h('section', { class: 'card' },
      h('div', { class: 'scroll' }, h('table', { class: 'grid roster' }, thead, tbody)),
      h('div', { class: 'legend no-print' },
        h('span', null, h('i', { class: 'lg-locked' }), 'ručně nastaveno (návrh ji nezmění)'),
        h('span', null, h('i', { class: 'lg-err' }), 'porušené pravidlo'),
        h('span', null, h('i', { class: 'lg-warn' }), 'upozornění'),
        h('span', null, h('i', { class: 'lg-off' }), 'víkend / svátek')),
      h('p', { class: 'muted small no-print' }, 'Kliknutím na buňku ji upravíte, podrobnosti problému ukáže najetí myší. ' + halfNote +
        ' Ambulanci, která se ten den ruší, označte v jejím dialogu jako „zavřeno“.')));
    return out;
  }

  function flashRow(day) {
    const tr = document.getElementById('r-' + day);
    if (!tr) return;
    tr.scrollIntoView({ block: 'center', behavior: 'smooth' });
    tr.classList.remove('flash');
    void tr.offsetWidth;
    tr.classList.add('flash');
  }

  function propose(seed) {
    const M = state.M;
    const hasSvc = Object.values(M.services).some(s => s && (s.ST || s.ML));
    if (!M.sheet && !confirm('Nejsou načtené nepřítomnosti – návrh nebude vědět o dovolených. Pokračovat?')) return;
    if (!hasSvc && !confirm('Nejsou zadané služby – návrh nebude hlídat volno po službě. Pokračovat?')) return;
    M.assign = C.proposeDaily(ctx(), { seed });
    M.seed = seed;
    save();
    render();
    const errs = C.checkMonth(ctx()).filter(p => p.sev === 'error' && !(p.key || '').startsWith('S:')).length;
    toast(seed ? 'Varianta ' + seed + ' hotová' : 'Návrh hotový', errs ? 'warn' : 'ok');
  }

  /** Ambulance měsíce (pracovní dny, bez zavřených): kolik jich je a kolik je zamčených. */
  function clinicLockState(c) {
    const A = state.M.assign || {};
    let total = 0, locked = 0;
    for (const cd of c.cal) {
      if (!cd.working) continue;
      for (const s of C.daySlots(c, cd)) {
        if (s.kind !== 'CLINIC' || C.isClosed(A[cd.day], s)) continue;
        total++;
        if (A[cd.day] && A[cd.day][s.key] && A[cd.day][s.key].lock) locked++;
      }
    }
    return { total, locked };
  }

  /** „Rozepsat ambulance“: obsadí ambulance měsíce z Nastavení (ostatní buňky nemění). */
  function proposeClinicsNow() {
    const c = ctx();
    if (!c.cal.some(cd => cd.working && C.daySlots(c, cd).some(s => s.kind === 'CLINIC'))) {
      toast('V Nastavení → Ambulance nejsou žádné ambulance.', 'warn');
      return;
    }
    if (!state.M.sheet && !confirm('Nejsou načtené nepřítomnosti – rozpis ambulancí nebude vědět o dovolených. Pokračovat?')) return;
    state.M.assign = C.proposeClinics(c, { seed: state.M.seed || 0 });
    save();
    render();
    const after = ctx();
    let filled = 0, vacant = 0;
    for (const cd of after.cal) {
      if (!cd.working) continue;
      const dA = state.M.assign[cd.day] || {};
      for (const s of C.daySlots(after, cd)) {
        if (s.kind !== 'CLINIC' || C.isClosed(dA, s)) continue;
        if (dA[s.key] && dA[s.key][s.half]) filled++; else vacant++;
      }
    }
    // pozice navržené dřív mohou kolidovat s novými ambulancemi → upozornit
    const clash = C.checkMonth(after).some(p => p.sev === 'error' && /v době ambulance/.test(p.msg));
    toast('Ambulance rozepsány z Nastavení: obsazeno ' + filled + (vacant ? ', neobsazeno ' + vacant : '') + '.' +
      (clash ? ' Některé pozice teď kolidují s ambulancí – klikněte na „Navrhnout denní provoz“.' : ''), clash || vacant ? 'warn' : 'ok', clash ? 8000 : 4500);
  }

  /** Zamknout / odemknout všechny ambulance měsíce. Zavřené ambulance zůstanou zavřené. */
  function lockClinics(lock) {
    const c = ctx(), M = state.M;
    // ambulance, které ještě nejsou rozepsané, se před zamčením doplní z Nastavení
    const filled = lock ? C.proposeClinics(c, { seed: M.seed || 0 }) : null;
    let n = 0;
    for (const cd of c.cal) {
      if (!cd.working) continue;
      for (const s of C.daySlots(c, cd)) {
        if (s.kind !== 'CLINIC') continue;
        const v = M.assign[cd.day] && M.assign[cd.day][s.key];
        if (lock) {
          if (v && v.lock) continue;
          const nv = v || (filled[cd.day] && filled[cd.day][s.key]) || { AM: null, PM: null };
          dayAssign(cd.day)[s.key] = Object.assign({}, nv, { lock: true });
          n++;
        } else if (v && v.lock && !v.closed) { v.lock = false; n++; }
      }
    }
    save();
    render();
    toast(lock ? 'Zamčeno ' + n + ' ' + plural(n, 'ambulance', 'ambulance', 'ambulancí') + ' – nový návrh je nezmění.'
      : 'Odemčeno ' + n + ' ' + plural(n, 'ambulance', 'ambulance', 'ambulancí') + '.', 'ok');
  }

  function clearAssign(all) {
    const A = state.M.assign;
    if (all) state.M.assign = {};
    else {
      for (const d in A) {
        for (const k in A[d]) if (!A[d][k] || !A[d][k].lock) delete A[d][k];
        if (!Object.keys(A[d]).length) delete A[d];
      }
    }
    save();
    render();
  }

  // ---------------------------------------------------- editace buněk rozpisu
  function openCellEditor(col, r) {
    const cd = r.c, c = ctx();
    if (col.kind === 'SVC') return editService(c, cd, col.type);
    if (!cd.working || r.cells[col.key].na) return;
    if (col.kind === 'POS') return editPosition(c, cd, col.pos);
    if (col.kind === 'CLIN') return editClinic(c, cd, col);
    if (col.kind === 'ODD') return editOdd(c, cd);
    if (col.kind === 'NOTE') return editNote(c, cd);
  }

  function commit() { save(); render(); }
  function dayAssign(day) { return (state.M.assign[day] = state.M.assign[day] || {}); }

  function candidateSelect(c, cd, slot, value) {
    const dA = state.M.assign[cd.day] || {};
    const slots = C.daySlots(c, cd);
    const odd = (dA.ODD && dA.ODD.ids) || [];
    const groups = { ok: [], busy: [], blocked: [], nocomp: [] };
    for (const e of state.S.employees) {
      if (!C.isActive(e) && e.id !== value) continue;
      const comp = C.canDo(e, slot);
      const bl = C.dailyBlockers(c, e, cd, slot.half).concat(C.slotBlockers(c, e, cd, slot));
      const busy = slots.filter(s => s.half === slot.half && s.key !== slot.key && dA[s.key] && dA[s.key][s.half] === e.id).map(s => s.label);
      if (slot.group === 'JIP' && odd.indexOf(e.id) >= 0) busy.push('oddělení');
      const notes = bl.concat(busy.map(b => 'má ' + b));
      const label = e.abbr + ' – ' + e.surname + (notes.length ? ' (' + notes.join(', ') + ')' : '');
      groups[!comp ? 'nocomp' : bl.length ? 'blocked' : busy.length ? 'busy' : 'ok'].push({ value: e.id, label });
    }
    const sel = h('select');
    sel.append(h('option', { value: '' }, '— neobsazeno —'));
    addGroup(sel, 'Volní', groups.ok);
    addGroup(sel, 'Mají jinou pozici', groups.busy);
    addGroup(sel, 'Nedostupní', groups.blocked);
    addGroup(sel, 'Bez kompetence', groups.nocomp);
    if (value && !c.byId[value]) sel.append(h('option', { value }, '?' + value));
    sel.value = value || '';
    return sel;
  }

  function editPosition(c, cd, pos) {
    const dA = dayAssign(cd.day);
    const cur = dA[pos.id] || { AM: null, PM: null, lock: false };
    const base = { key: pos.id, kind: 'POS', pos, group: C.posGroup(pos), label: pos.label };
    const selAM = candidateSelect(c, cd, Object.assign({ half: 'AM' }, base), cur.AM);
    const selPM = candidateSelect(c, cd, Object.assign({ half: 'PM' }, base), cur.PM);
    const same = h('input', { type: 'checkbox', checked: cur.AM === cur.PM });
    const sync = () => { if (same.checked) selPM.value = selAM.value; selPM.disabled = same.checked; };
    selAM.addEventListener('change', sync);
    same.addEventListener('change', sync);
    sync();
    openDialog(pos.label + ' – ' + dayTitle(cd), [
      field('Dopoledne', selAM),
      h('label', { class: 'check' }, same, 'stejný lékař celý den'),
      field('Odpoledne', selPM),
      h('p', { class: 'muted small' }, 'Uložená buňka je ručně nastavená – nový návrh ji nezmění. „Odemknout“ ji vrátí návrhu.'),
    ], [
      { label: 'Uložit', primary: true, onclick: () => { dA[pos.id] = { AM: selAM.value || null, PM: (same.checked ? selAM.value : selPM.value) || null, lock: true }; commit(); } },
      { label: 'Vymazat', onclick: () => { dA[pos.id] = { AM: null, PM: null, lock: true }; commit(); } },
      cur.lock ? { label: 'Odemknout', onclick: () => { cur.lock = false; dA[pos.id] = cur; commit(); } } : null,
      { label: 'Zrušit' },
    ]);
  }

  function editClinic(c, cd, col) {
    const dA = dayAssign(cd.day);
    const slots = C.daySlots(c, cd).filter(s => s.kind === 'CLINIC' && s.clinic.name === col.name && s.half === col.half);
    const sels = slots.map(s => ({ s, sel: candidateSelect(c, cd, s, dA[s.key] && dA[s.key][s.half]) }));
    const closed = slots.every(s => C.isClosed(dA, s));
    const locked = !closed && slots.some(s => dA[s.key] && dA[s.key].lock);
    const usual = slots.map(s => s.clinic.usual && c.byId[s.clinic.usual]).filter(Boolean).map(e => e.surname);
    openDialog(col.label + ' – ' + dayTitle(cd), (closed ? [h('div', { class: 'callout' }, 'Ambulance je tento den zavřená (zrušená). Uložením lékaře ji znovu otevřete.')] : [])
      .concat(sels.map((x, i) => field(sels.length > 1 ? 'Lékař ' + (i + 1) : 'Lékař', x.sel)), [
        h('p', { class: 'muted small' }, 'Obvykle: ' + (usual.length ? usual.join(', ') : 'nikdo (Nastavení → Ambulance)') +
          '. Lékař s ambulancí nemůže mít ve stejném půldni JIP, Konz ani jinou ambulanci. „Zavřeno“ = ambulance se ten den ruší a neobsazuje.'),
      ]), [
      { label: 'Uložit', primary: true, onclick: () => { for (const x of sels) dA[x.s.key] = { AM: null, PM: null, [x.s.half]: x.sel.value || null, lock: true }; commit(); } },
      closed ? { label: 'Otevřít', title: 'Ambulance se koná – návrh ji znovu obsadí', onclick: () => { for (const x of sels) delete dA[x.s.key]; commit(); } }
        : { label: 'Zavřeno', title: 'Ambulance se tento den ruší', onclick: () => { for (const x of sels) dA[x.s.key] = { AM: null, PM: null, lock: true, closed: true }; commit(); } },
      locked ? { label: 'Odemknout', onclick: () => { for (const x of sels) if (dA[x.s.key]) dA[x.s.key].lock = false; commit(); } } : null,
      { label: 'Zrušit' },
    ]);
  }

  function editOdd(c, cd) {
    const dA = dayAssign(cd.day);
    const cur = new Set((dA.ODD && dA.ODD.ids) || []);
    const jip = new Set();
    for (const s of C.daySlots(c, cd)) if (s.group === 'JIP' && dA[s.key] && dA[s.key][s.half]) jip.add(dA[s.key][s.half]);
    const listBox = h('div', { class: 'checklist' });
    const boxes = [];
    const fill = () => {
      listBox.replaceChildren();
      boxes.length = 0;
      for (const e of state.S.employees) {
        if (!C.isActive(e)) continue;
        if (!state.oddShowAll && !C.hasComp(e, 'ODD') && !cur.has(e.id)) continue;
        const why = [];
        if (jip.has(e.id)) why.push('má JIP');
        else if (e.id === C.jipJunior(c)) why.push('JIP mladší měsíce');
        const bl = C.HALVES.map(hh => C.dailyBlockers(c, e, cd, hh));
        if (bl[0].length && bl[1].length) why.push(bl[0].join(', '));
        if (!C.hasComp(e, 'ODD')) why.push('bez kompetence');
        const cb = h('input', { type: 'checkbox', checked: cur.has(e.id), onchange: ev => { if (ev.target.checked) cur.add(e.id); else cur.delete(e.id); } });
        boxes.push(cb);
        listBox.append(h('label', null, cb, h('span', null, e.abbr + ' – ' + e.surname, why.length ? h('span', { class: 'why' }, ' (' + why.join(', ') + ')') : null)));
      }
    };
    fill();
    const all = h('input', { type: 'checkbox', checked: state.oddShowAll, onchange: ev => { state.oddShowAll = ev.target.checked; fill(); } });
    openDialog('Oddělení – ' + dayTitle(cd), [
      listBox,
      h('label', { class: 'check muted' }, all, 'zobrazit i lékaře bez kompetence „Oddělení“'),
      h('p', { class: 'muted small' }, 'Lékař, který má ten den JIP, nesmí být na oddělení.'),
    ], [
      { label: 'Uložit', primary: true, onclick: () => { dA.ODD = { ids: state.S.employees.filter(e => cur.has(e.id)).map(e => e.id), lock: true }; commit(); } },
      dA.ODD && dA.ODD.lock ? { label: 'Odemknout', onclick: () => { dA.ODD.lock = false; commit(); } } : null,
      { label: 'Zrušit' },
    ]);
  }

  function editNote(c, cd) {
    const auto = (C.absenceSummary(c)[cd.day] || []).join(', ');
    const ta = h('textarea', { rows: 3, value: state.M.notes[cd.day] || '', placeholder: 'např. Frý – Kol, Kov UZV' });
    openDialog('Stáže, dovolená – ' + dayTitle(cd), [
      field('Automaticky z tabulky nepřítomností', h('div', null, auto || h('span', { class: 'muted' }, '(nic)'))),
      field('Vlastní poznámka (připojí se za automatický text)', ta),
    ], [
      { label: 'Uložit', primary: true, onclick: () => { const v = ta.value.trim(); if (v) state.M.notes[cd.day] = v; else delete state.M.notes[cd.day]; commit(); } },
      { label: 'Zrušit' },
    ]);
  }

  function editService(c, cd, type) {
    const cur = (state.M.services[cd.day] || {})[type] || null;
    let val = cur;
    const sel = serviceSelect(c, cd, type, cur, v => { val = v; });
    openDialog(C.SERVICE_LABEL[type] + ' – ' + dayTitle(cd), [field('Lékař', sel)], [
      { label: 'Uložit', primary: true, onclick: () => setService(cd.day, type, val) },
      { label: 'Zrušit' },
    ]);
  }

  // ============================================================ přehled
  function viewStats(c) {
    const st = C.computeStats(c);
    const cols = [['ST', 'Služby starší'], ['ML', 'Služby mladší'], ['WE', 'z toho víkend/svátek'], ['JIP', 'JIP (dny)'], ['KONZ', 'Konz (dny)'],
      ['CLIN', 'Ambulance (půldny)'], ['ODD', 'Oddělení (dny)'], ['ABS', 'Nepřítomen (prac. dny)'], ['POST', 'Volno po službě (prac. dny)']];
    const rows = state.S.employees.map(e => h('tr', { class: C.isActive(e) ? '' : 'inactive' },
      h('td', null, C.fullName(e) + ' (' + e.abbr + ')'),
      cols.map(([k]) => h('td', null, st[e.id][k] ? String(st[e.id][k]).replace('.', ',') : ''))));
    return h('div', { class: 'view' }, card('Přehled – ' + C.monthTitle(state.M.year, state.M.month),
      h('p', { class: 'muted' }, 'Počty podle aktuálního rozpisu. Pomůže zkontrolovat rovnoměrné rozložení služeb a pozic.'),
      h('div', { class: 'scroll' }, h('table', { class: 'grid stats' },
        h('thead', null, h('tr', null, h('th', null, 'Lékař'), cols.map(([, l]) => h('th', null, l)))), h('tbody', null, rows)))));
  }

  // ============================================================ nastavení
  function bindText(obj, key, onChange) {
    return h('input', { type: 'text', value: obj[key] == null ? '' : obj[key], oninput: e => { obj[key] = e.target.value; save(); if (onChange) onChange(); } });
  }
  function bindNumber(obj, key, min, max, allowEmpty) {
    return h('input', {
      type: 'number', min, max, value: obj[key] == null ? '' : obj[key],
      oninput: e => { const v = e.target.value; obj[key] = v === '' ? (allowEmpty ? null : min) : Number(v); save(); },
    });
  }
  function bindCheck(obj, key, onChange) {
    return h('input', { type: 'checkbox', checked: !!obj[key], onchange: e => { obj[key] = e.target.checked; save(); if (onChange) onChange(); } });
  }
  function toggleIn(arr, val, on) {
    const i = arr.indexOf(val);
    if (on && i < 0) arr.push(val);
    if (!on && i >= 0) arr.splice(i, 1);
  }

  function viewSettings() {
    const S = state.S;
    const out = h('div', { class: 'view settings' });

    const usualPosOpts = [{ value: C.JUNIOR, label: '★ JIP mladší měsíce' }]
      .concat(S.employees.map(e => ({ value: e.id, label: e.surname + ' (' + e.abbr + ')' })));
    out.append(h('div', { class: 'cols2 fit-right' },
      card('Obecné', h('div', { class: 'form-grid' },
        h('label', { class: 'field wide' }, h('span', null, 'Oddělení (nadpis rozpisu)'), bindText(S, 'department')),
        field('Min. lékařů na JIP (každý půlden)', bindNumber(S, 'jipMin', 1, 6)),
        field('Min. lékařů na oddělení', bindNumber(S, 'oddMin', 0, 30)),
        h('label', { class: 'field wide' }, h('span', null, 'Dopoledne / odpoledne v rozpisu'),
          selectEl(C.HALF_VIEWS.map(o => ({ value: o.code, label: o.label })), S.halfView, v => { S.halfView = v; save(); })),
        h('label', { class: 'check wide' }, bindCheck(S, 'showOdd'), 'Zobrazit sloupec Oddělení'))),
      card('Pozice denního provozu',
        h('div', { class: 'scroll' }, h('table', { class: 'grid pos-grid' }, h('thead', null, h('tr', null,
          h('th', null, 'Název sloupce'), h('th', null, 'Požadovaná kompetence'), h('th', null, 'Povinná'),
          h('th', { title: 'Lékař, kterého návrh na tuto pozici dává přednostně' }, 'Přednostně'),
          h('th', { title: 'Pozici nesmí dostat lékař, který má ten den službu (starší nebo mladší)' }, 'Ne v den služby'),
          h('th', { title: 'Stejný lékař nesmí mít pozici dva kalendářní dny po sobě (pátek a pondělí nevadí)' }, 'Ne 2 dny po sobě'))),
          h('tbody', null, S.positions.map(p => h('tr', null,
            h('td', null, bindText(p, 'label')),
            h('td', null, selectEl(C.REQ_OPTIONS.map(o => ({ value: o.code, label: o.label })), p.req, v => { p.req = v; save(); })),
            h('td', { style: { textAlign: 'center' } }, bindCheck(p, 'mandatory')),
            h('td', null, selectEl(usualPosOpts, p.usual || '', v => { p.usual = v || null; save(); }, '—')),
            h('td', { style: { textAlign: 'center' } }, bindCheck(p, 'noService')),
            h('td', { style: { textAlign: 'center' } }, bindCheck(p, 'noConsecutive'))))))),
        h('p', { class: 'muted small' }, 'Pravidlo JIP: každý půlden aspoň ' + S.jipMin + ' lékaři, z toho aspoň jeden s kompetencí JIP starší. ' +
          'Nepovinná pozice se obsadí, kdykoli je volný lékař s kompetencí; zůstane-li prázdná, není to chyba. ' +
          'Přednostně: lékař, kterého návrh na pozici dá, kdykoli může. „★ JIP mladší měsíce“ = lékař vybraný pro daný měsíc v záložce Rozpis; ten smí jen na tuto pozici. ' +
          '„Ne 2 dny po sobě“: stejný lékař pozici nedostane dva kalendářní dny za sebou (pátek a pondělí nevadí).'))));

    // zaměstnanci
    const clinicNames = [];
    for (const a of S.clinics) if (a.name && clinicNames.indexOf(a.name) < 0) clinicNames.push(a.name);
    const comps = C.BASE_COMPS.map(x => ({ code: x.code, label: x.short, title: x.label, clinic: false }))
      .concat(clinicNames.map(n => ({ code: C.clinicComp(n), label: n, title: 'Ambulance ' + n, clinic: true })));
    const DAYS = [1, 2, 3, 4, 5];
    const head = h('tr', null,
      ['Příjmení', 'Titul', 'Zkratka', 'Jiná jména v tabulkách', 'Pracovní dny', 'Preferuje', 'Max. služeb', 'Aktivní'].map(t => h('th', null, t)),
      comps.map(cp => h('th', { class: 'comp' + (cp.clinic ? ' clinic' : ''), title: cp.title }, cp.label)),
      h('th', null, ''));
    const body = S.employees.map(e => {
      const tr = h('tr', { class: C.isActive(e) ? '' : 'inactive' });
      const aliases = h('input', { type: 'text', value: (e.aliases || []).join(', '), placeholder: 'oddělte čárkou', onchange: ev => { e.aliases = ev.target.value.split(',').map(s => s.trim()).filter(Boolean); save(); } });
      const wd = h('span', { class: 'wd' }, DAYS.map(d => h('label', null, C.ISO_DOW_LABEL[d], h('input', { type: 'checkbox', checked: e.workdays.indexOf(d) >= 0, onchange: ev => { toggleIn(e.workdays, d, ev.target.checked); e.workdays.sort(); save(); } }))));
      append(tr, [
        h('td', { class: 'c-surname' }, bindText(e, 'surname')),
        h('td', { class: 'c-title' }, bindText(e, 'title')),
        h('td', { class: 'c-abbr' }, bindText(e, 'abbr')),
        h('td', { class: 'c-alias' }, aliases),
        h('td', null, wd),
        h('td', null, selectEl(C.PREF_OPTIONS.map(o => ({ value: o.code, label: o.label })), e.pref || '', v => { e.pref = v; save(); })),
        h('td', null, h('input', { type: 'number', class: 'w-xs', min: 0, max: 31, value: e.maxServices == null ? '' : e.maxServices, oninput: ev => { e.maxServices = ev.target.value === '' ? null : Number(ev.target.value); save(); } })),
        h('td', { class: 'chk' }, bindCheck(e, 'active', () => tr.classList.toggle('inactive', !e.active))),
        comps.map(cp => h('td', { class: 'chk', title: e.surname + ': ' + cp.title }, h('input', { type: 'checkbox', checked: C.hasComp(e, cp.code), onchange: ev => { toggleIn(e.comp, cp.code, ev.target.checked); save(); } }))),
        h('td', null, btn('✕', () => {
          if (confirm('Odstranit zaměstnance ' + C.fullName(e) + '? (V uložených rozpisech zůstane jako neznámý.)')) {
            S.employees.splice(S.employees.indexOf(e), 1); save(); render();
          }
        }, 'small icon-only danger', 'Odstranit'))]);
      return tr;
    });
    out.append(card('Zaměstnanci a kompetence',
      h('p', { class: 'muted' }, 'Zaškrtněte, co kdo smí dělat. Jméno se páruje s tabulkami podle příjmení, zkratky nebo „jiných jmen“ (bez ohledu na diakritiku a titul). Pracovní dny: kdy lékař chodí do práce (zkrácené úvazky). Preferuje: kam ho návrh dává přednostně (např. stálí lékaři JIP). Výchozí kompetence jsou odhadnuté z listopadového rozpisu – zkontrolujte je.'),
      h('div', { class: 'scroll' }, h('table', { class: 'grid emp-grid' }, h('thead', null, head), h('tbody', null, body))),
      h('div', { class: 'row', style: { marginTop: '8px' } }, btn('Přidat zaměstnance', () => {
        const name = prompt('Příjmení nového zaměstnance:');
        if (name && name.trim()) { S.employees.push(C.newEmployee(S, name.trim())); save(); render(); }
      }, '', null, 'plus'))));

    // ambulance
    const usualOpts = S.employees.map(e => ({ value: e.id, label: C.fullName(e) }));
    const clinicRows = S.clinics.map(a => h('tr', null,
      h('td', null, h('input', { type: 'text', value: a.name, onchange: ev => renameClinic(a, ev.target.value.trim()) })),
      h('td', null, selectEl([1, 2, 3, 4, 5].map(d => ({ value: String(d), label: C.ISO_DOW_LABEL[d] })), String(a.dow), v => { a.dow = Number(v); save(); })),
      h('td', null, selectEl([{ value: 'AM', label: 'dopoledne' }, { value: 'PM', label: 'odpoledne' }], a.half, v => { a.half = v; save(); render(); })),
      h('td', null, selectEl(usualOpts, a.usual || '', v => { a.usual = v || null; save(); }, '—')),
      h('td', null, btn('✕', () => { S.clinics.splice(S.clinics.indexOf(a), 1); save(); render(); }, 'small icon-only danger', 'Odstranit'))));
    out.append(card('Ambulance (pevný týdenní rozpis)',
      h('p', { class: 'muted' }, 'Každý řádek = jedna ambulance v daný den a půlden, obsazená jedním lékařem s kompetencí stejného názvu (sloupce v tabulce zaměstnanců). Potřebuje-li ambulance dva lékaře, přidejte řádek dvakrát. ' +
        '„Obvykle“ = lékař, kterého rozpis na ambulanci dá. Z této tabulky se ambulance rozepisují jako první: tlačítkem „Rozepsat ambulance“ v záložce Rozpis, nebo samy na začátku „Navrhnout denní provoz“ – teprve zbylí lékaři se rozdělí na Konz a JIP. ' +
        'Ambulance bez obvyklého lékaře (nebo když obvyklý lékař nemůže) zůstane v rozpisu „neobsazeno“; ručně ji lze obsadit kliknutím na buňku. ' +
        'Zrušenou ambulanci označíte v rozpisu kliknutím na buňku → „Zavřeno“. „Uzamknout ambulance“ v záložce Rozpis je zafixuje, takže je nový návrh ani změna Nastavení už nezmění.'),
      h('table', { class: 'grid' }, h('thead', null, h('tr', null, ['Ambulance', 'Den', 'Půlden', 'Obvykle', ''].map(t => h('th', null, t)))), h('tbody', null, clinicRows)),
      h('div', { class: 'row', style: { marginTop: '8px' } }, btn('Přidat ambulanci', () => {
        S.clinics.push({ id: 'a' + Date.now().toString(36), name: 'Nová ambulance', dow: 1, half: 'AM', usual: null }); save(); render();
      }, '', null, 'plus')),
      h('label', { class: 'check', style: { marginTop: '10px' } }, bindCheck(S, 'clinicSubstitute'),
        'Když obvyklý lékař chybí nebo nemůže, navrhnout zástup (jiného lékaře s kompetencí pro ambulanci)')));

    // váhy „Doplnit prázdné služby“ (výchozí: SERVICE_WEIGHTS) a návrhu Konz (výchozí: WEIGHTS v core.js)
    const weightFields = (W, DEF, info, attr) => info.map(w => h('label', { class: 'field' },
      h('span', null, w.label),
      h('input', {
        type: 'number', min: 0, step: 'any', value: W[w.key], [attr]: w.key,
        oninput: e => { const v = e.target.value; if (v !== '' && isFinite(Number(v))) { W[w.key] = Number(v); save(); } },
        // prázdné nebo neplatné pole = výchozí hodnota
        onchange: e => { const v = e.target.value; if (v === '' || !isFinite(Number(v))) { W[w.key] = DEF[w.key]; e.target.value = DEF[w.key]; save(); } },
      }),
      h('small', { class: 'muted small' }, w.help + ' (výchozí ' + DEF[w.key] + ')')));
    const weightGrid = fields => h('div', { class: 'form-grid', style: { alignItems: 'start', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' } }, fields);
    const DEF = C.SERVICE_WEIGHTS;
    out.append(card('Doplňování služeb – váhy',
      h('p', { class: 'muted' }, 'Tlačítko „Doplnit prázdné služby“ (záložka Služby) vybírá mezi lékaři, kteří službu smějí mít, toho s nejnižším skóre: ' +
        'rovnoměrnost × počet jeho služeb + rovnoměrnost víkendů × počet jeho víkendových služeb + penalizace služby ob den + náhoda. ' +
        'Vyšší číslo = silnější vliv. Pevná pravidla (kompetence, nepřítomnost, služba den předem a den poté, Max. služeb) platí vždy.'),
      weightGrid(weightFields(S.serviceWeights, DEF, C.SERVICE_WEIGHT_INFO, 'data-weight')),
      h('div', { class: 'row', style: { marginTop: '10px' } },
        btn('Výchozí hodnoty', () => { S.serviceWeights = Object.assign({}, DEF); save(); render(); }, 'ghost', 'Vrátit váhy na ' + Object.keys(DEF).map(k => DEF[k]).join(' / '), 'eraser'),
        h('span', { class: 'muted small' }, 'Příklady: víc náhody → Náhoda 12–15; služby ob den spíš vůbec → Penalizace 30; pokaždé stejný výsledek → Náhoda 0.'))));
    const DDEF = C.dailyWeightDefaults();
    out.append(card('Návrh Konz – váhy',
      h('p', { class: 'muted' }, 'Tlačítka „Navrhnout denní provoz“ a „Jiná varianta“ (záložka Rozpis) dávají na Konz 1 a Konz 2 lékaře s nejnižší „cenou“. ' +
        'Tyto váhy se k ceně přičítají jako penalizace – vyšší číslo = návrh se tomu víc vyhýbá. Týden = pondělí až pátek (jen dny tohoto měsíce). ' +
        'Pevná pravidla (kompetence Konz 1 / Konz 2, nepřítomnost, den po službě, Konz 1 ne v den služby a ne 2 dny po sobě) platí vždy. ' +
        'Pro srovnání: přednost podle sloupce „Preferuje“ je 30, stejné místo dopoledne i odpoledne 40.'),
      weightGrid(weightFields(S.dailyWeights, DDEF, C.DAILY_WEIGHT_INFO, 'data-dweight')),
      h('div', { class: 'row', style: { marginTop: '10px' } },
        btn('Výchozí hodnoty', () => { S.dailyWeights = Object.assign({}, DDEF); save(); render(); }, 'ghost', 'Vrátit váhy na ' + Object.keys(DDEF).map(k => DDEF[k]).join(' / '), 'eraser'),
        h('span', { class: 'muted small' }, 'Příklady: Konz 1 přísněji jen 1× týdně → 200; dvojice ještě pestřejší → 100; stejné rozdělení jako před 27. 12. 2026 → první tři pole 0.'))));

    // texty nepřítomností
    const labelsTa = h('textarea', { rows: 8, value: S.absenceLabels.map(l => l.from + ' = ' + l.to).join('\n'),
      onchange: ev => {
        S.absenceLabels = ev.target.value.split(/\r?\n/).map(line => { const i = line.indexOf('='); return i < 0 ? null : { from: line.slice(0, i).trim(), to: line.slice(i + 1).trim() }; }).filter(x => x && x.from);
        save();
      } });
    const ignoreTa = h('textarea', { rows: 3, value: S.ignoreTexts.join('\n'), onchange: ev => { S.ignoreTexts = ev.target.value.split(/\r?\n/).map(s => s.trim()).filter(Boolean); save(); } });
    const ignoreColTa = h('textarea', { rows: 2, value: S.ignoreColumns.join('\n'), onchange: ev => { S.ignoreColumns = ev.target.value.split(/\r?\n/).map(s => s.trim()).filter(Boolean); save(); } });
    out.append(h('div', { class: 'cols2' },
      card('Texty nepřítomností → sloupec „Stáže, dovolená“',
        h('p', { class: 'muted' }, 'Jeden převod na řádek: „text v tabulce = text ve výstupu“. Prázdná pravá strana = jen jméno a dny (dovolená). Ostatní texty se převezmou beze změny.'),
        labelsTa),
      card('Ignorovat',
        h('p', { class: 'muted' }, 'Texty v buňkách, které nejsou nepřítomnost (stačí začátek textu, jeden na řádek):'), ignoreTa,
        h('p', { class: 'muted' }, 'Sloupce tabulky, které nejsou zaměstnanci (jméno v záhlaví):'), ignoreColTa)));

    out.append(cloudCard());

    // záloha
    const bkIn = h('input', { type: 'file', accept: '.json', style: { display: 'none' }, onchange: e => { const f = e.target.files[0]; if (f) importBackup(f); e.target.value = ''; } });
    out.append(card('Záloha a přenos na jiný počítač',
      h('p', { class: 'muted' }, sync && sync.linked()
        ? 'Data se ukládají v tomto prohlížeči a na Google Disku (viz výše). Soubor .json se hodí jako záloha navíc nebo pro přenos do verze otevřené ze souboru (zálohu lze také přetáhnout do okna).'
        : 'Nastavení i rozpracované měsíce se ukládají jen v tomto prohlížeči na tomto počítači. Pro přenos nebo zálohu použijte soubor .json (tlačítka zde nebo vlevo dole v postranním panelu; zálohu lze také přetáhnout do okna), nebo připojte Google Disk.'),
      h('div', { class: 'row' },
        btn('Stáhnout zálohu (vše)', () => exportBackup(true), 'primary', null, 'download'),
        btn('Stáhnout jen nastavení', () => exportBackup(false), '', null, 'download'),
        btn('Načíst zálohu ze souboru .json…', () => bkIn.click(), '', null, 'upload'), bkIn),
      h('div', { class: 'row' },
        btn('Smazat data měsíce ' + C.monthTitle(state.M.year, state.M.month), () => {
          if (confirm('Smazat nepřítomnosti, služby a rozpis pro ' + C.monthTitle(state.M.year, state.M.month) + '?')) {
            lsDel(KEY_MONTH + C.monthKey(state.M.year, state.M.month));
            state.M = C.newMonth(state.M.year, state.M.month); save(); render();
          }
        }, 'ghost danger', null, 'trash'),
        btn('Obnovit výchozí nastavení', () => {
          if (confirm('Vrátit nastavení (zaměstnanci, kompetence, ambulance…) do výchozího stavu?')) { state.S = C.defaultSettings(); save(); render(); }
        }, 'ghost danger', null, 'trash'))));
    return out;
  }

  function renameClinic(a, name) {
    const S = state.S;
    const old = a.name;
    if (!name || name === old) return;
    const others = S.clinics.filter(x => x !== a && x.name === old).length;
    a.name = name;
    if (!others) {
      for (const e of S.employees) {
        const i = e.comp.indexOf(C.clinicComp(old));
        if (i >= 0) e.comp[i] = C.clinicComp(name);
      }
    }
    save();
    render();
  }

  function exportBackup(withMonths) {
    saveNow();
    const months = {};
    if (withMonths) for (const k of lsKeys()) if (k.indexOf(KEY_MONTH) === 0) months[k.slice(KEY_MONTH.length)] = lsGet(k);
    const data = { app: 'rozpis', version: 1, exported: new Date().toISOString(), settings: state.S, months };
    const d = new Date();
    const stamp = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    downloadBlob(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }), (withMonths ? 'rozpis-zaloha-' : 'rozpis-nastaveni-') + stamp + '.json');
  }

  async function importBackup(file) {
    try {
      let data;
      try { data = JSON.parse(await file.text()); } catch (e) { throw new Error('soubor ' + file.name + ' není platný JSON'); }
      if (!data || data.app !== 'rozpis' || !data.settings) throw new Error('soubor ' + file.name + ' není záloha aplikace Rozpis');
      const n = Object.keys(data.months || {}).filter(k => data.months[k]).length;
      if (!confirm('Načíst zálohu ' + file.name + ' z ' + fmtDateTime(data.exported) + '? Přepíše nastavení' + (n ? ' a ' + n + ' ' + plural(n, 'uložený měsíc', 'uložené měsíce', 'uložených měsíců') : '') + ' v tomto prohlížeči.')) return;
      state.S = C.normalizeSettings(data.settings);
      for (const k in data.months || {}) if (data.months[k]) lsSet(KEY_MONTH + k, data.months[k]);
      lsSet(KEY_SETTINGS, state.S);
      state.M = loadMonth(state.M.year, state.M.month);
      render();
      toast('Záloha načtena: nastavení' + (n ? ' + ' + n + ' ' + plural(n, 'měsíc', 'měsíce', 'měsíců') : ''), 'ok');
    } catch (e) { toast('Zálohu nelze načíst: ' + e.message, 'error', 9000); }
  }

  // ============================================================ nápověda
  function viewHelp() {
    const li = t => h('li', null, t);
    return h('div', { class: 'view help' }, card('Jak na to',
      h('ol', null,
        li('Vpravo nahoře vyberte měsíc (šipkami ‹ ›).'),
        li('Krok 1 Nepřítomnosti: přetáhněte tabulku nepřítomností (.xlsx stažený z Google disku) nebo zadejte odkaz na Google tabulku. List pro daný měsíc se najde sám. Kliknutím na buňku lze nepřítomnost upravit (např. jen dopoledne).'),
        li('Krok 2 Služby: vložte služby starší/mladší zkopírované z tabulky služeb (Ctrl+C → Ctrl+V), nebo je vyberte ručně. Konflikty se ukážou hned.'),
        li('Krok 3 Rozpis: nejdřív „Rozepsat ambulance“ – ambulance se obsadí podle Nastavení → Ambulance (obvyklý lékař, když může). Zrušené ambulance označte kliknutím na buňku → „Zavřeno“, případně upravte lékaře a pak „Uzamknout ambulance“. Potom vyberte „JIP mladší měsíce“ a klikněte na „Navrhnout denní provoz“: ambulance zůstanou, zbylí lékaři se rozdělí na Konz, JIP a oddělení. Každou buňku pak můžete kliknutím upravit – ruční úpravy (modrý roh) nový návrh nepřepíše.'),
        li('Až je vše zelené, „Export do Excelu“ nebo „Tisk / PDF“ (vpravo nahoře v kroku Rozpis). V dialogu vyberete sloupce a orientaci; tisk i PDF se vejdou na jednu stránku A4.')),
      h('h3', null, 'Pravidla, která aplikace hlídá'),
      h('ul', null,
        li('Každý den služba starší i mladší, každá lékařem s odpovídající kompetencí; nikdo nemá obě služby v jednom dni.'),
        li('Den po službě nemá lékař žádnou pozici (ani další službu). Služba posledního dne minulého měsíce se bere ze záložky Služby.'),
        li('Nepřítomný lékař (dovolená, kurz, …) nedostane nic; nepřítomnost jen dopoledne/odpoledne blokuje jen ten půlden.'),
        li('JIP: každý půlden aspoň ' + state.S.jipMin + ' lékaři, z toho aspoň jeden s kompetencí JIP starší. Pokud to jde, obsadí se všechny pozice JIP.'),
        li('JIP mladší měsíce (vybírá se v záložce Rozpis) je na ' + C.juniorLabel(state.S) + ', kdykoli může, a jinou pozici ani oddělení nedostane.'),
        li('Přednostní lékaři pozic (Nastavení → Pozice), např. Ad na JIP 1 a Ben na JIP 2.'),
        li('Konz 1 a Konz 2 jsou obsazené vždy. ' + (state.S.positions.filter(p => p.noService).map(p => p.label).join(', ') || 'Žádnou pozici') + ' nesmí mít lékař, který má ten den službu.'),
        li((state.S.positions.filter(p => p.noConsecutive).map(p => p.label).join(', ') || 'Žádnou pozici') + ' nemá stejný lékař dva dny po sobě (kalendářní dny; pátek a pondělí nevadí).'),
        li('Ambulance podle týdenního rozpisu v Nastavení (dopoledne/odpoledne) se obsazují jako první – mají přednost před Konz a JIP. Dostane je obvyklý lékař; bez něj zůstane „neobsazeno“ (upozornění, ne chyba). Zrušená ambulance = „zavřeno“.'),
        li('V době ambulance nemůže lékař dělat JIP, Konz ani jinou ambulanci; nikdo nemá dvě pozice ve stejném půldni.'),
        li('Na oddělení nesmí být lékař, který má ten den JIP.'),
        li('O víkendech a svátcích se obsazují jen služby.')),
      h('h3', null, 'Ukládání a záloha'),
      h('p', null, 'Vše se ukládá průběžně do prohlížeče na tomto počítači. Pro přenos na jiný počítač: tlačítko „Uložit zálohu“ vlevo dole stáhne soubor .json, „Načíst zálohu“ ho obnoví (soubor lze také přetáhnout do okna). Tabulky na Google disku aplikace nikdy nemění.'),
      h('p', null, 'Online verze (' + ((window.ROZPIS_CONFIG || {}).onlineUrl || 'viz README') + ') umí data ukládat na váš Google Disk do souboru „' + cfgFileName() + '“: tlačítko „Google Disk“ vlevo dole. Pak se změny ukládají samy a na jiném zařízení stačí aplikaci otevřít a připojit stejný účet Google. Když stejný měsíc změníte na dvou zařízeních zároveň, aplikace se zeptá, kterou verzi ponechat.')));
  }

  // ================================================================= export
  async function exportXlsx() {
    if (typeof ExcelJS === 'undefined') { toast('Chybí knihovna ExcelJS.', 'error'); return; }
    if (!exportCols().length) { toast('Vyberte aspoň jeden sloupec pro export.', 'warn'); return; }
    try {
      const wb = await buildWorkbook();
      const buf = await wb.xlsx.writeBuffer();
      const M = state.M;
      downloadBlob(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
        'Rozpis_' + C.monthKey(M.year, M.month) + '_' + C.MONTHS[M.month - 1] + '.xlsx');
    } catch (e) { toast('Export se nezdařil: ' + e.message, 'error'); }
  }

  /** Sestaví sešit ExcelJS: list Rozpis (vzhled podle papírového rozpisu), Přehled, Kontrola. */
  async function buildWorkbook() {
    const c = ctx(), S = state.S, M = state.M;
    const problems = C.checkMonth(c);
    const model = C.rosterModel(c, problems);
    const wb = new ExcelJS.Workbook();
    wb.creator = 'Rozpis služeb';
    wb.created = new Date();
    const thin = { style: 'thin', color: { argb: 'FF000000' } };
    const border = { top: thin, left: thin, bottom: thin, right: thin };
    const solid = argb => ({ type: 'pattern', pattern: 'solid', fgColor: { argb }, bgColor: { argb } });
    const cols = C.exportColumns(model, state.exp.hide); // jen sloupce vybrané pro export
    const ncol = cols.length;

    const ws = wb.addWorksheet('Rozpis', { views: [{ state: 'frozen', ySplit: 4 }] });
    const widths = { DATE: 7.5, DOW: 5, SVC: 13, POS: 8, ODD: 20, CLIN: 10, NOTE: 44 };
    const colWidth = col => (col.kind === 'POS' && col.half ? 6.5 : (widths[col.kind] || 10));
    ws.columns = cols.map(col => ({ width: colWidth(col) }));
    const orient = state.exp.orient === 'portrait' || state.exp.orient === 'landscape' ? state.exp.orient
      : (cols.reduce((s, col) => s + colWidth(col), 0) > 110 ? 'landscape' : 'portrait');
    if (ncol > 1) ws.mergeCells(1, 1, 1, ncol);
    const title = ws.getCell(1, 1);
    title.value = 'Služby lékařů ' + S.department;
    title.font = { bold: true, size: 14 };
    title.alignment = { horizontal: 'center' };
    ws.mergeCells(2, 1, 2, 2);
    ws.getCell(2, 1).value = C.MONTHS[M.month - 1];
    ws.getCell(2, 3).value = M.year;
    for (let i = 1; i <= 3; i++) {
      const cell = ws.getCell(2, i);
      cell.fill = solid('FFFFF2CC'); cell.border = border; cell.font = { bold: true };
      cell.alignment = { horizontal: 'center' };
    }
    const hr = ws.getRow(4);
    cols.forEach((col, i) => {
      const cell = hr.getCell(i + 1);
      cell.value = col.label;
      cell.font = { bold: true };
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      cell.border = border;
    });
    hr.height = 30;
    let anyTwoLines = false;
    model.rows.forEach((r, ri) => {
      const row = ws.getRow(5 + ri);
      let twoLines = false;
      cols.forEach((col, i) => {
        const v = r.cells[col.key];
        const cell = row.getCell(i + 1);
        cell.value = v.text || null;
        cell.border = border;
        const lines = v.text.indexOf('\n') >= 0;
        if (lines) twoLines = true;
        const wrap = col.kind === 'NOTE' || col.kind === 'ODD' || lines;
        cell.alignment = { horizontal: col.kind === 'NOTE' ? 'left' : 'center', vertical: 'middle', wrapText: wrap };
        cell.font = { bold: !r.c.working && (col.kind === 'DATE' || col.kind === 'DOW' || col.kind === 'SVC'), size: col.kind === 'NOTE' ? 9 : 11 };
        if (v.closed || v.vacant) cell.font = { italic: true, size: 9, color: { argb: 'FF666666' } };
        if (!r.c.working) cell.fill = solid('FFD9D9D9');
        else if (v.na) cell.fill = solid('FFF2F2F2');
      });
      if (twoLines) { row.height = 28; anyTwoLines = true; }
    });
    if (anyTwoLines) {
      const note = ws.getCell(5 + model.rows.length + 1, 1);
      note.value = 'Dvě zkratky v buňce: nahoře dopoledne, dole odpoledne.';
      note.font = { italic: true, size: 9 };
    }
    ws.pageSetup = {
      paperSize: 9, orientation: orient,
      fitToPage: true, fitToWidth: 1, fitToHeight: 1, horizontalCentered: true,
      margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 },
    };

    // přehled
    const st = C.computeStats(c);
    const ws2 = wb.addWorksheet('Přehled');
    const heads = [['Lékař', 24], ['Služby starší', 9], ['Služby mladší', 9], ['Víkend/svátek', 9], ['JIP (dny)', 9], ['Konz (dny)', 9], ['Ambulance (půldny)', 11], ['Oddělení (dny)', 9], ['Nepřítomen (prac. dny)', 11], ['Volno po službě', 9]];
    ws2.columns = heads.map(([, w]) => ({ width: w }));
    const h2 = ws2.getRow(1);
    heads.forEach(([l], i) => { const cell = h2.getCell(i + 1); cell.value = l; cell.font = { bold: true }; cell.alignment = { wrapText: true, horizontal: 'center', vertical: 'middle' }; cell.border = border; });
    h2.height = 32;
    S.employees.forEach((e, i) => {
      const s = st[e.id];
      const vals = [e.surname, s.ST, s.ML, s.WE, s.JIP, s.KONZ, s.CLIN, s.ODD, s.ABS, s.POST];
      const row = ws2.getRow(2 + i);
      vals.forEach((v, j) => { const cell = row.getCell(j + 1); cell.value = j === 0 ? v : (v || null); cell.border = border; if (j) cell.alignment = { horizontal: 'center' }; });
    });

    // kontrola
    if (problems.length) {
      const ws3 = wb.addWorksheet('Kontrola');
      ws3.columns = [{ width: 8 }, { width: 12 }, { width: 90 }];
      ws3.getRow(1).values = ['Den', 'Závažnost', 'Popis'];
      ws3.getRow(1).font = { bold: true };
      problems.slice().sort((a, b) => a.day - b.day).forEach((p, i) => {
        ws3.getRow(2 + i).values = [p.day + '. ' + M.month + '.', p.sev === 'error' ? 'chyba' : 'upozornění', p.msg];
      });
    }
    return wb;
  }

  // ================================================================== tisk
  function exportCols() { return C.exportColumns(C.rosterModel(ctx(), []), state.exp.hide); }

  // dialog Export / Tisk: výběr sloupců a orientace stránky
  const EXP_GROUPS = [
    ['Datum a den', k => k === 'DATE' || k === 'DOW'],
    ['Služby', k => k === 'SVC'],
    ['Denní provoz', k => k === 'POS' || k === 'ODD'],
    ['Ambulance', k => k === 'CLIN'],
    ['Další', k => k === 'NOTE'],
  ];
  function openExport(kind) {
    const model = C.rosterModel(ctx(), []);
    const hide = new Set(state.exp.hide);
    const boxes = [];
    const count = h('span', { class: 'muted small' });
    const showCount = () => {
      const n = model.cols.filter(c => !hide.has(c.key)).length;
      count.textContent = 'vybráno ' + n + ' z ' + model.cols.length + ' sloupců';
    };
    const changed = () => { state.exp.hide = Array.from(hide); showCount(); save(); render(); };
    const groups = EXP_GROUPS.map(([title, test]) => {
      const cols = model.cols.filter(c => test(c.kind));
      if (!cols.length) return null;
      return h('div', { class: 'exp-group' }, h('div', { class: 'exp-head' }, title), cols.map(col => {
        const cb = h('input', {
          type: 'checkbox', checked: !hide.has(col.key),
          onchange: e => { if (e.target.checked) hide.delete(col.key); else hide.add(col.key); changed(); },
        });
        boxes.push([col, cb]);
        return h('label', { class: 'check' }, cb, col.label);
      }));
    });
    const setAll = on => {
      for (const [col, cb] of boxes) { cb.checked = on; if (on) hide.delete(col.key); else hide.add(col.key); }
      changed();
    };
    const orient = selectEl([
      { value: 'auto', label: 'automaticky (co nejvíc se vejde)' },
      { value: 'portrait', label: 'na výšku' },
      { value: 'landscape', label: 'na šířku' },
    ], state.exp.orient, v => { state.exp.orient = v; save(); });
    showCount();
    const doXlsx = { label: 'Stáhnout Excel (.xlsx)', primary: kind === 'xlsx', onclick: exportXlsx };
    const doPdf = { label: 'Tisk / uložit PDF', primary: kind === 'pdf', onclick: printRoster };
    openDialog('Export a tisk rozpisu', [
      h('p', { class: 'muted' }, 'Zaškrtněte sloupce, které má obsahovat export do Excelu i tisk / PDF. Rozpis v aplikaci zůstane celý; výběr se pamatuje v tomto prohlížeči.'),
      h('div', { class: 'exp-cols' }, groups),
      h('div', { class: 'row' }, btn('Vybrat vše', () => setAll(true), 'ghost'), btn('Zrušit výběr', () => setAll(false), 'ghost'), count),
      field('Stránka A4', orient),
      h('p', { class: 'muted small' }, 'Tisk se vždy zmenší na jednu stránku A4 (Excel také). PDF uložíte v okně tisku: tiskárna „Uložit jako PDF“ (nebo „Microsoft Print to PDF“).'),
    ], kind === 'pdf' ? [doPdf, doXlsx, { label: 'Zavřít' }] : [doXlsx, doPdf, { label: 'Zavřít' }]);
  }

  /**
   * Tiskový list: rozpis s vybranými sloupci na jednu stránku A4. Změří přirozenou velikost
   * tabulky, zvolí orientaci (automaticky tu, kde je písmo větší) a zmenší ho (CSS zoom),
   * aby se vešel. Vrací { orient, scale } nebo null (žádný sloupec).
   */
  function buildPrintSheet() {
    const old = $('#printSheet');
    if (old) old.remove();
    const c = ctx(), S = state.S, M = state.M;
    const model = C.rosterModel(c, []);
    const cols = C.exportColumns(model, state.exp.hide);
    if (!cols.length) return null;
    const tbody = h('tbody', null, model.rows.map(r => h('tr', { class: r.c.working ? '' : 'off' }, cols.map(col => {
      const cell = r.cells[col.key];
      const parts = cell.text.split('\n');
      const cls = ['c-' + col.kind];
      if (cell.closed || cell.vacant) cls.push('soft');
      if (parts.length > 1) cls.push('halves');
      return h('td', { class: cls.join(' ') }, parts.length > 1 ? parts.map(x => h('div', null, x)) : cell.text);
    }))));
    const inner = h('div', { class: 'ps-inner' },
      h('div', { class: 'ps-title' }, 'Služby lékařů ' + S.department),
      h('div', { class: 'ps-month' }, C.monthTitle(M.year, M.month)),
      // jen čistá tabulka – bez legendy a vysvětlivek pod ní
      h('table', { class: 'ps-table' }, h('thead', null, h('tr', null, cols.map(col => h('th', { class: 'c-' + col.kind }, col.label)))), tbody));
    const sheet = h('div', { id: 'printSheet', class: 'print-sheet', 'aria-hidden': 'true' }, inner);
    document.body.append(sheet);

    // A4 bez okrajů 8 mm: 194 × 281 mm (na výšku); 1 mm = 96/25,4 px
    const MM = 96 / 25.4, A = 194 * MM, B = 281 * MM;
    const table = inner.querySelector('table');
    // všechny řádky dní stejně vysoké jako nejvyšší (dvě zkratky pod sebou, zalomená poznámka)
    const rows = Array.from(tbody.children);
    const sameHeight = () => {
      for (const tr of rows) tr.style.height = '';
      let mx = 0;
      for (const tr of rows) mx = Math.max(mx, tr.getBoundingClientRect().height);
      // +1 px rezerva: při tisku se písmo může vykreslit o chlup jinak a řádek by se natáhl
      for (const tr of rows) tr.style.height = Math.ceil(mx + 1) + 'px';
    };
    const setWidth = wpx => { inner.style.width = wpx + 'px'; sameHeight(); };
    const fit = (pw, ph) => {
      let s = 1;
      for (let i = 0; i < 5; i++) { // šířka sazby = šířka stránky / zmenšení; zalomení mění výšku → pár kroků
        setWidth(pw / s);
        const w = Math.max(pw / s, table.scrollWidth), hh = inner.scrollHeight;
        const ns = Math.min(1, pw / w, ph / hh);
        if (Math.abs(ns - s) < 0.002) { s = ns; break; }
        s = ns;
      }
      return s;
    };
    let orient = state.exp.orient;
    if (orient !== 'portrait' && orient !== 'landscape') orient = fit(B, A) > fit(A, B) * 1.02 ? 'landscape' : 'portrait';
    const pw = orient === 'landscape' ? B : A, ph = orient === 'landscape' ? A : B;
    const scale = fit(pw, ph) * 0.97; // rezerva na rozdíly vykreslení při tisku
    setWidth(pw / scale);
    inner.style.zoom = String(scale);
    $('#page-style').textContent = '@page { size: A4 ' + orient + '; margin: 8mm; }';
    return { orient, scale };
  }
  function printRoster() {
    if (!buildPrintSheet()) { toast('Vyberte aspoň jeden sloupec pro tisk.', 'warn'); return; }
    window.print();
  }
  // tisk z nabídky prohlížeče (Ctrl+P) také vytiskne rozpis
  window.addEventListener('beforeprint', () => { if (!$('#printSheet')) buildPrintSheet(); });
  window.addEventListener('afterprint', () => { const s = $('#printSheet'); if (s) s.remove(); });

  // ========================================================= pro testování
  window.RozpisApp = {
    state, render, ctx, buildWorkbook, importServicesText, importServicesFile, propose, setTab, loadFromGoogle,
    importBackup, openFile, firstRun, sync, saveNow, openExport, buildPrintSheet, proposeClinicsNow, lockClinics,
    loadWorkbookBuffer: async (buf, name) => {
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(buf);
      state.wb = wb; state.wbName = name; state.wbSheets = wb.worksheets.map(w => w.name);
      applyWorkbook(true);
    },
    changeMonth,
  };

  render();
  if (sync) {
    sync.refresh();
    if (sync.linked() && Drive.hasToken()) sessionConnected = true;
    Drive.ready().then(() => {
      if (!sync.linked()) return;
      if (Drive.hasToken()) sync.run();
      else promptConnect();
    }, e => toast('Google Disk: ' + e.message, 'error', 9000));
  }
  if (firstRun && !(sync && sync.linked())) welcome();
})();
