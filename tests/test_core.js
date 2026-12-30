/*
 * Testy jádra (src/core.js) – běží v gjs (GNOME JavaScript), bez prohlížeče:
 *     gjs tests/test_core.js            (spouštět z kořenové složky projektu)
 * Data: tests/fixture.json (z tests/nepritomnost_ukazka.xlsx, viz make_fixture.py; jména jsou smyšlená)
 *       ukazka/sluzby_listopad2026.txt (služby z listopadového rozpisu)
 */
const GLib = imports.gi.GLib;
const System = imports.system;

const ROOT = (typeof ARGV !== 'undefined' && ARGV[0]) || GLib.get_current_dir();
function read(p) { const [, bytes] = GLib.file_get_contents(ROOT + '/' + p); return new TextDecoder().decode(bytes); }
(0, eval)(read('src/defaults.js'));
(0, eval)(read('src/core.js'));
const C = globalThis.RozpisCore;
const FIX = JSON.parse(read('tests/fixture.json'));
const SERVICES_TXT = read('ukazka/sluzby_listopad2026.txt');

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; print('  ok   ' + name); } catch (e) { failed++; print('  FAIL ' + name + '\n       ' + e.message + (e.stack ? '\n' + e.stack.split('\n').slice(0, 3).join('\n') : '')); }
}
function eq(a, b, msg) {
  const sa = JSON.stringify(a), sb = JSON.stringify(b);
  if (sa !== sb) throw new Error((msg || 'eq') + ': ' + sa + ' !== ' + sb);
}
function ok(v, msg) { if (!v) throw new Error(msg || 'expected truthy'); }

function novemberMonth(S) {
  const M = C.newMonth(2026, 11);
  M.sheet = FIX.sheets.listopad26;
  M.sheetNext = FIX.sheets.prosinec26;
  const ctx0 = C.makeContext(S, M);
  M.services = C.parseServicesText(SERVICES_TXT, ctx0).services;
  return M;
}

/** Nezávislá kontrola pravidel zadání (nepoužívá checkMonth). */
function verifyRules(ctx, opts) {
  opts = opts || {};
  const errs = [];
  const S = ctx.S, M = ctx.M;
  for (const c of ctx.cal) {
    const dA = M.assign[c.day] || {};
    if (!c.working) {
      for (const k in dA) if (k === 'ODD' ? dA.ODD.ids.length : (dA[k].AM || dA[k].PM)) errs.push(c.day + ': obsazeno o víkendu/svátku ' + k);
      continue;
    }
    const slots = C.daySlots(ctx, c);
    const jipIds = new Set();
    const svcToday = [(M.services[c.day] || {}).ST, (M.services[c.day] || {}).ML];
    const J = M.jipJunior;
    for (const h of C.HALVES) {
      const seen = new Set();
      const jip = [];
      for (const s of slots.filter(s => s.half === h)) {
        if (dA[s.key] && dA[s.key].closed) continue;
        const id = dA[s.key] && dA[s.key][h];
        if (!id) { if (s.mandatory && !(opts.ignoreClinics && s.kind === 'CLINIC')) errs.push(c.day + ' ' + h + ': neobsazeno ' + s.key); continue; }
        const e = ctx.byId[id];
        if (s.kind === 'POS' && s.pos.noService && svcToday.indexOf(id) >= 0) errs.push(c.day + ' ' + h + ': ' + id + ' má službu a je na ' + s.key);
        if (J && id === J && !(s.kind === 'POS' && s.pos.usual === C.JUNIOR)) errs.push(c.day + ' ' + h + ': JIP mladší měsíce na ' + s.key);
        if (s.kind === 'POS' && s.pos.noConsecutive && ctx.cal[c.day - 2] && ctx.cal[c.day - 2].working) {
          const pv = (M.assign[c.day - 1] || {})[s.key] || {};
          if (pv.AM === id || pv.PM === id) errs.push(c.day + ' ' + h + ': ' + id + ' má ' + s.key + ' i předchozí den');
        }
        if (seen.has(id)) errs.push(c.day + ' ' + h + ': ' + id + ' dvakrát');
        seen.add(id);
        if (!C.canDo(e, s)) errs.push(c.day + ' ' + h + ': ' + id + ' bez kompetence na ' + s.key);
        if (C.isAbsentHalf(ctx, id, c.day, h)) errs.push(c.day + ' ' + h + ': ' + id + ' nepřítomen');
        if (C.isPostService(ctx, id, c.day)) errs.push(c.day + ' ' + h + ': ' + id + ' po službě');
        if (!C.worksOn(e, c)) errs.push(c.day + ' ' + h + ': ' + id + ' nepracuje v tento den');
        if (s.group === 'JIP') { jip.push(e); jipIds.add(id); }
      }
      if (jip.length < S.jipMin) errs.push(c.day + ' ' + h + ': JIP jen ' + jip.length);
      if (!jip.some(e => C.hasComp(e, 'JIP_ST'))) errs.push(c.day + ' ' + h + ': JIP bez staršího');
    }
    for (const id of (dA.ODD && dA.ODD.ids) || []) {
      if (jipIds.has(id)) errs.push(c.day + ': ' + id + ' na oddělení i JIP');
      if (J && id === J) errs.push(c.day + ': JIP mladší měsíce na oddělení');
    }
  }
  return errs;
}

print('Kalendář');
test('listopad 2026: víkendy a 17. 11. jsou nepracovní (jako šedé řádky ve výstupu)', () => {
  const cal = C.buildCalendar(2026, 11, {});
  eq(cal.filter(c => !c.working).map(c => c.day), [1, 7, 8, 14, 15, 17, 21, 22, 28, 29]);
  eq(cal[0].dowName, 'ne');
  eq(cal[16].holiday, 'Den boje za svobodu a demokracii');
});
test('Velikonoce 2026 a 2027', () => {
  const H26 = C.czechHolidays(2026), H27 = C.czechHolidays(2027);
  eq([H26['4-3'], H26['4-6']], ['Velký pátek', 'Velikonoční pondělí']);
  eq([H27['3-26'], H27['3-29']], ['Velký pátek', 'Velikonoční pondělí']);
});
test('ruční změna dne (volno / pracovní)', () => {
  const cal = C.buildCalendar(2026, 11, { 2: 'off', 7: 'work' });
  eq([cal[1].working, cal[6].working], [false, true]);
});

