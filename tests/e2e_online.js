/*
 * End-to-end scénář online verze s Google Diskem (náhrada: tests/fake_google.js).
 * Spouští tests/e2e_firefox.py po krocích přes znovunačtení stránky; krok je ve
 * window.__PHASE__, výsledek se zapíše do window.__E2E__.
 */
(async () => {
  const R = window.RozpisApp, F = window.__fakeGoogle;
  const log = [];
  window.__E2E_PARTIAL__ = log; // pro hlášení při vypršení času
  const errors = [];
  window.addEventListener('error', e => errors.push(String(e.message)));
  const check = (cond, msg) => log.push((cond ? 'ok   ' : 'FAIL ') + msg);
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const until = async (fn, ms) => { const t0 = Date.now(); while (Date.now() - t0 < (ms || 8000)) { if (fn()) return true; await sleep(50); } return false; };
  const dlg = document.querySelector('#dlg');
  const button = text => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === text && b.offsetParent !== null);
  const cloudBtn = document.querySelector('#cloudBtn');
  const doc = () => { const f = Object.values(F.load().files).find(x => !x.trashed); return f ? JSON.parse(f.text) : null; };
  const st = () => R.sync.info().state;
  const toNovember = () => {
    for (let i = 0; i < 40 && !(R.state.M.year === 2026 && R.state.M.month === 11); i++) {
      R.changeMonth(R.state.M.year * 12 + R.state.M.month > 2026 * 12 + 11 ? -1 : 1);
    }
  };
  const phase = window.__PHASE__;
  try {
    check(!!R.sync, 'online: synchronizace zapnutá');
    check(!cloudBtn.hidden, 'online: tlačítko Google Disku v panelu');

    if (phase === 'A') {
      // 1. zařízení: má vlastní data, pak připojí Disk
      check(dlg.open && !!button('Připojit Google Disk'), 'uvítání nabízí Google Disk');
      button('Začít s ukázkovým nastavením').click();
      check(st() === 'off', 'stav „nepřipojeno“');
      toNovember();
      await R.loadWorkbookBuffer(await (await fetch('tests/nepritomnost_ukazka.xlsx')).arrayBuffer(), 'nepritomnost_ukazka.xlsx');
      R.importServicesText(await (await fetch('ukazka/sluzby_listopad2026.txt')).text());
      if (dlg.open) dlg.close();
      R.state.S.department = 'NEURO A';
      R.saveNow();
      cloudBtn.click();
      check(await until(() => st() === 'ok'), 'připojeno a uloženo (stav ' + st() + ')');
      check(F.requests === 1 && F.lastOpt && F.lastOpt.prompt === '', 'jedno okno přihlášení, prompt=""');
      const d1 = doc();
      check(d1 && d1.settings.department === 'NEURO A', 'Disk: nastavení');
      check(d1 && d1.months['2026-11'] && Object.keys(d1.months['2026-11'].services).length === 30, 'Disk: listopad se službami');
      check(d1 && Object.keys(d1.months).length === 1, 'Disk: prázdné měsíce se nenahrály (' + (d1 && Object.keys(d1.months)) + ')');
      check(d1 && d1.months['2026-11'].sheet && d1.months['2026-11'].sheet.name === 'listopad26', 'Disk: list nepřítomností');
      check(cloudBtn.classList.contains('ok') && cloudBtn.textContent.indexOf('Uloženo') >= 0, 'panel: „Uloženo na Disku“');
      // průběžná změna → nahraje se sama
      R.propose(0);
      R.saveNow();
      check(st() === 'pending' || st() === 'sync', 'po změně: čeká na uložení');
      check(await until(() => st() === 'ok' && doc().months['2026-11'].assign && Object.keys(doc().months['2026-11'].assign).length > 0), 'změna rozpisu nahrána');
      R.setTab('settings');
      const panel = document.querySelector('#cloudPanel');
      check(!!panel && panel.textContent.indexOf('ja@example.com') >= 0 && panel.textContent.indexOf('vše uloženo') >= 0, 'Nastavení: účet a stav');
      check(!!panel.querySelector('a[href*="drive.google.com"]'), 'Nastavení: odkaz na soubor');
    }

    if (phase === 'B') {
      // 2. zařízení: prázdný prohlížeč → připojit → data z Disku
      check(dlg.open && !!button('Připojit Google Disk'), 'nové zařízení: uvítání s Google Diskem');
      button('Připojit Google Disk').click();
      check(await until(() => st() === 'ok'), 'připojeno (stav ' + st() + ')');
      check(R.state.S.department === 'NEURO A', 'nastavení převzato z Disku');
      toNovember();
      check(Object.keys(R.state.M.services).length === 30 && Object.keys(R.state.M.assign).length > 0, 'listopad převzat z Disku');
      const toasts = document.querySelector('#toasts').textContent;
      check(toasts.indexOf('Načteno z Google Disku') >= 0, 'hlášení „Načteno z Google Disku“');

      // změna z „jiného zařízení“ zapsaná přímo do souboru na Disku + jiná změna zde = konflikt
      const D = F.load(), f = Object.values(D.files)[0], d = JSON.parse(f.text);
      d.settings.department = 'NEURO DISK';
      d.revs.settings = new Date().toISOString() + '#jine';
      f.text = JSON.stringify(d); f.version += 1; f.mt = Date.now();
      F.save(D);
      R.state.S.department = 'NEURO ZDE';
      R.saveNow();
      const running = R.sync.run(); // čeká na volbu v dialogu
      check(await until(() => dlg.open && dlg.textContent.indexOf('Změny na dvou místech') >= 0), 'konflikt: dialog s volbou verze');
      check(dlg.textContent.indexOf('Nastavení') >= 0, 'konflikt: týká se nastavení');
      button('Ponechat verzi z Google Disku').click();
      await running;
      check(await until(() => st() === 'ok'), 'konflikt vyřešen (stav ' + st() + ')');
      check(R.state.S.department === 'NEURO DISK', 'zvolená verze z Disku platí');
      check(doc().settings.department === 'NEURO DISK', 'Disk beze změny');

      // změna z jiného zařízení bez konfliktu → převezme se při kontrole
      const D2 = F.load(), f2 = Object.values(D2.files)[0], dd = JSON.parse(f2.text);
      dd.months['2026-11'].notes = { 3: 'poznámka z telefonu' };
      dd.revs['2026-11'] = new Date().toISOString() + '#tel';
      f2.text = JSON.stringify(dd); f2.version += 1; F.save(D2);
      await R.sync.run();
      check(await until(() => R.state.M.notes && R.state.M.notes[3] === 'poznámka z telefonu'), 'změna z jiného zařízení převzata');
    }

    if (phase === 'C') {
      // znovunačtení stránky: token v kartě platí (ještě 3 min) → bez dotazu, data aktuální
      check(!dlg.open, 'po znovunačtení žádný dialog');
      check(await until(() => st() === 'ok'), 'po znovunačtení synchronizováno (stav ' + st() + ')');
      check(F.requests === 0, 'bez nového okna přihlášení');
      check(R.state.S.department === 'NEURO DISK', 'data zachována');
      // token brzy vyprší → první kliknutí ho obnoví
      document.querySelector('#main').click();
      check(await until(() => F.requests === 1), 'kliknutí obnovilo končící přihlášení');
      check(F.lastOpt && F.lastOpt.login_hint === 'ja@example.com', 'obnovení s login_hint');
      await sleep(100);
      document.querySelector('#main').click();
      await sleep(100);
      check(F.requests === 1, 'další kliknutí už okno neotevře');
    }

    if (phase === 'D') {
      // nová karta (bez tokenu): dotaz na připojení
      check(await until(() => dlg.open && dlg.textContent.indexOf('Připojte se') >= 0), 'bez tokenu: dotaz na připojení');
      check(st() === 'auth' && cloudBtn.classList.contains('warn'), 'panel: „Připojit Disk“');
      button('Pokračovat bez připojení').click();
      R.state.S.department = 'NEURO OFFLINE';
      R.saveNow();
      check(R.sync.info().pending === 1 && st() === 'auth', 'změna bez připojení čeká');
      check(F.requests === 0, 'bez okna přihlášení po „bez připojení“');
      document.querySelector('#main').click();
      await sleep(100);
      check(F.requests === 0, 'kliknutí do stránky okno neotevře');
      cloudBtn.click();
      check(await until(() => st() === 'ok'), 'připojeno tlačítkem v panelu');
      check(doc().settings.department === 'NEURO OFFLINE', 'čekající změna nahrána');
      // odpojení
      R.setTab('settings');
      window.confirm = () => true;
      button('Odpojit toto zařízení').click();
      check(!R.sync.linked() && st() === 'off', 'odpojeno');
      check(R.state.S.department === 'NEURO OFFLINE', 'data v prohlížeči zůstala');
      check(!!F.revoked, 'token zrušen');
    }

    if (phase === 'E') {
      // kolega: soubor vlastníka je s ním sdílený jen ke čtení
      const before = F.load().log.length, nFiles = Object.keys(F.load().files).length;
      check(dlg.open && !!button('Otevřít sdílený rozpis…'), 'uvítání nabízí sdílený rozpis');
      button('Otevřít sdílený rozpis…').click();
      check(await until(() => st() === 'ok' && R.sync.info().shared), 'sdílený rozpis otevřen (stav ' + st() + ')');
      check(F.pickerShown === 1, 'výběr souborů Google zobrazen');
      const i = R.sync.info();
      check(i.readOnly && i.owner === 'vlastnik@example.com', 'jen ke čtení, vlastník známý');
      check(R.state.S.department === 'NEURO OFFLINE', 'data vlastníka načtena');
      check(Object.keys(F.load().files).length === nFiles, 'kolega si nevytvořil vlastní soubor');
      check(cloudBtn.textContent.indexOf('Jen ke čtení') >= 0, 'panel: „Jen ke čtení“');
      R.state.S.department = 'ZMENA CTENARE';
      R.saveNow();
      await R.sync.run();
      check(R.state.S.department === 'NEURO OFFLINE', 'změna čtenáře vrácena podle Disku');
      check(document.querySelector('#toasts').textContent.indexOf('jen ke čtení') >= 0, 'hlášení „jen ke čtení“');
      check(!F.load().log.slice(before).some(x => x.indexOf('PATCH') === 0 || x.indexOf('POST') === 0), 'čtenář nic nenahrál');
      R.setTab('settings');
      const panel = document.querySelector('#cloudPanel');
      check(panel.textContent.indexOf('sdílený od vlastnik@example.com') >= 0 && panel.textContent.indexOf('jen ke čtení') >= 0, 'Nastavení: sdílený soubor jen ke čtení');
      check(!!button('Přestat používat sdílený rozpis'), 'Nastavení: přestat používat sdílený rozpis');
    }

    const fe = F.load().errors;
    check(fe.length === 0, 'požadavky na Drive API ve správném tvaru' + (fe.length ? ': ' + fe.join('; ') : ''));
    check(errors.length === 0, 'bez chyb JavaScriptu' + (errors.length ? ': ' + errors.join('; ') : ''));
  } catch (e) {
    log.push('FAIL výjimka: ' + e.message + '\n' + e.stack);
  }
  window.__E2E__ = '[' + phase + ']\n' + log.join('\n');
})();
