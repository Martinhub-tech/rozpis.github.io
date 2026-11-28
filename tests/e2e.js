/*
 * End-to-end scénář pro Rozpis.html (spouští tests/e2e_firefox.py, nebo ručně
 * v konzoli prohlížeče u Rozpis.html otevřeného přes http://).
 * Výsledek zapíše do window.__E2E__.
 */
(async () => {
  const R = window.RozpisApp, C = window.RozpisCore;
  const log = [];
  const errors = [];
  window.addEventListener('error', e => errors.push(String(e.message)));
  const check = (cond, msg) => log.push((cond ? 'ok   ' : 'FAIL ') + msg);
  try {
    // první spuštění: nabídka načtení zálohy
    const dlg = document.querySelector('#dlg');
    check(R.firstRun && dlg.open && dlg.textContent.indexOf('Načíst zálohu ze souboru') >= 0, 'první spuštění: nabídka načtení zálohy');
    [...dlg.querySelectorAll('.dlg-actions button')].find(b => b.textContent === 'Začít s ukázkovým nastavením').click();
    check(!dlg.open, 'nabídka zavřena');
    check(!!document.querySelector('#loadBackup') && !!document.querySelector('#saveBackup'), 'tlačítka zálohy v horní liště');

    // nastavit listopad 2026
    for (let i = 0; i < 40 && !(R.state.M.year === 2026 && R.state.M.month === 11); i++) {
      R.changeMonth(R.state.M.year * 12 + R.state.M.month > 2026 * 12 + 11 ? -1 : 1);
    }
    check(R.state.M.month === 11 && R.state.M.year === 2026, 'měsíc listopad 2026');

    const buf = await (await fetch('tests/nepritomnost_ukazka.xlsx')).arrayBuffer();
    await R.loadWorkbookBuffer(buf, 'nepritomnost_ukazka.xlsx');
    const fix = await (await fetch('tests/fixture.json')).json();
    check(JSON.stringify(R.state.M.sheet) === JSON.stringify(fix.sheets.listopad26), 'xlsx přes ExcelJS = fixture (listopad26)');
    check(JSON.stringify(R.state.M.sheetNext) === JSON.stringify(fix.sheets.prosinec26), 'navazující list = fixture (prosinec26)');

    const txt = await (await fetch('ukazka/sluzby_listopad2026.txt')).text();
    R.importServicesText(txt);
    check(Object.keys(R.state.M.services).length === 30, 'služby načteny (30 dní)');
    document.querySelector('#dlg').close();

    R.propose(0);
    const probs = C.checkMonth(R.ctx());
    const bad = probs.filter(p => p.sev === 'error' && !(p.key || '').startsWith('C:'));
    check(bad.length === 0, 'návrh bez chyb mimo ambulance (' + bad.length + ')');

    const wb = await R.buildWorkbook();
    const out = await wb.xlsx.writeBuffer();
    const wb2 = new ExcelJS.Workbook();
    await wb2.xlsx.load(out);
    const ws = wb2.getWorksheet('Rozpis');
    check(ws.getCell(1, 1).value === 'Služby lékařů NEUROLOGIE', 'export: titulek');
    check(ws.getCell(2, 1).value === 'listopad' && ws.getCell(2, 3).value === 2026, 'export: měsíc a rok');
    check(ws.getCell(4, 3).value === 'Služba ST', 'export: záhlaví');
    check(ws.getCell(5, 3).value === 'Benešová' && ws.getCell(5, 4).value === 'Holinská', 'export: 1. 11. služby bez „Dr.“');
    check(ws.getCell(5, 1).fill && ws.getCell(5, 1).fill.fgColor.argb === 'FFD9D9D9', 'export: víkend šedě');
    const lastCol = ws.getRow(4).cellCount;
    check(ws.getCell(4, lastCol).value === 'Stáže, dovolená', 'export: poslední sloupec');
    check(ws.getCell(5 + 23, lastCol).value === 'Ad 24-30. (do 6.12.), Bíl 24.', 'export: text 24. 11.');
    check(!!wb2.getWorksheet('Přehled') && !!wb2.getWorksheet('Kontrola'), 'export: listy Přehled a Kontrola');

    for (const t of ['abs', 'svc', 'roster', 'stats', 'settings', 'help']) {
      R.setTab(t);
      const text = document.querySelector('#main').textContent;
      check(text.length > 50 && text.indexOf('[object') < 0 && text.indexOf('undefined') < 0, 'záložka ' + t);
    }
    // ruční úprava buňky přes dialog
    R.setTab('roster');
    const col = name => [...document.querySelectorAll('.roster thead th')].findIndex(th => th.textContent === name);
    const k1 = col('Konz 1');
    document.querySelector('#r-2').children[k1].click();
    check(dlg.open, 'dialog editace se otevřel');
    const sels = dlg.querySelectorAll('select');
    sels[0].value = 'lukasova'; sels[0].dispatchEvent(new Event('change'));
    const same = dlg.querySelector('input[type=checkbox]');
    if (same.checked) { same.checked = false; same.dispatchEvent(new Event('change')); }
    sels[1].value = 'peskova';
    [...dlg.querySelectorAll('.dlg-actions button')].find(b => b.textContent === 'Uložit').click();
    const v = R.state.M.assign[2].K1;
    check(v.AM === 'lukasova' && v.PM === 'peskova' && v.lock && !dlg.open, 'ruční úprava uložena a zamčena');
    const k1cell = document.querySelector('#r-2').children[k1];
    check(k1cell.classList.contains('halves') && [...k1cell.children].map(d => d.textContent).join('|') === 'Luk|Peš', 'zobrazení Luk nad Peš');
    R.propose(1);
    check(R.state.M.assign[2].K1.AM === 'lukasova' && R.state.M.seed === 1, 'jiná varianta zachovala ruční úpravu');
    check(C.checkMonth(R.ctx()).filter(p => p.sev === 'error' && !(p.key || '').startsWith('C:')).length === 0, 'varianta 1 bez chyb mimo ambulance');

    // JIP mladší měsíce z lišty rozpisu
    const jsel = document.querySelector('.toolbar .junior select');
    jsel.value = 'holinska'; jsel.dispatchEvent(new Event('change'));
    check(R.state.M.jipJunior === 'holinska', 'JIP mladší měsíce vybrán');
    R.propose(0);
    check(R.state.M.assign[3].JIP3.AM === 'holinska' && R.state.M.assign[4].JIP3.PM === 'holinska', 'Hol na JIP 3');
    check(C.checkMonth(R.ctx()).filter(p => p.sev === 'error' && !(p.key || '').startsWith('S:')).length === 0, 'návrh s JIP mladším bez chyb');

    // ambulance: neobsazeno → zavřeno přes dialog
    const sono = col('Sono dop.');
    check(document.querySelector('#r-2').children[sono].textContent === 'neobsazeno', 'ambulance bez lékaře: „neobsazeno“');
    document.querySelector('#r-2').children[sono].click();
    [...dlg.querySelectorAll('.dlg-actions button')].find(b => b.textContent === 'Zavřeno').click();
    check(document.querySelector('#r-2').children[sono].textContent === 'zavřeno' && R.state.M.assign[2]['C:a1'].closed, 'ambulance zavřena');
    R.propose(2);
    check(R.state.M.assign[2]['C:a1'].closed === true, 'zavřená ambulance přežije nový návrh');

    // úprava nepřítomnosti kliknutím v mřížce
    R.setTab('abs');
    const ai = [...document.querySelectorAll('.abs-grid thead th')].findIndex(th => th.textContent === 'Kov');
    const absRow = () => [...document.querySelectorAll('.abs-grid tbody tr')][5];
    absRow().children[ai].click();
    check(R.state.M.absOverrides.kovarova && R.state.M.absOverrides.kovarova[6] === 'AM', 'nepřítomnost 6. 11. → jen dopoledne');
    check(absRow().children[ai].textContent === 'dop', 'mřížka ukazuje „dop“');

    // služby ze souboru xlsx s neznámým jménem → dialog výběru listu → dialog s problémy
    const sw = new ExcelJS.Workbook();
    const sh = sw.addWorksheet('listopad26');
    sh.addRow(['Den', 'Starší', 'Mladší']);
    sh.addRow([30, 'Dr. Kolářová', 'Dr. Neznámý']);
    const sbuf = await sw.xlsx.writeBuffer();
    await R.importServicesFile(new File([sbuf], 'sluzby.xlsx'));
    check(dlg.open && dlg.querySelector('select').value === 'listopad26', 'import služeb: výběr listu');
    [...dlg.querySelectorAll('.dlg-actions button')].find(b => b.textContent === 'Načíst').click();
    check(dlg.open && dlg.textContent.indexOf('Neznámý') >= 0, 'import služeb: hlášení o neznámém jménu zůstane otevřené');
    check(R.state.M.services[30].ST === 'kolarova' && R.state.M.services[30].ML === null, 'import služeb: 30. 11. načten');
    dlg.close();
    R.state.M.services[30].ML = 'riha';

    // uložení do localStorage
    R.setTab('roster');
    window.dispatchEvent(new Event('pagehide'));
    const saved = JSON.parse(localStorage.getItem('rozpis.month.2026-11'));
    check(saved && saved.services[1].ST === 'benesova' && Object.keys(saved.assign).length > 15, 'uloženo v localStorage');

    // načtení zálohy ze souboru .json (jako po přetažení do okna)
    const bk = { app: 'rozpis', version: 1, exported: new Date().toISOString(), settings: JSON.parse(JSON.stringify(R.state.S)), months: { '2026-11': saved } };
    bk.settings.department = 'ZÁLOHA';
    bk.months['2026-11'].notes = { 5: 'z PC sestry' };
    window.confirm = () => true;
    await R.openFile(new File([JSON.stringify(bk)], 'rozpis-zaloha.json', { type: 'application/json' }));
    await new Promise(r => setTimeout(r, 100));
    check(R.state.S.department === 'ZÁLOHA' && R.state.M.notes[5] === 'z PC sestry', 'záloha .json načtena');
    await R.openFile(new File(['{"x":1}'], 'jiny.json'));
    await new Promise(r => setTimeout(r, 100));
    check(R.state.S.department === 'ZÁLOHA' && [...document.querySelectorAll('.toast')].some(t => t.textContent.indexOf('není záloha') >= 0), 'cizí .json odmítnut');
  } catch (e) {
    log.push('FAIL výjimka: ' + e + '\n' + (e.stack || ''));
  }
  check(errors.length === 0, 'bez chyb JavaScriptu ' + errors.join(' | '));
  window.__E2E__ = log.join('\n');
})();