print('Listy a jména');
test('rozpoznání měsíce z názvu listu', () => {
  eq(C.sheetMonth('listopad26'), { month: 11, year: 2026 });
  eq(C.sheetMonth('duben2026'), { month: 4, year: 2026 });
  eq(C.sheetMonth('červenec26'), { month: 7, year: 2026 });
  eq(C.sheetMonth('červen26'), { month: 6, year: 2026 });
  eq(C.sheetMonth('srpen26q'), { month: 8, year: 2026 });
  eq(C.sheetMonth('Sheet18'), null);
  eq(C.findMonthSheet(FIX.sheetNames, 2026, 11), 'listopad26');
  eq(C.findMonthSheet(FIX.sheetNames, 2027, 4), 'duben27');
  eq(C.findMonthSheet(FIX.sheetNames, 2026, 4), 'duben2026');
  eq(C.guessSheetName(2026, 12), 'prosinec26');
});
test('porovnání jmen (titul, diakritika, zkratka, jiné jméno)', () => {
  const S = C.defaultSettings();
  S.employees.find(e => e.id === 'peskova').aliases = ['Lué'];
  const m = C.buildMatcher(S);
  eq(m('Dr. Holínská').id, 'holinska');
  eq(m('MUDr. Benešová').id, 'benesova');
  eq(m('ben').id, 'benesova');
  eq(m('Ad').id, 'adamova');
  eq(m('Lué').id, 'peskova');
  eq(m('Neznámý'), null);
});

print('Nepřítomnosti (list listopad26)');
const S0 = C.defaultSettings();
const P = C.parseAbsenceSheet(FIX.sheets.listopad26, S0);
const days = id => Object.keys(P.absences[id] || {}).map(Number);
test('všechna jména z tabulky jsou známá', () => eq(P.unknownNames, []));
test('text i samotná barva = nepřítomnost; šedé víkendy ne', () => {
  eq(days('stastna'), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]);
  eq(days('adamova'), [12, 13, 24, 25, 26, 27, 28, 29, 30]);
  eq(P.absences.adamova[13], { label: '', colored: true });
  eq(P.absences.adamova[12].label, 'Kurz');
  eq(days('benesova'), [16, 18, 19, 20, 23]);
  eq(days('bila'), [24, 25, 26]);
  eq(days('riha'), [1, 25, 26, 27]);
  eq(P.absences.zakova[16], { label: 'dov', colored: true });
});
test('ignorované texty („Zákaz dovolených“) nejsou nepřítomnost', () => {
  const model = { name: 't', rows: [[{ v: 'x' }, { v: 'Vávra' }, { v: 'Adamová' }], [{ v: '1' }, { v: 'Zákaz ' }, { v: 'Dovolených ' }], [{ v: '2' }, { v: 'Dov' }]] };
  const r = C.parseAbsenceSheet(model, S0);
  eq(r.absences, { vavra: { 2: { label: 'Dov', colored: false } } });
});
test('neznámé jméno v záhlaví se nahlásí', () => {
  const r = C.parseAbsenceSheet(FIX.sheets.prosinec26, S0);
  eq(r.unknownNames, ['Horáková', 'Lué', 'Králová']);
});

print('Sloupec „Stáže, dovolená“');
test('úseky přes víkendy, barvy, navázání na další měsíc', () => {
  const M = novemberMonth(S0);
  const sum = C.absenceSummary(C.makeContext(S0, M));
  const expect = {
    1: ['Říh 1.'], 2: ['Šťa 2-16.'], 3: ['Vá 3-4. Prim'], 5: ['Nav 5-10.'], 6: ['Kol 6. NV', 'Kov 6.'],
    10: ['Kov 10-12.'], 12: ['Ad 12-13. kurz'], 16: ['Ben 16-23.', 'Žák 16.', 'Luk 16-20.'],
    19: ['Vá 19-20.'], 20: ['Peš 20-23.'], 23: ['Kol 23.'], 24: ['Ad 24-30. (do 6.12.)', 'Bíl 24.'],
    25: ['Vá 25-27. čsns', 'Kol 25-26.', 'Říh 25-27. kongres', 'Bíl 25-26. kongres'],
  };
  eq(sum, expect);
});
test('ruční úprava: přítomen / jen odpoledne', () => {
  const M = novemberMonth(S0);
  M.absOverrides = { kovarova: { 6: 'NONE' }, peskova: { 20: 'PM' } };
  const ctx = C.makeContext(S0, M);
  eq(C.absenceOf(ctx, 'kovarova', 6), null);
  eq(C.isAbsentHalf(ctx, 'peskova', 20, 'AM'), false);
  eq(C.isAbsentHalf(ctx, 'peskova', 20, 'PM'), true);
  const sum = C.absenceSummary(ctx);
  ok(!(sum[6] || []).some(t => t.startsWith('Kov')), 'Kov 6. zmizí');
  ok(sum[20].indexOf('Peš 20. (odp.)') >= 0, JSON.stringify(sum[20]));
});

print('Služby');
test('vložení služeb z textu (s datem, dnem v týdnu a záhlavím)', () => {
  const ctx = C.makeContext(S0, C.newMonth(2026, 11));
  const r = C.parseServicesText(SERVICES_TXT, ctx);
  eq(r.problems, []);
  eq(Object.keys(r.services).length, 30);
  eq(r.services[1], { ST: 'benesova', ML: 'holinska' });
  eq(r.services[27], { ST: 'jelinkova', ML: 'oravcova' });
});
test('vložení bez data, se zkratkami a prázdným řádkem', () => {
  const ctx = C.makeContext(S0, C.newMonth(2026, 11));
  const r = C.parseServicesText('Ben\tHol\n\t\nKol;Peš\nXyz\tŘíh\n', ctx);
  eq(r.services[1], { ST: 'benesova', ML: 'holinska' });
  eq(r.services[2], { ST: null, ML: null });
  eq(r.services[3], { ST: 'kolarova', ML: 'peskova' });
  eq(r.services[4], { ST: null, ML: 'riha' });
  eq(r.problems.length, 1);
});
test('listopadové služby z obrázku jsou podle pravidel v pořádku', () => {
  const M = novemberMonth(S0);
  const probs = C.checkMonth(C.makeContext(S0, M)).filter(p => p.key && p.key.startsWith('S:'));
  eq(probs, []);
});
test('kontrola služeb najde chyby', () => {
  const M = novemberMonth(S0);
  M.services[2] = { ST: 'benesova', ML: 'stastna' };   // Ben 1. i 2.; Šťa nepřítomna; Ben ST i ML ne
  M.services[3] = { ST: 'riha', ML: 'riha' };      // Říh bez ST; stejný lékař
  const msgs = C.checkMonth(C.makeContext(S0, M)).filter(p => p.key && p.key.startsWith('S:')).map(p => p.day + ' ' + p.msg);
  ok(msgs.some(m => m.startsWith('2 ') && m.includes('předchozí den')), msgs.join('|'));
  ok(msgs.some(m => m.startsWith('2 ') && m.includes('nepřítomen')), msgs.join('|'));
  ok(msgs.some(m => m.startsWith('3 ') && m.includes('nemá kompetenci')), msgs.join('|'));
  ok(msgs.some(m => m.startsWith('3 ') && m.includes('starší i mladší')), msgs.join('|'));
});
test('doplnění prázdných služeb splní pravidla', () => {
  const M = novemberMonth(S0);
  for (const d of [3, 4, 5, 14, 15, 24, 25]) M.services[d] = { ST: null, ML: null };
  const ctx = C.makeContext(S0, M);
  const r = C.fillServices(ctx, { seed: 1 });
  M.services = r.services;
  eq(r.filled.length, 14);
  eq(C.checkMonth(C.makeContext(S0, M)).filter(p => p.key && p.key.startsWith('S:')), []);
});
test('doplnění celého měsíce od nuly respektuje max. počet služeb', () => {
  const S = C.defaultSettings();
  S.employees.find(e => e.id === 'jelinkova').maxServices = 2;
  const M = novemberMonth(S);
  M.services = {};
  const r = C.fillServices(C.makeContext(S, M), { seed: 3 });
  M.services = r.services;
  eq(C.checkMonth(C.makeContext(S, M)).filter(p => p.key && p.key.startsWith('S:')), []);
  const hav = Object.values(M.services).filter(s => s.ST === 'jelinkova').length;
  ok(hav <= 2, 'Jelínková ' + hav);
});

