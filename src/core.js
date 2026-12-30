/*
 * Rozpis služeb a denního provozu – jádro (čistá logika, bez vazby na DOM).
 *
 * Používá se v prohlížeči (window.RozpisCore) i v testech (gjs, viz tests/).
 *
 * Datový model
 * ------------
 * settings (S):  zaměstnanci + kompetence, pozice denního provozu, týdenní rozpis
 *                ambulancí, převod textů nepřítomností, …  (viz defaults.js)
 * month (M):     data jednoho měsíce – načtený list nepřítomností (sheet), ruční
 *                úpravy nepřítomností, služby, přiřazení denního provozu, poznámky.
 * ctx:           makeContext(S, M) – kalendář + rozparsované nepřítomnosti + pomocné
 *                funkce; předává se všem výpočtům.
 *
 * Půldny: AM = dopoledne, PM = odpoledne. Pozice Konz/JIP se obsazují po půldnech
 * (zápis „Luk/Hol“ = dopoledne Luk, odpoledne Hol), ambulance mají pevný půlden.
 */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  root.RozpisCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // ------------------------------------------------------------------ konstanty
  const MONTHS = ['leden', 'únor', 'březen', 'duben', 'květen', 'červen', 'červenec',
    'srpen', 'září', 'říjen', 'listopad', 'prosinec'];
  const DOW = ['ne', 'po', 'út', 'st', 'čt', 'pá', 'so']; // index = Date.getDay()
  const ISO_DOW_LABEL = { 1: 'Po', 2: 'Út', 3: 'St', 4: 'Čt', 5: 'Pá', 6: 'So', 7: 'Ne' };
  const HALVES = ['AM', 'PM'];
  const HALF_LABEL = { AM: 'dop.', PM: 'odp.' };
  const HALF_WORD = { AM: 'dopoledne', PM: 'odpoledne' };
  const SERVICE_TYPES = ['ST', 'ML'];
  const SERVICE_LABEL = { ST: 'Služba starší', ML: 'Služba mladší' };
  const BASE_COMPS = [
    { code: 'ST', label: 'Služba starší', short: 'Sl. st.' },
    { code: 'ML', label: 'Služba mladší', short: 'Sl. ml.' },
    { code: 'JIP_ST', label: 'JIP starší', short: 'JIP st.' },
    { code: 'JIP_ML', label: 'JIP mladší', short: 'JIP ml.' },
    { code: 'KONZ1', label: 'Konziliář – Konz 1', short: 'Konz 1' },
    { code: 'KONZ2', label: 'Konziliář – Konz 2', short: 'Konz 2' },
    { code: 'ODD', label: 'Oddělení', short: 'Odd.' },
  ];
  const REQ_OPTIONS = [
    { code: 'JIP_ST', label: 'JIP starší' },
    { code: 'JIP', label: 'JIP starší nebo mladší' },
    { code: 'KONZ1', label: 'Konz 1' },
    { code: 'KONZ2', label: 'Konz 2' },
    { code: 'KONZ', label: 'Konz 1 nebo Konz 2' },
  ];
  /** Kompetence konziliáře (dřív jediná „KONZ“, od 27. 12. 2026 zvlášť Konz 1 a Konz 2). */
  const KONZ_COMPS = ['KONZ1', 'KONZ2'];
  const PREF_OPTIONS = [
    { code: '', label: '—' },
    { code: 'JIP', label: 'JIP' },
    { code: 'KONZ', label: 'Konz' },
    { code: 'ODD', label: 'Oddělení' },
  ];
  const BIG = 1e9; // zakázané přiřazení
  const EMPTY_MANDATORY = 1e6; // cena za neobsazenou povinnou pozici
  /** positions[].usual = JUNIOR: pozici přednostně dostane „JIP mladší měsíce“ (M.jipJunior). */
  const JUNIOR = '@jipml';
  const HALF_VIEWS = [
    { code: 'lines', label: 'dvě zkratky pod sebou (nahoře dop., dole odp.)' },
    { code: 'cols', label: 'samostatné sloupce dop. / odp. u každé pozice' },
    { code: 'slash', label: 'v jedné buňce „Luk/Hol“ (dop./odp.)' },
  ];

  /*
   * Váhy návrhu denního provozu (proposeDaily). Každý půlden se hledá přiřazení
   * lékařů na místa s nejnižší součtovou „cenou“: záporné číslo = přednost,
   * kladné = penalizace. Zakázané kombinace (kompetence, nepřítomnost, den po
   * službě, …) se neřeší vahami, ty jsou vyloučené vždy. Ambulance se obsazují
   * předem z Nastavení (proposeClinics), vahami se řídí jen výběr zástupu.
   * Návod: CHEATSHEET.md.
   */
  const WEIGHTS = {
    base: 10,             // základní cena každého přiřazení
    emptyOptional: 200,   // neobsazené nepovinné místo (JIP 1): obsadí se, je-li kdo volný
    clinicCount: 3,       // zástup na ambulanci: × počet dosavadních ambulancí lékaře v měsíci (rovnoměrně)
    posUsual: -25,        // přednostní lékař pozice (např. Ad na JIP 1, Ben na JIP 2)
    juniorUsual: -80,     // JIP mladší měsíce na své pozici (JIP 3)
    juniorComp: -8,       // na pozici JIP mladší měsíce jiný lékař s kompetencí JIP mladší (bez JIP starší)
    prefMatch: -30,       // „Preferuje“ odpovídá skupině pozice (JIP / Konz)
    prefOther: 15,        // „Preferuje“ jinou skupinu
    jipContinuity: -20,   // byl na JIP předchozí pracovní den
    jipSameSlot: -8,      // … a na stejné pozici
    jipCount: 0.5,        // × počet dní na JIP v měsíci (jen lékaři bez preference JIP)
    konzSameSlot: 2,      // stejná Konz jako předchozí pracovní den (střídání)
    konzCount: 4,         // × počet Konz (půldnů) v měsíci (rovnoměrnost)
    konzWeek: 6,          // × počet Konz (půldnů) v tomto týdnu (střídání během týdne)
    konz1Week: 60,        // Konz 1: × počet dní s Konz 1 v tomto týdnu (ideálně nejvýš 1× týdně)
    konzPair: 60,         // × kolikrát už tito dva lékaři byli spolu na Konz v tomto týdnu
    sameAllDay: -40,      // stejné místo dopoledne i odpoledne
    splitDay: 15,         // druhý půlden na jiné pozici
    clinicOtherHalf: 15,  // lékař má v druhém půldni ambulanci
    variantNoise: 8,      // „Jiná varianta“: ke každé ceně náhodně 0 až 8
  };

  /*
   * Výchozí váhy „Doplnit prázdné služby“ (fillServices). Mezi lékaři, kteří službu
   * smějí mít, vyhraje ten s nejnižším skóre. Hodnoty lze měnit v aplikaci
   * (Nastavení → Doplňování služeb, ukládají se do S.serviceWeights); tady jsou
   * jen výchozí. Návod: CHEATSHEET.md.
   */
  const SERVICE_WEIGHTS = {
    perService: 10,  // × počet služeb lékaře v měsíci (rovnoměrnost)
    perWeekend: 6,   // × počet víkendových/svátečních služeb (jen když se obsazuje víkend/svátek)
    nearby: 4,       // lékař má službu ob den (o 2 dny dříve nebo později)
    random: 3,       // náhoda 0 až 3 (každé kliknutí na tlačítko dá jiný výsledek)
  };
  /**
   * Váhy denního provozu, které lze měnit v aplikaci (Nastavení → Návrh denního provozu,
   * ukládají se do S.dailyWeights). Ostatní váhy WEIGHTS jsou jen v kódu.
   */
  const DAILY_WEIGHT_INFO = [
    { key: 'konz1Week', label: 'Konz 1 víckrát v týdnu', help: 'za každý další den s Konz 1 v témže týdnu (cíl: Konz 1 nejvýš 1× týdně)' },
    { key: 'konzPair', label: 'Stejná dvojice na Konz', help: 'za každý den v týdnu, kdy už spolu tito dva lékaři byli na Konz' },
    { key: 'konzWeek', label: 'Rovnoměrnost Konz v týdnu', help: 'za každý půlden Konz (1 i 2), který už lékař v týdnu má' },
    { key: 'konzCount', label: 'Rovnoměrnost Konz v měsíci', help: 'za každý půlden Konz, který už lékař v měsíci má' },
    { key: 'konzSameSlot', label: 'Stejná Konz jako předchozí den', help: 'lékař měl stejnou pozici Konz předchozí pracovní den' },
    { key: 'variantNoise', label: 'Náhoda u „Jiná varianta“', help: 'náhodně 0 až tato hodnota (první návrh je bez náhody)' },
  ];

  /** Váhy denního provozu: WEIGHTS + hodnoty z Nastavení (jen klíče DAILY_WEIGHT_INFO). */
  function dailyWeights(S) {
    const src = (S && S.dailyWeights) || {};
    const out = Object.assign({}, WEIGHTS);
    for (const { key } of DAILY_WEIGHT_INFO) {
      const v = src[key];
      if (v !== '' && v != null && isFinite(Number(v))) out[key] = Number(v);
    }
    return out;
  }
  /** Výchozí hodnoty vah z DAILY_WEIGHT_INFO (pro Nastavení). */
  function dailyWeightDefaults() {
    const o = {};
    for (const { key } of DAILY_WEIGHT_INFO) o[key] = WEIGHTS[key];
    return o;
  }

  /** Popisky vah služeb pro Nastavení (pořadí = pořadí polí). */
  const SERVICE_WEIGHT_INFO = [
    { key: 'perService', label: 'Rovnoměrnost služeb', help: 'přičte se za každou službu, kterou už lékař v měsíci má' },
    { key: 'perWeekend', label: 'Rovnoměrnost víkendů a svátků', help: 'za každou víkendovou/sváteční službu (jen při obsazování víkendu/svátku)' },
    { key: 'nearby', label: 'Penalizace služby ob den', help: 'lékař má službu o 2 dny dříve nebo později' },
    { key: 'random', label: 'Náhoda', help: 'náhodně 0 až tato hodnota (0 = pokaždé stejný výsledek)' },
  ];

  /** Váhy služeb z nastavení (chybějící nebo neplatné hodnoty = výchozí). */
  function serviceWeights(S) {
    const src = (S && S.serviceWeights) || {};
    const out = {};
    for (const k in SERVICE_WEIGHTS) {
      const v = src[k];
      out[k] = v !== '' && v != null && isFinite(Number(v)) ? Number(v) : SERVICE_WEIGHTS[k];
    }
    return out;
  }

  // ------------------------------------------------------------- pomocné funkce
  function clone(x) { return x == null ? x : JSON.parse(JSON.stringify(x)); }

  /** Malá písmena, bez diakritiky, sjednocené mezery. */
  function norm(s) {
    return String(s == null ? '' : s)
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .toLowerCase().replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
  }

  /** Normalizace jména pro porovnávání: bez titulů, teček a diakritiky. */
  function normName(s) {
    return norm(s)
      .replace(/\b(mudr|dr|doc|prof|as|ing|mgr|bc|phd|csc)\b\.?/g, ' ')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  function slug(s) { return normName(s).replace(/ /g, '-') || 'x'; }

  /** Deterministické „náhodné“ číslo 0–1 z textu (FNV-1a). */
  function hashUnit(str) {
    let x = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) { x ^= str.charCodeAt(i); x = Math.imul(x, 0x01000193); }
    x ^= x >>> 15; x = Math.imul(x, 0x2c1b3c6d); x ^= x >>> 12;
    return (x >>> 0) / 4294967296;
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ------------------------------------------------------------------ kalendář
  function daysInMonth(y, m) { return new Date(y, m, 0).getDate(); }
  function nextMonth(y, m) { return m === 12 ? { y: y + 1, m: 1 } : { y, m: m + 1 }; }
  function prevMonth(y, m) { return m === 1 ? { y: y - 1, m: 12 } : { y, m: m - 1 }; }
  function monthKey(y, m) { return y + '-' + String(m).padStart(2, '0'); }
  function monthTitle(y, m) { return MONTHS[m - 1] + ' ' + y; }

  /** Velikonoční neděle (gregoriánský kalendář). */
  function easterSunday(y) {
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
    const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7, mm = Math.floor((a + 11 * h + 22 * l) / 451);
    const month = Math.floor((h + l - 7 * mm + 114) / 31), day = ((h + l - 7 * mm + 114) % 31) + 1;
    return new Date(y, month - 1, day);
  }

  /** Státní svátky ČR: klíč „M-D“ → název. */
  function czechHolidays(y) {
    const H = {
      '1-1': 'Den obnovy samostatného českého státu', '5-1': 'Svátek práce', '5-8': 'Den vítězství',
      '7-5': 'Den slovanských věrozvěstů Cyrila a Metoděje', '7-6': 'Den upálení mistra Jana Husa',
      '9-28': 'Den české státnosti', '10-28': 'Den vzniku samostatného československého státu',
      '11-17': 'Den boje za svobodu a demokracii', '12-24': 'Štědrý den', '12-25': '1. svátek vánoční',
      '12-26': '2. svátek vánoční',
    };
    const es = easterSunday(y);
    const gf = new Date(es); gf.setDate(es.getDate() - 2);
    const em = new Date(es); em.setDate(es.getDate() + 1);
    H[(gf.getMonth() + 1) + '-' + gf.getDate()] = 'Velký pátek';
    H[(em.getMonth() + 1) + '-' + em.getDate()] = 'Velikonoční pondělí';
    return H;
  }

  /**
   * Kalendář měsíce. dayOverrides[den] = 'off' (volný den navíc) | 'work' (pracovní den).
   * working = obsazuje se denní provoz.
   */
  function buildCalendar(y, m, dayOverrides) {
    const H = czechHolidays(y);
    const out = [];
    for (let d = 1; d <= daysInMonth(y, m); d++) {
      const dow = new Date(y, m - 1, d).getDay();
      const weekend = dow === 0 || dow === 6;
      const holiday = H[m + '-' + d] || null;
      let working = !weekend && !holiday;
      const ov = dayOverrides && dayOverrides[d];
      if (ov === 'off') working = false;
      else if (ov === 'work') working = true;
      out.push({ day: d, dow, isoDow: dow === 0 ? 7 : dow, dowName: DOW[dow], weekend, holiday, working, override: ov || null });
    }
    return out;
  }

  // ---------------------------------------------------------------- zaměstnanci
  function fullName(e) { return e ? ((e.title ? e.title + ' ' : '') + e.surname) : ''; }
  function hasComp(e, code) { return !!(e && e.comp && e.comp.indexOf(code) >= 0); }
  /** Smí lékař na některou pozici Konz (Konz 1 nebo Konz 2)? */
  function hasKonz(e) { return KONZ_COMPS.some(k => hasComp(e, k)); }
  function clinicComp(name) { return 'A:' + String(name || '').trim(); }
  function worksOn(e, c) { return !Array.isArray(e.workdays) || e.workdays.indexOf(c.isoDow) >= 0; }
  function isActive(e) { return e && e.active !== false; }

  /** Funkce text → zaměstnanec (podle příjmení, zkratky, jiných jmen). */
  function buildMatcher(S) {
    const map = new Map();
    const put = (k, e) => {
      if (!k) return;
      if (map.has(k) && map.get(k) !== e) map.set(k, null); // nejednoznačné
      else map.set(k, e);
    };
    for (const e of S.employees || []) {
      put(normName(e.surname), e);
      put(normName(e.abbr), e);
      put(normName(fullName(e)), e);
      for (const a of e.aliases || []) put(normName(a), e);
    }
    return function match(text) {
      const n = normName(text);
      if (!n) return null;
      if (map.has(n)) return map.get(n) || null;
      const parts = n.split(' ');
      if (parts.length > 1) {
        for (const p of [parts[parts.length - 1], parts[0]]) {
          if (map.has(p) && map.get(p)) return map.get(p);
        }
      }
      return null;
    };
  }

  function makeAbbr(surname, taken) {
    const s = String(surname || '').trim();
    const base = s.slice(0, 3) || 'X';
    let cand = base, i = 2;
    const takenN = new Set((taken || []).map(norm));
    while (takenN.has(norm(cand))) cand = base + (i++);
    return cand;
  }

  function newEmployee(S, surname) {
    const ids = new Set((S.employees || []).map(e => e.id));
    let id = slug(surname), i = 2;
    while (ids.has(id)) id = slug(surname) + '-' + (i++);
    return {
      id, surname: String(surname || '').trim(), title: 'Dr.',
      abbr: makeAbbr(surname, (S.employees || []).map(e => e.abbr)),
      aliases: [], comp: [], workdays: [1, 2, 3, 4, 5], pref: '', maxServices: null, active: true,
    };
  }

  // ------------------------------------------------------- nastavení / měsíc
  function defaultSettings() {
    const d = (typeof globalThis !== 'undefined' && globalThis.ROZPIS_DEFAULTS) || {};
    return normalizeSettings(clone(d));
  }

  /** Doplní chybějící položky nastavení (např. po aktualizaci aplikace). */
  function normalizeSettings(S) {
    S = S || {};
    if (!S.department) S.department = 'NEUROLOGIE';
    if (S.jipMin == null) S.jipMin = 2;
    if (S.oddMin == null) S.oddMin = 2;
    if (S.showOdd == null) S.showOdd = true;
    if (!HALF_VIEWS.some(v => v.code === S.halfView)) S.halfView = 'lines';
    if (S.clinicSubstitute == null) S.clinicSubstitute = false;
    if (!Array.isArray(S.positions) || !S.positions.length) {
      S.positions = [
        { id: 'K1', label: 'Konz 1', req: 'KONZ1', mandatory: true, noService: true, noConsecutive: true, usual: null },
        { id: 'K2', label: 'Konz 2', req: 'KONZ2', mandatory: true, noService: false, noConsecutive: false, usual: null },
        { id: 'JIP1', label: 'JIP 1', req: 'JIP_ST', mandatory: false, noService: false, noConsecutive: false, usual: null },
        { id: 'JIP2', label: 'JIP 2', req: 'JIP_ST', mandatory: true, noService: false, noConsecutive: false, usual: null },
        { id: 'JIP3', label: 'JIP 3', req: 'JIP', mandatory: true, noService: false, noConsecutive: false, usual: JUNIOR },
      ];
    }
    if (!Array.isArray(S.employees)) S.employees = [];
    for (const e of S.employees) {
      if (!e.id) e.id = slug(e.surname);
      if (!Array.isArray(e.comp)) e.comp = [];
      if (!Array.isArray(e.aliases)) e.aliases = [];
      if (!Array.isArray(e.workdays)) e.workdays = [1, 2, 3, 4, 5];
      if (e.title == null) e.title = 'Dr.';
      if (!e.abbr) e.abbr = makeAbbr(e.surname, S.employees.filter(x => x !== e).map(x => x.abbr));
      if (e.pref == null) e.pref = '';
      if (e.active == null) e.active = true;
      if (e.maxServices === undefined) e.maxServices = null;
    }
    // Nastavení z verze 1 (záloha do 28. 11. 2026): doplnit nová pravidla.
    if (!(S.version >= 2)) {
      const pos = id => S.positions.find(p => p.id === id && p.usual === undefined);
      const emp = id => S.employees.some(e => e.id === id) ? id : null;
      // přednostní lékaři JIP 1 a JIP 2 podle defaults.js (jen pokud takový zaměstnanec existuje)
      const D = (typeof globalThis !== 'undefined' && globalThis.ROZPIS_DEFAULTS) || {};
      const defUsual = id => { const d = (D.positions || []).find(p => p.id === id); return d && d.usual ? emp(d.usual) : null; };
      const k1 = S.positions.find(p => p.id === 'K1');
      if (k1 && k1.noService == null) k1.noService = true;
      if (pos('JIP1')) pos('JIP1').usual = defUsual('JIP1');
      if (pos('JIP2')) pos('JIP2').usual = defUsual('JIP2');
      if (pos('JIP3')) pos('JIP3').usual = JUNIOR;
      S.version = 2;
    }
    // Verze 3 (29. 11. 2026): Konz 1 nesmí mít stejný lékař dva dny po sobě.
    if (!(S.version >= 3)) {
      const k1 = S.positions.find(p => p.id === 'K1');
      if (k1 && k1.noConsecutive == null) k1.noConsecutive = true;
      S.version = 3;
    }
    // Verze 4 (27. 12. 2026): kompetence Konz rozdělena na Konz 1 a Konz 2. Kdo měl „Konz“,
    // dostane obě (rozpis se nezmění); Konz 1 pak stačí odškrtnout u lékařů, kteří na ni nemají chodit.
    if (!(S.version >= 4)) {
      for (const e of S.employees) {
        const i = Array.isArray(e.comp) ? e.comp.indexOf('KONZ') : -1;
        if (i < 0) continue;
        e.comp.splice(i, 1);
        for (const k of KONZ_COMPS) if (e.comp.indexOf(k) < 0) e.comp.push(k);
      }
      for (const p of S.positions) {
        if (p.req === 'KONZ' && p.id === 'K1') p.req = 'KONZ1';
        else if (p.req === 'KONZ' && p.id === 'K2') p.req = 'KONZ2';
      }
      S.version = 4;
    }
    for (const p of S.positions) {
      if (p.usual === undefined) p.usual = null;
      p.noService = !!p.noService;
      p.noConsecutive = !!p.noConsecutive;
    }
    S.serviceWeights = serviceWeights(S);
    { const DW = dailyWeights(S); S.dailyWeights = {}; for (const { key } of DAILY_WEIGHT_INFO) S.dailyWeights[key] = DW[key]; }
    if (!Array.isArray(S.clinics)) S.clinics = [];
    S.clinics.forEach((a, i) => { if (!a.id) a.id = 'a' + Date.now().toString(36) + i; if (!a.half) a.half = 'AM'; if (!a.dow) a.dow = 1; });
    if (!Array.isArray(S.absenceLabels)) S.absenceLabels = [];
    if (!Array.isArray(S.ignoreTexts)) S.ignoreTexts = [];
    if (!Array.isArray(S.ignoreColumns)) S.ignoreColumns = [];
    if (S.googleUrl == null) S.googleUrl = '';
    return S;
  }

  function newMonth(y, m) {
    return {
      year: y, month: m, source: null, sheet: null, sheetNext: null,
      absOverrides: {}, dayOverrides: {}, services: {}, prevLast: { ST: null, ML: null },
      assign: {}, notes: {}, seed: 0, jipJunior: null,
    };
  }

  // ---------------------------------------------------------- listy (xlsx)
  const MONTH_STEMS = MONTHS.map(norm);

  /** Z názvu listu („listopad26“, „duben2026“, „srpen26q“) určí měsíc a rok. */
  function sheetMonth(name) {
    const n = norm(name);
    let best = -1, bestLen = 0;
    MONTH_STEMS.forEach((s, i) => { if (n.indexOf(s) >= 0 && s.length > bestLen) { best = i; bestLen = s.length; } });
    if (best < 0) return null;
    const ym = n.match(/(\d{4}|\d{2})(?!\d)/);
    let year = null;
    if (ym) { year = parseInt(ym[1], 10); if (year < 100) year += 2000; }
    return { month: best + 1, year };
  }

  function findMonthSheet(names, y, m) {
    let fallback = null;
    for (const nm of names || []) {
      const sm = sheetMonth(nm);
      if (!sm || sm.month !== m) continue;
      if (sm.year === y) return nm;
      if (sm.year == null && !fallback) fallback = nm;
    }
    return fallback;
  }

  /** Návrh názvu listu podle zvyklosti tabulky („listopad26“). */
  function guessSheetName(y, m) { return MONTHS[m - 1] + String(y).slice(-2); }

  function excelValueText(v) {
    if (v == null) return '';
    if (v instanceof Date) return v.getUTCDate() + '.' + (v.getUTCMonth() + 1) + '.' + v.getUTCFullYear();
    if (typeof v === 'object') {
      if (Array.isArray(v.richText)) return v.richText.map(r => r.text).join('');
      if ('result' in v) return excelValueText(v.result);
      if ('text' in v) return String(v.text);
      return '';
    }
    return String(v);
  }

  function excelFillKey(fill) {
    if (!fill || fill.type !== 'pattern' || !fill.pattern || fill.pattern === 'none') return null;
    const c = fill.fgColor || fill.bgColor;
    if (!c) return null;
    if (c.argb) return 'FF' + String(c.argb).slice(-6).toUpperCase();
    if (c.theme != null) return 'theme:' + c.theme + (c.tint ? ':' + Math.round(c.tint * 100) : '');
    if (c.indexed != null) return 'indexed:' + c.indexed;
    return null;
  }

  function trimRow(cells) {
    let n = cells.length;
    while (n > 0 && !cells[n - 1].v && !cells[n - 1].fill) n--;
    return cells.slice(0, n);
  }

  /** ExcelJS worksheet → jednoduchý model {name, rows: [[{v, fill}]]}. */
  function modelFromExcelJS(ws, maxRows, maxCols) {
    const nr = Math.min(ws.rowCount || 0, maxRows || 80);
    const nc = Math.min(ws.columnCount || 0, maxCols || 80);
    const rows = [];
    for (let r = 1; r <= nr; r++) {
      const row = ws.getRow(r);
      const cells = [];
      for (let c = 1; c <= nc; c++) {
        const cell = row.getCell(c);
        cells.push({ v: excelValueText(cell.value), fill: excelFillKey(cell.fill) });
      }
      rows.push(trimRow(cells));
    }
    return { name: ws.name, rows };
  }

  /** Odpověď Google gviz (JSON) → model listu (bez barev). */
  function modelFromGviz(name, ...responses) {
    const rows = [];
    for (const resp of responses) {
      const rr = (resp && resp.table && resp.table.rows) || [];
      for (const r of rr) {
        rows.push(trimRow((r.c || []).map(c => ({
          v: c == null ? '' : (c.f != null ? String(c.f) : (c.v == null ? '' : String(c.v))),
          fill: null,
        }))));
      }
    }
    return { name, rows };
  }

  function cellText(cell) {
    return cell && cell.v != null ? String(cell.v).replace(/ /g, ' ').trim() : '';
  }

  function parseDayCell(cell) {
    const t = cellText(cell);
    const m = t.match(/^(\d{1,2})(?:[.,]0+)?(?:\.|$|\s)/);
    if (!m) return null;
    const d = parseInt(m[1], 10);
    return d >= 1 && d <= 31 ? d : null;
  }

  function isWhiteFill(f) { return !f || f === 'FFFFFFFF' || f === 'theme:0' || f === 'indexed:64' || f === 'indexed:9'; }

  /**
   * Rozparsuje list nepřítomností: 1. řádek = jména, 1. sloupec = den v měsíci.
   * Nepřítomnost = neprázdný text v buňce nebo barevná výplň odlišná od výplně
   * řádku (víkendy jsou v tabulce šedé celé).
   * Výsledek: absences[empId][den] = {label, colored}; neznámá jména pod klíčem '?jméno'.
   */
  function parseAbsenceSheet(model, S) {
    const rows = (model && model.rows) || [];
    const match = buildMatcher(S);
    let hdrIdx = 0, best = -1;
    for (let r = 0; r < Math.min(6, rows.length); r++) {
      const cells = rows[r].slice(1);
      const matched = cells.filter(c => match(cellText(c))).length;
      const texts = cells.filter(c => { const t = cellText(c); return t && isNaN(Number(t)); }).length;
      const score = matched * 10 + texts;
      if (score > best) { best = score; hdrIdx = r; }
    }
    const header = rows[hdrIdx] || [];
    const cols = [];
    const unknownNames = [];
    const skip = new Set((S.ignoreColumns || []).map(normName));
    header.forEach((cell, j) => {
      if (j === 0) return;
      const t = cellText(cell);
      if (!t || skip.has(normName(t))) return;
      const e = match(t);
      cols.push({ col: j, name: t, empId: e ? e.id : null });
      if (!e) unknownNames.push(t);
    });
    const ignore = (S.ignoreTexts || []).map(norm).filter(Boolean);
    const absences = {};
    const days = [];
    for (let r = hdrIdx + 1; r < rows.length; r++) {
      const row = rows[r];
      const day = parseDayCell(row[0]);
      if (!day || days.indexOf(day) >= 0) continue;
      days.push(day);
      const cnt = {};
      for (const { col } of cols) { const f = (row[col] && row[col].fill) || ''; cnt[f] = (cnt[f] || 0) + 1; }
      let dom = '', domN = -1;
      for (const f in cnt) if (cnt[f] > domN) { dom = f; domN = cnt[f]; }
      for (const { col, name, empId } of cols) {
        const cell = row[col] || {};
        let label = cellText(cell);
        const f = cell.fill || '';
        const colored = !!f && f !== dom && !isWhiteFill(f);
        if (label && ignore.some(ig => norm(label).indexOf(ig) === 0)) label = '';
        if (!label && !colored) continue;
        const key = empId || ('?' + name);
        (absences[key] = absences[key] || {})[day] = { label, colored };
      }
    }
    return { absences, unknownNames, columns: cols, days: days.length };
  }

  // ------------------------------------------------------------------ kontext
  function makeContext(S, M) {
    const cal = buildCalendar(M.year, M.month, M.dayOverrides);
    const parsed = M.sheet ? parseAbsenceSheet(M.sheet, S) : { absences: {}, unknownNames: [], columns: [], days: 0 };
    const nx = nextMonth(M.year, M.month);
    const parsedNext = M.sheetNext ? parseAbsenceSheet(M.sheetNext, S) : null;
    const byId = {};
    for (const e of S.employees) byId[e.id] = e;
    return {
      S, M, cal, byId, parsed,
      absRaw: parsed.absences,
      absNext: parsedNext ? parsedNext.absences : null,
      next: nx, calNext: buildCalendar(nx.y, nx.m, null),
    };
  }

  function abbrOf(ctx, id) { const e = ctx.byId[id]; return e ? e.abbr : (id ? '?' + id : ''); }

  /** Platná nepřítomnost (včetně ručních úprav): null | {kind: 'D'|'AM'|'PM', label, colored, manual}. */
  function absenceOf(ctx, empId, day) {
    const ovm = ctx.M.absOverrides && ctx.M.absOverrides[empId];
    const ov = ovm && ovm[day];
    const raw = ctx.absRaw[empId] && ctx.absRaw[empId][day];
    if (ov === 'NONE') return null;
    if (ov === 'D' || ov === 'AM' || ov === 'PM') {
      return { kind: ov, label: raw ? raw.label : '', colored: raw ? raw.colored : false, manual: true };
    }
    if (raw) return { kind: 'D', label: raw.label, colored: raw.colored, manual: false };
    return null;
  }

  function isAbsentHalf(ctx, empId, day, half) {
    const a = absenceOf(ctx, empId, day);
    return !!a && (a.kind === 'D' || a.kind === half);
  }

  /** Kdo má službu v daný den (den 0 = poslední den předchozího měsíce). */
  function servicePeople(ctx, day) {
    if (day === 0) { const p = ctx.M.prevLast || {}; return [p.ST, p.ML].filter(Boolean); }
    const s = ctx.M.services && ctx.M.services[day];
    return s ? [s.ST, s.ML].filter(Boolean) : [];
  }

  function isPostService(ctx, empId, day) { return servicePeople(ctx, day - 1).indexOf(empId) >= 0; }

  /** Proč zaměstnanec nemůže mít denní pozici v daném půldni (prázdné pole = může). */
  function dailyBlockers(ctx, e, c, half) {
    const r = [];
    if (!isActive(e)) r.push('neaktivní');
    if (!worksOn(e, c)) r.push('v tento den nepracuje');
    const a = absenceOf(ctx, e.id, c.day);
    if (a && (a.kind === 'D' || a.kind === half)) r.push('nepřítomen' + (a.label ? ' (' + a.label + ')' : ''));
    if (isPostService(ctx, e.id, c.day)) r.push('po službě');
    return r;
  }

  // -------------------------------------------------------- pozice daného dne
  function posGroup(p) { return String(p.req || '').indexOf('JIP') === 0 ? 'JIP' : 'KONZ'; }

  /** Všechna místa (pozice × půlden) pracovního dne. */
  function daySlots(ctx, c) {
    const slots = [];
    for (const p of ctx.S.positions) {
      for (const h of HALVES) slots.push({ key: p.id, half: h, kind: 'POS', pos: p, mandatory: !!p.mandatory, group: posGroup(p), label: p.label });
    }
    for (const a of ctx.S.clinics || []) {
      if (a.dow === c.isoDow && a.name) {
        slots.push({ key: 'C:' + a.id, half: a.half, kind: 'CLINIC', clinic: a, mandatory: true, group: 'CLINIC', label: a.name });
      }
    }
    return slots;
  }

  function canDo(e, slot) {
    if (slot.kind === 'CLINIC') return hasComp(e, clinicComp(slot.clinic.name));
    const req = slot.pos.req;
    if (req === 'JIP') return hasComp(e, 'JIP_ST') || hasComp(e, 'JIP_ML');
    if (req === 'KONZ') return hasKonz(e);
    return hasComp(e, req);
  }

  function slotTitle(s) { return s.label + ' (' + HALF_LABEL[s.half] + ')'; }

  /** Ambulance zrušená pro daný den (v rozpisu „zavřeno“). */
  function isClosed(dA, s) { return !!(dA && dA[s.key] && dA[s.key].closed); }

  /** JIP mladší měsíce (id), je-li vybrán a existuje. */
  function jipJunior(ctx) {
    const id = ctx.M.jipJunior;
    return id && ctx.byId[id] ? id : null;
  }
  function juniorPositions(S) { return S.positions.filter(p => p.usual === JUNIOR); }
  function juniorLabel(S) {
    const jp = juniorPositions(S);
    return jp.length ? jp.map(p => p.label).join(', ') : 'JIP';
  }
  /** Smí JIP mladší měsíce na toto místo? Jen na své pozici (JIP 3), jinak nikam. */
  function juniorMayTake(S, s) {
    if (s.kind !== 'POS') return false;
    return juniorPositions(S).length ? s.pos.usual === JUNIOR : posGroup(s.pos) === 'JIP';
  }

  /** Přednostní lékař místa (id) – obvyklý lékař ambulance, přednostní lékař pozice. */
  function usualOf(ctx, s) {
    if (s.kind === 'CLINIC') return s.clinic.usual || null;
    return s.pos.usual === JUNIOR ? jipJunior(ctx) : (s.pos.usual || null);
  }

  function hasServiceOn(ctx, empId, day) { return servicePeople(ctx, day).indexOf(empId) >= 0; }

  /**
   * Má lékař pozici posId v daný den (dopoledne nebo odpoledne)? Jen pracovní dny
   * měsíce. A = přiřazení měsíce (výchozí M.assign; návrh předává rozpracované).
   */
  function hasPosOn(ctx, empId, day, posId, A) {
    const c = ctx.cal[day - 1];
    if (!c || !c.working) return false;
    const dA = (A || ctx.M.assign || {})[day];
    const v = dA && dA[posId];
    return !!v && (v.AM === empId || v.PM === empId);
  }

  /** Pravidla vázaná na konkrétní místo (doplňuje dailyBlockers). Prázdné pole = smí. */
  function slotBlockers(ctx, e, c, s, A) {
    const r = [];
    if (s.kind === 'POS' && s.pos.noService && hasServiceOn(ctx, e.id, c.day)) r.push('má ten den službu');
    if (s.kind === 'POS' && s.pos.noConsecutive) {
      // dva dny po sobě = kalendářní dny (pátek a pondělí nevadí)
      if (hasPosOn(ctx, e.id, c.day - 1, s.pos.id, A)) r.push(s.pos.label + ' i předchozí den');
      if (hasPosOn(ctx, e.id, c.day + 1, s.pos.id, A)) r.push(s.pos.label + ' i následující den');
    }
    if (e.id === jipJunior(ctx) && !juniorMayTake(ctx.S, s)) r.push('JIP mladší měsíce – smí jen na ' + juniorLabel(ctx.S));
    return r;
  }

  // ---------------------------------------------- přiřazovací problém (Kuhn–Munkres)
  /** Minimální přiřazení: cost n×m, n ≤ m. Vrací pro každý řádek index sloupce. */
  function hungarian(cost) {
    const n = cost.length;
    if (!n) return [];
    const m = cost[0].length;
    const INF = Infinity;
    const u = new Float64Array(n + 1), v = new Float64Array(m + 1);
    const p = new Int32Array(m + 1), way = new Int32Array(m + 1);
    for (let i = 1; i <= n; i++) {
      p[0] = i;
      let j0 = 0;
      const minv = new Float64Array(m + 1).fill(INF);
      const used = new Uint8Array(m + 1);
      do {
        used[j0] = 1;
        const i0 = p[j0];
        let delta = INF, j1 = 0;
        const row = cost[i0 - 1];
        for (let j = 1; j <= m; j++) {
          if (used[j]) continue;
          const cur = row[j - 1] - u[i0] - v[j];
          if (cur < minv[j]) { minv[j] = cur; way[j] = j0; }
          if (minv[j] < delta) { delta = minv[j]; j1 = j; }
        }
        for (let j = 0; j <= m; j++) {
          if (used[j]) { u[p[j]] += delta; v[j] -= delta; } else minv[j] -= delta;
        }
        j0 = j1;
      } while (p[j0] !== 0);
      do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
    }
    const ans = new Array(n).fill(-1);
    for (let j = 1; j <= m; j++) if (p[j]) ans[p[j] - 1] = j - 1;
    return ans;
  }

  // ------------------------------------------------------- rozpis ambulancí
  /**
   * Obsadí nezamčené ambulance jednoho dne z pevného týdenního rozpisu (Nastavení →
   * Ambulance): obvyklého lékaře, může-li (přítomen, ne po službě, v tom půldni nemá
   * jiné zamčené místo). Když nemůže a je povolen zástup, dostane ambulanci jiný lékař
   * s kompetencí (nejméně ambulancí v měsíci). Jinak zůstane „neobsazeno“.
   * busy[půlden] = obsazení lékaři (doplní se o lékaře ambulancí), count = ambulance v měsíci.
   */
  function fillDayClinics(ctx, c, dA, slots, busy, count, seed) {
    const S = ctx.S, W = dailyWeights(S);
    const todo = slots.filter(s => s.kind === 'CLINIC' && !(dA[s.key] && dA[s.key].lock));
    const free = (e, s) => !!e && isActive(e) && canDo(e, s) && !busy[s.half].has(e.id) &&
      !dailyBlockers(ctx, e, c, s.half).length && !slotBlockers(ctx, e, c, s).length;
    const put = (s, id) => {
      dA[s.key] = { AM: null, PM: null, lock: false };
      dA[s.key][s.half] = id;
      if (id) busy[s.half].add(id);
    };
    const rest = [];
    for (const s of todo) {
      const e = ctx.byId[s.clinic.usual];
      if (free(e, s)) put(s, e.id); else rest.push(s);
    }
    // zástup až po všech obvyklých lékařích, aby nikomu nevzal jeho vlastní ambulanci
    for (const s of rest) {
      let best = null, bestCost = Infinity;
      if (S.clinicSubstitute) {
        for (const e of S.employees) {
          if (!free(e, s)) continue;
          let cost = W.clinicCount * (count[e.id] || 0);
          // lékař bez kompetencí JIP/Konz je jinde méně potřeba
          if (hasComp(e, 'JIP_ST') || hasComp(e, 'JIP_ML') || hasKonz(e)) cost += 1;
          if (seed) cost += hashUnit(seed + '|' + c.day + '|' + e.id + '|' + s.key) * W.variantNoise;
          if (cost < bestCost) { best = e; bestCost = cost; }
        }
      }
      put(s, best ? best.id : null);
    }
  }

  /**
   * Rozepíše ambulance na celý měsíc z Nastavení (viz fillDayClinics). Ostatní buňky
   * (Konz, JIP, oddělení) nemění; zamčené a zavřené ambulance zůstanou. Zamčené pozice
   * se respektují (lékař na zamčené pozici ambulanci v tom půldni nedostane).
   * Vrací nové přiřazení měsíce (M.assign).
   */
  function proposeClinics(ctx, opts) {
    const seed = (opts && opts.seed) || 0;
    const out = clone(ctx.M.assign || {});
    const count = {};
    for (const c of ctx.cal) {
      if (!c.working) continue;
      const slots = daySlots(ctx, c);
      if (!slots.some(s => s.kind === 'CLINIC')) continue;
      const dA = out[c.day] = out[c.day] || {};
      const busy = { AM: new Set(), PM: new Set() };
      for (const s of slots) {
        const v = dA[s.key];
        if (v && v.lock && v[s.half]) busy[s.half].add(v[s.half]);
      }
      fillDayClinics(ctx, c, dA, slots, busy, count, seed);
      for (const s of slots) {
        const id = s.kind === 'CLINIC' && dA[s.key] && dA[s.key][s.half];
        if (id) count[id] = (count[id] || 0) + 1;
      }
    }
    return out;
  }

  // ------------------------------------------------- návrh denního provozu
  /**
   * Navrhne obsazení Konz/JIP/ambulancí/oddělení pro všechny pracovní dny.
   * Ručně zamčené buňky (lock) zůstanou beze změny. opts.seed > 0 = jiná varianta.
   * Nejdřív se každý den obsadí ambulance z Nastavení (fillDayClinics), pak se
   * zbylí lékaři rozdělí na pozice: každý půlden jako optimální přiřazení (maďarská
   * metoda); cena zohledňuje kompetence, dostupnost, preference, kontinuitu (stejný
   * lékař celý den / další den na JIP), rovnoměrné rozložení během měsíce a střídání
   * na Konz během týdne. Váhy: WEIGHTS, část z Nastavení (dailyWeights).
   */
  function proposeDaily(ctx, opts) {
    opts = opts || {};
    const S = ctx.S, M = ctx.M, W = dailyWeights(S);
    const seed = opts.seed || 0;
    const noise = seed ? W.variantNoise : 0;
    const J = jipJunior(ctx);
    const old = M.assign || {};
    const out = {};
    // zamčené buňky převezmeme
    for (const d in old) {
      for (const k in old[d]) {
        const v = old[d][k];
        if (v && v.lock) (out[d] = out[d] || {})[k] = clone(v);
      }
    }
    const cnt = { JIP: {}, KONZ: {}, CLINIC: {}, ODD: {} };
    const inc = (g, id, x) => { cnt[g][id] = (cnt[g][id] || 0) + (x || 1); };
    const emps = S.employees.filter(isActive);
    let prevDayA = null;

    for (const c of ctx.cal) {
      if (!c.working) {
        if (out[c.day]) {
          for (const k in out[c.day]) if (!out[c.day][k].lock) delete out[c.day][k];
        }
        continue;
      }
      const dA = out[c.day] = out[c.day] || {};
      const slots = daySlots(ctx, c);
      for (const s of slots) if (!(dA[s.key] && dA[s.key].lock)) dA[s.key] = { AM: null, PM: null, lock: false };

      // kontinuita s předchozím pracovním dnem
      const prevJip = new Set(), prevSlot = new Set();
      if (prevDayA) {
        for (const p of S.positions) {
          const v = prevDayA[p.id];
          if (!v) continue;
          for (const h of HALVES) {
            if (!v[h]) continue;
            if (posGroup(p) === 'JIP') prevJip.add(v[h]);
            prevSlot.add(v[h] + '|' + p.id);
          }
        }
      }
      // obsazení lékaři: zamčené buňky a (nejdřív) ambulance z Nastavení
      const fixedBusy = { AM: new Set(), PM: new Set() };
      for (const s of slots) {
        const v = dA[s.key];
        if (v && v.lock && v[s.half]) fixedBusy[s.half].add(v[s.half]);
      }
      fillDayClinics(ctx, c, dA, slots, fixedBusy, cnt.CLINIC, seed);
      const clinicHalf = { AM: new Set(), PM: new Set() };
      for (const s of slots) {
        const id = s.kind === 'CLINIC' && dA[s.key] && dA[s.key][s.half];
        if (id) clinicHalf[s.half].add(id);
      }
      const lockedOdd = new Set(dA.ODD && dA.ODD.lock ? dA.ODD.ids || [] : []);
      const wk = konzWeekStats(ctx, c.day, out);
      const konzKeys = S.positions.filter(p => posGroup(p) === 'KONZ').map(p => p.id);

      /** Kdo je (prozatím) na ostatních Konz v půldni h: zamčené buňky, jinak předchozí výpočet prov. */
      const konzPartners = (s, e, h, prov) => {
        const r = [];
        for (const k of konzKeys) {
          if (k === s.key) continue;
          const v = dA[k];
          const id = v && v.lock ? v[h] : (prov && prov.bySlot[k]);
          if (id && id !== e.id) r.push(id);
        }
        return r;
      };

      const slotCost = (s, e, h, other, pass, prov) => {
        if (!canDo(e, s)) return BIG;
        // Konz 1 v den služby nebo dva dny po sobě, JIP mladší měsíce jinde
        if (slotBlockers(ctx, e, c, s, out).length) return BIG;
        if (s.group === 'JIP' && lockedOdd.has(e.id)) return BIG;
        let cost = W.base;
        const pref = e.pref || '';
        const usual = usualOf(ctx, s);
        if (usual === e.id) cost += e.id === J ? W.juniorUsual : W.posUsual;
        if (s.group === 'JIP') {
          if (pref === 'JIP') cost += W.prefMatch; else if (pref) cost += W.prefOther;
          if (s.pos.usual === JUNIOR && usual !== e.id && hasComp(e, 'JIP_ML') && !hasComp(e, 'JIP_ST')) cost += W.juniorComp;
          if (prevJip.has(e.id)) cost += W.jipContinuity;
          if (prevSlot.has(e.id + '|' + s.key)) cost += W.jipSameSlot;
          if (pref !== 'JIP') cost += W.jipCount * (cnt.JIP[e.id] || 0); // stálé lékaře JIP nevyrovnáváme
        } else {
          if (pref === 'KONZ') cost += W.prefMatch; else if (pref) cost += W.prefOther;
          if (prevSlot.has(e.id + '|' + s.key)) cost += W.konzSameSlot;
          cost += W.konzCount * (cnt.KONZ[e.id] || 0);
          // střídání během týdne: Konz celkem, Konz 1 nejvýš jednou, různé dvojice
          cost += W.konzWeek * (wk.konz[e.id] || 0);
          if (s.key === 'K1') cost += W.konz1Week * ((wk.days.K1 && wk.days.K1[e.id]) || 0);
          for (const q of konzPartners(s, e, h, prov)) cost += W.konzPair * (wk.pairs[pairKey(e.id, q)] || 0);
        }
        const oh = h === 'AM' ? 'PM' : 'AM';
        if (other) {
          const os = other.byPerson[e.id];
          if (os === s.key) cost += W.sameAllDay;
          else if (os || clinicHalf[oh].has(e.id)) cost += W.splitDay;
        } else if (pass === 0 && clinicHalf[oh].has(e.id)) cost += W.clinicOtherHalf;
        // šum varianty: stejný pro oba půldny, aby se místo zbytečně nedělilo
        if (noise) cost += hashUnit(seed + '|' + c.day + '|' + e.id + '|' + s.key) * noise;
        return cost;
      };

      // ambulance jsou už obsazené – přiřazení řeší jen pozice (Konz, JIP)
      // prov = předchozí výpočet téhož půldne (odhad, kdo bude na druhé Konz – kvůli dvojicím)
      const solveHalf = (h, other, pass, prov) => {
        const rows = slots.filter(s => s.half === h && s.kind === 'POS' && !(dA[s.key] && dA[s.key].lock));
        const res = { bySlot: {}, byPerson: {} };
        if (!rows.length) return res;
        const people = emps.filter(e => !fixedBusy[h].has(e.id) && dailyBlockers(ctx, e, c, h).length === 0);
        const nP = people.length, nR = rows.length;
        const cost = rows.map((s, i) => {
          const row = new Array(nP + nR);
          for (let j = 0; j < nP; j++) row[j] = slotCost(s, people[j], h, other, pass, prov);
          for (let j = 0; j < nR; j++) row[nP + j] = j === i ? (s.mandatory ? EMPTY_MANDATORY : W.emptyOptional) : BIG;
          return row;
        });
        hungarian(cost).forEach((j, i) => {
          if (j >= 0 && j < nP && cost[i][j] < BIG / 2) {
            res.bySlot[rows[i].key] = people[j].id;
            res.byPerson[people[j].id] = rows[i].key;
          }
        });
        return res;
      };

      // AM a PM se počítají střídavě, každý s ohledem na druhý půlden (celodenní obsazení);
      // třetí kolo zpřesní odhad dvojic na Konz
      const res = { AM: null, PM: null };
      for (let pass = 0; pass < 3; pass++) {
        res.AM = solveHalf('AM', res.PM, pass, res.AM || res.PM);
        res.PM = solveHalf('PM', res.AM, pass, res.PM || res.AM);
      }
      for (const s of slots) {
        const v = dA[s.key];
        if (s.kind !== 'POS' || v.lock) continue;
        v[s.half] = res[s.half].bySlot[s.key] || null;
      }
      // nepovinné místo obsazené jen na půl dne doplnit stejným lékařem, je-li volný
      for (const p of S.positions) {
        const v = dA[p.id];
        if (p.mandatory || !v || v.lock || !!v.AM === !!v.PM) continue;
        const id = v.AM || v.PM, h = v.AM ? 'PM' : 'AM';
        const e = ctx.byId[id];
        const busyThere = slots.some(s => s.half === h && dA[s.key] && dA[s.key][h] === id);
        const slot = slots.find(s => s.key === p.id && s.half === h);
        if (!busyThere && !fixedBusy[h].has(id) && dailyBlockers(ctx, e, c, h).length === 0 &&
          slotBlockers(ctx, e, c, slot, out).length === 0) v[h] = id;
      }

      // oddělení: zbývající lékaři s kompetencí, kteří ten den nejsou na JIP (ani JIP mladší měsíce)
      const jipIds = new Set(), busy = { AM: new Set(), PM: new Set() };
      for (const s of slots) {
        const id = dA[s.key] && dA[s.key][s.half];
        if (!id) continue;
        busy[s.half].add(id);
        if (s.group === 'JIP') jipIds.add(id);
      }
      if (!(dA.ODD && dA.ODD.lock)) {
        const ids = emps.filter(e => hasComp(e, 'ODD') && !jipIds.has(e.id) && e.id !== J &&
          HALVES.some(h => !busy[h].has(e.id) && dailyBlockers(ctx, e, c, h).length === 0)).map(e => e.id);
        dA.ODD = { ids, lock: false };
      }
      // počty pro vyrovnávání
      const jipDay = new Set();
      for (const s of slots) {
        const id = dA[s.key] && dA[s.key][s.half];
        if (!id) continue;
        if (s.group === 'JIP') jipDay.add(id);
        else if (s.group === 'KONZ') inc('KONZ', id);
        else inc('CLINIC', id);
      }
      jipDay.forEach(id => inc('JIP', id));
      for (const id of dA.ODD.ids || []) inc('ODD', id);
      prevDayA = dA;
    }
    return out;
  }

  function pairKey(a, b) { return a < b ? a + '|' + b : b + '|' + a; }

  /**
   * Konz v týdnu (po–ne) dne day, mimo den day samotný, podle přiřazení A (rozpracovaný
   * návrh: hotové dny + zamčené buňky dalších dnů). konz[id] = půldny na Konz,
   * days[posId][id] = dny na dané pozici Konz, pairs[„a|b“] = dny, kdy byli a, b spolu na Konz
   * (v tomtéž půldni). Jen dny tohoto měsíce.
   */
  function konzWeekStats(ctx, day, A) {
    const out = { konz: {}, days: {}, pairs: {} };
    const c0 = ctx.cal[day - 1];
    const mon = day - c0.isoDow + 1;
    const kp = ctx.S.positions.filter(p => posGroup(p) === 'KONZ');
    for (let d = Math.max(1, mon); d <= Math.min(ctx.cal.length, mon + 6); d++) {
      if (d === day || !ctx.cal[d - 1].working) continue;
      const dA = A[d];
      if (!dA) continue;
      const pairs = new Set();
      for (const p of kp) {
        const v = dA[p.id];
        if (!v) continue;
        const ids = new Set();
        for (const h of HALVES) if (v[h]) { ids.add(v[h]); out.konz[v[h]] = (out.konz[v[h]] || 0) + 1; }
        const pd = out.days[p.id] = out.days[p.id] || {};
        ids.forEach(id => { pd[id] = (pd[id] || 0) + 1; });
      }
      for (const h of HALVES) {
        const ids = kp.map(p => dA[p.id] && dA[p.id][h]).filter(Boolean);
        for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) if (ids[i] !== ids[j]) pairs.add(pairKey(ids[i], ids[j]));
      }
      pairs.forEach(k => { out.pairs[k] = (out.pairs[k] || 0) + 1; });
    }
    return out;
  }

  // --------------------------------------------------------------- služby
  /**
   * Načte služby z vloženého textu (zkopírované řádky z tabulky):
   * „den [den v týdnu] služba-starší služba-mladší“, oddělené tabulátorem / středníkem.
   * Bez sloupce s dnem se řádky berou postupně od 1. dne.
   */
  function parseServicesText(text, ctx) {
    const match = buildMatcher(ctx.S);
    const lines = String(text || '').split(/\r?\n/);
    const services = {};
    const problems = [];
    const n = ctx.cal.length;
    const dowN = DOW.map(norm);
    let seq = 0;
    for (let li = 0; li < lines.length; li++) {
      const line = lines[li];
      const hasTab = line.indexOf('\t') >= 0;
      if (!line.trim() && !hasTab) continue;
      let cells = (hasTab ? line.split('\t') : line.split(/;|,|\s{2,}/)).map(s => s.trim());
      let day = null;
      if (cells.length && /^\d{1,2}(\.|$)/.test(cells[0])) { day = parseInt(cells[0], 10); cells = cells.slice(1); }
      cells = cells.filter(x => dowN.indexOf(norm(x)) < 0);
      const anyName = cells.some(x => x && match(x));
      if (day == null && !anyName && cells.some(Boolean)) continue; // záhlaví apod.
      if (day == null) day = ++seq; else seq = day;
      if (day < 1 || day > n) { problems.push('Řádek ' + (li + 1) + ': den ' + day + ' není v tomto měsíci'); continue; }
      const out = { ST: null, ML: null };
      SERVICE_TYPES.forEach((t, i) => {
        const raw = cells[i] || '';
        if (!raw) return;
        const e = match(raw);
        if (e) out[t] = e.id;
        else problems.push(day + '. ' + (t === 'ST' ? 'starší' : 'mladší') + ': nerozpoznané jméno „' + raw + '“');
      });
      services[day] = out;
    }
    return { services, problems };
  }

  /** Kandidáti na službu (pro výběr i automatické doplnění). */
  function serviceBlockers(ctx, e, day, type, services) {
    const sv = services || ctx.M.services || {};
    const has = (d, id) => {
      if (d === 0) { const p = ctx.M.prevLast || {}; return p.ST === id || p.ML === id; }
      const s = sv[d];
      return !!s && (s.ST === id || s.ML === id);
    };
    const r = [];
    if (!isActive(e)) r.push('neaktivní');
    if (!hasComp(e, type)) r.push('nemá kompetenci');
    const a = absenceOf(ctx, e.id, day);
    if (a) r.push('nepřítomen' + (a.label ? ' (' + a.label + ')' : '') + (a.kind !== 'D' ? ' ' + HALF_WORD[a.kind] : ''));
    if (has(day - 1, e.id)) r.push('má službu předchozí den');
    if (has(day + 1, e.id)) r.push('má službu následující den');
    const other = sv[day] && sv[day][type === 'ST' ? 'ML' : 'ST'];
    if (other === e.id) r.push('má ten den druhou službu');
    return r;
  }

  /** Doplní prázdné služby (nejvíce omezené dny první, rovnoměrně mezi lékaře). */
  function fillServices(ctx, opts) {
    opts = opts || {};
    const S = ctx.S;
    const SW = Object.assign(serviceWeights(S), opts.weights || {}); // váhy z Nastavení
    const rnd = mulberry32((opts.seed || 1) * 104729 + 3);
    const sv = clone(ctx.M.services || {});
    const count = {}, wk = {};
    const total = id => (count[id] || 0);
    for (const d in sv) {
      for (const t of SERVICE_TYPES) {
        const id = sv[d] && sv[d][t];
        if (!id) continue;
        count[id] = (count[id] || 0) + 1;
        const c = ctx.cal[d - 1];
        if (c && !c.working) wk[id] = (wk[id] || 0) + 1;
      }
    }
    const todo = [];
    for (const c of ctx.cal) for (const t of SERVICE_TYPES) if (!(sv[c.day] && sv[c.day][t])) todo.push({ c, t });
    const candidates = ({ c, t }) => S.employees.filter(e =>
      serviceBlockers(ctx, e, c.day, t, sv).length === 0 &&
      (e.maxServices == null || e.maxServices === '' || total(e.id) < Number(e.maxServices)));
    const filled = [];
    while (todo.length) {
      let bi = 0, bc = null;
      todo.forEach((x, i) => { const cs = candidates(x); if (!bc || cs.length < bc.length) { bc = cs; bi = i; } });
      const x = todo.splice(bi, 1)[0];
      if (!bc.length) continue;
      const near = (e, d) => [d - 2, d + 2].some(dd => sv[dd] && (sv[dd].ST === e.id || sv[dd].ML === e.id));
      const score = e => SW.perService * total(e.id) + (x.c.working ? 0 : SW.perWeekend * (wk[e.id] || 0)) +
        (near(e, x.c.day) ? SW.nearby : 0) + rnd() * SW.random;
      bc.sort((a, b) => score(a) - score(b));
      const id = bc[0].id;
      sv[x.c.day] = sv[x.c.day] || { ST: null, ML: null };
      sv[x.c.day][x.t] = id;
      count[id] = total(id) + 1;
      if (!x.c.working) wk[id] = (wk[id] || 0) + 1;
      filled.push({ day: x.c.day, type: x.t, id });
    }
    return { services: sv, filled };
  }

  // ------------------------------------------------------------- kontrola
  /** Kontrola celého měsíce. Vrací [{day, key, half, sev: 'error'|'warn', msg, empId}]. */
  function checkMonth(ctx) {
    const S = ctx.S, M = ctx.M;
    const P = [];
    const add = (day, key, half, sev, msg, empId) => P.push({ day, key, half, sev, msg, empId: empId || null });
    const anyComp = code => S.employees.some(e => isActive(e) && hasComp(e, code));

    for (const c of ctx.cal) {
      const d = c.day;
      const sv = (M.services && M.services[d]) || {};
      for (const t of SERVICE_TYPES) {
        const id = sv[t];
        const L = SERVICE_LABEL[t];
        if (!id) { add(d, 'S:' + t, null, 'error', L + ': neobsazeno'); continue; }
        const e = ctx.byId[id];
        if (!e) { add(d, 'S:' + t, null, 'error', L + ': neznámý zaměstnanec'); continue; }
        if (!hasComp(e, t)) add(d, 'S:' + t, null, 'error', L + ': ' + fullName(e) + ' nemá kompetenci', id);
        if (!isActive(e)) add(d, 'S:' + t, null, 'warn', L + ': ' + fullName(e) + ' je neaktivní', id);
        const a = absenceOf(ctx, id, d);
        if (a) {
          add(d, 'S:' + t, null, a.kind === 'AM' ? 'warn' : 'error',
            L + ': ' + fullName(e) + ' je nepřítomen' + (a.label ? ' (' + a.label + ')' : '') + (a.kind !== 'D' ? ' – ' + HALF_WORD[a.kind] : ''), id);
        }
        if (isPostService(ctx, id, d)) add(d, 'S:' + t, null, 'error', L + ': ' + fullName(e) + ' má službu i předchozí den', id);
      }
      if (sv.ST && sv.ST === sv.ML) add(d, 'S:ML', null, 'error', 'Stejný lékař má službu starší i mladší', sv.ST);

      const dA = (M.assign && M.assign[d]) || {};
      if (!c.working) {
        const any = Object.keys(dA).some(k => k === 'ODD' ? (dA.ODD.ids || []).length : dA[k] && (dA[k].AM || dA[k].PM));
        if (any) add(d, null, null, 'warn', 'Víkend/svátek: denní provoz se neobsazuje (záznamy se ignorují)');
        continue;
      }
      const slots = daySlots(ctx, c);
      const used = { AM: {}, PM: {} };
      const jip = { AM: [], PM: [] };
      for (const s of slots) {
        if (isClosed(dA, s)) continue; // zavřená ambulance se neobsazuje
        const v = dA[s.key] || {};
        const id = v[s.half];
        const L = slotTitle(s);
        if (!id) {
          if (s.kind === 'CLINIC') {
            // neobsazená ambulance není chyba – v rozpisu se zapíše „neobsazeno“
            let msg = L + ': neobsazeno';
            if (!anyComp(clinicComp(s.clinic.name))) msg += ' – nikdo nemá kompetenci „' + s.clinic.name + '“ (Nastavení)';
            else if (!s.clinic.usual && !S.clinicSubstitute) msg += ' – ambulance nemá obvyklého lékaře (Nastavení)';
            add(d, s.key, s.half, 'warn', msg);
          } else if (s.mandatory) add(d, s.key, s.half, 'error', L + ': neobsazeno');
          continue;
        }
        const e = ctx.byId[id];
        if (!e) { add(d, s.key, s.half, 'error', L + ': neznámý zaměstnanec'); continue; }
        if (!canDo(e, s)) add(d, s.key, s.half, 'error', L + ': ' + e.abbr + ' nemá kompetenci', id);
        for (const b of dailyBlockers(ctx, e, c, s.half)) {
          add(d, s.key, s.half, b === 'v tento den nepracuje' ? 'warn' : 'error', L + ': ' + e.abbr + ' – ' + b, id);
        }
        for (const b of slotBlockers(ctx, e, c, s)) add(d, s.key, s.half, 'error', L + ': ' + e.abbr + ' – ' + b, id);
        (used[s.half][id] = used[s.half][id] || []).push(s);
        if (s.group === 'JIP') jip[s.half].push(e);
      }
      // JIP mladší měsíce: je-li k dispozici, patří na svou pozici (JIP 3)
      const J = jipJunior(ctx);
      const jp = juniorPositions(S);
      if (J && jp.length) {
        const eJ = ctx.byId[J];
        for (const h of HALVES) {
          if (used[h][J] || dailyBlockers(ctx, eJ, c, h).length) continue;
          add(d, jp[0].id, h, 'warn', 'JIP mladší měsíce ' + eJ.abbr + ' je volný, ale není na ' + juniorLabel(S) + ' (' + HALF_LABEL[h] + ')', J);
        }
      }
      for (const h of HALVES) {
        for (const id in used[h]) {
          const list = used[h][id];
          if (list.length < 2) continue;
          const names = list.map(s => s.label).join(' + ');
          const clinic = list.some(s => s.kind === 'CLINIC');
          for (const s of list) {
            add(d, s.key, h, 'error', abbrOf(ctx, id) + ' má současně ' + names + ' (' + HALF_LABEL[h] + ')' +
              (clinic ? ' – v době ambulance nelze jiná pozice' : ''), id);
          }
        }
        const j = jip[h];
        if (j.length < S.jipMin) add(d, 'JIP', h, 'error', 'JIP (' + HALF_LABEL[h] + '): obsazeno ' + j.length + ' z min. ' + S.jipMin);
        if (j.length && !j.some(e => hasComp(e, 'JIP_ST'))) add(d, 'JIP', h, 'error', 'JIP (' + HALF_LABEL[h] + '): chybí lékař s kompetencí JIP starší');
      }
      const odd = (dA.ODD && dA.ODD.ids) || [];
      const jipIds = new Set(jip.AM.concat(jip.PM).map(e => e.id));
      for (const id of odd) {
        const e = ctx.byId[id];
        if (!e) { add(d, 'ODD', null, 'error', 'Oddělení: neznámý zaměstnanec'); continue; }
        if (jipIds.has(id)) add(d, 'ODD', null, 'error', 'Oddělení: ' + e.abbr + ' má ten den JIP', id);
        else if (id === J) add(d, 'ODD', null, 'error', 'Oddělení: ' + e.abbr + ' je JIP mladší měsíce – smí jen na ' + juniorLabel(S), id);
        if (!hasComp(e, 'ODD')) add(d, 'ODD', null, 'warn', 'Oddělení: ' + e.abbr + ' nemá kompetenci', id);
        const blk = HALVES.map(h => dailyBlockers(ctx, e, c, h));
        if (blk[0].length && blk[1].length) add(d, 'ODD', null, 'error', 'Oddělení: ' + e.abbr + ' – ' + blk[0].join(', '), id);
      }
      if (S.showOdd && odd.length < S.oddMin) add(d, 'ODD', null, 'warn', 'Oddělení: ' + odd.length + ' lékařů (min. ' + S.oddMin + ')');
    }
    return P;
  }

  // --------------------------------------------------- stáže a dovolené (text)
  function mapLabel(S, raw) {
    const n = norm(raw);
    if (!n) return '';
    for (const m of S.absenceLabels || []) if (norm(m.from) === n) return m.to || '';
    return String(raw).trim();
  }

  /** Do kdy pokračuje nepřítomnost v příštím měsíci (den) – podle listu příštího měsíce. */
  function continuation(ctx, empId) {
    const A = ctx.absNext && ctx.absNext[empId];
    if (!A) return null;
    let last = null;
    for (const c of ctx.calNext) {
      if (A[c.day]) last = c.day;
      else if (!c.working) continue;
      else break;
    }
    return last;
  }

  /**
   * Text sloupce „Stáže, dovolená“: souvislé úseky nepřítomnosti (přes víkendy
   * a svátky), zapsané u prvního pracovního dne úseku, např. „Ben 16-23.“.
   * Vrací {den: [texty]}.
   */
  function absenceSummary(ctx) {
    const out = {};
    for (const e of ctx.S.employees) {
      const runs = [];
      let cur = null;
      const close = () => { if (cur) runs.push(cur); cur = null; };
      for (const c of ctx.cal) {
        const a = absenceOf(ctx, e.id, c.day);
        if (a) {
          // buňka jen obarvená (bez textu) = žolík, navazuje na sousední úsek
          const lab = a.label ? mapLabel(ctx.S, a.label) : null;
          const half = a.kind === 'D' ? '' : a.kind;
          if (cur && cur.half === half && (lab === null || cur.label === null || cur.label === lab)) {
            cur.end = c.day;
            if (cur.label === null) cur.label = lab;
          } else {
            close();
            cur = { start: c.day, end: c.day, label: lab, half };
          }
        } else if (c.working) close();
      }
      const open = cur;
      close();
      for (const r of runs) {
        const wd = ctx.cal.filter(c => c.day >= r.start && c.day <= r.end && c.working).map(c => c.day);
        const s = wd.length ? wd[0] : r.start;
        const en = wd.length ? wd[wd.length - 1] : r.end;
        let txt = e.abbr + ' ' + (s === en ? s + '.' : s + '-' + en + '.');
        if (r.label) txt += ' ' + r.label;
        if (r.half) txt += ' (' + HALF_LABEL[r.half] + ')';
        if (r === open) {
          const until = continuation(ctx, e.id);
          if (until) txt += ' (do ' + until + '.' + ctx.next.m + '.)';
        }
        (out[s] = out[s] || []).push(txt);
      }
    }
    return out;
  }

  function noteText(ctx, summary, day) {
    const parts = (summary[day] || []).slice();
    const manual = ctx.M.notes && ctx.M.notes[day];
    if (manual && String(manual).trim()) parts.push(String(manual).trim());
    return parts.join(', ');
  }

  // ------------------------------------------------------------- statistiky
  function computeStats(ctx) {
    const S = ctx.S, M = ctx.M;
    const st = {};
    for (const e of S.employees) st[e.id] = { ST: 0, ML: 0, WE: 0, JIP: 0, KONZ: 0, CLIN: 0, ODD: 0, ABS: 0, POST: 0 };
    for (const c of ctx.cal) {
      const sv = (M.services && M.services[c.day]) || {};
      for (const t of SERVICE_TYPES) {
        const id = sv[t];
        if (id && st[id]) { st[id][t]++; if (!c.working) st[id].WE++; }
      }
      if (!c.working) continue;
      const dA = (M.assign && M.assign[c.day]) || {};
      const jipDay = new Set();
      for (const s of daySlots(ctx, c)) {
        const id = dA[s.key] && dA[s.key][s.half];
        if (!id || !st[id]) continue;
        if (s.group === 'JIP') jipDay.add(id);
        else if (s.group === 'KONZ') st[id].KONZ += 0.5;
        else st[id].CLIN += 1;
      }
      jipDay.forEach(id => { st[id].JIP++; });
      for (const id of (dA.ODD && dA.ODD.ids) || []) if (st[id]) st[id].ODD++;
      for (const e of S.employees) {
        const a = absenceOf(ctx, e.id, c.day);
        if (a) st[e.id].ABS += a.kind === 'D' ? 1 : 0.5;
        if (isPostService(ctx, e.id, c.day)) st[e.id].POST++;
      }
    }
    return st;
  }

  // ---------------------------------------------- model výstupní tabulky
  function clinicColumns(S) {
    const order = [];
    const halves = {};
    for (const a of S.clinics || []) {
      if (!a.name) continue;
      if (order.indexOf(a.name) < 0) order.push(a.name);
      (halves[a.name] = halves[a.name] || new Set()).add(a.half);
    }
    const cols = [];
    for (const name of order) {
      for (const h of HALVES) {
        if (halves[name].has(h)) cols.push({ key: 'CC:' + name + '|' + h, name, half: h, label: name + ' ' + HALF_LABEL[h] });
      }
    }
    return cols;
  }

  /**
   * Text buňky pozice. Celý den stejný lékař = jedna zkratka. Jinak podle mode:
   * 'lines' = „Luk\nHol“ (nahoře dopoledne, dole odpoledne), 'slash' = „Luk/Hol“.
   */
  function posText(ctx, v, mode) {
    if (!v) return '';
    const a = v.AM, p = v.PM;
    if (!a && !p) return '';
    if (a === p) return abbrOf(ctx, a);
    return (a ? abbrOf(ctx, a) : '–') + (mode === 'lines' ? '\n' : '/') + (p ? abbrOf(ctx, p) : '–');
  }

  /** Sloupce a řádky výstupní tabulky (stejné pro obrazovku, tisk i export). */
  function rosterModel(ctx, problems) {
    const S = ctx.S, M = ctx.M;
    const hv = S.halfView || 'lines';
    const cols = [
      { key: 'DATE', label: 'Datum', kind: 'DATE' },
      { key: 'DOW', label: 'Den', kind: 'DOW' },
      { key: 'S:ST', label: 'Služba ST', kind: 'SVC', type: 'ST' },
      { key: 'S:ML', label: 'Služba ML', kind: 'SVC', type: 'ML' },
    ];
    for (const p of S.positions) {
      if (hv === 'cols') {
        for (const h of HALVES) cols.push({ key: p.id + '|' + h, label: p.label + ' ' + HALF_LABEL[h], kind: 'POS', pos: p, group: posGroup(p), half: h });
      } else cols.push({ key: p.id, label: p.label, kind: 'POS', pos: p, group: posGroup(p) });
    }
    if (S.showOdd) cols.push({ key: 'ODD', label: 'Oddělení', kind: 'ODD' });
    for (const cc of clinicColumns(S)) cols.push(Object.assign({ kind: 'CLIN' }, cc));
    cols.push({ key: 'NOTE', label: 'Stáže, dovolená', kind: 'NOTE' });

    const idx = {};
    for (const p of problems || []) {
      const k = p.day + '|' + (p.key == null ? '' : p.key);
      (idx[k] = idx[k] || []).push(p);
    }
    const get = (d, k) => idx[d + '|' + k] || [];
    const summary = absenceSummary(ctx);

    const rows = ctx.cal.map(c => {
      const d = c.day;
      const dA = (M.assign && M.assign[d]) || {};
      const sv = (M.services && M.services[d]) || {};
      const cells = {};
      for (const col of cols) {
        let text = '', probs = [], locked = false, na = false, closed = false, vacant = false;
        switch (col.kind) {
          case 'DATE': text = String(d).padStart(2, '0') + '.' + String(M.month).padStart(2, '0') + '.'; probs = get(d, ''); break;
          case 'DOW': text = c.dowName; break;
          case 'SVC': {
            // jen příjmení (bez „Dr.“) – úspora místa v tisku i exportu
            const id = sv[col.type];
            text = id ? (ctx.byId[id] ? ctx.byId[id].surname : '?' + id) : '';
            probs = get(d, col.key);
            break;
          }
          case 'POS': {
            if (!c.working) { na = true; break; }
            const v = dA[col.pos.id];
            locked = !!(v && v.lock);
            probs = get(d, col.pos.id).concat(col.group === 'JIP' ? get(d, 'JIP') : []);
            if (col.half) {
              text = v && v[col.half] ? abbrOf(ctx, v[col.half]) : '';
              probs = probs.filter(p => !p.half || p.half === col.half);
            } else text = posText(ctx, v, hv);
            break;
          }
          case 'ODD':
            if (!c.working) { na = true; break; }
            text = ((dA.ODD && dA.ODD.ids) || []).map(id => abbrOf(ctx, id)).join(', ');
            locked = !!(dA.ODD && dA.ODD.lock);
            probs = get(d, 'ODD');
            break;
          case 'CLIN': {
            const slots = c.working ? daySlots(ctx, c).filter(s => s.kind === 'CLINIC' && s.clinic.name === col.name && s.half === col.half) : [];
            if (!slots.length) { na = true; break; }
            if (slots.every(s => isClosed(dA, s))) { text = 'zavřeno'; closed = true; }
            else {
              text = slots.map(s => abbrOf(ctx, dA[s.key] && dA[s.key][s.half]) || '').filter(Boolean).join(', ');
              if (!text) { text = 'neobsazeno'; vacant = true; }
            }
            locked = slots.some(s => dA[s.key] && dA[s.key].lock && !dA[s.key].closed);
            for (const s of slots) probs = probs.concat(get(d, s.key));
            col.slotsByDay = col.slotsByDay || {};
            col.slotsByDay[d] = slots;
            break;
          }
          case 'NOTE': text = noteText(ctx, summary, d); break;
        }
        const sev = probs.some(p => p.sev === 'error') ? 'error' : (probs.length ? 'warn' : null);
        cells[col.key] = { text, sev, msgs: probs.map(p => p.msg), locked, na, closed, vacant };
      }
      return { c, cells };
    });
    return { cols, rows };
  }

  /** Sloupce rozpisu pro export a tisk: všechny kromě skrytých (hide = klíče sloupců). */
  function exportColumns(model, hide) {
    const hidden = new Set(hide || []);
    return model.cols.filter(c => !hidden.has(c.key));
  }

  return {
    MONTHS, DOW, ISO_DOW_LABEL, HALVES, HALF_LABEL, HALF_WORD, SERVICE_TYPES, SERVICE_LABEL,
    BASE_COMPS, REQ_OPTIONS, PREF_OPTIONS, JUNIOR, HALF_VIEWS, WEIGHTS, SERVICE_WEIGHTS, SERVICE_WEIGHT_INFO, serviceWeights,
    KONZ_COMPS, hasKonz, DAILY_WEIGHT_INFO, dailyWeights, dailyWeightDefaults, konzWeekStats,
    isClosed, jipJunior, juniorPositions, juniorLabel, usualOf, hasServiceOn, hasPosOn, slotBlockers, proposeClinics,
    clone, norm, normName, slug, mulberry32,
    daysInMonth, nextMonth, prevMonth, monthKey, monthTitle, easterSunday, czechHolidays, buildCalendar,
    fullName, hasComp, clinicComp, worksOn, isActive, buildMatcher, makeAbbr, newEmployee,
    defaultSettings, normalizeSettings, newMonth,
    sheetMonth, findMonthSheet, guessSheetName, excelValueText, excelFillKey, modelFromExcelJS, modelFromGviz,
    parseAbsenceSheet, makeContext, absenceOf, isAbsentHalf, servicePeople, isPostService, dailyBlockers,
    posGroup, daySlots, canDo, slotTitle, hungarian, proposeDaily,
    parseServicesText, serviceBlockers, fillServices, checkMonth,
    mapLabel, absenceSummary, noteText, computeStats, clinicColumns, posText, rosterModel, exportColumns, abbrOf,
  };
});
