/*
 * Výchozí nastavení aplikace Rozpis.
 *
 * Zaměstnanci jsou převzati z tabulky nepřítomností (list listopad26) a kompetence
 * jsou ODHADNUTÉ z listopadového rozpisu (vystup.jpeg) – v aplikaci je zkontrolujte
 * a doplňte (Nastavení → Zaměstnanci a kompetence).
 * Ambulance jsou jen ukázka ze zadání – nastavte skutečné dny a kompetence.
 *
 * Kódy kompetencí: ST = služba starší, ML = služba mladší, JIP_ST = JIP starší,
 * JIP_ML = JIP mladší, KONZ1 / KONZ2 = konziliář na Konz 1 / Konz 2, ODD = oddělení,
 * „A:<název>“ = ambulance. Pozice s req 'KONZ' = Konz 1 nebo Konz 2.
 * workdays: dny v týdnu, kdy lékař chodí do práce (1 = pondělí … 5 = pátek).
 * Starší lékaři (služba ST) mají jen Konz 2, aby Konz 1 drželi hlavně mladší lékaři.
 * pref: preferovaná pozice (JIP / KONZ / ODD) – návrh ji upřednostní.
 *
 * Pozice: usual = přednostní lékař (id zaměstnance), nebo '@jipml' = „JIP mladší
 * měsíce“ (vybírá se v záložce Rozpis pro každý měsíc). noService = pozici nesmí
 * dostat lékař, který má ten den službu (Konz 1). noConsecutive = stejný lékař ji nesmí
 * mít dva kalendářní dny po sobě (Konz 1).
 * serviceWeights chybí = výchozí váhy doplňování služeb (SERVICE_WEIGHTS v core.js),
 * dailyWeights chybí = výchozí váhy návrhu Konz (WEIGHTS v core.js).
 */
(function (root) {
  'use strict';
  const E = (id, surname, abbr, comp, extra) => Object.assign({
    id, surname, title: 'Dr.', abbr, aliases: [], comp, workdays: [1, 2, 3, 4, 5],
    pref: '', maxServices: null, active: true,
  }, extra || {});

  root.ROZPIS_DEFAULTS = {
    version: 4,
    department: 'NEUROLOGIE',
    jipMin: 2,
    oddMin: 2,
    showOdd: true,
    halfView: 'lines',        // zobrazení půldnů v rozpisu: 'lines' | 'cols' | 'slash'
    clinicSubstitute: false,  // ambulanci bez obvyklého lékaře nechat neobsazenou
    googleUrl: '',
    positions: [
      { id: 'K1', label: 'Konz 1', req: 'KONZ1', mandatory: true, noService: true, noConsecutive: true, usual: null },
      { id: 'K2', label: 'Konz 2', req: 'KONZ2', mandatory: true, noService: false, noConsecutive: false, usual: null },
      { id: 'JIP1', label: 'JIP 1', req: 'JIP_ST', mandatory: false, noService: false, noConsecutive: false, usual: 'adamova' },
      { id: 'JIP2', label: 'JIP 2', req: 'JIP_ST', mandatory: true, noService: false, noConsecutive: false, usual: 'benesova' },
      { id: 'JIP3', label: 'JIP 3', req: 'JIP', mandatory: true, noService: false, noConsecutive: false, usual: '@jipml' },
    ],
    employees: [
      E('vavra', 'Vávra', 'Vá', ['ST', 'JIP_ST']),
      E('adamova', 'Adamová', 'Ad', ['ST', 'JIP_ST', 'KONZ2'], { pref: 'JIP' }),
      E('benesova', 'Benešová', 'Ben', ['ST', 'JIP_ST'], { pref: 'JIP' }),
      E('cermakova', 'Čermáková', 'Čer', ['ST', 'JIP_ST']),
      E('zakova', 'Žáková', 'Žák', []),
      E('dvorak', 'Dvořák', 'Dvo', []),
      E('kolarova', 'Kolářová', 'Kol', ['ST', 'KONZ2']),
      E('urbanova', 'Urbanová', 'Urb', ['ML', 'JIP_ML', 'KONZ1', 'KONZ2', 'ODD']),
      E('vesely', 'Veselý', 'Ves', []),
      E('kovarova', 'Kovářová', 'Kov', ['ML', 'JIP_ML', 'KONZ1', 'KONZ2', 'ODD']),
      E('riha', 'Říha', 'Říh', ['ML', 'JIP_ML', 'KONZ1', 'KONZ2', 'ODD']),
      E('stastna', 'Šťastná', 'Šťa', ['ML', 'KONZ1', 'KONZ2', 'ODD']),
      E('peskova', 'Pešková', 'Peš', ['ML', 'JIP_ML', 'KONZ1', 'KONZ2', 'ODD']),
      E('holinska', 'Holinská', 'Hol', ['ML', 'JIP_ML', 'KONZ1', 'KONZ2', 'ODD']),
      E('navratilova', 'Navrátilová', 'Nav', ['ML', 'JIP_ML', 'ODD'], { pref: 'JIP' }),
      E('nagyova', 'Nagyová', 'Nag', []),
      E('fiserova', 'Fišerová', 'Fiš', []),
      E('gregorova', 'Gregorová', 'Gre', ['ST']),
      E('bila', 'Bílá', 'Bíl', ['ST', 'JIP_ST', 'KONZ2']),
      E('cechova', 'Čechová', 'Čec', ['KONZ1', 'KONZ2'], { workdays: [5] }),
      E('stanek', 'Staněk', 'Sta', []),
      E('lukasova', 'Lukášová', 'Luk', ['KONZ1', 'KONZ2', 'ODD']),
      E('pospisil', 'Pospíšil', 'Pos', []),
      E('jelinkova', 'Jelínková', 'Jel', ['ST']),
      E('oravcova', 'Oravcová', 'Ora', ['ML']),
    ],
    clinics: [
      { id: 'a1', name: 'Sono', dow: 1, half: 'AM', usual: null },
      { id: 'a2', name: 'Sono', dow: 1, half: 'PM', usual: null },
      { id: 'a3', name: 'EMG', dow: 2, half: 'AM', usual: null },
      { id: 'a4', name: 'EXPY', dow: 3, half: 'PM', usual: null },
      { id: 'a5', name: 'Hlavy', dow: 4, half: 'PM', usual: null },
    ],
    absenceLabels: [
      { from: 'x', to: '' }, { from: 'dov', to: '' }, { from: 'dov.', to: '' },
      { from: 'dovolená', to: '' }, { from: 'dovolena', to: '' },
      { from: 'kurz', to: 'kurz' }, { from: 'kongres', to: 'kongres' }, { from: 'kong.', to: 'kongres' },
      { from: 'csns', to: 'čsns' }, { from: 'nv', to: 'NV' },
      { from: 'studijní', to: 'stud.' }, { from: 'studijni', to: 'stud.' },
    ],
    ignoreTexts: ['zákaz', 'dovolených'],
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