print('Maďarská metoda');
test('optimální přiřazení', () => {
  eq(C.hungarian([[4, 1, 3], [2, 0, 5], [3, 2, 2]]), [1, 0, 2]);
  eq(C.hungarian([[1, 2, 3, 4], [2, 4, 6, 8]]), [1, 0]);
});

print('Návrh denního provozu');
test('listopad: vše povinné obsazeno a pravidla splněna (ambulance bez kompetencí)', () => {
  const M = novemberMonth(S0);
  M.assign = C.proposeDaily(C.makeContext(S0, M), {});
  const ctx = C.makeContext(S0, M);
  eq(verifyRules(ctx, { ignoreClinics: true }), []);
  const errs = C.checkMonth(ctx).filter(p => p.sev === 'error' && !(p.key || '').startsWith('C:'));
  eq(errs, []);
});
const SC = C.defaultSettings();
const addComp = (id, ...codes) => { const e = SC.employees.find(x => x.id === id); e.comp.push(...codes); };
addComp('zakova', 'A:Sono', 'ODD'); addComp('dvorak', 'A:EMG', 'A:Sono'); addComp('vesely', 'A:EXPY', 'A:Hlavy');
addComp('nagyova', 'A:Hlavy', 'A:Sono'); addComp('benesova', 'A:Sono'); addComp('riha', 'A:EMG');
SC.clinics.find(a => a.id === 'a3').usual = 'dvorak';
SC.clinicSubstitute = true;
test('s kompetencemi a povoleným zástupem: bez chyb, ambulance obsazené, obvyklý lékař dodržen', () => {
  const M = novemberMonth(SC);
  M.assign = C.proposeDaily(C.makeContext(SC, M), {});
  const ctx = C.makeContext(SC, M);
  eq(verifyRules(ctx), []);
  eq(C.checkMonth(ctx).filter(p => p.sev === 'error'), []);
  eq(M.assign[3]['C:a3'].AM, 'dvorak');
});
test('varianty (seed 1–6) jsou také platné', () => {
  for (let seed = 1; seed <= 6; seed++) {
    const M = novemberMonth(SC);
    M.assign = C.proposeDaily(C.makeContext(SC, M), { seed });
    eq(verifyRules(C.makeContext(SC, M)), [], 'seed ' + seed);
  }
});
test('JIP 1 (nepovinné) není zbytečně rozdělené na půldny (seed 0–8)', () => {
  for (let seed = 0; seed <= 8; seed++) {
    const M = novemberMonth(SC);
    M.assign = C.proposeDaily(C.makeContext(SC, M), { seed });
    for (const d in M.assign) {
      const v = M.assign[d].JIP1;
      if (v && !!v.AM !== !!v.PM) throw new Error('seed ' + seed + ', den ' + d + ': ' + JSON.stringify(v));
    }
  }
});
test('ručně zamčené buňky se zachovají a lékař se nepoužije jinde', () => {
  const M = novemberMonth(SC);
  M.assign = { 2: { K1: { AM: 'lukasova', PM: 'peskova', lock: true }, JIP2: { AM: 'vavra', PM: 'vavra', lock: true } } };
  M.assign = C.proposeDaily(C.makeContext(SC, M), {});
  eq(M.assign[2].K1, { AM: 'lukasova', PM: 'peskova', lock: true });
  eq(M.assign[2].JIP2, { AM: 'vavra', PM: 'vavra', lock: true });
  const ctx = C.makeContext(SC, M);
  eq(verifyRules(ctx), []);
});
test('lékař na zamčeném oddělení nedostane JIP', () => {
  const M = novemberMonth(SC);
  M.assign = { 2: { ODD: { ids: ['navratilova'], lock: true } } };
  M.assign = C.proposeDaily(C.makeContext(SC, M), {});
  const d = M.assign[2];
  ok(!['JIP1', 'JIP2', 'JIP3'].some(k => d[k].AM === 'navratilova' || d[k].PM === 'navratilova'), JSON.stringify(d));
});
test('kontrola: ambulance + konz ve stejném půldni, oddělení + JIP, málo JIP', () => {
  const M = novemberMonth(SC);
  M.assign = C.proposeDaily(C.makeContext(SC, M), {});
  const d = M.assign[3]; // úterý: EMG dop.
  const emg = d['C:a3'].AM;
  d.K1 = { AM: emg, PM: d.K1.PM, lock: true };
  d.JIP3 = { AM: 'urbanova', PM: 'urbanova', lock: true }; // jen mladší
  d.ODD = { ids: ['urbanova'], lock: true };
  d.JIP1 = { AM: null, PM: null, lock: true };
  d.JIP2 = { AM: null, PM: d.JIP2.PM, lock: true };
  const msgs = C.checkMonth(C.makeContext(SC, M)).filter(p => p.day === 3).map(p => p.msg);
  ok(msgs.some(m => m.includes('v době ambulance')), msgs.join('|'));
  ok(msgs.some(m => m.startsWith('Oddělení') && m.includes('má ten den JIP')), msgs.join('|'));
  ok(msgs.some(m => m.startsWith('JIP (dop.): obsazeno 1')), msgs.join('|'));
  ok(msgs.some(m => m.startsWith('JIP (dop.): chybí')), msgs.join('|'));
});
test('víkend: denní provoz se neobsazuje', () => {
  const M = novemberMonth(SC);
  M.assign = C.proposeDaily(C.makeContext(SC, M), {});
  eq(M.assign[7] || {}, {});
  eq(M.assign[17] || {}, {});
});
test('model tabulky: sloupce, rozdělený den pod sebou, služby bez „Dr.“', () => {
  const M = novemberMonth(SC);
  M.assign = C.proposeDaily(C.makeContext(SC, M), {});
  M.assign[2].K1 = { AM: 'lukasova', PM: 'holinska', lock: true };
  const ctx = C.makeContext(SC, M);
  const model = C.rosterModel(ctx, C.checkMonth(ctx));
  eq(model.cols.map(c => c.label), ['Datum', 'Den', 'Služba ST', 'Služba ML', 'Konz 1', 'Konz 2', 'JIP 1', 'JIP 2', 'JIP 3',
    'Oddělení', 'Sono dop.', 'Sono odp.', 'EMG dop.', 'EXPY odp.', 'Hlavy odp.', 'Stáže, dovolená']);
  const r2 = model.rows[1];
  eq(r2.cells.K1.text, 'Luk\nHol');
  eq(r2.cells['S:ST'].text, 'Čermáková');
  eq(model.rows[0].cells.K1.na, true);
  eq(r2.cells['CC:EMG|AM'].na, true);
  eq(model.rows[2].cells['CC:EMG|AM'].text, 'Dvo');
  eq(model.rows[23].cells.NOTE.text, 'Ad 24-30. (do 6.12.), Bíl 24.');
});
test('statistiky', () => {
  const M = novemberMonth(SC);
  M.assign = C.proposeDaily(C.makeContext(SC, M), {});
  const st = C.computeStats(C.makeContext(SC, M));
  eq([st.benesova.ST, st.benesova.WE, st.riha.ML], [5, 2, 5]);
  ok(st.stastna.ABS === 11, 'Šťa ABS ' + st.stastna.ABS); // pracovní dny 2.–16. 11.
});

