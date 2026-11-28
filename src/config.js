/*
 * Nastavení online verze aplikace (ukládání na Google Disk).
 *
 * googleClientId: „ID klienta OAuth“ z Google Cloud Console (typ Webová aplikace),
 *   viz README → „Online verze a Google Disk“. Není to heslo – je vázané na adresu,
 *   ze které aplikace běží (https://rozpis.github.io), takže může být veřejné.
 *   Prázdné = tlačítko Google Disku se nezobrazí (aplikace funguje jen v prohlížeči).
 * onlineUrl: adresa online verze (zobrazí se v aplikaci otevřené ze souboru).
 */
(function (root) {
  'use strict';
  root.ROZPIS_CONFIG = Object.assign({
    googleClientId: '',
    onlineUrl: 'https://rozpis.github.io/',
    driveFileName: 'Rozpis – data.json',
  }, root.ROZPIS_CONFIG || {}); // (testy mohou hodnoty nastavit předem)
})(typeof globalThis !== 'undefined' ? globalThis : this);