print('Úpravy 28. 11. 2026');
const workHalves = ctx => ctx.cal.filter(c => c.working).flatMap(c => C.HALVES.map(h => ({ c, h })));
test('Konz 1 nikdy nemá lékař, který má ten den službu (návrh i kontrola)', () => {
  const M = novemberMonth(SC);
  M.assign = C.proposeDaily(C.makeContext(SC, M), {});
  let ctx = C.makeContext(SC, M);
  eq(verifyRules(ctx), []);
  for (const { c, h } of workHalves(ctx)) {
    const id = M.assign[c.day].K1[h];
    ok(id && C.servicePeople(ctx, c.day).indexOf(id) < 0, c.day + ' ' + h + ': ' + id);
  }
  const svc = M.services[3].ML; // Pešková má 3. 11. službu mladší
  M.assign[3].K1 = { AM: svc, PM: svc, lock: true };
  ctx = C.makeContext(SC, M);
  const msgs = C.checkMonth(ctx).filter(p => p.day === 3 && p.key === 'K1').map(p => p.msg);
  ok(msgs.some(m => m === 'Konz 1 (dop.): Peš – má ten den službu'), msgs.join('|'));
});
test('JIP mladší měsíce: na JIP 3 vždy, když může, a nikde jinde', () => {
  const M = novemberMonth(SC);
  M.jipJunior = 'holinska';
  M.assign = C.proposeDaily(C.makeContext(SC, M), {});
  let ctx = C.makeContext(SC, M);
  eq(verifyRules(ctx), []);
  eq(C.checkMonth(ctx).filter(p => p.sev === 'error'), []);
  let n = 0;
  for (const { c, h } of workHalves(ctx)) {
    const free = C.dailyBlockers(ctx, ctx.byId.holinska, c, h).length === 0;
    const on = M.assign[c.day].JIP3[h] === 'holinska';
    if (free !== on) throw new Error(c.day + ' ' + h + ': volná ' + free + ', JIP 3 = ' + M.assign[c.day].JIP3[h]);
    if (on) n++;
  }
  ok(n >= 30, 'Hol na JIP 3: ' + n + ' půldnů');
  // ruční porušení: Hol na Konz 2 a na oddělení, JIP 3 má někdo jiný
  const d = ctx.cal.find(c => c.working && M.assign[c.day].JIP3.AM === 'holinska' && M.assign[c.day].JIP3.PM === 'holinska').day;
  M.assign[d].JIP3 = { AM: 'navratilova', PM: 'navratilova', lock: true };
  M.assign[d].K2 = { AM: 'holinska', PM: null, lock: true };
  M.assign[d].ODD = { ids: ['holinska'], lock: true };
  ctx = C.makeContext(SC, M);
  const msgs = C.checkMonth(ctx).filter(p => p.day === d).map(p => p.sev + ' ' + p.msg);
  ok(msgs.indexOf('error Konz 2 (dop.): Hol – JIP mladší měsíce – smí jen na JIP 3') >= 0, msgs.join('|'));
  ok(msgs.indexOf('error Oddělení: Hol je JIP mladší měsíce – smí jen na JIP 3') >= 0, msgs.join('|'));
  ok(msgs.indexOf('warn JIP mladší měsíce Hol je volný, ale není na JIP 3 (odp.)') >= 0, msgs.join('|'));
});
test('přednostní lékaři: Ad na JIP 1, Ben na JIP 2, kdykoli můžou', () => {
  const M = novemberMonth(S0);
  M.jipJunior = 'holinska';
  M.assign = C.proposeDaily(C.makeContext(S0, M), {});
  const ctx = C.makeContext(S0, M);
  eq(verifyRules(ctx, { ignoreClinics: true }), []);
  for (const [id, key] of [['adamova', 'JIP1'], ['benesova', 'JIP2']]) {
    for (const { c, h } of workHalves(ctx)) {
      if (C.dailyBlockers(ctx, ctx.byId[id], c, h).length) continue;
      eq(M.assign[c.day][key][h], id, c.day + '. ' + h + ' ' + key);
    }
  }
});
test('JIP 1 je obsazená, kdykoli je volný lékař s kompetencí (varianty 0–4)', () => {
  for (let seed = 0; seed <= 4; seed++) {
    const M = novemberMonth(SC);
    M.jipJunior = 'holinska';
    M.assign = C.proposeDaily(C.makeContext(SC, M), { seed });
    const ctx = C.makeContext(SC, M);
    for (const { c, h } of workHalves(ctx)) {
      const dA = M.assign[c.day];
      if (dA.JIP1[h]) continue;
      const slots = C.daySlots(ctx, c);
      const s1 = slots.find(s => s.key === 'JIP1' && s.half === h);
      const busy = new Set(slots.filter(s => s.half === h).map(s => dA[s.key] && dA[s.key][h]).filter(Boolean));
      const free = SC.employees.filter(e => C.isActive(e) && C.canDo(e, s1) && !busy.has(e.id) &&
        !C.dailyBlockers(ctx, e, c, h).length && !C.slotBlockers(ctx, e, c, s1).length);
      eq(free.map(e => e.id), [], 'seed ' + seed + ', ' + c.day + '. ' + h + ': JIP 1 prázdná');
    }
  }
});
test('ambulance bez obvyklého lékaře zůstane neobsazená („neobsazeno“, jen upozornění)', () => {
  const S = C.defaultSettings();
  for (const id of ['zakova', 'benesova']) S.employees.find(e => e.id === id).comp.push('A:Sono');
  S.clinics.find(a => a.id === 'a1').usual = 'zakova'; // Sono po dop.; Sono po odp. bez obvyklého
  const M = novemberMonth(S);
  M.assign = C.proposeDaily(C.makeContext(S, M), {});
  const ctx = C.makeContext(S, M);
  eq([2, 9, 16, 23, 30].map(d => M.assign[d]['C:a1'].AM), ['zakova', 'zakova', null, 'zakova', 'zakova']); // 16. dovolená
  eq([2, 9, 16, 23, 30].map(d => M.assign[d]['C:a2'].PM), [null, null, null, null, null]);
  const probs = C.checkMonth(ctx).filter(p => p.key === 'C:a2' || p.key === 'C:a1');
  ok(probs.every(p => p.sev === 'warn'), JSON.stringify(probs));
  ok(probs.some(p => p.day === 2 && p.msg === 'Sono (odp.): neobsazeno – ambulance nemá obvyklého lékaře (Nastavení)'), JSON.stringify(probs));
  const model = C.rosterModel(ctx, C.checkMonth(ctx));
  eq([model.rows[1].cells['CC:Sono|AM'].text, model.rows[1].cells['CC:Sono|PM'].text, model.rows[1].cells['CC:Sono|PM'].vacant], ['Žák', 'neobsazeno', true]);
});
test('zavřená ambulance: návrh ji nechá, kontrola ji neřeší, v rozpisu „zavřeno“', () => {
  const M = novemberMonth(SC);
  M.assign = { 3: { 'C:a3': { AM: null, PM: null, lock: true, closed: true } } }; // EMG út 3. 11.
  M.assign = C.proposeDaily(C.makeContext(SC, M), {});
  eq(M.assign[3]['C:a3'], { AM: null, PM: null, lock: true, closed: true });
  const ctx = C.makeContext(SC, M);
  eq(C.checkMonth(ctx).filter(p => p.day === 3 && p.key === 'C:a3'), []);
  eq(M.assign[10]['C:a3'].AM, 'dvorak');
  const cell = C.rosterModel(ctx, []).rows[2].cells['CC:EMG|AM'];
  eq([cell.text, cell.closed, cell.locked], ['zavřeno', true, false]);
});
test('zobrazení půldnů: samostatné sloupce dop./odp. a „Luk/Hol“', () => {
  const S = C.clone(SC);
  const M = novemberMonth(S);
  M.assign = C.proposeDaily(C.makeContext(S, M), {});
  M.assign[2].K1 = { AM: 'lukasova', PM: 'holinska', lock: true };
  S.halfView = 'cols';
  let model = C.rosterModel(C.makeContext(S, M), []);
  eq(model.cols.slice(4, 8).map(c => c.label), ['Konz 1 dop.', 'Konz 1 odp.', 'Konz 2 dop.', 'Konz 2 odp.']);
  eq([model.rows[1].cells['K1|AM'].text, model.rows[1].cells['K1|PM'].text], ['Luk', 'Hol']);
  S.halfView = 'slash';
  model = C.rosterModel(C.makeContext(S, M), []);
  eq(model.rows[1].cells.K1.text, 'Luk/Hol');
});
test('nastavení ze zálohy verze 1 dostane nová pravidla', () => {
  const v1 = C.clone(globalThis.ROZPIS_DEFAULTS);
  v1.version = 1;
  v1.positions = v1.positions.map(p => ({ id: p.id, label: p.label, req: p.req, mandatory: p.mandatory }));
  delete v1.halfView; delete v1.clinicSubstitute;
  const S = C.normalizeSettings(v1);
  eq(S.positions.map(p => [p.id, p.usual, p.noService]),
    [['K1', null, true], ['K2', null, false], ['JIP1', 'adamova', false], ['JIP2', 'benesova', false], ['JIP3', '@jipml', false]]);
  eq([S.version, S.halfView, S.clinicSubstitute], [4, 'lines', false]);
  eq(S.positions.map(p => p.noConsecutive), [true, false, false, false, false]);
  eq(S.serviceWeights, C.SERVICE_WEIGHTS);
});

print('Úpravy 29. 11. 2026');
test('nastavení verze 2 dostane pravidlo „Konz 1 ne dva dny po sobě“, vlastní volba zůstane', () => {
  const v2 = C.clone(globalThis.ROZPIS_DEFAULTS);
  v2.version = 2;
  v2.positions.forEach(p => { delete p.noConsecutive; });
  eq(C.normalizeSettings(C.clone(v2)).positions.map(p => p.noConsecutive), [true, false, false, false, false]);
  const v3 = C.defaultSettings();
  v3.positions[0].noConsecutive = false;
  v3.positions[1].noConsecutive = true;
  eq(C.normalizeSettings(C.clone(v3)).positions.map(p => p.noConsecutive), [false, true, false, false, false]);
});
test('Konz 1 nemá stejný lékař dva dny po sobě (návrh, varianty 0–6, obě nastavení)', () => {
  for (const S of [S0, SC]) {
    for (let seed = 0; seed <= 6; seed++) {
      const M = novemberMonth(S);
      M.assign = C.proposeDaily(C.makeContext(S, M), { seed });
      const ctx = C.makeContext(S, M);
      eq(verifyRules(ctx, { ignoreClinics: S === S0 }), [], 'seed ' + seed);
      eq(C.checkMonth(ctx).filter(p => p.sev === 'error' && p.key === 'K1'), [], 'seed ' + seed);
    }
  }
});
test('Konz 1 dva dny po sobě: kontrola hlásí oba dny, návrh respektuje zamčený další den', () => {
  const M = novemberMonth(SC);
  M.assign = C.proposeDaily(C.makeContext(SC, M), {});
  let ctx = C.makeContext(SC, M);
  // den d (út–čt), kdy lékař Konz 1 z d−1 smí mít Konz 1 i v den d (kromě pravidla dvou dnů)
  const k1 = h => ({ key: 'K1', half: h, kind: 'POS', pos: SC.positions[0], group: 'KONZ', label: 'Konz 1' });
  const d = [4, 5, 11, 12, 18, 19].find(d => {
    const e = ctx.byId[M.assign[d - 1].K1.AM];
    return e && ctx.cal[d].working && C.HALVES.every(h => !C.dailyBlockers(ctx, e, ctx.cal[d - 1], h).length &&
      !C.slotBlockers(ctx, e, ctx.cal[d - 1], k1(h), {}).length);
  });
  ok(d, 'vhodný den');
  const id = M.assign[d - 1].K1.AM;
  M.assign[d].K1 = { AM: id, PM: id, lock: true };
  ctx = C.makeContext(SC, M);
  const ab = C.abbrOf(ctx, id);
  const msgs = C.checkMonth(ctx).filter(p => p.key === 'K1' && p.sev === 'error').map(p => p.day + ': ' + p.msg);
  ok(msgs.indexOf(d + ': Konz 1 (dop.): ' + ab + ' – Konz 1 i předchozí den') >= 0, msgs.join('|'));
  ok(msgs.indexOf((d - 1) + ': Konz 1 (dop.): ' + ab + ' – Konz 1 i následující den') >= 0, msgs.join('|'));
  eq(msgs.filter(m => m.indexOf(' i ') < 0), [], 'jiné chyby Konz 1');
  // nový návrh: den d zamčen → den předtím a potom dostane Konz 1 někdo jiný
  M.assign = C.proposeDaily(ctx, {});
  ctx = C.makeContext(SC, M);
  ok([d - 1, d + 1].every(x => M.assign[x].K1.AM !== id && M.assign[x].K1.PM !== id), JSON.stringify([M.assign[d - 1].K1, M.assign[d + 1].K1]));
  eq(verifyRules(ctx), []);
  // pátek → pondělí nevadí (nejsou to dny po sobě)
  const fri = M.assign[6].K1.AM;
  M.assign[9].K1 = { AM: fri, PM: fri, lock: true };
  eq(C.slotBlockers(C.makeContext(SC, M), SC.employees.find(e => e.id === fri), C.makeContext(SC, M).cal[8],
    { key: 'K1', half: 'AM', kind: 'POS', pos: SC.positions[0], group: 'KONZ', label: 'Konz 1' }), []);
});

// ambulance z pevného rozpisu v Nastavení
const SA = C.defaultSettings();
for (const [id, comp] of [['zakova', 'A:Sono'], ['dvorak', 'A:EMG'], ['vesely', 'A:EXPY'], ['nagyova', 'A:Hlavy'], ['adamova', 'A:Hlavy'], ['bila', 'A:Sono']]) {
  SA.employees.find(e => e.id === id).comp.push(comp);
}
const usualOfClinic = { a1: 'zakova', a2: 'bila', a3: 'dvorak', a4: 'vesely', a5: 'adamova' };
for (const a of SA.clinics) a.usual = usualOfClinic[a.id];
test('rozepsání ambulancí z Nastavení: obvyklý lékař, když může; jinak neobsazeno; zbytek beze změny', () => {
  const M = novemberMonth(SA);
  M.assign = { 2: { K1: { AM: 'bila', PM: 'bila', lock: true } }, 3: { 'C:a3': { AM: null, PM: null, lock: true, closed: true } } };
  const A = C.proposeClinics(C.makeContext(SA, M));
  const ctx = C.makeContext(SA, M);
  eq(A[2].K1, { AM: 'bila', PM: 'bila', lock: true }, 'zamčená pozice zůstala');
  eq(A[2]['C:a2'], { AM: null, PM: null, lock: false }, 'Bíl má zamčenou Konz 1 → Sono odp. neobsazeno');
  eq(A[2]['C:a1'].AM, 'zakova');
  eq(A[3]['C:a3'], { AM: null, PM: null, lock: true, closed: true }, 'zavřená ambulance zůstala');
  eq(A[10]['C:a3'].AM, 'dvorak');
  ok(!A[1] && !A[7] && !A[8], 'víkend bez ambulancí');
  // každá ambulance: obvyklý lékař právě tehdy, když může
  for (const c of ctx.cal) {
    if (!c.working) continue;
    for (const s of C.daySlots(ctx, c)) {
      if (s.kind !== 'CLINIC' || (c.day === 3 && s.key === 'C:a3')) continue;
      const e = ctx.byId[s.clinic.usual];
      const can = !C.dailyBlockers(ctx, e, c, s.half).length && !(c.day === 2 && s.key === 'C:a2');
      eq(A[c.day][s.key][s.half], can ? e.id : null, c.day + '. ' + s.key);
      ok(Object.keys(A[c.day]).every(k => k.startsWith('C:') || (c.day === 2 && k === 'K1')), 'jen ambulance ' + c.day);
    }
  }
});
test('návrh denního provozu obsadí ambulance z Nastavení přednostně (před JIP)', () => {
  // Bíl je přednostně na JIP 1 a zároveň obvyklá lékařka Hlav (čt odp.) → ve čtvrtek odpoledne Hlavy
  const S = C.clone(SA);
  S.employees.find(e => e.id === 'bila').comp.push('A:Hlavy');
  S.clinics.find(a => a.id === 'a5').usual = 'bila';
  S.positions.find(p => p.id === 'JIP1').usual = 'bila';
  const M = novemberMonth(S);
  M.assign = C.proposeDaily(C.makeContext(S, M), {});
  const ctx = C.makeContext(S, M);
  const thursdays = ctx.cal.filter(c => c.working && c.isoDow === 4 && !C.dailyBlockers(ctx, ctx.byId.bila, c, 'PM').length);
  eq(thursdays.map(c => c.day), [5, 12, 19]);
  for (const c of thursdays) {
    eq(M.assign[c.day]['C:a5'].PM, 'bila', c.day + '. Hlavy');
    ok(M.assign[c.day].JIP1.PM !== 'bila', c.day + '. Bíl není odpoledne na JIP 1');
  }
  eq(verifyRules(ctx, { ignoreClinics: true }), []);
  eq(C.checkMonth(ctx).filter(p => p.sev === 'error'), []);
  // stejný výsledek jako samostatné rozepsání ambulancí
  const A = C.proposeClinics(C.makeContext(S, Object.assign({}, M, { assign: {} })));
  for (const c of ctx.cal) for (const k in A[c.day] || {}) eq(M.assign[c.day][k], A[c.day][k], c.day + '. ' + k);
});
test('zamčené ambulance: nový návrh je nemění, ani když se změní Nastavení', () => {
  const S = C.clone(SA);
  const M = novemberMonth(S);
  M.assign = C.proposeClinics(C.makeContext(S, M));
  for (const d in M.assign) for (const k in M.assign[d]) if (k.startsWith('C:')) M.assign[d][k].lock = true;
  const before = C.clone(M.assign);
  S.clinics.find(a => a.id === 'a3').usual = null; // EMG už bez obvyklého lékaře
  M.assign = C.proposeDaily(C.makeContext(S, M), { seed: 3 });
  for (const d in before) for (const k in before[d]) eq(M.assign[d][k], before[d][k], d + '. ' + k);
  eq(verifyRules(C.makeContext(S, M), { ignoreClinics: true }), []);
});
test('váhy služeb z Nastavení: výchozí, oprava neplatných, náhoda 0 = stejný výsledek', () => {
  const S = C.defaultSettings();
  eq(S.serviceWeights, { perService: 10, perWeekend: 6, nearby: 4, random: 3 });
  S.serviceWeights = { perService: '12', perWeekend: '', nearby: 'abc', random: 0 };
  eq(C.normalizeSettings(S).serviceWeights, { perService: 12, perWeekend: 6, nearby: 4, random: 0 });
  const M = novemberMonth(S);
  M.services = {};
  const r1 = C.fillServices(C.makeContext(S, M), { seed: 1 }).services;
  const r2 = C.fillServices(C.makeContext(S, M), { seed: 77 }).services;
  eq(r1, r2, 'náhoda 0');
  S.serviceWeights.random = 50;
  const r3 = C.fillServices(C.makeContext(S, M), { seed: 77 }).services;
  ok(JSON.stringify(r3) !== JSON.stringify(r1), 'velká náhoda změní výsledek');
  for (const r of [r1, r3]) {
    M.services = r;
    eq(C.checkMonth(C.makeContext(S, M)).filter(p => p.key && p.key.startsWith('S:') && p.sev === 'error'), []);
  }
});

print('Úpravy 27. 12. 2026');
test('nastavení verze 3: kompetence „Konz“ → Konz 1 + Konz 2, pozice K1/K2 dostanou vlastní kompetenci', () => {
  const v3 = C.clone(globalThis.ROZPIS_DEFAULTS);
  v3.version = 3;
  v3.positions.forEach(p => { if (p.id === 'K1' || p.id === 'K2') p.req = 'KONZ'; });
  v3.positions.find(p => p.id === 'JIP1').req = 'KONZ'; // vlastní volba u jiné pozice zůstane („Konz 1 nebo 2“)
  for (const e of v3.employees) e.comp = e.comp.map(k => k.indexOf('KONZ') === 0 ? 'KONZ' : k).filter((k, i, a) => a.indexOf(k) === i);
  const S = C.normalizeSettings(v3);
  eq(S.version, 4);
  eq(S.positions.map(p => p.req), ['KONZ1', 'KONZ2', 'KONZ', 'JIP_ST', 'JIP']);
  const bila = S.employees.find(e => e.id === 'bila');
  eq(bila.comp, ['ST', 'JIP_ST', 'KONZ1', 'KONZ2']);
  ok(S.employees.every(e => e.comp.indexOf('KONZ') < 0), 'žádná stará „KONZ“');
  // znovu normalizovat nic nezmění
  eq(C.normalizeSettings(C.clone(S)), S);
});
test('Konz 1 jen s kompetencí Konz 1, Konz 2 jen s Konz 2; pozice „Konz 1 nebo 2“ bere obě', () => {
  const S = C.defaultSettings();
  const k1 = { kind: 'POS', pos: S.positions[0] }, k2 = { kind: 'POS', pos: S.positions[1] };
  const any = { kind: 'POS', pos: Object.assign({}, S.positions[0], { req: 'KONZ' }) };
  const e = comp => ({ comp });
  eq([C.canDo(e(['KONZ2']), k1), C.canDo(e(['KONZ2']), k2), C.canDo(e(['KONZ2']), any)], [false, true, true]);
  eq([C.canDo(e(['KONZ1']), k1), C.canDo(e(['KONZ1']), k2), C.canDo(e(['KONZ1']), any)], [true, false, true]);
  eq(C.canDo(e(['ST']), any), false);
  // návrh: starší lékaři (jen Konz 2) nikdy na Konz 1, kontrola bez chyb
  for (let seed = 0; seed <= 3; seed++) {
    const M = novemberMonth(S);
    M.assign = C.proposeDaily(C.makeContext(S, M), { seed });
    const ctx = C.makeContext(S, M);
    for (const c of ctx.cal) {
      if (!c.working) continue;
      for (const h of C.HALVES) {
        const id = M.assign[c.day].K1[h];
        ok(id && C.hasComp(ctx.byId[id], 'KONZ1'), c.day + '. ' + h + ' Konz 1: ' + id);
      }
    }
    eq(verifyRules(ctx, { ignoreClinics: true }), [], 'seed ' + seed);
    eq(C.checkMonth(ctx).filter(p => p.sev === 'error'), [], 'seed ' + seed);
  }
  // ruční zápis lékaře bez Konz 1 na Konz 1 = chyba kontroly
  const M = novemberMonth(S);
  M.assign = C.proposeDaily(C.makeContext(S, M), {});
  M.assign[2].K1 = { AM: 'kolarova', PM: 'kolarova', lock: true };
  ok(C.checkMonth(C.makeContext(S, M)).some(p => p.day === 2 && p.key === 'K1' && p.msg === 'Konz 1 (dop.): Kol nemá kompetenci'), 'chyba kompetence');
});
test('Konz v týdnu: statistika z rozpracovaného přiřazení (jen týž týden, bez dne samotného)', () => {
  const S = C.defaultSettings();
  const ctx = C.makeContext(S, novemberMonth(S));
  // listopad 2026: po 2. – pá 6., po 9. …
  const A = {
    2: { K1: { AM: 'urbanova', PM: 'urbanova' }, K2: { AM: 'kolarova', PM: 'bila' } },
    3: { K1: { AM: 'riha', PM: 'riha' }, K2: { AM: 'kolarova', PM: 'kolarova' } },
    4: { K1: { AM: 'urbanova', PM: 'urbanova' }, K2: { AM: 'kolarova', PM: 'kolarova' } },
    9: { K1: { AM: 'urbanova', PM: 'urbanova' }, K2: { AM: 'kolarova', PM: 'kolarova' } },
  };
  const w = C.konzWeekStats(ctx, 4, A);
  eq(w.konz, { urbanova: 2, kolarova: 3, bila: 1, riha: 2 });
  eq(w.days.K1, { urbanova: 1, riha: 1 });
  eq(w.pairs, { 'kolarova|urbanova': 1, 'bila|urbanova': 1, 'kolarova|riha': 1 });
  eq(C.konzWeekStats(ctx, 10, A).days.K1, { urbanova: 1 }, 'další týden');
});
// méně lékařů s Konz (6 + Čechová v pátek) – bez střídání se dvojice a Konz 1 v týdnu opakují
const SK = C.defaultSettings();
const KEEP = new Set(['urbanova', 'kovarova', 'stastna', 'lukasova', 'kolarova', 'bila', 'cechova']);
for (const e of SK.employees) if (!KEEP.has(e.id)) e.comp = e.comp.filter(k => C.KONZ_COMPS.indexOf(k) < 0);
function konzRepeats(S, seed) {
  const M = novemberMonth(S);
  M.assign = C.proposeDaily(C.makeContext(S, M), { seed });
  const ctx = C.makeContext(S, M);
  let k1 = 0, pairs = 0;
  for (const c of ctx.cal) {
    if (!c.working) continue;
    const w = C.konzWeekStats(ctx, c.day, M.assign);
    const a = M.assign[c.day];
    if (a.K1.AM && w.days.K1 && w.days.K1[a.K1.AM]) k1++;
    const pk = [a.K1.AM, a.K2.AM].sort().join('|');
    if (w.pairs[pk]) pairs++;
  }
  return { k1, pairs, errors: C.checkMonth(ctx).filter(p => p.sev === 'error').length, rules: verifyRules(ctx, { ignoreClinics: true }) };
}
test('střídání na Konz v týdnu: Konz 1 nejvýš 1× týdně a jiné dvojice, když to jde', () => {
  for (let seed = 0; seed <= 3; seed++) {
    const r = konzRepeats(S0, seed);
    eq([r.k1, r.pairs, r.errors, r.rules], [0, 0, 0, []], 'výchozí nastavení, seed ' + seed);
  }
  const off = C.clone(SK);
  off.dailyWeights = { konzWeek: 0, konz1Week: 0, konzPair: 0 };
  C.normalizeSettings(off);
  let on = { k1: 0, pairs: 0 }, without = { k1: 0, pairs: 0 };
  for (let seed = 0; seed <= 3; seed++) {
    const a = konzRepeats(SK, seed), b = konzRepeats(off, seed);
    eq([a.errors, a.rules, b.errors], [0, [], 0], 'seed ' + seed);
    on.k1 += a.k1; on.pairs += a.pairs; without.k1 += b.k1; without.pairs += b.pairs;
  }
  ok(on.k1 < without.k1 && on.pairs < without.pairs, JSON.stringify({ on, without }));
});
test('dvojice na Konz: zamčený lékař na Konz 2 se počítá jako partner', () => {
  // jen váha dvojic (počty Konz v týdnu a v měsíci vypnuté)
  const S = C.defaultSettings();
  const run = (pair, assign) => {
    const T = C.clone(S);
    T.dailyWeights = { konzWeek: 0, konzCount: 0, konzSameSlot: 0, konzPair: pair };
    C.normalizeSettings(T);
    const M = novemberMonth(T);
    M.assign = C.clone(assign);
    return C.proposeDaily(C.makeContext(T, M), {});
  };
  const X = 'urbanova'; // út 10. 11. zamčená na Konz 2
  const lock10 = { 10: { K2: { AM: X, PM: X, lock: true } } };
  const p0 = run(0, lock10)[10].K1.AM; // koho návrh dá na Konz 1 bez ohledu na dvojice
  ok(p0 && p0 !== X, p0);
  // po 9. 11. byli X a p0 spolu na Konz → 10. 11. s váhou dvojic dostane Konz 1 někdo jiný
  const both = Object.assign({ 9: { K1: { AM: X, PM: X, lock: true }, K2: { AM: p0, PM: p0, lock: true } } }, lock10);
  eq(run(0, both)[10].K1.AM, p0, 'bez váhy dvojic');
  const A = run(60, both);
  ok(A[10].K1.AM !== p0 && A[10].K1.PM !== p0, JSON.stringify(A[10].K1));
});
test('váhy návrhu Konz z Nastavení: výchozí, oprava neplatných, uloží se jen nastavitelné', () => {
  const S = C.defaultSettings();
  eq(S.dailyWeights, { konz1Week: 60, konzPair: 60, konzWeek: 6, konzCount: 4, konzSameSlot: 2, variantNoise: 8 });
  S.dailyWeights = { konz1Week: '200', konzPair: '', konzWeek: 'x', konzCount: 0, base: 999 };
  C.normalizeSettings(S);
  eq(S.dailyWeights, { konz1Week: 200, konzPair: 60, konzWeek: 6, konzCount: 0, konzSameSlot: 2, variantNoise: 8 });
  const W = C.dailyWeights(S);
  eq([W.konz1Week, W.konzCount, W.base, W.posUsual], [200, 0, C.WEIGHTS.base, C.WEIGHTS.posUsual]);
  eq(C.dailyWeightDefaults(), { konz1Week: 60, konzPair: 60, konzWeek: 6, konzCount: 4, konzSameSlot: 2, variantNoise: 8 });
});

print('Google (gviz)');
test('převod odpovědi gviz na model listu', () => {
  const h = { table: { rows: [{ c: [{ v: 'listopad26' }, { v: 'Vávra' }, null, { v: 'Benešová' }] }] } };
  const d = { table: { rows: [{ c: [{ v: 1, f: '1' }, null, null, { v: 'x' }] }] } };
  const model = C.modelFromGviz('listopad26', h, d);
  eq(model.rows[1], [{ v: '1', fill: null }, { v: '', fill: null }, { v: '', fill: null }, { v: 'x', fill: null }]);
  eq(C.parseAbsenceSheet(model, S0).absences, { benesova: { 1: { label: 'x', colored: false } } });
});

print('\n' + passed + ' prošlo, ' + failed + ' selhalo');
System.exit(failed ? 1 : 0);
